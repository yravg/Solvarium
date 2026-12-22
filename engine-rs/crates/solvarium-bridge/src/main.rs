//! Persistent line-delimited JSON stdin/stdout runner for `solvarium-bridge`.
//! Enables zero-spawn-overhead Node/external dispatch and warm steady-state benchmarking.

use std::io::{self, BufRead, BufWriter, Write};
use std::time::Instant;

use serde::Deserialize;
use serde_json::{Value, json};
use solvarium_bridge::catalog::{
    CatalogRegistry, ToolDef, committed_manifest, validate_registry_json,
};
use solvarium_bridge::confirm::ConfirmStore;
use solvarium_bridge::crud::{ChangesetRequest, apply_changeset_batch};
use solvarium_bridge::envelope::{decode_slv_container, encode_slv_container};
use solvarium_bridge::scenarios::{RankWeights, ScenarioInput, compare_and_rank};
use solvarium_bridge::{BRIDGE_VERSION, BridgeError};

#[derive(Deserialize)]
struct CatalogCallItem {
    tool: String,
    args: Value,
}

fn handle_command(
    req: &Value,
    catalog: &mut Option<CatalogRegistry>,
    confirm_store: &mut ConfirmStore,
) -> (Value, bool) {
    let cmd = req.get("cmd").and_then(Value::as_str).unwrap_or("");
    match cmd {
        "ping" => (json!({ "ok": true, "version": BRIDGE_VERSION }), false),
        "quit" => (json!({ "ok": true, "bye": true }), true),
        "catalog_manifest" => match committed_manifest() {
            Ok(mf) => {
                let drift = catalog.as_ref().map(|reg| reg.diff_manifest(&mf));
                (
                    json!({
                        "ok": true,
                        "toolCount": mf.tools.len(),
                        "manifest": mf,
                        "loadedMatch": drift.as_ref().map(Vec::is_empty),
                        "drift": drift,
                    }),
                    false,
                )
            }
            Err(e) => (err_json(&e), false),
        },
        "catalog_load" => {
            let tools_val = req.get("tools").cloned().unwrap_or_else(|| json!([]));
            let tools: Vec<ToolDef> = match serde_json::from_value(tools_val) {
                Ok(t) => t,
                Err(e) => return (err_json(&BridgeError::invalid_input(e.to_string())), false),
            };
            let registry_check = req.get("registry").map(validate_registry_json);
            let committed = match committed_manifest() {
                Ok(mf) => mf,
                Err(e) => return (err_json(&e), false),
            };
            match CatalogRegistry::from_tools(tools) {
                Ok(reg) => {
                    let count = reg.len();
                    let manifest = reg.manifest();
                    let drift = reg.diff_manifest(&committed);
                    *catalog = Some(reg);
                    (
                        json!({
                            "ok": true,
                            "toolCount": count,
                            "manifest": manifest,
                            "committedToolCount": committed.tools.len(),
                            "committedMatch": drift.is_empty(),
                            "committedDrift": drift,
                            "registry": registry_check,
                        }),
                        false,
                    )
                }
                Err(e) => (err_json(&e), false),
            }
        }
        "catalog_validate_batch" => {
            let Some(reg) = catalog.as_ref() else {
                return (
                    err_json(&BridgeError::invalid_input("catalog not loaded")),
                    false,
                );
            };
            let calls_val = req.get("calls").cloned().unwrap_or_else(|| json!([]));
            let calls: Vec<CatalogCallItem> = match serde_json::from_value(calls_val) {
                Ok(c) => c,
                Err(e) => return (err_json(&BridgeError::invalid_input(e.to_string())), false),
            };
            let iters = req
                .get("bench_iters")
                .and_then(Value::as_u64)
                .unwrap_or(1)
                .max(1);
            let t0 = Instant::now();
            let mut last_results: Vec<Value> = Vec::with_capacity(calls.len());
            for iter in 0..iters {
                let record = iter + 1 == iters;
                if record {
                    last_results.clear();
                }
                for c in &calls {
                    let r = reg.validate_call(&c.tool, &c.args);
                    if record {
                        match r {
                            Ok(v) => last_results.push(json!({ "ok": true, "value": v })),
                            Err(e) => last_results.push(json!({
                                "ok": false,
                                "code": e.code,
                                "message": e.message,
                            })),
                        }
                    }
                }
            }
            let elapsed_ms = t0.elapsed().as_secs_f64() * 1000.0;
            (
                json!({
                    "ok": true,
                    "count": last_results.len(),
                    "iters": iters,
                    "benchMs": elapsed_ms,
                    "results": last_results,
                }),
                false,
            )
        }
        "crud_batch" => {
            let project = req.get("project").cloned().unwrap_or_else(|| json!({}));
            let rec = req.get("rec").cloned().unwrap_or_else(|| json!({}));
            let batch_req: ChangesetRequest = match serde_json::from_value(
                req.get("request").cloned().unwrap_or_else(|| req.clone()),
            ) {
                Ok(r) => r,
                Err(e) => return (err_json(&BridgeError::invalid_input(e.to_string())), false),
            };
            let use_catalog = req
                .get("validate_schema")
                .and_then(Value::as_bool)
                .unwrap_or(true);
            let cat_ref = if use_catalog { catalog.as_ref() } else { None };
            let iters = req
                .get("bench_iters")
                .and_then(Value::as_u64)
                .unwrap_or(1)
                .max(1);
            let return_project = req
                .get("return_project")
                .and_then(Value::as_bool)
                .unwrap_or(false);

            let t0 = Instant::now();
            let mut last_out = None;
            for iter in 0..iters {
                match apply_changeset_batch(&project, &rec, &batch_req, cat_ref) {
                    Ok(out) => {
                        if iter + 1 == iters {
                            last_out = Some(out);
                        }
                    }
                    Err(e) => return (err_json(&e), false),
                }
            }
            let elapsed_ms = t0.elapsed().as_secs_f64() * 1000.0;
            if let Some((resp, out_proj, out_rec)) = last_out {
                let mut payload = json!({
                    "ok": true,
                    "iters": iters,
                    "benchMs": elapsed_ms,
                    "response": resp,
                });
                if return_project && let Some(m) = payload.as_object_mut() {
                    m.insert("project".to_string(), out_proj);
                    m.insert("rec".to_string(), out_rec);
                }
                (payload, false)
            } else {
                (
                    err_json(&BridgeError::new("unavailable", "no batch output")),
                    false,
                )
            }
        }
        "confirm_issue" => {
            let tool = req.get("tool").and_then(Value::as_str).unwrap_or("");
            let args = req.get("args").cloned().unwrap_or_else(|| json!({}));
            let now_ms = req.get("nowMs").and_then(Value::as_u64).unwrap_or(0);
            let token = req
                .get("token")
                .and_then(Value::as_str)
                .unwrap_or("tok-0001")
                .to_string();
            let plan = confirm_store.issue(tool, &args, now_ms, token);
            (json!({ "ok": true, "plan": plan }), false)
        }
        "confirm_consume" => {
            let token = req.get("token").and_then(Value::as_str).unwrap_or("");
            let tool = req.get("tool").and_then(Value::as_str).unwrap_or("");
            let args = req.get("args").cloned().unwrap_or_else(|| json!({}));
            let now_ms = req.get("nowMs").and_then(Value::as_u64).unwrap_or(0);
            let refusal = confirm_store.consume(token, tool, &args, now_ms);
            (json!({ "ok": true, "refusal": refusal }), false)
        }
        "envelope_roundtrip" => {
            let project = req.get("project").cloned().unwrap_or_else(|| json!({}));
            let rec = req.get("rec").cloned().unwrap_or_else(|| json!({}));
            match encode_slv_container(&project, &rec) {
                Ok((bytes, manifest)) => match decode_slv_container(&bytes) {
                    Ok(decoded) => (
                        json!({
                            "ok": true,
                            "bytes": bytes.len(),
                            "manifest": manifest,
                            "decodedManifest": decoded.manifest,
                            "hasEnvelope": decoded.envelope.is_some(),
                        }),
                        false,
                    ),
                    Err(e) => (err_json(&e), false),
                },
                Err(e) => (err_json(&e), false),
            }
        }
        "scenario_compare" => {
            let base = req.get("base").cloned().unwrap_or_else(|| json!({}));
            let scens_val = req.get("scenarios").cloned().unwrap_or_else(|| json!([]));
            let scenarios: Vec<ScenarioInput> = match serde_json::from_value(scens_val) {
                Ok(s) => s,
                Err(e) => return (err_json(&BridgeError::invalid_input(e.to_string())), false),
            };
            let weights: RankWeights = req
                .get("weights")
                .cloned()
                .and_then(|v| serde_json::from_value(v).ok())
                .unwrap_or_default();
            let iters = req
                .get("bench_iters")
                .and_then(Value::as_u64)
                .unwrap_or(1)
                .max(1);
            let t0 = Instant::now();
            let mut result = None;
            for iter in 0..iters {
                let r = compare_and_rank(&base, &scenarios, &weights);
                if iter + 1 == iters {
                    result = Some(r);
                }
            }
            let elapsed_ms = t0.elapsed().as_secs_f64() * 1000.0;
            (
                json!({
                    "ok": true,
                    "iters": iters,
                    "benchMs": elapsed_ms,
                    "result": result,
                }),
                false,
            )
        }
        other => (
            err_json(&BridgeError::unknown_tool(format!("unknown cmd: {other}"))),
            false,
        ),
    }
}

fn err_json(e: &BridgeError) -> Value {
    json!({ "ok": false, "code": e.code, "message": e.message })
}

fn main() {
    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut out = BufWriter::new(stdout.lock());
    let mut catalog: Option<CatalogRegistry> = None;
    let mut confirm_store = ConfirmStore::default();

    for line_res in stdin.lock().lines() {
        let line = match line_res {
            Ok(l) => l,
            Err(_) => break,
        };
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let req: Value = match serde_json::from_str(trimmed) {
            Ok(v) => v,
            Err(e) => {
                let _ = writeln!(
                    out,
                    "{}",
                    err_json(&BridgeError::invalid_input(format!("invalid json: {e}")))
                );
                let _ = out.flush();
                continue;
            }
        };
        let (resp, should_quit) = handle_command(&req, &mut catalog, &mut confirm_store);
        if let Ok(encoded) = serde_json::to_string(&resp) {
            let _ = writeln!(out, "{encoded}");
            let _ = out.flush();
        }
        if should_quit {
            break;
        }
    }
}
