//! Golden lock & malformed-input zero-panic suite for all 28 modules ported in
//! Parity Swarms #44 (Wave 1: 12 modules) & #46 (Wave 2: 16 modules).

use std::collections::{BTreeMap, HashMap, HashSet};

use serde_json::{Value, json};
use solvarium_core::agent_brain::{build_brain, chip_node_ids, local_graph, refs_for, scope_lessons};
use solvarium_core::agent_docs_block::{DOCS_MAX_CHARS, docs_block, refs_note};
use solvarium_core::agent_follow_up::{answer_key, carry_route, last_answer_key};
use solvarium_core::agent_intents::{ANALYSIS_PRESETS, detect_analysis_intent, preset_question};
use solvarium_core::agent_key_outputs::{csv_cell, key_outputs};
use solvarium_core::agent_mentions::{
    agent_mentions, apply_at_pick, apply_pick, at_query, at_text, parse_segments, pill_text,
    split_at_mentions, strip_agent_mentions, trailing_query,
};
use solvarium_core::agent_sanitize::{find_violations, sanitize};
use solvarium_core::agent_shorthand::{expand_shorthand, phrase_scope};
use solvarium_core::agent_summary::{
    build_project_summary, detect_interfaces, detect_parade_patterns, infer_soft_codes,
};
use solvarium_core::agent_tiers::{ToolTier, caller_max, tier_of, tier_rank, tool_gate};
use solvarium_core::agent_wording::{
    ScenarioNameHint, TimeImpact, accept_into, add_multi_prereq_wording, add_multi_zone_wording,
    bulk_find_name, bulk_increase_pct, code_identified, compress_intro, compress_reduce_line,
    diagnose_driving_wording, edits_accepted_line, edits_proposed_line, estimated_impact_line,
    greeting_text, reduce_pct_line, scenario_name_from,
};
use solvarium_core::explore_deep::{
    add_gangs, crew_dur, crew_hist, crew_usage, crewable, peak_crews, with_crews,
};
use solvarium_core::memory_recall::{
    MemoryEditPayload, MemoryIndex, MemoryStoredRecord, apply_rerank, derive, keep_score,
    memory_line, memory_refs, view, with_score,
};
use solvarium_core::memory_similarity::{
    MemoryKpiSnapshot, ProjectClassSignature, class_key, class_sim, gain_of, guess_op,
    project_class, tokenize,
};
use solvarium_core::planner_policy::next_review;
use solvarium_core::plugin_cmd_diff::diff_project;
use solvarium_core::plugin_commands::{
    canon_hotkey, command_descriptors, command_id, placed_at, placement_label,
};
use solvarium_core::plugin_engine_rule::{BLOCKED, scan_rule_code, seeded_rng_seq};
use solvarium_core::plugin_manifest::{
    is_connector_scope, is_key, is_semver, parse_manifest, path_error, scope_tier, semver_cmp,
    validate_manifest,
};
use solvarium_core::plugin_policy::{
    KillListEntry, allows, effective_manifest, killed_by, licence_permits_fork, normalize_policy,
    refusal, trust_of,
};
use solvarium_core::plugin_rule_points::{
    POINTS, check_output, check_rows, cost_rollup, duration_proposal, export_file_of, field_values,
    input_of, order_of, rank_strategies, risk_config, risk_summary, schedule_input,
};
use solvarium_core::plugin_scan::scan_package;
use solvarium_core::plugin_shared_core::{
    AdapterSpec, CORE_ERRORS, check_runtime_call, scopes_of, validate_core,
};
use solvarium_core::plugin_view_tree::{normalize_result, normalize_view, view_text};
use solvarium_core::resource_demand::has_resource_demand;
use solvarium_core::solver_contract::{
    SOLVER_PROTOCOL, ScheduledActivityItem, SolverPluginMeta, compare_schedules_parity,
    is_external_solver_plugin, no_external_plugin_message, solver_contract_info,
    validate_solver_request,
};
use solvarium_core::validate::{
    CpmCheckLike, cycle_message, find_cycle, issue_lines, issue_text, new_issues, validate_project,
};
use solvarium_core::view_url::{TABS, hash_name, resolve_tab};

