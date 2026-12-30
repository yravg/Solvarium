//! Golden lock & malformed-input zero-panic suite for all 28 modules ported in
//! Parity Swarms #44 (Wave 1: 12 modules) & #46 (Wave 2: 16 modules).

use std::collections::{BTreeMap, HashMap, HashSet};

use serde_json::{Value, json};
use solvarium_core::agent_brain::{
    build_brain, chip_node_ids, local_graph, refs_for, scope_lessons,
};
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
    let r = validate_project(
        &valid,
        Some(&CpmCheckLike {
            ok: Some(true),
            makespan: Some(10.0),
        }),
    );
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

    let m =
        json!({ "key": "acme.bad", "name": "Bad", "version": "1.0.0", "scopes": ["project:read"] });
    let r = refusal(&m, &json!({}), true, true, &kill);
    assert_eq!(r.as_ref().map(|x| x.code.as_str()), Some("killed"));

    let tr = trust_of(&json!({ "origin": { "company": true, "verified": false } }));
    assert!(tr.company && !tr.verified);

    let eff = effective_manifest(
        &json!({ "engine": [1], "agentTools": [2] }),
        &json!({ "engineRules": false }),
    );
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
    files.insert(
        "bad.svg".into(),
        "<svg><script>alert(1)</script></svg>".into(),
    );
    files.insert("data.txt".into(), "A".repeat(70_000));
    let res = scan_package(&json!({}), &files);
    assert!(!res.ok);
    assert_eq!(res.scanned, 3);
    assert!(res.findings.iter().any(|f| f.rule == "dynamic import"));
    assert!(res.findings.iter().any(|f| f.rule == "eval"));
    assert!(
        res.findings
            .iter()
            .any(|f| f.rule == "Function constructor")
    );
    assert!(res.findings.iter().any(|f| f.rule == "parent / top access"));
    assert!(res.findings.iter().any(|f| f.rule == "Reflect.construct"));
    assert!(res.findings.iter().any(|f| f.rule == "string timer"));
    assert!(
        res.findings
            .iter()
            .any(|f| f.rule == "computed name from strings")
    );
    assert!(res.findings.iter().any(|f| f.rule == "script in svg"));
    assert!(
        res.findings
            .iter()
            .any(|f| f.rule == "base64 blob over 50 KB")
    );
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
        &[ScheduledActivityItem {
            id: "A1".into(),
            start: 0.0,
            finish: 5.0,
        }],
        &[ScheduledActivityItem {
            id: "A1".into(),
            start: 0.0,
            finish: 6.0,
        }],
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
    assert_eq!(
        agent_mentions("@skedy @risk @skedy", &roster),
        vec!["skedy", "risk"]
    );
    assert_eq!(
        strip_agent_mentions("@skedy: check float", &roster),
        "check float"
    );
}

#[test]
fn golden_11_memory_similarity() {
    assert_eq!(
        tokenize("Crash the piling foundations by 2 days"),
        vec!["crash", "piling", "foundation"]
    );
    assert_eq!(guess_op("split the foundation work"), "split_activity");
    assert_eq!(guess_op("weather monsoon downtime"), "weather_downtime");
    let c1 = ProjectClassSignature {
        project_type: "offshore".into(),
        size: "s".into(),
        cal: "7d".into(),
        eng: "airl".into(),
    };
    let c2 = ProjectClassSignature {
        project_type: "construction".into(),
        size: "m".into(),
        cal: "6d".into(),
        eng: "airl".into(),
    };
    assert_eq!(class_key(&c1), "offshore/s/7d/airl");
    assert_eq!(class_sim(&c1, &c1), 1.0);
    assert!(class_sim(&c1, &c2) > 0.5 && class_sim(&c1, &c2) < 1.0);
    let g = gain_of(
        Some(&MemoryKpiSnapshot {
            finish: Some(100.0),
            ..Default::default()
        }),
        Some(&MemoryKpiSnapshot {
            finish: Some(90.0),
            ..Default::default()
        }),
    );
    assert_eq!(g, Some(0.1));
    assert!(project_class(&Value::Null, None).is_none());
}

