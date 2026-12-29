//! Tiny CLI harness for cross-language parity tests (`app/scripts/test-parity-rust-agent-engine.mjs`).
//! Reads JSON commands from stdin (`{ "op": "...", "payload": ... }` or `{ "batch": [...] }`)
//! and prints JSON results on stdout.

use std::collections::{BTreeMap, HashMap};
use std::io::{self, Read};

use serde_json::{Value, json};
use solvarium_core::agent_mentions::{
    agent_mentions, apply_at_pick, apply_pick, at_query, at_text, parse_segments, pill_text,
    split_at_mentions, strip_agent_mentions, trailing_query,
};
use solvarium_core::agent_sanitize::{find_violations, sanitize};
use solvarium_core::agent_tiers::{ToolTier, caller_max, tier_of, tier_rank, tool_gate};
use solvarium_core::memory_recall::{
    MemoryIndex, MemoryStoredRecord, MemoryViewRecord, ScoredMemoryHit, apply_rerank, derive,
    keep_score, memory_line, memory_refs, view, with_score,
};
use solvarium_core::memory_similarity::{
    MemoryKpiSnapshot, ProjectClassSignature, class_key, class_sim, gain_of, guess_op,
    project_class, tokenize,
};
use solvarium_core::plugin_manifest::{
    is_connector_scope, is_key, is_semver, parse_manifest, path_error, scope_tier, semver_cmp,
    validate_manifest,
};
use solvarium_core::plugin_policy::{
    KillListEntry, allows, effective_manifest, killed_by, licence_permits_fork, normalize_policy,
    refusal, trust_of,
};
use solvarium_core::plugin_scan::scan_package;
use solvarium_core::plugin_view_tree::{normalize_result, normalize_view, view_text};
use solvarium_core::resource_demand::has_resource_demand;
use solvarium_core::solver_contract::{
    ScheduledActivityItem, SolverPluginMeta, compare_schedules_parity, is_external_solver_plugin,
    no_external_plugin_message, solver_contract_info, validate_solver_request,
};
use solvarium_core::validate::{
    CpmCheckLike, ValidationResult, cycle_message, find_cycle, issue_lines, issue_text, new_issues,
    validate_project,
};