#[test]
fn golden_01_validate_project_full_matrix() {
    let valid = json!({
        "horizon": 100,
        "defaultCal": "5d",
        "calendars": { "5d": { "workList": [0, 1, 2, 3, 4], "horizon": 100 } },
        "resources": [{ "id": "R1", "cap": 4 }],
        "activities": [
            { "id": "A1", "dur": 5, "preds": [], "req": { "R1": 2 } },
            { "id": "A2", "dur": 3, "preds": [{ "id": "A1", "type": "FS", "lag": 1 }], "req": { "R1": 4 } }
        ]
    });
    let r = validate_project(&valid, Some(&CpmCheckLike { ok: Some(true), makespan: Some(10.0) }));
    assert!(r.ok);
    assert_eq!(r.n_errors, 0);
    assert_eq!(r.n_warnings, 0);

    let broken = json!({
        "horizon": 0,
        "defaultCal": "missing",
        "calendars": { "empty": { "workList": [], "horizon": 5 } },
        "resources": [{ "id": "R1", "cap": 2 }, { "id": "R1", "cap": -1 }],
        "activities": [
            { "id": "A1", "dur": -2, "cal": "empty", "preds": [{ "id": "GHOST", "type": "XX", "lag": "bad" }], "req": { "R1": 5, "R9": 1 } },
            { "id": "A2", "dur": 2, "cal": "empty", "preds": [{ "id": "A1", "type": "FS" }, { "id": "A1", "type": "FS" }] }
        ]
    });
    let rb = validate_project(&broken, None);
    assert!(!rb.ok);
    assert!(rb.errors.iter().any(|e| e.code == "horizon"));
    assert!(rb.errors.iter().any(|e| e.code == "resource-dup"));
    assert!(rb.errors.iter().any(|e| e.code == "capacity"));
    assert!(rb.errors.iter().any(|e| e.code == "duration"));
    assert!(rb.errors.iter().any(|e| e.code == "calendar-empty"));
    assert!(rb.errors.iter().any(|e| e.code == "link-type"));
    assert!(rb.errors.iter().any(|e| e.code == "lag"));
    assert!(rb.warnings.iter().any(|w| w.code == "link-unknown"));
    assert!(rb.warnings.iter().any(|w| w.code == "link-dup"));
    assert!(rb.warnings.iter().any(|w| w.code == "demand-over-cap"));
    assert!(rb.warnings.iter().any(|w| w.code == "demand-unknown"));
    assert!(!issue_text(&rb.errors, 2, rb.n_errors).is_empty());
    assert!(!issue_lines(&rb).is_empty());
    assert_eq!(new_issues(Some(&r), &rb, false).len(), rb.errors.len());

    let cyc_acts = vec![
        json!({ "id": "A", "preds": [{ "id": "C" }] }),
        json!({ "id": "B", "preds": [{ "id": "A" }] }),
        json!({ "id": "C", "preds": [{ "id": "B" }] }),
    ];
    let cyc = find_cycle(&cyc_acts);
    assert_eq!(cyc, Some(vec!["B".into(), "C".into(), "A".into()]));
    assert_eq!(
        cycle_message(&["B".into(), "C".into(), "A".into()]),
        "Precedence cycle detected: B -> C -> A -> B"
    );
}

#[test]
fn golden_02_resource_demand_checks() {
    assert!(!has_resource_demand(&json!({})));
    assert!(!has_resource_demand(&json!({
        "resources": [{ "id": "R1" }],
        "activities": [
            { "id": "A1", "kind": "LOE", "dur": 10, "req": { "R1": 2 } },
            { "id": "A2", "status": "Complete", "dur": 5, "req": { "R1": 3 } },
            { "id": "A3", "dur": 0, "req": { "R1": 1 } }
        ]
    })));
    assert!(has_resource_demand(&json!({
        "resources": [{ "id": "R1" }],
        "activities": [
            { "id": "A1", "status": "Active", "dur": 10, "remain": 3, "req": { "R1": 1 } }
        ]
    })));
}

#[test]
fn golden_03_plugin_manifest_validation() {
    assert!(is_key("acme.lookahead"));
    assert!(!is_key("Acme.Bad"));
    assert!(is_semver("1.2.3-rc.1"));
    assert!(!is_semver("01.2.3"));
    assert_eq!(semver_cmp("1.2.0-beta", "1.2.0"), -1);
    assert!(is_connector_scope("connectors:sap-prod"));
    assert_eq!(scope_tier("connectors:sap-prod"), Some("T3"));
    assert_eq!(scope_tier("project:read"), Some("T0"));
    assert!(path_error(Some("a/b/../c.js")).is_some());
    assert!(path_error(Some("ui/panel.js")).is_none());

    let raw = r#"{
        "key": "acme.mod",
        "name": "Acme Mod",
        "version": "1.0.0",
        "apps": ["solvarium"],
        "scopes": ["project:read", "schedule:propose"],
        "commands": [{ "id": "run", "kind": "js", "file": "run.js" }],
        "contributes": {
            "homePanel": [{ "id": "dash", "title": "Dash", "command": "run" }],
            "slashCommand": [{ "name": "acme", "description": "Run acme", "command": "run" }],
            "homeMenuItem": [{ "tab": "quick", "label": "Acme", "opens": "homePanel:dash" }]
        }
    }"#;
    let parsed = parse_manifest(raw);
    assert!(parsed.ok, "errors: {:?}", parsed.errors);
    let mut files = HashMap::new();
    files.insert("run.js".to_string(), 120usize);
    if let Some(m) = parsed.manifest.as_ref() {
        assert!(validate_manifest(m, "solvarium", Some(&files)).ok);
        files.clear();
        let miss = validate_manifest(m, "solvarium", Some(&files));
        assert!(!miss.ok);
        assert!(miss.errors[0].contains("run.js is named in the manifest"));
    }
}

