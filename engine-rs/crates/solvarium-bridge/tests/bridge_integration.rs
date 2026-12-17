#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::HashSet;
use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Stdio};

use serde_json::{Value, json};
use solvarium_bridge::catalog::{
    CatalogRegistry, ToolDef, region_of, validate_registry_json, validate_schema,
};
use solvarium_bridge::confirm::{ConfirmStore, args_hash};
use solvarium_bridge::crud::{BatchOp, ChangesetRequest, apply_changeset_batch};
use solvarium_bridge::envelope::{
    decode_slv_container, detect_schedule_format, encode_slv_container, restore_slv_modules,
    snapshot_slv_modules,
};
use solvarium_bridge::scenarios::{
    RankWeights, ScenarioInput, combos_of, compare_and_rank, cost_of,
};

fn repo_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..")
        .join("..")
}

fn read_golden(name: &str) -> Value {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..")
        .join("golden")
        .join(name);
    let text = std::fs::read_to_string(&p).expect("golden file readable");
    serde_json::from_str(&text).expect("golden JSON valid")
}

#[test]
fn catalog_manifest_hashes_match_js_golden() {
    let golden = read_golden("bridge-catalog.json");
    let tools: Vec<ToolDef> =
        serde_json::from_value(golden["sampleTools"].clone()).expect("parse sampleTools");
    let reg = CatalogRegistry::from_tools(tools).expect("register tools");
    assert_eq!(reg.len(), 6);

    let mf = reg.manifest();
    let expected = golden["sampleManifest"].as_array().expect("sampleManifest");
    assert_eq!(mf.tools.len(), expected.len());
    for (got, exp) in mf.tools.iter().zip(expected.iter()) {
        assert_eq!(got.name, exp["name"].as_str().unwrap());
        assert_eq!(got.since, exp["since"].as_str().unwrap());
        assert_eq!(
            got.hash,
            exp["hash"].as_str().unwrap(),
            "schema hash mismatch for {}",
            got.name
        );
    }
}

#[test]
fn registry_json_validates_cleanly() {
    let reg_path = repo_root()
        .join("server")
        .join("bridge")
        .join("registry.json");
    let text = std::fs::read_to_string(&reg_path).expect("registry.json exists");
    let doc: Value = serde_json::from_str(&text).expect("valid JSON");
    let res = validate_registry_json(&doc);
    assert!(res.ok, "registry errors: {:?}", res.errors);
    assert_eq!(res.app, "solvarium");
    assert!(res.plugin_count >= 5);
    assert!(res.tool_count >= 4);
    assert!(res.dashboard_count >= 11);
}

#[test]
fn schema_validator_enforces_types_ranges_dates_and_defaults() {
    let schema = json!({
        "type": "object",
        "additionalProperties": false,
        "required": ["id", "start"],
        "properties": {
            "id": { "type": "string", "minLength": 2, "maxLength": 16, "pattern": "^[A-Z][0-9]+$" },
            "start": { "type": "string", "format": "date" },
            "dur": { "type": "integer", "minimum": 0, "maximum": 3650, "default": 5 },
            "mode": { "type": "string", "enum": ["cpm", "airl"], "default": "cpm" }
        }
    });
    let valid = validate_schema(
        &schema,
        Some(&json!({ "id": "A10", "start": "2026-03-15" })),
        "input",
    )
    .expect("valid input")
    .expect("some value");
    assert_eq!(valid["dur"], json!(5));
    assert_eq!(valid["mode"], json!("cpm"));

    // Reject unknown property
    let err = validate_schema(
        &schema,
        Some(&json!({ "id": "A10", "start": "2026-03-15", "extra": 1 })),
        "input",
    )
    .unwrap_err();
    assert_eq!(err.code, "invalid_input");
    assert!(err.message.contains("has no property extra"));

    // Reject bad date
    let err_date = validate_schema(
        &schema,
        Some(&json!({ "id": "A10", "start": "2026-02-30" })),
        "input",
    )
    .unwrap_err();
    assert!(err_date.message.contains("YYYY-MM-DD"));

    // Reject bad pattern
    let err_pat = validate_schema(
        &schema,
        Some(&json!({ "id": "bad", "start": "2026-03-15" })),
        "input",
    )
    .unwrap_err();
    assert!(err_pat.message.contains("does not match"));
}

#[test]
fn region_of_matches_surface_crawl_rules() {
    assert_eq!(region_of("File > Open"), "menu_ribbon");
    assert_eq!(region_of("dock nav-tab-projects"), "left_panel");
    assert_eq!(region_of("dock insp-tab-props"), "right_panel");
    assert_eq!(region_of("dock bp-tab-trace"), "bottom_panel");
    assert_eq!(region_of("window F209"), "window");
    assert_eq!(region_of("right-click row"), "context_menu");
    assert_eq!(region_of("switcher project"), "switcher");
    assert_eq!(region_of("unknown-path"), "other");
}