#[test]
fn golden_12_memory_recall_index() {
    let cls = ProjectClassSignature {
        project_type: "offshore".into(),
        size: "s".into(),
        cal: "7d".into(),
        eng: "airl".into(),
    };
    let mut rec = MemoryStoredRecord {
        id: "r1".into(),
        c: cls.clone(),
        q: "Add crane crew to topside".into(),
        sc: vec!["topside".into()],
        ed: MemoryEditPayload {
            op: "set_resource".into(),
            v: json!(2),
            s: "topside".into(),
            m: "Add 2 crane".into(),
        },
        kb: Some(MemoryKpiSnapshot {
            finish: Some(200.0),
            ..Default::default()
        }),
        ka: Some(MemoryKpiSnapshot {
            finish: Some(180.0),
            ..Default::default()
        }),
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
    let hits = idx.recall(
        &cls,
        &["topside".into(), "op:set_resource".into()],
        3,
        Some(1_700_000_000_000.0),
        None,
    );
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
    for s in [
        "",
        "\0\x01\x02",
        "🚀 #\"unclosed",
        "@@@@ ###",
        "C:\\",
        "\\\\",
    ] {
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
    let inp = input_of(
        "priority.rule",
        &proj,
        &json!({"cpm": {"ok": true, "ES": {"A1": 0, "A2": 5}, "LS": {"A1": 0, "A2": 5}, "makespanWd": 11}}),
    );
    assert_eq!(
        check_output("priority.rule", &json!({"keys": {"A1": 1, "A2": 2}}), &inp),
        ""
    );
    assert_eq!(
        order_of(&inp, &json!({"keys": {"A1": 2, "A2": 1}})),
        vec!["A2", "A1"]
    );
    assert_eq!(
        check_output(
            "export.format",
            &json!({"name": "plan.csv", "text": "a,b", "mime": "text/csv"}),
            &inp
        ),
        ""
    );
    assert!(
        !check_output(
            "export.format",
            &json!({"name": "../bad", "text": ""}),
            &inp
        )
        .is_empty()
    );
    let dp = duration_proposal(&proj, &json!({"durations": {"A1": 5, "A2": 6}}));
    assert_eq!(dp["rows"].as_array().map(Vec::len), Some(1));
    let cr = cost_rollup(&proj, &json!({"costs": {"A1": 100, "A2": 300}}));
    assert_eq!(cr["total"], json!(400.0));
    let ranked = rank_strategies(
        &[json!({"id": "s1"}), json!({"id": "s2"})],
        &json!({"scores": {"s1": 10, "s2": 5}}),
    );
    assert_eq!(ranked[0]["id"], json!("s2"));
    let rs = risk_summary(
        &json!({"ok": true, "seed": 7, "finish": [[10, 12, 15, 20, 25]], "wdIdx": [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25]}),
    );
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
    let info = check_runtime_call(
        &adapter,
        &manifest,
        &json!({"v": 1, "id": 9, "method": "runtime.info"}),
    );
    assert_eq!(info["ok"], json!(true));
    let denied = check_runtime_call(
        &adapter,
        &json!({"key": "acme.pack", "version": "1.0.0", "scopes": []}),
        &json!({"v": 1, "id": 10, "method": "schedule.get"}),
    );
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
    assert_eq!(
        placed_at(&descs, "ribbon.group", Some("analyse"), None).len(),
        1
    );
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
    let refs = refs_for(
        &json!({"project": "Alpha", "version": "V1"}),
        &chips,
        &[],
        "DCMA pass",
    );
    assert!(refs.iter().any(|r| r["kind"] == json!("check")));
    let lessons = vec![json!({"id": "L1", "when": 100, "nodes": ["n:marine"]})];
    assert_eq!(
        scope_lessons(&lessons, "P1", &[json!({"id": "A1", "wbs": "Marine"})], 3).len(),
        1
    );
}

#[test]
fn golden_21_agent_wording() {
    assert!(greeting_text().contains("Skedy"));
    assert_eq!(edits_proposed_line(3), "3 Edits proposed");
    assert_eq!(edits_accepted_line(3), "3 Edits accepted");
    assert_eq!(
        scenario_name_from(
            Some("Increase #piling by 15%"),
            &ScenarioNameHint::default()
        ),
        "Piling 15% Longer"
    );
    assert_eq!(
        estimated_impact_line(
            Some(&TimeImpact {
                delta: 4.0,
                before: json!(100),
                after: json!(104)
            }),
            "d"
        ),
        Some("Estimated time impact: 100d → 104d (+4d)".to_string())
    );
    assert!(diagnose_driving_wording("A2", "A1").contains("driving the start date"));
    assert!(compress_intro("A5").contains("target activity"));
    assert_eq!(
        compress_reduce_line("A1", &json!(10), &json!(8)),
        "Reduce #A1 from 10 days to 8 days"
    );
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
    let proj =
        json!({"horizon": 20, "resources": [], "activities": [{"id": "A1", "dur": 10, "req": {}}]});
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
    assert_eq!(
        carry_route(Some("quality"), Some("show the top 5 of those")).as_deref(),
        Some("quality")
    );
    assert_eq!(carry_route(Some("quality"), Some("export baseline")), None);
    assert_eq!(
        answer_key::<fn(&str) -> Option<String>, fn(&str) -> bool>(
            &msgs,
            "which of them?",
            None,
            None
        )
        .as_deref(),
        Some("quality")
    );
}

// =========================================================================
// Wave 3 Golden Lock Tests (Parity Swarm #47 — 20 modules + malformed sweep)
// =========================================================================

#[test]
fn golden_30_plugin_make_mod() {
    use solvarium_core::plugin_make_mod::{
        ModPlan, check_draft, coerce_plan, draft_of, files_of, plan_from_model, plan_from_text,
        preview_of, wants_make_mod,
    };
    assert!(wants_make_mod(
        "Make a mod that warns if finish slips more than 5 days"
    ));
    assert!(!wants_make_mod("show critical path"));

    let p = plan_from_text("create a mod /top-crit showing top 6 critical activities");
    assert!(p.ok);
    let plan = p.plan.unwrap();
    assert_eq!(
        plan,
        ModPlan::Slash {
            name: "top-crit".into(),
            filter: "critical".into(),
            limit: 6,
        }
    );
    let draft = draft_of(&plan);
    assert_eq!(draft.tier, "T0");
    assert!(files_of(&draft).contains_key("mod.js"));
    let chk = check_draft(&draft);
    assert!(chk.ok, "errors: {:?}", chk.errors);

    let pv = preview_of(&draft, None);
    assert_eq!(pv.note.key, "ws.mods.mk_pv_none");

    let from_model =
        plan_from_model("Here you go: {\"template\":\"panel\",\"filter\":\"longest\",\"limit\":8}");
    assert_eq!(
        from_model,
        Some(ModPlan::Panel {
            filter: "longest".into(),
            limit: 8,
        })
    );
    assert!(!coerce_plan(&json!({"template": "band", "threshold": 999})).ok);
}

#[test]
fn golden_31_plugin_guard() {
    use solvarium_core::plugin_guard::{
        MethodArgSpec, MethodSpec, RateLimiter, check_call, default_limits, fits, ids_of,
        tier_of_call,
    };
    use std::collections::{HashMap, HashSet};

    assert!(fits("string", &json!("abc")));
    assert!(!fits("number", &json!("abc")));
    assert!(fits("string | null", &Value::Null));
    assert!(fits("\"FS\" | \"SS\"", &json!("SS")));
    assert_eq!(
        ids_of(
            "changes.propose",
            &[json!({"edits": [{"activityId": "A10"}]})]
        ),
        vec!["A10"]
    );

    let mut methods = HashMap::new();
    methods.insert(
        "activities.get".into(),
        MethodSpec {
            scope: Some("schedule:read".into()),
            write_scope: None,
            args: vec![MethodArgSpec {
                name: "id".into(),
                r#type: "string".into(),
                optional: false,
            }],
        },
    );
    let scopes: HashSet<String> = ["schedule:read".into()].into_iter().collect();
    assert_eq!(
        tier_of_call("activities.get", &[json!("A1")], &scopes, &methods),
        "T0"
    );
    let mut rl = RateLimiter::new();
    let ok = check_call(
        &json!({"v": 1, "id": 1, "method": "activities.get", "args": ["A1"]}),
        "ext.one",
        &scopes,
        &methods,
        "planner",
        "planner",
        false,
        1000,
        &default_limits(),
        &mut rl,
    );
    assert!(ok.ok);
}

#[test]
fn golden_32_plugin_wasm_rule() {
    use solvarium_core::plugin_wasm_rule::{DEFAULT_FUEL, instrument, wasm_hash};

    assert_eq!(DEFAULT_FUEL, 50_000_000);
    let minimal = vec![
        0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x01, 0x05, 0x01, 0x60, 0x00, 0x01, 0x7f,
        0x03, 0x02, 0x01, 0x00, 0x07, 0x05, 0x01, 0x01, b'f', 0x00, 0x00, 0x0a, 0x06, 0x01, 0x04,
        0x00, 0x41, 0x2a, 0x0b,
    ];
    let h = wasm_hash(&minimal);
    assert_eq!(h.len(), 8);
    let r = instrument(&minimal);
    assert!(r.ok, "err: {}", r.error);
    assert!(r.bytes.unwrap().windows(6).any(|w| w == b"__fuel"));
    assert!(!instrument(&[0x00, 0x61]).ok);
}

#[test]
fn golden_33_plugin_ext_edits() {
    use solvarium_core::plugin_ext_edits::{apply_ext, ext_change};

    let proj = json!({
        "defaultCal": "std",
        "calendars": { "std": {} },
        "activities": [
            { "id": "A1", "name": "Start", "dur": 5, "preds": [] },
            { "id": "A2", "name": "Finish", "dur": 3, "preds": [{ "id": "A1", "type": "FS", "lag": 0 }] }
        ]
    });
    let cs = json!({
        "edits": [{
            "field": "insert_activity",
            "activityId": "A1B",
            "after": { "name": "QA Check", "dur": 2, "preds": [{ "id": "A1" }] }
        }]
    });
    let r = ext_change(&proj, &cs, |_| Some(5), |_| Ok(()));
    assert!(r.ok);
    let applied = apply_ext(&proj, r.structural.as_ref().unwrap());
    assert_eq!(applied["activities"].as_array().unwrap().len(), 3);
}

#[test]
fn golden_34_plugin_dev_editor() {
    use solvarium_core::plugin_dev_editor::{highlight, lint, mode_of};

    assert_eq!(mode_of("panel.js"), "js");
    assert_eq!(mode_of("view.html"), "html");
    assert_eq!(mode_of("theme.css"), "css");
    let hl = highlight("const a = sol.cpm.current();", "js");
    assert!(hl[0].iter().any(|s| s.c == "k" && s.x == "const"));
    assert!(hl[0].iter().any(|s| s.c == "m" && s.x == "sol"));
    let diags = lint("function f() { return [1, 2; }", "js", "panel.js");
    assert!(!diags.is_empty());
}

#[test]
fn golden_35_engine_arcl() {
    use solvarium_core::arcl::{
        ArclActivity, ArclCalendar, ArclDomain, ArclProject, ArclResource, ArclSetupTime,
        ArclSkills, ArclTimeWindow, FeatureVector, SimpleCpm, arcl_place, detect_class,
        extract_features, skill_check, weighted_order,
    };
    use std::collections::{BTreeMap, HashMap};

    let mut cals = HashMap::new();
    cals.insert(
        "c7".into(),
        ArclCalendar {
            is_work: vec![1; 40],
            week: vec![1; 7],
        },
    );
    let proj = ArclProject {
        horizon: 30,
        default_cal: "c7".into(),
        calendars: cals,
        resources: vec![ArclResource {
            id: "R1".into(),
            name: "Crane".into(),
            cap: 1,
        }],
        activities: vec![
            ArclActivity {
                id: "A".into(),
                name: "Lift 1".into(),
                dur: 3,
                preds: vec![],
                req: HashMap::from([("R1".into(), 1)]),
                cal: None,
            },
            ArclActivity {
                id: "B".into(),
                name: "Lift 2".into(),
                dur: 2,
                preds: vec![],
                req: HashMap::from([("R1".into(), 1)]),
                cal: None,
            },
        ],
        domain: Some(ArclDomain {
            kind: Some("manufacturing".into()),
            time_windows: Some(HashMap::from([(
                "B".into(),
                ArclTimeWindow {
                    release: Some(1),
                    due: Some(6),
                },
            )])),
            urgency: None,
            skills: Some(ArclSkills {
                resources: HashMap::from([("R1".into(), vec!["rigging".into()])]),
                needs: HashMap::from([("A".into(), vec!["rigging".into()])]),
            }),
            setup_times: Some(vec![ArclSetupTime {
                res: "R1".into(),
                from: "A".into(),
                to: "B".into(),
                dur: 2,
            }]),
        }),
    };
    assert!(skill_check(&proj).ok);
    let placed = arcl_place(&proj, &["A".into(), "B".into()]);
    assert!(placed.ok);
    assert_eq!(placed.makespan, Some(7));
    assert_eq!(detect_class(&proj, false).cls, "Job-shop with changeovers");

    let cpm = SimpleCpm {
        makespan: 5,
        ls: BTreeMap::from([("A".into(), 0), ("B".into(), 3)]),
        tf: BTreeMap::from([("A".into(), 0), ("B".into(), 0)]),
        ef: BTreeMap::from([("A".into(), 3), ("B".into(), 5)]),
    };
    let feats = extract_features(&proj, &cpm);
    let ord = weighted_order(
        &proj,
        &feats,
        &FeatureVector {
            lst: 1.0,
            ..Default::default()
        },
    );
    assert_eq!(ord, vec!["A", "B"]);
}

#[test]
fn golden_36_agent_system_one() {
    use solvarium_core::agent_system_one::{
        SystemOneProviderConfig, choice_q, http_error_message, noul_q, system_one_request,
    };
    use std::collections::BTreeMap;

    let qs = BTreeMap::from([
        (
            "op".into(),
            choice_q("Pick op", BTreeMap::from([("a".into(), "A".into())])),
        ),
        ("s".into(), noul_q("Shorter?")),
    ]);
    let req = system_one_request(
        &SystemOneProviderConfig {
            base_url: Some("https://api.typesafe.ai/".into()),
            api_key: Some("k".into()),
            model: None,
        },
        json!({"x": 1}),
        qs,
    );
    assert_eq!(req.url, "https://api.typesafe.ai/systemone");
    assert_eq!(req.body.model, "jev-latest");
    assert!(http_error_message(429, "").contains("429"));
}

#[test]
fn golden_37_agent_builder_score() {
    use solvarium_core::agent_builder_score::{
        BuilderActivityLike, BuilderPredRef, BuilderSpecLike, CpmEval, open_end_count, score_build,
    };
    use std::collections::HashMap;

    let acts = vec![
        BuilderActivityLike {
            id: "A1".into(),
            preds: vec![],
            wbs: Some("P1".into()),
        },
        BuilderActivityLike {
            id: "A2".into(),
            preds: vec![BuilderPredRef::Id("A1".into())],
            wbs: Some("P2".into()),
        },
    ];
    assert_eq!(open_end_count(&acts), 0);
    let spec = BuilderSpecLike {
        wbs: vec!["P1".into(), "P2".into()],
        activities: acts.clone(),
        sequences: vec![("A1".into(), "A2".into())],
    };
    let cpm = CpmEval {
        ok: true,
        makespan: Some(10.0),
        starts: HashMap::from([("A1".into(), 0.0), ("A2".into(), 5.0)]),
        dcma_fails: 0,
    };
    assert_eq!(score_build(&spec, &cpm, &spec, &acts, &cpm).score, 100);
}

#[test]
fn golden_38_agent_jev_edit() {
    use solvarium_core::agent_jev_edit::{
        CandidateActivity, ParsedAmount, amount_of, candidate_activities, expand_shorthand,
    };

    assert_eq!(
        amount_of("extend by 15%"),
        Some(ParsedAmount {
            pct: Some(15.0),
            days: None
        })
    );
    assert_eq!(
        amount_of("delay two weeks"),
        Some(ParsedAmount {
            pct: None,
            days: Some(14)
        })
    );
    assert!(expand_shorthand("DSV demob").contains("dive support vessel (DSV)"));
    let acts = vec![CandidateActivity {
        id: "A1".into(),
        name: "Mobilise heavy lift vessel".into(),
        wbs: "Marine".into(),
    }];
    assert_eq!(candidate_activities(&acts, "HLV mob", 5).len(), 1);
}

#[test]
fn golden_39_agent_compare_drop() {
    use solvarium_core::agent_compare_drop::{
        ActiveProjectInfo, DatedRevision, ProjectUpdateMatch, by_data_date, compare_route,
    };

    let act = ActiveProjectInfo {
        id: Some("42".into()),
        code: Some("P42".into()),
    };
    let m = ProjectUpdateMatch {
        project_id: "42".into(),
        blocked: false,
        ..Default::default()
    };
    assert_eq!(compare_route(Some(&act), Some(&m)), "update");
    let (a, b) = by_data_date(
        DatedRevision {
            key: "r2".into(),
            data_date: Some("2026-09-01".into()),
        },
        DatedRevision {
            key: "r1".into(),
            data_date: Some("2026-08-01".into()),
        },
    );
    assert_eq!(a.key, "r1");
    assert_eq!(b.key, "r2");
}

#[test]
fn golden_40_agent_progress_attach() {
    use solvarium_core::agent_progress_attach::{cell_date, progress_from_grid};

    assert_eq!(cell_date(&json!("2026-08-05")), "05/08/2026");
    let grid = vec![
        vec![
            json!("Activity ID"),
            json!("Proposed %"),
            json!("Remaining"),
        ],
        vec![json!("A1"), json!("50%"), json!(5)],
    ];
    let r = progress_from_grid(&grid, "week12.xlsx");
    assert!(r.ok);
    assert_eq!(r.rows.unwrap()[0].pct, Some(50.0));
}

#[test]
fn golden_41_agent_cost_actuals() {
    use solvarium_core::agent_cost_actuals::{amount_of, apply_cost_fix, cost_changes, cost_sheet};
    use std::collections::BTreeMap;

    assert_eq!(amount_of(&json!("(2,500.50)")), Some(-2500.5));
    let rows = vec![vec![
        json!("Cost Code"),
        json!("Budget"),
        json!("Actual Cost"),
    ]];
    assert!(cost_sheet(&rows).is_some());
    let proj = json!({"activities": [{"id": "A1", "name": "Excavate", "actCost": 100}]});
    let ch = cost_changes(&proj, &BTreeMap::from([("A1".into(), 250.0)]));
    assert_eq!(ch.len(), 1);
    let fixed = apply_cost_fix(&proj, &json!({"acts": [["A1", 250.0]]}));
    assert_eq!(fixed["activities"][0]["actCost"], json!(250.0));
}

#[test]
fn golden_42_agent_file_role() {
    use solvarium_core::agent_file_role::{
        FileSniff, ext_of, file_role, refusal, sheet_kind, text_table,
    };

    assert_eq!(ext_of("folder/plan.XER"), "xer");
    assert_eq!(file_role("plan.xer", &FileSniff::default()), "schedule");
    assert_eq!(file_role("claim.pdf", &FileSniff::default()), "document");
    let tbl = text_table("Name,Start,Finish\nA1,2026-01-01,2026-01-05\n").unwrap();
    let grid: Vec<Vec<Value>> = tbl
        .into_iter()
        .map(|r| r.into_iter().map(Value::String).collect())
        .collect();
    assert_eq!(sheet_kind(&grid), "task-table");
    assert!(refusal("old.xls", &FileSniff::default()).contains(".xlsx"));
}

#[test]
fn golden_43_agent_doc_risks() {
    use solvarium_core::agent_doc_risks::{WikiFact, WikiFactCite, doc_risks};

    let facts = vec![
        WikiFact {
            key: "risk".into(),
            value: "Barge delay".into(),
            cite: WikiFactCite {
                doc: "R.pdf".into(),
                revision: json!(1),
                loc: "p.1".into(),
            },
        },
        WikiFact {
            key: "activities".into(),
            value: "A1".into(),
            cite: WikiFactCite {
                doc: "R.pdf".into(),
                revision: json!(1),
                loc: "p.1".into(),
            },
        },
        WikiFact {
            key: "probability".into(),
            value: "40%".into(),
            cite: WikiFactCite {
                doc: "R.pdf".into(),
                revision: json!(1),
                loc: "p.1".into(),
            },
        },
        WikiFact {
            key: "impact".into(),
            value: "2 / 5 / 10".into(),
            cite: WikiFactCite {
                doc: "R.pdf".into(),
                revision: json!(1),
                loc: "p.1".into(),
            },
        },
    ];
    let r = doc_risks(&facts, &["A1".into()], &[]);
    assert_eq!(r.rows.len(), 1);
    assert!(r.questions.is_empty());
}

#[test]
fn golden_44_agent_first_look() {
    use solvarium_core::agent_first_look::{first_line, is_grounded, merge_usage, rank_questions};
    use std::collections::BTreeMap;

    let merged = merge_usage(
        &BTreeMap::from([("drag".into(), 4)]),
        &BTreeMap::from([("float".into(), 9)]),
    );
    let ranked = rank_questions(
        &merged
            .iter()
            .map(|(k, &v)| (k.clone(), i64::from(v)))
            .collect(),
        4,
    );
    assert_eq!(ranked[0], "float");
    assert_eq!(
        first_line(&["**Top:**".into(), "- Item 1".into()]),
        "Top: Item 1"
    );
    assert!(is_grounded("5 critical tasks", "5 critical tasks"));
    assert!(!is_grounded("7 critical tasks", "5 critical tasks"));
}

#[test]
fn golden_45_agent_period_update() {
    use solvarium_core::agent_period_update::{
        UpdateActivity, UpdatePred, cadence_dates, out_of_seq,
    };

    assert_eq!(
        cadence_dates("2026-01-01", "weekly", "2026-01-15").unwrap(),
        vec!["2026-01-08", "2026-01-15"]
    );
    let oos = out_of_seq(&[
        UpdateActivity {
            id: "A1".into(),
            status: Some("Active".into()),
            act_start: Some(0),
            act_finish: None,
            preds: vec![],
        },
        UpdateActivity {
            id: "A2".into(),
            status: Some("Active".into()),
            act_start: Some(2),
            act_finish: None,
            preds: vec![UpdatePred {
                id: "A1".into(),
                link_type: "FS".into(),
            }],
        },
    ]);
    assert!(oos.contains("A2"));
}

#[test]
fn golden_46_agent_steps() {
    use solvarium_core::agent_steps::{
        BuildStepsOptions, build_processing_steps, format_elapsed, mode_reply,
    };

    assert_eq!(format_elapsed(Some(2500.0)), "2.5s");
    let steps = build_processing_steps(&BuildStepsOptions {
        template_id: "critical".into(),
        elapsed_ms: Some(1200),
        ..Default::default()
    });
    assert_eq!(steps.len(), 6);
    let ask = mode_reply(
        &json!({"text": "Shorten", "proposal": {"edits": []}}),
        Some("ask"),
    );
    assert!(ask.get("proposal").is_none());
}

#[test]
fn golden_47_agent_sub_merge() {
    use solvarium_core::agent_sub_merge::plan_sub_merge;

    let master = json!({"activities": [{"id": "M1", "name": "Handover", "dur": 0, "preds": []}]});
    let sub = json!({"name": "ELEC", "activities": [{"id": "M1", "name": "Handover", "dur": 0, "preds": []}, {"id": "E2", "name": "Cable", "dur": 4, "preds": [{"id": "M1"}]}, {"id": "E3", "name": "Test", "dur": 2, "preds": [{"id": "E2"}]}]});
    let plan = plan_sub_merge(&master, &sub, 0, Some("ELEC.xer"), None);
    assert!(plan.ok);
    assert_eq!(plan.mode.as_deref(), Some("insert"));
    assert_eq!(plan.prefix.as_deref(), Some("ELEC-"));
}

#[test]
fn golden_48_agent_spider_answers() {
    use solvarium_core::agent_spider_answers::{
        SpiderRowInput, SpiderViewInput, answer_spider_query, spider_facts_head, spider_impact,
    };

    let view = SpiderViewInput {
        rsc: false,
        dur_plan_d: 10.0,
        dur_plan_h: 80.0,
        finish_text: "2026-08-01 17:00".into(),
        cpm_dur_d: 10.0,
        cpm_dur_h: 80.0,
        has_run: false,
        has_drag: false,
        drag_cal: "activity".into(),
        rows: vec![SpiderRowInput {
            id: "A1".into(),
            name: "Pile".into(),
            start_text: "2026-07-20 08:00".into(),
            finish_text: "2026-08-01 17:00".into(),
            ls_text: "2026-07-20 08:00".into(),
            tf_text: "0h (0d)".into(),
            rc_text: "—".into(),
            tf_h: Some(0.0),
            critical: true,
            drag_h: None,
            drag_text: None,
        }],
    };
    let ans = answer_spider_query(&json!({"type": "duration"}), &view).unwrap();
    assert!(ans.contains("10 wd (80 h of working time)"));
    assert!(spider_facts_head(&view).contains("Spider CPM finish"));
    assert_eq!(spider_impact(10.0, 8.5, "2026-07-30 17:00").delta, -1.5);
}

#[test]
fn golden_49_agent_planner_checks() {
    use solvarium_core::agent_planner_checks::{PlannerReviewInput, planner_review};

    let r = planner_review(&PlannerReviewInput::default());
    assert_eq!(r.checks.len(), 9);
}

#[test]
fn golden_50_wave3_malformed_and_utf8_zero_panic_sweep() {
    use solvarium_core::{
        agent_compare_drop::{DatedRevision, by_data_date, compare_route},
        agent_cost_actuals::{amount_of as cost_amount, cost_sheet},
        agent_doc_risks::doc_risks,
        agent_file_role::{FileSniff, file_role, refusal, text_table},
        agent_first_look::{first_line, is_grounded},
        agent_jev_edit::{amount_of as jev_amount, expand_shorthand},
        agent_period_update::cadence_dates,
        agent_progress_attach::{cell_date, progress_from_grid},
        agent_steps::{format_elapsed, mode_reply},
        agent_sub_merge::plan_sub_merge,
        plugin_dev_editor::{highlight, lint, mode_of},
        plugin_ext_edits::ext_change,
        plugin_make_mod::{coerce_plan, plan_from_model, plan_from_text},
        plugin_wasm_rule::{instrument, wasm_hash},
    };

    let junk = "💥 日本語 🚀 \0\n\t{}[]<>'\"\\";
    assert!(!coerce_plan(&Value::Null).ok);
    assert!(!plan_from_text(junk).ok);
    assert!(plan_from_model(junk).is_none());
    assert!(!instrument(junk.as_bytes()).ok);
    assert_eq!(wasm_hash(junk.as_bytes()).len(), 8);
    assert!(!ext_change(&Value::Null, &Value::Null, |_| None, |_| Err("bad".into())).ok);
    let _ = mode_of(junk);
    let _ = highlight(junk, "js");
    let _ = highlight(junk, "html");
    let _ = highlight(junk, "css");
    let _ = lint(junk, "json", junk);
    let _ = jev_amount(junk);
    let _ = expand_shorthand(junk);
    assert_eq!(compare_route(None, None), "apart");
    let _ = by_data_date(
        DatedRevision {
            key: junk.into(),
            data_date: Some(junk.into()),
        },
        DatedRevision {
            key: "b".into(),
            data_date: None,
        },
    );
    let _ = cell_date(&json!(junk));
    assert!(!progress_from_grid(&[], junk).ok);
    assert_eq!(cost_amount(&json!(junk)), None);
    assert!(cost_sheet(&[]).is_none());
    let _ = file_role(
        junk,
        &FileSniff {
            text: Some(junk),
            ..Default::default()
        },
    );
    let _ = refusal(junk, &FileSniff::default());
    let _ = text_table(junk);
    assert!(doc_risks(&[], &[], &[]).rows.is_empty());
    let _ = first_line(&[junk.into()]);
    let _ = is_grounded(junk, junk);
    assert!(cadence_dates(junk, "weekly", junk).is_err());
    assert_eq!(format_elapsed(Some(f64::NAN)), "");
    let _ = mode_reply(&Value::Null, Some("ask"));
    assert!(!plan_sub_merge(&Value::Null, &Value::Null, 0, None, None).ok);
}

#[test]
fn golden_51_agent_named_acts_lock() {
    use solvarium_core::agent_named_acts::{esc, named_acts};

    assert_eq!(esc("A.1+2*(x)"), r"A\.1\+2\*\(x\)");
    let proj = json!({
        "activities": [
            { "id": "A1", "name": "Short" },
            { "id": "A10", "name": "Foundation concrete pour" },
            { "id": "B2", "name": "Structural steel erection" }
        ]
    });
    let hits = named_acts("Delay on A10 and Structural steel erection", Some(&proj));
    assert_eq!(hits.len(), 2);
    assert_eq!(hits[0]["id"], "A10");
    assert_eq!(hits[1]["id"], "B2");
    assert!(
        named_acts("A10 only", Some(&proj))
            .iter()
            .all(|a| a["id"] != "A1")
    );
}

#[test]
fn golden_52_agent_industry_scheme_lock() {
    use solvarium_core::agent_industry_scheme::{IndustryDcmaOverrides, industry_scheme};

    let base = json!({
        "name": "DCMA 14",
        "metrics": [
            { "code": "EX2" },
            { "code": "FL1" },
            { "code": "DU1" }
        ]
    });
    let defs = json!({
        "EX2": { "bands": { "pass": 15, "warn": 25 } },
        "FL1": { "filter": "tf_wd > 44" },
        "DU1": { "filter": "rem > 44" }
    });
    let ov = IndustryDcmaOverrides {
        critical_density_max: Some(30.0),
        high_float_days: Some(60),
        long_duration_days: Some(20),
    };
    let out = industry_scheme(Some("Offshore Oil & Gas (EPCI)"), Some(&ov), &base, &defs);
    assert_eq!(out["name"], "DCMA 14 · Offshore Oil & Gas");
    assert_eq!(out["metrics"][0]["bands"]["pass"], 30.0);
    assert_eq!(out["metrics"][0]["bands"]["warn"], 30.0);
    assert_eq!(out["metrics"][1]["filter"], "tf_wd > 60");
    assert_eq!(out["metrics"][2]["filter"], "rem > 20");
    assert_eq!(industry_scheme(None, None, &base, &defs), base);
}

#[test]
fn golden_53_agent_check_reply_lock() {
    use solvarium_core::agent_check_reply::{check_reply, iso_of};

    assert_eq!(iso_of(7, Some("2026-01-01")).as_deref(), Some("2026-01-08"));
    let proj = json!({ "activities": [{ "id": "A1", "dur": 5 }, { "id": "A2", "dur": 3 }] });
    let cpm = json!({ "ok": true, "makespan": 8, "ES": { "A1": 0, "A2": 5 }, "EF": { "A1": 5, "A2": 8 }, "TF": { "A1": 0, "A2": 0 } });
    assert_eq!(
        check_reply(
            "CPM finish is day 8; 2 activities. A1 takes 5 working days and has 0 days of total float.",
            Some(&proj),
            Some(&cpm),
            Some("2026-01-01")
        ),
        None
    );
    let blocked = check_reply(
        "CPM finish is day 42.",
        Some(&proj),
        Some(&cpm),
        Some("2026-01-01"),
    );
    assert!(
        blocked
            .as_deref()
            .unwrap()
            .contains("Engine: CPM finish day 8 (2026-01-08).")
    );
}

#[test]
fn golden_54_agent_skedy_compare_lock() {
    use solvarium_core::agent_skedy_compare::{
        RankedScheduleCandidate, learned_order, rank_schedule_candidates, validate_compare_inputs,
    };

    let proj = json!({
        "resources": [{ "id": "R1", "cap": 2 }],
        "activities": [
            { "id": "A1", "dur": 4, "preds": [], "req": { "R1": 1 } },
            { "id": "A2", "dur": 6, "preds": [{ "id": "A1" }], "req": { "R1": 2 } }
        ]
    });
    assert!(validate_compare_inputs(&proj).is_ok());
    let cpm = json!({
        "makespan": 10,
        "ES": { "A1": 0, "A2": 4 },
        "LF": { "A1": 4, "A2": 10 },
        "TF": { "A1": 0, "A2": 0 }
    });
    assert_eq!(learned_order(&proj, &cpm), vec!["A1", "A2"]);
    let outcome = rank_schedule_candidates(vec![
        RankedScheduleCandidate {
            label: "Latest finish".into(),
            days: 12.0,
            moved: 1,
            sources: vec!["A2".into()],
        },
        RankedScheduleCandidate {
            label: "Latest start".into(),
            days: 10.0,
            moved: 0,
            sources: vec![],
        },
    ]);
    assert!(outcome.ok);
    assert!(
        outcome
            .summary
            .starts_with("Best checked: Latest start, finish day 10.")
    );
}

#[test]
fn golden_55_agent_schedule_api_lock() {
    use solvarium_core::agent_schedule_api::{
        CHAT_SCHEDULE_API, PLAN_KEYS, validate_change_set, validate_commit, validate_propose,
    };

    assert_eq!(CHAT_SCHEDULE_API.len(), 17);
    assert_eq!(PLAN_KEYS.len(), 6);
    assert_eq!(
        validate_change_set(&json!({ "label": "Fix", "edits": [] })),
        None
    );
    assert!(validate_propose(&json!({ "summary": "Add lag", "edits": [] })).is_ok());
    assert!(
        validate_commit(
            &json!({ "label": "Fix", "edits": [] }),
            &json!({ "project": { "activities": [] } }),
            "planner"
        )
        .is_ok()
    );
    assert!(
        validate_commit(
            &json!({ "label": "Fix", "edits": [] }),
            &json!({ "project": { "activities": [] } }),
            "model"
        )
        .is_err()
    );
}

#[test]
fn golden_56_agent_insights_lock() {
    use solvarium_core::agent_insights::{
        DEFAULT_PICK, InsightFacts, InsightItem, assemble_insights, has_agent_history,
        start_here_from_facts, wants_overview,
    };

    assert_eq!(DEFAULT_PICK, &["critical", "health", "drag", "resources"]);
    assert!(wants_overview("Analyze this schedule"));
    assert!(!wants_overview("Analyze #A10 schedule"));
    assert!(has_agent_history(
        &[json!({ "project": "p1", "version": "v1", "turns": [{ "role": "agent" }] })],
        "p1",
        "v1"
    ));
    let sh = start_here_from_facts(&InsightFacts {
        over: true,
        ..Default::default()
    });
    assert!(sh.contains("Level resources"));
    let bundle = assemble_insights(
        Some("Demo"),
        vec![InsightItem {
            id: "critical".into(),
            title: "Critical".into(),
            q: None,
            lines: vec!["- A1".into()],
        }],
        sh,
    );
    assert!(bundle.markdown.starts_with("**Insights for Demo**"));
}

#[test]
fn golden_57_agent_skill_eval_lock() {
    use solvarium_core::agent_skill_eval::{
        SkillCaseExpect, SkillEvalCaseResult, SkillEvalRun, SkillRouteResult, check_case,
        compare_runs, fill_skill, moved_cases, suggest_edit,
    };

    let mut vars = HashMap::new();
    vars.insert("wbs".into(), "Deck works".into());
    vars.insert("pct".into(), "20".into());
    assert_eq!(
        fill_skill("Cut {wbs} by {pct}%", &vars, ("#S1", "#A1", "Pour"), ""),
        "Cut #\"Deck works\" by 20%"
    );

    let exp = SkillCaseExpect {
        route: "edit".into(),
        kind: Some("multiply_duration".into()),
        value: Some(0.8),
        ids: Some(vec!["A1".into()]),
    };
    let got_ok = SkillRouteResult {
        route: "edit".into(),
        kind: Some("multiply_duration".into()),
        value: Some(0.8),
        ids: vec!["A1".into()],
        summary: "cut".into(),
    };
    let got_bad = SkillRouteResult {
        route: "none".into(),
        kind: None,
        value: None,
        ids: vec![],
        summary: "".into(),
    };
    let c_ok = check_case(&exp, &got_ok);
    let c_bad = check_case(&exp, &got_bad);
    assert!(c_ok.iter().all(|c| c.pass));
    assert_eq!(
        suggest_edit(Some(&SkillEvalCaseResult {
            case_id: "c1".into(),
            pass: false,
            got: Some(got_bad.clone()),
            checks: c_bad.clone()
        }))
        .unwrap()
        .key,
        "sug_none"
    );

    let run_a = SkillEvalRun {
        ms: 10.0,
        total: 1,
        results: vec![SkillEvalCaseResult {
            case_id: "c1".into(),
            pass: false,
            got: Some(got_bad),
            checks: c_bad,
        }],
    };
    let run_b = SkillEvalRun {
        ms: 8.0,
        total: 1,
        results: vec![SkillEvalCaseResult {
            case_id: "c1".into(),
            pass: true,
            got: Some(got_ok),
            checks: c_ok,
        }],
    };
    let cmp = compare_runs(Some(&run_a), Some(&run_b), &["c1".into()]);
    assert_eq!(cmp.delta, 100);
    assert_eq!(cmp.fixed, vec!["c1"]);
    assert_eq!(moved_cases(&cmp, &[("c1".into(), "Cut".into())]).len(), 1);
}

#[test]
fn golden_58_agent_progress_files_lock() {
    use solvarium_core::agent_progress_files::{
        ProgressRequestRow, dmy, progress_lines, request_of, with_ids,
    };

    assert_eq!(dmy("2025-02-10"), "10/02/2025");
    let lines =
        progress_lines("[page 3]\nFoundation concrete 120 of 300 m3\nSteel started 2025-02-10");
    assert_eq!(lines.len(), 2);
    assert_eq!(lines[0].page, Some(3));
    assert!(lines[0].line.contains("40% (120 of 300 m3)"));
    let proj = json!({ "activities": [{ "id": "A10", "name": "Foundation concrete" }] });
    assert_eq!(
        with_ids("Foundation concrete 40%", Some(&proj)),
        "A10 Foundation concrete 40%"
    );
    let req = request_of(
        "10/02/2025",
        "full",
        &[ProgressRequestRow {
            id: "A10".into(),
            pct: "40".into(),
            start: "".into(),
            finish: "".into(),
            remain: "".into(),
        }],
    );
    assert!(req.starts_with("Record progress as of 10/02/2025 full\n"));
}

#[test]
fn golden_59_agent_context_read_lock() {
    use solvarium_core::agent_context_read::{
        DOC_MAX_CHARS, date_of, doc_facts, eml_text, text_rows,
    };

    assert_eq!(DOC_MAX_CHARS, 24_000);
    assert_eq!(date_of("7 February 2025").as_deref(), Some("2025-02-07"));
    let f = doc_facts(
        "Date: 7 February 2025\nSubject: Late steel\nUnder Clause 20.1 the Contractor shall notify within 14 calendar days of 7 February 2025 on the delayed steel.",
        None,
    );
    assert_eq!(f.subject, "Late steel");
    assert_eq!(f.clauses, vec!["20.1"]);
    assert_eq!(f.periods[0].due.as_ref().unwrap().iso, "2025-02-21");

    let eml =
        eml_text("From: a@b.com\nTo: c@d.com\nSubject: Notice\nDate: 7 Feb 2025\n\nBody text.");
    assert_eq!(eml.meta.subject, "Notice");
    assert_eq!(eml.text, "Body text.");

    let tr = text_rows(&[
        vec![json!("ID"), json!("Start Date"), json!("Actual Cost")],
        vec![json!("A1"), json!(45695), json!(30000)],
    ]);
    assert_eq!(tr[1][1], "2025-02-07");
    assert_eq!(tr[1][2], "30000");
}

#[test]
fn golden_60_agent_delay_events_lock() {
    use solvarium_core::agent_delay_events::{delay_candidates, eot_need, eot_pick, is_logged};

    let doc = json!({
        "name": "letter.pdf",
        "facts": {
            "subject": "Steel delay",
            "dated": { "iso": "2025-02-07", "text": "7 February 2025" },
            "dates": [{ "iso": "2025-02-07", "text": "7 February 2025", "page": 1 }],
            "events": [{ "quote": "Steel delivery for A10 is delayed by 8 working days.", "page": 1 }]
        }
    });
    let proj = json!({ "activities": [{ "id": "A10", "name": "Structural steel" }] });
    let cands = delay_candidates(&doc, &proj);
    assert_eq!(cands.len(), 1);
    assert_eq!(cands[0].wd, Some(8));
    assert!(is_logged(&cands[0], &[]).is_none());
    assert!(eot_need(eot_pick(&cands, "EoT for A10")).is_empty());
}

#[test]
fn golden_61_agent_catalogue_lock() {
    use solvarium_core::agent_catalogue::{
        CatalogueNeeds, CatalogueOpen, CatalogueRecord, CatalogueWhere, FeatureCatalogue,
        drive_splits, find_feature, is_feature_question, is_here, unknown_features,
    };

    let cat = FeatureCatalogue {
        lang: "en".into(),
        records: vec![CatalogueRecord {
            id: "F209".into(),
            name: "Baselines Manager".into(),
            purpose: "Manage baselines.".into(),
            where_info: CatalogueWhere::default(),
            needs: CatalogueNeeds::default(),
            open: CatalogueOpen {
                window: Some("F209".into()),
                command: None,
            },
            keywords: vec!["baseline".into()],
            lang: "en".into(),
            en: None,
            locked: None,
        }],
    };
    assert!(is_feature_question("Where is Baselines Manager?"));
    assert!(is_here("What is this screen?"));
    assert_eq!(find_feature(&cat, "baselines")[0].id, "F209");
    assert_eq!(unknown_features(&cat, "F209 and F999"), vec!["F999"]);
    assert_eq!(
        drive_splits(&cat, "Open Baselines Manager and compare")[0].id,
        "F209"
    );
}

#[test]
fn golden_62_agent_sources_lock() {
    use solvarium_core::agent_sources::{
        find_unknown_ids, parse_sourced_num, scan_numeric_tokens, tip_of,
    };

    let toks = scan_numeric_tokens("A10 takes 1,250.5 days on 22-Aug-24");
    assert_eq!(toks.len(), 2);
    assert_eq!(parse_sourced_num(&toks[0].raw), Some(1250.5));
    assert_eq!(
        tip_of(
            "A10 Pour",
            &["duration".into(), "duration".into()],
            Some("CPM")
        ),
        "A10 Pour · duration (CPM)"
    );
    let known: HashSet<String> = ["A10", "A20"].iter().map(|s| (*s).into()).collect();
    assert_eq!(
        find_unknown_ids("Check A10 and A99", &known, "", ""),
        vec!["A99"]
    );
}

#[test]
fn golden_63_agent_schedule_builder_lock() {
    use solvarium_core::agent_schedule_builder::{
        answer_step, change_count, columns_for, detect_lang, loop_members, parse_reply, skip_step,
        start_builder, start_of, step_key, workdays_of,
    };

    assert_eq!(detect_lang("Membangun gedung kantor 4 lantai"), "id");
    let st = skip_step(&answer_step(&start_builder("en"), "Office tower"));
    assert_eq!(step_key(&st), "location");
    assert_eq!(columns_for("cost").len(), 7);
    assert_eq!(workdays_of(Some("6 days")), 6);
    assert_eq!(start_of(Some("2026-04-01"), "2026-01-01"), "2026-04-01");
    assert!(parse_reply(&json!({ "text": "{\"activities\":[{\"id\":\"A1\"}]}" })).is_ok());
    assert_eq!(
        loop_members(&[
            ("A".into(), vec!["B".into()]),
            ("B".into(), vec!["A".into()])
        ]),
        vec!["A", "B"]
    );
    assert_eq!(
        change_count(&json!({ "resources": [{}], "activities": [{ "preds": [{}] }] })),
        3
    );
}

#[test]
fn golden_64_agent_answers_lock() {
    use solvarium_core::agent_answers::{
        cp_change_text, evm_ids, finish_extra, route_answer_core, source_line, too_few_versions,
        wants_finish,
    };

    assert_eq!(route_answer_core("What is the CPI?"), Some("evm"));
    assert_eq!(
        route_answer_core("When is the forecast finish?"),
        Some("finish")
    );
    assert!(wants_finish("forecast finish"));
    assert_eq!(
        source_line("CPM", Some("Rev 1"), Some("14/10/2024")),
        "Source: CPM · Rev 1 · data date 14/10/2024."
    );
    assert!(too_few_versions(1, "V1").contains("Only one version (V1)"));
    assert!(
        finish_extra("14/10/2024", 40, Some("23/11/2024"), Some("BL1"), Some(5))
            .contains("+5 working days")
    );
    assert!(
        cp_change_text(
            &["A5".into()],
            &[],
            &[],
            3,
            "V1",
            "V2",
            Some("V2"),
            Some("14/10/2024")
        )
        .contains("+3 working days")
    );
    assert_eq!(
        evm_ids(&json!({ "ok": true, "acts": [{ "id": "A1", "cv": -10.0 }] })),
        vec!["A1"]
    );
}

#[test]
fn golden_65_agent_explore_lock() {
    use solvarium_core::agent_explore::{
        compare_solutions, gang_rate, has_own_rates, kind_of, ot_factor, what_if_from_text,
    };

    let proj = json!({
        "defaultCal": "main",
        "calendars": { "main": { "isWork": [true, true, true, true, true, false, false] } },
        "resources": [
            { "id": "R1", "name": "Heavy Lift Vessel", "cap": 1, "rate": 0 },
            { "id": "R2", "name": "Concrete crew", "cap": 2, "rate": 1200 }
        ]
    });
    assert_eq!(kind_of(&proj["resources"][0], None), "hlv");
    assert!(has_own_rates(&proj));
    assert!((ot_factor(&proj).unwrap() - 5.0 / 6.0).abs() < 1e-9);
    assert_eq!(gang_rate(&proj), 1200.0);
    let delta = compare_solutions(20.0, 28.0, 100_000.0, 18.0, 25.0, 110_000.0);
    assert_eq!(delta.days, -2.0);
    assert_eq!(delta.cost, 10_000.0);
    let wi = what_if_from_text(&proj, "Add a second heavy lift vessel");
    assert_eq!(wi.levers.unwrap()["caps"]["R1"], 2);
}

#[test]
fn golden_66_agent_simple_playbooks_lock() {
    use solvarium_core::agent_simple_playbooks::{
        CADENCE_PLAYBOOKS, SDPM_VALUE_PLAYBOOKS, SIMPLE_PLAYBOOKS, route_offline_playbook,
    };

    assert_eq!(SIMPLE_PLAYBOOKS.len(), 6);
    assert_eq!(CADENCE_PLAYBOOKS.len(), 3);
    assert_eq!(SDPM_VALUE_PLAYBOOKS.len(), 6);
    assert_eq!(
        route_offline_playbook("Run daily 48h lookahead", true),
        "cadence-daily"
    );
    assert_eq!(route_offline_playbook("Rank top pDRAG", false), "vbp-pdrag");
    assert_eq!(
        route_offline_playbook("Level resource overloads", false),
        "pb-level"
    );
    assert_eq!(
        route_offline_playbook("Baseline variance report", false),
        "pb-bl"
    );
}

#[test]
fn golden_67_agent_cost_control_lock() {
    use solvarium_core::agent_cost_control::{
        PaymentForecastItem, cash_in_table, control_intent, eac_methods, money_in, month_label,
        parse_variation,
    };

    assert_eq!(control_intent("Show EAC methods"), Some("eacmethods"));
    assert_eq!(money_in("USD 1.2m"), Some(1_200_000.0));
    let v = parse_variation("add 10 days to Site clearing and 50k").unwrap();
    assert_eq!(v.days, 10);
    assert_eq!(v.amount, 50_000.0);
    assert_eq!(month_label("2026-02"), "Feb 2026");
    let eac = eac_methods(100_000.0, 40_000.0, 50_000.0, 0.8, Some(0.9), None, None).unwrap();
    assert_eq!(eac.rows.len(), 3);
    let ci = cash_in_table(
        &[PaymentForecastItem {
            label: "M1".into(),
            amount: 50_000.0,
            id: Some("A1".into()),
            by: None,
            contract: None,
            forecast: Some("2026-02-15".into()),
            shift: None,
        }],
        &[("2026-02".into(), 30_000.0)],
    );
    assert_eq!(ci[0].net, 20_000.0);
}

#[test]
fn golden_68_agent_control_answers_lock() {
    use solvarium_core::agent_control_answers::{
        control_follow, decisions_slide_text, most_moved_missing, parse_weights, route_control,
        too_few_text, worst_kpi_text,
    };

    assert_eq!(
        route_control("Show milestone trend over updates"),
        Some("mta")
    );
    assert_eq!(control_follow("Which KPI is the worst?"), Some("worst-kpi"));
    assert!(parse_weights("weights: piping: erect 60, weld 30, test 10").ok);
    assert!(!parse_weights("weights: erect 60, weld 10").ok);
    assert!(too_few_text(0, "Trend").contains("at least two saved versions"));
    assert!(most_moved_missing(1).contains("1 is saved"));
    assert!(decisions_slide_text().contains("Decisions needed slide"));
    assert!(worst_kpi_text(&json!({ "cpi": 0.82, "spi": 0.95 }), None, None).contains("CPI 0.82"));
}

#[test]
fn golden_69_agent_analysis_live_lock() {
    use solvarium_core::agent_analysis_live::{
        draft_fragnet, parse_progress_free_text, qsra_report, register_edit,
    };

    let reg = vec![json!({ "id": "R-03", "prob": 20, "status": "open" })];
    let ed = register_edit("R-03 probability 40% and R-99", &reg);
    assert_eq!(ed.changes, vec!["R-03 probability 20% → 40%"]);
    assert_eq!(ed.unknown, vec!["R-99"]);

    let proj = json!({
        "dataDate": 0,
        "activities": [{ "id": "A10", "name": "Excavation", "dur": 5, "preds": [] }]
    });
    let dr = draft_fragnet(
        "fragnet: late steel, 8 days before A10 on 14/10/2024",
        &proj,
        "2024-10-01",
    );
    assert!(dr.need.is_none());
    let pr = parse_progress_free_text("as of 14/10/2024: A10 50%", &proj, "2024-10-01");
    assert_eq!(pr.rows.len(), 1);
    let rep = qsra_report(
        &json!({ "raw": { "80": 25 }, "p50": "20/10/2024", "p80": "25/10/2024", "p90": "28/10/2024", "crit": [["A10", 0.9]] }),
        20,
        1,
        0,
        &[],
        0,
        0.2,
        500,
        true,
        &[],
        None,
        None,
    );
    assert!(!rep.impact.is_empty());
    assert!(!rep.actions.is_empty());
}

#[test]
fn golden_70_wave4_malformed_and_utf8_zero_panic_sweep() {
    use solvarium_core::{
        agent_analysis_live::{draft_fragnet, parse_progress_free_text, register_edit},
        agent_answers::{evm_ids, route_answer_core, variance_text},
        agent_catalogue::{
            FeatureCatalogue, drive_splits, find_feature, is_feature_question, unknown_features,
        },
        agent_check_reply::check_reply,
        agent_context_read::{date_of, doc_facts, eml_text, text_rows},
        agent_control_answers::{control_follow, parse_weights, route_control, worst_kpi_text},
        agent_cost_control::{control_intent, eac_methods, money_in, month_label, parse_variation},
        agent_delay_events::{delay_candidates, eot_need, eot_pick},
        agent_explore::{gang_rate, kind_of, ot_factor, what_if_from_text},
        agent_industry_scheme::industry_scheme,
        agent_insights::{has_agent_history, wants_overview},
        agent_named_acts::{esc, named_acts},
        agent_progress_files::{progress_lines, with_ids},
        agent_schedule_api::{validate_change_set, validate_commit, validate_propose},
        agent_schedule_builder::{detect_lang, loop_members, parse_reply, workdays_of},
        agent_simple_playbooks::route_offline_playbook,
        agent_skedy_compare::{learned_order, rank_schedule_candidates, validate_compare_inputs},
        agent_skill_eval::{compare_runs, suggest_edit},
        agent_sources::{find_unknown_ids, scan_numeric_tokens},
    };

    let junk = "💥 日本語 🚀 \0\n\t{}[]<>'\"\\";
    let _ = esc(junk);
    assert!(named_acts(junk, Some(&Value::Null)).is_empty());
    assert_eq!(
        industry_scheme(Some(junk), None, &Value::Null, &Value::Null),
        Value::Null
    );
    let _ = check_reply(junk, Some(&Value::Null), Some(&Value::Null), Some(junk));
    assert!(validate_compare_inputs(&Value::Null).is_err());
    assert!(learned_order(&Value::Null, &Value::Null).is_empty());
    assert!(!rank_schedule_candidates(vec![]).ok);
    assert!(validate_change_set(&Value::Null).is_some());
    assert!(validate_propose(&Value::Null).is_err());
    assert!(validate_commit(&Value::Null, &Value::Null, junk).is_err());
    assert!(!wants_overview(junk));
    assert!(!has_agent_history(&[Value::Null], junk, junk));
    assert_eq!(compare_runs(None, None, &[junk.into()]).before.total, 0);
    assert!(suggest_edit(None).is_none());
    assert!(progress_lines(junk).is_empty());
    assert_eq!(with_ids(junk, Some(&Value::Null)), junk);
    assert!(date_of(junk).is_none());
    let _ = doc_facts(junk, None);
    let _ = eml_text(junk);
    let _ = text_rows(&[vec![Value::Null, json!(junk)]]);
    assert!(delay_candidates(&Value::Null, &Value::Null).is_empty());
    assert!(eot_pick(&[], junk).is_none());
    assert_eq!(eot_need(None).len(), 2);
    let empty_cat = FeatureCatalogue::default();
    assert!(!is_feature_question(junk));
    assert!(find_feature(&empty_cat, junk).is_empty());
    assert!(drive_splits(&empty_cat, junk).is_empty());
    assert!(unknown_features(&empty_cat, junk).is_empty());
    let _ = scan_numeric_tokens(junk);
    assert!(find_unknown_ids(junk, &HashSet::new(), junk, junk).is_empty());
    let _ = detect_lang(junk);
    let _ = workdays_of(Some(junk));
    assert!(parse_reply(&Value::Null).is_err());
    assert!(loop_members(&[]).is_empty());
    assert!(route_answer_core(junk).is_none());
    let _ = variance_text(&Value::Null, junk, None, None, 5);
    assert!(evm_ids(&Value::Null).is_empty());
    let _ = kind_of(&Value::Null, None);
    let _ = ot_factor(&Value::Null);
    let _ = gang_rate(&Value::Null);
    assert!(what_if_from_text(&Value::Null, junk).levers.is_none());
    let _ = route_offline_playbook(junk, false);
    assert!(control_intent(junk).is_none());
    let _ = money_in(junk);
    assert!(parse_variation(junk).is_none());
    assert!(eac_methods(0.0, 0.0, 0.0, 0.0, None, None, None).is_none());
    let _ = month_label(junk);
    assert!(route_control(junk).is_none());
    assert!(control_follow(junk).is_none());
    assert!(!parse_weights(junk).ok);
    let _ = worst_kpi_text(&Value::Null, None, None);
    let _ = register_edit(junk, &[]);
    assert!(draft_fragnet(junk, &Value::Null, junk).need.is_some());
    assert!(
        parse_progress_free_text(junk, &Value::Null, junk)
            .rows
            .is_empty()
    );
}

// ---------------------------------------------------------------------------
// Wave 5 FINAL (Parity Swarm #52): Final 6 agent compute modules -> 100.0%
// ---------------------------------------------------------------------------

#[test]
fn golden_71_agent_scenario_run() {
    use solvarium_core::agent_scenario_run::{
        ScenarioTurnAnswer, ScenarioTurnExpectation, build_scenario_run_result, edit_delay,
        evaluate_explore_checks, evaluate_impact_rows, make_stage, near, score_turn, turn_rows,
        validate_scenario_input,
    };
    assert!(near(&json!(5), &json!(5.0000001)));
    assert!(!near(&json!(5), &json!(5.1)));
    assert_eq!(edit_delay(&json!({"before": 2, "after": 7})), 5.0);

    let turns = vec![ScenarioTurnExpectation {
        q: "Delay #A2 by 5 days".into(),
        stage: Some("event".into()),
        kind: Some("delay_start".into()),
        value: Some(json!(5)),
        ids: vec!["A2".into()],
    }];
    let answers = vec![ScenarioTurnAnswer {
        kind: "delay_start".into(),
        value: json!(5),
        ids: vec!["A2".into()],
        edits: vec![json!({"activityId": "A2", "before": 0, "after": 5})],
    }];
    let rows = turn_rows(&turns, &answers).unwrap();
    assert_eq!(rows.len(), 1);
    assert!(rows[0].pass);

    let mut tf = BTreeMap::new();
    tf.insert("A2".into(), 2.0);
    let imp = evaluate_impact_rows(&rows, 50.0, &tf, &[Some(53.0)]).unwrap();
    assert_eq!(imp.len(), 1);
    assert!(imp[0].pass);
    assert_eq!(
        imp[0].detail,
        "finish +3, expected +3 (delay 5 d − float 2 d)"
    );

    let checks = evaluate_explore_checks(
        Some(100.0),
        &[
            json!({"id": "plus-HLV", "name": "+1 HLV", "solutions": [1,2,3,4,5], "best": {"finish": 92}}),
            json!({"id": "saturate", "name": "Saturate", "solutions": [1,2,3,4,5], "best": {"finish": 88}}),
        ],
        Some("HLV"),
    );
    assert!(checks.iter().all(|c| c.ok));

    let st = make_stage("event", 1, 1, "1 of 1".into(), rows);
    let res = build_scenario_run_result("offshore-1", vec![st], vec![]);
    assert_eq!(res.score, 100);
    assert_eq!(score_turn(&turns[0], None).why, "no edit proposed");
    assert_eq!(validate_scenario_input(&json!({"id": "s1"})).unwrap(), "s1");
    assert!(validate_scenario_input(&json!({})).is_err());
}

#[test]
fn golden_72_agent_planner_cadence() {
    use solvarium_core::agent_planner_cadence::{
        compute_lookahead_window, compute_monthly_cost_and_eva, compute_spread_demand_14d, iso_add,
        parse_daily_field_note, round2, validate_daily_input, validate_versions_input,
    };
    assert_eq!(iso_add(Some("2024-01-08"), 10.0), "2024-01-18");
    assert_eq!(round2(1.236), 1.24);

    let proj = json!({
        "startDate": "2024-01-08",
        "dataDate": 10,
        "resources": [{"id": "HLV", "name": "Heavy Lift Vessel", "cap": 1, "rate": 200}],
        "activities": [
            {"id": "A1", "name": "Mob", "wbs": "W1", "dur": 10, "status": "Complete", "req": {"HLV": 1}},
            {"id": "A2", "name": "Riser Pull-In", "wbs": "W2", "dur": 10, "status": "Active", "remain": 5, "req": {"HLV": 2}}
        ],
        "ext": {
            "F58": {"centres": [{"id": "C1"}]},
            "F59": {"materials": [{"id": "M1"}]},
            "F64": {"tranches": [{"act": "A1", "amount": 50000}]}
        }
    });
    let cpm = json!({
        "makespan": 20,
        "S": {"A1": 0, "A2": 10},
        "F": {"A1": 10, "A2": 20},
        "TF": {"A1": 0, "A2": 0}
    });
    let n1 = parse_daily_field_note(&proj, "Add 4 days to #A2 for waiting on weather").unwrap();
    assert_eq!(n1.kind, "add_duration");
    assert_eq!(n1.delta, 4);
    let n2 = parse_daily_field_note(&proj, "Crash #A2 by 2 days").unwrap();
    assert_eq!(n2.delta, -2);
    let n3 = parse_daily_field_note(&proj, "#A2 20% slower").unwrap();
    assert_eq!(n3.delta, 1);

    let la = compute_lookahead_window(&proj, &cpm, None, 14.0).unwrap();
    assert_eq!(la.len(), 1);
    assert_eq!(la[0].id, "A2");
    let sd = compute_spread_demand_14d(&proj, &cpm).unwrap();
    assert!(sd[0].overloaded);
    let eva = compute_monthly_cost_and_eva(&proj, &cpm).unwrap();
    assert_eq!(eva.bac, 60000);
    assert_eq!(eva.ev, 40000);
    assert_eq!(eva.funding_tranches.unlocked, 50000);
    assert!(validate_daily_input(Some(&proj)).is_ok());
    assert!(validate_daily_input(None).is_err());
    assert!(validate_versions_input(Some(&[json!({"project": {}})]), "Weekly").is_err());
}

#[test]
fn golden_73_agent_templates() {
    use solvarium_core::agent_templates::{
        ClassifyQueryContext, all_template_ids, classify_query, template_groups,
    };
    assert_eq!(all_template_ids().len(), 142);
    assert_eq!(template_groups().len(), 18);

    let r1 = classify_query(
        "Add 7 days lag after every concrete repair on #S1-2",
        &ClassifyQueryContext::default(),
    );
    assert_eq!(r1.template_id, "lag-after-every");
    assert!(r1.is_edit);

    let r2 = classify_query("Show critical path", &ClassifyQueryContext::default());
    assert_eq!(r2.template_id, "show-critical-path");
    assert!(!r2.is_edit);

    let r3 = classify_query(
        "Reduce the duration of #Deck works by 25%",
        &ClassifyQueryContext::default(),
    );
    assert_eq!(r3.template_id, "duration-percent-reduce");

    let r4 = classify_query(
        "anything",
        &ClassifyQueryContext {
            query_type: Some("dcma".into()),
            ..Default::default()
        },
    );
    assert_eq!(r4.template_id, "dcma-health");
}

#[test]
fn golden_74_agent_claims() {
    use solvarium_core::agent_claims::{
        CLAIM_KEYS, cap_in, chronology, claim_module, claim_route, held_up, horizon_of,
        key_dates_from_doc, match_key, net_time, rate_in, review_points,
    };
    assert_eq!(CLAIM_KEYS.len(), 11);
    assert_eq!(claim_module("notices"), Some("Contract · Notices"));
    assert_eq!(claim_route("Which notices are overdue?"), Some("notices"));
    assert_eq!(claim_route("Where do I open notices?"), None);
    assert_eq!(
        claim_route("Should we accelerate or pay LDs?"),
        Some("accelld")
    );
    assert_eq!(horizon_of("notices due in next 14 days"), 14);

    let contract = "[page 12] Sub-Clause 8.7: Liquidated damages shall be USD 15,000 per calendar day, capped at USD 1,500,000.\n[page 3] Sectional completion of Jacket Lift shall be achieved by 2026-10-15.";
    let r = rate_in(contract, "ld").unwrap();
    assert_eq!(r.amount, 15000.0);
    assert_eq!(r.cur, "USD");
    let c = cap_in(contract).unwrap();
    assert_eq!(c.amount, 1_500_000.0);
    let kds = key_dates_from_doc(&json!({"text": contract}));
    assert_eq!(kds.len(), 1);
    assert_eq!(kds[0].iso, "2026-10-15");

    let proj = json!({"activities": [{"id": "M10", "name": "Jacket Lift Completion", "dur": 0}]});
    assert_eq!(
        match_key("Jacket Lift Completion", &proj).unwrap()["id"],
        "M10"
    );

    let mut ids = HashSet::new();
    ids.insert("A20".to_string());
    assert_eq!(
        held_up(&json!({"fragnet": {"ties": [{"to": "A20"}]}}), &ids).as_deref(),
        Some("A20")
    );

    let nt = net_time(&json!({
        "tagged": [{"e": {"id": "E1", "tag": "employer"}, "wd": 12}],
        "pairs": [{"a": {"e": {"id": "E1"}}, "wd": 5}]
    }));
    assert_eq!(nt.net_wd, 7);

    let ch = chronology(&json!({
        "events": [{"id": "E1", "title": "Late steel", "date": "2026-09-01", "tag": "employer"}],
        "revisions": [{"label": "Rev 01", "dd": "2026-08-15"}]
    }));
    assert_eq!(ch.len(), 2);
    assert_eq!(ch[0].iso.as_deref(), Some("2026-08-15"));

    let pts = review_points(
        &json!({"changes": [{"cat": "lags", "field": "Lag", "id": "A1 → A2", "a": "0d", "b": "4d", "acts": ["A1", "A2"]}]}),
        None,
        None,
    );
    assert_eq!(pts.len(), 1);
    assert_eq!(pts[0].kind, "lag changed");
}

#[test]
fn golden_75_agent_analysis_tools() {
    use solvarium_core::agent_analysis_tools::{
        analysis_lesson, check_risk_figures, compare_earlier, earlier_runs, parity_of,
        parse_model_risks, pick_revisions, proposal_expired, with_record,
    };
    assert_eq!(parity_of(&json!({"isDemo": true})), "pass");
    assert_eq!(parity_of(&json!({"parity": {"state": "failed"}})), "fail");

    let env =
        json!({"meta": {"rev": "Rev 02", "dataDate": "2026-10-01"}, "parity": {"state": "passed"}});
    let rec = with_record(
        "What is the P80 finish?",
        &json!({"key": "pdate", "text": ["P80 is ", {"b": "15 Nov 2026"}], "ids": ["A1", "A1", "A2"]}),
        &env,
    );
    assert_eq!(rec["record"]["headline"], "15 Nov 2026");
    assert_eq!(rec["record"]["ids"], json!(["A1", "A2"]));

    let revs = vec![
        json!({"label": "Update 1"}),
        json!({"label": "Update 2"}),
        json!({"label": "Update 3"}),
    ];
    let picked = pick_revisions("Compare Update 1 against Update 3", &revs);
    assert_eq!(picked[0]["label"], "Update 1");
    assert_eq!(picked[1]["label"], "Update 3");

    assert!(
        proposal_expired(
            Some(&json!({"basis": {"rev": "Rev 01", "makespan": 50}})),
            "Rev 02",
            Some(50.0)
        )
        .is_some()
    );
    let lesson = analysis_lesson("P1", None, &rec["record"], None);
    let mut l_with_when = lesson.clone();
    l_with_when["when"] = json!("2026-10-01T00:00:00Z");
    assert_eq!(earlier_runs(&[l_with_when.clone()], "P1", "pdate").len(), 1);
    assert!(compare_earlier(&rec["record"], &[l_with_when]).is_some());

    assert!(
        check_risk_figures(
            &json!({"probability": 0.5, "optimistic": 1, "most_likely": 3, "pessimistic": 7})
        )
        .figures
        .is_some()
    );
    let proj = json!({"activities": [{"id": "A10", "name": "Lift", "status": "NotStart"}]});
    let pm = parse_model_risks(
        r#"{"risks":[{"title":"Swell","text":"Wave delay","activity_ids":["A10"],"category":"Weather","probability":0.3,"optimistic":1,"most_likely":3,"pessimistic":6}]}"#,
        &proj,
        &[],
    );
    assert_eq!(pm.rows.len(), 1);
    assert_eq!(pm.rows[0]["id"], "M-01");
}

#[test]
fn golden_76_agent_core() {
    use solvarium_core::agent_core::{
        Chip, apply_edits, build_edits, chips_to_filter, coerce_filter, compare_critical_path,
        dedupe_chips, detect_intent, driving_path, extract_mentions, filter_activities,
        next_activity_id, parse_location_constraint, productivity_factor, split_hash_pills,
    };
    assert_eq!(
        extract_mentions(r#"Delay #"Deck works" on #S1-2"#),
        vec!["Deck works", "S1-2"]
    );
    assert_eq!(
        parse_location_constraint("Excavation in Building 2")
            .unwrap()
            .token,
        "zone b"
    );
    assert_eq!(productivity_factor(20.0), 1.25);

    let intent = detect_intent("Add 5 days lag after every #Piling");
    assert_eq!(intent.kind, "add_lag_after");
    assert_eq!(intent.value, 5.0);

    let chips = dedupe_chips(&[
        Chip {
            id: "W1".into(),
            label: "W1".into(),
            kind: "wbs".into(),
            ids: None,
            location: None,
        },
        Chip {
            id: "w1".into(),
            label: "W1".into(),
            kind: "wbs".into(),
            ids: None,
            location: None,
        },
        Chip {
            id: "A1".into(),
            label: "A1".into(),
            kind: "activity".into(),
            ids: None,
            location: None,
        },
    ]);
    assert_eq!(chips.len(), 2);
    let f = coerce_filter(
        &chips_to_filter(&chips),
        "Add 5 days lag after every #W1",
        "add_lag_after",
    );
    assert!(f.activity_ids.is_empty());

    let proj = json!({
        "activities": [
            {"id": "A1", "name": "Mob", "wbs": "W1", "dur": 5, "preds": [], "req": {}},
            {"id": "A2", "name": "Lift", "wbs": "W1", "dur": 10, "preds": [{"id": "A1", "type": "FS", "lag": 0}], "req": {}}
        ]
    });
    let filtered = filter_activities(&proj, &f);
    assert_eq!(filtered.len(), 2);
    let edits = build_edits(
        &proj,
        &filtered[..1],
        &json!({"kind": "add_lag_after", "value": 5}),
    );
    assert_eq!(edits.len(), 1);
    let updated = apply_edits(&proj, &edits).unwrap();
    assert_eq!(updated["activities"][1]["preds"][0]["lag"], 5);

    assert_eq!(
        driving_path(&proj, "A2", Some(&json!({"F": {"A1": 5, "A2": 15}}))),
        vec!["A2", "A1"]
    );
    assert_eq!(next_activity_id(&proj), "A3");
    assert_eq!(split_hash_pills("See #Jacket. And #A1.2").len(), 4);
    let cmp = compare_critical_path(&["A1".into()], &["A2".into()]);
    assert_eq!(cmp.gained, vec!["A2"]);
    assert_eq!(cmp.lost, vec!["A1"]);
}

#[test]
fn golden_77_wave5_malformed_and_utf8_zero_panic_sweep() {
    use solvarium_core::{
        agent_analysis_tools::{
            check_risk_figures, parity_of, parse_model_risks, pick_revisions, proposal_expired,
        },
        agent_claims::{
            cap_in, chronology, claim_route, horizon_of, key_dates_from_doc, match_key, net_time,
            rate_in, review_points,
        },
        agent_core::{
            apply_edits, detect_intent, driving_path, extract_mentions, next_activity_id,
            parse_location_constraint, split_hash_pills,
        },
        agent_planner_cadence::{
            compute_lookahead_window, compute_monthly_cost_and_eva, compute_spread_demand_14d,
            iso_add, parse_daily_field_note, validate_daily_input, validate_versions_input,
        },
        agent_scenario_run::{
            edit_delay, evaluate_explore_checks, evaluate_impact_rows, near, score_turn, turn_rows,
            validate_scenario_input,
        },
        agent_templates::{ClassifyQueryContext, classify_query},
    };
    let junk = "💥 日本語 🚀 \0\n\t{}[]<>'\"\\";
    assert!(!near(&json!(junk), &json!(1)));
    let _ = edit_delay(&Value::Null);
    assert!(turn_rows(&[], &[]).unwrap().is_empty());
    assert!(evaluate_impact_rows(&[], f64::NAN, &BTreeMap::new(), &[]).is_err());
    let _ = evaluate_explore_checks(None, &[Value::Null], Some(junk));
    assert!(validate_scenario_input(&Value::Null).is_err());
    let _ = score_turn(
        &solvarium_core::agent_scenario_run::ScenarioTurnExpectation {
            q: junk.into(),
            stage: None,
            kind: None,
            value: None,
            ids: vec![],
        },
        None,
    );

    let _ = iso_add(Some(junk), f64::NAN);
    assert!(parse_daily_field_note(&Value::Null, junk).is_none());
    assert!(compute_lookahead_window(&Value::Null, &Value::Null, Some(junk), 14.0).is_err());
    assert!(compute_spread_demand_14d(&Value::Null, &Value::Null).is_err());
    assert!(compute_monthly_cost_and_eva(&Value::Null, &Value::Null).is_err());
    assert!(validate_daily_input(Some(&Value::Null)).is_err());
    assert!(validate_versions_input(None, junk).is_err());

    assert_eq!(
        classify_query(junk, &ClassifyQueryContext::default()).template_id,
        "understanding-request"
    );

    assert!(claim_route(junk).is_none());
    assert_eq!(horizon_of(junk), 7);
    assert!(rate_in(junk, "ld").is_none());
    assert!(cap_in(junk).is_none());
    assert!(key_dates_from_doc(&json!({"text": junk})).is_empty());
    assert!(match_key(junk, &Value::Null).is_none());
    assert_eq!(net_time(&Value::Null).net_wd, 0);
    assert!(chronology(&Value::Null).is_empty());
    assert!(review_points(&Value::Null, Some(&Value::Null), Some(&Value::Null)).is_empty());

    assert_eq!(parity_of(&Value::Null), "not checked");
    assert!(pick_revisions(junk, &[]).is_empty());
    assert!(proposal_expired(Some(&Value::Null), junk, None).is_none());
    let _ = check_risk_figures(&json!({"probability": junk}));
    assert!(parse_model_risks(junk, &Value::Null, &[]).rows.is_empty());
    assert!(parse_model_risks("not json 💥 日本語", &Value::Null, &[]).unreadable);

    let _ = extract_mentions(junk);
    assert!(parse_location_constraint(junk).is_none());
    assert_eq!(detect_intent(junk).kind, "unknown");
    assert!(apply_edits(&Value::Null, &[]).is_err());
    assert!(driving_path(&Value::Null, junk, None).is_empty());
    assert_eq!(next_activity_id(&Value::Null), "A1");
    let _ = split_hash_pills(junk);
}

#[test]
fn golden_78_plugin_scan_short_and_malformed_inputs_lock() {
    use solvarium_core::plugin_scan::scan_package;

    for len in 0..=20 {
        let mut files = BTreeMap::new();
        files.insert("a.js".into(), "x".repeat(len));
        files.insert("b.html".into(), "<p>".chars().cycle().take(len).collect());
        files.insert("c.svg".into(), "s".repeat(len));
        let res = scan_package(&json!({}), &files);
        assert!(res.ok, "expected clean scan for len {len}");
        assert_eq!(res.scanned, 3);
    }
    let mut edge = BTreeMap::new();
    edge.insert("exact.js".into(), "importScripts".into());
    edge.insert("near.js".into(), "importScript".into());
    edge.insert("utf8.js".into(), "🚀é日".into());
    let res = scan_package(&json!({}), &edge);
    assert!(!res.ok);
    assert_eq!(res.scanned, 3);
    assert_eq!(res.findings.len(), 1);
    assert_eq!(res.findings[0].file, "exact.js");
    assert_eq!(res.findings[0].rule, "importScripts");
}

#[test]
fn golden_79_agent_core_detect_intent_all_37_eval_phrasings_lock() {
    use solvarium_core::agent_core::detect_intent;

    // All 37 rule-parser phrasings from app/src/agent/evalset.ts (case #10 is crew-handled, so detect_intent returns unknown).
    let cases: [(&str, &str, f64); 37] = [
        (
            "Add 50% to the duration of all #Piling activities",
            "multiply_duration",
            1.5,
        ),
        (
            "Add 3 days lag after every #Piling activity",
            "add_lag_after",
            3.0,
        ),
        ("Delay #Superstructure by 10 days", "delay_start", 10.0),
        (
            "Reduce the duration of #A14 by 20%",
            "multiply_duration",
            0.8,
        ),
        ("Set the duration of #A20 to 4 days", "set_duration", 4.0),
        (
            "Add 2 days to the duration of #A3",
            "add_duration_days",
            2.0,
        ),
        ("Double the duration of #A5", "multiply_duration", 2.0),
        ("Halve the duration of #A27", "multiply_duration", 0.5),
        (
            "Increase the duration of #MEP by 10%",
            "multiply_duration",
            1.1,
        ),
        ("#\"Steel frame A\" needs 3 Steel crew", "unknown", 0.0),
        ("Extend #A7 by 3 days", "add_duration_days", 3.0),
        ("Make #A12 take 2 days longer", "add_duration_days", 2.0),
        ("Shorten #A16 by 2 days", "add_duration_days", -2.0),
        ("Crash #A24 by 1 day", "add_duration_days", -1.0),
        ("Push #A18 back by 5 days", "delay_start", 5.0),
        ("Postpone #Envelope by 4 days", "delay_start", 4.0),
        ("Slip #A21 by 3 days", "delay_start", 3.0),
        ("#A9 should take 5 days", "set_duration", 5.0),
        ("Change #A26 to 4 days", "set_duration", 4.0),
        ("Make the steel frames 10% faster", "multiply_duration", 0.9),
        ("Piling will be 25% slower", "multiply_duration", 1.25),
        ("Extend #Envelope by 20%", "multiply_duration", 1.2),
        ("Make #A17 twice as long", "multiply_duration", 2.0),
        ("Put a 2 day gap after #A11", "add_lag_after", 2.0),
        ("Add a 1 week buffer before #A29", "add_lag_before", 7.0),
        ("Lengthen #A2 by 1 week", "add_duration_days", 7.0),
        ("Give #A6 3 more days", "add_duration_days", 3.0),
        ("#A10 needs 2 extra days", "add_duration_days", 2.0),
        ("Cut 2 days off #A4", "add_duration_days", -2.0),
        ("Reduce #Piling by 1 day", "add_duration_days", -1.0),
        ("Speed up #A25 by 15%", "multiply_duration", 0.85),
        ("Excavation will take 30% longer", "multiply_duration", 1.3),
        ("Hold #A19 for 2 days", "delay_start", 2.0),
        ("Make #A28 last 7 days", "set_duration", 7.0),
        ("Change the duration of #A3 to 4", "set_duration", 4.0),
        ("Add 2 days to #A13", "add_duration_days", 2.0),
        ("Add 1 week to #A23", "add_duration_days", 7.0),
    ];

    for (idx, (q, exp_kind, exp_val)) in cases.iter().enumerate() {
        let got = detect_intent(q);
        assert_eq!(
            got.kind, *exp_kind,
            "case #{idx} {q:?}: expected kind {exp_kind}, got {}",
            got.kind
        );
        assert!(
            (got.value - exp_val).abs() < 1e-9,
            "case #{idx} {q:?}: expected value {exp_val}, got {}",
            got.value
        );
    }
}

#[test]
fn golden_80_wave10_agent_parity_regression_fixes_lock() {
    use solvarium_core::agent_analysis_tools::with_record;
    use solvarium_core::agent_context_read::{doc_facts, eml_text};
    use solvarium_core::agent_control_answers::route_control;
    use solvarium_core::agent_cost_control::{control_intent, parse_variation};
    use solvarium_core::agent_delay_events::{delay_candidates, short_title};
    use solvarium_core::agent_explore::what_if_from_text;
    use solvarium_core::agent_progress_files::progress_lines;
    use solvarium_core::agent_sources::scan_numeric_tokens;

    // 1. agent_context_read: inline [page N], document-order clauses, sentence split, multipart .eml
    let f = doc_facts(
        "[page 1] Date: 3 February 2025\nUnder Clause 20.1 you shall submit within fourteen (14) days of this letter. See Sub-Clause 8.4(b).\nWeather fine. No incidents.",
        None,
    );
    assert_eq!(f.clauses, vec!["20.1", "8.4(b)"]);
    assert_eq!(f.periods.len(), 1);
    assert_eq!(f.periods[0].page, Some(1));
    assert!(f.events.is_empty());

    let raw_eml = "Subject: Minutes\r\nContent-Type: multipart/alternative; boundary=\"b1\"\r\n\r\n--b1\r\nContent-Type: text/plain\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\nSteel delivery =\r\nis late by 10 days.\r\n--b1\r\nContent-Type: text/html\r\n\r\n<p>html copy</p>\r\n--b1--";
    let parsed_eml = eml_text(raw_eml);
    assert!(
        parsed_eml
            .text
            .contains("Steel delivery is late by 10 days.")
    );
    assert!(!parsed_eml.text.contains("html copy"));

    // 2. agent_delay_events: date range working days + short_title sentence-starter cutoff
    assert_eq!(
        short_title("Late delivery of structural steel The structural steel delivery was delayed"),
        "Late delivery of structural steel"
    );
    let doc_ref = json!({
        "name": "letter.pdf",
        "facts": {
            "subject": "Late access",
            "dates": [{"text": "20/01/2025", "iso": "2025-01-20"}, {"text": "31/01/2025", "iso": "2025-01-31"}],
            "events": [{"quote": "Access to A3 was delayed from 20/01/2025 to 31/01/2025.", "page": 1}]
        }
    });
    let cands = delay_candidates(
        &doc_ref,
        &json!({"activities": [{"id": "A3", "name": "Site clearing"}]}),
    );
    assert_eq!(cands.len(), 1);
    assert_eq!(cands[0].wd, Some(9));
    assert_eq!(
        cands[0].dur.as_ref().map(|d| d.unit.as_str()),
        Some("range")
    );

    // 3. agent_explore: HLV initials + "<res> <n1> to <n2>" + "rate of <res> <num>"
    let proj = json!({
        "resources": [{"id": "R1", "name": "HLV", "cap": 1}, {"id": "R2", "name": "Tower crane", "cap": 1}],
        "calendars": {"c5": {"week": [0, 1, 1, 1, 1, 1, 0]}},
        "defaultCal": "c5"
    });
    assert!(
        what_if_from_text(&proj, "Add a second heavy lift vessel")
            .levers
            .is_some()
    );
    assert!(
        what_if_from_text(&proj, "Tower crane crews 1 to 3")
            .levers
            .is_some()
    );
    assert!(
        what_if_from_text(&proj, "rate of Tower crane 300")
            .levers
            .is_some()
    );

    // 4. agent_cost_control: cashflow "how much ... spend", "commit" excluded, parse_variation target
    assert_eq!(
        control_intent("how much do we spend in April?"),
        Some("cashflow")
    );
    assert_eq!(control_intent("commit the changes"), None);
    let pv = parse_variation("price variation 3: 25k on A6").expect("parsed variation");
    assert_eq!(pv.amount, 25000.0);
    assert_eq!(pv.target, "A6");

    // 5. agent_control_answers: dashboard edit exclusions
    assert_eq!(route_control("make a KPI dashboard"), None);
    assert_eq!(
        route_control("show the milestone tracker as a milestone trend analysis"),
        None
    );
    assert_eq!(
        route_control("change the milestone tracker to an MTA"),
        None
    );

    // 6. agent_progress_files: written dates normalized to dd/mm/yyyy
    let pl = progress_lines("Mobilise & site setup completed 5 July 2024.");
    assert_eq!(pl.len(), 1);
    assert!(pl[0].line.contains("05/07/2024"));

    // 7. agent_analysis_tools: quality module name is "Assurance · DCMA"
    let wr = with_record(
        "quality score",
        &json!({"key": "quality", "text": ["Score ", {"b": "85"}]}),
        &json!({"meta": {"rev": "rev 01", "dataDate": "01/07/2024"}}),
    );
    assert_eq!(wr["record"]["module"], "Assurance · DCMA");

    // 8. agent_sources: UTF-16 code unit offsets + "DD/MM/YY HH:MM" date span
    let s = "Finish · 02/01/24 17:00 (day 30–60)";
    let toks = scan_numeric_tokens(s);
    assert!(
        toks.iter()
            .any(|t| t.raw == "02/01/24 17:00" && t.is_str && t.at == 9 && t.len == 14)
    );
    assert!(
        toks.iter()
            .any(|t| t.raw == "60" && !t.is_str && t.at == 32)
    );
}