#[test]
fn golden_04_plugin_policy_enforcement() {
    let pol = normalize_policy(&json!({
        "allow": "verified",
        "scopeCeiling": "T2",
        "pins": { "acme.mod": "1.0.0", "BAD": "nope" },
        "disabled": ["z.mod", "a.mod", "a.mod"]
    }));
    assert_eq!(pol.allow, "verified");
    assert_eq!(pol.disabled, vec!["a.mod", "z.mod"]);
    assert_eq!(pol.pins.get("acme.mod").map(String::as_str), Some("1.0.0"));

    let kill = vec![KillListEntry {
        key: "acme.bad".into(),
        version: Some("1.0.0".into()),
        reason: Some("CVE".into()),
    }];
    assert!(killed_by(&kill, "acme.bad", Some("1.0.0")).is_some());

    let m = json!({ "key": "acme.bad", "name": "Bad", "version": "1.0.0", "scopes": ["project:read"] });
    let r = refusal(&m, &json!({}), true, true, &kill);
    assert_eq!(r.as_ref().map(|x| x.code.as_str()), Some("killed"));

    let tr = trust_of(&json!({ "origin": { "company": true, "verified": false } }));
    assert!(tr.company && !tr.verified);

    let eff = effective_manifest(&json!({ "engine": [1], "agentTools": [2] }), &json!({ "engineRules": false }));
    assert_eq!(eff["engine"], json!([]));
    assert_eq!(eff["agentTools"], json!([2]));

    assert!(!allows(&json!({ "approval": true }), "install", "member").ok);
    assert!(allows(&json!({ "approval": true }), "install", "admin").ok);
    assert!(licence_permits_fork(Some("Apache-2.0")));
    assert!(!licence_permits_fork(Some("UNLICENSED")));
}

#[test]
fn golden_05_plugin_scan_security_rules() {
    let mut files = BTreeMap::new();
    files.insert(
        "evil.js".into(),
        "const a = import('./x');\neval('1');\nnew Function('x');\nwindow.parent.x;\nReflect.construct(A,[]);\nsetTimeout('x', 1);\nobj['a' + 'b'];\n".into(),
    );
    files.insert("bad.svg".into(), "<svg><script>alert(1)</script></svg>".into());
    files.insert("data.txt".into(), "A".repeat(70_000));
    let res = scan_package(&json!({}), &files);
    assert!(!res.ok);
    assert_eq!(res.scanned, 3);
    assert!(res.findings.iter().any(|f| f.rule == "dynamic import"));
    assert!(res.findings.iter().any(|f| f.rule == "eval"));
    assert!(res.findings.iter().any(|f| f.rule == "Function constructor"));
    assert!(res.findings.iter().any(|f| f.rule == "parent / top access"));
    assert!(res.findings.iter().any(|f| f.rule == "Reflect.construct"));
    assert!(res.findings.iter().any(|f| f.rule == "string timer"));
    assert!(res.findings.iter().any(|f| f.rule == "computed name from strings"));
    assert!(res.findings.iter().any(|f| f.rule == "script in svg"));
    assert!(res.findings.iter().any(|f| f.rule == "base64 blob over 50 KB"));
}

#[test]
fn golden_06_plugin_view_tree_and_result() {
    let v = normalize_view(&json!([
        "Hello",
        { "type": "badge", "text": "Ready", "tone": "ok" },
        { "type": "button", "label": "Apply", "propose": { "label": "Shift", "edits": [{ "id": "A1" }] } }
    ]));
    assert!(v.ok);
    let txt = view_text(v.view.as_deref().unwrap_or(&[]));
    assert_eq!(txt, "Hello\n[Ready]\n(Apply)");

    assert_eq!(normalize_result(&Value::Null).kind, "empty");
    assert_eq!(normalize_result(&json!("plain")).kind, "text");
    assert_eq!(
        normalize_result(&json!({ "proposal": { "label": "Fix", "edits": [1] } })).kind,
        "proposal"
    );
    assert_eq!(
        normalize_result(&json!({ "type": "iframe", "src": "x" })).kind,
        "error"
    );
}

