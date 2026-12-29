//! Tiny CLI harness for cross-language parity tests (`app/scripts/test-parity-rust-agent-engine.mjs`).
//! Reads JSON commands from stdin (`{ "op": "...", "payload": ... }` or `{ "batch": [...] }`)
//! and prints JSON results on stdout.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::io::{self, Read};

use serde_json::{Value, json};
use solvarium_core::agent_brain::{build_brain, chip_node_ids, local_graph, refs_for, scope_lessons};
use solvarium_core::agent_docs_block::{DOCS_MAX_CHARS, docs_block, refs_note};
use solvarium_core::agent_follow_up::{answer_key, carry_route, last_answer_key};
use solvarium_core::agent_intents::{detect_analysis_intent, preset_question};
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
    MemoryIndex, MemoryStoredRecord, MemoryViewRecord, ScoredMemoryHit, apply_rerank, derive,
    keep_score, memory_line, memory_refs, view, with_score,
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
use solvarium_core::plugin_engine_rule::{scan_rule_code, seeded_rng_seq};
use solvarium_core::plugin_manifest::{
    is_connector_scope, is_key, is_semver, parse_manifest, path_error, scope_tier, semver_cmp,
    validate_manifest,
};
use solvarium_core::plugin_policy::{
    KillListEntry, allows, effective_manifest, killed_by, licence_permits_fork, normalize_policy,
    refusal, trust_of,
};
use solvarium_core::plugin_rule_points::{
    check_output, check_rows, cost_rollup, duration_proposal, export_file_of, field_values,
    input_of, order_of, rank_strategies, risk_config, risk_summary,
};
use solvarium_core::plugin_scan::scan_package;
use solvarium_core::plugin_shared_core::{AdapterSpec, check_runtime_call, scopes_of, validate_core};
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
use solvarium_core::view_url::{hash_name, resolve_tab};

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
        "rule_points" => {
            let proj = &p["project"];
            let inp = input_of("priority.rule", proj, &p["ctx"]);
            let ok_prio = check_output("priority.rule", &p["prioOut"], &inp);
            let bad_prio = check_output("priority.rule", &p["badPrioOut"], &inp);
            let ord = order_of(&inp, &p["prioOut"]);
            let chk_rows = check_rows(&p["checkOut"]);
            let fv = field_values(&p["fieldOut"]);
            let dp = duration_proposal(proj, &p["durOut"]);
            let rs = risk_summary(&p["simResult"]);
            let rc = risk_config(&p["riskOut"]);
            let cr = cost_rollup(proj, &p["costOut"]);
            let strategies = p["strategies"].as_array().map_or(&[][..], Vec::as_slice);
            let ranked = rank_strategies(strategies, &p["objOut"]);
            let exp = export_file_of(&p["expOut"]);
            let exp_chk = check_output("export.format", &p["expOut"], &inp);
            json!({
                "input": inp,
                "okPrio": ok_prio,
                "badPrio": bad_prio,
                "order": ord,
                "checkRows": chk_rows,
                "fieldValues": fv,
                "durationProposal": dp,
                "riskSummary": rs,
                "riskConfig": rc,
                "costRollup": cr,
                "ranked": ranked,
                "exportFile": exp,
                "exportCheck": exp_chk,
            })
        }
        "engine_rule_scan" => {
            let samples: Vec<Value> = p["codes"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|c| json!(scan_rule_code(c.as_str())))
                .collect();
            let rng = seeded_rng_seq(p["seed"].as_u64().unwrap_or(0) as u32, 5);
            json!({ "scans": samples, "rng": rng })
        }
        "cmd_diff" => json!(diff_project(&p["before"], &p["after"])),
        "shared_core" => {
            let adapter: AdapterSpec = serde_json::from_value(p["adapter"].clone()).unwrap_or(AdapterSpec {
                app: String::new(),
                scopes: vec![],
                methods: HashMap::new(),
            });
            let scopes = scopes_of(&p["manifest"], &adapter.app);
            let valid = validate_core(&p["manifest"], &adapter);
            let invalid = validate_core(&p["badManifest"], &adapter);
            let info = check_runtime_call(&adapter, &p["manifest"], &p["infoMsg"]);
            let not_found = check_runtime_call(&adapter, &p["manifest"], &p["missingMsg"]);
            json!({
                "scopes": scopes,
                "valid": valid,
                "invalid": invalid,
                "info": info,
                "notFound": not_found,
            })
        }
        "plugin_commands" => {
            let taken: HashSet<String> = p["taken"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter_map(|v| v.as_str().map(String::from))
                .collect();
            let descs = command_descriptors(&p["record"], &taken);
            let placed_rib = placed_at(&descs, "ribbon.group", p["gid"].as_str(), None);
            let placed_row = placed_at(&descs, "gantt.rowMenu", None, Some(&p["activity"]));
            let label = descs
                .first()
                .map(|d| placement_label(d, "ribbon.group"))
                .unwrap_or_default();
            json!({
                "commandId": command_id(p["key"].as_str().unwrap_or(""), p["id"].as_str().unwrap_or("")),
                "canon": canon_hotkey(p["hotkey"].as_str().unwrap_or("")),
                "descriptors": descs,
                "placedRibbon": placed_rib,
                "placedRow": placed_row,
                "label": label,
            })
        }
        "view_url" => {
            let tabs: Vec<String> = p["hashInputs"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|v| hash_name(v.as_str().unwrap_or("")))
                .collect();
            let resolved: Vec<Value> = p["resolveInputs"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|v| json!(resolve_tab(v.as_str())))
                .collect();
            json!({ "hashNames": tabs, "resolved": resolved })
        }
        "agent_brain" => {
            let code = p["code"].as_str().unwrap_or("");
            let chips = p["chips"].as_array().map_or(&[][..], Vec::as_slice);
            let entries = p["entries"].as_array().map_or(&[][..], Vec::as_slice);
            let lessons = p["lessons"].as_array().map_or(&[][..], Vec::as_slice);
            let brain = build_brain(entries, lessons);
            let local = local_graph(&brain, p["focus"].as_str().unwrap_or(""), 1);
            let refs = refs_for(&p["tag"], chips, lessons, p["text"].as_str().unwrap_or(""));
            let acts = p["scopeActs"].as_array().map_or(&[][..], Vec::as_slice);
            let scoped = scope_lessons(lessons, code, acts, 3);
            json!({
                "chipNodes": chip_node_ids(code, chips),
                "brain": brain,
                "local": local,
                "refs": refs,
                "scopeLessons": scoped,
            })
        }
        "agent_wording" => {
            let names: Vec<String> = p["messages"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|m| {
                    let hint: ScenarioNameHint = m
                        .get("hint")
                        .and_then(|h| serde_json::from_value(h.clone()).ok())
                        .unwrap_or_default();
                    scenario_name_from(m.get("msg").and_then(Value::as_str), &hint)
                })
                .collect();
            let acc_new = accept_into(
                p["scenarios"].as_array().map_or(&[][..], Vec::as_slice),
                p["activeId"].as_str(),
                &p["entry"],
                false,
            );
            let acc_draft = accept_into(
                p["scenarios"].as_array().map_or(&[][..], Vec::as_slice),
                p["activeId"].as_str(),
                &p["entry"],
                true,
            );
            let imp = estimated_impact_line(
                Some(&TimeImpact {
                    delta: -5.0,
                    before: json!(120),
                    after: json!(115),
                }),
                "d",
            );
            json!({
                "names": names,
                "acceptNew": acc_new,
                "acceptDraft": acc_draft,
                "impact": imp,
                "greeting": greeting_text(),
                "proposed": edits_proposed_line(4),
                "accepted": edits_accepted_line(4),
                "driving": diagnose_driving_wording("A2", "A1"),
                "compressIntro": compress_intro("A5"),
                "compressLine": compress_reduce_line("A1", &json!(10), &json!(7)),
                "code1": code_identified("CON", 1),
                "codeN": code_identified("CON", 3),
                "bulkFind": bulk_find_name("Pour", 5),
                "bulkInc": bulk_increase_pct("Pour", 5, &json!(10)),
                "reducePct": reduce_pct_line("#CON", &json!(20)),
                "prereq": add_multi_prereq_wording("A", "B", "C"),
                "zone": add_multi_zone_wording("QA", Some("W1"), &json!(2), "A", "B"),
            })
        }
        "agent_shorthand" => {
            let expanded: Vec<String> = p["inputs"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|s| expand_shorthand(s.as_str()))
                .collect();
            let scoped = phrase_scope(&p["project"], p["phraseMsg"].as_str().unwrap_or(""));
            let missing = phrase_scope(&p["project"], p["missingMsg"].as_str().unwrap_or(""));
            json!({ "expanded": expanded, "scoped": scoped, "missing": missing })
        }
        "agent_intents" => {
            let detected: Vec<Option<&str>> = p["queries"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|q| detect_analysis_intent(q.as_str().unwrap_or("")))
                .collect();
            let pq = preset_question("Trace {act}", Some(&p["project"]));
            json!({ "detected": detected, "presetQuestion": pq })
        }
        "agent_summary" => {
            let proj = &p["project"];
            json!({
                "summary": build_project_summary(proj),
                "softCodes": infer_soft_codes(proj),
                "patterns": detect_parade_patterns(proj),
                "interfaces": detect_interfaces(proj),
            })
        }
        "explore_deep" => {
            let bound: HashSet<String> = p["bound"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter_map(|v| v.as_str().map(String::from))
                .collect();
            let with_pool = add_gangs(
                &p["project"],
                p["limit"].as_f64(),
                p["rate"].as_f64().unwrap_or(0.0),
                &bound,
            );
            let crews: HashMap<String, f64> = p
                .get("crews")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            let applied = with_crews(&with_pool, &crews);
            let durs: Vec<i64> = [1.0, 2.0, 3.0, 4.0]
                .iter()
                .map(|&k| crew_dur(10.0, k))
                .collect();
            let crewable_flags: Vec<bool> = p["project"]["activities"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(crewable)
                .collect();
            json!({
                "durs": durs,
                "crewable": crewable_flags,
                "withPool": with_pool,
                "applied": applied,
                "usage": crew_usage(&p["res"]),
                "peak": peak_crews(&p["res"]),
                "hist": crew_hist(&p["res"], 4, None),
            })
        }
        "agent_docs_block" => {
            let refs = p["refs"].as_array().map_or(&[][..], Vec::as_slice);
            let max_c = p["max"].as_u64().map_or(DOCS_MAX_CHARS, |n| n as usize);
            json!({
                "refsNote": refs_note(refs),
                "docsFull": docs_block(refs, DOCS_MAX_CHARS),
                "docsCut": docs_block(refs, max_c),
            })
        }
        "planner_policy" => {
            let cases: Vec<Value> = p["cases"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|c| {
                    json!(next_review(
                        &c["project"],
                        &c["plan"],
                        c["probability"].as_f64(),
                        c["costMissing"].as_bool().unwrap_or(false),
                    ))
                })
                .collect();
            json!(cases)
        }
        "agent_key_outputs" => {
            let cells: Vec<String> = p["cells"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|c| csv_cell(Some(c)))
                .collect();
            json!({
                "cells": cells,
                "outputs": key_outputs(&p["message"]),
            })
        }
        "agent_follow_up" => {
            let msgs = p["msgs"].as_array().map_or(&[][..], Vec::as_slice);
            let last = last_answer_key(msgs);
            let carried: Vec<Option<String>> = p["followUps"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|m| carry_route(last.as_deref(), m.as_str()))
                .collect();
            let ak = answer_key::<fn(&str) -> Option<String>, fn(&str) -> bool>(
                msgs,
                p["answerMsg"].as_str().unwrap_or(""),
                None,
                None,
            );
            json!({ "last": last, "carried": carried, "answerKey": ak })
        }
        _ => json!({ "error": format!("unknown op: {op}") }),
    }
}

/// Execute the pure Rust compute for one request without artificial `json!({...})`
/// output re-serialization, so the benchmark compares Rust compute vs JS compute fairly.
fn bench_handle(req: &Value) -> usize {
    let op = req["op"].as_str().unwrap_or("");
    let p = &req["payload"];
    match op {
        "rule_points" => {
            let proj = &p["project"];
            let inp = input_of("priority.rule", proj, &p["ctx"]);
            let a = check_output("priority.rule", &p["prioOut"], &inp).len();
            let b = check_output("priority.rule", &p["badPrioOut"], &inp).len();
            let c = order_of(&inp, &p["prioOut"]).len();
            let d = check_rows(&p["checkOut"]).len();
            let e = field_values(&p["fieldOut"]).is_object() as usize;
            let f = duration_proposal(proj, &p["durOut"]).is_object() as usize;
            let g = risk_summary(&p["simResult"]).is_some() as usize;
            let h = risk_config(&p["riskOut"]).is_object() as usize;
            let i = cost_rollup(proj, &p["costOut"]).is_object() as usize;
            let strategies = p["strategies"].as_array().map_or(&[][..], Vec::as_slice);
            let j = rank_strategies(strategies, &p["objOut"]).len();
            let k = export_file_of(&p["expOut"]).is_object() as usize;
            let l = check_output("export.format", &p["expOut"], &inp).len();
            a + b + c + d + e + f + g + h + i + j + k + l
        }
        "engine_rule_scan" => {
            let n: usize = p["codes"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|c| usize::from(scan_rule_code(c.as_str()).ok))
                .sum();
            n + seeded_rng_seq(p["seed"].as_u64().unwrap_or(0) as u32, 5).len()
        }
        "cmd_diff" => diff_project(&p["before"], &p["after"]).len(),
        "shared_core" => {
            let adapter: AdapterSpec =
                serde_json::from_value(p["adapter"].clone()).unwrap_or(AdapterSpec {
                    app: String::new(),
                    scopes: vec![],
                    methods: HashMap::new(),
                });
            let a = scopes_of(&p["manifest"], &adapter.app).map_or(0, |v| v.len());
            let b = usize::from(validate_core(&p["manifest"], &adapter).ok);
            let c = usize::from(validate_core(&p["badManifest"], &adapter).ok);
            let d = check_runtime_call(&adapter, &p["manifest"], &p["infoMsg"]).is_object() as usize;
            let e = check_runtime_call(&adapter, &p["manifest"], &p["missingMsg"]).is_object() as usize;
            a + b + c + d + e
        }
        "plugin_commands" => {
            let taken: HashSet<String> = p["taken"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter_map(|v| v.as_str().map(String::from))
                .collect();
            let descs = command_descriptors(&p["record"], &taken);
            let r1 = placed_at(&descs, "ribbon.group", p["gid"].as_str(), None).len();
            let r2 = placed_at(&descs, "gantt.rowMenu", None, Some(&p["activity"])).len();
            let l = descs
                .first()
                .map_or(0, |d| placement_label(d, "ribbon.group").len());
            command_id(p["key"].as_str().unwrap_or(""), p["id"].as_str().unwrap_or("")).len()
                + canon_hotkey(p["hotkey"].as_str().unwrap_or("")).len()
                + descs.len()
                + r1
                + r2
                + l
        }
        "view_url" => {
            let a: usize = p["hashInputs"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|v| hash_name(v.as_str().unwrap_or("")).len())
                .sum();
            let b: usize = p["resolveInputs"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|v| resolve_tab(v.as_str()).tab.len())
                .sum();
            a + b
        }
        "agent_brain" => {
            let code = p["code"].as_str().unwrap_or("");
            let chips = p["chips"].as_array().map_or(&[][..], Vec::as_slice);
            let entries = p["entries"].as_array().map_or(&[][..], Vec::as_slice);
            let lessons = p["lessons"].as_array().map_or(&[][..], Vec::as_slice);
            let brain = build_brain(entries, lessons);
            let local = local_graph(&brain, p["focus"].as_str().unwrap_or(""), 1);
            let refs = refs_for(&p["tag"], chips, lessons, p["text"].as_str().unwrap_or(""));
            let acts = p["scopeActs"].as_array().map_or(&[][..], Vec::as_slice);
            let scoped = scope_lessons(lessons, code, acts, 3);
            chip_node_ids(code, chips).len() + brain.nodes.len() + local.nodes.len() + refs.len() + scoped.len()
        }
        "agent_wording" => {
            let n: usize = p["messages"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|m| {
                    let hint: ScenarioNameHint = m
                        .get("hint")
                        .and_then(|h| serde_json::from_value(h.clone()).ok())
                        .unwrap_or_default();
                    scenario_name_from(m.get("msg").and_then(Value::as_str), &hint).len()
                })
                .sum();
            let scenarios = p["scenarios"].as_array().map_or(&[][..], Vec::as_slice);
            let a1 = accept_into(scenarios, p["activeId"].as_str(), &p["entry"], false).is_object() as usize;
            let a2 = accept_into(scenarios, p["activeId"].as_str(), &p["entry"], true).is_object() as usize;
            let imp = estimated_impact_line(
                Some(&TimeImpact { delta: -5.0, before: json!(120), after: json!(115) }),
                "d",
            )
            .map_or(0, |s| s.len());
            n + a1
                + a2
                + imp
                + greeting_text().len()
                + edits_proposed_line(4).len()
                + edits_accepted_line(4).len()
                + diagnose_driving_wording("A2", "A1").len()
                + compress_intro("A5").len()
                + compress_reduce_line("A1", &json!(10), &json!(7)).len()
                + code_identified("CON", 1).len()
                + code_identified("CON", 3).len()
                + bulk_find_name("Pour", 5).len()
                + bulk_increase_pct("Pour", 5, &json!(10)).len()
                + reduce_pct_line("#CON", &json!(20)).len()
                + add_multi_prereq_wording("A", "B", "C").len()
                + add_multi_zone_wording("QA", Some("W1"), &json!(2), "A", "B").len()
        }
        "agent_shorthand" => {
            let a: usize = p["inputs"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|s| expand_shorthand(s.as_str()).len())
                .sum();
            let b = phrase_scope(&p["project"], p["phraseMsg"].as_str().unwrap_or("")).map_or(0, |v| v.len());
            let c = phrase_scope(&p["project"], p["missingMsg"].as_str().unwrap_or("")).map_or(0, |v| v.len());
            a + b + c
        }
        "agent_intents" => {
            let a: usize = p["queries"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter(|q| detect_analysis_intent(q.as_str().unwrap_or("")).is_some())
                .count();
            a + preset_question("Trace {act}", Some(&p["project"])).len()
        }
        "agent_summary" => {
            let proj = &p["project"];
            build_project_summary(proj).activity_count
                + infer_soft_codes(proj).len()
                + detect_parade_patterns(proj).len()
                + detect_interfaces(proj).len()
        }
        "explore_deep" => {
            let bound: HashSet<String> = p["bound"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter_map(|v| v.as_str().map(String::from))
                .collect();
            let with_pool = add_gangs(&p["project"], p["limit"].as_f64(), p["rate"].as_f64().unwrap_or(0.0), &bound);
            let crews: HashMap<String, f64> = p
                .get("crews")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            let applied = with_crews(&with_pool, &crews);
            let dsum: i64 = [1.0, 2.0, 3.0, 4.0].iter().map(|&k| crew_dur(10.0, k)).sum();
            let csum: usize = p["project"]["activities"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter(|a| crewable(a))
                .count();
            (dsum as usize)
                + csum
                + applied.is_object() as usize
                + crew_usage(&p["res"]).len()
                + (peak_crews(&p["res"]) as usize)
                + crew_hist(&p["res"], 4, None).len()
        }
        "agent_docs_block" => {
            let refs = p["refs"].as_array().map_or(&[][..], Vec::as_slice);
            let max_c = p["max"].as_u64().map_or(DOCS_MAX_CHARS, |n| n as usize);
            refs_note(refs).len() + docs_block(refs, DOCS_MAX_CHARS).len() + docs_block(refs, max_c).len()
        }
        "planner_policy" => p["cases"]
            .as_array()
            .map_or(&[][..], Vec::as_slice)
            .iter()
            .map(|c| {
                next_review(
                    &c["project"],
                    &c["plan"],
                    c["probability"].as_f64(),
                    c["costMissing"].as_bool().unwrap_or(false),
                )
                .action
                .len()
            })
            .sum(),
        "agent_key_outputs" => {
            let a: usize = p["cells"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|c| csv_cell(Some(c)).len())
                .sum();
            a + key_outputs(&p["message"]).len()
        }
        "agent_follow_up" => {
            let msgs = p["msgs"].as_array().map_or(&[][..], Vec::as_slice);
            let last = last_answer_key(msgs);
            let a: usize = p["followUps"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter(|m| carry_route(last.as_deref(), m.as_str()).is_some())
                .count();
            let b = usize::from(
                answer_key::<fn(&str) -> Option<String>, fn(&str) -> bool>(
                    msgs,
                    p["answerMsg"].as_str().unwrap_or(""),
                    None,
                    None,
                )
                .is_some(),
            );
            a + b
        }
        "validate_project" => {
            let r = validate_project(&p["project"], None);
            let lines = issue_lines(&r);
            let txt = issue_text(&r.errors, 3, r.n_errors);
            r.n_errors + r.n_warnings + lines.len() + txt.len()
        }
        "find_cycle" => {
            let acts = p["activities"].as_array().map_or(&[][..], Vec::as_slice);
            find_cycle(acts).map_or(0, |c| cycle_message(&c).len())
        }
        "has_resource_demand" => usize::from(has_resource_demand(&p["project"])),
        "manifest_parse" => parse_manifest(p["text"].as_str().unwrap_or("")).errors.len(),
        "manifest_validate" => {
            let app = p["app"].as_str().unwrap_or("solvarium");
            validate_manifest(&p["manifest"], app, None).errors.len()
        }
        "policy_eval" => {
            let norm = normalize_policy(&p["policy"]);
            let company = p["company"].as_bool().unwrap_or(false);
            let verified = p["verified"].as_bool().unwrap_or(false);
            let ref_res = refusal(&p["manifest"], &p["policy"], company, verified, &[]);
            let eff = effective_manifest(&p["manifest"], &p["policy"]);
            let allow_res = allows(&p["policy"], p["what"].as_str().unwrap_or("install"), p["role"].as_str().unwrap_or("admin"));
            let tr = trust_of(&p["record"]);
            let fk = licence_permits_fork(p["licence"].as_str());
            usize::from(norm.public_store) + usize::from(ref_res.is_some()) + usize::from(eff.is_object()) + usize::from(allow_res.ok) + usize::from(tr.verified) + usize::from(fk)
        }
        "scan_package" => {
            let mut files: BTreeMap<String, String> = BTreeMap::new();
            if let Some(obj) = p["files"].as_object() {
                for (k, v) in obj {
                    files.insert(k.clone(), v.as_str().unwrap_or("").to_string());
                }
            }
            scan_package(&p["manifest"], &files).findings.len()
        }
        "view_tree" => {
            let v = normalize_view(&p["view"]);
            let r = normalize_result(&p["result"]);
            v.view.as_deref().map_or(0, |vw| view_text(vw).len()) + usize::from(r.view.is_some())
        }
        "agent_sanitize" => {
            let text = p["text"].as_str().unwrap_or("");
            find_violations(text).len() + sanitize(text).len()
        }
        "agent_mentions" => {
            let text = p["text"].as_str().unwrap_or("");
            let roster: Vec<String> = p["roster"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter_map(|v| v.as_str().map(String::from))
                .collect();
            parse_segments(text).len()
                + split_at_mentions(text, &roster).len()
                + agent_mentions(text, &roster).len()
                + strip_agent_mentions(text, &roster).len()
        }
        "memory_similarity" => {
            let text = p["text"].as_str().unwrap_or("");
            tokenize(text).len() + guess_op(text).len() + usize::from(project_class(&p["project"], None).is_some())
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
            let tokens: Vec<String> = p["tokens"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter_map(|v| v.as_str().map(String::from))
                .collect();
            let k = p["k"].as_u64().unwrap_or(5) as usize;
            let raw_recall = idx.recall(&cls, &tokens, k, now, None);
            let raw_best = idx.best(&cls, k, now, p["op"].as_str());
            raw_recall.len() + raw_best.len()
        }
        _ => usize::from(!handle(req).is_null()),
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
                let _ = std::hint::black_box(bench_handle(item));
            }
            let t0 = std::time::Instant::now();
            let mut last_count = 0usize;
            let mut checksum = 0usize;
            for _ in 0..repeat {
                for item in batch {
                    checksum = checksum.wrapping_add(std::hint::black_box(bench_handle(item)));
                    last_count += 1;
                }
            }
            let elapsed_ms = t0.elapsed().as_secs_f64() * 1000.0;
            println!(
                "{}",
                json!({ "ops": last_count, "computeMs": elapsed_ms, "checksum": checksum })
            );
        } else {
            let out: Vec<Value> = batch.iter().map(handle).collect();
            println!("{}", Value::Array(out));
        }
    } else {
        println!("{}", handle(&req));
    }
}