#[test]
fn confirm_store_matches_js_golden_and_enforces_single_use() {
    let golden = read_golden("bridge-catalog.json");
    let vec = &golden["confirmVector"];
    let tool = vec["tool"].as_str().unwrap();
    let args = &vec["args"];
    let expected_hash = vec["argsHash"].as_str().unwrap();

    // Key-order independent + strips confirm_token
    assert_eq!(
        args_hash(&json!({ "activity": "A01", "project": "p-12345678", "confirm_token": "abc" })),
        expected_hash
    );

    let mut store = ConfirmStore::default();
    let plan = store.issue(tool, args, 1_000_000, "deadbeef01234567".to_string());
    assert_eq!(
        plan.confirm_token,
        vec["plan"]["confirm_token"].as_str().unwrap()
    );
    assert_eq!(plan.expires_in, vec["plan"]["expires_in"].as_u64().unwrap());
    assert_eq!(plan.note, vec["plan"]["note"].as_str().unwrap());

    // Valid consume succeeds
    assert!(
        store
            .consume(&plan.confirm_token, tool, args, 1_010_000)
            .is_none()
    );
    // Second use is refused
    assert!(
        store
            .consume(&plan.confirm_token, tool, args, 1_010_000)
            .is_some()
    );

    // Wrong args spends token and refuses
    let plan2 = store.issue(tool, args, 2_000_000, "tok2".to_string());
    let refusal = store.consume(
        &plan2.confirm_token,
        tool,
        &json!({ "project": "p-12345678", "activity": "A99" }),
        2_001_000,
    );
    assert!(refusal.unwrap().contains("does not match"));
    assert_eq!(store.pending_count(), 0);

    // Expired token refuses
    let plan3 = store.issue(tool, args, 3_000_000, "tok3".to_string());
    let exp_ref = store.consume(&plan3.confirm_token, tool, args, 3_400_000);
    assert!(exp_ref.unwrap().contains("expired"));
}

#[test]
fn slv_envelope_container_roundtrip_and_checksum_verification() {
    let golden = read_golden("bridge-crud-batch.json");
    let mut project = golden["project"].clone();
    project["risk"] = json!({ "seed": 42, "iterations": 100 });
    let mut rec = golden["rec"].clone();

    assert_eq!(detect_schedule_format(&rec, None), "slv");
    assert_eq!(detect_schedule_format(&rec, Some("p6")), "xer");
    assert_eq!(detect_schedule_format(&rec, Some("spider")), "sprj");

    let snap = snapshot_slv_modules(&project, &rec);
    project.as_object_mut().unwrap().remove("risk");
    let preserved = restore_slv_modules(&mut project, &mut rec, &snap, &HashSet::new());
    assert!(preserved.contains(&"risk".to_string()));
    assert!(project.get("risk").is_some());

    let (bytes, manifest) = encode_slv_container(&project, &rec).expect("encode SLV1");
    assert_eq!(manifest.format, "SLV1");
    assert!(manifest.has_source_envelope);
    assert!(manifest.slv_modules.contains(&"risk".to_string()));

    let decoded = decode_slv_container(&bytes).expect("decode SLV1");
    assert_eq!(decoded.manifest, manifest);
    assert!(decoded.envelope.is_some());
    assert_eq!(decoded.project["activities"].as_array().unwrap().len(), 2);
}