#[test]
fn golden_07_solver_contract_parity() {
    let ext = SolverPluginMeta {
        id: "ortools".into(),
        name: "OR-Tools".into(),
        version: Some("1.0".into()),
        language: Some("python".into()),
        transport: Some("http".into()),
        enabled: Some(true),
        protocol: Some(SOLVER_PROTOCOL.into()),
    };
    assert!(is_external_solver_plugin(Some(&ext)));
    let info = solver_contract_info(&[ext]);
    assert!(info.has_external);
    assert_eq!(info.external_count, 1);

    let cmp = compare_schedules_parity(
        &[ScheduledActivityItem { id: "A1".into(), start: 0.0, finish: 5.0 }],
        &[ScheduledActivityItem { id: "A1".into(), start: 0.0, finish: 6.0 }],
        1e-6,
    );
    assert!(!cmp.exact);
    assert_eq!(cmp.max_delta, 1.0);
    assert!(!validate_solver_request(&Value::Null).ok);
    assert!(no_external_plugin_message().contains("No external solver plugin"));
}

#[test]
fn golden_08_agent_tiers_gate() {
    assert_eq!(tier_of("read"), ToolTier::T0);
    assert_eq!(tier_of("q:summary"), ToolTier::T0);
    assert_eq!(tier_of("q:compress_to"), ToolTier::T1);
    assert_eq!(tier_of("q:level"), ToolTier::T2);
    assert_eq!(tier_of("q:pdf_sample"), ToolTier::T3);
    assert_eq!(tier_of("totally_unknown"), ToolTier::T3);
    assert_eq!(tier_rank(ToolTier::T2), 2);
    assert_eq!(caller_max("planner"), ToolTier::T3);
    assert_eq!(caller_max("agent:risk"), ToolTier::T1);
    assert_eq!(caller_max("guest"), ToolTier::T0);
    assert!(tool_gate("propose", "mod").ok);
    assert!(!tool_gate("commit", "mod").ok);
}

#[test]
fn golden_09_agent_sanitize_rules() {
    let text = "Email bob@corp.io key ghp_1234567890abcdef1234 secret=mysecret123 path /home/devuser hex deadbeefdeadbeefdeadbeefdeadbeef";
    let hits = find_violations(text);
    assert!(hits.len() >= 5);
    let cleaned = sanitize(text);
    assert!(find_violations(&cleaned).is_empty());
}

#[test]
fn golden_10_agent_mentions_parser() {
    assert_eq!(pill_text("A1"), "#A1");
    assert_eq!(at_text("skedy"), "@skedy");
    assert_eq!(trailing_query("check #A1"), Some("A1".into()));
    assert_eq!(apply_pick("check #A1", "#A10"), "check #A10 ");
    assert_eq!(at_query("ask @sk"), Some("sk".into()));
    assert_eq!(apply_at_pick("ask @sk", "skedy"), "ask @skedy ");
    let segs = parse_segments("Fix #A1.2 and #\"Main Lift\" now");
    assert_eq!(segs.len(), 5);
    let roster = vec!["skedy".into(), "risk".into()];
    assert_eq!(split_at_mentions("@skedy check @risk ", &roster).len(), 4);
    assert_eq!(agent_mentions("@skedy @risk @skedy", &roster), vec!["skedy", "risk"]);
    assert_eq!(strip_agent_mentions("@skedy: check float", &roster), "check float");
}

#[test]
fn golden_11_memory_similarity() {
    assert_eq!(tokenize("Crash the piling foundations by 2 days"), vec!["crash", "piling", "foundation"]);
    assert_eq!(guess_op("split the foundation work"), "split_activity");
    assert_eq!(guess_op("weather monsoon downtime"), "weather_downtime");
    let c1 = ProjectClassSignature { project_type: "offshore".into(), size: "s".into(), cal: "7d".into(), eng: "airl".into() };
    let c2 = ProjectClassSignature { project_type: "construction".into(), size: "m".into(), cal: "6d".into(), eng: "airl".into() };
    assert_eq!(class_key(&c1), "offshore/s/7d/airl");
    assert_eq!(class_sim(&c1, &c1), 1.0);
    assert!(class_sim(&c1, &c2) > 0.5 && class_sim(&c1, &c2) < 1.0);
    let g = gain_of(
        Some(&MemoryKpiSnapshot { finish: Some(100.0), ..Default::default() }),
        Some(&MemoryKpiSnapshot { finish: Some(90.0), ..Default::default() }),
    );
    assert_eq!(g, Some(0.1));
    assert!(project_class(&Value::Null, None).is_none());
}

