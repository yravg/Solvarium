//! Golden lock & malformed-input zero-panic suite for all 12 modules ported in
//! Parity Swarm #44 (`validate`, `resource_demand`, `plugin_manifest`, `plugin_policy`,
//! `plugin_scan`, `plugin_view_tree`, `solver_contract`, `agent_tiers`,
//! `agent_sanitize`, `agent_mentions`, `memory_similarity`, `memory_recall`).

use std::collections::{BTreeMap, HashMap};

use serde_json::{Value, json};
use solvarium_core::agent_mentions::{
    agent_mentions, apply_at_pick, apply_pick, at_query, at_text, parse_segments, pill_text,
    split_at_mentions, strip_agent_mentions, trailing_query,
};
use solvarium_core::agent_sanitize::{find_violations, sanitize};
use solvarium_core::agent_tiers::{ToolTier, caller_max, tier_of, tier_rank, tool_gate};
use solvarium_core::memory_recall::{
    MemoryEditPayload, MemoryIndex, MemoryStoredRecord, apply_rerank, derive, keep_score,
    memory_line, memory_refs, view, with_score,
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
    SOLVER_PROTOCOL, ScheduledActivityItem, SolverPluginMeta, compare_schedules_parity,
    is_external_solver_plugin, no_external_plugin_message, solver_contract_info,
    validate_solver_request,
};
use solvarium_core::validate::{
    CpmCheckLike, cycle_message, find_cycle, issue_lines, issue_text, new_issues, validate_project,
};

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
    }
}