fn handle(req: &Value) -> Value {
    let op = req["op"].as_str().unwrap_or("");
    let p = &req["payload"];
    match op {
        "validate_project" => {
            let cpm: Option<CpmCheckLike> = p
                .get("cpm")
                .filter(|v| !v.is_null())
                .and_then(|v| serde_json::from_value(v.clone()).ok());
            let r = validate_project(&p["project"], cpm.as_ref());
            let lines = issue_lines(&r);
            let txt = issue_text(&r.errors, 3, r.n_errors);
            json!({ "result": r, "lines": lines, "errorText": txt })
        }
        "validate_diff" => {
            let b: ValidationResult = serde_json::from_value(p["before"].clone())
                .unwrap_or(ValidationResult { ok: true, errors: vec![], warnings: vec![], n_errors: 0, n_warnings: 0 });
            let a: ValidationResult = serde_json::from_value(p["after"].clone())
                .unwrap_or(ValidationResult { ok: true, errors: vec![], warnings: vec![], n_errors: 0, n_warnings: 0 });
            let warnings = p["warnings"].as_bool().unwrap_or(false);
            json!(new_issues(Some(&b), &a, warnings))
        }
        "find_cycle" => {
            let acts = p["activities"].as_array().map_or(&[][..], Vec::as_slice);
            let cyc = find_cycle(acts);
            let msg = cyc.as_ref().map(|c| cycle_message(c));
            json!({ "cycle": cyc, "message": msg })
        }
        "has_resource_demand" => json!(has_resource_demand(&p["project"])),
        "manifest_parse" => json!(parse_manifest(p["text"].as_str().unwrap_or(""))),
        "manifest_validate" => {
            let app = p["app"].as_str().unwrap_or("solvarium");
            let file_sizes: Option<HashMap<String, usize>> = p
                .get("fileSizes")
                .filter(|v| !v.is_null())
                .and_then(|v| serde_json::from_value(v.clone()).ok());
            json!(validate_manifest(&p["manifest"], app, file_sizes.as_ref()))
        }
        "manifest_helpers" => {
            let k = p["key"].as_str().unwrap_or("");
            let v1 = p["v1"].as_str().unwrap_or("");
            let v2 = p["v2"].as_str().unwrap_or("");
            let scope = p["scope"].as_str().unwrap_or("");
            let path = p["path"].as_str();
            json!({
                "isKey": is_key(k),
                "isSemver": is_semver(v1),
                "semverCmp": semver_cmp(v1, v2),
                "isConnectorScope": is_connector_scope(scope),
                "scopeTier": scope_tier(scope),
                "pathError": path_error(path)
            })
        }
        "policy_eval" => {
            let norm = normalize_policy(&p["policy"]);
            let kills: Vec<KillListEntry> = p
                .get("killList")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            let company = p["company"].as_bool().unwrap_or(false);
            let verified = p["verified"].as_bool().unwrap_or(false);
            let ref_res = refusal(&p["manifest"], &p["policy"], company, verified, &kills);
            let eff = effective_manifest(&p["manifest"], &p["policy"]);
            let what = p["what"].as_str().unwrap_or("install");
            let role = p["role"].as_str().unwrap_or("admin");
            let allow_res = allows(&p["policy"], what, role);
            let tr = trust_of(&p["record"]);
            let fork_ok = licence_permits_fork(p["licence"].as_str());
            let kb = killed_by(
                &kills,
                p["manifest"]["key"].as_str().unwrap_or(""),
                p["manifest"]["version"].as_str(),
            );
            json!({
                "normalized": norm,
                "refusal": ref_res,
                "effective": eff,
                "allows": allow_res,
                "trust": tr,
                "licencePermitsFork": fork_ok,
                "killedBy": kb
            })
        }
        "scan_package" => {
            let files: BTreeMap<String, String> = p
                .get("files")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            json!(scan_package(&p["manifest"], &files))
        }
        "view_tree" => {
            let nv = normalize_view(&p["view"]);
            let txt = nv
                .view
                .as_deref()
                .map(view_text)
                .unwrap_or_default();
            let nr = normalize_result(&p["result"]);
            json!({ "normalizedView": nv, "viewText": txt, "normalizedResult": nr })
        }
        "solver_contract" => {
            let plugins: Vec<SolverPluginMeta> = p
                .get("plugins")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            let ext_flags: Vec<bool> = plugins
                .iter()
                .map(|pl| is_external_solver_plugin(Some(pl)))
                .collect();
            let info = solver_contract_info(&plugins);
            let cand: Vec<ScheduledActivityItem> = p
                .get("candidate")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            let refr: Vec<ScheduledActivityItem> = p
                .get("reference")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            let eps = p["eps"].as_f64().unwrap_or(1e-6);
            let parity = compare_schedules_parity(&cand, &refr, eps);
            let req_val = validate_solver_request(&p["request"]);
            json!({
                "externalFlags": ext_flags,
                "info": info,
                "parity": parity,
                "requestValidation": req_val,
                "noExternalMsg": no_external_plugin_message()
            })
        }
        "agent_tiers" => {
            let tool = p["tool"].as_str().unwrap_or("");
            let by = p["by"].as_str().unwrap_or("planner");
            let t = tier_of(tool);
            json!({
                "tier": t,
                "rank": tier_rank(t),
                "callerMax": caller_max(by),
                "gate": tool_gate(tool, by),
                "label": t.label(),
                "parsed": ToolTier::parse(t.as_str())
            })
        }
        "agent_sanitize" => {
            let text = p["text"].as_str().unwrap_or("");
            json!({
                "violations": find_violations(text),
                "sanitized": sanitize(text)
            })
        }
        "agent_mentions" => {
            let text = p["text"].as_str().unwrap_or("");
            let pick_in = p["pickInput"].as_str().unwrap_or("");
            let pick_ins = p["pickInsert"].as_str().unwrap_or("");
            let at_in = p["atInput"].as_str().unwrap_or("");
            let at_id = p["atId"].as_str().unwrap_or("");
            let roster: Vec<String> = p
                .get("roster")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            json!({
                "pillText": pill_text(p["pillLabel"].as_str().unwrap_or("")),
                "atText": at_text(at_id),
                "segments": parse_segments(text),
                "trailingQuery": trailing_query(pick_in),
                "applyPick": apply_pick(pick_in, pick_ins),
                "atQuery": at_query(at_in),
                "applyAtPick": apply_at_pick(at_in, at_id),
                "splitAt": split_at_mentions(text, &roster),
                "agentMentions": agent_mentions(text, &roster),
                "stripped": strip_agent_mentions(text, &roster)
            })
        }
        "memory_similarity" => {
            let text = p["text"].as_str().unwrap_or("");
            let cls = project_class(&p["project"], p["engine"].as_str());
            let ck = cls.as_ref().map(class_key);
            let cls2: Option<ProjectClassSignature> = p
                .get("otherClass")
                .and_then(|v| serde_json::from_value(v.clone()).ok());
            let sim = match (&cls, &cls2) {
                (Some(a), Some(b)) => Some(class_sim(a, b)),
                _ => None,
            };
            let kb: Option<MemoryKpiSnapshot> = p
                .get("before")
                .and_then(|v| serde_json::from_value(v.clone()).ok());
            let ka: Option<MemoryKpiSnapshot> = p
                .get("after")
                .and_then(|v| serde_json::from_value(v.clone()).ok());
            json!({
                "tokens": tokenize(text),
                "op": guess_op(text),
                "projectClass": cls,
                "classKey": ck,
                "classSim": sim,
                "gain": gain_of(kb.as_ref(), ka.as_ref())
            })
        }
        "memory_recall" => {
            let mut recs: Vec<MemoryStoredRecord> = p
                .get("records")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            for r in &mut recs {
                derive(r);
            }
            let now = p["now"].as_f64();
            let ks: Vec<f64> = recs
                .iter()
                .map(|r| keep_score(r.w, r.g, r.t, now.unwrap_or(0.0)))
                .collect();
            let mut idx = MemoryIndex::new();
            idx.rebuild(recs);
            let cls: ProjectClassSignature = p
                .get("cls")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or(ProjectClassSignature {
                    project_type: "generic".into(),
                    size: "s".into(),
                    cal: "5d".into(),
                    eng: "airl".into(),
                });
            let tokens: Vec<String> = p
                .get("tokens")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            let k = p["k"].as_u64().unwrap_or(5) as usize;
            let raw_recall = idx.recall(&cls, &tokens, k, now, None);
            let scored_recall: Vec<ScoredMemoryHit> = raw_recall.iter().map(with_score).collect();
            let raw_best = idx.best(&cls, k, now, p["op"].as_str());
            let scored_best: Vec<ScoredMemoryHit> = raw_best.iter().map(with_score).collect();
            let views: Vec<MemoryViewRecord> = raw_recall.iter().map(|h| view(&h.r)).collect();
            let lines: Vec<String> = views.iter().map(memory_line).collect();
            let refs = memory_refs(&views);
            let rerank_scores: Option<HashMap<String, f64>> = p
                .get("rerankScores")
                .and_then(|v| serde_json::from_value(v.clone()).ok());
            let reranked = apply_rerank(&scored_recall, rerank_scores.as_ref(), Some(k), 0.5);
            json!({
                "keepScores": ks,
                "recall": scored_recall,
                "best": scored_best,
                "lines": lines,
                "refs": refs,
                "reranked": reranked
            })
        }
        _ => json!({ "error": format!("unknown op: {op}") }),
    }
}

fn main() {
    let mut input = String::new();
    if io::stdin().read_to_string(&mut input).is_err() {
        return;
    }
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return;
    }
    let req: Value = match serde_json::from_str(trimmed) {
        Ok(v) => v,
        Err(e) => {
            println!("{}", json!({ "error": format!("bad json: {e}") }));
            return;
        }
    };
    if let Some(batch) = req.get("batch").and_then(Value::as_array) {
        let repeat = req.get("repeat").and_then(Value::as_u64).unwrap_or(1) as usize;
        if repeat > 1 {
            // Warmup 1 pass, then time `repeat` passes of pure Rust compute
            for item in batch {
                let _ = handle(item);
            }
            let t0 = std::time::Instant::now();
            let mut last_count = 0usize;
            for _ in 0..repeat {
                for item in batch {
                    let _ = handle(item);
                    last_count += 1;
                }
            }
            let elapsed_ms = t0.elapsed().as_secs_f64() * 1000.0;
            println!("{}", json!({ "ops": last_count, "computeMs": elapsed_ms }));
        } else {
            let out: Vec<Value> = batch.iter().map(handle).collect();
            println!("{}", Value::Array(out));
        }
    } else {
        println!("{}", handle(&req));
    }
}