#[test]
fn golden_12_memory_recall_index() {
    let cls = ProjectClassSignature { project_type: "offshore".into(), size: "s".into(), cal: "7d".into(), eng: "airl".into() };
    let mut rec = MemoryStoredRecord {
        id: "r1".into(),
        c: cls.clone(),
        q: "Add crane crew to topside".into(),
        sc: vec!["topside".into()],
        ed: MemoryEditPayload { op: "set_resource".into(), v: json!(2), s: "topside".into(), m: "Add 2 crane".into() },
        kb: Some(MemoryKpiSnapshot { finish: Some(200.0), ..Default::default() }),
        ka: Some(MemoryKpiSnapshot { finish: Some(180.0), ..Default::default() }),
        u: "d".into(),
        out: "accepted".into(),
        src: "user".into(),
        t: Some(1_700_000_000_000.0),
        lid: None,
        why: Some("Resolved bottleneck".into()),
        tk: Vec::new(),
        g: None,
        w: 0.0,
        ck: String::new(),
        ek: String::new(),
        i: 0,
        ci: 0,
    };
    derive(&mut rec);
    assert!(keep_score(rec.w, rec.g, rec.t, 1_700_000_000_000.0) > 1.0);
    let mut idx = MemoryIndex::new();
    idx.rebuild(vec![rec.clone()]);
    let hits = idx.recall(&cls, &["topside".into(), "op:set_resource".into()], 3, Some(1_700_000_000_000.0), None);
    assert_eq!(hits.len(), 1);
    let best = idx.best(&cls, 3, Some(1_700_000_000_000.0), Some("set_resource"));
    assert_eq!(best.len(), 1);
    let scored = vec![with_score(&hits[0])];
    let mut rerank_scores = HashMap::new();
    rerank_scores.insert("r1".into(), 0.8);
    let rr = apply_rerank(&scored, Some(&rerank_scores), Some(1), 0.5);
    assert_eq!(rr[0].score, 0.9);
    let v = view(&rec);
    assert!(memory_line(&v).contains("finish 200d → 180d (−10 %)"));
    assert_eq!(memory_refs(&[v]).len(), 1);
}

#[test]
fn golden_13_malformed_input_zero_panic_sweep() {
    let weird_values = [
        Value::Null,
        json!(true),
        json!(42),
        json!(""),
        json!([]),
        json!({ "activities": "not-an-array", "resources": 123, "horizon": -5 }),
        json!({ "key": 999, "apps": [1, 2], "contributes": "bad", "scopes": [null] }),
    ];
    for v in &weird_values {
        let _ = validate_project(v, None);
        let _ = has_resource_demand(v);
        let _ = validate_manifest(v, "solvarium", None);
        let _ = normalize_policy(v);
        let _ = refusal(v, v, false, false, &[]);
        let _ = trust_of(v);
        let _ = effective_manifest(v, v);
        let _ = allows(v, "unknown", "viewer");
        let _ = normalize_view(v);
        let _ = normalize_result(v);
        let _ = validate_solver_request(v);
        let _ = project_class(v, None);
        // Wave 2 zero-panic sweep
        let _ = schedule_input(v, Some(v));
        let _ = input_of("priority.rule", v, v);
        let _ = check_output("priority.rule", v, v);
        let _ = order_of(v, v);
        let _ = check_rows(v);
        let _ = field_values(v);
        let _ = duration_proposal(v, v);
        let _ = risk_summary(v);
        let _ = risk_config(v);
        let _ = cost_rollup(v, v);
        let _ = export_file_of(v);
        let _ = diff_project(v, v);
        let _ = scopes_of(v, "solvarium");
        let _ = command_descriptors(v, &HashSet::new());
        let _ = placement_label(v, "ribbon.group");
        let _ = build_project_summary(v);
        let _ = add_gangs(v, None, 0.0, &HashSet::new());
        let _ = with_crews(v, &HashMap::new());
        let _ = peak_crews(v);
        let _ = crew_hist(v, 4, None);
        let _ = next_review(v, v, Some(0.5), false);
        let _ = key_outputs(v);
    }
    for s in ["", "\0\x01\x02", "🚀 #\"unclosed", "@@@@ ###", "C:\\", "\\\\"] {
        let _ = parse_manifest(s);
        let _ = path_error(Some(s));
        let _ = find_violations(s);
        let _ = sanitize(s);
        let _ = parse_segments(s);
        let _ = trailing_query(s);
        let _ = at_query(s);
        let _ = tokenize(s);
        let _ = guess_op(s);
        // Wave 2 string zero-panic sweep
        let _ = scan_rule_code(Some(s));
        let _ = canon_hotkey(s);
        let _ = hash_name(s);
        let _ = resolve_tab(Some(s));
        let _ = scenario_name_from(Some(s), &ScenarioNameHint::default());
        let _ = expand_shorthand(Some(s));
        let _ = phrase_scope(&Value::Null, s);
        let _ = detect_analysis_intent(s);
        let _ = preset_question(s, None);
        let _ = carry_route(Some(s), Some(s));
    }
}

