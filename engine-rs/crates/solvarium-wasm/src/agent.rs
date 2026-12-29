//! WASM bindings for Wave 1-5 pure-compute agent, plugin, state, and engine modules
//! in `solvarium-core` (all 73 ported modules). Zero-panic on malformed JSON.

use wasm_bindgen::prelude::wasm_bindgen;

use std::collections::{BTreeMap, HashMap, HashSet};

use serde_json::{Value, json};
use solvarium_core::agent_brain::{
    build_brain, chip_node_ids, local_graph, refs_for, scope_lessons,
};
use solvarium_core::agent_docs_block::{DOCS_MAX_CHARS, docs_block, refs_note};
use solvarium_core::agent_follow_up::{answer_key, carry_route, last_answer_key};
use solvarium_core::agent_intents::{detect_analysis_intent, preset_question};
use solvarium_core::agent_key_outputs::{csv_cell, key_outputs};
use solvarium_core::agent_mentions::{
    agent_mentions as core_agent_mentions, apply_at_pick, apply_pick, at_query, at_text,
    parse_segments, pill_text, split_at_mentions, strip_agent_mentions, trailing_query,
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
use solvarium_core::plugin_shared_core::{
    AdapterSpec, check_runtime_call, scopes_of, validate_core,
};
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

fn handle_direct(op: &str, f: &str, p: &Value) -> Option<Value> {
    match (op, f) {
        ("validate_project", "issue_text") => {
            let list: Vec<solvarium_core::validate::ValidationIssue> =
                serde_json::from_value(p["list"].clone()).unwrap_or_default();
            let n = p["n"].as_u64().unwrap_or(3) as usize;
            let total = p["total"]
                .as_u64()
                .map(|v| v as usize)
                .unwrap_or(list.len());
            Some(json!(issue_text(&list, n, total)))
        }
        ("validate_project", "issue_lines") => {
            let r: ValidationResult =
                serde_json::from_value(p["result"].clone()).unwrap_or(ValidationResult {
                    ok: true,
                    errors: vec![],
                    warnings: vec![],
                    n_errors: 0,
                    n_warnings: 0,
                });
            Some(json!(issue_lines(&r)))
        }
        ("rule_points", "schedule_input") => {
            Some(json!(solvarium_core::plugin_rule_points::schedule_input(
                &p["project"],
                p.get("cpm").filter(|v| !v.is_null()),
            )))
        }
        ("rule_points", "input_of") => Some(json!(input_of(
            p["point"].as_str().unwrap_or(""),
            &p["project"],
            &p["ctx"],
        ))),
        ("rule_points", "check_output") => Some(json!(check_output(
            p["point"].as_str().unwrap_or(""),
            &p["out"],
            &p["input"],
        ))),
        ("rule_points", "order_of") => Some(json!(order_of(&p["input"], &p["out"]))),
        ("rule_points", "check_rows") => Some(json!(check_rows(&p["out"]))),
        ("rule_points", "field_values") => Some(json!(field_values(&p["out"]))),
        ("rule_points", "duration_proposal") => {
            Some(json!(duration_proposal(&p["project"], &p["out"])))
        }
        ("rule_points", "risk_summary") => Some(json!(risk_summary(&p["simResult"]))),
        ("rule_points", "risk_config") => Some(json!(risk_config(&p["out"]))),
        ("rule_points", "cost_rollup") => Some(json!(cost_rollup(&p["project"], &p["out"]))),
        ("rule_points", "rank_strategies") => {
            let strategies = p["strategies"].as_array().map_or(&[][..], Vec::as_slice);
            Some(json!(rank_strategies(strategies, &p["out"])))
        }
        ("rule_points", "export_file_of") => Some(json!(export_file_of(&p["out"]))),
        ("plugin_make_mod", "wants_make_mod") => Some(json!(
            solvarium_core::plugin_make_mod::wants_make_mod(p["text"].as_str().unwrap_or(""))
        )),
        ("plugin_make_mod", "coerce_plan") => Some(
            serde_json::to_value(solvarium_core::plugin_make_mod::coerce_plan(&p["plan"]))
                .unwrap_or(Value::Null),
        ),
        ("plugin_make_mod", "plan_from_text") => Some(
            serde_json::to_value(solvarium_core::plugin_make_mod::plan_from_text(
                p["text"].as_str().unwrap_or(""),
            ))
            .unwrap_or(Value::Null),
        ),
        ("plugin_make_mod", "plan_from_model") => Some(
            serde_json::to_value(solvarium_core::plugin_make_mod::plan_from_model(
                p["raw"].as_str().unwrap_or(""),
            ))
            .unwrap_or(Value::Null),
        ),
        ("plugin_make_mod", "draft_of") => {
            let pl: solvarium_core::plugin_make_mod::ModPlan =
                serde_json::from_value(p["plan"].clone()).ok()?;
            Some(
                serde_json::to_value(solvarium_core::plugin_make_mod::draft_of(&pl))
                    .unwrap_or(Value::Null),
            )
        }
        ("plugin_make_mod", "check_draft") => {
            let d: solvarium_core::plugin_make_mod::ModDraft =
                serde_json::from_value(p["draft"].clone()).ok()?;
            Some(
                serde_json::to_value(solvarium_core::plugin_make_mod::check_draft(&d))
                    .unwrap_or(Value::Null),
            )
        }
        ("plugin_make_mod", "preview_of") => {
            let d: solvarium_core::plugin_make_mod::ModDraft =
                serde_json::from_value(p["draft"].clone()).ok()?;
            Some(
                serde_json::to_value(solvarium_core::plugin_make_mod::preview_of(
                    &d,
                    p.get("data").filter(|v| !v.is_null()),
                ))
                .unwrap_or(Value::Null),
            )
        }
        ("plugin_wasm_rule", "wasm_hash") => {
            let bytes: Vec<u8> = p["bytes"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter_map(|v| v.as_u64().map(|n| n as u8))
                .collect();
            Some(json!(solvarium_core::plugin_wasm_rule::wasm_hash(&bytes)))
        }
        ("plugin_wasm_rule", "instrument") => {
            let bytes: Vec<u8> = p["bytes"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter_map(|v| v.as_u64().map(|n| n as u8))
                .collect();
            let res = solvarium_core::plugin_wasm_rule::instrument(&bytes);
            Some(json!({ "ok": res.ok, "bytes": res.bytes, "error": res.error }))
        }
        ("plugin_ext_edits", "apply_ext") => {
            let s: solvarium_core::plugin_ext_edits::ExtStructuralProposal =
                serde_json::from_value(p["structural"].clone()).ok()?;
            Some(solvarium_core::plugin_ext_edits::apply_ext(
                &p["project"],
                &s,
            ))
        }
        ("engine_arcl", f_arcl) => {
            use solvarium_core::arcl::{
                ArclProject, FeatureVector, SimpleCpm, arcl_place, detect_class, extract_features,
                skill_check, weighted_order,
            };
            let proj: ArclProject =
                serde_json::from_value(p["project"].clone()).unwrap_or(ArclProject {
                    horizon: 0,
                    default_cal: String::new(),
                    calendars: Default::default(),
                    resources: vec![],
                    activities: vec![],
                    domain: None,
                });
            match f_arcl {
                "skill_check" => Some(json!(skill_check(&proj))),
                "arcl_place" => {
                    let prio: Vec<String> = p["priority"]
                        .as_array()
                        .map_or(&[][..], Vec::as_slice)
                        .iter()
                        .filter_map(|v| v.as_str().map(String::from))
                        .collect();
                    Some(json!(arcl_place(&proj, &prio)))
                }
                "extract_features" => {
                    let cpm: SimpleCpm =
                        serde_json::from_value(p["cpm"].clone()).unwrap_or(SimpleCpm {
                            makespan: 1,
                            ls: Default::default(),
                            tf: Default::default(),
                            ef: Default::default(),
                        });
                    Some(json!(extract_features(&proj, &cpm)))
                }
                "weighted_order" => {
                    let feats: BTreeMap<String, FeatureVector> =
                        serde_json::from_value(p["features"].clone()).unwrap_or_default();
                    let w: FeatureVector =
                        serde_json::from_value(p["weights"].clone()).unwrap_or_default();
                    Some(json!(weighted_order(&proj, &feats, &w)))
                }
                "detect_class" => Some(json!(detect_class(
                    &proj,
                    p["isFast"].as_bool().unwrap_or(false)
                ))),
                _ => None,
            }
        }
        ("agent_brain", f_brain) => match f_brain {
            "chip_node_ids" => Some(json!(chip_node_ids(
                p["code"].as_str().unwrap_or(""),
                p["chips"].as_array().map_or(&[][..], Vec::as_slice),
            ))),
            "build_brain" => Some(json!(build_brain(
                p["entries"].as_array().map_or(&[][..], Vec::as_slice),
                p["lessons"].as_array().map_or(&[][..], Vec::as_slice),
            ))),
            "local_graph" => {
                let brain: solvarium_core::agent_brain::Brain =
                    serde_json::from_value(p["brain"].clone()).ok()?;
                Some(json!(local_graph(
                    &brain,
                    p["focus"].as_str().unwrap_or(""),
                    p["hops"].as_u64().unwrap_or(1) as usize,
                )))
            }
            "refs_for" => Some(json!(refs_for(
                &p["tag"],
                p["chips"].as_array().map_or(&[][..], Vec::as_slice),
                p["lessons"].as_array().map_or(&[][..], Vec::as_slice),
                p["text"].as_str().unwrap_or(""),
            ))),
            "scope_lessons" => Some(json!(scope_lessons(
                p["lessons"].as_array().map_or(&[][..], Vec::as_slice),
                p["code"].as_str().unwrap_or(""),
                p["activities"].as_array().map_or(&[][..], Vec::as_slice),
                p["limit"].as_u64().unwrap_or(3) as usize,
            ))),
            _ => None,
        },
        ("agent_wording", f_w) => match f_w {
            "scenario_name_from" => {
                let hint: ScenarioNameHint =
                    serde_json::from_value(p["hint"].clone()).unwrap_or_default();
                Some(json!(scenario_name_from(p["message"].as_str(), &hint)))
            }
            "accept_into" => Some(json!(accept_into(
                p["scenarios"].as_array().map_or(&[][..], Vec::as_slice),
                p["activeId"].as_str(),
                &p["entry"],
                p["draft"].as_bool().unwrap_or(false),
            ))),
            "estimated_impact_line" => {
                let imp: Option<TimeImpact> = p
                    .get("impact")
                    .filter(|v| !v.is_null())
                    .and_then(|v| serde_json::from_value(v.clone()).ok());
                Some(json!(estimated_impact_line(
                    imp.as_ref(),
                    p["unit"].as_str().unwrap_or("d"),
                )))
            }
            "greeting_text" => Some(json!(greeting_text())),
            "edits_proposed_line" => Some(json!(edits_proposed_line(
                p["n"].as_u64().unwrap_or(0) as usize
            ))),
            "edits_accepted_line" => Some(json!(edits_accepted_line(
                p["n"].as_u64().unwrap_or(0) as usize
            ))),
            "diagnose_driving_wording" => Some(json!(diagnose_driving_wording(
                p["target"].as_str().unwrap_or(""),
                p["driver"].as_str().unwrap_or(""),
            ))),
            "compress_intro" => Some(json!(compress_intro(p["target"].as_str().unwrap_or("")))),
            "compress_reduce_line" => Some(json!(compress_reduce_line(
                p["id"].as_str().unwrap_or(""),
                &p["before"],
                &p["after"],
            ))),
            "code_identified" => Some(json!(code_identified(
                p["code"].as_str().unwrap_or(""),
                p["n"].as_u64().unwrap_or(0) as usize,
            ))),
            "bulk_find_name" => Some(json!(bulk_find_name(
                p["name"].as_str().unwrap_or(""),
                p["n"].as_u64().unwrap_or(0) as usize,
            ))),
            "bulk_increase_pct" => Some(json!(bulk_increase_pct(
                p["name"].as_str().unwrap_or(""),
                p["n"].as_u64().unwrap_or(0) as usize,
                &p["pct"],
            ))),
            "reduce_pct_line" => Some(json!(reduce_pct_line(
                p["scope"].as_str().unwrap_or(""),
                &p["pct"],
            ))),
            "add_multi_prereq_wording" => Some(json!(add_multi_prereq_wording(
                p["before"].as_str().unwrap_or(""),
                p["newName"].as_str().unwrap_or(""),
                p["after"].as_str().unwrap_or(""),
            ))),
            "add_multi_zone_wording" => Some(json!(add_multi_zone_wording(
                p["name"].as_str().unwrap_or(""),
                p["root"].as_str(),
                &p["dur"],
                p["before"].as_str().unwrap_or(""),
                p["after"].as_str().unwrap_or(""),
            ))),
            _ => None,
        },
        ("explore_deep", f_ed) => match f_ed {
            "crew_dur" => Some(json!(crew_dur(
                p["d"].as_f64().unwrap_or(1.0),
                p["k"].as_f64().unwrap_or(1.0),
            ))),
            "crewable" => Some(json!(crewable(&p["a"]))),
            "add_gangs" => {
                let bound: HashSet<String> = p["bound"]
                    .as_array()
                    .map_or(&[][..], Vec::as_slice)
                    .iter()
                    .filter_map(|v| v.as_str().map(String::from))
                    .collect();
                Some(add_gangs(
                    &p["project"],
                    p["limit"].as_f64(),
                    p["rate"].as_f64().unwrap_or(0.0),
                    &bound,
                ))
            }
            "with_crews" => {
                let crews: HashMap<String, f64> =
                    serde_json::from_value(p["crews"].clone()).unwrap_or_default();
                Some(with_crews(&p["project"], &crews))
            }
            "crew_usage" => Some(json!(crew_usage(&p["res"]))),
            "peak_crews" => Some(json!(peak_crews(&p["res"]))),
            "crew_hist" => Some(json!(crew_hist(
                &p["res"],
                p["n"].as_u64().unwrap_or(12) as usize,
                p["span"].as_u64().map(|v| v as usize),
            ))),
            _ => None,
        },
        ("agent_system_one", f_s1) => {
            use solvarium_core::agent_system_one::{
                SystemOneProviderConfig, SystemOneQuestion, choice_q, http_error_message, noul_q,
                system_one_request,
            };
            match f_s1 {
                "choice_q" => {
                    let criteria: BTreeMap<String, String> =
                        serde_json::from_value(p["criteria"].clone()).unwrap_or_default();
                    Some(
                        serde_json::to_value(choice_q(
                            p["instructions"].as_str().unwrap_or(""),
                            criteria,
                        ))
                        .unwrap_or(Value::Null),
                    )
                }
                "noul_q" => Some(
                    serde_json::to_value(noul_q(p["instructions"].as_str().unwrap_or("")))
                        .unwrap_or(Value::Null),
                ),
                "system_one_request" => {
                    let cfg: SystemOneProviderConfig =
                        serde_json::from_value(p["provider"].clone()).unwrap_or_default();
                    let qs: BTreeMap<String, SystemOneQuestion> =
                        serde_json::from_value(p["questions"].clone()).unwrap_or_default();
                    Some(
                        serde_json::to_value(system_one_request(&cfg, p["state"].clone(), qs))
                            .unwrap_or(Value::Null),
                    )
                }
                "http_error_message" => Some(json!(http_error_message(
                    p["status"].as_u64().unwrap_or(0) as u16,
                    p["detail"].as_str().unwrap_or(""),
                ))),
                _ => None,
            }
        }
        ("agent_builder_score", f_bs) => {
            use solvarium_core::agent_builder_score::{
                BuilderActivityLike, BuilderSpecLike, CpmEval, open_end_count, score_build,
            };
            match f_bs {
                "open_end_count" => {
                    let acts: Vec<BuilderActivityLike> =
                        serde_json::from_value(p["activities"].clone()).unwrap_or_default();
                    Some(json!(open_end_count(&acts)))
                }
                "score_build" => {
                    let ref_spec: BuilderSpecLike =
                        serde_json::from_value(p["refSpec"].clone()).unwrap_or_default();
                    let got_spec: BuilderSpecLike =
                        serde_json::from_value(p["gotSpec"].clone()).unwrap_or_default();
                    let got_acts: Vec<BuilderActivityLike> =
                        serde_json::from_value(p["gotActs"].clone()).unwrap_or_default();
                    let ref_cpm: CpmEval =
                        serde_json::from_value(p["refCpm"].clone()).unwrap_or_default();
                    let got_cpm: CpmEval =
                        serde_json::from_value(p["gotCpm"].clone()).unwrap_or_default();
                    Some(
                        serde_json::to_value(score_build(
                            &ref_spec, &ref_cpm, &got_spec, &got_acts, &got_cpm,
                        ))
                        .unwrap_or(Value::Null),
                    )
                }
                _ => None,
            }
        }
        ("agent_jev_edit", f_je) => {
            use solvarium_core::agent_jev_edit::{
                CandidateActivity, amount_of, candidate_activities, expand_shorthand,
            };
            match f_je {
                "amount_of" => Some(
                    serde_json::to_value(amount_of(p["message"].as_str().unwrap_or("")))
                        .unwrap_or(Value::Null),
                ),
                "expand_shorthand" => {
                    Some(json!(expand_shorthand(p["message"].as_str().unwrap_or(""))))
                }
                "candidate_activities" => {
                    let acts: Vec<CandidateActivity> =
                        serde_json::from_value(p["activities"].clone()).unwrap_or_default();
                    let cands: Vec<String> = candidate_activities(
                        &acts,
                        p["message"].as_str().unwrap_or(""),
                        p["max"].as_u64().unwrap_or(25) as usize,
                    )
                    .into_iter()
                    .map(|a| a.id)
                    .collect();
                    Some(json!(cands))
                }
                _ => None,
            }
        }
        ("agent_compare_drop", f_cd) => {
            use solvarium_core::agent_compare_drop::{
                ActiveProjectInfo, DatedRevision, ProjectUpdateMatch, by_data_date, compare_route,
            };
            match f_cd {
                "compare_route" => {
                    let act: Option<ActiveProjectInfo> = p
                        .get("active")
                        .and_then(|v| serde_json::from_value(v.clone()).ok());
                    let m: Option<ProjectUpdateMatch> = p
                        .get("match")
                        .and_then(|v| serde_json::from_value(v.clone()).ok());
                    Some(json!(compare_route(act.as_ref(), m.as_ref())))
                }
                "by_data_date" => {
                    let ra: DatedRevision =
                        serde_json::from_value(p["a"].clone()).unwrap_or(DatedRevision {
                            key: "a".into(),
                            data_date: None,
                        });
                    let rb: DatedRevision =
                        serde_json::from_value(p["b"].clone()).unwrap_or(DatedRevision {
                            key: "b".into(),
                            data_date: None,
                        });
                    let (first, _second) = by_data_date(ra, rb);
                    Some(json!(first.key == "b"))
                }
                _ => None,
            }
        }
        ("agent_progress_attach", f_pa) => {
            use solvarium_core::agent_progress_attach::{cell_date, progress_from_grid};
            match f_pa {
                "cell_date" => Some(json!(cell_date(&p["value"]))),
                "progress_from_grid" => {
                    let grid: Vec<Vec<Value>> =
                        serde_json::from_value(p["grid"].clone()).unwrap_or_default();
                    Some(
                        serde_json::to_value(progress_from_grid(
                            &grid,
                            p["name"].as_str().unwrap_or("return"),
                        ))
                        .unwrap_or(Value::Null),
                    )
                }
                _ => None,
            }
        }
        ("agent_cost_actuals", f_ca) => {
            use solvarium_core::agent_cost_actuals::{
                amount_of, apply_cost_fix, cost_changes, cost_sheet, value_sheet,
            };
            match f_ca {
                "amount_of" => Some(json!(amount_of(&p["value"]))),
                "cost_sheet" => {
                    let rows: Vec<Vec<Value>> =
                        serde_json::from_value(p["rows"].clone()).unwrap_or_default();
                    Some(json!(cost_sheet(&rows)))
                }
                "value_sheet" => {
                    let rows: Vec<Vec<Value>> =
                        serde_json::from_value(p["rows"].clone()).unwrap_or_default();
                    let values: HashSet<String> = p["values"]
                        .as_array()
                        .map_or(&[][..], Vec::as_slice)
                        .iter()
                        .filter_map(|v| v.as_str().map(String::from))
                        .collect();
                    let more: Option<HashSet<String>> = p["names"].as_array().map(|arr| {
                        arr.iter()
                            .filter_map(|v| v.as_str().map(String::from))
                            .collect()
                    });
                    Some(json!(value_sheet(&rows, &values, more.as_ref())))
                }
                "cost_changes" => {
                    let per_act: BTreeMap<String, f64> =
                        serde_json::from_value(p["perAct"].clone()).unwrap_or_default();
                    Some(json!(cost_changes(&p["project"], &per_act)))
                }
                "apply_cost_fix" => Some(apply_cost_fix(&p["project"], &p["fix"])),
                _ => None,
            }
        }
        ("agent_first_look", f_fl) => {
            use solvarium_core::agent_first_look::{
                first_line, is_grounded, merge_usage, rank_questions,
            };
            match f_fl {
                "first_line" => {
                    let lines: Vec<String> = p["lines"]
                        .as_array()
                        .map_or(&[][..], Vec::as_slice)
                        .iter()
                        .filter_map(|v| v.as_str().map(String::from))
                        .collect();
                    Some(json!(first_line(&lines)))
                }
                "merge_usage" => {
                    let stored: BTreeMap<String, i64> =
                        serde_json::from_value(p["stored"].clone()).unwrap_or_default();
                    let fresh: BTreeMap<String, i64> =
                        serde_json::from_value(p["fresh"].clone()).unwrap_or_default();
                    Some(json!(merge_usage(&stored, &fresh)))
                }
                "rank_questions" => {
                    let usage: BTreeMap<String, i64> =
                        serde_json::from_value(p["usage"].clone()).unwrap_or_default();
                    Some(json!(rank_questions(
                        &usage,
                        p["n"].as_u64().unwrap_or(4) as usize,
                    )))
                }
                "is_grounded" => Some(json!(is_grounded(
                    p["text"].as_str().unwrap_or(""),
                    p["facts"].as_str().unwrap_or(""),
                ))),
                _ => None,
            }
        }
        ("agent_period_update", f_pu) => {
            use solvarium_core::agent_period_update::{UpdateActivity, cadence_dates, out_of_seq};
            match f_pu {
                "cadence_dates" => match cadence_dates(
                    p["start"].as_str().unwrap_or(""),
                    p["cadence"].as_str().unwrap_or(""),
                    p["until"].as_str().unwrap_or(""),
                ) {
                    Ok(dates) => Some(json!({ "ok": true, "dates": dates })),
                    Err(e) => Some(json!({ "ok": false, "error": e })),
                },
                "out_of_seq" => {
                    let acts: Vec<UpdateActivity> =
                        serde_json::from_value(p["activities"].clone()).unwrap_or_default();
                    Some(json!(
                        out_of_seq(&acts).into_iter().collect::<Vec<String>>()
                    ))
                }
                _ => None,
            }
        }
        ("agent_steps", f_st) => {
            use solvarium_core::agent_steps::{
                MatchGroupInput, StepActivityRef, build_match_groups, format_elapsed, mode_reply,
            };
            match f_st {
                "format_elapsed" => Some(json!(format_elapsed(p["ms"].as_f64()))),
                "build_match_groups" => {
                    let matches: Vec<MatchGroupInput> =
                        serde_json::from_value(p["matches"].clone()).unwrap_or_default();
                    let acts: Vec<StepActivityRef> =
                        serde_json::from_value(p["activities"].clone()).unwrap_or_default();
                    Some(json!(build_match_groups(&matches, &acts)))
                }
                "mode_reply" => Some(mode_reply(&p["msg"], p["mode"].as_str())),
                _ => None,
            }
        }
        ("agent_sub_merge", "plan_sub_merge") => {
            use solvarium_core::agent_sub_merge::plan_sub_merge;
            let res = plan_sub_merge(
                &p["master"],
                &p["sub"],
                p["offset"].as_i64().unwrap_or(0),
                p["name"].as_str(),
                p["phase"].as_str(),
            );
            Some(serde_json::to_value(res).unwrap_or(Value::Null))
        }
        ("agent_spider_answers", f_sa) => {
            use solvarium_core::agent_spider_answers::{
                SpiderViewInput, answer_spider_query, spider_fact_line, spider_facts_head,
                spider_impact,
            };
            match f_sa {
                "answer_spider_query" => {
                    let view: SpiderViewInput = serde_json::from_value(p["view"].clone()).ok()?;
                    Some(json!(answer_spider_query(&p["q"], &view)))
                }
                "spider_facts_head" => {
                    let view: SpiderViewInput = serde_json::from_value(p["view"].clone()).ok()?;
                    Some(json!(spider_facts_head(&view)))
                }
                "spider_fact_line" => {
                    let view: SpiderViewInput = serde_json::from_value(p["view"].clone()).ok()?;
                    Some(json!(spider_fact_line(
                        &view,
                        p["id"].as_str().unwrap_or(""),
                    )))
                }
                "spider_impact" => Some(json!(spider_impact(
                    p["before"].as_f64().unwrap_or(0.0),
                    p["after"].as_f64().unwrap_or(0.0),
                    p["finishLabel"].as_str().unwrap_or(""),
                ))),
                _ => None,
            }
        }
        ("agent_skedy_compare", f_sc) => {
            use solvarium_core::agent_skedy_compare::{
                RankedScheduleCandidate, learned_order, rank_schedule_candidates,
                validate_compare_inputs,
            };
            match f_sc {
                "validate_compare_inputs" => match validate_compare_inputs(&p["project"]) {
                    Ok(()) => Some(json!({ "ok": true })),
                    Err(e) => Some(json!({ "ok": false, "error": e })),
                },
                "learned_order" => Some(json!(learned_order(&p["project"], &p["cpm"]))),
                "rank_schedule_candidates" => {
                    let cands: Vec<RankedScheduleCandidate> =
                        serde_json::from_value(p["candidates"].clone()).unwrap_or_default();
                    Some(
                        serde_json::to_value(rank_schedule_candidates(cands))
                            .unwrap_or(Value::Null),
                    )
                }
                _ => None,
            }
        }
        ("agent_insights", f_in) => {
            use solvarium_core::agent_insights::{
                InsightFacts, InsightItem, assemble_insights, has_agent_history,
                start_here_from_facts, wants_overview,
            };
            match f_in {
                "wants_overview" => Some(json!(wants_overview(p["msg"].as_str().unwrap_or("")))),
                "has_agent_history" => Some(json!(has_agent_history(
                    p["sessions"].as_array().map_or(&[][..], Vec::as_slice),
                    p["project"].as_str().unwrap_or(""),
                    p["version"].as_str().unwrap_or(""),
                ))),
                "start_here_from_facts" => {
                    let facts: InsightFacts =
                        serde_json::from_value(p["facts"].clone()).unwrap_or_default();
                    Some(json!(start_here_from_facts(&facts)))
                }
                "assemble_insights" => {
                    let items: Vec<InsightItem> =
                        serde_json::from_value(p["items"].clone()).unwrap_or_default();
                    Some(
                        serde_json::to_value(assemble_insights(
                            p["projectName"].as_str(),
                            items,
                            p["startHere"].as_str().unwrap_or("").to_string(),
                        ))
                        .unwrap_or(Value::Null),
                    )
                }
                _ => None,
            }
        }
        ("agent_skill_eval", f_se) => {
            use solvarium_core::agent_skill_eval::{
                SkillCaseExpect, SkillEvalCaseResult, SkillEvalRun, SkillRouteResult,
                SkillRunComparison, check_case, compare_runs, fill_skill, moved_cases,
                suggest_edit,
            };
            match f_se {
                "fill_skill" => {
                    let defaults: (String, String, String) = (
                        p["defaults"][0].as_str().unwrap_or("").into(),
                        p["defaults"][1].as_str().unwrap_or("").into(),
                        p["defaults"][2].as_str().unwrap_or("").into(),
                    );
                    let vars: HashMap<String, String> =
                        serde_json::from_value(p["vars"].clone()).unwrap_or_default();
                    Some(json!(fill_skill(
                        p["prompt"].as_str().unwrap_or(""),
                        &vars,
                        (&defaults.0, &defaults.1, &defaults.2),
                        p["ask"].as_str().unwrap_or(""),
                    )))
                }
                "check_case" => {
                    let exp: SkillCaseExpect =
                        serde_json::from_value(p["expect"].clone()).unwrap_or_default();
                    let got: SkillRouteResult =
                        serde_json::from_value(p["got"].clone()).unwrap_or_default();
                    Some(json!(check_case(&exp, &got)))
                }
                "compare_runs" => {
                    let a: Option<SkillEvalRun> = p
                        .get("a")
                        .filter(|v| !v.is_null())
                        .and_then(|v| serde_json::from_value(v.clone()).ok());
                    let b: Option<SkillEvalRun> = p
                        .get("b")
                        .filter(|v| !v.is_null())
                        .and_then(|v| serde_json::from_value(v.clone()).ok());
                    let case_ids: Vec<String> = p["caseIds"]
                        .as_array()
                        .map_or(&[][..], Vec::as_slice)
                        .iter()
                        .filter_map(|v| v.as_str().map(String::from))
                        .collect();
                    Some(json!(compare_runs(a.as_ref(), b.as_ref(), &case_ids)))
                }
                "suggest_edit" => {
                    let r: Option<SkillEvalCaseResult> = p
                        .get("result")
                        .filter(|v| !v.is_null())
                        .and_then(|v| serde_json::from_value(v.clone()).ok());
                    Some(json!(suggest_edit(r.as_ref())))
                }
                "moved_cases" => {
                    let cmp: SkillRunComparison = serde_json::from_value(p["cmp"].clone()).ok()?;
                    let cases: Vec<(String, String)> = p["cases"]
                        .as_array()
                        .map_or(&[][..], Vec::as_slice)
                        .iter()
                        .map(|c| {
                            (
                                c["id"].as_str().unwrap_or("").to_string(),
                                c["name"].as_str().unwrap_or("").to_string(),
                            )
                        })
                        .collect();
                    Some(json!(moved_cases(&cmp, &cases)))
                }
                _ => None,
            }
        }
        ("agent_progress_files", f_pf) => {
            use solvarium_core::agent_progress_files::{progress_lines, with_ids};
            match f_pf {
                "progress_lines" => Some(json!(progress_lines(p["text"].as_str().unwrap_or("")))),
                "with_ids" => Some(json!(with_ids(
                    p["line"].as_str().unwrap_or(""),
                    p.get("project").filter(|v| !v.is_null()),
                ))),
                _ => None,
            }
        }
        ("agent_context_read", f_cr) => {
            use solvarium_core::agent_context_read::{
                DatedRef, date_of, doc_facts, eml_text, text_rows,
            };
            match f_cr {
                "date_of" => Some(json!(date_of(p["s"].as_str().unwrap_or("")))),
                "doc_facts" => {
                    let dated: Option<DatedRef> = p
                        .get("dated")
                        .filter(|v| !v.is_null())
                        .and_then(|v| serde_json::from_value(v.clone()).ok());
                    Some(json!(doc_facts(p["text"].as_str().unwrap_or(""), dated)))
                }
                "eml_text" => Some(json!(eml_text(p["raw"].as_str().unwrap_or("")))),
                "text_rows" => {
                    let rows: Vec<Vec<Value>> =
                        serde_json::from_value(p["rows"].clone()).unwrap_or_default();
                    Some(json!(text_rows(&rows)))
                }
                _ => None,
            }
        }
        ("agent_delay_events", f_de) => {
            use solvarium_core::agent_delay_events::{
                DelayCandidate, delay_candidates, eot_need, eot_pick, is_logged,
            };
            match f_de {
                "delay_candidates" => Some(json!(delay_candidates(&p["docRef"], &p["project"]))),
                "is_logged" => {
                    let cand: DelayCandidate = serde_json::from_value(p["cand"].clone()).ok()?;
                    let events = p["events"].as_array().map_or(&[][..], Vec::as_slice);
                    Some(json!(is_logged(&cand, events)))
                }
                "eot_pick" => {
                    let cands: Vec<DelayCandidate> =
                        serde_json::from_value(p["cands"].clone()).unwrap_or_default();
                    Some(json!(eot_pick(&cands, p["msg"].as_str().unwrap_or(""))))
                }
                "eot_need" => {
                    let cand: Option<DelayCandidate> = p
                        .get("cand")
                        .filter(|v| !v.is_null())
                        .and_then(|v| serde_json::from_value(v.clone()).ok());
                    Some(json!(eot_need(cand.as_ref())))
                }
                _ => None,
            }
        }
        ("agent_catalogue", f_cat) => {
            use solvarium_core::agent_catalogue::{
                FeatureCatalogue, drive_splits, find_feature, is_feature_question, is_here,
                unknown_features,
            };
            match f_cat {
                "is_feature_question" => {
                    Some(json!(is_feature_question(p["msg"].as_str().unwrap_or(""))))
                }
                "is_here" => Some(json!(is_here(p["msg"].as_str().unwrap_or("")))),
                "find_feature" => {
                    let cat: FeatureCatalogue =
                        serde_json::from_value(p["cat"].clone()).unwrap_or_default();
                    Some(json!(find_feature(&cat, p["query"].as_str().unwrap_or(""))))
                }
                "drive_splits" => {
                    let cat: FeatureCatalogue =
                        serde_json::from_value(p["cat"].clone()).unwrap_or_default();
                    Some(json!(drive_splits(&cat, p["msg"].as_str().unwrap_or(""))))
                }
                "unknown_features" => {
                    let cat: FeatureCatalogue =
                        serde_json::from_value(p["cat"].clone()).unwrap_or_default();
                    Some(json!(unknown_features(
                        &cat,
                        p["text"].as_str().unwrap_or("")
                    )))
                }
                _ => None,
            }
        }
        ("agent_sources", f_src) => {
            use solvarium_core::agent_sources::{find_unknown_ids, scan_numeric_tokens, tip_of};
            match f_src {
                "scan_numeric_tokens" => {
                    Some(json!(scan_numeric_tokens(p["s"].as_str().unwrap_or(""))))
                }
                "tip_of" => {
                    let fields: Vec<String> = p["fields"]
                        .as_array()
                        .map_or(&[][..], Vec::as_slice)
                        .iter()
                        .filter_map(|v| v.as_str().map(String::from))
                        .collect();
                    Some(json!(tip_of(
                        p["who"].as_str().unwrap_or(""),
                        &fields,
                        p["how"].as_str(),
                    )))
                }
                "find_unknown_ids" => {
                    let known: HashSet<String> = p["known"]
                        .as_array()
                        .map_or(&[][..], Vec::as_slice)
                        .iter()
                        .filter_map(|v| v.as_str().map(String::from))
                        .collect();
                    Some(json!(find_unknown_ids(
                        p["text"].as_str().unwrap_or(""),
                        &known,
                        p["proposed"].as_str().unwrap_or(""),
                        p["request"].as_str().unwrap_or(""),
                    )))
                }
                _ => None,
            }
        }
        ("agent_schedule_builder", f_sb) => {
            use solvarium_core::agent_schedule_builder::{
                BuilderState, answer_step, at_summary, change_count, columns_for, detect_lang,
                edit_step, loop_members, parse_reply, skip_step, start_builder, start_of, step_key,
                trim_to_detail, workdays_of,
            };
            match f_sb {
                "detect_lang" => Some(json!(detect_lang(p["text"].as_str().unwrap_or("")))),
                "start_builder" => Some(json!(start_builder(p["lang"].as_str().unwrap_or("en")))),
                "step_key" => {
                    let st: BuilderState = serde_json::from_value(p["st"].clone()).ok()?;
                    Some(json!(step_key(&st)))
                }
                "at_summary" => {
                    let st: BuilderState = serde_json::from_value(p["st"].clone()).ok()?;
                    Some(json!(at_summary(&st)))
                }
                "answer_step" => {
                    let st: BuilderState = serde_json::from_value(p["st"].clone()).ok()?;
                    Some(json!(answer_step(&st, p["value"].as_str().unwrap_or(""))))
                }
                "skip_step" => {
                    let st: BuilderState = serde_json::from_value(p["st"].clone()).ok()?;
                    Some(json!(skip_step(&st)))
                }
                "edit_step" => {
                    let st: BuilderState = serde_json::from_value(p["st"].clone()).ok()?;
                    Some(json!(edit_step(&st, p["key"].as_str().unwrap_or(""))))
                }
                "columns_for" => Some(json!(columns_for(
                    p["detail"].as_str().unwrap_or("activities")
                ))),
                "start_of" => Some(json!(start_of(
                    p["start"].as_str(),
                    p["today"].as_str().unwrap_or(""),
                ))),
                "workdays_of" => Some(json!(workdays_of(p["calendar"].as_str()))),
                "trim_to_detail" => Some(trim_to_detail(
                    &p["spec"],
                    p["detail"].as_str().unwrap_or("activities"),
                )),
                "parse_reply" => match parse_reply(&p["out"]) {
                    Ok(v) => Some(json!({ "ok": true, "spec": v })),
                    Err(e) => Some(json!({ "ok": false, "error": e })),
                },
                "loop_members" => {
                    let acts: Vec<(String, Vec<String>)> = p["acts"]
                        .as_array()
                        .map_or(&[][..], Vec::as_slice)
                        .iter()
                        .map(|a| {
                            let id = a["id"].as_str().unwrap_or("").to_string();
                            let preds = a["preds"]
                                .as_array()
                                .map_or(&[][..], Vec::as_slice)
                                .iter()
                                .filter_map(|x| x.as_str().map(String::from))
                                .collect();
                            (id, preds)
                        })
                        .collect();
                    Some(json!(loop_members(&acts)))
                }
                "change_count" => Some(json!(change_count(&p["project"]))),
                _ => None,
            }
        }
        ("agent_answers", f_ans) => {
            use solvarium_core::agent_answers::{
                cp_change_text, evm_ids, finish_extra, route_answer_core, source_line,
                too_few_versions, wants_finish, with_source,
            };
            match f_ans {
                "wants_finish" => Some(json!(wants_finish(p["msg"].as_str().unwrap_or("")))),
                "route_answer_core" => {
                    Some(json!(route_answer_core(p["msg"].as_str().unwrap_or(""))))
                }
                "source_line" => Some(json!(source_line(
                    p["what"].as_str().unwrap_or(""),
                    p["rev"].as_str(),
                    p["dataDate"].as_str(),
                ))),
                "with_source" => Some(json!(with_source(
                    p["text"].as_str().unwrap_or(""),
                    p["what"].as_str().unwrap_or(""),
                    p["rev"].as_str(),
                    p["dataDate"].as_str(),
                ))),
                "too_few_versions" => Some(json!(too_few_versions(
                    p["n"].as_u64().unwrap_or(0) as usize,
                    p["label"].as_str().unwrap_or(""),
                ))),
                "finish_extra" => Some(json!(finish_extra(
                    p["dataDate"].as_str().unwrap_or("—"),
                    p["finishCd"].as_i64().unwrap_or(0),
                    p["baseFinish"].as_str(),
                    p["baseLabel"].as_str(),
                    p["baseWd"].as_i64(),
                ))),
                "cp_change_text" => {
                    let svec = |k: &str| -> Vec<String> {
                        p[k].as_array()
                            .map_or(&[][..], Vec::as_slice)
                            .iter()
                            .filter_map(|v| v.as_str().map(String::from))
                            .collect()
                    };
                    Some(json!(cp_change_text(
                        &svec("added"),
                        &svec("dropped"),
                        &svec("nearCritical"),
                        p["movePrev"].as_i64().unwrap_or(0),
                        p["prev"].as_str().unwrap_or(""),
                        p["cur"].as_str().unwrap_or(""),
                        p["rev"].as_str(),
                        p["dataDate"].as_str(),
                    )))
                }
                "evm_ids" => Some(json!(evm_ids(&p["f"]))),
                _ => None,
            }
        }
        ("agent_explore", f_ex) => {
            use solvarium_core::agent_explore::{
                compare_solutions, gang_rate, has_own_rates, kind_of, ot_factor, what_if_from_text,
            };
            match f_ex {
                "kind_of" => Some(json!(kind_of(&p["resource"], p["packKind"].as_str()))),
                "has_own_rates" => Some(json!(has_own_rates(&p["project"]))),
                "ot_factor" => Some(json!(ot_factor(&p["project"]))),
                "gang_rate" => Some(json!(gang_rate(&p["project"]))),
                "compare_solutions" => Some(json!(compare_solutions(
                    p["aFinish"].as_f64().unwrap_or(0.0),
                    p["aCal"].as_f64().unwrap_or(0.0),
                    p["aCost"].as_f64().unwrap_or(0.0),
                    p["bFinish"].as_f64().unwrap_or(0.0),
                    p["bCal"].as_f64().unwrap_or(0.0),
                    p["bCost"].as_f64().unwrap_or(0.0),
                ))),
                "what_if_from_text" => Some(
                    serde_json::to_value(what_if_from_text(
                        &p["project"],
                        p["text"].as_str().unwrap_or(""),
                    ))
                    .unwrap_or(Value::Null),
                ),
                _ => None,
            }
        }
        ("agent_simple_playbooks", "route_offline_playbook") => Some(json!(
            solvarium_core::agent_simple_playbooks::route_offline_playbook(
                p["q"].as_str().unwrap_or(""),
                p["hasEngine"].as_bool().unwrap_or(false),
            )
        )),
        ("agent_cost_control", f_cc) => {
            use solvarium_core::agent_cost_control::{
                PaymentForecastItem, cash_in_table, control_intent, eac_methods, money_in,
                month_label, parse_variation,
            };
            match f_cc {
                "control_intent" => Some(json!(control_intent(p["msg"].as_str().unwrap_or("")))),
                "money_in" => Some(json!(money_in(p["text"].as_str().unwrap_or("")))),
                "parse_variation" => Some(json!(parse_variation(p["msg"].as_str().unwrap_or("")))),
                "eac_methods" => Some(json!(eac_methods(
                    p["bac"].as_f64().unwrap_or(0.0),
                    p["bcwp"].as_f64().unwrap_or(0.0),
                    p["acwp"].as_f64().unwrap_or(0.0),
                    p["cpi"].as_f64().unwrap_or(0.0),
                    p["spi"].as_f64(),
                    p["bottomUpRemaining"].as_f64(),
                    p["bottomUpTime"].as_f64(),
                ))),
                "month_label" => Some(json!(month_label(p["k"].as_str().unwrap_or("")))),
                "cash_in_table" => {
                    let pays: Vec<PaymentForecastItem> =
                        serde_json::from_value(p["payments"].clone()).unwrap_or_default();
                    let spend: Vec<(String, f64)> = p["spend"]
                        .as_array()
                        .map_or(&[][..], Vec::as_slice)
                        .iter()
                        .map(|r| {
                            (
                                r["month"].as_str().unwrap_or("").to_string(),
                                r["early"].as_f64().unwrap_or(0.0),
                            )
                        })
                        .collect();
                    Some(json!(cash_in_table(&pays, &spend)))
                }
                _ => None,
            }
        }
        ("agent_control_answers", f_ca2) => {
            use solvarium_core::agent_control_answers::{
                control_follow, decisions_slide_text, most_moved_missing, parse_weights,
                route_control, too_few_text, worst_kpi_text,
            };
            match f_ca2 {
                "route_control" => Some(json!(route_control(p["msg"].as_str().unwrap_or("")))),
                "control_follow" => Some(json!(control_follow(p["msg"].as_str().unwrap_or("")))),
                "parse_weights" => Some(json!(parse_weights(p["msg"].as_str().unwrap_or("")))),
                "too_few_text" => Some(json!(too_few_text(
                    p["n"].as_u64().unwrap_or(0) as usize,
                    p["what"].as_str().unwrap_or(""),
                ))),
                "most_moved_missing" => Some(json!(most_moved_missing(
                    p["n"].as_u64().unwrap_or(0) as usize
                ))),
                "decisions_slide_text" => Some(json!(decisions_slide_text())),
                "worst_kpi_text" => Some(json!(worst_kpi_text(
                    &p["k"],
                    p["rev"].as_str(),
                    p["dataDate"].as_str(),
                ))),
                _ => None,
            }
        }
        ("agent_analysis_live", f_al) => {
            use solvarium_core::agent_analysis_live::{
                draft_fragnet, parse_progress_free_text, register_edit,
            };
            match f_al {
                "register_edit" => Some(json!(register_edit(
                    p["q"].as_str().unwrap_or(""),
                    p["register"].as_array().map_or(&[][..], Vec::as_slice),
                ))),
                "draft_fragnet" => Some(json!(draft_fragnet(
                    p["q"].as_str().unwrap_or(""),
                    &p["project"],
                    p["startDate"].as_str().unwrap_or(""),
                ))),
                "parse_progress_free_text" => Some(json!(parse_progress_free_text(
                    p["text"].as_str().unwrap_or(""),
                    &p["project"],
                    p["startDate"].as_str().unwrap_or(""),
                ))),
                _ => None,
            }
        }
        ("agent_templates", f_tm) => {
            use solvarium_core::agent_templates::{
                ClassifyQueryContext, all_template_ids, classify_query,
            };
            match f_tm {
                "all_template_ids" => Some(json!(all_template_ids())),
                "classify_query" => {
                    let ctx: ClassifyQueryContext =
                        serde_json::from_value(p["ctx"].clone()).unwrap_or_default();
                    Some(json!(classify_query(
                        p["message"].as_str().unwrap_or(""),
                        &ctx,
                    )))
                }
                _ => None,
            }
        }
        ("agent_analysis_tools", f_at) => {
            use solvarium_core::agent_analysis_tools::{
                analysis_lesson, check_risk_figures, compare_earlier, earlier_runs, parity_of,
                parse_model_risks, pick_revisions, proposal_expired, with_record,
            };
            match f_at {
                "parity_of" => Some(json!(parity_of(&p["env"]))),
                "with_record" => Some(with_record(
                    p["q"].as_str().unwrap_or(""),
                    &p["a"],
                    &p["env"],
                )),
                "pick_revisions" => Some(json!(pick_revisions(
                    p["q"].as_str().unwrap_or(""),
                    p["revs"].as_array().map_or(&[][..], Vec::as_slice),
                ))),
                "proposal_expired" => Some(json!(proposal_expired(
                    p.get("proposal").filter(|v| !v.is_null()),
                    p["currentRev"].as_str().unwrap_or(""),
                    p["currentMakespan"].as_f64(),
                ))),
                "analysis_lesson" => Some(analysis_lesson(
                    p["project"].as_str().unwrap_or(""),
                    p["version"].as_str(),
                    &p["record"],
                    p.get("session").filter(|v| !v.is_null()),
                )),
                "earlier_runs" => Some(json!(earlier_runs(
                    p["lessons"].as_array().map_or(&[][..], Vec::as_slice),
                    p["project"].as_str().unwrap_or(""),
                    p["key"].as_str().unwrap_or(""),
                ))),
                "compare_earlier" => Some(json!(compare_earlier(
                    &p["record"],
                    p["earlier"].as_array().map_or(&[][..], Vec::as_slice),
                ))),
                "check_risk_figures" => Some(json!(check_risk_figures(&p["f"]))),
                "parse_model_risks" => Some(json!(parse_model_risks(
                    p["text"].as_str().unwrap_or(""),
                    &p["project"],
                    p["ruleRows"].as_array().map_or(&[][..], Vec::as_slice),
                ))),
                _ => None,
            }
        }
        ("agent_scenario_run", f_sr) => {
            use solvarium_core::agent_scenario_run::{
                ScenarioTurnAnswer, ScenarioTurnExpectation, edit_delay, near, score_turn,
            };
            match f_sr {
                "near" => Some(json!(near(&p["a"], &p["b"]))),
                "edit_delay" => Some(json!(edit_delay(&p["edit"]))),
                "score_turn" => {
                    let turn: ScenarioTurnExpectation =
                        serde_json::from_value(p["turn"].clone()).ok()?;
                    let got: Option<ScenarioTurnAnswer> = p
                        .get("got")
                        .filter(|v| !v.is_null())
                        .and_then(|v| serde_json::from_value(v.clone()).ok());
                    Some(json!(score_turn(&turn, got.as_ref())))
                }
                _ => None,
            }
        }
        ("agent_planner_cadence", f_pc) => {
            use solvarium_core::agent_planner_cadence::{
                compute_lookahead_window, compute_spread_demand_14d, iso_add,
                parse_daily_field_note, round2,
            };
            match f_pc {
                "round2" => Some(json!(round2(p["v"].as_f64().unwrap_or(0.0)))),
                "iso_add" => Some(json!(iso_add(
                    p["iso"].as_str(),
                    p["days"].as_f64().unwrap_or(0.0),
                ))),
                "parse_daily_field_note" => Some(json!(parse_daily_field_note(
                    &p["project"],
                    p["note"].as_str().unwrap_or(""),
                ))),
                "compute_lookahead_window" => Some(json!(
                    compute_lookahead_window(
                        &p["project"],
                        &p["cpm"],
                        p["startDate"].as_str(),
                        p["horizonDays"].as_f64().unwrap_or(14.0),
                    )
                    .unwrap_or_default()
                )),
                "compute_spread_demand_14d" => Some(json!(
                    compute_spread_demand_14d(&p["project"], &p["cpm"]).unwrap_or_default()
                )),
                _ => None,
            }
        }
        ("agent_claims", f_cl) => {
            use solvarium_core::agent_claims::{
                cap_in, chronology, clause_of, held_up, horizon_of, key_dates_from_doc, match_key,
                net_time, rate_in, review_points, sentences,
            };
            match f_cl {
                "horizon_of" => Some(json!(horizon_of(p["msg"].as_str().unwrap_or("")))),
                "sentences" => Some(json!(sentences(p["text"].as_str().unwrap_or("")))),
                "clause_of" => Some(json!(clause_of(p["s"].as_str().unwrap_or("")))),
                "rate_in" => Some(json!(rate_in(
                    p["text"].as_str().unwrap_or(""),
                    p["kind"].as_str().unwrap_or(""),
                ))),
                "cap_in" => Some(json!(cap_in(p["text"].as_str().unwrap_or("")))),
                "match_key" => Some(json!(match_key(
                    p["name"].as_str().unwrap_or(""),
                    &p["project"],
                ))),
                "key_dates_from_doc" => Some(json!(key_dates_from_doc(&p["refDoc"]))),
                "net_time" => Some(json!(net_time(&p["o"]))),
                "held_up" => {
                    let ids: HashSet<String> = p["ids"]
                        .as_array()
                        .map_or(&[][..], Vec::as_slice)
                        .iter()
                        .filter_map(|v| v.as_str().map(String::from))
                        .collect();
                    Some(json!(held_up(&p["e"], &ids)))
                }
                "review_points" => Some(json!(review_points(
                    &p["diff"],
                    p.get("health").filter(|v| !v.is_null()),
                    p.get("theirs").filter(|v| !v.is_null()),
                ))),
                "chronology" => Some(json!(chronology(&p["x"]))),
                _ => None,
            }
        }
        ("agent_core", f_co) => {
            use solvarium_core::agent_core::{
                ActivityFilter, Chip, chips_to_filter, coerce_filter, compare_critical_path,
                dedupe_chips, driving_path, extract_mentions, filter_activities, filter_is_empty,
                implies_every, next_activity_id, parse_location_constraint, productivity_factor,
                split_hash_pills,
            };
            match f_co {
                "extract_mentions" => {
                    Some(json!(extract_mentions(p["message"].as_str().unwrap_or(""))))
                }
                "parse_location_constraint" => Some(json!(parse_location_constraint(
                    p["message"].as_str().unwrap_or("")
                ))),
                "dedupe_chips" => {
                    let chips: Vec<Chip> =
                        serde_json::from_value(p["chips"].clone()).unwrap_or_default();
                    Some(json!(dedupe_chips(&chips)))
                }
                "chips_to_filter" => {
                    let chips: Vec<Chip> =
                        serde_json::from_value(p["chips"].clone()).unwrap_or_default();
                    Some(json!(chips_to_filter(&chips)))
                }
                "filter_is_empty" => {
                    let f: ActivityFilter =
                        serde_json::from_value(p["f"].clone()).unwrap_or_default();
                    Some(json!(filter_is_empty(&f)))
                }
                "implies_every" => Some(json!(implies_every(p["message"].as_str().unwrap_or("")))),
                "coerce_filter" => {
                    let f: ActivityFilter =
                        serde_json::from_value(p["f"].clone()).unwrap_or_default();
                    Some(json!(coerce_filter(
                        &f,
                        p["message"].as_str().unwrap_or(""),
                        p["kind"].as_str().unwrap_or(""),
                    )))
                }
                "filter_activities" => {
                    let f: ActivityFilter =
                        serde_json::from_value(p["f"].clone()).unwrap_or_default();
                    let hits: Vec<String> = filter_activities(&p["project"], &f)
                        .into_iter()
                        .filter_map(|a| a.get("id").and_then(Value::as_str).map(String::from))
                        .collect();
                    Some(json!(hits))
                }
                "productivity_factor" => {
                    Some(json!(productivity_factor(p["pct"].as_f64().unwrap_or(0.0))))
                }
                "split_hash_pills" => {
                    Some(json!(split_hash_pills(p["text"].as_str().unwrap_or(""))))
                }
                "compare_critical_path" => {
                    let b: Vec<String> =
                        serde_json::from_value(p["baselineIds"].clone()).unwrap_or_default();
                    let c: Vec<String> =
                        serde_json::from_value(p["currentIds"].clone()).unwrap_or_default();
                    Some(json!(compare_critical_path(&b, &c)))
                }
                "driving_path" => Some(json!(driving_path(
                    &p["project"],
                    p["targetId"].as_str().unwrap_or(""),
                    p.get("schedule").filter(|v| !v.is_null()),
                ))),
                "next_activity_id" => Some(json!(next_activity_id(&p["project"]))),
                _ => None,
            }
        }
        _ => None,
    }
}

fn handle(req: &Value) -> Value {
    let op = req["op"].as_str().unwrap_or("");
    let p = &req["payload"];
    if let Some(f) = p["fn"].as_str()
        && let Some(out) = handle_direct(op, f, p)
    {
        return out;
    }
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
            let b: ValidationResult =
                serde_json::from_value(p["before"].clone()).unwrap_or(ValidationResult {
                    ok: true,
                    errors: vec![],
                    warnings: vec![],
                    n_errors: 0,
                    n_warnings: 0,
                });
            let a: ValidationResult =
                serde_json::from_value(p["after"].clone()).unwrap_or(ValidationResult {
                    ok: true,
                    errors: vec![],
                    warnings: vec![],
                    n_errors: 0,
                    n_warnings: 0,
                });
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
            let txt = nv.view.as_deref().map(view_text).unwrap_or_default();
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
                "agentMentions": core_agent_mentions(text, &roster),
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
            let adapter: AdapterSpec =
                serde_json::from_value(p["adapter"].clone()).unwrap_or(AdapterSpec {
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
        "plugin_make_mod" => {
            use solvarium_core::plugin_make_mod::{
                check_draft, coerce_plan, draft_of, plan_from_model, plan_from_text, preview_of,
                wants_make_mod,
            };
            let texts: Vec<&str> = p["texts"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter_map(Value::as_str)
                .collect();
            let wants: Vec<bool> = texts.iter().map(|t| wants_make_mod(t)).collect();
            let plans: Vec<Value> = texts
                .iter()
                .map(|t| serde_json::to_value(plan_from_text(t)).unwrap_or(Value::Null))
                .collect();
            let coerced = serde_json::to_value(coerce_plan(&p["coerce"])).unwrap_or(Value::Null);
            let from_model =
                serde_json::to_value(plan_from_model(p["modelRaw"].as_str().unwrap_or("")))
                    .unwrap_or(Value::Null);
            let draft_plan = plan_from_text(p["draftText"].as_str().unwrap_or("")).plan;
            let (draft_check, preview) = match draft_plan {
                Some(ref pl) => {
                    let d = draft_of(pl);
                    (
                        serde_json::to_value(check_draft(&d)).unwrap_or(Value::Null),
                        serde_json::to_value(preview_of(&d, p.get("previewData")))
                            .unwrap_or(Value::Null),
                    )
                }
                None => (Value::Null, Value::Null),
            };
            json!({
                "wants": wants,
                "plans": plans,
                "coerced": coerced,
                "fromModel": from_model,
                "draftCheck": draft_check,
                "preview": preview,
            })
        }
        "plugin_guard" => {
            use solvarium_core::plugin_guard::fits;
            let checks: Vec<bool> = p["fits"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|pair| {
                    let ty = pair[0].as_str().unwrap_or("");
                    fits(ty, &pair[1])
                })
                .collect();
            json!({ "fits": checks })
        }
        "plugin_wasm_rule" => {
            use solvarium_core::plugin_wasm_rule::{instrument, wasm_hash};
            let bytes: Vec<u8> = p["bytes"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter_map(|v| v.as_u64().map(|n| n as u8))
                .collect();
            let h = wasm_hash(&bytes);
            let res = instrument(&bytes);
            let bad_bytes: Vec<u8> = p["badBytes"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter_map(|v| v.as_u64().map(|n| n as u8))
                .collect();
            let bad = instrument(&bad_bytes);
            json!({
                "hash": h,
                "ok": res.ok,
                "outBytes": res.bytes,
                "badOk": bad.ok,
                "badError": bad.error,
            })
        }
        "plugin_ext_edits" => {
            use solvarium_core::plugin_ext_edits::{apply_ext, ext_change};
            let res = ext_change(&p["project"], &p["cs"], |_| Some(10), |_| Ok(()));
            let applied_count = res
                .structural
                .as_ref()
                .map(|s| {
                    apply_ext(&p["project"], s)["activities"]
                        .as_array()
                        .map_or(0, Vec::len)
                })
                .unwrap_or(0);
            json!({
                "ok": res.ok,
                "rows": res.rows,
                "appliedCount": applied_count,
            })
        }
        "plugin_dev_editor" => {
            use solvarium_core::plugin_dev_editor::{highlight, lint, mode_of};
            let modes: Vec<&str> = p["paths"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|v| mode_of(v.as_str().unwrap_or("")))
                .collect();
            let hl = highlight(
                p["code"].as_str().unwrap_or(""),
                p["mode"].as_str().unwrap_or("js"),
            );
            let diags = lint(
                p["lintCode"].as_str().unwrap_or(""),
                p["lintMode"].as_str().unwrap_or("js"),
                p["lintPath"].as_str().unwrap_or("mod.js"),
            );
            json!({ "modes": modes, "highlight": hl, "lint": diags })
        }
        "engine_arcl" => {
            use solvarium_core::arcl::{
                ArclProject, FeatureVector, SimpleCpm, arcl_place, detect_class, extract_features,
                skill_check, weighted_order,
            };
            let proj: ArclProject =
                serde_json::from_value(p["project"].clone()).unwrap_or(ArclProject {
                    horizon: 0,
                    default_cal: String::new(),
                    calendars: Default::default(),
                    resources: vec![],
                    activities: vec![],
                    domain: None,
                });
            let prio: Vec<String> = p["priority"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter_map(|v| v.as_str().map(String::from))
                .collect();
            let sk = skill_check(&proj);
            let pl = arcl_place(&proj, &prio);
            let det = detect_class(&proj, p["isFast"].as_bool().unwrap_or(false));
            let cpm: SimpleCpm = serde_json::from_value(p["cpm"].clone()).unwrap_or(SimpleCpm {
                makespan: 1,
                ls: Default::default(),
                tf: Default::default(),
                ef: Default::default(),
            });
            let feats = extract_features(&proj, &cpm);
            let w: FeatureVector = serde_json::from_value(p["weights"].clone()).unwrap_or_default();
            let ord = weighted_order(&proj, &feats, &w);
            json!({
                "skillCheck": sk,
                "placed": {
                    "ok": pl.ok,
                    "S": pl.s,
                    "F": pl.f,
                    "makespan": pl.makespan,
                    "makespanWd": pl.makespan_wd,
                    "violations": pl.violations,
                },
                "detectClass": det,
                "weightedOrder": ord,
            })
        }
        "agent_system_one" => {
            use solvarium_core::agent_system_one::{
                SystemOneProviderConfig, choice_q, noul_q, system_one_request,
            };
            use std::collections::BTreeMap;
            let cfg: SystemOneProviderConfig =
                serde_json::from_value(p["provider"].clone()).unwrap_or_default();
            let qs = BTreeMap::from([
                (
                    "op".into(),
                    choice_q(
                        "Pick op",
                        BTreeMap::from([
                            ("none".into(), "None".into()),
                            ("cut".into(), "Cut".into()),
                        ]),
                    ),
                ),
                ("shorter".into(), noul_q("Is it shorter?")),
            ]);
            serde_json::to_value(system_one_request(&cfg, p["state"].clone(), qs))
                .unwrap_or(Value::Null)
        }
        "agent_builder_score" => {
            use solvarium_core::agent_builder_score::{
                BuilderActivityLike, BuilderSpecLike, CpmEval, open_end_count, score_build,
            };
            let ref_spec: BuilderSpecLike =
                serde_json::from_value(p["refSpec"].clone()).unwrap_or_default();
            let got_spec: BuilderSpecLike =
                serde_json::from_value(p["gotSpec"].clone()).unwrap_or_default();
            let got_acts: Vec<BuilderActivityLike> =
                serde_json::from_value(p["gotActs"].clone()).unwrap_or_default();
            let ref_cpm: CpmEval = serde_json::from_value(p["refCpm"].clone()).unwrap_or_default();
            let got_cpm: CpmEval = serde_json::from_value(p["gotCpm"].clone()).unwrap_or_default();
            json!({
                "openEnds": open_end_count(&got_acts),
                "score": score_build(&ref_spec, &ref_cpm, &got_spec, &got_acts, &got_cpm),
            })
        }
        "agent_jev_edit" => {
            use solvarium_core::agent_jev_edit::{
                CandidateActivity, amount_of, candidate_activities, expand_shorthand,
            };
            let amounts: Vec<Value> = p["messages"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|m| {
                    serde_json::to_value(amount_of(m.as_str().unwrap_or(""))).unwrap_or(Value::Null)
                })
                .collect();
            let expanded = expand_shorthand(p["shorthand"].as_str().unwrap_or(""));
            let acts: Vec<CandidateActivity> =
                serde_json::from_value(p["activities"].clone()).unwrap_or_default();
            let cands: Vec<String> = candidate_activities(
                &acts,
                p["candMsg"].as_str().unwrap_or(""),
                p["max"].as_u64().unwrap_or(25) as usize,
            )
            .into_iter()
            .map(|a| a.id)
            .collect();
            json!({ "amounts": amounts, "expanded": expanded, "cands": cands })
        }
        "agent_compare_drop" => {
            use solvarium_core::agent_compare_drop::{
                ActiveProjectInfo, DatedRevision, ProjectUpdateMatch, by_data_date, compare_route,
            };
            let act: Option<ActiveProjectInfo> = p
                .get("active")
                .and_then(|v| serde_json::from_value(v.clone()).ok());
            let m: Option<ProjectUpdateMatch> = p
                .get("match")
                .and_then(|v| serde_json::from_value(v.clone()).ok());
            let route = compare_route(act.as_ref(), m.as_ref());
            let ra: DatedRevision =
                serde_json::from_value(p["a"].clone()).unwrap_or(DatedRevision {
                    key: String::new(),
                    data_date: None,
                });
            let rb: DatedRevision =
                serde_json::from_value(p["b"].clone()).unwrap_or(DatedRevision {
                    key: String::new(),
                    data_date: None,
                });
            let (first, second) = by_data_date(ra, rb);
            json!({ "route": route, "ordered": [first.key, second.key] })
        }
        "agent_progress_attach" => {
            use solvarium_core::agent_progress_attach::{cell_date, progress_from_grid};
            let dates: Vec<String> = p["dates"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(cell_date)
                .collect();
            let grid: Vec<Vec<Value>> =
                serde_json::from_value(p["grid"].clone()).unwrap_or_default();
            let res = progress_from_grid(&grid, p["name"].as_str().unwrap_or("return"));
            json!({ "dates": dates, "result": res })
        }
        "agent_cost_actuals" => {
            use solvarium_core::agent_cost_actuals::{
                amount_of, apply_cost_fix, cost_changes, cost_sheet,
            };
            use std::collections::BTreeMap;
            let amounts: Vec<Option<f64>> = p["cells"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(amount_of)
                .collect();
            let rows: Vec<Vec<Value>> =
                serde_json::from_value(p["rows"].clone()).unwrap_or_default();
            let sh = cost_sheet(&rows);
            let per_act: BTreeMap<String, f64> =
                serde_json::from_value(p["perAct"].clone()).unwrap_or_default();
            let ch = cost_changes(&p["project"], &per_act);
            let fixed = apply_cost_fix(&p["project"], &p["fix"]);
            json!({ "amounts": amounts, "sheet": sh, "changes": ch, "fixed": fixed })
        }
        "agent_file_role" => {
            use solvarium_core::agent_file_role::{
                FileSniff, ext_of, file_role, refusal, sheet_kind, text_table,
            };
            let items: Vec<Value> = p["cases"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|c| {
                    let name = c["name"].as_str().unwrap_or("");
                    let sniff = FileSniff {
                        text: c["text"].as_str(),
                        ..Default::default()
                    };
                    json!({
                        "ext": ext_of(name),
                        "role": file_role(name, &sniff),
                        "refusal": refusal(name, &sniff),
                    })
                })
                .collect();
            let tbl = text_table(p["tableText"].as_str().unwrap_or(""));
            let grid: Vec<Vec<Value>> =
                serde_json::from_value(p["grid"].clone()).unwrap_or_default();
            json!({ "items": items, "table": tbl, "sheetKind": sheet_kind(&grid) })
        }
        "agent_doc_risks" => {
            use solvarium_core::agent_doc_risks::{WikiFact, doc_risks};
            let facts: Vec<WikiFact> =
                serde_json::from_value(p["facts"].clone()).unwrap_or_default();
            let act_ids: Vec<String> = p["actIds"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter_map(|v| v.as_str().map(String::from))
                .collect();
            let reg: Vec<Value> = p["register"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .to_vec();
            serde_json::to_value(doc_risks(&facts, &act_ids, &reg)).unwrap_or(Value::Null)
        }
        "agent_first_look" => {
            use solvarium_core::agent_first_look::{first_line, merge_usage, rank_questions};
            use std::collections::BTreeMap;
            let stored: BTreeMap<String, i64> =
                serde_json::from_value(p["stored"].clone()).unwrap_or_default();
            let fresh: BTreeMap<String, i64> =
                serde_json::from_value(p["fresh"].clone()).unwrap_or_default();
            let merged = merge_usage(&stored, &fresh);
            let merged_i64: BTreeMap<String, i64> = merged
                .iter()
                .map(|(k, &v)| (k.clone(), i64::from(v)))
                .collect();
            let ranked = rank_questions(&merged_i64, p["n"].as_u64().unwrap_or(4) as usize);
            let lines: Vec<String> = p["lines"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter_map(|v| v.as_str().map(String::from))
                .collect();
            json!({
                "merged": merged,
                "ranked": ranked,
                "firstLine": first_line(&lines),
            })
        }
        "agent_period_update" => {
            use solvarium_core::agent_period_update::{UpdateActivity, cadence_dates, out_of_seq};
            let weekly = cadence_dates(
                p["start"].as_str().unwrap_or(""),
                "weekly",
                p["until"].as_str().unwrap_or(""),
            )
            .unwrap_or_default();
            let monthly = cadence_dates(
                p["start"].as_str().unwrap_or(""),
                "monthly",
                p["until"].as_str().unwrap_or(""),
            )
            .unwrap_or_default();
            let acts: Vec<UpdateActivity> =
                serde_json::from_value(p["activities"].clone()).unwrap_or_default();
            let oos: Vec<String> = out_of_seq(&acts).into_iter().collect();
            json!({ "weekly": weekly, "monthly": monthly, "outOfSeq": oos })
        }
        "agent_steps" => {
            use solvarium_core::agent_steps::{
                MatchGroupInput, StepActivityRef, build_match_groups, format_elapsed, mode_reply,
            };
            let elapsed: Vec<String> = p["ms"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|v| format_elapsed(v.as_f64()))
                .collect();
            let matches: Vec<MatchGroupInput> =
                serde_json::from_value(p["matches"].clone()).unwrap_or_default();
            let acts: Vec<StepActivityRef> =
                serde_json::from_value(p["activities"].clone()).unwrap_or_default();
            let groups = build_match_groups(&matches, &acts);
            let ask = mode_reply(&p["msg"], Some("ask"));
            let plan = mode_reply(&p["msg"], Some("plan"));
            json!({ "elapsed": elapsed, "groups": groups, "ask": ask, "plan": plan })
        }
        "agent_sub_merge" => {
            use solvarium_core::agent_sub_merge::plan_sub_merge;
            let res = plan_sub_merge(
                &p["master"],
                &p["sub"],
                p["offset"].as_i64().unwrap_or(0),
                p["name"].as_str(),
                p["phase"].as_str(),
            );
            json!({
                "ok": res.ok,
                "mode": res.mode,
                "phase": res.phase,
                "prefix": res.prefix,
                "added": res.added,
                "renamed": res.renamed,
                "ties": res.ties,
                "skippedTies": res.skipped_ties,
            })
        }
        "agent_spider_answers" => {
            use solvarium_core::agent_spider_answers::{
                SpiderViewInput, answer_spider_query, spider_facts_head, spider_impact,
            };
            let view: SpiderViewInput =
                serde_json::from_value(p["view"].clone()).unwrap_or(SpiderViewInput {
                    rsc: false,
                    dur_plan_d: 0.0,
                    dur_plan_h: 0.0,
                    finish_text: String::new(),
                    cpm_dur_d: 0.0,
                    cpm_dur_h: 0.0,
                    has_run: false,
                    has_drag: false,
                    drag_cal: String::new(),
                    rows: vec![],
                });
            let answers: Vec<Option<String>> = p["queries"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|q| answer_spider_query(q, &view))
                .collect();
            let imp = spider_impact(
                p["before"].as_f64().unwrap_or(0.0),
                p["after"].as_f64().unwrap_or(0.0),
                p["finishLabel"].as_str().unwrap_or(""),
            );
            json!({
                "answers": answers,
                "head": spider_facts_head(&view),
                "impact": imp,
            })
        }
        "agent_planner_checks" => {
            use solvarium_core::agent_planner_checks::{PlannerReviewInput, planner_review};
            let input: PlannerReviewInput =
                serde_json::from_value(p["input"].clone()).unwrap_or_default();
            serde_json::to_value(planner_review(&input)).unwrap_or(Value::Null)
        }
        "agent_named_acts" => {
            use solvarium_core::agent_named_acts::{esc, named_acts};
            let hits = named_acts(p["text"].as_str().unwrap_or(""), Some(&p["project"]));
            let ids: Vec<String> = hits
                .iter()
                .filter_map(|a| a.get("id").and_then(Value::as_str).map(String::from))
                .collect();
            json!({ "esc": esc(p["esc"].as_str().unwrap_or("")), "ids": ids })
        }
        "agent_industry_scheme" => {
            use solvarium_core::agent_industry_scheme::{IndustryDcmaOverrides, industry_scheme};
            let ov: Option<IndustryDcmaOverrides> = p
                .get("overrides")
                .filter(|v| !v.is_null())
                .and_then(|v| serde_json::from_value(v.clone()).ok());
            industry_scheme(p["packLabel"].as_str(), ov.as_ref(), &p["base"], &p["defs"])
        }
        "agent_check_reply" => {
            use solvarium_core::agent_check_reply::check_reply;
            let res: Vec<Option<String>> = p["texts"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|t| {
                    check_reply(
                        t.as_str().unwrap_or(""),
                        Some(&p["project"]),
                        Some(&p["cpm"]),
                        p["start"].as_str(),
                    )
                })
                .collect();
            json!(res)
        }
        "agent_skedy_compare" => {
            use solvarium_core::agent_skedy_compare::{
                RankedScheduleCandidate, learned_order, rank_schedule_candidates,
                validate_compare_inputs,
            };
            let valid = validate_compare_inputs(&p["project"]).is_ok();
            let invalid_err = validate_compare_inputs(&p["badProject"]).err();
            let ord = learned_order(&p["project"], &p["cpm"]);
            let cands: Vec<RankedScheduleCandidate> =
                serde_json::from_value(p["candidates"].clone()).unwrap_or_default();
            let ranked = rank_schedule_candidates(cands);
            json!({ "valid": valid, "invalidErr": invalid_err, "learnedOrder": ord, "summary": ranked.summary })
        }
        "agent_schedule_api" => {
            use solvarium_core::agent_schedule_api::{
                validate_change_set, validate_commit, validate_propose,
            };
            let cs_res: Vec<Option<&str>> = p["changeSets"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(validate_change_set)
                .collect();
            json!({
                "cs": cs_res,
                "proposeOk": validate_propose(&p["proposal"]).is_ok(),
                "commitPlanner": validate_commit(&p["commitCs"], &p["commitPlan"], "planner").is_ok(),
                "commitModel": validate_commit(&p["commitCs"], &p["commitPlan"], "model").is_ok(),
            })
        }
        "agent_insights" => {
            use solvarium_core::agent_insights::{has_agent_history, wants_overview};
            let ov: Vec<bool> = p["msgs"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|m| wants_overview(m.as_str().unwrap_or("")))
                .collect();
            let sessions = p["sessions"].as_array().map_or(&[][..], Vec::as_slice);
            json!({
                "overview": ov,
                "hist1": has_agent_history(sessions, p["proj"].as_str().unwrap_or(""), p["ver1"].as_str().unwrap_or("")),
                "hist2": has_agent_history(sessions, p["proj"].as_str().unwrap_or(""), p["ver2"].as_str().unwrap_or("")),
            })
        }
        "agent_skill_eval" => {
            use solvarium_core::agent_skill_eval::{
                SkillCaseExpect, SkillEvalCaseResult, SkillEvalRun, SkillRouteResult, check_case,
                compare_runs, moved_cases, suggest_edit,
            };
            let exp: SkillCaseExpect =
                serde_json::from_value(p["expect"].clone()).unwrap_or_default();
            let got: SkillRouteResult =
                serde_json::from_value(p["got"].clone()).unwrap_or_default();
            let checks = check_case(&exp, &got);
            let run_a: SkillEvalRun = serde_json::from_value(p["runA"].clone()).unwrap_or_default();
            let run_b: SkillEvalRun = serde_json::from_value(p["runB"].clone()).unwrap_or_default();
            let case_ids: Vec<String> = p["caseIds"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter_map(|v| v.as_str().map(String::from))
                .collect();
            let cmp = compare_runs(Some(&run_a), Some(&run_b), &case_ids);
            let fail_case: Option<SkillEvalCaseResult> =
                serde_json::from_value(p["failCase"].clone()).ok();
            let sug = suggest_edit(fail_case.as_ref());
            let moved = moved_cases(
                &cmp,
                &case_ids
                    .iter()
                    .map(|id| (id.clone(), id.clone()))
                    .collect::<Vec<_>>(),
            );
            json!({ "checks": checks, "cmp": cmp, "suggest": sug, "moved": moved })
        }
        "agent_progress_files" => {
            use solvarium_core::agent_progress_files::{progress_lines, with_ids};
            let lines = progress_lines(p["text"].as_str().unwrap_or(""));
            let prefixed = with_ids(p["line"].as_str().unwrap_or(""), Some(&p["project"]));
            json!({ "lines": lines, "withIds": prefixed })
        }
        "agent_context_read" => {
            use solvarium_core::agent_context_read::{date_of, doc_facts, eml_text, text_rows};
            let dates: Vec<Option<String>> = p["dates"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|d| date_of(d.as_str().unwrap_or("")))
                .collect();
            let facts = doc_facts(p["doc"].as_str().unwrap_or(""), None);
            let eml = eml_text(p["eml"].as_str().unwrap_or(""));
            let rows_in: Vec<Vec<Value>> =
                serde_json::from_value(p["rows"].clone()).unwrap_or_default();
            let rows_out = text_rows(&rows_in);
            json!({
                "dates": dates,
                "dated": facts.dated,
                "clauses": facts.clauses,
                "subject": facts.subject,
                "periodDue": facts.periods.first().and_then(|x| x.due.as_ref().map(|d| d.iso.clone())),
                "eml": eml,
                "rows": rows_out,
            })
        }
        "agent_delay_events" => {
            use solvarium_core::agent_delay_events::{
                delay_candidates, eot_need, eot_pick, is_logged,
            };
            let cands = delay_candidates(&p["docRef"], &p["project"]);
            let logged = cands
                .first()
                .map(|c| {
                    is_logged(c, p["events"].as_array().map_or(&[][..], Vec::as_slice)).is_some()
                })
                .unwrap_or(false);
            let picked = eot_pick(&cands, p["msg"].as_str().unwrap_or(""));
            let need = eot_need(picked);
            json!({
                "count": cands.len(),
                "firstWd": cands.first().and_then(|c| c.wd),
                "firstTitle": cands.first().map(|c| c.title.clone()),
                "logged": logged,
                "need": need,
            })
        }
        "agent_catalogue" => {
            use solvarium_core::agent_catalogue::{
                FeatureCatalogue, drive_splits, find_feature, is_feature_question, is_here,
                unknown_features,
            };
            let cat: FeatureCatalogue =
                serde_json::from_value(p["cat"].clone()).unwrap_or_default();
            let qs: Vec<bool> = p["questions"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|q| is_feature_question(q.as_str().unwrap_or("")))
                .collect();
            let hs: Vec<bool> = p["heres"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|q| is_here(q.as_str().unwrap_or("")))
                .collect();
            json!({
                "questions": qs,
                "heres": hs,
                "hits": find_feature(&cat, p["query"].as_str().unwrap_or("")),
                "splits": drive_splits(&cat, p["drive"].as_str().unwrap_or("")),
                "unknown": unknown_features(&cat, p["text"].as_str().unwrap_or("")),
            })
        }
        "agent_sources" => {
            use solvarium_core::agent_sources::{find_unknown_ids, scan_numeric_tokens};
            let toks: Vec<String> = scan_numeric_tokens(p["text"].as_str().unwrap_or(""))
                .into_iter()
                .map(|t| t.raw)
                .collect();
            let known: HashSet<String> = p["known"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter_map(|v| v.as_str().map(String::from))
                .collect();
            let unk = find_unknown_ids(
                p["idText"].as_str().unwrap_or(""),
                &known,
                p["proposed"].as_str().unwrap_or(""),
                p["request"].as_str().unwrap_or(""),
            );
            json!({ "tokens": toks, "unknown": unk })
        }
        "agent_schedule_builder" => {
            use solvarium_core::agent_schedule_builder::{
                answer_step, change_count, columns_for, detect_lang, loop_members, parse_reply,
                skip_step, start_builder, start_of, step_key, workdays_of,
            };
            let mut st = start_builder("en");
            st = answer_step(&st, p["describe"].as_str().unwrap_or(""));
            st = skip_step(&st);
            let acts: Vec<(String, Vec<String>)> = p["loopActs"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|a| {
                    let id = a["id"].as_str().unwrap_or("").to_string();
                    let preds = a["preds"]
                        .as_array()
                        .map_or(&[][..], Vec::as_slice)
                        .iter()
                        .filter_map(|x| x.as_str().map(String::from))
                        .collect();
                    (id, preds)
                })
                .collect();
            json!({
                "langId": detect_lang(p["idText"].as_str().unwrap_or("")),
                "langEn": detect_lang(p["enText"].as_str().unwrap_or("")),
                "stepAfter": step_key(&st),
                "cols": columns_for(p["detail"].as_str().unwrap_or("activities")),
                "start": start_of(p["startAns"].as_str(), p["today"].as_str().unwrap_or("")),
                "workdays": workdays_of(p["calAns"].as_str()),
                "parseOk": parse_reply(&p["reply"]).is_ok(),
                "loops": loop_members(&acts),
                "changeCount": change_count(&p["project"]),
            })
        }
        "agent_answers" => {
            use solvarium_core::agent_answers::{
                cp_change_text, evm_ids, finish_extra, route_answer_core, source_line,
                too_few_versions, wants_finish,
            };
            let routes: Vec<Option<&str>> = p["msgs"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|m| route_answer_core(m.as_str().unwrap_or("")))
                .collect();
            json!({
                "routes": routes,
                "wantsFinish": wants_finish(p["finMsg"].as_str().unwrap_or("")),
                "sourceLine": source_line("CPM", Some("Rev 2"), Some("14/10/2024")),
                "tooFew": too_few_versions(1, "V1"),
                "finishExtra": finish_extra("14/10/2024", 40, Some("23/11/2024"), Some("BL1"), Some(5)),
                "cpChange": cp_change_text(&["A5".into()], &["A1".into()], &["A3".into()], 3, "V1", "V2", Some("V2"), Some("14/10/2024")),
                "evmIds": evm_ids(&p["evm"]),
            })
        }
        "agent_explore" => {
            use solvarium_core::agent_explore::{
                compare_solutions, gang_rate, has_own_rates, kind_of, ot_factor, what_if_from_text,
            };
            let kinds: Vec<&str> = p["project"]["resources"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|r| kind_of(r, None))
                .collect();
            let what_ifs: Vec<Value> = p["texts"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|t| {
                    serde_json::to_value(what_if_from_text(&p["project"], t.as_str().unwrap_or("")))
                        .unwrap_or(Value::Null)
                })
                .collect();
            json!({
                "kinds": kinds,
                "ownRates": has_own_rates(&p["project"]),
                "otFactor": ot_factor(&p["project"]),
                "gangRate": gang_rate(&p["project"]),
                "delta": compare_solutions(20.0, 28.0, 100_000.0, 18.0, 25.0, 110_000.0),
                "whatIfs": what_ifs,
            })
        }
        "agent_simple_playbooks" => {
            use solvarium_core::agent_simple_playbooks::route_offline_playbook;
            let routes: Vec<&str> = p["queries"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|q| {
                    route_offline_playbook(
                        q["q"].as_str().unwrap_or(""),
                        q["hasE"].as_bool().unwrap_or(false),
                    )
                })
                .collect();
            json!(routes)
        }
        "agent_cost_control" => {
            use solvarium_core::agent_cost_control::{
                PaymentForecastItem, cash_in_table, control_intent, eac_methods, money_in,
                month_label, parse_variation,
            };
            let intents: Vec<Option<&str>> = p["msgs"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|m| control_intent(m.as_str().unwrap_or("")))
                .collect();
            let monies: Vec<Option<f64>> = p["monies"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|m| money_in(m.as_str().unwrap_or("")))
                .collect();
            let var = parse_variation(p["variation"].as_str().unwrap_or(""));
            let eac = eac_methods(100_000.0, 40_000.0, 50_000.0, 0.8, Some(0.9), None, None);
            let pays: Vec<PaymentForecastItem> =
                serde_json::from_value(p["payments"].clone()).unwrap_or_default();
            let spend: Vec<(String, f64)> = p["spend"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|r| {
                    (
                        r["month"].as_str().unwrap_or("").to_string(),
                        r["early"].as_f64().unwrap_or(0.0),
                    )
                })
                .collect();
            json!({
                "intents": intents,
                "monies": monies,
                "variation": var,
                "eacRows": eac.as_ref().map(|e| e.rows.iter().map(|r| (r.key.clone(), (r.eac * 100.0).round() / 100.0)).collect::<Vec<_>>()),
                "tcpiBac": eac.as_ref().and_then(|e| e.tcpi_bac).map(|v| (v * 1000.0).round() / 1000.0),
                "monthLabel": month_label(p["month"].as_str().unwrap_or("")),
                "cashIn": cash_in_table(&pays, &spend),
            })
        }
        "agent_control_answers" => {
            use solvarium_core::agent_control_answers::{
                control_follow, decisions_slide_text, most_moved_missing, parse_weights,
                route_control, too_few_text, worst_kpi_text,
            };
            let routes: Vec<Option<&str>> = p["msgs"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|m| route_control(m.as_str().unwrap_or("")))
                .collect();
            let follows: Vec<Option<&str>> = p["follows"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|m| control_follow(m.as_str().unwrap_or("")))
                .collect();
            json!({
                "routes": routes,
                "follows": follows,
                "weightsOk": parse_weights(p["weightsOk"].as_str().unwrap_or("")),
                "weightsBad": parse_weights(p["weightsBad"].as_str().unwrap_or("")).ok,
                "tooFew": too_few_text(1, "Trend"),
                "mostMovedMissing": most_moved_missing(1),
                "decisions": decisions_slide_text(),
                "worstKpi": worst_kpi_text(&p["kpi"], None, None),
            })
        }
        "agent_analysis_live" => {
            use solvarium_core::agent_analysis_live::{
                draft_fragnet, parse_progress_free_text, register_edit,
            };
            let reg = p["register"].as_array().map_or(&[][..], Vec::as_slice);
            let ed = register_edit(p["regQuery"].as_str().unwrap_or(""), reg);
            let dr = draft_fragnet(
                p["fragQuery"].as_str().unwrap_or(""),
                &p["project"],
                p["startDate"].as_str().unwrap_or(""),
            );
            let pr = parse_progress_free_text(
                p["progQuery"].as_str().unwrap_or(""),
                &p["project"],
                p["startDate"].as_str().unwrap_or(""),
            );
            json!({
                "regChanges": ed.changes,
                "regUnknown": ed.unknown,
                "fragDate": dr.ev.as_ref().and_then(|e| e.get("date").and_then(Value::as_str)),
                "fragDur": dr.ev.as_ref().and_then(|e| e["fragnet"]["acts"][0]["dur"].as_u64()),
                "progCount": pr.rows.len(),
                "progStatusDay": pr.status_day,
            })
        }
        "agent_scenario_run" => {
            use solvarium_core::agent_scenario_run::{
                ScenarioTurnAnswer, ScenarioTurnExpectation, build_scenario_run_result,
                evaluate_impact_rows, make_stage, score_turn, turn_rows,
            };
            let turns: Vec<ScenarioTurnExpectation> =
                serde_json::from_value(p["turns"].clone()).unwrap_or_default();
            let answers: Vec<ScenarioTurnAnswer> =
                serde_json::from_value(p["answers"].clone()).unwrap_or_default();
            let rows = turn_rows(&turns, &answers).unwrap_or_default();
            let tf: BTreeMap<String, f64> =
                serde_json::from_value(p["tf"].clone()).unwrap_or_default();
            let afters: Vec<Option<f64>> =
                serde_json::from_value(p["afterMakespans"].clone()).unwrap_or_default();
            let imp = evaluate_impact_rows(
                &rows,
                p["baseMakespan"].as_f64().unwrap_or(0.0),
                &tf,
                &afters,
            )
            .unwrap_or_default();
            let st1 = make_stage(
                "event",
                rows.iter().filter(|r| r.pass).count(),
                rows.len(),
                "ok".into(),
                rows.clone(),
            );
            let st2 = make_stage(
                "impact",
                imp.iter().filter(|r| r.pass).count(),
                imp.len(),
                "ok".into(),
                imp.clone(),
            );
            let res = build_scenario_run_result("s1", vec![st1, st2], vec![]);
            let miss = score_turn(&turns[0], None);
            json!({
                "eventPass": rows.first().is_some_and(|r| r.pass),
                "impactPass": imp.first().is_some_and(|r| r.pass),
                "impactDetail": imp.first().map(|r| r.detail.as_str()).unwrap_or(""),
                "score": res.score,
                "missWhy": miss.why,
            })
        }
        "agent_planner_cadence" => {
            use solvarium_core::agent_planner_cadence::{
                compute_lookahead_window, compute_monthly_cost_and_eva, compute_spread_demand_14d,
                iso_add, parse_daily_field_note,
            };
            let notes: Vec<Value> = p["notes"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|n| {
                    parse_daily_field_note(&p["project"], n.as_str().unwrap_or(""))
                        .map(|hit| json!({"kind": hit.kind, "actId": hit.act_id, "delta": hit.delta}))
                        .unwrap_or(Value::Null)
                })
                .collect();
            let la =
                compute_lookahead_window(&p["project"], &p["cpm"], None, 14.0).unwrap_or_default();
            let sd = compute_spread_demand_14d(&p["project"], &p["cpm"]).unwrap_or_default();
            let eva = compute_monthly_cost_and_eva(&p["project"], &p["cpm"]).ok();
            json!({
                "iso": iso_add(Some("2024-01-08"), 10.0),
                "notes": notes,
                "lookaheadIds": la.iter().map(|a| a.id.as_str()).collect::<Vec<_>>(),
                "spreadOverloaded": sd.iter().filter(|r| r.overloaded).map(|r| r.id.as_str()).collect::<Vec<_>>(),
                "eva": eva,
            })
        }
        "agent_templates" => {
            use solvarium_core::agent_templates::{
                ClassifyQueryContext, all_template_ids, classify_query, template_groups,
            };
            let results: Vec<Value> = p["queries"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|q| {
                    let ctx: ClassifyQueryContext =
                        serde_json::from_value(q.get("ctx").cloned().unwrap_or(json!({})))
                            .unwrap_or_default();
                    let r = classify_query(q["msg"].as_str().unwrap_or(""), &ctx);
                    json!({"templateId": r.template_id, "category": r.category, "isEdit": r.is_edit})
                })
                .collect();
            json!({
                "totalIds": all_template_ids().len(),
                "groupCount": template_groups().len(),
                "results": results,
            })
        }
        "agent_claims" => {
            use solvarium_core::agent_claims::{
                CLAIM_KEYS, cap_in, claim_route, horizon_of, key_dates_from_doc, match_key,
                net_time, rate_in, review_points,
            };
            let routes: Vec<Option<&str>> = p["routeMsgs"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|m| claim_route(m.as_str().unwrap_or("")))
                .collect();
            let horizons: Vec<i64> = p["horizonMsgs"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|m| horizon_of(m.as_str().unwrap_or("")))
                .collect();
            let r = rate_in(p["contractText"].as_str().unwrap_or(""), "ld");
            let c = cap_in(p["contractText"].as_str().unwrap_or(""));
            let kds = key_dates_from_doc(&json!({"text": p["contractText"]}));
            let mk = match_key(p["matchName"].as_str().unwrap_or(""), &p["project"])
                .and_then(|a| a.get("id").and_then(Value::as_str));
            let nt = net_time(&p["overlap"]);
            let rp = review_points(&p["diff"], None, Some(&p["theirs"]));
            json!({
                "claimKeyCount": CLAIM_KEYS.len(),
                "routes": routes,
                "horizons": horizons,
                "rateAmount": r.as_ref().map(|x| x.amount),
                "rateCur": r.as_ref().map(|x| x.cur.as_str()),
                "capAmount": c.as_ref().map(|x| x.amount),
                "keyDateIsos": kds.iter().map(|k| k.iso.as_str()).collect::<Vec<_>>(),
                "matchedId": mk,
                "netTime": nt,
                "reviewKinds": rp.iter().map(|x| x.kind.as_str()).collect::<Vec<_>>(),
            })
        }
        "agent_analysis_tools" => {
            use solvarium_core::agent_analysis_tools::{
                check_risk_figures, parity_of, parse_model_risks, pick_revisions, proposal_expired,
                with_record,
            };
            let revs = p["revs"].as_array().map_or(&[][..], Vec::as_slice);
            let picked = pick_revisions(p["revQuery"].as_str().unwrap_or(""), revs);
            let rec = with_record(p["q"].as_str().unwrap_or(""), &p["answer"], &p["env"]);
            let exp = proposal_expired(
                Some(&p["proposal"]),
                p["curRev"].as_str().unwrap_or(""),
                p["curMakespan"].as_f64(),
            );
            let fig_ok = check_risk_figures(&p["figOk"]);
            let fig_bad = check_risk_figures(&p["figBad"]);
            let pm = parse_model_risks(p["modelText"].as_str().unwrap_or(""), &p["project"], &[]);
            json!({
                "parity": parity_of(&p["env"]),
                "pickedLabels": picked.iter().map(|v| v["label"].as_str().unwrap_or("")).collect::<Vec<_>>(),
                "recordHeadline": rec["record"]["headline"],
                "recordIds": rec["record"]["ids"],
                "expired": exp.is_some(),
                "figOk": fig_ok.figures,
                "figBadWhy": fig_bad.why,
                "modelCount": pm.rows.len(),
                "modelFirstId": pm.rows.first().and_then(|r| r["id"].as_str()),
            })
        }
        "agent_core" => {
            use solvarium_core::agent_core::{
                apply_edits, build_edits, compare_critical_path, detect_intent, driving_path,
                extract_mentions, next_activity_id, parse_location_constraint, productivity_factor,
                split_hash_pills,
            };
            let mentions = extract_mentions(p["mentionMsg"].as_str().unwrap_or(""));
            let loc = parse_location_constraint(p["locMsg"].as_str().unwrap_or(""));
            let intents: Vec<Value> = p["intentMsgs"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|m| {
                    let it = detect_intent(m.as_str().unwrap_or(""));
                    json!({"kind": it.kind, "value": it.value})
                })
                .collect();
            let acts = p["project"]["activities"]
                .as_array()
                .map_or(&[][..], Vec::as_slice);
            let targets: Vec<&Value> = acts.iter().skip(1).collect();
            let edits = build_edits(
                &p["project"],
                &targets,
                &json!({"kind": "delay_start", "value": 4}),
            );
            let updated = apply_edits(&p["project"], &edits).unwrap_or(Value::Null);
            let dp = driving_path(&p["project"], "A2", Some(&p["schedule"]));
            let pills = split_hash_pills(p["pillMsg"].as_str().unwrap_or(""));
            let cmp = compare_critical_path(
                &["A1".to_string(), "A2".to_string()],
                &["A2".to_string(), "A3".to_string()],
            );
            json!({
                "mentions": mentions,
                "locToken": loc.as_ref().map(|l| l.token.as_str()),
                "prod20": productivity_factor(20.0),
                "intents": intents,
                "updatedLag": updated["activities"][1]["preds"][0]["lag"],
                "drivingPath": dp,
                "nextId": next_activity_id(&p["project"]),
                "pillValues": pills.iter().map(|x| x.value.as_str()).collect::<Vec<_>>(),
                "cmpGained": cmp.gained,
                "cmpLost": cmp.lost,
            })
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
            let d =
                check_runtime_call(&adapter, &p["manifest"], &p["infoMsg"]).is_object() as usize;
            let e =
                check_runtime_call(&adapter, &p["manifest"], &p["missingMsg"]).is_object() as usize;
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
            command_id(
                p["key"].as_str().unwrap_or(""),
                p["id"].as_str().unwrap_or(""),
            )
            .len()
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
            chip_node_ids(code, chips).len()
                + brain.nodes.len()
                + local.nodes.len()
                + refs.len()
                + scoped.len()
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
            let a1 = accept_into(scenarios, p["activeId"].as_str(), &p["entry"], false).is_object()
                as usize;
            let a2 = accept_into(scenarios, p["activeId"].as_str(), &p["entry"], true).is_object()
                as usize;
            let imp = estimated_impact_line(
                Some(&TimeImpact {
                    delta: -5.0,
                    before: json!(120),
                    after: json!(115),
                }),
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
            let b = phrase_scope(&p["project"], p["phraseMsg"].as_str().unwrap_or(""))
                .map_or(0, |v| v.len());
            let c = phrase_scope(&p["project"], p["missingMsg"].as_str().unwrap_or(""))
                .map_or(0, |v| v.len());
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
            let dsum: i64 = [1.0, 2.0, 3.0, 4.0]
                .iter()
                .map(|&k| crew_dur(10.0, k))
                .sum();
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
            refs_note(refs).len()
                + docs_block(refs, DOCS_MAX_CHARS).len()
                + docs_block(refs, max_c).len()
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
        "manifest_parse" => parse_manifest(p["text"].as_str().unwrap_or(""))
            .errors
            .len(),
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
            let allow_res = allows(
                &p["policy"],
                p["what"].as_str().unwrap_or("install"),
                p["role"].as_str().unwrap_or("admin"),
            );
            let tr = trust_of(&p["record"]);
            let fk = licence_permits_fork(p["licence"].as_str());
            usize::from(norm.public_store)
                + usize::from(ref_res.is_some())
                + usize::from(eff.is_object())
                + usize::from(allow_res.ok)
                + usize::from(tr.verified)
                + usize::from(fk)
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
                + core_agent_mentions(text, &roster).len()
                + strip_agent_mentions(text, &roster).len()
        }
        "memory_similarity" => {
            let text = p["text"].as_str().unwrap_or("");
            tokenize(text).len()
                + guess_op(text).len()
                + usize::from(project_class(&p["project"], None).is_some())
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
        "plugin_make_mod" => {
            use solvarium_core::plugin_make_mod::{
                check_draft, coerce_plan, draft_of, plan_from_model, plan_from_text, preview_of,
                wants_make_mod,
            };
            let mut acc = 0usize;
            for t in p["texts"].as_array().map_or(&[][..], Vec::as_slice) {
                let s = t.as_str().unwrap_or("");
                acc += usize::from(wants_make_mod(s)) + usize::from(plan_from_text(s).ok);
            }
            acc += usize::from(coerce_plan(&p["coerce"]).ok);
            acc += usize::from(plan_from_model(p["modelRaw"].as_str().unwrap_or("")).is_some());
            if let Some(pl) = plan_from_text(p["draftText"].as_str().unwrap_or("")).plan {
                let d = draft_of(&pl);
                acc += usize::from(check_draft(&d).ok);
                acc += usize::from(preview_of(&d, p.get("previewData")).view.is_some());
            }
            acc
        }
        "plugin_guard" => {
            use solvarium_core::plugin_guard::fits;
            p["fits"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter(|pair| fits(pair[0].as_str().unwrap_or(""), &pair[1]))
                .count()
        }
        "plugin_wasm_rule" => {
            use solvarium_core::plugin_wasm_rule::{instrument, wasm_hash};
            let bytes: Vec<u8> = p["bytes"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter_map(|v| v.as_u64().map(|n| n as u8))
                .collect();
            wasm_hash(&bytes).len() + usize::from(instrument(&bytes).ok)
        }
        "plugin_ext_edits" => {
            use solvarium_core::plugin_ext_edits::{apply_ext, ext_change};
            let res = ext_change(&p["project"], &p["cs"], |_| Some(10), |_| Ok(()));
            usize::from(res.ok)
                + res.structural.as_ref().map_or(0, |s| {
                    apply_ext(&p["project"], s)["activities"]
                        .as_array()
                        .map_or(0, Vec::len)
                })
        }
        "plugin_dev_editor" => {
            use solvarium_core::plugin_dev_editor::{highlight, lint, mode_of};
            let m: usize = p["paths"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|v| mode_of(v.as_str().unwrap_or("")).len())
                .sum();
            m + highlight(
                p["code"].as_str().unwrap_or(""),
                p["mode"].as_str().unwrap_or("js"),
            )
            .len()
                + lint(
                    p["lintCode"].as_str().unwrap_or(""),
                    p["lintMode"].as_str().unwrap_or("js"),
                    p["lintPath"].as_str().unwrap_or("mod.js"),
                )
                .len()
        }
        "engine_arcl" => {
            use solvarium_core::arcl::{
                ArclProject, FeatureVector, SimpleCpm, arcl_place, detect_class, extract_features,
                skill_check, weighted_order,
            };
            let proj: ArclProject =
                serde_json::from_value(p["project"].clone()).unwrap_or(ArclProject {
                    horizon: 0,
                    default_cal: String::new(),
                    calendars: Default::default(),
                    resources: vec![],
                    activities: vec![],
                    domain: None,
                });
            let prio: Vec<String> = p["priority"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter_map(|v| v.as_str().map(String::from))
                .collect();
            let cpm: SimpleCpm = serde_json::from_value(p["cpm"].clone()).unwrap_or(SimpleCpm {
                makespan: 1,
                ls: Default::default(),
                tf: Default::default(),
                ef: Default::default(),
            });
            let w: FeatureVector = serde_json::from_value(p["weights"].clone()).unwrap_or_default();
            let feats = extract_features(&proj, &cpm);
            usize::from(skill_check(&proj).ok)
                + arcl_place(&proj, &prio).makespan.unwrap_or(0)
                + detect_class(&proj, p["isFast"].as_bool().unwrap_or(false))
                    .traits
                    .len()
                + weighted_order(&proj, &feats, &w).len()
        }
        "agent_system_one" => {
            use solvarium_core::agent_system_one::{
                SystemOneProviderConfig, choice_q, noul_q, system_one_request,
            };
            use std::collections::BTreeMap;
            let cfg: SystemOneProviderConfig =
                serde_json::from_value(p["provider"].clone()).unwrap_or_default();
            let qs = BTreeMap::from([
                (
                    "op".into(),
                    choice_q("Pick op", BTreeMap::from([("none".into(), "None".into())])),
                ),
                ("shorter".into(), noul_q("Is it shorter?")),
            ]);
            system_one_request(&cfg, p["state"].clone(), qs).url.len()
        }
        "agent_builder_score" => {
            use solvarium_core::agent_builder_score::{
                BuilderActivityLike, BuilderSpecLike, CpmEval, open_end_count, score_build,
            };
            let ref_spec: BuilderSpecLike =
                serde_json::from_value(p["refSpec"].clone()).unwrap_or_default();
            let got_spec: BuilderSpecLike =
                serde_json::from_value(p["gotSpec"].clone()).unwrap_or_default();
            let got_acts: Vec<BuilderActivityLike> =
                serde_json::from_value(p["gotActs"].clone()).unwrap_or_default();
            let ref_cpm: CpmEval = serde_json::from_value(p["refCpm"].clone()).unwrap_or_default();
            let got_cpm: CpmEval = serde_json::from_value(p["gotCpm"].clone()).unwrap_or_default();
            open_end_count(&got_acts)
                + score_build(&ref_spec, &ref_cpm, &got_spec, &got_acts, &got_cpm).score as usize
        }
        "agent_jev_edit" => {
            use solvarium_core::agent_jev_edit::{
                CandidateActivity, amount_of, candidate_activities, expand_shorthand,
            };
            let a = p["messages"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter(|m| amount_of(m.as_str().unwrap_or("")).is_some())
                .count();
            let acts: Vec<CandidateActivity> =
                serde_json::from_value(p["activities"].clone()).unwrap_or_default();
            a + expand_shorthand(p["shorthand"].as_str().unwrap_or("")).len()
                + candidate_activities(&acts, p["candMsg"].as_str().unwrap_or(""), 25).len()
        }
        "agent_compare_drop" => {
            use solvarium_core::agent_compare_drop::{
                ActiveProjectInfo, DatedRevision, ProjectUpdateMatch, by_data_date, compare_route,
            };
            let act: Option<ActiveProjectInfo> = p
                .get("active")
                .and_then(|v| serde_json::from_value(v.clone()).ok());
            let m: Option<ProjectUpdateMatch> = p
                .get("match")
                .and_then(|v| serde_json::from_value(v.clone()).ok());
            let ra: DatedRevision =
                serde_json::from_value(p["a"].clone()).unwrap_or(DatedRevision {
                    key: String::new(),
                    data_date: None,
                });
            let rb: DatedRevision =
                serde_json::from_value(p["b"].clone()).unwrap_or(DatedRevision {
                    key: String::new(),
                    data_date: None,
                });
            compare_route(act.as_ref(), m.as_ref()).len() + by_data_date(ra, rb).0.key.len()
        }
        "agent_progress_attach" => {
            use solvarium_core::agent_progress_attach::{cell_date, progress_from_grid};
            let grid: Vec<Vec<Value>> =
                serde_json::from_value(p["grid"].clone()).unwrap_or_default();
            p["dates"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|d| cell_date(d).len())
                .sum::<usize>()
                + usize::from(progress_from_grid(&grid, p["name"].as_str().unwrap_or("return")).ok)
        }
        "agent_cost_actuals" => {
            use solvarium_core::agent_cost_actuals::{
                amount_of, apply_cost_fix, cost_changes, cost_sheet,
            };
            use std::collections::BTreeMap;
            let rows: Vec<Vec<Value>> =
                serde_json::from_value(p["rows"].clone()).unwrap_or_default();
            let per_act: BTreeMap<String, f64> =
                serde_json::from_value(p["perAct"].clone()).unwrap_or_default();
            p["cells"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter(|c| amount_of(c).is_some())
                .count()
                + usize::from(cost_sheet(&rows).is_some())
                + cost_changes(&p["project"], &per_act).len()
                + usize::from(apply_cost_fix(&p["project"], &p["fix"]).is_object())
        }
        "agent_file_role" => {
            use solvarium_core::agent_file_role::{
                FileSniff, ext_of, file_role, refusal, sheet_kind, text_table,
            };
            let grid: Vec<Vec<Value>> =
                serde_json::from_value(p["grid"].clone()).unwrap_or_default();
            let n: usize = p["cases"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|c| {
                    let name = c["name"].as_str().unwrap_or("");
                    let sniff = FileSniff {
                        text: c["text"].as_str(),
                        ..Default::default()
                    };
                    ext_of(name).len() + file_role(name, &sniff).len() + refusal(name, &sniff).len()
                })
                .sum();
            n + text_table(p["tableText"].as_str().unwrap_or("")).map_or(0, |t| t.len())
                + sheet_kind(&grid).len()
        }
        "agent_doc_risks" => {
            use solvarium_core::agent_doc_risks::{WikiFact, doc_risks};
            let facts: Vec<WikiFact> =
                serde_json::from_value(p["facts"].clone()).unwrap_or_default();
            let act_ids: Vec<String> = p["actIds"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter_map(|v| v.as_str().map(String::from))
                .collect();
            let reg: Vec<Value> = p["register"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .to_vec();
            let r = doc_risks(&facts, &act_ids, &reg);
            r.rows.len() + r.questions.len()
        }
        "agent_first_look" => {
            use solvarium_core::agent_first_look::{first_line, merge_usage, rank_questions};
            use std::collections::BTreeMap;
            let stored: BTreeMap<String, i64> =
                serde_json::from_value(p["stored"].clone()).unwrap_or_default();
            let fresh: BTreeMap<String, i64> =
                serde_json::from_value(p["fresh"].clone()).unwrap_or_default();
            let merged = merge_usage(&stored, &fresh);
            let merged_i64: BTreeMap<String, i64> = merged
                .iter()
                .map(|(k, &v)| (k.clone(), i64::from(v)))
                .collect();
            let lines: Vec<String> = p["lines"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter_map(|v| v.as_str().map(String::from))
                .collect();
            rank_questions(&merged_i64, 4).len() + first_line(&lines).len()
        }
        "agent_period_update" => {
            use solvarium_core::agent_period_update::{UpdateActivity, cadence_dates, out_of_seq};
            let acts: Vec<UpdateActivity> =
                serde_json::from_value(p["activities"].clone()).unwrap_or_default();
            cadence_dates(
                p["start"].as_str().unwrap_or(""),
                "weekly",
                p["until"].as_str().unwrap_or(""),
            )
            .map_or(0, |v| v.len())
                + cadence_dates(
                    p["start"].as_str().unwrap_or(""),
                    "monthly",
                    p["until"].as_str().unwrap_or(""),
                )
                .map_or(0, |v| v.len())
                + out_of_seq(&acts).len()
        }
        "agent_steps" => {
            use solvarium_core::agent_steps::{
                MatchGroupInput, StepActivityRef, build_match_groups, format_elapsed, mode_reply,
            };
            let matches: Vec<MatchGroupInput> =
                serde_json::from_value(p["matches"].clone()).unwrap_or_default();
            let acts: Vec<StepActivityRef> =
                serde_json::from_value(p["activities"].clone()).unwrap_or_default();
            p["ms"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|v| format_elapsed(v.as_f64()).len())
                .sum::<usize>()
                + build_match_groups(&matches, &acts).len()
                + usize::from(mode_reply(&p["msg"], Some("ask")).is_object())
        }
        "agent_sub_merge" => {
            use solvarium_core::agent_sub_merge::plan_sub_merge;
            usize::from(
                plan_sub_merge(
                    &p["master"],
                    &p["sub"],
                    p["offset"].as_i64().unwrap_or(0),
                    p["name"].as_str(),
                    p["phase"].as_str(),
                )
                .ok,
            )
        }
        "agent_spider_answers" => {
            use solvarium_core::agent_spider_answers::{
                SpiderViewInput, answer_spider_query, spider_facts_head, spider_impact,
            };
            let view: SpiderViewInput =
                serde_json::from_value(p["view"].clone()).unwrap_or(SpiderViewInput {
                    rsc: false,
                    dur_plan_d: 0.0,
                    dur_plan_h: 0.0,
                    finish_text: String::new(),
                    cpm_dur_d: 0.0,
                    cpm_dur_h: 0.0,
                    has_run: false,
                    has_drag: false,
                    drag_cal: String::new(),
                    rows: vec![],
                });
            let c: usize = p["queries"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter(|q| answer_spider_query(q, &view).is_some())
                .count();
            c + spider_facts_head(&view).len()
                + spider_impact(
                    p["before"].as_f64().unwrap_or(0.0),
                    p["after"].as_f64().unwrap_or(0.0),
                    p["finishLabel"].as_str().unwrap_or(""),
                )
                .finish_label
                .len()
        }
        "agent_planner_checks" => {
            use solvarium_core::agent_planner_checks::{PlannerReviewInput, planner_review};
            let input: PlannerReviewInput =
                serde_json::from_value(p["input"].clone()).unwrap_or_default();
            planner_review(&input).checks.len()
        }
        "agent_named_acts" => {
            use solvarium_core::agent_named_acts::{esc, named_acts};
            esc(p["esc"].as_str().unwrap_or("")).len()
                + named_acts(p["text"].as_str().unwrap_or(""), Some(&p["project"])).len()
        }
        "agent_industry_scheme" => {
            use solvarium_core::agent_industry_scheme::{IndustryDcmaOverrides, industry_scheme};
            let ov: Option<IndustryDcmaOverrides> = p
                .get("overrides")
                .filter(|v| !v.is_null())
                .and_then(|v| serde_json::from_value(v.clone()).ok());
            usize::from(
                industry_scheme(p["packLabel"].as_str(), ov.as_ref(), &p["base"], &p["defs"])
                    .is_object(),
            )
        }
        "agent_check_reply" => {
            use solvarium_core::agent_check_reply::check_reply;
            p["texts"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter(|t| {
                    check_reply(
                        t.as_str().unwrap_or(""),
                        Some(&p["project"]),
                        Some(&p["cpm"]),
                        p["start"].as_str(),
                    )
                    .is_none()
                })
                .count()
        }
        "agent_skedy_compare" => {
            use solvarium_core::agent_skedy_compare::{learned_order, validate_compare_inputs};
            usize::from(validate_compare_inputs(&p["project"]).is_ok())
                + learned_order(&p["project"], &p["cpm"]).len()
        }
        "agent_schedule_api" => {
            use solvarium_core::agent_schedule_api::{
                validate_change_set, validate_commit, validate_propose,
            };
            p["changeSets"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter(|cs| validate_change_set(cs).is_none())
                .count()
                + usize::from(validate_propose(&p["proposal"]).is_ok())
                + usize::from(validate_commit(&p["commitCs"], &p["commitPlan"], "planner").is_ok())
        }
        "agent_insights" => {
            use solvarium_core::agent_insights::{has_agent_history, wants_overview};
            p["msgs"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter(|m| wants_overview(m.as_str().unwrap_or("")))
                .count()
                + usize::from(has_agent_history(
                    p["sessions"].as_array().map_or(&[][..], Vec::as_slice),
                    p["proj"].as_str().unwrap_or(""),
                    p["ver1"].as_str().unwrap_or(""),
                ))
        }
        "agent_skill_eval" => {
            use solvarium_core::agent_skill_eval::{SkillCaseExpect, SkillRouteResult, check_case};
            let exp: SkillCaseExpect =
                serde_json::from_value(p["expect"].clone()).unwrap_or_default();
            let got: SkillRouteResult =
                serde_json::from_value(p["got"].clone()).unwrap_or_default();
            check_case(&exp, &got).len()
        }
        "agent_progress_files" => {
            use solvarium_core::agent_progress_files::{progress_lines, with_ids};
            progress_lines(p["text"].as_str().unwrap_or("")).len()
                + with_ids(p["line"].as_str().unwrap_or(""), Some(&p["project"])).len()
        }
        "agent_context_read" => {
            use solvarium_core::agent_context_read::{date_of, doc_facts, eml_text};
            p["dates"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter(|d| date_of(d.as_str().unwrap_or("")).is_some())
                .count()
                + doc_facts(p["doc"].as_str().unwrap_or(""), None)
                    .clauses
                    .len()
                + eml_text(p["eml"].as_str().unwrap_or("")).text.len()
        }
        "agent_delay_events" => {
            use solvarium_core::agent_delay_events::delay_candidates;
            delay_candidates(&p["docRef"], &p["project"]).len()
        }
        "agent_catalogue" => {
            use solvarium_core::agent_catalogue::{
                FeatureCatalogue, drive_splits, find_feature, is_feature_question, unknown_features,
            };
            let cat: FeatureCatalogue =
                serde_json::from_value(p["cat"].clone()).unwrap_or_default();
            find_feature(&cat, p["query"].as_str().unwrap_or("")).len()
                + drive_splits(&cat, p["drive"].as_str().unwrap_or("")).len()
                + unknown_features(&cat, p["text"].as_str().unwrap_or("")).len()
                + usize::from(is_feature_question(p["query"].as_str().unwrap_or("")))
        }
        "agent_sources" => {
            use solvarium_core::agent_sources::scan_numeric_tokens;
            scan_numeric_tokens(p["text"].as_str().unwrap_or("")).len()
        }
        "agent_schedule_builder" => {
            use solvarium_core::agent_schedule_builder::{columns_for, detect_lang, workdays_of};
            detect_lang(p["idText"].as_str().unwrap_or("")).len()
                + columns_for(p["detail"].as_str().unwrap_or("activities")).len()
                + workdays_of(p["calAns"].as_str()) as usize
        }
        "agent_answers" => {
            use solvarium_core::agent_answers::route_answer_core;
            p["msgs"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter(|m| route_answer_core(m.as_str().unwrap_or("")).is_some())
                .count()
        }
        "agent_explore" => {
            use solvarium_core::agent_explore::{gang_rate, what_if_from_text};
            let c: usize = p["texts"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter(|t| {
                    what_if_from_text(&p["project"], t.as_str().unwrap_or(""))
                        .levers
                        .is_some()
                })
                .count();
            c + gang_rate(&p["project"]) as usize
        }
        "agent_simple_playbooks" => {
            use solvarium_core::agent_simple_playbooks::route_offline_playbook;
            p["queries"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|q| {
                    route_offline_playbook(
                        q["q"].as_str().unwrap_or(""),
                        q["hasE"].as_bool().unwrap_or(false),
                    )
                    .len()
                })
                .sum()
        }
        "agent_cost_control" => {
            use solvarium_core::agent_cost_control::{
                control_intent, eac_methods, money_in, parse_variation,
            };
            p["msgs"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter(|m| control_intent(m.as_str().unwrap_or("")).is_some())
                .count()
                + p["monies"]
                    .as_array()
                    .map_or(&[][..], Vec::as_slice)
                    .iter()
                    .filter(|m| money_in(m.as_str().unwrap_or("")).is_some())
                    .count()
                + usize::from(parse_variation(p["variation"].as_str().unwrap_or("")).is_some())
                + eac_methods(100_000.0, 40_000.0, 50_000.0, 0.8, Some(0.9), None, None)
                    .map_or(0, |e| e.rows.len())
        }
        "agent_control_answers" => {
            use solvarium_core::agent_control_answers::{
                control_follow, parse_weights, route_control,
            };
            p["msgs"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter(|m| route_control(m.as_str().unwrap_or("")).is_some())
                .count()
                + p["follows"]
                    .as_array()
                    .map_or(&[][..], Vec::as_slice)
                    .iter()
                    .filter(|m| control_follow(m.as_str().unwrap_or("")).is_some())
                    .count()
                + usize::from(parse_weights(p["weightsOk"].as_str().unwrap_or("")).ok)
        }
        "agent_analysis_live" => {
            use solvarium_core::agent_analysis_live::{
                draft_fragnet, parse_progress_free_text, register_edit,
            };
            let reg = p["register"].as_array().map_or(&[][..], Vec::as_slice);
            register_edit(p["regQuery"].as_str().unwrap_or(""), reg)
                .changes
                .len()
                + usize::from(
                    draft_fragnet(
                        p["fragQuery"].as_str().unwrap_or(""),
                        &p["project"],
                        p["startDate"].as_str().unwrap_or(""),
                    )
                    .ev
                    .is_some(),
                )
                + parse_progress_free_text(
                    p["progQuery"].as_str().unwrap_or(""),
                    &p["project"],
                    p["startDate"].as_str().unwrap_or(""),
                )
                .rows
                .len()
        }
        "agent_scenario_run" => {
            use solvarium_core::agent_scenario_run::{
                ScenarioTurnAnswer, ScenarioTurnExpectation, turn_rows,
            };
            let turns: Vec<ScenarioTurnExpectation> =
                serde_json::from_value(p["turns"].clone()).unwrap_or_default();
            let answers: Vec<ScenarioTurnAnswer> =
                serde_json::from_value(p["answers"].clone()).unwrap_or_default();
            turn_rows(&turns, &answers).map_or(0, |r| r.len())
        }
        "agent_planner_cadence" => {
            use solvarium_core::agent_planner_cadence::{
                compute_monthly_cost_and_eva, parse_daily_field_note,
            };
            let n: usize = p["notes"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter(|x| {
                    parse_daily_field_note(&p["project"], x.as_str().unwrap_or("")).is_some()
                })
                .count();
            n + compute_monthly_cost_and_eva(&p["project"], &p["cpm"]).map_or(0, |e| e.bac as usize)
        }
        "agent_templates" => {
            use solvarium_core::agent_templates::{ClassifyQueryContext, classify_query};
            p["queries"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(|q| {
                    classify_query(
                        q["msg"].as_str().unwrap_or(""),
                        &ClassifyQueryContext::default(),
                    )
                    .template_id
                    .len()
                })
                .sum()
        }
        "agent_claims" => {
            use solvarium_core::agent_claims::{cap_in, claim_route, horizon_of, rate_in};
            p["routeMsgs"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter(|m| claim_route(m.as_str().unwrap_or("")).is_some())
                .count()
                + p["horizonMsgs"]
                    .as_array()
                    .map_or(&[][..], Vec::as_slice)
                    .iter()
                    .map(|m| horizon_of(m.as_str().unwrap_or("")) as usize)
                    .sum::<usize>()
                + usize::from(rate_in(p["contractText"].as_str().unwrap_or(""), "ld").is_some())
                + usize::from(cap_in(p["contractText"].as_str().unwrap_or("")).is_some())
        }
        "agent_analysis_tools" => {
            use solvarium_core::agent_analysis_tools::{
                check_risk_figures, parse_model_risks, pick_revisions,
            };
            let revs = p["revs"].as_array().map_or(&[][..], Vec::as_slice);
            pick_revisions(p["revQuery"].as_str().unwrap_or(""), revs).len()
                + usize::from(check_risk_figures(&p["figOk"]).figures.is_some())
                + parse_model_risks(p["modelText"].as_str().unwrap_or(""), &p["project"], &[])
                    .rows
                    .len()
        }
        "agent_core" => {
            use solvarium_core::agent_core::{detect_intent, extract_mentions, split_hash_pills};
            extract_mentions(p["mentionMsg"].as_str().unwrap_or("")).len()
                + p["intentMsgs"]
                    .as_array()
                    .map_or(&[][..], Vec::as_slice)
                    .iter()
                    .map(|m| detect_intent(m.as_str().unwrap_or("")).kind.len())
                    .sum::<usize>()
                + split_hash_pills(p["pillMsg"].as_str().unwrap_or("")).len()
        }
        _ => usize::from(!handle(req).is_null()),
    }
}

fn run_op(op: &str, payload_json: &str) -> String {
    let payload: Value = match serde_json::from_str(payload_json) {
        Ok(v) => v,
        Err(e) => return json!({ "ok": false, "error": format!("bad JSON ({e})") }).to_string(),
    };
    let req = json!({ "op": op, "payload": payload });
    handle(&req).to_string()
}

#[wasm_bindgen]
pub fn agent_wasm_dispatch(req_json: &str) -> String {
    let req: Value = match serde_json::from_str(req_json) {
        Ok(v) => v,
        Err(e) => return json!({ "ok": false, "error": format!("bad JSON ({e})") }).to_string(),
    };
    handle(&req).to_string()
}

#[wasm_bindgen]
pub fn agent_wasm_batch(batch_json: &str) -> String {
    let items: Vec<Value> = match serde_json::from_str(batch_json) {
        Ok(v) => v,
        Err(e) => return json!({ "ok": false, "error": format!("bad JSON ({e})") }).to_string(),
    };
    let out: Vec<Value> = items.iter().map(handle).collect();
    Value::Array(out).to_string()
}

#[wasm_bindgen]
pub fn agent_wasm_bench_batch(batch_json: &str, iters: u32) -> u32 {
    let Ok(items) = serde_json::from_str::<Vec<Value>>(batch_json) else {
        return 0;
    };
    let mut checksum: usize = 0;
    for _ in 0..iters {
        for item in &items {
            checksum = checksum.wrapping_add(std::hint::black_box(bench_handle(item)));
        }
    }
    checksum as u32
}

#[wasm_bindgen]
pub fn agent_validate_project(payload_json: &str) -> String {
    run_op("validate_project", payload_json)
}

#[wasm_bindgen]
pub fn agent_validate_diff(payload_json: &str) -> String {
    run_op("validate_diff", payload_json)
}

#[wasm_bindgen]
pub fn agent_find_cycle(payload_json: &str) -> String {
    run_op("find_cycle", payload_json)
}

#[wasm_bindgen]
pub fn agent_has_resource_demand(payload_json: &str) -> String {
    run_op("has_resource_demand", payload_json)
}

#[wasm_bindgen]
pub fn plugin_manifest_parse(payload_json: &str) -> String {
    run_op("manifest_parse", payload_json)
}

#[wasm_bindgen]
pub fn plugin_manifest_validate(payload_json: &str) -> String {
    run_op("manifest_validate", payload_json)
}

#[wasm_bindgen]
pub fn plugin_manifest_helpers(payload_json: &str) -> String {
    run_op("manifest_helpers", payload_json)
}

#[wasm_bindgen]
pub fn plugin_policy_eval(payload_json: &str) -> String {
    run_op("policy_eval", payload_json)
}

#[wasm_bindgen]
pub fn plugin_scan_package(payload_json: &str) -> String {
    run_op("scan_package", payload_json)
}

#[wasm_bindgen]
pub fn plugin_view_tree(payload_json: &str) -> String {
    run_op("view_tree", payload_json)
}

#[wasm_bindgen]
pub fn plugin_solver_contract(payload_json: &str) -> String {
    run_op("solver_contract", payload_json)
}

#[wasm_bindgen]
pub fn agent_tiers(payload_json: &str) -> String {
    run_op("agent_tiers", payload_json)
}

#[wasm_bindgen]
pub fn agent_sanitize(payload_json: &str) -> String {
    run_op("agent_sanitize", payload_json)
}

#[wasm_bindgen]
pub fn agent_mentions(payload_json: &str) -> String {
    run_op("agent_mentions", payload_json)
}

#[wasm_bindgen]
pub fn agent_memory_similarity(payload_json: &str) -> String {
    run_op("memory_similarity", payload_json)
}

#[wasm_bindgen]
pub fn agent_memory_recall(payload_json: &str) -> String {
    run_op("memory_recall", payload_json)
}

#[wasm_bindgen]
pub fn plugin_rule_points(payload_json: &str) -> String {
    run_op("rule_points", payload_json)
}

#[wasm_bindgen]
pub fn plugin_engine_rule_scan(payload_json: &str) -> String {
    run_op("engine_rule_scan", payload_json)
}

#[wasm_bindgen]
pub fn plugin_cmd_diff(payload_json: &str) -> String {
    run_op("cmd_diff", payload_json)
}

#[wasm_bindgen]
pub fn plugin_shared_core(payload_json: &str) -> String {
    run_op("shared_core", payload_json)
}

#[wasm_bindgen]
pub fn plugin_commands(payload_json: &str) -> String {
    run_op("plugin_commands", payload_json)
}

#[wasm_bindgen]
pub fn engine_view_url(payload_json: &str) -> String {
    run_op("view_url", payload_json)
}

#[wasm_bindgen]
pub fn agent_brain(payload_json: &str) -> String {
    run_op("agent_brain", payload_json)
}

#[wasm_bindgen]
pub fn agent_wording(payload_json: &str) -> String {
    run_op("agent_wording", payload_json)
}

#[wasm_bindgen]
pub fn agent_shorthand(payload_json: &str) -> String {
    run_op("agent_shorthand", payload_json)
}

#[wasm_bindgen]
pub fn agent_intents(payload_json: &str) -> String {
    run_op("agent_intents", payload_json)
}

#[wasm_bindgen]
pub fn agent_summary(payload_json: &str) -> String {
    run_op("agent_summary", payload_json)
}

#[wasm_bindgen]
pub fn agent_explore_deep(payload_json: &str) -> String {
    run_op("explore_deep", payload_json)
}

#[wasm_bindgen]
pub fn agent_docs_block(payload_json: &str) -> String {
    run_op("agent_docs_block", payload_json)
}

#[wasm_bindgen]
pub fn agent_planner_policy(payload_json: &str) -> String {
    run_op("planner_policy", payload_json)
}

#[wasm_bindgen]
pub fn agent_key_outputs(payload_json: &str) -> String {
    run_op("agent_key_outputs", payload_json)
}

#[wasm_bindgen]
pub fn agent_follow_up(payload_json: &str) -> String {
    run_op("agent_follow_up", payload_json)
}

#[wasm_bindgen]
pub fn plugin_make_mod(payload_json: &str) -> String {
    run_op("plugin_make_mod", payload_json)
}

#[wasm_bindgen]
pub fn plugin_guard(payload_json: &str) -> String {
    run_op("plugin_guard", payload_json)
}

#[wasm_bindgen]
pub fn plugin_wasm_rule(payload_json: &str) -> String {
    run_op("plugin_wasm_rule", payload_json)
}

#[wasm_bindgen]
pub fn plugin_ext_edits(payload_json: &str) -> String {
    run_op("plugin_ext_edits", payload_json)
}

#[wasm_bindgen]
pub fn plugin_dev_editor(payload_json: &str) -> String {
    run_op("plugin_dev_editor", payload_json)
}

#[wasm_bindgen]
pub fn engine_arcl(payload_json: &str) -> String {
    run_op("engine_arcl", payload_json)
}

#[wasm_bindgen]
pub fn agent_system_one(payload_json: &str) -> String {
    run_op("agent_system_one", payload_json)
}

#[wasm_bindgen]
pub fn agent_builder_score(payload_json: &str) -> String {
    run_op("agent_builder_score", payload_json)
}

#[wasm_bindgen]
pub fn agent_jev_edit(payload_json: &str) -> String {
    run_op("agent_jev_edit", payload_json)
}

#[wasm_bindgen]
pub fn agent_compare_drop(payload_json: &str) -> String {
    run_op("agent_compare_drop", payload_json)
}

#[wasm_bindgen]
pub fn agent_progress_attach(payload_json: &str) -> String {
    run_op("agent_progress_attach", payload_json)
}

#[wasm_bindgen]
pub fn agent_cost_actuals(payload_json: &str) -> String {
    run_op("agent_cost_actuals", payload_json)
}

#[wasm_bindgen]
pub fn agent_file_role(payload_json: &str) -> String {
    run_op("agent_file_role", payload_json)
}

#[wasm_bindgen]
pub fn agent_doc_risks(payload_json: &str) -> String {
    run_op("agent_doc_risks", payload_json)
}

#[wasm_bindgen]
pub fn agent_first_look(payload_json: &str) -> String {
    run_op("agent_first_look", payload_json)
}

#[wasm_bindgen]
pub fn agent_period_update(payload_json: &str) -> String {
    run_op("agent_period_update", payload_json)
}

#[wasm_bindgen]
pub fn agent_steps(payload_json: &str) -> String {
    run_op("agent_steps", payload_json)
}

#[wasm_bindgen]
pub fn agent_sub_merge(payload_json: &str) -> String {
    run_op("agent_sub_merge", payload_json)
}

#[wasm_bindgen]
pub fn agent_spider_answers(payload_json: &str) -> String {
    run_op("agent_spider_answers", payload_json)
}

#[wasm_bindgen]
pub fn agent_planner_checks(payload_json: &str) -> String {
    run_op("agent_planner_checks", payload_json)
}

#[wasm_bindgen]
pub fn agent_named_acts(payload_json: &str) -> String {
    run_op("agent_named_acts", payload_json)
}

#[wasm_bindgen]
pub fn agent_industry_scheme(payload_json: &str) -> String {
    run_op("agent_industry_scheme", payload_json)
}

#[wasm_bindgen]
pub fn agent_check_reply(payload_json: &str) -> String {
    run_op("agent_check_reply", payload_json)
}

#[wasm_bindgen]
pub fn agent_skedy_compare(payload_json: &str) -> String {
    run_op("agent_skedy_compare", payload_json)
}

#[wasm_bindgen]
pub fn agent_schedule_api(payload_json: &str) -> String {
    run_op("agent_schedule_api", payload_json)
}

#[wasm_bindgen]
pub fn agent_insights(payload_json: &str) -> String {
    run_op("agent_insights", payload_json)
}

#[wasm_bindgen]
pub fn agent_skill_eval(payload_json: &str) -> String {
    run_op("agent_skill_eval", payload_json)
}

#[wasm_bindgen]
pub fn agent_progress_files(payload_json: &str) -> String {
    run_op("agent_progress_files", payload_json)
}

#[wasm_bindgen]
pub fn agent_context_read(payload_json: &str) -> String {
    run_op("agent_context_read", payload_json)
}

#[wasm_bindgen]
pub fn agent_delay_events(payload_json: &str) -> String {
    run_op("agent_delay_events", payload_json)
}

#[wasm_bindgen]
pub fn agent_catalogue(payload_json: &str) -> String {
    run_op("agent_catalogue", payload_json)
}

#[wasm_bindgen]
pub fn agent_sources(payload_json: &str) -> String {
    run_op("agent_sources", payload_json)
}

#[wasm_bindgen]
pub fn agent_schedule_builder(payload_json: &str) -> String {
    run_op("agent_schedule_builder", payload_json)
}

#[wasm_bindgen]
pub fn agent_answers(payload_json: &str) -> String {
    run_op("agent_answers", payload_json)
}

#[wasm_bindgen]
pub fn agent_explore(payload_json: &str) -> String {
    run_op("agent_explore", payload_json)
}

#[wasm_bindgen]
pub fn agent_simple_playbooks(payload_json: &str) -> String {
    run_op("agent_simple_playbooks", payload_json)
}

#[wasm_bindgen]
pub fn agent_cost_control(payload_json: &str) -> String {
    run_op("agent_cost_control", payload_json)
}

#[wasm_bindgen]
pub fn agent_control_answers(payload_json: &str) -> String {
    run_op("agent_control_answers", payload_json)
}

#[wasm_bindgen]
pub fn agent_analysis_live(payload_json: &str) -> String {
    run_op("agent_analysis_live", payload_json)
}

#[wasm_bindgen]
pub fn agent_scenario_run(payload_json: &str) -> String {
    run_op("agent_scenario_run", payload_json)
}

#[wasm_bindgen]
pub fn agent_planner_cadence(payload_json: &str) -> String {
    run_op("agent_planner_cadence", payload_json)
}

#[wasm_bindgen]
pub fn agent_templates(payload_json: &str) -> String {
    run_op("agent_templates", payload_json)
}

#[wasm_bindgen]
pub fn agent_claims(payload_json: &str) -> String {
    run_op("agent_claims", payload_json)
}

#[wasm_bindgen]
pub fn agent_analysis_tools(payload_json: &str) -> String {
    run_op("agent_analysis_tools", payload_json)
}

#[wasm_bindgen]
pub fn agent_core(payload_json: &str) -> String {
    run_op("agent_core", payload_json)
}

#[wasm_bindgen]
pub fn agent_tier_of(tool: &str) -> String {
    tier_of(tool).as_str().to_string()
}

#[wasm_bindgen]
pub fn agent_tier_rank(tier: &str) -> i32 {
    ToolTier::parse(tier).map_or(-1, |t| tier_rank(t) as i32)
}

#[wasm_bindgen]
pub fn agent_caller_max(caller: &str) -> String {
    caller_max(caller).as_str().to_string()
}

#[wasm_bindgen]
pub fn agent_tool_gate_call(tool: &str, caller: &str) -> String {
    serde_json::to_string(&tool_gate(tool, caller)).unwrap_or_default()
}

#[wasm_bindgen]
pub fn agent_sanitize_text(text: &str) -> String {
    serde_json::to_string(&sanitize(text)).unwrap_or_default()
}

#[wasm_bindgen]
pub fn agent_find_violations_json(text: &str) -> String {
    serde_json::to_string(&find_violations(text)).unwrap_or_default()
}

#[wasm_bindgen]
pub fn agent_expand_shorthand_text(text: &str) -> String {
    expand_shorthand(Some(text))
}

#[wasm_bindgen]
pub fn agent_phrase_scope_json(project_json: &str, text: &str) -> String {
    let proj: Value = serde_json::from_str(project_json).unwrap_or(Value::Null);
    serde_json::to_string(&phrase_scope(&proj, text)).unwrap_or_default()
}

#[wasm_bindgen]
pub fn agent_detect_analysis_intent_json(text: &str) -> String {
    serde_json::to_string(&detect_analysis_intent(text)).unwrap_or_default()
}

#[wasm_bindgen]
pub fn agent_preset_question_text(template: &str, project_json: &str) -> String {
    let proj: Option<Value> = if project_json.is_empty() {
        None
    } else {
        serde_json::from_str(project_json).ok()
    };
    preset_question(template, proj.as_ref())
}

#[wasm_bindgen]
pub fn agent_parse_segments_json(text: &str) -> String {
    serde_json::to_string(&parse_segments(text)).unwrap_or_default()
}

#[wasm_bindgen]
pub fn agent_trailing_query_json(text: &str) -> String {
    serde_json::to_string(&trailing_query(text)).unwrap_or_default()
}

#[wasm_bindgen]
pub fn agent_at_query_json(text: &str) -> String {
    serde_json::to_string(&at_query(text)).unwrap_or_default()
}

#[wasm_bindgen]
pub fn agent_split_at_mentions_json(text: &str, roster_json: &str) -> String {
    let roster: Vec<String> = serde_json::from_str(roster_json).unwrap_or_default();
    serde_json::to_string(&split_at_mentions(text, &roster)).unwrap_or_default()
}

#[wasm_bindgen]
pub fn agent_mentions_list_json(text: &str, roster_json: &str) -> String {
    let roster: Vec<String> = serde_json::from_str(roster_json).unwrap_or_default();
    serde_json::to_string(&core_agent_mentions(text, &roster)).unwrap_or_default()
}

#[wasm_bindgen]
pub fn agent_strip_mentions_text(text: &str, roster_json: &str) -> String {
    let roster: Vec<String> = serde_json::from_str(roster_json).unwrap_or_default();
    strip_agent_mentions(text, &roster)
}

#[wasm_bindgen]
pub fn agent_tokenize_json(text: &str) -> String {
    serde_json::to_string(&tokenize(text)).unwrap_or_default()
}

#[wasm_bindgen]
pub fn agent_guess_op_text(text: &str) -> String {
    guess_op(text).to_string()
}

#[wasm_bindgen]
pub fn agent_csv_cell_text(val: &str) -> String {
    csv_cell(Some(&Value::String(val.to_string())))
}

#[wasm_bindgen]
pub fn agent_last_answer_key_text(messages_json: &str) -> String {
    let msgs: Vec<Value> = serde_json::from_str(messages_json).unwrap_or_default();
    last_answer_key(&msgs).unwrap_or_default()
}

#[wasm_bindgen]
pub fn agent_carry_route_text(last_key: &str, text: &str) -> String {
    let lk = if last_key.is_empty() {
        None
    } else {
        Some(last_key)
    };
    carry_route(lk, Some(text)).unwrap_or_default()
}

#[wasm_bindgen]
pub fn agent_answer_key_text(messages_json: &str, msg: &str) -> String {
    let msgs: Vec<Value> = serde_json::from_str(messages_json).unwrap_or_default();
    answer_key::<fn(&str) -> Option<String>, fn(&str) -> bool>(&msgs, msg, None, None)
        .unwrap_or_default()
}

#[wasm_bindgen]
pub fn agent_sheet_kind_text(grid_json: &str) -> String {
    let grid: Vec<Vec<Value>> = serde_json::from_str(grid_json).unwrap_or_default();
    solvarium_core::agent_file_role::sheet_kind(&grid).to_string()
}

#[wasm_bindgen]
pub fn agent_classify_query_json(text: &str, ctx_json: &str) -> String {
    let ctx: solvarium_core::agent_templates::ClassifyQueryContext = if ctx_json.is_empty() {
        Default::default()
    } else {
        serde_json::from_str(ctx_json).unwrap_or_default()
    };
    let r = solvarium_core::agent_templates::classify_query(text, &ctx);
    json!({"templateId": r.template_id, "category": r.category, "isEdit": r.is_edit}).to_string()
}

#[wasm_bindgen]
pub fn agent_claim_route_text(text: &str) -> String {
    solvarium_core::agent_claims::claim_route(text)
        .unwrap_or_default()
        .to_string()
}

#[wasm_bindgen]
pub fn agent_claim_module_text(key: &str) -> String {
    solvarium_core::agent_claims::claim_module(key)
        .unwrap_or_default()
        .to_string()
}

#[wasm_bindgen]
pub fn agent_claim_horizon_json(text: &str) -> String {
    serde_json::to_string(&solvarium_core::agent_claims::horizon_of(text)).unwrap_or_default()
}

#[wasm_bindgen]
pub fn agent_core_detect_intent_json(text: &str) -> String {
    serde_json::to_string(&solvarium_core::agent_core::detect_intent(text)).unwrap_or_default()
}

#[wasm_bindgen]
pub fn plugin_is_key_bool(k: &str) -> bool {
    is_key(k)
}

#[wasm_bindgen]
pub fn plugin_is_semver_bool(v: &str) -> bool {
    is_semver(v)
}

#[wasm_bindgen]
pub fn plugin_semver_cmp_i32(a: &str, b: &str) -> i32 {
    i32::from(semver_cmp(a, b))
}

#[wasm_bindgen]
pub fn plugin_scope_tier_text(scope: &str) -> String {
    scope_tier(scope).unwrap_or_default().to_string()
}

#[wasm_bindgen]
pub fn plugin_path_error_text(path: &str) -> String {
    path_error(Some(path)).unwrap_or_default().to_string()
}

#[wasm_bindgen]
pub fn plugin_canon_hotkey_text(hk: &str) -> String {
    canon_hotkey(hk)
}

#[wasm_bindgen]
pub fn plugin_command_id_text(plugin_id: &str, name: &str) -> String {
    command_id(plugin_id, name)
}

#[wasm_bindgen]
pub fn plugin_scan_rule_code_json(code: &str) -> String {
    serde_json::to_string(&scan_rule_code(Some(code))).unwrap_or_default()
}

#[wasm_bindgen]
pub fn plugin_dev_mode_of_text(filename: &str) -> String {
    solvarium_core::plugin_dev_editor::mode_of(filename).to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bad_json_never_panics() {
        let out = agent_wasm_dispatch("{not json");
        assert!(out.contains("\"ok\":false"));
        assert_eq!(agent_wasm_bench_batch("{bad", 1), 0);
        assert_eq!(agent_tier_of("read"), "T0");
        assert!(plugin_is_key_bool("acme.demo-plugin"));
    }
}
