# Rust Agent, Plugins, State, Engine & Server Audit & Parity Matrix (2026-12-29)

**Branch:** `yravg/parity-rust-agent-w5-final` (Parity Swarm #52 Wave 5 FINAL, branched from `origin/main` incl. PR #275)  
**Scope:** Complete read-only inventory of all **491 files (15,342,002 bytes)** across `app/src/agent/`, `app/src/plugins/`, `app/src/state/`, `app/src/engine/`, and `server/`, plus porting **ALL 73 pure compute/tool/plugin/engine/state modules (1,006,513 B total: Wave 1 = 12 modules / 95,998 B; Wave 2 = 16 modules / 99,934 B; Wave 3 = 20 modules / 227,034 B; Wave 4 = 19 modules / 297,617 B; Wave 5 FINAL = 6 modules / 285,930 B)** into `solvarium-core` (with safety/plugin re-exports in `solvarium-mcp`), locked by `golden_agent_engine_lock.rs` (`77/77` suites) and verified at **100% exact cross-language parity** (`79/79` checks) via `app/scripts/test-parity-rust-agent-engine.mjs`. **`PURE_COMPUTE_TO_PORT` is now `0` files / `0` B (`100.0%` pure compute across the entire codebase is in Rust!).**

## 1. Overall Summary by Category

| Category | Files | % of Files | Bytes | % of Bytes |
| --- | ---: | ---: | ---: | ---: |
| `ALREADY_PORTED_RUST` | 162 | 33.0% | 1,938,303 | 12.6% |
| `PURE_COMPUTE_TO_PORT` | 0 | 0.0% | 0 | 0.0% |
| `UI_STATE_ADAPTER` | 108 | 22.0% | 1,695,520 | 11.1% |
| `STATIC_DATA_TO_JSON` | 189 | 38.5% | 11,261,222 | 73.4% |
| `NODE_TEST_ORACLE_ONLY` | 32 | 6.5% | 446,957 | 2.9% |
| **Total** | **491** | **100.0%** | **15,342,002** | **100.0%** |

## 2. Breakdown by Directory

| Directory | Total Files | Total Bytes | `ALREADY_PORTED_RUST` | `PURE_COMPUTE_TO_PORT` | `UI_STATE_ADAPTER` | `STATIC_DATA_TO_JSON` | `NODE_TEST_ORACLE_ONLY` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `app/src/agent/` | 226 | 12,567,220 | 63 (818,645 B) | 0 (0 B) | 42 (644,769 B) | 120 (11,095,134 B) | 1 (8,672 B) |
| `app/src/plugins/` | 50 | 450,880 | 17 (159,516 B) | 0 (0 B) | 28 (223,992 B) | 4 (54,046 B) | 1 (13,326 B) |
| `app/src/state/` | 38 | 657,626 | 1 (13,180 B) | 0 (0 B) | 36 (644,213 B) | 0 (0 B) | 1 (233 B) |
| `app/src/engine/` | 9 | 375,303 | 6 (185,229 B) | 0 (0 B) | 2 (182,546 B) | 0 (0 B) | 1 (7,528 B) |
| `server/` | 168 | 1,290,973 | 75 (761,733 B) | 0 (0 B) | 0 (0 B) | 65 (112,042 B) | 28 (417,198 B) |

## 3. Newly Ported Pure Compute Modules (Waves 1–5 FINAL: 73 Modules, 1,006,513 B, Zero New Deps)

### 3a. Wave 1 (Parity Swarm #44 — 12 Modules, 95,998 B)

| # | JS/TS Source (Read-Only) | Bytes | Rust Crate & Module | Public Symbols |
| ---: | --- | ---: | --- | --- |
| 1 | `app/src/engine/validate.ts` | 8,692 | `solvarium-core::validate` | `validate_project`, `find_cycle`, `cycle_message`, `issue_text`, `issue_lines`, `new_issues` |
| 2 | `app/src/engine/resourceDemand.ts` | 3,987 | `solvarium-core::resource_demand` | `has_resource_demand` |
| 3 | `app/src/plugins/manifest.js` | 24,992 | `solvarium-core::plugin_manifest (re-exported solvarium-mcp::manifest)` | `parse_manifest`, `validate_manifest`, `is_key`, `is_semver`, `semver_cmp`, `is_connector_scope`, `scope_tier`, `path_error` |
| 4 | `app/src/plugins/policy.ts` | 7,405 | `solvarium-core::plugin_policy (re-exported solvarium-mcp::policy)` | `normalize_policy`, `killed_by`, `refusal`, `trust_of`, `effective_manifest`, `allows`, `licence_permits_fork` |
| 5 | `app/src/plugins/scan.ts` | 4,135 | `solvarium-core::plugin_scan (re-exported solvarium-mcp::scan)` | `scan_package` (11 static JS rules, SVG script/event-handler scan, 50 KB base64 blob check) |
| 6 | `app/src/plugins/viewTree.ts` | 8,144 | `solvarium-core::plugin_view_tree (re-exported solvarium-mcp::view_tree)` | `normalize_view`, `normalize_result`, `view_text` |
| 7 | `app/src/plugins/solverPluginContract.ts` | 5,881 | `solvarium-core::solver_contract` | `SOLVER_PROTOCOL`, `is_external_solver_plugin`, `compare_schedules_parity`, `solver_contract_info`, `validate_solver_request`, `no_external_plugin_message` |
| 8 | `app/src/agent/tiers.ts` | 2,801 | `solvarium-core::agent_tiers (re-exported solvarium-mcp::tiers)` | `ToolTier`, `tier_of`, `tier_rank`, `caller_max`, `tool_gate` |
| 9 | `app/src/agent/knowledge/sanitize.ts` | 1,963 | `solvarium-core::agent_sanitize (re-exported solvarium-mcp::sanitize)` | `find_violations`, `sanitize` (all 10 deny-list rules) |
| 10 | `app/src/agent/mentions.ts` | 5,527 | `solvarium-core::agent_mentions` | `pill_text`, `at_text`, `parse_segments`, `trailing_query`, `apply_pick`, `at_query`, `apply_at_pick`, `split_at_mentions`, `agent_mentions`, `strip_agent_mentions` |
| 11 | `app/src/agent/memory/similarity.ts` | 10,754 | `solvarium-core::memory_similarity` | `tokenize`, `guess_op`, `project_class`, `class_key`, `class_sim`, `gain_of`, `outcome_weight` |
| 12 | `app/src/agent/memory/recall.ts` | 11,717 | `solvarium-core::memory_recall` | `keep_score`, `derive`, `view`, `MemoryIndex::{rebuild, add, recall, best}`, `with_score`, `memory_line`, `memory_refs`, `apply_rerank` |

### 3b. Wave 2 (Parity Swarm #46 — 16 Modules, 99,934 B)

| # | JS/TS Source (Read-Only) | Bytes | Rust Crate & Module | Public Symbols |
| ---: | --- | ---: | --- | --- |
| 13 | `app/src/plugins/rulePoints.ts` | 16,892 | `solvarium-core::plugin_rule_points (re-exported solvarium-mcp::rule_points)` | `POINTS`, `schedule_input`, `input_of`, `check_output`, `order_of`, `check_rows`, `field_values`, `duration_proposal`, `risk_summary`, `risk_config`, `cost_rollup`, `rank_strategies`, `export_file_of` |
| 14 | `app/src/plugins/engineRuleCore.ts` | 6,909 | `solvarium-core::plugin_engine_rule (re-exported solvarium-mcp::engine_rule)` | `BLOCKED`, `scan_rule_code`, `SeededRng`, `seeded_rng_seq` |
| 15 | `app/src/plugins/cmdRun.ts` | 4,765 | `solvarium-core::plugin_cmd_diff (re-exported solvarium-mcp::cmd_diff)` | `diff_project` |
| 16 | `app/src/plugins/shared/core.ts` | 5,354 | `solvarium-core::plugin_shared_core (re-exported solvarium-mcp::shared_core)` | `CORE_ERRORS`, `scopes_of`, `validate_core`, `check_runtime_call` |
| 17 | `app/src/plugins/commands.ts` | 6,091 | `solvarium-core::plugin_commands (re-exported solvarium-mcp::commands)` | `canon_hotkey`, `command_id`, `command_descriptors`, `placed_at`, `placement_label` |
| 18 | `app/src/state/viewUrl.ts` | 13,180 | `solvarium-core::view_url` | `TABS`, `hash_name`, `resolve_tab` (`app/src/state/` pure compute 100% ported) |
| 19 | `app/src/agent/brain.ts` | 7,644 | `solvarium-core::agent_brain` | `chip_node_ids`, `build_brain`, `local_graph`, `refs_for`, `scope_lessons` |
| 20 | `app/src/agent/wording.ts` | 6,478 | `solvarium-core::agent_wording` | `scenario_name_from`, `accept_into`, `estimated_impact_line`, `greeting_text`, `edits_proposed_line`, `edits_accepted_line`, `diagnose_driving_wording`, `compress_intro`, `compress_reduce_line`, `code_identified`, `bulk_find_name`, `bulk_increase_pct`, `reduce_pct_line`, `add_multi_prereq_wording`, `add_multi_zone_wording` |
| 21 | `app/src/agent/shorthand.ts` | 6,291 | `solvarium-core::agent_shorthand` | `expand_shorthand`, `phrase_scope` |
| 22 | `app/src/agent/analysisIntents.ts` | 6,153 | `solvarium-core::agent_intents` | `ANALYSIS_PRESETS`, `detect_analysis_intent`, `preset_question` |
| 23 | `app/src/agent/projectSummary.ts` | 6,135 | `solvarium-core::agent_summary` | `build_project_summary`, `infer_soft_codes`, `detect_parade_patterns`, `detect_interfaces` |
| 24 | `app/src/agent/workflow/exploreDeep.ts` | 4,175 | `solvarium-core::explore_deep` | `LAB`, `NOMINAL`, `MAX_CREW`, `CONGESTION`, `MIN_DUR`, `GANG_RATE_DAY`, `crew_dur`, `crewable`, `add_gangs`, `with_crews`, `crew_usage`, `peak_crews`, `crew_hist` |
| 25 | `app/src/agent/docsBlock.ts` | 3,335 | `solvarium-core::agent_docs_block` | `DOCS_MAX_CHARS`, `refs_note`, `docs_block` |
| 26 | `app/src/agent/plannerPolicy.ts` | 2,655 | `solvarium-core::planner_policy` | `next_review` (embeds trained 6×7 weights from `plannerWeights.json`) |
| 27 | `app/src/agent/keyOutputs.ts` | 2,393 | `solvarium-core::agent_key_outputs` | `csv_cell`, `key_outputs` |
| 28 | `app/src/agent/followUp.ts` | 1,484 | `solvarium-core::agent_follow_up` | `last_answer_key`, `carry_route`, `answer_key` |

### 3c. Wave 3 (Parity Swarm #47 — 20 Modules, 227,034 B; `plugins/` & `engine/` 100% Ported)

| # | JS/TS Source (Read-Only) | Bytes | Rust Crate & Module | Public Symbols |
| ---: | --- | ---: | --- | --- |
| 29 | `app/src/plugins/makeMod.ts` | 17,458 | `solvarium-core::plugin_make_mod (re-exported solvarium-mcp::make_mod)` | `TEMPLATES`, `METRICS`, `FILTERS`, `READ_SCOPES`, `wants_make_mod`, `coerce_plan`, `plan_from_text`, `plan_from_model`, `draft_of`, `files_of`, `check_draft`, `preview_of` |
| 30 | `app/src/plugins/guard.ts` | 12,292 | `solvarium-core::plugin_guard (re-exported solvarium-mcp::guard)` | `default_limits`, `fits`, `tier_of_call`, `ids_of`, `RateLimiter`, `check_call` |
| 31 | `app/src/plugins/wasmRule.ts` | 9,544 | `solvarium-core::plugin_wasm_rule (re-exported solvarium-mcp::wasm_rule)` | `DEFAULT_FUEL`, `MAX_PAGES`, `wasm_hash`, `instrument` |
| 32 | `app/src/plugins/extEdits.ts` | 8,860 | `solvarium-core::plugin_ext_edits (re-exported solvarium-mcp::ext_edits)` | `EXT_FIELDS`, `ext_change`, `apply_ext` |
| 33 | `app/src/plugins/devEditor.ts` | 8,575 | `solvarium-core::plugin_dev_editor (re-exported solvarium-mcp::dev_editor)` | `mode_of`, `highlight`, `lint` (`app/src/plugins/` pure compute 100% ported) |
| 34 | `app/src/engine/arcl.ts` | 32,910 | `solvarium-core::arcl` | `domain_of`, `skill_check`, `arcl_place`, `extract_features`, `weighted_order`, `detect_class` (`app/src/engine/` pure compute 100% ported) |
| 35 | `app/src/agent/costActuals.ts` | 19,099 | `solvarium-core::agent_cost_actuals` | `amount_of`, `cost_sheet`, `value_sheet`, `cost_changes`, `apply_cost_fix` |
| 36 | `app/src/agent/plannerChecks.ts` | 13,126 | `solvarium-core::agent_planner_checks` | `planner_review` |
| 37 | `app/src/agent/subMerge.ts` | 12,982 | `solvarium-core::agent_sub_merge` | `plan_sub_merge` |
| 38 | `app/src/agent/spiderAnswers.ts` | 12,878 | `solvarium-core::agent_spider_answers` | `drag_cal_label`, `answer_spider_query`, `spider_facts_head`, `spider_fact_line`, `spider_impact` |
| 39 | `app/src/agent/firstLook.ts` | 10,735 | `solvarium-core::agent_first_look` | `CATALOGUE`, `first_line`, `merge_usage`, `rank_questions`, `is_grounded` |
| 40 | `app/src/agent/fileRole.js` | 9,485 | `solvarium-core::agent_file_role` | `SCHEDULE_EXTS`, `SHEET_EXTS`, `ext_of`, `sheet_kind`, `text_table`, `file_role`, `refusal` |
| 41 | `app/src/agent/compareDrop.ts` | 9,064 | `solvarium-core::agent_compare_drop` | `DEFAULT_Q`, `compare_route`, `by_data_date` |
| 42 | `app/src/agent/update/periodUpdate.ts` | 8,619 | `solvarium-core::agent_period_update` | `NEAR_WD`, `cadence_dates`, `out_of_seq` |
| 43 | `app/src/agent/progressAttach.ts` | 8,570 | `solvarium-core::agent_progress_attach` | `serial_to_iso`, `cell_date`, `progress_from_grid` |
| 44 | `app/src/agent/docRisks.ts` | 8,149 | `solvarium-core::agent_doc_risks` | `doc_risks` |
| 45 | `app/src/agent/steps.ts` | 7,733 | `solvarium-core::agent_steps` | `CHAT_MODES`, `build_processing_steps`, `build_match_groups`, `format_elapsed`, `mode_reply` |
| 46 | `app/src/agent/jevEdit.ts` | 7,628 | `solvarium-core::agent_jev_edit` | `MIN_CONF`, `amount_of`, `expand_shorthand`, `candidate_activities` |
| 47 | `app/src/agent/builderScore.ts` | 5,683 | `solvarium-core::agent_builder_score` | `open_end_count`, `score_build` |
| 48 | `app/src/agent/systemOne.ts` | 3,644 | `solvarium-core::agent_system_one` | `choice_q`, `noul_q`, `system_one_request`, `http_error_message` |

### 3d. Wave 4 (Parity Swarm #50 — 19 Real Modules, 297,617 B + 12 Pure `.js` Shims Reclassified)

| # | JS/TS Source (Read-Only) | Bytes | Rust Crate & Module | Public Symbols |
| ---: | --- | ---: | --- | --- |
| 49 | `app/src/agent/namedActs.ts` | 1,111 | `solvarium-core::agent_named_acts` | `esc`, `contains_bounded_id`, `named_acts` |
| 50 | `app/src/agent/industryScheme.ts` | 1,673 | `solvarium-core::agent_industry_scheme` | `IndustryDcmaOverrides`, `industry_scheme` |
| 51 | `app/src/agent/checkReply.ts` | 2,159 | `solvarium-core::agent_check_reply` | `iso_of`, `check_reply` |
| 52 | `app/src/agent/skedyCompare.ts` | 4,765 | `solvarium-core::agent_skedy_compare` | `LEARNED_WEIGHTS`, `validate_compare_inputs`, `learned_order`, `rank_schedule_candidates` |
| 53 | `app/src/agent/scheduleApi.ts` | 7,967 | `solvarium-core::agent_schedule_api` | `CHAT_SCHEDULE_API`, `PLAN_KEYS`, `validate_change_set`, `validate_propose`, `validate_commit` |
| 54 | `app/src/agent/insights.ts` | 8,197 | `solvarium-core::agent_insights` | `INSIGHT_QUESTIONS`, `EXTRA_QUESTIONS`, `DEFAULT_PICK`, `OVERVIEW_PICK`, `wants_overview`, `has_agent_history`, `start_here_from_facts`, `assemble_insights` |
| 55 | `app/src/agent/skillEval.ts` | 11,858 | `solvarium-core::agent_skill_eval` | `fill_skill`, `check_case`, `compare_runs`, `suggest_edit`, `moved_cases` |
| 56 | `app/src/agent/progressFiles.ts` | 11,989 | `solvarium-core::agent_progress_files` | `dmy`, `with_ids`, `progress_lines`, `request_of` |
| 57 | `app/src/agent/contextRead.js` | 17,316 | `solvarium-core::agent_context_read` | `DOC_MAX_CHARS`, `date_of`, `doc_facts`, `eml_text`, `serial_to_iso`, `text_rows`, `add_days_iso`, `weekday_iso`, `working_days_after` |
| 58 | `app/src/agent/delayEvents.ts` | 17,370 | `solvarium-core::agent_delay_events` | `working_days_between`, `short_title`, `delay_candidates`, `is_logged`, `eot_pick`, `eot_need` |
| 59 | `app/src/agent/catalogue.ts` | 18,475 | `solvarium-core::agent_catalogue` | `is_feature_question`, `is_here`, `find_feature`, `unknown_features`, `drive_splits` |
| 60 | `app/src/agent/sources.ts` | 19,724 | `solvarium-core::agent_sources` | `scan_numeric_tokens`, `parse_sourced_num`, `tip_of`, `find_unknown_ids` |
| 61 | `app/src/agent/scheduleBuilder.js` | 20,701 | `solvarium-core::agent_schedule_builder` | `SCOPE`, `STEPS`, `DETAILS`, `detect_lang`, `start_builder`, `step_key`, `at_summary`, `answer_step`, `skip_step`, `edit_step`, `columns_for`, `start_of`, `workdays_of`, `trim_to_detail`, `parse_reply`, `loop_members`, `change_count` |
| 62 | `app/src/agent/answers.ts` | 20,942 | `solvarium-core::agent_answers` | `wants_finish`, `route_answer_core`, `source_line`, `with_source`, `too_few_versions`, `finish_extra`, `cp_change_text`, `variance_text`, `evm_ids` |
| 63 | `app/src/agent/workflow/explore.js` | 23,587 | `solvarium-core::agent_explore` | `SYNTHETIC_*`, `OT_PREMIUM`, `HOURS`, `kind_of`, `has_own_rates`, `ot_factor`, `gang_rate`, `compare_solutions`, `what_if_from_text` |
| 64 | `app/src/agent/simplePlaybooks.ts` | 23,662 | `solvarium-core::agent_simple_playbooks` | `SIMPLE_PLAYBOOKS`, `CADENCE_PLAYBOOKS`, `SDPM_VALUE_PLAYBOOKS`, `route_offline_playbook` |
| 65 | `app/src/agent/costControl.ts` | 26,448 | `solvarium-core::agent_cost_control` | `control_intent`, `money_in`, `parse_variation`, `eac_methods`, `month_label`, `cash_in_table` |
| 66 | `app/src/agent/controlAnswers.ts` | 28,586 | `solvarium-core::agent_control_answers` | `route_control`, `control_follow`, `parse_weights`, `too_few_text`, `most_moved_missing`, `decisions_slide_text`, `worst_kpi_text` |
| 67 | `app/src/agent/analysisLive.ts` | 31,087 | `solvarium-core::agent_analysis_live` | `register_edit`, `draft_fragnet`, `parse_progress_free_text`, `qsra_report` |

**Pure Pass-Through `.js` Shims Reclassified (12 files, 1,502 B — zero logic, `export * from './<name>.ts'`):**
- Reclassified to `ALREADY_PORTED_RUST` (7 files, 878 B): `brain.js`, `insights.js`, `keyOutputs.js`, `mentions.js`, `scheduleApi.js`, `skedyCompare.js`, `wording.js`.
- Reclassified to `UI_STATE_ADAPTER` (3 files, 375 B): `firstLookOn.js`, `memory/index.js`, `sessions.js`.
- Reclassified to `STATIC_DATA_TO_JSON` (2 files, 247 B): `presets.js`, `roster.js`.

### 3e. Wave 5 FINAL (Parity Swarm #52 — Final 6 Modules, 285,930 B -> 100.0% Pure Compute in Rust)

| # | JS/TS Source (Read-Only) | Bytes | Rust Crate & Module | Public Symbols |
| ---: | --- | ---: | --- | --- |
| 68 | `app/src/agent/workflow/scenarioRun.ts` | 13,535 | `solvarium-core::agent_scenario_run` | `near`, `edit_delay`, `score_turn`, `turn_rows`, `evaluate_impact_rows`, `evaluate_explore_checks`, `make_stage`, `build_scenario_run_result`, `validate_scenario_input` |
| 69 | `app/src/agent/workflow/plannerCadence.ts` | 24,251 | `solvarium-core::agent_planner_cadence` | `round2`, `iso_add`, `parse_daily_field_note`, `compute_lookahead_window`, `compute_spread_demand_14d`, `compute_monthly_cost_and_eva`, `validate_daily_input`, `validate_versions_input` |
| 70 | `app/src/agent/templates.ts` | 37,816 | `solvarium-core::agent_templates` | `CATEGORY_LABELS`, `ALL_TEMPLATES`, `all_template_ids`, `template_groups`, `classify_query` |
| 71 | `app/src/agent/claims.ts` | 43,762 | `solvarium-core::agent_claims` | `CLAIM_KEYS`, `claim_module`, `claim_route_tool`, `claim_route`, `horizon_of`, `sentences`, `clause_of`, `rate_in`, `cap_in`, `match_key`, `key_dates_from_doc`, `net_time`, `held_up`, `review_points`, `chronology` |
| 72 | `app/src/agent/analysisTools.ts` | 49,595 | `solvarium-core::agent_analysis_tools` | `RISK_RULES_ONLY`, `RISK_MODEL_KIND`, `RISK_MODEL_MAX`, `RISK_CATEGORIES`, `parity_of`, `with_record`, `pick_revisions`, `proposal_expired`, `analysis_lesson`, `earlier_runs`, `compare_earlier`, `check_risk_figures`, `parse_model_risks` |
| 73 | `app/src/agent/agent.js` | 116,971 | `solvarium-core::agent_core` | `CSTR_TYPES`, `EDIT_OPS`, `extract_mentions`, `parse_location_constraint`, `dedupe_chips`, `chips_to_filter`, `filter_is_empty`, `implies_every`, `coerce_filter`, `filter_activities`, `productivity_factor`, `parse_lag_intent`, `parse_duration_intent`, `parse_delay_intent`, `detect_intent`, `build_edits`, `apply_edits`, `split_hash_pills`, `compare_critical_path`, `driving_path`, `next_activity_id` |

## 4. Verification, Golden Lock & Benchmark Results

- **Rust Golden Lock Suite (`engine-rs/crates/solvarium-core/tests/golden_agent_engine_lock.rs`):** `77/77` PASS covering all 73 ported modules plus Wave 1–2, Wave 3, Wave 4, and Wave 5 malformed-input & multibyte UTF-8 zero-panic sweeps.
- **Cross-Language Parity (`node app/scripts/test-parity-rust-agent-engine.mjs`):** `79/79` exact structural matches (100% parity) against the read-only JS/TS reference implementations across all 73 ported modules (Waves 1–5 FINAL).
- **Compute Benchmark (23,700 ops = 300 × 79-case suite):** JS = `260.71 ms` | Rust (`agent_engine_parity_cli` release) = `120.78 ms` (**2.16× faster**).
- **Workspace Gates:** `cargo test --release` (full workspace) and `cargo clippy --release --all-targets -- -D warnings` verified green; `Cargo.lock` untouched (zero new external dependencies); zero edits to `app/src/*` or frozen files.

### 4b. Stage 2 Wave 3: `solvarium-wasm` Wiring, `agentWasmBridge.ts` & Static TS-to-JSON Extraction (Parity Swarm #54)

- **Branch:** `yravg/parity-rust-agent-wasm-wire` (branched from `origin/main` incl. PR #277).
- **WASM Exports (`engine-rs/crates/solvarium-wasm/src/agent.rs`, wired in `src/lib.rs`):** **117** zero-panic `#[wasm_bindgen]` exports (`77` module-level Wave 1–5 ops covering all 73 ported `solvarium-core` modules + `37` direct low-overhead caller functions + `3` dispatch/batch/benchmark entrypoints `agent_wasm_dispatch`, `agent_wasm_batch`, `agent_wasm_bench_batch`); `engine-rs/Cargo.lock` untouched (zero new crates).
- **Strict-TS Bridge (`app/src/engine/agentWasmBridge.ts`):** Respects `engineApi.enabled()` (`?engine=js` opt-out) via `engineApi.analysisRawCall`, returning `null` cleanly for deterministic JS fallback when WASM is unavailable or disabled; zero `@ts-ignore` / `@ts-expect-error`.
- **Wired Rust-First Callers (19 modules, JS fallbacks intact):**
  - `app/src/agent/` (12): `tiers.ts`, `knowledge/sanitize.ts`, `mentions.ts`, `shorthand.ts`, `analysisIntents.ts`, `plannerPolicy.ts`, `keyOutputs.ts`, `followUp.ts`, `fileRole.js`, `scheduleApi.ts`, `claims.ts`, `agent.js`.
  - `app/src/plugins/` (7): `manifest.js`, `scan.ts`, `viewTree.ts`, `engineRuleCore.ts`, `cmdRun.ts`, `commands.ts`, `devEditor.ts`.
- **Static TS Tables Extracted to Sibling `.json` (25 of 31 tables, `498,251 B` JSON extracted, `0` new `product-names.baseline.json` hits):**
  - Extracted (25): `answerExamples.json` (887 B), `intents.json` (1,326 B), `knowledge/info.json` (3,204 B), `knowledge/packs.json` (16,948 B), `presets.json` (2,635 B), `roster.json` (12,873 B), `templatePack.json` (39,480 B), `samples/builderBriefs.json` (10,082 B), `samples/offshoreScenarios.json` (62,642 B), `industry/{bridge,building,contracts,data-centre,mining,offshore-oil-gas,pipeline,power-plant,process-plant,rail,renewables,road,standards,turnaround}.json` (293,840 B across 14 files), `plugins/schema.json` (41,789 B), `plugins/storeModel.json` (1,545 B).
  - Skipped (6): `app/src/agent/industry/index.ts` (aggregator/helper module with no standalone static table), `app/src/agent/samples/modesSample.ts` (924 B mirror of existing `modes-sample.json`), `app/src/agent/memory/seed.ts` (preserves `test-agent-memory.mjs` layering invariant that `app/src/agent/memory/*` imports only sibling memory modules), and `app/src/agent/evalset{,.broad,.realworld}.ts` (eval harnesses containing runtime fixtures, callbacks, and `RegExp` matchers).
- **WASM Parity & Speedup (`node app/scripts/test-parity-rust-agent-wasm.mjs`):** `23/23` PASS (100% exact JS↔WASM parity across all wired callers, all 117 WASM exports, and all JSON-backed loaders); realistic 120-activity schedule policy + summary + NLP benchmark (`120 × 4` ops): **JS = `106.24 ms` | WASM = `47.32 ms` (2.25× faster)**.
- **Aside.app E2E (`1440×900` & `390×844` against built `vite preview`):** `F215`, `F217`, `F171`, `F172` verified with `0` page errors, `0` console errors, `0` overlaps, and `0` horizontal overflow (`scrollWidth === innerWidth`).

### 4c. Stage 2 Wave 6: Sync Node WASM Auto-Load & Duplicate JS Compute Retirement in `app/src/{agent,plugins}/*` (Parity Swarm #57)

- **Branch:** `yravg/parity-retire-js-agent-plugins` (branched from `origin/main` incl. PR #279 & PR #280; **0** `engine-rs/*` edits, **0** frozen/forbidden files touched).
- **Bridge (`app/src/engine/agentWasmBridge.ts`):** Wired into PR #279's sync Node WASM auto-load (`engineApi.isIoLoaded()`, `engineApi.loadNodeSync()`, `engineApi.load()`, `engineApi.ioRawCall()`) with `preloadAgentWasm()`, `requireAgentWasm()`, and `requireAgentWasmNullable()` — preserves `SOLV_ENGINE=js` / `?engine=js` opt-out guards in Node and safe browser pre-boot defaults while `solvarium_wasm_bg.wasm` finishes fetching.
- **Retired Duplicate JS Compute Bodies (`25` files, `789` net lines / `67,602` net bytes retired across `app/src/{agent,plugins}/*`):**
  - `app/src/agent/` (16 files, `350` net lines / `25,350` net bytes): `projectSummary.ts` (`-94L / -4,606B`), `mentions.ts` (`-63L / -3,751B`), `shorthand.ts` (`-58L / -5,344B`), `fileRole.js` (`-30L / -1,844B`), `knowledge/sanitize.ts` (`-27L / -1,710B`), `plannerPolicy.ts` (`-19L / -1,723B`), `tiers.ts` (`-13L / -1,475B`), `followUp.ts` (`-13L / -531B`), `keyOutputs.ts` (`-11L / -1,789B`), `checkReply.ts` (`-11L / -1,594B`), `docsBlock.ts` (`-10L / -2,166B`), `claims.ts` (`-3L / -63B`), `agent.js` (`-3L / -200B`, removed incomplete Rust `detect_intent` shortcut — see follow-ups below), `scheduleApi.ts` (`0L / -212B`, fixed `w.cs` response key so WASM executes), `analysisIntents.ts` (`+1L / -139B`), `namedActs.ts` (`+5L / +80B`).
  - `app/src/plugins/` (9 files, `439` net lines / `42,252` net bytes): `manifest.js` (`-225L / -20,249B`), `devEditor.ts` (`-62L / -4,783B`), `viewTree.ts` (`-48L / -6,078B`, fixed `w.normalizedView`/`normalizedResult`/`viewText` keys), `solverPluginContract.ts` (`-44L / -347B`), `scan.ts` (`-26L / -2,911B`), `cmdRun.ts` (`-15L / -1,405B`), `engineRuleCore.ts` (`-13L / -1,188B`), `policy.ts` (`-8L / -3,627B`), `commands.ts` (`+1L / +53B`).
- **Remaining Non-Retired Modules & Rust Follow-Ups Found During Verification:**
  - `app/src/agent/memory/*`: kept JS to preserve `test-agent-memory.mjs` layering invariant (memory modules may only import sibling `./*.ts` modules).
  - `app/src/plugins/shared/core.ts`: kept JS to preserve `test:plg-shared-runtime` app-neutral invariant (zero `engine` path references).
  - `app/src/agent/agent.js` (`detectIntent`): **RESOLVED in Wave 7 below** (Rust `agent_core::detect_intent` now passes all 37/37 rule-parser phrasings natively and JS intent-parsing body is retired).
  - `solvarium-core::plugin_scan::match_import_scripts`: **RESOLVED in Wave 7 below** (bounds-checked short-input slicing fixed in Rust; temporary JS padding guard removed from `app/src/plugins/scan.ts`).
- **Verification Gates:**
  - `node app/scripts/build-engine-wasm.mjs`: PASS
  - `cd engine-rs && cargo test --release -p solvarium-core --test golden_agent_engine_lock`: **77/77 PASS**
  - `node app/scripts/test-parity-rust-agent-wasm.mjs`: **15/15 PASS** (sync Node WASM auto-load, `SOLV_ENGINE=js` opt-out guard, WASM <-> native Rust `agent_engine_parity_cli`, malformed-input zero-panic, `43.24 ms` batch)
  - `node app/scripts/test-parity-rust-agent-engine.mjs`: **79/79 PASS** (retired WASM facades <-> native Rust `agent_engine_parity_cli`, 100% exact match)
  - Frontend gates (Node 24): `npm run typecheck` (`0` errors), `npm run test:ts-ratchet` (`248 <= 248`, `0 @ts-ignore`), `npm run test:design-tokens` (PASS), `npm run test:rules` (PASS), `npm run test:dead` (PASS), `node scripts/test-product-names.mjs` (PASS), `npm run build` (PASS).
  - Agent & plugin Node unit suites: `test-agent-roster`, `test-agent-memory`, `test-chat-mentions`, `test-agent-insights`, `test-agent-run`, `test-claims-chat`, `test-solvarium-plugin`, `test-skedy-plugin`, `test-pl3-agent`, `test-pl4-agent` all **100% PASS** (`test-agent` rule parser 37/37 PASS, 1 pre-existing unrelated `AgentTab` check; `test-solvamods` 121/122 PASS, 1 pre-existing `agentChat` line-cap check; `test-solver-plugins` pre-existing `.js` import drift).
  - Aside.app Playwright E2E (`1440×900` & `390×844` across `F215`, `F217`, `F171`, `F172` against built `vite preview`): `solvarium_wasm_bg.wasm` HTTP `200`, `0` page errors, `0` console errors, `0` overlaps, `0` horizontal overflow.

### 4d. Stage 2 Wave 7: Surfaced Rust Agent/Plugin Defect Fixes & Remaining JS Fallback Retirement (`yravg/parity-rust-defect-fixes-w7`, Parity Swarm #58)

- **Defect #1 RESOLVED (`solvarium-core::plugin_scan::match_import_scripts`):** Fixed slice-index panic on inputs `< 13` bytes (`if b.len() < needle.len() { return None; }`) and switched `line_at` to UTF-8-safe byte slicing, added `0..=20` & multibyte UTF-8 tests in `plugin_scan.rs` + `golden_agent_engine_lock.rs::golden_78_plugin_scan_short_and_malformed_inputs_lock`, and removed the temporary JS short-input padding guard in `app/src/plugins/scan.ts` (`-3 L / -81 B`).
- **Defect #2 RESOLVED (`solvarium-core::agent_core::detect_intent`):** Ported full `parse_plain_duration` (`LONGER`, `SHORTER`, `PCT_UP`, `PCT_DOWN`, `SET_TO`), strict required-unit parsing (`parse_f64_req_unit`), and remaining `parse_delay_intent` forms so all **37/37** rule-parser phrasings pass natively in Rust & WASM; locked all 37 cases in `golden_agent_engine_lock.rs::golden_79_agent_core_detect_intent_all_37_eval_phrasings_lock` and retired the duplicate JS `detectIntent`/`parseLagIntent`/`parseDurationIntent`/`parsePlainDuration`/`parseDelayIntent` regex body in `app/src/agent/agent.js` (`-66 L / -5,937 B`).
- **Net additional Agent/Plugin JS retired:** `-69 L / -6,018 B` (combined Wave 7 retirement across all 4 modules: **`-68 L / -6,373 B`**).
- **Verification Gates:**
  - `cd engine-rs && cargo test --release` (full workspace, incl. `golden_agent_engine_lock` **79/79 PASS**) & `cargo clippy --release --all-targets -- -D warnings` (`0` warnings)
  - `node app/scripts/build-engine-wasm.mjs`: PASS
  - `node app/scripts/test-parity-rust-agent-wasm.mjs`: **17/17 PASS** (`53.40 ms` batch, incl. Wave 7 short-input scan + all 37 `detectIntent` phrasings)
  - `node app/scripts/test-parity-rust-agent-engine.mjs`: **79/79 PASS** (`4.48x` native Rust speedup)
  - `10/10` agent/plugin unit suites (`test-agent-roster`, `test-agent-memory`, `test-chat-mentions`, `test-agent-insights`, `test-agent-run`, `test-claims-chat`, `test-solvarium-plugin`, `test-skedy-plugin`, `test-pl3-agent`, `test-pl4-agent`) **100% PASS** + `test-agent.mjs` rule parser **`37/37` PASS via Rust/WASM** + `test-whatif-review.mjs` **70/70 PASS**.
  - Node 24 frontend gates: `npm run typecheck` (`0` errors), `npm run test:ts-ratchet` (`248 <= 248`, `0 @ts-ignore`), `npm run test:design-tokens` (PASS), `npm run test:rules` (PASS), `npm run test:dead` (`0` dead exports), `node scripts/test-product-names.mjs` (PASS), `npm run build` (PASS).
  - Aside.app Playwright E2E (`1440×900` & `390×844` on `F217` & `F171` against built `vite preview`): `.wasm` HTTP `200`, `0` page errors, `0` console errors, `0` overlaps, `0` horizontal overflow (`1440<=1440`, `390<=390`).

### 4e. Stage 2 Wave 10: Complete Retirement of Remaining Duplicate JS Compute (`yravg/parity-retire-js-agent-state-engine`, Parity Swarm #61)

- **Branch:** `yravg/parity-retire-js-agent-state-engine` (branched from `origin/main` at `2ad9346f6`; `Cargo.lock` untouched, zero new Cargo crates, zero `.js` -> `.ts` renames).
- **Direct WASM Dispatcher (`engine-rs/crates/solvarium-wasm/src/agent.rs`):** Added `handle_direct(op, fn, payload)` at the top of `handle()` so all newly retired facades invoke `solvarium-core` functions directly over `agentWasmBridge.ts` while leaving existing parity-harness arms and `bench_handle()` 100% unchanged.
- **Retired Duplicate JS Compute Bodies (`48` files, `-1,429` net lines / `-139,138` net bytes retired across `app/src/{agent,engine,plugins,state}/*`):**
  - `app/src/agent/*` (38 files, `-932 L / -95,461 B`): `agent.js` (`-85L / -3,468B`, remaining `agent_core` functions), `contextRead.js` (`-85L / -9,146B`), `plannerChecks.ts` (`-81L / -7,247B`), `claims.ts` (`-74L / -9,099B`, remaining `agent_claims` functions), `progressAttach.ts` (`-62L / -4,969B`), `delayEvents.ts` (`-59L / -5,749B`), `workflow/plannerCadence.ts` (`-54L / -2,211B`), `analysisTools.ts` (`-43L / -3,941B`), `brain.ts` (`-43L / -3,557B`), `wording.ts` (`-43L / -2,469B`), `skillEval.ts` (`-40L / -4,096B`), `builderScore.ts` (`-34L / -2,142B`), `docRisks.ts` (`-32L / -3,561B`), `scheduleBuilder.js` (`-32L / -1,858B`), `workflow/explore.js` (`-29L / -3,998B`), `subMerge.ts` (`-24L / -3,485B`), `controlAnswers.ts` (`-22L / -1,998B`), `catalogue.ts` (`-19L / -1,632B`), `spiderAnswers.ts` (`-16L / -2,997B`), `workflow/exploreDeep.ts` (`-16L / -2,333B`), `templates.ts` (`-16L / -2,026B`), `costControl.ts` (`-14L / -2,324B`), `progressFiles.ts` (`-9L / -1,507B`), `skedyCompare.ts` (`-8L / -1,791B`), `costActuals.ts` (`-8L / -1,475B`), `systemOne.ts` (`-8L / -505B`), `workflow/scenarioRun.ts` (`-7L / -405B`), `simplePlaybooks.ts` (`-6L / -970B`), `steps.ts` (`-4L / -457B`), `analysisLive.ts` (`-3L / -1,157B`), `firstLook.ts` (`-2L / -259B`), `jevEdit.ts` (`-1L / -1,011B`), `update/periodUpdate.ts` (`+1L / -441B`), `industryScheme.ts` (`+2L / -701B`), `insights.ts` (`+2L / -780B`), `sources.ts` (`+11L / -71B`), `answers.ts` (`+14L / -177B`), `compareDrop.ts` (`+17L / +547B`).
  - `app/src/engine/*` (3 files, `-124 L / -9,584 B`): `arcl.ts` (`-74L / -4,730B`), `validate.ts` (`-44L / -4,397B`), `resourceDemand.ts` (`-6L / -457B`).
  - `app/src/plugins/*` (6 files, `-384 L / -34,429 B`): `makeMod.ts` (`-152L / -14,339B`), `wasmRule.ts` (`-110L / -6,974B`), `rulePoints.ts` (`-106L / -11,660B`), `extEdits.ts` (`-8L / -772B`), `devEditor.ts` (`-5L / -192B`, removed obsolete short-input padding guard), `guard.ts` (`-3L / -487B`).
  - `app/src/state/*` (1 file): `viewUrl.ts` (`+11L / +336B`, sync Node WASM routing + safe browser pre-boot fallback).
- **Cumulative Stage 2 Retirement (Waves 6 + 7 + 10):** `73` module retirements, **`-2,287` net lines / `-212,758` net bytes (`212.8 KB`)** retired across `app/src/{agent,engine,plugins,state}/*` (keeping `app/src/agent/memory/*` and `app/src/plugins/shared/core.ts` intact per architectural invariants).
- **Surgical Rust Parity Fixes Locked in `golden_agent_engine_lock.rs::golden_80_wave10_agent_parity_regression_fixes_lock`:**
  - `agent_context_read.rs`: inline `[page N]` parsing, document-order clause sorting, sentence splitting for obligations/events/periods, `"of <date>"` period anchoring, and MIME multipart `.eml` parsing.
  - `agent_delay_events.rs`: date-range working-day extraction (`range_in`) and sentence-starter truncation in `short_title`.
  - `agent_explore.rs`: resource initials matching (`"heavy lift vessel"` -> `HLV`), `<res> [crews] <n1> to <n2>`, and `rate/price/cost of/for <res> <num>`.
  - `agent_cost_control.rs`: `"how much ... spend"` cashflow intent, `"committed"`/`"commitment"` (excluding `"commit the changes"`), and `"on/to <target>"` extraction in `parse_variation`.
  - `agent_control_answers.rs`: dashboard edit exclusions (`"make"`, `" as a "`, `" to a(n) "`, `"banana"`) and discipline-prefixed first step in `parse_weights`.
  - `agent_progress_files.rs`: written-date normalization (`"5 July 2024"` -> `"05/07/2024"`) via `doc_facts`.
  - `agent_analysis_tools.rs`: exact `ANALYSIS_INTENTS` module names (`"Assurance · DCMA"`, `"Assurance · Logic guards"`) and numeric epoch-ms `when` handling in `compare_earlier`.
  - `agent_sources.rs`: UTF-16 code-unit `at`/`len` offsets and optional `HH:MM` date-time spans (`02/01/24 17:00`).
- **Verification Gates:**
  - `node app/scripts/build-engine-wasm.mjs`: PASS
  - `cd engine-rs && cargo test --release && cargo clippy --release --all-targets -- -D warnings`: full workspace PASS (`golden_agent_engine_lock` **80/80 PASS**), `0` clippy warnings.
  - `node app/scripts/test-parity-rust-agent-wasm.mjs`: **19/19 PASS** (`41.02 ms` batch, covering all newly retired engine/state/plugin/agent facades).
  - `node app/scripts/test-parity-rust-agent-engine.mjs`: **79/79 PASS** (`7.76x` native Rust speedup).
  - Node unit suites: `test-arcl`, `test-engine-guards`, `test-plg-engine` (73/73), `test-plg-guard` (59/59), `test-plg-wasm-rule` (27/27), `test-plg-ext-edits` (31/31), `test-plg-devtools` (66/66), `test:plg-shared-runtime` (18/18), `test-agent-spider` (64/64), `test-cost-actuals` (47/47), `test-first-look`, `test-jev-scope`, `test-progress-attach`, `test-builder-accuracy`, `test-skedy-offshore`, `test-skedy-updates`, `test-skedy-explore` (77/77), `test-skedy-compare`, `test-agent-insights`, `test-skilllab` (76/76), `test-answers`, `test-progress-sources` (122/122), `test-catalogue`, `test-schedule-builder`, `test-delay-events` (55/55), `test-cost-control` (78/78), `test-control-kpis` (301/301), `test-claims-chat`, `test-files-chat`, `test-whatif-review`, `test-pl3-agent`, `test-pl4-agent`, `test-agent-run`, `test-agent-roster` (155/155), `test-agent-memory`, `test-chat-mentions` (19/19), `test-solvarium-plugin` (18/18), `test-skedy-plugin`, plus `test-agent.mjs` rule parser **37/37 PASS** (0 regressions; only 1 pre-existing `AgentTab` check).
  - Frontend gates (Node 24): `npm run typecheck` (`0` errors), `npm run test:ts-ratchet` (`248 <= 248`, `0 @ts-ignore`), `npm run test:design-tokens` (PASS), `npm run test:rules` (PASS), `npm run test:dead` (PASS), `node scripts/test-product-names.mjs` (PASS), `npm run build` (PASS).
  - Aside.app Playwright E2E (`1440×900` & `390×844` across `F215`, `F217`, `F171`, `F172` + `?r=217` reload restore against built `vite preview`): `solvarium_wasm_bg.wasm` HTTP `200`, `0` page errors, `0` console errors, `0` horizontal overflow.

## 5. Remaining Backlog Summary & Stage 2 Checklist

- **Remaining `PURE_COMPUTE_TO_PORT`:** **`0` files / `0` B (`100.0%` of pure compute across all 491 files is now in Rust!)** (`app/src/agent/` = 0; `app/src/state/` = 0; `app/src/plugins/` = 0; `app/src/engine/` = 0; `server/` = 0).
- **`STATIC_DATA_TO_JSON` Breakdown (`189` files, `11,261,222 B` / `11.26 MB`):**

| File Extension | Files | Bytes | Status / Action |
| --- | ---: | ---: | --- |
| `.jpg` | 52 | 10,709,214 | Already static binary assets (`app/src/agent/training/_frames/`) — keep as static files |
| `.sql` | 61 | 74,943 | Already static SQL migrations/schemas (`server/`) — keep as static SQL |
| `.md` | 25 | 56,611 | Already static Markdown docs/knowledge packs — keep as static Markdown |
| `.html` | 1 | 28,865 | Already static HTML asset — keep as static HTML |
| `.json` | 15 | 19,013 | Already JSON (`plannerWeights.json`, fixtures, manifests) — no migration needed |
| `.ts` | 31 | 372,081 | Static TS tables (industry packs, evalsets, `templatePack.ts`, `roster.ts`, `presets.ts`, `intents.ts`) — optional JSON extraction in Stage 2 |
| `.js` | 4 | 495 | Pure ESM shims (`presets.js`, `roster.js`, `industry/contracts.js`, `industry/index.js`) — retire alongside `.ts` data extraction |
| **Total** | **189** | **11,261,222** | **154 already-static assets (10.89 MB) + 35 TS/JS data tables (372.6 KB)** |

### Stage 2: WASM-Wiring & JS-Retirement Checklist
1. **Export WASM bindings (`solvarium-wasm`):** Expose JSON-in/JSON-out `#[wasm_bindgen]` wrappers for Waves 1–5 `solvarium-core::agent_*` & `plugin_*` modules (zero new crates, reuse `serde_json`).
2. **Create `app/src/engine/agentWasmBridge.ts`:** Route calls to `solvarium-wasm` with deterministic JS fallback and `SOLV_WASM_OFF` opt-out flag (matching `engineApi` / `ioWasmBridge.ts` contract).
3. **Wire UI adapters (`UI_STATE_ADAPTER`):** Point `app/src/agent/*App.ts`, `*Chat.ts`, and `app/src/plugins/*` callers at `agentWasmBridge.ts`.
4. **Extract optional static TS data (`31` `.ts` + `4` `.js`):** Move pure data tables (`industry/*.ts`, `evalset*.ts`, `templatePack.ts`, `roster.ts`) to `.json` fixtures loaded by both Rust & UI.
5. **Retire JS compute bodies:** Keep `app/scripts/test-parity-rust-agent-engine.mjs` green during transition, then slim retired JS compute files to thin WASM bridge shims or delete once CI parity + UI E2E gates pass.

## 6. Complete Per-File Audit Matrix (491 Files)

| File | Bytes | Category | Rust Symbol / Classification Rationale |
| --- | ---: | --- | --- |
| `app/src/agent/CLAUDE.md` | 2,347 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/agent/agent.js` | 116,971 | `ALREADY_PORTED_RUST` | solvarium-core::agent_core::{CSTR_TYPES, EDIT_OPS, extract_mentions, parse_location_constraint, dedupe_chips, chips_to_filter, filter_is_empty, implies_every, coerce_filter, filter_activities, productivity_factor, parse_lag_intent, parse_duration_intent, parse_delay_intent, detect_intent, build_edits, apply_edits, split_hash_pills, compare_critical_path, driving_path, next_activity_id} *(ported in Swarm #52)* |
| `app/src/agent/agentCards.ts` | 3,182 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/analysisIntents.ts` | 6,153 | `ALREADY_PORTED_RUST` | solvarium-core::agent_intents::{ANALYSIS_PRESETS, detect_analysis_intent, preset_question} *(ported in Swarm #46)* |
| `app/src/agent/analysisLive.ts` | 31,087 | `ALREADY_PORTED_RUST` | solvarium-core::agent_analysis_live::{register_edit, draft_fragnet, parse_progress_free_text, qsra_report} *(ported in Swarm #50)* |
| `app/src/agent/analysisTools.ts` | 49,595 | `ALREADY_PORTED_RUST` | solvarium-core::agent_analysis_tools::{RISK_RULES_ONLY, RISK_MODEL_KIND, RISK_MODEL_MAX, RISK_CATEGORIES, parity_of, with_record, pick_revisions, proposal_expired, analysis_lesson, earlier_runs, compare_earlier, check_risk_figures, parse_model_risks} *(ported in Swarm #52)* |
| `app/src/agent/answerExamples.ts` | 2,365 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/answers.ts` | 20,942 | `ALREADY_PORTED_RUST` | solvarium-core::agent_answers::{wants_finish, route_answer_core, source_line, with_source, too_few_versions, finish_extra, cp_change_text, variance_text, evm_ids} *(ported in Swarm #50)* |
| `app/src/agent/answersApp.ts` | 28,505 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/autoApply.ts` | 4,296 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/brain.js` | 122 | `ALREADY_PORTED_RUST` | Pure pass-through ESM shim (`export * from './brain.ts'`; target ported in Swarm #46) |
| `app/src/agent/brain.ts` | 7,644 | `ALREADY_PORTED_RUST` | solvarium-core::agent_brain::{chip_node_ids, build_brain, local_graph, refs_for, scope_lessons} *(ported in Swarm #46)* |
| `app/src/agent/builderScore.ts` | 5,683 | `ALREADY_PORTED_RUST` | solvarium-core::agent_builder_score::{open_end_count, score_build} *(ported in Swarm #47)* |
| `app/src/agent/catalogue.ts` | 18,475 | `ALREADY_PORTED_RUST` | solvarium-core::agent_catalogue::{is_feature_question, is_here, find_feature, unknown_features, drive_splits} *(ported in Swarm #50)* |
| `app/src/agent/catalogueApp.ts` | 4,557 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/checkReply.ts` | 2,159 | `ALREADY_PORTED_RUST` | solvarium-core::agent_check_reply::{iso_of, check_reply} *(ported in Swarm #50)* |
| `app/src/agent/claims.ts` | 43,762 | `ALREADY_PORTED_RUST` | solvarium-core::agent_claims::{CLAIM_KEYS, claim_module, claim_route_tool, claim_route, horizon_of, sentences, clause_of, rate_in, cap_in, match_key, key_dates_from_doc, net_time, held_up, review_points, chronology} *(ported in Swarm #52)* |
| `app/src/agent/claimsApp.ts` | 41,393 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/compareDrop.ts` | 9,064 | `ALREADY_PORTED_RUST` | solvarium-core::agent_compare_drop::{DEFAULT_Q, compare_route, by_data_date} *(ported in Swarm #47)* |
| `app/src/agent/contextAnswer.ts` | 24,927 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/contextRead.js` | 17,316 | `ALREADY_PORTED_RUST` | solvarium-core::agent_context_read::{DOC_MAX_CHARS, date_of, doc_facts, eml_text, serial_to_iso, text_rows, add_days_iso, weekday_iso, working_days_after} *(ported in Swarm #50)* |
| `app/src/agent/controlAnswers.ts` | 28,586 | `ALREADY_PORTED_RUST` | solvarium-core::agent_control_answers::{route_control, control_follow, parse_weights, too_few_text, most_moved_missing, decisions_slide_text, worst_kpi_text} *(ported in Swarm #50)* |
| `app/src/agent/controlChat.ts` | 19,706 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/costActuals.ts` | 19,099 | `ALREADY_PORTED_RUST` | solvarium-core::agent_cost_actuals::{amount_of, cost_sheet, value_sheet, cost_changes, apply_cost_fix} *(ported in Swarm #47)* |
| `app/src/agent/costChat.ts` | 8,827 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/costControl.ts` | 26,448 | `ALREADY_PORTED_RUST` | solvarium-core::agent_cost_control::{control_intent, money_in, parse_variation, eac_methods, month_label, cash_in_table} *(ported in Swarm #50)* |
| `app/src/agent/costControlChat.ts` | 30,218 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/dashApp.ts` | 8,364 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/dashChat.ts` | 32,720 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/dcma.js` | 15,374 | `ALREADY_PORTED_RUST` | solvarium-fuse::dcma / solvarium-mcp::schedule::dcma_health |
| `app/src/agent/delayEvents.ts` | 17,370 | `ALREADY_PORTED_RUST` | solvarium-core::agent_delay_events::{working_days_between, short_title, delay_candidates, is_logged, eot_pick, eot_need} *(ported in Swarm #50)* |
| `app/src/agent/docRisks.ts` | 8,149 | `ALREADY_PORTED_RUST` | solvarium-core::agent_doc_risks::doc_risks *(ported in Swarm #47)* |
| `app/src/agent/docsBlock.ts` | 3,335 | `ALREADY_PORTED_RUST` | solvarium-core::agent_docs_block::{DOCS_MAX_CHARS, refs_note, docs_block} *(ported in Swarm #46)* |
| `app/src/agent/draftChat.ts` | 16,523 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/evalset.broad.ts` | 20,500 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/evalset.realworld.ts` | 13,006 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/evalset.ts` | 23,101 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/fileRole.js` | 9,485 | `ALREADY_PORTED_RUST` | solvarium-core::agent_file_role::{SCHEDULE_EXTS, SHEET_EXTS, ext_of, sheet_kind, text_table, file_role, refusal} *(ported in Swarm #47)* |
| `app/src/agent/filesApp.ts` | 15,588 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/filesChat.ts` | 16,532 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/firstLook.ts` | 10,735 | `ALREADY_PORTED_RUST` | solvarium-core::agent_first_look::{CATALOGUE, first_line, merge_usage, rank_questions, is_grounded} *(ported in Swarm #47)* |
| `app/src/agent/firstLookOn.js` | 128 | `UI_STATE_ADAPTER` | Pure pass-through ESM shim (`export * from './firstLookOn.ts'`; target is UI_STATE_ADAPTER) |
| `app/src/agent/firstLookOn.ts` | 3,119 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/followUp.ts` | 1,484 | `ALREADY_PORTED_RUST` | solvarium-core::agent_follow_up::{last_answer_key, carry_route, answer_key} *(ported in Swarm #46)* |
| `app/src/agent/forensicApp.ts` | 40,373 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/forensicChat.ts` | 21,567 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/fuseDcma.ts` | 1,944 | `ALREADY_PORTED_RUST` | solvarium-fuse::dcma |
| `app/src/agent/industry/bridge.ts` | 11,730 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/industry/building.ts` | 11,465 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/industry/contracts.js` | 126 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/industry/contracts.ts` | 13,678 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/industry/data-centre.ts` | 12,263 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/industry/index.js` | 122 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/industry/index.ts` | 1,919 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/industry/mining.ts` | 10,605 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/industry/offshore-oil-gas.ts` | 14,482 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/industry/pipeline.ts` | 11,965 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/industry/power-plant.ts` | 10,555 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/industry/process-plant.ts` | 10,667 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/industry/rail.ts` | 9,513 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/industry/renewables.ts` | 12,234 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/industry/road.ts` | 11,443 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/industry/standards.ts` | 11,900 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/industry/turnaround.ts` | 10,123 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/industryScheme.ts` | 1,673 | `ALREADY_PORTED_RUST` | solvarium-core::agent_industry_scheme::{IndustryDcmaOverrides, industry_scheme} *(ported in Swarm #50)* |
| `app/src/agent/insights.js` | 125 | `ALREADY_PORTED_RUST` | Pure pass-through ESM shim (`export * from './insights.ts'`; target ported in Swarm #50) |
| `app/src/agent/insights.ts` | 8,197 | `ALREADY_PORTED_RUST` | solvarium-core::agent_insights::{INSIGHT_QUESTIONS, EXTRA_QUESTIONS, DEFAULT_PICK, OVERVIEW_PICK, wants_overview, has_agent_history, start_here_from_facts, assemble_insights} *(ported in Swarm #50)* |
| `app/src/agent/intents.ts` | 4,952 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/jevEdit.ts` | 7,628 | `ALREADY_PORTED_RUST` | solvarium-core::agent_jev_edit::{MIN_CONF, amount_of, expand_shorthand, candidate_activities} *(ported in Swarm #47)* |
| `app/src/agent/kbChat.ts` | 3,201 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/keyOutputs.js` | 127 | `ALREADY_PORTED_RUST` | Pure pass-through ESM shim (`export * from './keyOutputs.ts'`; target ported in Swarm #46) |
| `app/src/agent/keyOutputs.ts` | 2,393 | `ALREADY_PORTED_RUST` | solvarium-core::agent_key_outputs::{csv_cell, key_outputs} *(ported in Swarm #46)* |
| `app/src/agent/knowledge/deltek-acumen-bot.md` | 3,716 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/agent/knowledge/info.ts` | 3,104 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/knowledge/packs.ts` | 17,067 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/knowledge/plan-schedule-bot.md` | 5,765 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/agent/knowledge/sanitize.ts` | 1,963 | `ALREADY_PORTED_RUST` | solvarium-core::agent_sanitize (re-exported solvarium-mcp::sanitize)::{find_violations, sanitize} *(ported in Swarm #44)* |
| `app/src/agent/knowledge/spider-project-bot.md` | 4,117 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/agent/knowledge/timecostcurve.md` | 3,063 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/agent/liveTrain.ts` | 8,672 | `NODE_TEST_ORACLE_ONLY` | Offline Node/FS training harness & version ratchet runner |
| `app/src/agent/lookaheadChat.ts` | 2,410 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/memory/index.js` | 122 | `UI_STATE_ADAPTER` | Pure pass-through ESM shim (`export * from './index.ts'`; target is UI_STATE_ADAPTER) |
| `app/src/agent/memory/index.ts` | 1,516 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/memory/recall.ts` | 11,717 | `ALREADY_PORTED_RUST` | solvarium-core::memory_recall::{keep_score, derive, view, MemoryIndex, with_score, memory_line, memory_refs, apply_rerank} *(ported in Swarm #44)* |
| `app/src/agent/memory/seed.ts` | 18,582 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/memory/similarity.ts` | 10,754 | `ALREADY_PORTED_RUST` | solvarium-core::memory_similarity::{tokenize, guess_op, project_class, class_key, class_sim, gain_of} *(ported in Swarm #44)* |
| `app/src/agent/memory/store.ts` | 14,580 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/memoryChat.ts` | 2,581 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/mentions.js` | 125 | `ALREADY_PORTED_RUST` | Pure pass-through ESM shim (`export * from './mentions.ts'`; target ported in Swarm #44) |
| `app/src/agent/mentions.ts` | 5,527 | `ALREADY_PORTED_RUST` | solvarium-core::agent_mentions::{pill_text, parse_segments, trailing_query, apply_pick, at_text, at_query, apply_at_pick, split_at_mentions, agent_mentions, strip_agent_mentions} *(ported in Swarm #44)* |
| `app/src/agent/modelLogin.ts` | 2,957 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/models.js` | 47,660 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/namedActs.ts` | 1,111 | `ALREADY_PORTED_RUST` | solvarium-core::agent_named_acts::{esc, contains_bounded_id, named_acts} *(ported in Swarm #50)* |
| `app/src/agent/pageAgent.ts` | 29,230 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/peopleApp.ts` | 10,941 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/peopleChat.ts` | 26,688 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/planApp.ts` | 38,448 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/planChat.ts` | 31,816 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/plannerChecks.ts` | 13,126 | `ALREADY_PORTED_RUST` | solvarium-core::agent_planner_checks::planner_review *(ported in Swarm #47)* |
| `app/src/agent/plannerPolicy.ts` | 2,655 | `ALREADY_PORTED_RUST` | solvarium-core::planner_policy::next_review *(ported in Swarm #46)* |
| `app/src/agent/plannerWeights.json` | 1,697 | `STATIC_DATA_TO_JSON` | Static JSON data/weights/manifest fixture |
| `app/src/agent/presets.js` | 124 | `STATIC_DATA_TO_JSON` | Pure pass-through ESM shim (`export * from './presets.ts'`; target is STATIC_DATA_TO_JSON) |
| `app/src/agent/presets.ts` | 3,896 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/progressApp.ts` | 6,015 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/progressAttach.ts` | 8,570 | `ALREADY_PORTED_RUST` | solvarium-core::agent_progress_attach::{serial_to_iso, cell_date, progress_from_grid} *(ported in Swarm #47)* |
| `app/src/agent/progressChat.ts` | 33,815 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/progressFiles.ts` | 11,989 | `ALREADY_PORTED_RUST` | solvarium-core::agent_progress_files::{dmy, with_ids, progress_lines, request_of} *(ported in Swarm #50)* |
| `app/src/agent/projectSummary.ts` | 6,135 | `ALREADY_PORTED_RUST` | solvarium-core::agent_summary::{build_project_summary, infer_soft_codes, detect_parade_patterns, detect_interfaces} *(ported in Swarm #46)* |
| `app/src/agent/replySpeed.ts` | 1,062 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/riskChat.ts` | 13,106 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/roster.js` | 123 | `STATIC_DATA_TO_JSON` | Pure pass-through ESM shim (`export * from './roster.ts'`; target is STATIC_DATA_TO_JSON) |
| `app/src/agent/roster.ts` | 8,863 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/rosterChat.ts` | 9,979 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/samples/builderBriefs.ts` | 6,745 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/samples/modes-sample.json` | 627 | `STATIC_DATA_TO_JSON` | Static JSON data/weights/manifest fixture |
| `app/src/agent/samples/modesSample.ts` | 924 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/samples/offshoreScenarios.ts` | 20,803 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/scheduleApi.js` | 128 | `ALREADY_PORTED_RUST` | Pure pass-through ESM shim (`export * from './scheduleApi.ts'`; target ported in Swarm #50) |
| `app/src/agent/scheduleApi.ts` | 7,967 | `ALREADY_PORTED_RUST` | solvarium-core::agent_schedule_api::{CHAT_SCHEDULE_API, PLAN_KEYS, validate_change_set, validate_propose, validate_commit} *(ported in Swarm #50)* |
| `app/src/agent/scheduleBuilder.js` | 20,701 | `ALREADY_PORTED_RUST` | solvarium-core::agent_schedule_builder::{SCOPE, STEPS, DETAILS, detect_lang, start_builder, step_key, at_summary, answer_step, skip_step, edit_step, columns_for, start_of, workdays_of, trim_to_detail, parse_reply, loop_members, change_count} *(ported in Swarm #50)* |
| `app/src/agent/sessions.js` | 125 | `UI_STATE_ADAPTER` | Pure pass-through ESM shim (`export * from './sessions.ts'`; target is UI_STATE_ADAPTER) |
| `app/src/agent/sessions.ts` | 8,366 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/shorthand.ts` | 6,291 | `ALREADY_PORTED_RUST` | solvarium-core::agent_shorthand::{expand_shorthand, phrase_scope} *(ported in Swarm #46)* |
| `app/src/agent/simplePlaybooks.ts` | 23,662 | `ALREADY_PORTED_RUST` | solvarium-core::agent_simple_playbooks::{SIMPLE_PLAYBOOKS, CADENCE_PLAYBOOKS, SDPM_VALUE_PLAYBOOKS, route_offline_playbook} *(ported in Swarm #50)* |
| `app/src/agent/skedyCompare.js` | 129 | `ALREADY_PORTED_RUST` | Pure pass-through ESM shim (`export * from './skedyCompare.ts'`; target ported in Swarm #50) |
| `app/src/agent/skedyCompare.ts` | 4,765 | `ALREADY_PORTED_RUST` | solvarium-core::agent_skedy_compare::{LEARNED_WEIGHTS, validate_compare_inputs, learned_order, rank_schedule_candidates} *(ported in Swarm #50)* |
| `app/src/agent/skillEval.ts` | 11,858 | `ALREADY_PORTED_RUST` | solvarium-core::agent_skill_eval::{fill_skill, check_case, compare_runs, suggest_edit, moved_cases} *(ported in Swarm #50)* |
| `app/src/agent/skillLab.ts` | 24,799 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/sources.ts` | 19,724 | `ALREADY_PORTED_RUST` | solvarium-core::agent_sources::{scan_numeric_tokens, parse_sourced_num, tip_of, find_unknown_ids} *(ported in Swarm #50)* |
| `app/src/agent/spiderAnswers.ts` | 12,878 | `ALREADY_PORTED_RUST` | solvarium-core::agent_spider_answers::{drag_cal_label, answer_spider_query, spider_facts_head, spider_fact_line, spider_impact} *(ported in Swarm #47)* |
| `app/src/agent/steps.ts` | 7,733 | `ALREADY_PORTED_RUST` | solvarium-core::agent_steps::{CHAT_MODES, build_processing_steps, build_match_groups, format_elapsed, mode_reply} *(ported in Swarm #47)* |
| `app/src/agent/subMerge.ts` | 12,982 | `ALREADY_PORTED_RUST` | solvarium-core::agent_sub_merge::plan_sub_merge *(ported in Swarm #47)* |
| `app/src/agent/systemOne.ts` | 3,644 | `ALREADY_PORTED_RUST` | solvarium-core::agent_system_one::{choice_q, noul_q, system_one_request, http_error_message} *(ported in Swarm #47)* |
| `app/src/agent/templatePack.ts` | 17,245 | `STATIC_DATA_TO_JSON` | Static industry pack, catalog, evalset, seed, or prompt template table |
| `app/src/agent/templates.ts` | 37,816 | `ALREADY_PORTED_RUST` | solvarium-core::agent_templates::{CATEGORY_LABELS, ALL_TEMPLATES, all_template_ids, template_groups, classify_query} *(ported in Swarm #52)* |
| `app/src/agent/tiers.ts` | 2,801 | `ALREADY_PORTED_RUST` | solvarium-core::agent_tiers (re-exported solvarium-mcp::tiers)::{tier_of, tier_rank, caller_max, tool_gate} *(ported in Swarm #44)* |
| `app/src/agent/trainMeta.ts` | 785 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/training/CAPABILITIES.md` | 6,272 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/agent/training/LEARNED_v1.0001.md` | 1,411 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/agent/training/LEARNED_v1.0002.md` | 1,336 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/agent/training/LEARNED_v1.0005.md` | 965 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/agent/training/LEARNED_v1.0007.md` | 1,593 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/agent/training/LEARNED_v1.0008.md` | 1,681 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/agent/training/LEARNED_v1.0009.md` | 1,114 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/agent/training/_frames/Bulk_Edit_mp4_f0.jpg` | 197,409 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/Bulk_Edit_mp4_f1.jpg` | 208,303 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/Bulk_Edit_mp4_f2.jpg` | 240,090 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/Bulk_Edit_mp4_f3.jpg` | 225,467 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/automate_agentic_reporting_mp4_f0.jpg` | 123,777 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/automate_agentic_reporting_mp4_f1.jpg` | 122,433 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/automate_agentic_reporting_mp4_f2.jpg` | 208,893 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/automate_agentic_reporting_mp4_f3.jpg` | 242,617 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/chat1_adminautomation_mp4_f0.jpg` | 25,479 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/chat1_adminautomation_mp4_f1.jpg` | 36,999 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/chat1_adminautomation_mp4_f2.jpg` | 47,951 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/chat1_adminautomation_mp4_f3.jpg` | 67,286 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/chat2_adminautomation_mp4_f0.jpg` | 25,812 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/chat2_adminautomation_mp4_f1.jpg` | 39,951 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/chat2_adminautomation_mp4_f2.jpg` | 43,615 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/chat2_adminautomation_mp4_f3.jpg` | 83,937 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/chat3_adminautomation_mp4_f0.jpg` | 26,889 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/chat3_adminautomation_mp4_f1.jpg` | 49,430 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/chat3_adminautomation_mp4_f2.jpg` | 51,489 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/chat3_adminautomation_mp4_f3.jpg` | 108,478 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/heroBanner_admintautomation_mp4_f0.jpg` | 246,286 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/heroBanner_admintautomation_mp4_f1.jpg` | 253,538 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/heroBanner_admintautomation_mp4_f2.jpg` | 275,011 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/heroBanner_admintautomation_mp4_f3.jpg` | 255,367 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/mainVideo2_covering_every_scheduling_task_mp4_f0.jpg` | 327,850 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/mainVideo2_covering_every_scheduling_task_mp4_f1.jpg` | 326,072 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/mainVideo2_covering_every_scheduling_task_mp4_f2.jpg` | 180,404 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/mainVideo2_covering_every_scheduling_task_mp4_f3.jpg` | 364,720 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/mainVideo2_timeimpactassessment_mp4_f0.jpg` | 327,850 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/mainVideo2_timeimpactassessment_mp4_f1.jpg` | 326,072 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/mainVideo2_timeimpactassessment_mp4_f2.jpg` | 180,404 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/mainVideo2_timeimpactassessment_mp4_f3.jpg` | 364,720 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/mainVideo_grounded_in_your_project_data_mp4_f0.jpg` | 254,167 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/mainVideo_grounded_in_your_project_data_mp4_f1.jpg` | 266,339 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/mainVideo_grounded_in_your_project_data_mp4_f2.jpg` | 270,939 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/mainVideo_grounded_in_your_project_data_mp4_f3.jpg` | 284,797 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/mainVideo_scheduling_compression_mp4_f0.jpg` | 254,167 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/mainVideo_scheduling_compression_mp4_f1.jpg` | 266,339 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/mainVideo_scheduling_compression_mp4_f2.jpg` | 270,939 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/mainVideo_scheduling_compression_mp4_f3.jpg` | 284,797 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/newScenario_crewscenario_from_single_prompt_mp4_f0.jpg` | 199,592 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/newScenario_crewscenario_from_single_prompt_mp4_f1.jpg` | 206,508 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/newScenario_crewscenario_from_single_prompt_mp4_f2.jpg` | 210,615 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/newScenario_crewscenario_from_single_prompt_mp4_f3.jpg` | 246,668 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/see-planlab-demo_1__AI_Coworkers_for_project_scheduling_mp4_f0.jpg` | 155,887 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/see-planlab-demo_1__AI_Coworkers_for_project_scheduling_mp4_f1.jpg` | 308,899 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/see-planlab-demo_1__AI_Coworkers_for_project_scheduling_mp4_f2.jpg` | 293,720 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/see-planlab-demo_1__AI_Coworkers_for_project_scheduling_mp4_f3.jpg` | 285,868 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/see-planlab-demo_mp4_f0.jpg` | 155,887 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/see-planlab-demo_mp4_f1.jpg` | 308,899 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/see-planlab-demo_mp4_f2.jpg` | 293,720 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/_frames/see-planlab-demo_mp4_f3.jpg` | 285,868 | `STATIC_DATA_TO_JSON` | Static training frame image asset |
| `app/src/agent/training/patterns/ASSURANCE.md` | 393 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/agent/training/patterns/BULK_EDIT.md` | 671 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/agent/training/patterns/DIAGNOSE.md` | 883 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/agent/training/patterns/HERO_BANNER_v1.0002.md` | 3,131 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/agent/training/patterns/REPORTING.md` | 274 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/agent/training/patterns/SCHEDULING_AGENTS_REF.md` | 2,079 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/agent/training/patterns/STRUCTURAL_BULK.md` | 430 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/agent/training/patterns/TIA.md` | 346 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/agent/training/patterns/WORDING.md` | 2,101 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/agent/turn.ts` | 1,266 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/update/periodUpdate.ts` | 8,619 | `ALREADY_PORTED_RUST` | solvarium-core::agent_period_update::{NEAR_WD, cadence_dates, out_of_seq} *(ported in Swarm #47)* |
| `app/src/agent/versions/holdout-baseline.json` | 983 | `STATIC_DATA_TO_JSON` | Static JSON data/weights/manifest fixture |
| `app/src/agent/versions/manifest.json` | 2,464 | `STATIC_DATA_TO_JSON` | Static JSON data/weights/manifest fixture |
| `app/src/agent/versions/ratchet.json` | 436 | `STATIC_DATA_TO_JSON` | Static JSON data/weights/manifest fixture |
| `app/src/agent/versions/v1.0001/log.json` | 990 | `STATIC_DATA_TO_JSON` | Static JSON data/weights/manifest fixture |
| `app/src/agent/versions/v1.0002/log.json` | 992 | `STATIC_DATA_TO_JSON` | Static JSON data/weights/manifest fixture |
| `app/src/agent/versions/v1.0003/log.json` | 847 | `STATIC_DATA_TO_JSON` | Static JSON data/weights/manifest fixture |
| `app/src/agent/versions/v1.0004/log.json` | 866 | `STATIC_DATA_TO_JSON` | Static JSON data/weights/manifest fixture |
| `app/src/agent/versions/v1.0005/log.json` | 930 | `STATIC_DATA_TO_JSON` | Static JSON data/weights/manifest fixture |
| `app/src/agent/versions/v1.0006/log.json` | 941 | `STATIC_DATA_TO_JSON` | Static JSON data/weights/manifest fixture |
| `app/src/agent/versions/v1.0007/log.json` | 1,400 | `STATIC_DATA_TO_JSON` | Static JSON data/weights/manifest fixture |
| `app/src/agent/versions/v1.0008/log.json` | 1,490 | `STATIC_DATA_TO_JSON` | Static JSON data/weights/manifest fixture |
| `app/src/agent/versions/v1.0009/log.json` | 1,379 | `STATIC_DATA_TO_JSON` | Static JSON data/weights/manifest fixture |
| `app/src/agent/wording.js` | 124 | `ALREADY_PORTED_RUST` | Pure pass-through ESM shim (`export * from './wording.ts'`; target ported in Swarm #46) |
| `app/src/agent/wording.ts` | 6,478 | `ALREADY_PORTED_RUST` | solvarium-core::agent_wording::{scenario_name_from, accept_into, estimated_impact_line, greeting_text, edits_proposed_line, edits_accepted_line, diagnose_driving_wording, compress_intro, compress_reduce_line, code_identified, bulk_find_name, bulk_increase_pct, reduce_pct_line, add_multi_prereq_wording, add_multi_zone_wording} *(ported in Swarm #46)* |
| `app/src/agent/workflow/explore.js` | 23,587 | `ALREADY_PORTED_RUST` | solvarium-core::agent_explore::{SYNTHETIC_*, OT_PREMIUM, HOURS, kind_of, has_own_rates, ot_factor, gang_rate, compare_solutions, what_if_from_text} *(ported in Swarm #50)* |
| `app/src/agent/workflow/exploreDeep.ts` | 4,175 | `ALREADY_PORTED_RUST` | solvarium-core::explore_deep::{LAB, NOMINAL, MAX_CREW, CONGESTION, MIN_DUR, GANG_RATE_DAY, crew_dur, crewable, add_gangs, with_crews, crew_usage, peak_crews, crew_hist} *(ported in Swarm #46)* |
| `app/src/agent/workflow/plannerCadence.ts` | 24,251 | `ALREADY_PORTED_RUST` | solvarium-core::agent_planner_cadence::{round2, iso_add, parse_daily_field_note, compute_lookahead_window, compute_spread_demand_14d, compute_monthly_cost_and_eva, validate_daily_input, validate_versions_input} *(ported in Swarm #52)* |
| `app/src/agent/workflow/scenarioEditor.ts` | 12,776 | `UI_STATE_ADAPTER` | Chat/app orchestration, storage, model client, or UI turn adapter |
| `app/src/agent/workflow/scenarioRun.ts` | 13,535 | `ALREADY_PORTED_RUST` | solvarium-core::agent_scenario_run::{near, edit_delay, score_turn, turn_rows, evaluate_impact_rows, evaluate_explore_checks, make_stage, build_scenario_run_result, validate_scenario_input} *(ported in Swarm #52)* |
| `app/src/plugins/README.md` | 5,287 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/plugins/agentTools.ts` | 6,887 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/assets.ts` | 21,707 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/boot.ts` | 7,557 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/bridge.ts` | 7,401 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/buildAI.ts` | 9,336 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/cmdRun.ts` | 4,765 | `ALREADY_PORTED_RUST` | solvarium-core::plugin_cmd_diff (re-exported solvarium-mcp::cmd_diff)::diff_project *(ported in Swarm #46)* |
| `app/src/plugins/commands.ts` | 6,091 | `ALREADY_PORTED_RUST` | solvarium-core::plugin_commands (re-exported solvarium-mcp::commands)::{canon_hotkey, command_id, command_descriptors, placed_at, placement_label} *(ported in Swarm #46)* |
| `app/src/plugins/devEditor.ts` | 8,575 | `ALREADY_PORTED_RUST` | solvarium-core::plugin_dev_editor (re-exported solvarium-mcp::dev_editor)::{mode_of, highlight, lint} *(ported in Swarm #47)* |
| `app/src/plugins/devtools.ts` | 17,146 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/engineHost.ts` | 4,974 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/engineList.js` | 5,093 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/engineRule.worker.js` | 297 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/engineRuleCore.ts` | 6,909 | `ALREADY_PORTED_RUST` | solvarium-core::plugin_engine_rule (re-exported solvarium-mcp::engine_rule)::{BLOCKED, scan_rule_code, SeededRng, seeded_rng_seq} *(ported in Swarm #46)* |
| `app/src/plugins/engineRules.ts` | 9,619 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/extBoot.js` | 1,070 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/extEdits.ts` | 8,860 | `ALREADY_PORTED_RUST` | solvarium-core::plugin_ext_edits (re-exported solvarium-mcp::ext_edits)::{EXT_FIELDS, ext_change, apply_ext} *(ported in Swarm #47)* |
| `app/src/plugins/guard.ts` | 12,292 | `ALREADY_PORTED_RUST` | solvarium-core::plugin_guard (re-exported solvarium-mcp::guard)::{default_limits, fits, tier_of_call, ids_of, RateLimiter, check_call} *(ported in Swarm #47)* |
| `app/src/plugins/hooks.ts` | 12,290 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/host.ts` | 34,631 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/jsCommand.ts` | 3,827 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/localRegistry.ts` | 6,688 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/makeMod.ts` | 17,458 | `ALREADY_PORTED_RUST` | solvarium-core::plugin_make_mod (re-exported solvarium-mcp::make_mod)::{TEMPLATES, METRICS, FILTERS, READ_SCOPES, wants_make_mod, coerce_plan, plan_from_text, plan_from_model, draft_of, files_of, check_draft, preview_of} *(ported in Swarm #47)* |
| `app/src/plugins/makeModChat.ts` | 2,222 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/manifest.js` | 24,992 | `ALREADY_PORTED_RUST` | solvarium-core::plugin_manifest (re-exported solvarium-mcp::manifest)::{parse_manifest, validate_manifest, is_key, is_semver, semver_cmp, scope_tier, path_error} *(ported in Swarm #44)* |
| `app/src/plugins/mcp.ts` | 9,132 | `ALREADY_PORTED_RUST` | solvarium-mcp::{protocol, tools, safety, resources} |
| `app/src/plugins/mcpRelay.ts` | 5,234 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/modHost.ts` | 4,318 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/modsCore.ts` | 6,729 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/orgStore.ts` | 6,160 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/policy.ts` | 7,405 | `ALREADY_PORTED_RUST` | solvarium-core::plugin_policy (re-exported solvarium-mcp::policy)::{normalize_policy, killed_by, refusal, trust_of, effective_manifest, allows, licence_permits_fork} *(ported in Swarm #44)* |
| `app/src/plugins/rulePoints.ts` | 16,892 | `ALREADY_PORTED_RUST` | solvarium-core::plugin_rule_points (re-exported solvarium-mcp::rule_points)::{POINTS, schedule_input, input_of, check_output, order_of, check_rows, field_values, duration_proposal, risk_summary, risk_config, cost_rollup, rank_strategies, export_file_of} *(ported in Swarm #46)* |
| `app/src/plugins/runtime.ts` | 8,990 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/scan.ts` | 4,135 | `ALREADY_PORTED_RUST` | solvarium-core::plugin_scan (re-exported solvarium-mcp::scan)::scan_package *(ported in Swarm #44)* |
| `app/src/plugins/schema.ts` | 35,226 | `STATIC_DATA_TO_JSON` | Static plugin API method schema / store category table |
| `app/src/plugins/sdk/sol.js` | 5,491 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/shared/README.md` | 2,373 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `app/src/plugins/shared/adapters/milestone.ts` | 1,647 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/shared/adapters/solvarium.ts` | 891 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/shared/core.ts` | 5,354 | `ALREADY_PORTED_RUST` | solvarium-core::plugin_shared_core (re-exported solvarium-mcp::shared_core)::{CORE_ERRORS, scopes_of, validate_core, check_runtime_call} *(ported in Swarm #46)* |
| `app/src/plugins/solverPluginClient.ts` | 21,443 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/solverPluginContract.ts` | 5,881 | `ALREADY_PORTED_RUST` | solvarium-core::solver_contract::{is_external_solver_plugin, compare_schedules_parity, solver_contract_info, validate_solver_request} *(ported in Swarm #44)* |
| `app/src/plugins/solx.ts` | 3,087 | `ALREADY_PORTED_RUST` | solvarium-core::safe_zip::{safe_unzip, zip_write} |
| `app/src/plugins/storeModel.ts` | 11,160 | `STATIC_DATA_TO_JSON` | Static plugin API method schema / store category table |
| `app/src/plugins/storePublic.ts` | 5,970 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/testKit.ts` | 13,326 | `NODE_TEST_ORACLE_ONLY` | Plugin test harness stub & extension test runner |
| `app/src/plugins/viewTree.ts` | 8,144 | `ALREADY_PORTED_RUST` | solvarium-core::plugin_view_tree (re-exported solvarium-mcp::view_tree)::{normalize_view, normalize_result, view_text} *(ported in Swarm #44)* |
| `app/src/plugins/wasmRule.ts` | 9,544 | `ALREADY_PORTED_RUST` | solvarium-core::plugin_wasm_rule (re-exported solvarium-mcp::wasm_rule)::{DEFAULT_FUEL, MAX_PAGES, wasm_hash, instrument} *(ported in Swarm #47)* |
| `app/src/plugins/webmcp.ts` | 4,133 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/plugins/webmcpSwitch.ts` | 2,241 | `UI_STATE_ADAPTER` | Browser plugin runtime, iframe/worker bridge, IDB/localStorage registry, or UI adapter |
| `app/src/state/agent.ts` | 34,784 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/agentChat.ts` | 32,568 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/agentChatTurns.ts` | 45,434 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/agentTurnsLoader.ts` | 614 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/agentTurnsPreload.node.ts` | 233 | `NODE_TEST_ORACLE_ONLY` | Node test preload shim for agent chat turns |
| `app/src/state/agentTurnsPreload.web.ts` | 367 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/commit.ts` | 8,658 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/dashboard.ts` | 26,369 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/dataTab.ts` | 15,064 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/didUpdate.ts` | 6,680 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/dragLab.ts` | 15,091 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/ganttEdit.ts` | 23,499 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/ganttLayouts.ts` | 27,691 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/ganttMotion.ts` | 6,947 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/ganttView.js` | 62,511 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/ganttViewHelpers.ts` | 8,775 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/history.ts` | 23,192 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/how.ts` | 18,952 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/io.js` | 45,153 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/logicRepair.ts` | 4,243 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/mixin.ts` | 523 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/p6Dates.ts` | 5,042 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/projects.js` | 32,546 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/scenarios.ts` | 21,503 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/schedule.ts` | 35,884 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/scriptHookActions.ts` | 4,367 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/selfTestTiming.ts` | 1,348 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/settings.ts` | 14,380 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/shared.ts` | 2,384 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/signalsView.ts` | 1,633 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/simple.ts` | 7,067 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/spider.ts` | 45,539 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/team.ts` | 11,130 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/validView.ts` | 12,469 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/viewUrl.ts` | 13,180 | `ALREADY_PORTED_RUST` | solvarium-core::view_url::{TABS, hash_name, resolve_tab} *(ported in Swarm #46)* |
| `app/src/state/whyView.ts` | 5,917 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/workspace.ts` | 9,254 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/state/wsWindows.ts` | 26,635 | `UI_STATE_ADAPTER` | App state store actions / UI controller / browser storage glue |
| `app/src/engine/analysisWasmBridge.ts` | 117,907 | `UI_STATE_ADAPTER` | WASM/JS runtime dispatch bridge & browser adapter |
| `app/src/engine/arcl.ts` | 32,910 | `ALREADY_PORTED_RUST` | solvarium-core::arcl::{domain_of, skill_check, arcl_place, extract_features, weighted_order, detect_class} *(ported in Swarm #47)* |
| `app/src/engine/engine.js` | 115,724 | `ALREADY_PORTED_RUST` | solvarium-core::{Mulberry32, Calendar}, solvarium-cpm::solve_cpm, solvarium-airl::airl, solvarium-opt::optimize |
| `app/src/engine/engineApi.js` | 64,639 | `UI_STATE_ADAPTER` | WASM/JS runtime dispatch bridge & browser adapter |
| `app/src/engine/posHeap.ts` | 975 | `ALREADY_PORTED_RUST` | std::collections::BinaryHeap / solvarium-cpm & solvarium-airl priority queues |
| `app/src/engine/rcpspRl.js` | 22,941 | `ALREADY_PORTED_RUST` | solvarium-rcpsp::solve_rcpsp |
| `app/src/engine/resourceDemand.ts` | 3,987 | `ALREADY_PORTED_RUST` | solvarium-core::resource_demand::has_resource_demand *(ported in Swarm #44)* |
| `app/src/engine/slvBench.ts` | 7,528 | `NODE_TEST_ORACLE_ONLY` | JS reference scale benchmark oracle for WASM comparison |
| `app/src/engine/validate.ts` | 8,692 | `ALREADY_PORTED_RUST` | solvarium-core::validate::{validate_project, find_cycle, cycle_message, issue_text, issue_lines, new_issues} *(ported in Swarm #44)* |
| `server/CLAUDE.md` | 2,912 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `server/account.mjs` | 8,484 | `ALREADY_PORTED_RUST` | solvarium-server::account |
| `server/ai.mjs` | 9,484 | `ALREADY_PORTED_RUST` | solvarium-server::routes::ai |
| `server/audit.mjs` | 5,774 | `ALREADY_PORTED_RUST` | solvarium-server::audit |
| `server/auth.mjs` | 24,273 | `ALREADY_PORTED_RUST` | solvarium-server::auth |
| `server/backup.mjs` | 13,156 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/backupCrypt.mjs` | 3,003 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/billing.mjs` | 6,055 | `ALREADY_PORTED_RUST` | solvarium-server::billing |
| `server/billing/common.mjs` | 1,999 | `ALREADY_PORTED_RUST` | solvarium-server::billing |
| `server/billing/meta.mjs` | 1,407 | `ALREADY_PORTED_RUST` | solvarium-server::billing |
| `server/billing/paddle.mjs` | 7,598 | `ALREADY_PORTED_RUST` | solvarium-server::billing |
| `server/billing/providers.mjs` | 4,229 | `ALREADY_PORTED_RUST` | solvarium-server::billing |
| `server/billing/routes.mjs` | 6,541 | `ALREADY_PORTED_RUST` | solvarium-server::billing |
| `server/billing/xendit.mjs` | 9,411 | `ALREADY_PORTED_RUST` | solvarium-server::billing |
| `server/bridge/SKILL.md` | 2,351 | `STATIC_DATA_TO_JSON` | Static markdown knowledge/training/doc asset |
| `server/bridge/catalog.mjs` | 14,891 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/bridge/changesApply.mjs` | 7,000 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/bridge/client.mjs` | 4,704 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/bridge/confirm.mjs` | 2,560 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/bridge/connectCli.mjs` | 3,523 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/bridge/console.html` | 28,865 | `STATIC_DATA_TO_JSON` | Static HTML console asset |
| `server/bridge/console.mjs` | 3,919 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/bridge/core.mjs` | 11,957 | `ALREADY_PORTED_RUST` | solvarium-bridge |
| `server/bridge/cpa.mjs` | 2,567 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/bridge/dash.mjs` | 3,975 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/bridge/extensions.mjs` | 11,943 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/bridge/goldens.mjs` | 2,619 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/bridge/http.mjs` | 12,493 | `ALREADY_PORTED_RUST` | solvarium-server::bridge |
| `server/bridge/index.mjs` | 1,354 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/bridge/mcp.mjs` | 15,924 | `ALREADY_PORTED_RUST` | solvarium-mcp::protocol + solvarium-server::bridge |
| `server/bridge/oauth.mjs` | 15,796 | `ALREADY_PORTED_RUST` | solvarium-server::bridge_oauth |
| `server/bridge/offshore.mjs` | 4,480 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/bridge/p6CrudTools.mjs` | 44,929 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/bridge/plan.mjs` | 14,371 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/bridge/playbooks.mjs` | 25,450 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/bridge/registry.json` | 2,971 | `STATIC_DATA_TO_JSON` | Static JSON data/weights/manifest fixture |
| `server/bridge/scenarios.mjs` | 18,489 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/bridge/schedgen.mjs` | 15,350 | `ALREADY_PORTED_RUST` | solvarium-schedgen |
| `server/bridge/shellMap.mjs` | 70,390 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/bridge/slvAnalysisExport.mjs` | 21,044 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/bridge/slvCrudDicts.mjs` | 40,935 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/bridge/slvCrudEntities.mjs` | 60,548 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/bridge/slvEnvelope.mjs` | 9,702 | `ALREADY_PORTED_RUST` | solvarium-core::{slv_ir, source_envelope} |
| `server/bridge/solv.mjs` | 11,771 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/bridge/stdio.mjs` | 1,440 | `ALREADY_PORTED_RUST` | solvarium-mcp::main |
| `server/bridge/tools.mjs` | 47,754 | `ALREADY_PORTED_RUST` | solvarium-bridge + solvarium-mcp::tools |
| `server/bridge/value.mjs` | 19,124 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/challenge.mjs` | 5,600 | `ALREADY_PORTED_RUST` | solvarium-server::challenge |
| `server/chat/attach.mjs` | 13,736 | `ALREADY_PORTED_RUST` | solvarium-server::routes::attach |
| `server/chat/catalogue.mjs` | 3,677 | `ALREADY_PORTED_RUST` | solvarium-server::routes::chat |
| `server/chat/context.mjs` | 6,070 | `ALREADY_PORTED_RUST` | solvarium-server::routes::chat |
| `server/chat/ledger.mjs` | 8,766 | `ALREADY_PORTED_RUST` | solvarium-server::routes::chat |
| `server/chat/limits.mjs` | 3,953 | `ALREADY_PORTED_RUST` | solvarium-server::routes::chat |
| `server/chat/routes.mjs` | 24,220 | `ALREADY_PORTED_RUST` | solvarium-server::routes::chat |
| `server/chat/sandboxPay.mjs` | 7,503 | `ALREADY_PORTED_RUST` | solvarium-server::routes::chat |
| `server/chat/topup.mjs` | 8,875 | `ALREADY_PORTED_RUST` | solvarium-server::routes::chat |
| `server/chat/upstream.mjs` | 6,601 | `ALREADY_PORTED_RUST` | solvarium-server::routes::chat |
| `server/cli/routes.mjs` | 660 | `ALREADY_PORTED_RUST` | solvarium-server::routes::localonly |
| `server/clientLink.mjs` | 3,979 | `ALREADY_PORTED_RUST` | solvarium-server::routes::clientlink |
| `server/collab.mjs` | 15,743 | `ALREADY_PORTED_RUST` | solvarium-server::collab |
| `server/community.mjs` | 46,305 | `ALREADY_PORTED_RUST` | solvarium-server::community |
| `server/connectors.mjs` | 17,549 | `ALREADY_PORTED_RUST` | solvarium-server::connectors |
| `server/createAccounts.mjs` | 1,327 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/db/index.mjs` | 3,495 | `ALREADY_PORTED_RUST` | solvarium-server::db |
| `server/db/migrate.mjs` | 2,599 | `ALREADY_PORTED_RUST` | solvarium-server::migrate |
| `server/db/migrations/001-plans.pg.sql` | 3,156 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/001-plans.sql` | 2,874 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/002-users.sql` | 1,410 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/003-ai.sql` | 586 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/004-records.sql` | 875 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/005-billing.sql` | 1,254 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/006-account-audit.pg.sql` | 832 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/006-account-audit.sql` | 921 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/007-usage.sql` | 889 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/008-records-benchmark.pg.sql` | 316 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/008-records-benchmark.sql` | 806 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/009-records-setting.pg.sql` | 361 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/009-records-setting.sql` | 898 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/010-plan-audit-tier.sql` | 430 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/011-audit-log.pg.sql` | 1,667 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/011-audit-log.sql` | 1,777 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/012-billing-provider-currency.sql` | 303 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/013-api-tokens.pg.sql` | 779 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/013-api-tokens.sql` | 624 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/014-sso.sql` | 857 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/015-collab.pg.sql` | 1,444 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/015-collab.sql` | 1,316 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/016-alert-inbox.pg.sql` | 803 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/016-alert-inbox.sql` | 647 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/017-webhooks.pg.sql` | 772 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/017-webhooks.sql` | 619 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/018-subdomain.sql` | 319 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/019-trial.sql` | 342 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/020-trigger-events.pg.sql` | 489 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/020-trigger-events.sql` | 794 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/021-approver-role.pg.sql` | 464 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/021-approver-role.sql` | 1,369 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/022-community.pg.sql` | 4,576 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/022-community.sql` | 4,383 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/023-extensions.sql` | 1,998 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/024-community-attach.sql` | 378 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/030-public-store.pg.sql` | 2,483 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/030-public-store.sql` | 2,370 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/031-connectors.sql` | 871 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/032-challenge.sql` | 703 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/033-project-access.sql` | 833 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/034-login-codes.sql` | 449 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/035-password-resets.sql` | 373 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/036-signin-tickets.sql` | 334 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/037-community-emoji.pg.sql` | 358 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/037-community-emoji.sql` | 743 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/038-plus-tier.sql` | 592 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/039-admin-member.sql` | 347 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/040-project-folders.sql` | 650 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/041-support-access.sql` | 488 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/042-chat.pg.sql` | 4,212 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/042-chat.sql` | 4,177 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/043-chat-sandbox.sql` | 481 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/044-teamchat.sql` | 5,595 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/045-feedback.sql` | 1,054 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/046-people-access.sql` | 1,624 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/047-skills.sql` | 729 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/048-access-log-password.sql` | 1,094 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/049-shared-access.sql` | 990 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/050-review-links.sql` | 707 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/migrations/051-client-links.sql` | 358 | `STATIC_DATA_TO_JSON` | SQL schema migration asset (shared with solvarium-server/migrations) |
| `server/db/postgres.mjs` | 4,723 | `ALREADY_PORTED_RUST` | solvarium-server::db |
| `server/db/sqlite.mjs` | 2,438 | `ALREADY_PORTED_RUST` | solvarium-server::db |
| `server/demoUsers.mjs` | 2,123 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/egress.mjs` | 11,721 | `ALREADY_PORTED_RUST` | solvarium-server::egress |
| `server/engine.mjs` | 2,812 | `ALREADY_PORTED_RUST` | solvarium-server::routes::engine |
| `server/extensions.mjs` | 27,375 | `ALREADY_PORTED_RUST` | solvarium-server::routes::extensions |
| `server/feedback.mjs` | 12,536 | `ALREADY_PORTED_RUST` | solvarium-server::feedback |
| `server/folders.mjs` | 9,229 | `ALREADY_PORTED_RUST` | solvarium-server::routes::folders |
| `server/guard.mjs` | 7,882 | `ALREADY_PORTED_RUST` | solvarium-server::guard |
| `server/hardening.mjs` | 8,074 | `ALREADY_PORTED_RUST` | solvarium-server::hardening |
| `server/inbound.mjs` | 4,144 | `ALREADY_PORTED_RUST` | solvarium-server::inbound |
| `server/inboundAlert.mjs` | 2,670 | `ALREADY_PORTED_RUST` | solvarium-server::inbound |
| `server/index.mjs` | 31,379 | `ALREADY_PORTED_RUST` | solvarium-server::{main, routes, handlers} |
| `server/licence.mjs` | 1,786 | `ALREADY_PORTED_RUST` | solvarium-server::licence |
| `server/linkSnap.mjs` | 2,764 | `ALREADY_PORTED_RUST` | solvarium-server::routes::linksnap |
| `server/mail.mjs` | 2,186 | `ALREADY_PORTED_RUST` | solvarium-server::mail |
| `server/mcp.mjs` | 4,310 | `ALREADY_PORTED_RUST` | solvarium-server::routes::mcp |
| `server/operator.mjs` | 8,882 | `ALREADY_PORTED_RUST` | solvarium-server::ops |
| `server/pageAgent.mjs` | 1,741 | `ALREADY_PORTED_RUST` | solvarium-server::routes::pageagent |
| `server/passwordRule.mjs` | 1,130 | `ALREADY_PORTED_RUST` | solvarium-server::auth |
| `server/pdf.mjs` | 7,194 | `ALREADY_PORTED_RUST` | solvarium-server::routes::pdf |
| `server/peopleAccess.mjs` | 21,459 | `ALREADY_PORTED_RUST` | solvarium-server::people |
| `server/plans.mjs` | 14,751 | `ALREADY_PORTED_RUST` | solvarium-server::plans |
| `server/publicApi.mjs` | 12,542 | `ALREADY_PORTED_RUST` | solvarium-server::publicapi |
| `server/publicStore.mjs` | 21,215 | `ALREADY_PORTED_RUST` | solvarium-server::routes::publicstore |
| `server/records.mjs` | 22,355 | `ALREADY_PORTED_RUST` | solvarium-server::routes::records |
| `server/releases.mjs` | 3,534 | `ALREADY_PORTED_RUST` | solvarium-server::releases |
| `server/reviewLinks.mjs` | 5,292 | `ALREADY_PORTED_RUST` | solvarium-server::routes::reviewlinks |
| `server/sandbox.mjs` | 3,510 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/sandboxRunner.mjs` | 3,493 | `NODE_TEST_ORACLE_ONLY` | Node reference server/bridge CLI or test oracle helper |
| `server/scripts.mjs` | 5,900 | `ALREADY_PORTED_RUST` | solvarium-server::routes::scripts |
| `server/share.mjs` | 2,732 | `ALREADY_PORTED_RUST` | solvarium-server::routes::share |
| `server/sharedAccess.mjs` | 17,824 | `ALREADY_PORTED_RUST` | solvarium-server::shared_access |
| `server/signin-ticket.mjs` | 7,564 | `ALREADY_PORTED_RUST` | solvarium-server::auth |
| `server/skills.mjs` | 7,324 | `ALREADY_PORTED_RUST` | solvarium-server::routes::skills |
| `server/spiderDispatch.mjs` | 17,490 | `ALREADY_PORTED_RUST` | solvarium-server::routes::spider |
| `server/spiderManager.mjs` | 6,907 | `ALREADY_PORTED_RUST` | solvarium-server::routes::spider |
| `server/sso.mjs` | 14,086 | `ALREADY_PORTED_RUST` | solvarium-server::sso |
| `server/tenantHost.mjs` | 3,249 | `ALREADY_PORTED_RUST` | solvarium-server::routes::tenanthost |
| `server/transport.mjs` | 13,634 | `ALREADY_PORTED_RUST` | solvarium-server::routes::transport |
| `server/triggers.mjs` | 5,073 | `ALREADY_PORTED_RUST` | solvarium-server::triggers |
| `server/usage.mjs` | 8,824 | `ALREADY_PORTED_RUST` | solvarium-server::usage |