#[test]
fn golden_14_plugin_rule_points() {
    assert_eq!(POINTS.len(), 10);
    let proj = json!({
        "name": "Offshore",
        "dataDate": 5,
        "defaultCal": "5d",
        "activities": [
            {"id": "A1", "name": "Mob", "wbs": "W1", "dur": 4, "preds": [], "req": {"R1": 1}},
            {"id": "A2", "name": "Lift", "wbs": "W2", "dur": 6, "preds": [{"id": "A1", "type": "FS", "lag": 1}], "req": {"R1": 2}}
        ],
        "resources": [{"id": "R1", "name": "HLV", "cap": 2, "rate": 1000}]
    });
    let inp = input_of("priority.rule", &proj, &json!({"cpm": {"ok": true, "ES": {"A1": 0, "A2": 5}, "LS": {"A1": 0, "A2": 5}, "makespanWd": 11}}));
    assert_eq!(check_output("priority.rule", &json!({"keys": {"A1": 1, "A2": 2}}), &inp), "");
    assert_eq!(order_of(&inp, &json!({"keys": {"A1": 2, "A2": 1}})), vec!["A2", "A1"]);
    assert_eq!(check_output("export.format", &json!({"name": "plan.csv", "text": "a,b", "mime": "text/csv"}), &inp), "");
    assert!(!check_output("export.format", &json!({"name": "../bad", "text": ""}), &inp).is_empty());
    let dp = duration_proposal(&proj, &json!({"durations": {"A1": 5, "A2": 6}}));
    assert_eq!(dp["rows"].as_array().map(Vec::len), Some(1));
    let cr = cost_rollup(&proj, &json!({"costs": {"A1": 100, "A2": 300}}));
    assert_eq!(cr["total"], json!(400.0));
    let ranked = rank_strategies(&[json!({"id": "s1"}), json!({"id": "s2"})], &json!({"scores": {"s1": 10, "s2": 5}}));
    assert_eq!(ranked[0]["id"], json!("s2"));
    let rs = risk_summary(&json!({"ok": true, "seed": 7, "finish": [[10, 12, 15, 20, 25]], "wdIdx": [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25]}));
    assert_eq!(rs.as_ref().and_then(|v| v["p80"].as_f64()), Some(20.0));
}

#[test]
fn golden_15_plugin_engine_rule_scan_and_rng() {
    assert_eq!(BLOCKED.len(), 29);
    assert!(scan_rule_code(Some("return { order: input.activities.map(a => a.id) };")).ok);
    assert!(!scan_rule_code(Some("return { x: Math.random() };")).ok);
    assert!(!scan_rule_code(Some("eval('1')")).ok);
    assert!(!scan_rule_code(Some("globalThis.x")).ok);
    let seq = seeded_rng_seq(42, 3);
    assert_eq!(seq.len(), 3);
    assert_eq!(seq, seeded_rng_seq(42, 3));
}

#[test]
fn golden_16_plugin_cmd_diff() {
    let before = json!({"activities": [{"id": "A1", "name": "Cut", "dur": 3, "preds": []}, {"id": "A2", "name": "Old", "dur": 2, "preds": []}]});
    let after = json!({"activities": [{"id": "A1", "name": "Cut", "dur": 5, "preds": []}, {"id": "A3", "name": "New", "dur": 4, "preds": [{"id": "A1", "type": "SS", "lag": 1}]}]});
    let rows = diff_project(&before, &after);
    assert_eq!(rows.len(), 3);
    assert_eq!(rows[0].what, "duration");
    assert_eq!(rows[1].what, "added");
    assert_eq!(rows[2].what, "removed");
}

#[test]
fn golden_17_plugin_shared_core() {
    assert_eq!(CORE_ERRORS.len(), 11);
    let adapter = AdapterSpec {
        app: "solvarium".into(),
        scopes: vec!["schedule:read".into()],
        methods: HashMap::from([("schedule.get".into(), Some("schedule:read".into()))]),
    };
    let manifest = json!({"key": "acme.pack", "name": "Pack", "version": "1.0.0", "apps": ["solvarium"], "scopes": ["schedule:read"]});
    assert!(validate_core(&manifest, &adapter).ok);
    let info = check_runtime_call(&adapter, &manifest, &json!({"v": 1, "id": 9, "method": "runtime.info"}));
    assert_eq!(info["ok"], json!(true));
    let denied = check_runtime_call(&adapter, &json!({"key": "acme.pack", "version": "1.0.0", "scopes": []}), &json!({"v": 1, "id": 10, "method": "schedule.get"}));
    assert_eq!(denied["error"]["code"], json!("SCOPE_DENIED"));
}

#[test]
fn golden_18_plugin_commands() {
    assert_eq!(command_id("acme.pack", "run"), "x:acme.pack:run");
    assert_eq!(canon_hotkey("cmd + shift + p"), "Ctrl+Shift+P");
    let rec = json!({
        "manifest": {
            "key": "acme.pack",
            "name": "Pack",
            "version": "1.0.0",
            "commands": [{
                "id": "run",
                "kind": "spider-script",
                "file": "run.sps",
                "placements": [{"at": "ribbon.group", "tab": "risk", "label": "Run Risk", "hotkey": "Ctrl+Shift+P"}]
            }]
        }
    });
    let taken: HashSet<String> = HashSet::from(["Ctrl+Shift+P".to_string()]);
    let descs = command_descriptors(&rec, &taken);
    assert_eq!(descs.len(), 1);
    assert!(descs[0]["hotkey"].is_null());
    assert_eq!(placed_at(&descs, "ribbon.group", Some("analyse"), None).len(), 1);
    assert_eq!(placement_label(&descs[0], "ribbon.group"), "Run Risk");
}