#[test]
fn crud_batch_applies_atomically_and_rolls_back_on_error() {
    let golden = read_golden("bridge-crud-batch.json");
    let project = golden["project"].clone();
    let rec = golden["rec"].clone();
    let ops: Vec<BatchOp> =
        serde_json::from_value(golden["operations"].clone()).expect("parse ops");

    // 1. Dry-run leaves original untouched
    let dry_req = ChangesetRequest {
        project: "p-12345678".to_string(),
        format: Some("auto".to_string()),
        operations: ops.clone(),
        dry_run: true,
        recalculate: false,
        note: Some("dry test".to_string()),
        batch_id: Some("chg-00000001".to_string()),
        timestamp: Some("2026-01-05T00:00:00.000Z".to_string()),
    };
    let (dry_resp, dry_proj, _) =
        apply_changeset_batch(&project, &rec, &dry_req, None).expect("dry run");
    assert!(dry_resp.dry_run);
    assert!(!dry_resp.committed);
    assert_eq!(dry_resp.operation_count, ops.len());
    assert_eq!(dry_proj["activities"].as_array().unwrap().len(), 2);

    // 2. Commit applies all 9 ops and preserves envelope
    let mut commit_req = dry_req.clone();
    commit_req.dry_run = false;
    let (resp, out_proj, out_rec) =
        apply_changeset_batch(&project, &rec, &commit_req, None).expect("commit");
    assert!(resp.committed);
    assert!(resp.envelope_preserved);
    assert_eq!(out_proj["activities"].as_array().unwrap().len(), 3);
    assert_eq!(out_proj["resources"].as_array().unwrap().len(), 2);
    assert_eq!(out_proj["ext"]["expenses"].as_array().unwrap().len(), 1);
    assert_eq!(out_proj["ext"]["riskRegister"].as_array().unwrap().len(), 1);
    assert_eq!(
        out_proj["ext"]["baselines"]["items"]
            .as_array()
            .unwrap()
            .len(),
        1
    );
    assert_eq!(out_rec["provenance"].as_array().unwrap().len(), 1);

    // 3. Failing op rolls back cleanly with index in error message
    let mut bad_ops = ops;
    bad_ops.push(BatchOp {
        op: "activity.set".to_string(),
        params: json!({ "activity": "NO_SUCH_ACT", "dur": 5 }),
        meta: None,
    });
    let bad_req = ChangesetRequest {
        operations: bad_ops,
        ..commit_req
    };
    let err = apply_changeset_batch(&project, &rec, &bad_req, None).unwrap_err();
    assert_eq!(err.code, "not_found");
    assert!(err.message.contains("rolled back at operations[9]"));
}

#[test]
fn scenarios_compare_and_rank_matches_js_golden() {
    let golden = read_golden("bridge-scenarios.json");
    let base = json!({
        "resources": [{ "id": "R1", "rate": 100 }],
        "activities": [
            { "id": "A1", "name": "Task 1", "dur": 10, "req": { "R1": 5 }, "preds": [] },
            { "id": "A2", "name": "Task 2", "dur": 20, "req": { "R1": 2 }, "preds": [{ "id": "A1", "type": "FS", "lag": 0 }] }
        ]
    });
    assert_eq!(cost_of(&base), 9000);

    let scens_arr = golden["scenarios"].as_array().unwrap();
    let inputs: Vec<ScenarioInput> = scens_arr
        .iter()
        .map(|s| {
            let cost = s["cost"].as_f64().unwrap();
            ScenarioInput {
                name: s["name"].as_str().unwrap().to_string(),
                makespan: s["makespan"].as_i64().unwrap(),
                ld_exposure: cost,
                project: json!({ "resources": [], "activities": [] }),
            }
        })
        .collect();
    let res = compare_and_rank(
        &base,
        &inputs,
        &RankWeights {
            finish: Some(1.0),
            cost: Some(1.0),
        },
    );
    let expected = golden["expectedRanking"].as_array().unwrap();
    assert_eq!(res.ranking.len(), expected.len());
    for (got, exp) in res.ranking.iter().zip(expected.iter()) {
        assert_eq!(got.rank, exp["rank"].as_u64().unwrap() as usize);
        assert_eq!(got.name, exp["name"].as_str().unwrap());
        assert_eq!(got.makespan, exp["makespan"].as_i64().unwrap());
        assert_eq!(got.delta_days, exp["deltaDays"].as_i64().unwrap());
        assert!((got.score - exp["score"].as_f64().unwrap()).abs() < 1e-9);
        assert_eq!(got.best, exp["best"].as_bool().unwrap());
    }

    let combos = combos_of(&[2, 3], None).expect("combos");
    assert_eq!(combos.len(), 6);
    assert_eq!(combos[0], vec![0, 0]);
}

#[test]
fn stdio_protocol_binary_handles_persistent_session() {
    let bin = env!("CARGO_BIN_EXE_solvarium-bridge-cli");
    let mut child = Command::new(bin)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("spawn solvarium-bridge");
    {
        let stdin = child.stdin.as_mut().expect("stdin");
        writeln!(stdin, r#"{{"cmd":"ping"}}"#).unwrap();
        writeln!(stdin, r#"{{"cmd":"quit"}}"#).unwrap();
    }
    let out = child.wait_with_output().expect("wait");
    assert!(out.status.success());
    let stdout = String::from_utf8(out.stdout).expect("utf8");
    let lines: Vec<&str> = stdout.lines().collect();
    assert_eq!(lines.len(), 2);
    let pong: Value = serde_json::from_str(lines[0]).unwrap();
    assert_eq!(pong["ok"], json!(true));
    assert_eq!(pong["version"], json!("1.8.0"));
}