#[test]
fn golden_19_view_url() {
    assert_eq!(TABS.len(), 26);
    assert_eq!(hash_name("forensics"), "solvaforensic");
    assert_eq!(resolve_tab(Some("SolvaForensic")).tab, "forensics");
    assert_eq!(resolve_tab(Some("weather")).sub.as_deref(), Some("weather"));
    assert_eq!(resolve_tab(Some("nope")).unknown, Some(true));
}

#[test]
fn golden_20_agent_brain() {
    let chips = vec![json!({"kind": "wbs", "id": "W1", "label": "Marine"})];
    assert_eq!(chip_node_ids("P1", &chips), vec!["w:P1/W1", "n:marine"]);
    let entries = vec![json!({
        "code": "P1", "name": "Alpha", "version": "V1",
        "project": {
            "resources": [{"id": "R1", "name": "Crane"}],
            "activities": [
                {"id": "A1", "name": "Lift", "wbs": "Marine", "req": {"R1": 1}, "preds": []},
                {"id": "A2", "name": "Weld", "wbs": "Marine", "req": {}, "preds": [{"id": "A1"}]}
            ]
        }
    })];
    let b = build_brain(&entries, &[]);
    let lg = local_graph(&b, "a:P1/A1", 1);
    assert!(lg.nodes.iter().any(|n| n.id == "a:P1/A2"));
    let refs = refs_for(&json!({"project": "Alpha", "version": "V1"}), &chips, &[], "DCMA pass");
    assert!(refs.iter().any(|r| r["kind"] == json!("check")));
    let lessons = vec![json!({"id": "L1", "when": 100, "nodes": ["n:marine"]})];
    assert_eq!(scope_lessons(&lessons, "P1", &[json!({"id": "A1", "wbs": "Marine"})], 3).len(), 1);
}

#[test]
fn golden_21_agent_wording() {
    assert!(greeting_text().contains("Skedy"));
    assert_eq!(edits_proposed_line(3), "3 Edits proposed");
    assert_eq!(edits_accepted_line(3), "3 Edits accepted");
    assert_eq!(
        scenario_name_from(Some("Increase #piling by 15%"), &ScenarioNameHint::default()),
        "Piling 15% Longer"
    );
    assert_eq!(
        estimated_impact_line(Some(&TimeImpact { delta: 4.0, before: json!(100), after: json!(104) }), "d"),
        Some("Estimated time impact: 100d → 104d (+4d)".to_string())
    );
    assert!(diagnose_driving_wording("A2", "A1").contains("driving the start date"));
    assert!(compress_intro("A5").contains("target activity"));
    assert_eq!(compress_reduce_line("A1", &json!(10), &json!(8)), "Reduce #A1 from 10 days to 8 days");
    assert!(code_identified("CON", 1).contains("1 activity"));
    assert!(bulk_find_name("Pour", 4).contains("Found 4 activities"));
    assert!(bulk_increase_pct("Pour", 4, &json!(10)).contains("10%"));
    assert!(reduce_pct_line("#CON", &json!(15)).contains("15%"));
    assert!(add_multi_prereq_wording("A", "B", "C").contains("prerequisite"));
    assert!(add_multi_zone_wording("QA", Some("W1"), &json!(2), "A", "B").contains("#W1"));
    let acc = accept_into(&[], None, &json!({"id": "s1", "name": "New"}), false);
    assert_eq!(acc["activeId"], json!("s1"));
}

#[test]
fn golden_22_agent_shorthand() {
    assert_eq!(
        expand_shorthand(Some("HLV mob slips ten days")),
        "delay mobilise heavy lift vessel by 10 days"
    );
    assert_eq!(
        expand_shorthand(Some("The dive support vessel arrives 2 weeks late")),
        "delay mobilise dive support vessel by 2 weeks"
    );
    let proj = json!({"activities": [{"id": "A1", "name": "Pile installation and grouting"}, {"id": "A2", "name": "Mobilise pile barge"}]});
    let scoped = phrase_scope(&proj, "delay pile installation by 3 days");
    assert_eq!(scoped.as_ref().map(Vec::len), Some(1));
}

#[test]
fn golden_23_agent_intents() {
    assert_eq!(ANALYSIS_PRESETS.len(), 19);
    for p in ANALYSIS_PRESETS {
        assert_eq!(detect_analysis_intent(p.q), Some(p.key));
    }
    assert_eq!(detect_analysis_intent("hello world"), None);
    assert_eq!(preset_question("Trace {act}", None), "Trace A1");
}

#[test]
fn golden_24_agent_summary() {
    let proj = json!({
        "name": "Bridge",
        "resources": [{"id": "R1", "name": "Crew", "cap": 4}],
        "activities": [
            {"id": "A1", "name": "Pour Deck - Zone 1", "dur": 5, "wbs": "Zone 1", "codes": ["CON"], "preds": []},
            {"id": "A2", "name": "Pour Deck - Zone 2", "dur": 5, "wbs": "Zone 2", "codes": ["CON"], "preds": [{"id": "A1"}]}
        ]
    });
    let sum = build_project_summary(&proj);
    assert_eq!(sum.activity_count, 2);
    assert_eq!(sum.interfaces, vec!["A2"]);
    assert!(!infer_soft_codes(&proj).is_empty());
    assert_eq!(detect_parade_patterns(&proj).len(), 1);
    assert_eq!(detect_interfaces(&proj).len(), 1);
}

#[test]
fn golden_25_explore_deep() {
    assert_eq!(crew_dur(10.0, 2.0), 10);
    assert_eq!(crew_dur(10.0, 4.0), 6);
    assert!(crewable(&json!({"dur": 5, "status": "NotStart"})));
    assert!(!crewable(&json!({"dur": 2})));
    let proj = json!({"horizon": 20, "resources": [], "activities": [{"id": "A1", "dur": 10, "req": {}}]});
    let g = add_gangs(&proj, Some(4.0), 750.0, &HashSet::new());
    let mut crews = HashMap::new();
    crews.insert("A1".to_string(), 4.0);
    let g2 = with_crews(&g, &crews);
    assert_eq!(g2["activities"][0]["dur"], json!(6));
    let res = json!({"makespan": 5, "usage": {"_LAB": [2, 4, 4, 2, 1, 0]}});
    assert_eq!(crew_usage(&res).len(), 6);
    assert_eq!(peak_crews(&res), 4);
    assert_eq!(crew_hist(&res, 3, None), vec![4, 4, 1]);
}

#[test]
fn golden_26_agent_docs_block() {
    let refs = vec![
        json!({"name": "Claim.pdf", "kind": "document", "pages": 2, "text": "Notice text", "facts": {"dated": {"iso": "2026-06-01"}, "clauses": ["20.1"]}}),
        json!({"name": "Cost.xlsx", "kind": "sheet", "sheets": ["S1", "S2"]}),
    ];
    assert!(refs_note(&refs).contains("2 sheets"));
    let blk = docs_block(&refs, DOCS_MAX_CHARS);
    assert!(blk.contains("Claim.pdf"));
    assert!(docs_block(&refs, 30).contains("[the document text is cut here]"));
}

#[test]
fn golden_27_planner_policy() {
    let proj = json!({
        "dataDate": 10,
        "resources": [{"id": "R1", "cap": 1}],
        "activities": [
            {"id": "A1", "preds": [], "req": {"R1": 1}},
            {"id": "A2", "preds": [], "req": {"R1": 1}},
            {"id": "A3", "preds": [], "req": {"R1": 1}}
        ]
    });
    let plan = json!({"S": {"A1": 0, "A2": 0, "A3": 0}, "F": {"A1": 5, "A2": 5, "A3": 5}});
    let rec = next_review(&proj, &plan, Some(0.9), false);
    assert_eq!(rec.action, "Check logic");
}

#[test]
fn golden_28_agent_key_outputs() {
    assert_eq!(csv_cell(Some(&json!("=1+1"))), "'=1+1");
    let msg = json!({
        "role": "agent",
        "proposal": {"status": "pending", "matches": ["A1"], "rows": [{"id": "A1", "name": "Cut", "field": "dur", "before": 5, "after": 7}]},
        "refs": [{"kind": "screen", "label": "Gantt", "to": ["gantt"]}],
        "sources": [{"n": 1, "cite": "Spec 1", "factId": "f1"}],
        "skillRun": {"title": "Audit", "file": "audit.md", "markdown": "# Ok"},
        "text": "x".repeat(401)
    });
    assert_eq!(key_outputs(&msg).len(), 5);
}

#[test]
fn golden_29_agent_follow_up() {
    let msgs = vec![json!({"role": "agent", "record": {"key": "quality"}})];
    assert_eq!(last_answer_key(&msgs).as_deref(), Some("quality"));
    assert_eq!(carry_route(Some("quality"), Some("show the top 5 of those")).as_deref(), Some("quality"));
    assert_eq!(carry_route(Some("quality"), Some("export baseline")), None);
    assert_eq!(
        answer_key::<fn(&str) -> Option<String>, fn(&str) -> bool>(&msgs, "which of them?", None, None).as_deref(),
        Some("quality")
    );
}
