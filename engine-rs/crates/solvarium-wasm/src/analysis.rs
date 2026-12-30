//! WASM bindings for `solvarium-analysis`: DCMA 14-point, seeded Monte Carlo risk & drivers,
//! Earned Value Analysis, Forensics diff/TIA, and schedule feasibility/KPI verification.

use serde::Deserialize;
use serde_json::json;
use solvarium_analysis::forensics::{
    AsBuiltRequest, WindowAttributionRequest, as_planned_vs_as_built, window_attribution,
};
use solvarium_analysis::{
    AnalysisProject, CollapsedRequest, CorrGroupInput, CrashCurveRequest, DcmaThresholds,
    DiffRequest, DragRequest, EvaRequest, FloatDiagRequest, ForensicRevision, IntegrityRequest,
    MeasuredMileRequest, MinCutRequest, RiskRequest, TiaRequest, VerifyRequest,
    acumen_histogram_typed, acumen_summary_typed, alice_autoparam_modes_typed,
    alice_check_group_typed, alice_cost_report_typed, alice_crews_bounds_typed,
    alice_formula_eval_rpn_typed, alice_formula_range_typed, alice_hours_to_days_batch_typed,
    alice_operations_batch_typed, alice_ratedur_batch_typed, alice_resource_level_typed,
    alice_round_up_days_batch_typed, alice_spanning_forest_typed, alice_whatif_cap_validate_typed,
    alice_whatif_compare_batch_typed, alice_zones_grid_typed, aon_pack_lanes_typed,
    baseline_evm_typed, cd_driving_path_typed, cd_edate_batch_typed, cd_from_ntp_typed,
    cd_key_dates_typed, cd_ntp_chain_typed, cd_register_batch_typed, cd_risk_eot_tracker_typed,
    cd_risk_ld_exposure_typed, cd_risk_pdates_typed, cd_seasonal_inside_typed,
    cd_source_spread_typed, cd_time_to_cd_typed, check_matrix, compute_collapsed, compute_drag,
    compute_float_diag, contract_exposure_typed, cost_histogram_typed, cost_summary_typed,
    cost_tornado_events_typed, cpm_kernel_solve_batch_typed, crash_curve, cumulative_plan_typed,
    dcma14_eval_typed, detect_shape_typed, diff_revisions, dsv_actual_curve_typed,
    dsv_breakdowns_typed, dsv_charter_period_typed, dsv_charter_table_typed, dsv_day_check_typed,
    dsv_derive_log_typed, dsv_forecast_curve_typed, dsv_lift_check_typed, dsv_planned_curve_typed,
    dsv_punch_summary_typed, dsv_spool_curve_typed, dsv_spool_status_typed, dsv_tiein_counts_typed,
    earned_schedule_batch_typed, eva_compute, exc_check_summary_typed, exc_lookahead_typed,
    exc_submission_calendar_typed, field_actuals_from_log_typed, field_downtime_summary_typed,
    field_forecast_rerun_typed, field_handover_lags_typed, field_in_window_typed,
    field_mws_chain_typed, field_passage_plans_typed, field_pob_capacity_typed,
    field_pob_cert_checks_typed, field_pob_forecast_typed, find_loop_typed, float_bands_typed,
    forensics_asbuilt_batch_typed, forensics_diff_match_typed, forensics_diff_numeric_typed,
    forensics_eot_add_wd_batch_typed, forensics_eot_totals_typed,
    forensics_eot_wd_between_batch_typed, forensics_halfstep_delta_typed,
    forensics_halfstep_plan_changes_typed, forensics_monthly_metrics_typed,
    forensics_recovery_crit_rank_typed, forensics_recovery_opt_gains_typed,
    forensics_snapshot_matrix_typed, forensics_spread_union_typed, forensics_tia_float_paths_typed,
    forensics_tia_overlay_sort_typed, forensics_top_movements_typed,
    forensics_windows_longest_path_typed, gantt_activity_bac_batch_typed, gantt_align_days_typed,
    gantt_bucketize_typed, gantt_daily_sum_series_typed, gantt_departments_typed,
    gantt_eva_panel_typed, gantt_free_floats_typed, gantt_interrupt_batch_typed,
    gantt_non_work_bands_typed, gantt_overload_deficits_typed, gantt_overload_rects_typed,
    gantt_overload_segments_typed, gantt_overload_windows_at_typed, gantt_progress_pct_batch_typed,
    gantt_project_months_typed, gantt_resource_deps_typed, gantt_row_tops_typed,
    gantt_row_window_batch_typed, gantt_split_gaps_typed, gantt_steps_pct_batch_typed,
    gen_cost_compare_typed, gen_cost_version_rollup_typed, gen_generate_hours_batch_typed,
    gen_generate_tarjan_scc_typed, gen_level_range_peaks_typed, gen_period_map_typed,
    gen_period_task_report_typed, gen_regen_classify_typed, gen_regen_links_diff_typed,
    gen_scope_sets_range_match_typed, gen_task_acts_batch_typed, gen_units_lag_to_days_batch_typed,
    gen_units_to_days_batch_typed, gen_units_to_minutes_batch_typed, handover_delay_split_typed,
    histogram_typed, hlv_check_main_typed, hlv_fuel_plan_typed, hlv_hookup_counts_typed,
    hlv_hookup_delays_typed, hlv_hookup_rollup_typed, hlv_hookup_step_plan_typed,
    hlv_lift_kpis_typed, hlv_lift_register_typed, hlv_shift_hours_typed, hlv_vessel_pool_typed,
    hlv_vessel_time_typed, jcl_typed, late_buckets_typed, ld_delay_curve_typed, ld_histogram_typed,
    ld_money_histogram_typed, ld_summary_typed, ld_tradeoff_typed, logic_generate_typed,
    logic_open_counts_typed, manpower_peak_typed, measured_mile, measured_mile_typed, min_cut,
    monthly_workability_typed, nmi_distance_matrix_typed, norm_cdf_batch_typed,
    norm_inv_batch_typed, objective_mobilisation_typed, objective_rank_metrics_typed,
    out_of_sequence_run, p6_dates_day_batch_typed, p6_dates_delta_batch_typed,
    p6_dates_project_finish_typed, p6_edit_critical_path_typed, p6_edit_dissolve_bridge_typed,
    p6_preview_update_progress_typed, p6_progress_line_points_typed, p6_recalc_asg_costs_typed,
    p6_spotlight_activities_typed, pareto_optimal_typed, parity_benchmark_score_typed,
    parity_branch_state_typed, parity_certify_fixedpoint_typed, parity_elapsed_add_batch_typed,
    parity_elapsed_idx_batch_typed, parity_msp_finish_day_typed, parity_msp_present_batch_typed,
    parity_network_open_ends_and_wbs_typed, parity_rsc_drag_map_typed,
    parity_spider_cost_limits_agg_typed, parity_spider_cost_rollup_typed,
    parity_spider_finish_float_typed, parity_spider_mat_amounts_typed,
    parity_spider_pool_order_typed, parity_spider_project_duration_typed,
    parity_spider_res_rates_typed, playback_count_curve_typed, playback_scurve_typed,
    plv_close_out_typed, plv_day_rate_typed, plv_lay_log_typed, plv_scurve_typed,
    plv_vessel_time_typed, progress_apply_batch_typed, progress_check_data_date_typed,
    progress_credit_batch_typed, progress_effective_batch_typed, progress_qty_pct_batch_typed,
    progress_status_conflicts_typed, quality_cleanse_rank_cands_typed,
    quality_metrics_alice_chain_typed, quality_metrics_composite_typed,
    quality_metrics_start_peak_and_cost_var_typed, quality_ribbon_order_typed,
    quality_ribbon_scores_typed, quality_trend_sparkline_typed, rate_airl_feed_typed,
    rate_benchmark_typed, rate_risk_feed_typed, rate_spider_feed_typed, rate_tender_estimate_typed,
    rate_to_duration_batch_typed, rate_to_duration_typed, register_map_eval_rows_typed,
    reports_ld_share_batch_typed, reports_portfolio_score_sub_typed,
    reports_portfolio_top_risks_typed, risk_benchmark_curve_typed, risk_fnv1a_bytes_typed,
    risk_fnv1a_str_typed, risk_fnv1a_utf16_typed, risk_hour_kernel_fwd_typed,
    risk_inverse_batch_typed, risk_mc_fnv_i32_typed, risk_mc_stats_batch_typed,
    risk_register_conflict_days_typed, risk_register_scores_and_heat_typed,
    risk_spider_map_days_typed, risk_spider_scale_durs_typed, risk_uncertainty_coverage_typed,
    risk_uncertainty_expand_typed, rules_apply_eval_cd_checks_typed, rules_apply_ld_total_typed,
    rules_apply_risk_run_typed, rules_std_km_qty_batch_typed, rules_std_section_counts_typed,
    rules_std_semver_cmp_batch_typed, rules_std_validate_batch_typed, run_dcma14, run_guards,
    saturate_caps_typed, schedgen_apply_plan_typed, schedgen_calendar_scan_typed,
    schedgen_classify_batch_typed, schedgen_enrich_calc_typed, schedgen_enrich_missing_links_typed,
    schedgen_generate_peak_caps_typed, schedgen_hash32_str_typed, schedgen_holdout_dur_eval_typed,
    schedgen_is_holdout_batch_typed, schedgen_library_merge_stats_typed, schedgen_logn_batch_typed,
    schedgen_mulberry32_batch_typed, schedgen_net_metrics_typed, schedgen_normal_batch_typed,
    schedgen_progress_snapshots_typed, schedgen_realism_dur_fit_typed,
    schedgen_rules_rank_cols_typed, schedgen_rules_signals_typed, schedgen_stats_typed,
    schedgen_three_point_typed, schedule_contingency_typed, scorecard_composite_typed,
    scorecard_group_cards_typed, scorecard_maturity_typed, simple_brief_kpis_typed,
    simple_brief_scurve_typed, simulate_mc, solution_metrics_batch_typed, spearman,
    spider_area_typed, spider_delay_find_drivers_typed, spider_drag_adjust_bounds_typed,
    spider_drag_compute_hours_typed, spider_level_stretch_durations_typed,
    spider_optimize_score_typed, spider_optimize_verify_occ_typed, spider_parity_score_batch_typed,
    spider_rsc_first_conflict_typed, spider_rsc_segments_batch_typed,
    spider_rsc_team_weights_batch_typed, spider_summary_union_typed, spider_topo_order_typed,
    spider_work_days_batch_typed, std_core_class_rollup_typed, std_core_day_check_typed,
    std_core_ledger_typed, std_core_op_minutes_typed, std_core_to_date_typed,
    std_dsv_dive_log_typed, std_dsv_simops_conflicts_typed, std_dsv_spool_progress_typed,
    std_hlv_downtime_flags_typed, std_hlv_hookup_typed, std_hlv_lift_register_typed,
    std_hlv_limit_windows_typed, std_hlv_pile_register_typed, std_hlv_weighted_wbs_typed,
    std_plv_balance_days_typed, std_plv_line_quantity_typed, std_plv_production_typed,
    std_plv_special_ops_typed, stock_check_typed, tail_analysis_typed, three_scenarios_batch_typed,
    tia_run, tighten_float_typed, timecost_accel_price_cuts_typed, timecost_accel_snap_picks_typed,
    timecost_costs_ld_batch_typed, timecost_costs_spread_union_typed, tlchart_derive_bands_typed,
    tlchart_derive_geometry_bands_typed, utm_to_latlon_batch_typed, value_dist_samples_typed,
    verify_schedule, vessel_utilisation_typed, waiting_time_typed, walk_cash_typed,
    wbs_rollups_typed, xlg_book_revision_compare_typed, xlg_book_ripple_typed,
    xlg_curve_stats_typed, xlg_earned_vs_planned_typed, xlg_learning_curve_typed,
    xlg_plv_ar_log_typed, xlg_plv_ar_ticks_typed, xlg_plv_cargo_balance_typed,
    xlg_plv_crossings_typed, xlg_plv_head_box_typed, xlg_plv_kp_strip_typed,
    xlg_plv_lay_forecast_batch_typed, xlg_plv_tally_cum_typed, xlg_rate_alarm_typed,
    xlg_rate_downtime_split_typed, xlg_rate_histogram_typed, xlg_rate_line_table_typed,
    xlg_rate_matrix_typed, xlg_rate_pearson_typed, xlg_rate_repair_rates_typed,
    xlg_rate_scurve_typed, xlg_sequence_check_typed, xlg_weather_downtime_typed,
    xlg_weekly_report_typed,
};
use solvarium_core::{FloatPathRequest, compute_multiple_float_paths};
use wasm_bindgen::prelude::wasm_bindgen;

fn err_json(msg: impl Into<String>) -> String {
    json!({ "ok": false, "error": msg.into() }).to_string()
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DcmaInput {
    project: AnalysisProject,
    #[serde(default)]
    thresholds: Option<DcmaThresholds>,
}

/// Run DCMA 14-point schedule health assessment on a JSON `{ project, thresholds? }`.
#[wasm_bindgen]
pub fn analysis_dcma(input: &str) -> String {
    let req: DcmaInput = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad DCMA input JSON ({e})")),
    };
    serde_json::to_string(&run_dcma14(&req.project, req.thresholds.as_ref()))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Run deterministic seeded Monte Carlo schedule risk simulation + co-critical DAG drivers.
#[wasm_bindgen]
pub fn analysis_risk(input: &str) -> String {
    let req: RiskRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad Risk input JSON ({e})")),
    };
    serde_json::to_string(&simulate_mc(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Run Earned Value Analysis (project, phase, activity rollups + planned-value curve).
#[wasm_bindgen]
pub fn analysis_eva(input: &str) -> String {
    let req: EvaRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad EVA input JSON ({e})")),
    };
    serde_json::to_string(&eva_compute(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Run forensic revision diff (AACE 29R-03 MIP 3.3).
#[wasm_bindgen]
pub fn analysis_forensics_diff(input: &str) -> String {
    let req: DiffRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad Forensics diff input JSON ({e})")),
    };
    serde_json::to_string(&diff_revisions(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Run Time Impact Analysis (AACE 29R-03 MIP 3.6 / 3.7).
#[wasm_bindgen]
pub fn analysis_forensics_tia(input: &str) -> String {
    let req: TiaRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad Forensics TIA input JSON ({e})")),
    };
    serde_json::to_string(&tia_run(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Run Windows delay attribution & concurrency analysis (AACE 29R-03 MIP 3.3).
#[wasm_bindgen]
pub fn analysis_forensics_windows(input: &str) -> String {
    let req: WindowAttributionRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad Forensics windows input JSON ({e})")),
    };
    serde_json::to_string(&window_attribution(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Run As-Planned vs As-Built variance analysis (AACE 29R-03 MIP 3.1 / 3.2).
#[wasm_bindgen]
pub fn analysis_forensics_as_built(input: &str) -> String {
    let req: AsBuiltRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad Forensics as-built input JSON ({e})")),
    };
    serde_json::to_string(&as_planned_vs_as_built(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Run deterministic schedule & resource feasibility verifier + benchmark KPI scorer.
#[wasm_bindgen]
pub fn analysis_verify(input: &str) -> String {
    let req: VerifyRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad Verify input JSON ({e})")),
    };
    serde_json::to_string(&verify_schedule(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Compute ranked Multiple Float Paths (Path 1, 2, 3...) from a JSON `FloatPathRequest`.
#[wasm_bindgen]
pub fn compute_float_paths(input: &str) -> String {
    let req: FloatPathRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad FloatPath input JSON ({e})")),
    };
    serde_json::to_string(&compute_multiple_float_paths(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Compute Critical Path Drag for every positive-duration activity (`DragRequest`).
#[wasm_bindgen]
pub fn analysis_drag(input: &str) -> String {
    let req: DragRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad Drag input JSON ({e})")),
    };
    serde_json::to_string(&compute_drag(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Run all 5 F05 Logic Integrity Guards (`IntegrityRequest`).
#[wasm_bindgen]
pub fn analysis_integrity(input: &str) -> String {
    let req: IntegrityRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad Integrity input JSON ({e})")),
    };
    serde_json::to_string(&run_guards(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Detect out-of-sequence relationships (`IntegrityRequest`).
#[wasm_bindgen]
pub fn analysis_oos(input: &str) -> String {
    let req: IntegrityRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad OOS input JSON ({e})")),
    };
    serde_json::to_string(&out_of_sequence_run(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Compute Negative Float Magnitude Groups & Hard-Constraint Float Impact (`FloatDiagRequest`).
#[wasm_bindgen]
pub fn analysis_float_diag(input: &str) -> String {
    let req: FloatDiagRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad FloatDiag input JSON ({e})")),
    };
    serde_json::to_string(&compute_float_diag(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Run AACE 25R-03 Measured Mile productivity / disruption analysis (`MeasuredMileRequest`).
#[wasm_bindgen]
pub fn analysis_measured_mile(input: &str) -> String {
    let req: MeasuredMileRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad MeasuredMile input JSON ({e})")),
    };
    serde_json::to_string(&measured_mile(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Compute Phillips–Dessouky minimum-cost cut via iterative Dinic max-flow (`MinCutRequest`).
#[wasm_bindgen]
pub fn analysis_min_cut(input: &str) -> String {
    let req: MinCutRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad MinCut input JSON ({e})")),
    };
    serde_json::to_string(&min_cut(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Run full automated Phillips–Dessouky Time–Cost crash curve (`CrashCurveRequest`).
#[wasm_bindgen]
pub fn analysis_crash_curve(input: &str) -> String {
    let req: CrashCurveRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad CrashCurve input JSON ({e})")),
    };
    serde_json::to_string(&crash_curve(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Fast zero-JSON typed-array Measured Mile core returning `[refQty, refHours, refRate, lostH, cost, rate0, lostH0, ...]`.
#[wasm_bindgen]
pub fn analysis_measured_mile_typed(
    qtys: &[f64],
    hours: &[f64],
    impacted: &[u8],
    rate: f64,
) -> Vec<f64> {
    measured_mile_typed(qtys, hours, impacted, rate)
}

/// Run AACE 29R-03 MIP 3.8 Collapsed As-Built / But-For forensic delay analysis (`CollapsedRequest`).
#[wasm_bindgen]
pub fn analysis_collapsed(input: &str) -> String {
    let req: CollapsedRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad Collapsed input JSON ({e})")),
    };
    serde_json::to_string(&compute_collapsed(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Check correlation-group matrix PSD consistency & compute Rebonato–Jäckel repair (`Vec<CorrGroupInput>`).
#[wasm_bindgen]
pub fn analysis_correlate_check(input: &str) -> String {
    let groups: Vec<CorrGroupInput> = match serde_json::from_str(input) {
        Ok(g) => g,
        Err(e) => return err_json(format!("bad Correlate input JSON ({e})")),
    };
    serde_json::to_string(&check_matrix(&groups))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Compute Spearman rank correlation of two equal-length float arrays (zero JSON).
#[wasm_bindgen]
pub fn analysis_spearman(a: &[f64], b: &[f64]) -> f64 {
    spearman(a, b)
}

/// Compute monthly offshore weather workability shares (length 12, `NaN` for empty months).
#[wasm_bindgen]
pub fn analysis_weather_workability(
    ts: &[f64],
    hs: &[f64],
    tp: &[f64],
    hs_limit: f64,
    alpha: f64,
    tp_min: f64,
    tp_max: f64,
) -> Vec<f64> {
    monthly_workability_typed(ts, hs, tp, hs_limit, alpha, tp_min, tp_max)
}

/// Run seeded offshore weather waiting-time simulation returning `[hasResult, p50, p90, samples, noWindow]`.
#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_weather_waiting(
    ts: &[f64],
    hs: &[f64],
    tp: &[f64],
    step_h: f64,
    hs_limit: f64,
    alpha: f64,
    tp_min: f64,
    tp_max: f64,
    hours: f64,
    month: i32,
    samples: usize,
    seed: i32,
) -> Vec<f64> {
    waiting_time_typed(
        ts, hs, tp, step_h, hs_limit, alpha, tp_min, tp_max, hours, month, samples, seed,
    )
}

/// Detect QSRA distribution shape (`tight` / `moderate` / `fat-tailed` / `bimodal`) from typed finish arrays.
#[wasm_bindgen]
pub fn analysis_qsra_shape(finishes: &[f64], wd_idx: &[i32]) -> String {
    serde_json::to_string(&detect_shape_typed(finishes, wd_idx))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Group QSRA tail runs (>= percentile) by fired risk-event combinations.
#[wasm_bindgen]
pub fn analysis_qsra_tail(
    finishes: &[f64],
    wd_idx: &[i32],
    fired_bits: &[u8],
    event_ids_json: &str,
    det_wd: f64,
    percentile: f64,
    top: usize,
) -> String {
    let event_ids: Vec<String> = match serde_json::from_str(event_ids_json) {
        Ok(ids) => ids,
        Err(e) => return err_json(format!("bad eventIds JSON ({e})")),
    };
    serde_json::to_string(&tail_analysis_typed(
        finishes, wd_idx, fired_bits, &event_ids, det_wd, percentile, top,
    ))
    .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Compute point-biserial Pearson correlation of each risk event's firing bits against iteration cost.
#[wasm_bindgen]
pub fn analysis_cost_tornado_events(costs: &[f64], fired_bits: &[u8], n_events: usize) -> Vec<f64> {
    cost_tornado_events_typed(costs, fired_bits, n_events)
}

/// Compute finish-day histogram bins returning flat `[from0, to0, n0, ...]`.
#[wasm_bindgen]
pub fn analysis_histogram(finishes: &[f64], bins: usize) -> Vec<f64> {
    histogram_typed(finishes, bins)
}

/// Compute LD summary percentiles & cap stats returning `[p50, p80, p90, pLd, none, cap, capUse, capHits, n]`.
#[wasm_bindgen]
pub fn analysis_ld_summary_typed(days: &[f64], cap_days: f64) -> Vec<f64> {
    ld_summary_typed(days, cap_days)
}

/// Compute 8-bucket LD-day histogram (`0`, `1–2`, `3–4`, `5–6`, `7–8`, `9–10`, `11–12`, `13+`).
#[wasm_bindgen]
pub fn analysis_ld_histogram_typed(days: &[f64]) -> Vec<u32> {
    ld_histogram_typed(days)
}

/// Compute LD money histogram returning `[nb, step, atCap, counts[0..nb+2]...]`.
#[wasm_bindgen]
pub fn analysis_ld_money_histogram_typed(ld: &[f64], cap: f64, bins: usize) -> Vec<f64> {
    ld_money_histogram_typed(ld, cap, bins)
}

/// Compute dual-axis LD delay curve (`freq`, `cum`, `money`, `capKink`).
#[wasm_bindgen]
pub fn analysis_ld_delay_curve_typed(
    days: &[f64],
    ld_rate: f64,
    cap_days: f64,
    ld_cap: f64,
) -> Vec<f64> {
    ld_delay_curve_typed(days, ld_rate, cap_days, ld_cap)
}

/// Compute expected LD & P80 LD across crash sequence steps (`[p80Days, eld, p80Ld]` per step).
#[wasm_bindgen]
pub fn analysis_ld_tradeoff_typed(
    finishes: &[f64],
    gains: &[f64],
    ld_day: f64,
    ld_rate: f64,
    cap_days: f64,
    ld_cap: f64,
) -> Vec<f64> {
    ld_tradeoff_typed(finishes, gains, ld_day, ld_rate, cap_days, ld_cap)
}

/// Compute MC cost summary `[p50, p80, p90, contingency, pBudget]`.
#[wasm_bindgen]
pub fn analysis_cost_summary_typed(costs: &[f64], budget: f64) -> Vec<f64> {
    cost_summary_typed(costs, budget)
}

/// Compute equal-width MC cost histogram `[lo, hi, w, counts...]`.
#[wasm_bindgen]
pub fn analysis_cost_histogram_typed(costs: &[f64], bins: usize) -> Vec<f64> {
    cost_histogram_typed(costs, bins)
}

/// Compute Joint Confidence Level share `finish <= day + 1 && cost <= budget + 1e-9`.
#[wasm_bindgen]
pub fn analysis_jcl_typed(finishes: &[f64], costs: &[f64], day: f64, budget: f64) -> f64 {
    jcl_typed(finishes, costs, day, budget)
}

/// Compute 5-bucket working-day lateness shares past `ld_day`.
#[wasm_bindgen]
pub fn analysis_late_buckets_typed(finishes: &[f64], wd_idx: &[i32], ld_day: f64) -> Vec<f64> {
    late_buckets_typed(finishes, wd_idx, ld_day)
}

/// Compute Acumen Risk summary `[detP, mean, sd, meanP, p0, p100, rangeDays, rrf, pVal...]`.
#[wasm_bindgen]
pub fn analysis_acumen_summary_typed(
    sample: &[f64],
    det: f64,
    det_start: f64,
    p_values: &[f64],
) -> Vec<f64> {
    acumen_summary_typed(sample, det, det_start, p_values)
}

/// Compute Acumen Risk exposure histogram `[x0, width, nBins, hits..., cum...]`.
#[wasm_bindgen]
pub fn analysis_acumen_histogram_typed(sample: &[f64], width: f64) -> Vec<f64> {
    acumen_histogram_typed(sample, width)
}

/// Compute Schedule Contingency pre/post summary (12 floats).
#[wasm_bindgen]
pub fn analysis_schedule_contingency_typed(
    finish0: &[f64],
    wd_idx: &[i32],
    det_day: f64,
    p_level: f64,
    post_finish0: &[f64],
    post_wd_idx: &[i32],
) -> Vec<f64> {
    schedule_contingency_typed(finish0, wd_idx, det_day, p_level, post_finish0, post_wd_idx)
}

/// Compute 2D Pareto-optimal frontier indices via `O(N log N)` skyline sweep.
#[wasm_bindgen]
pub fn analysis_pareto_optimal_typed(
    xs: &[f64],
    ys: &[f64],
    ns: &[f64],
    dx: f64,
    dy: f64,
) -> Vec<u32> {
    pareto_optimal_typed(xs, ys, ns, dx, dy)
}

/// Scan ALICE reusable material holds over `0..=makespan` for first violation per material.
#[wasm_bindgen]
pub fn analysis_stock_check_typed(
    mat_indices: &[u32],
    froms: &[i32],
    tos: &[i32],
    units: &[f64],
    qtys: &[f64],
    makespan: i32,
) -> Vec<f64> {
    stock_check_typed(mat_indices, froms, tos, units, qtys, makespan)
}

/// Sweep ALICE consumable material cash-flow daily balances, shortages, and weekly summaries.
#[wasm_bindgen]
pub fn analysis_walk_cash_typed(
    days: &[i32],
    kinds: &[u8],
    amts: &[f64],
    ranks: &[u32],
    makespan: i32,
) -> Vec<f64> {
    walk_cash_typed(days, kinds, amts, ranks, makespan)
}

/// Scan per-resource daily usage series for global/window peaks and combined daily manpower peak.
#[wasm_bindgen]
pub fn analysis_manpower_peak_typed(
    usage_flat: &[f64],
    offsets: &[u32],
    lens: &[u32],
    caps: &[f64],
    from_day: i32,
    days: i32,
) -> Vec<f64> {
    manpower_peak_typed(usage_flat, offsets, lens, caps, from_day, days)
}

/// Evaluate Spider Risk Monte Carlo scatter-diagram area filter over `N` iterations.
#[wasm_bindgen]
pub fn analysis_spider_area_typed(
    finish0: &[f64],
    wd_idx: &[i32],
    cost: &[f64],
    field_codes: &[u8],
    cond_codes: &[u8],
    targets: &[f64],
    invert: u8,
) -> Vec<u8> {
    spider_area_typed(
        finish0,
        wd_idx,
        cost,
        field_codes,
        cond_codes,
        targets,
        invert,
    )
}

/// Build sorted cumulative baseline plan curve `[order..., t..., n..., c..., w...]`.
#[wasm_bindgen]
pub fn analysis_cumulative_plan_typed(ts: &[f64], cs: &[f64], is_cost: u8) -> Vec<f64> {
    cumulative_plan_typed(ts, cs, is_cost)
}

/// Evaluate Earned Schedule `ES` for a batch of earned values against a cumulative plan curve.
#[wasm_bindgen]
pub fn analysis_earned_schedule_batch_typed(
    curve_t: &[f64],
    curve_w: &[f64],
    is_cost: u8,
    queries: &[f64],
) -> Vec<f64> {
    earned_schedule_batch_typed(curve_t, curve_w, is_cost, queries)
}

/// Bin open activity total float values into the 6 standard Trend/DCMA float bands.
#[wasm_bindgen]
pub fn analysis_float_bands_typed(tfs: &[f64]) -> Vec<u32> {
    float_bands_typed(tfs)
}

/// Aggregate WBS hierarchy rollup metrics across `B` WBS buckets in a single CSR pass.
#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_wbs_rollups_typed(
    starts: &[f64],
    finishes: &[f64],
    tfs: &[f64],
    crits: &[u8],
    durs: &[f64],
    pcts: &[f64],
    costs: &[f64],
    bucket_offsets: &[u32],
    bucket_acts: &[u32],
    idx_before: &[i32],
    cal_horizon: i32,
    phase_costs: &[f64],
) -> Vec<f64> {
    wbs_rollups_typed(
        starts,
        finishes,
        tfs,
        crits,
        durs,
        pcts,
        costs,
        bucket_offsets,
        bucket_acts,
        idx_before,
        cal_horizon,
        phase_costs,
    )
}

/// Run SchedGen float-tightening network pass (`tightenFloat`) and return `[from, to, ...]` pairs.
#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_tighten_float_typed(
    durs: &[i32],
    cal_ids: &[u32],
    item_order: &[i32],
    zone_ids: &[i32],
    id_ranks: &[u32],
    pred_offsets: &[u32],
    pred_from: &[u32],
    pred_types: &[u8],
    pred_lags: &[i32],
    wl_offsets: &[u32],
    wl_data: &[i32],
    fi_offsets: &[u32],
    fi_data: &[i32],
    ib_offsets: &[u32],
    ib_data: &[i32],
    horizons: &[i32],
    data_date: i32,
    limit_days: i32,
) -> Vec<i32> {
    tighten_float_typed(
        durs,
        cal_ids,
        item_order,
        zone_ids,
        id_ranks,
        pred_offsets,
        pred_from,
        pred_types,
        pred_lags,
        wl_offsets,
        wl_data,
        fi_offsets,
        fi_data,
        ib_offsets,
        ib_data,
        horizons,
        data_date,
        limit_days,
    )
}

/// Batch multinomial Naive Bayes activity-name classification (`classifyBatch`).
#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_schedgen_classify_batch_typed(
    doc_counts: &[f64],
    tot_counts: &[f64],
    vocab_size: u32,
    tok_offsets: &[u32],
    tok_types: &[u32],
    tok_counts: &[f64],
    act_durs: &[f64],
    act_tok_offsets: &[u32],
    act_tok_ids: &[u32],
) -> Vec<f64> {
    schedgen_classify_batch_typed(
        doc_counts,
        tot_counts,
        vocab_size,
        tok_offsets,
        tok_types,
        tok_counts,
        act_durs,
        act_tok_offsets,
        act_tok_ids,
    )
}

/// Batch Monte Carlo inverse-CDF distribution sampling (`Triangular`, `Uniform`, `PERT`, `Lognormal`).
#[wasm_bindgen]
pub fn analysis_risk_inverse_batch_typed(
    dist_codes: &[u8],
    o: &[f64],
    ml: &[f64],
    p: &[f64],
    u: &[f64],
) -> Vec<f64> {
    risk_inverse_batch_typed(dist_codes, o, ml, p, u)
}

/// Batch standard normal inverse CDF (Acklam rational approximation).
#[wasm_bindgen]
pub fn analysis_risk_norm_inv_batch_typed(ps: &[f64]) -> Vec<f64> {
    norm_inv_batch_typed(ps)
}

/// Batch standard normal CDF (Abramowitz–Stegun 7.1.26).
#[wasm_bindgen]
pub fn analysis_risk_norm_cdf_batch_typed(xs: &[f64]) -> Vec<f64> {
    norm_cdf_batch_typed(xs)
}

/// F155 Offshore/Marine Weather Windows & Downtime simulation (`weatherDowntime`).
#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_xlg_weather_downtime_typed(
    starts: &[i32],
    ends: &[i32],
    vessel_ids: &[i32],
    op_ids: &[i32],
    limit_hs: &[f64],
    limit_wind: &[f64],
    series_min_day: i32,
    series_hs: &[f64],
    series_wind: &[f64],
    num_vessels: u32,
) -> Vec<i32> {
    xlg_weather_downtime_typed(
        starts,
        ends,
        vessel_ids,
        op_ids,
        limit_hs,
        limit_wind,
        series_min_day,
        series_hs,
        series_wind,
        num_vessels,
    )
}

/// Batch Monte Carlo CPM forward + backward kernel over `n_iters` duration vectors (`solveBatch`).
#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_cpm_kernel_solve_batch_typed(
    ord: &[i32],
    p_s: &[i32],
    p_a: &[i32],
    p_t: &[i8],
    p_l: &[i32],
    s_s: &[i32],
    s_a: &[i32],
    s_t: &[i8],
    s_l: &[i32],
    cal: &[i32],
    status: &[u8],
    s0: &[i32],
    has_fin: &[u8],
    act_fin: &[i32],
    c_off: &[i32],
    c_type: &[i8],
    c_day: &[i32],
    wl_off: &[u32],
    wl_data: &[i32],
    fi_off: &[u32],
    fi_data: &[i32],
    ib_off: &[u32],
    ib_data: &[i32],
    hz: &[i32],
    data_date: i32,
    allow_neg: u8,
    n_iters: u32,
    d_batch: &[i32],
    rem_batch: &[i32],
) -> Vec<i32> {
    cpm_kernel_solve_batch_typed(
        ord, p_s, p_a, p_t, p_l, s_s, s_a, s_t, s_l, cal, status, s0, has_fin, act_fin, c_off,
        c_type, c_day, wl_off, wl_data, fi_off, fi_data, ib_off, ib_data, hz, data_date, allow_neg,
        n_iters, d_batch, rem_batch,
    )
}

/// Zero-JSON AON greedy interval lane packing (Wave 7: `timecost/network.ts`).
#[wasm_bindgen]
pub fn analysis_aon_pack_lanes_typed(
    x0: &[i32],
    x1: &[i32],
    crit: &[u8],
    group: &[i32],
    num_groups: u32,
    min_span: i32,
    by_wbs: u8,
) -> Vec<i32> {
    aon_pack_lanes_typed(x0, x1, crit, group, num_groups as usize, min_span, by_wbs)
}

/// Zero-JSON iterative DFS cycle detection (Wave 7: `timecost/network.ts`).
#[wasm_bindgen]
pub fn analysis_find_loop_typed(n: u32, adj_off: &[u32], adj_dst: &[u32]) -> Vec<i32> {
    find_loop_typed(n as usize, adj_off, adj_dst)
}

/// Zero-JSON XLG vessel rate curve statistics (Wave 7: `xlg/rateProfile.ts`).
#[wasm_bindgen]
pub fn analysis_xlg_curve_stats_typed(values: &[f64]) -> Vec<f64> {
    xlg_curve_stats_typed(values)
}

/// Zero-JSON XLG multi-line learning ramp (Wave 7: `xlg/rateProfile.ts`).
#[wasm_bindgen]
pub fn analysis_xlg_learning_curve_typed(
    qty: &[i32],
    line_id: &[i32],
    num_lines: u32,
    first_n: u32,
    steady_to: u32,
) -> Vec<f64> {
    xlg_learning_curve_typed(
        qty,
        line_id,
        num_lines as usize,
        first_n as usize,
        steady_to as usize,
    )
}

/// Zero-JSON Monte Carlo benchmark S-curve & target-date CDF comparator (Wave 7: `risk/benchmark.ts`).
#[wasm_bindgen]
pub fn analysis_risk_benchmark_curve_typed(
    finish_samples: &[f64],
    ref_t: &[f64],
    ref_p: &[f64],
    date_t: &[f64],
) -> Vec<f64> {
    risk_benchmark_curve_typed(finish_samples, ref_t, ref_p, date_t)
}

/// Zero-JSON Value-Based Planning distribution & joint-value aggregator (Wave 7: `value/valueFunction.js`).
#[wasm_bindgen]
pub fn analysis_value_dist_samples_typed(
    finishes: &[f64],
    params: &[f64],
    bin_count: u32,
) -> Vec<f64> {
    value_dist_samples_typed(finishes, params, bin_count as usize)
}

/// Zero-JSON SchedGen multi-snapshot progress history kernel (Wave 7: `schedgen/generate/progress.ts`).
#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_schedgen_progress_snapshots_typed(
    dur: &[i32],
    es: &[i32],
    ef: &[i32],
    idx_before: &[i32],
    is_work: &[u8],
    horizon: i32,
    span: i32,
    count: u32,
) -> Vec<i32> {
    schedgen_progress_snapshots_typed(
        dur,
        es,
        ef,
        idx_before,
        is_work,
        horizon,
        span,
        count as usize,
    )
}

/// Zero-JSON SchedGen three-point PERT kernel (Wave 7: `schedgen/generate/progress.ts`).
#[wasm_bindgen]
pub fn analysis_schedgen_three_point_typed(dur: &[i32], ro: &[f64], rp: &[f64]) -> Vec<i32> {
    schedgen_three_point_typed(dur, ro, rp)
}

/// Zero-JSON Baseline EVM, WBS Rollup & S-Curve kernel (Wave 8: `baselines/baselineSync.ts`).
#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_baseline_evm_typed(
    starts: &[f64],
    finishes: &[f64],
    live_finishes: &[f64],
    bacs: &[f64],
    pcts: &[f64],
    acs: &[f64],
    wbs_indices: &[u32],
    num_wbs: u32,
    data_date: f64,
    bl_finish_day: f64,
    buckets: u32,
) -> Vec<f64> {
    baseline_evm_typed(
        starts,
        finishes,
        live_finishes,
        bacs,
        pcts,
        acs,
        wbs_indices,
        num_wbs as usize,
        data_date,
        bl_finish_day,
        buckets as usize,
    )
}

/// Zero-JSON DCMA 14-point schedule quality evaluator (Wave 8: `quality/dcma14.ts`).
#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_dcma14_eval_typed(
    act_flags: &[u8],
    tf_wd: &[f64],
    rem_dur: &[f64],
    act_start: &[f64],
    act_finish: &[f64],
    es: &[f64],
    bl_finish: &[f64],
    link_flags: &[u8],
    link_lag: &[f64],
    has_cpm: u8,
    has_resources: u8,
    data_date: f64,
    float_wd: f64,
    dur_wd: f64,
) -> Vec<i32> {
    dcma14_eval_typed(
        act_flags,
        tf_wd,
        rem_dur,
        act_start,
        act_finish,
        es,
        bl_finish,
        link_flags,
        link_lag,
        has_cpm,
        has_resources,
        data_date,
        float_wd,
        dur_wd,
    )
}

/// Zero-JSON XLG DSV planned cumulative S-curve (Wave 8: `xlg/dsvDash.ts`).
#[wasm_bindgen]
pub fn analysis_dsv_planned_curve_typed(
    weights: &[f64],
    p_starts: &[f64],
    p_finishes: &[f64],
    end_ats: &[f64],
) -> Vec<f64> {
    dsv_planned_curve_typed(weights, p_starts, p_finishes, end_ats)
}

/// Zero-JSON XLG DSV forecast cumulative S-curve (Wave 8: `xlg/dsvDash.ts`).
#[wasm_bindgen]
pub fn analysis_dsv_forecast_curve_typed(
    weights: &[f64],
    prog14: &[f64],
    f_starts: &[f64],
    f_finishes: &[f64],
    end_ats: &[f64],
    data_date: f64,
) -> Vec<f64> {
    dsv_forecast_curve_typed(weights, prog14, f_starts, f_finishes, end_ats, data_date)
}

/// Zero-JSON XLG DSV actual cumulative S-curve interpolation (Wave 8: `xlg/dsvDash.ts`).
#[wasm_bindgen]
pub fn analysis_dsv_actual_curve_typed(
    pt_ats: &[f64],
    pt_pcts: &[f64],
    end_ats: &[f64],
    data_date: f64,
) -> Vec<f64> {
    dsv_actual_curve_typed(pt_ats, pt_pcts, end_ats, data_date)
}

/// Zero-JSON XLG DSV spool cumulative curve (Wave 8: `xlg/dsvDash.ts`).
#[wasm_bindgen]
pub fn analysis_dsv_spool_curve_typed(
    statuses: &[u8],
    dates: &[f64],
    end_ats: &[f64],
    data_date: f64,
) -> Vec<i32> {
    dsv_spool_curve_typed(statuses, dates, end_ats, data_date)
}

/// Zero-JSON Spider interval union summary (Wave 8: `parity/spiderFloats.ts`).
#[wasm_bindgen]
pub fn analysis_spider_summary_union_typed(
    seg_starts: &[f64],
    seg_ends: &[f64],
    extra_days: &[i32],
) -> Vec<f64> {
    spider_summary_union_typed(seg_starts, seg_ends, extra_days)
}

/// Zero-JSON Spider Kahn topological order (Wave 8: `parity/spiderFloats.ts`).
#[wasm_bindgen]
pub fn analysis_spider_topo_order_typed(n: u32, from_idx: &[u32], to_idx: &[u32]) -> Vec<i32> {
    spider_topo_order_typed(n as usize, from_idx, to_idx)
}

/// Zero-JSON Spider batch calendar working-days counter (Wave 8: `parity/spiderFloats.ts`).
#[wasm_bindgen]
pub fn analysis_spider_work_days_batch_typed(
    cal_starts: &[f64],
    cal_ends: &[f64],
    req_a: &[f64],
    req_b: &[f64],
) -> Vec<i32> {
    spider_work_days_batch_typed(cal_starts, cal_ends, req_a, req_b)
}

/// Zero-JSON SchedGen network smoothness, critical share & float ratio (Wave 8: `schedgen/learn/features.ts`).
#[wasm_bindgen]
pub fn analysis_schedgen_net_metrics_typed(
    durs: &[f64],
    req_totals: &[f64],
    es: &[i32],
    ef: &[i32],
    tfs: &[f64],
    crit_flags: &[u8],
    makespan: i32,
) -> Vec<f64> {
    schedgen_net_metrics_typed(durs, req_totals, es, ef, tfs, crit_flags, makespan)
}

/// Zero-JSON SchedGen realism log-normal duration fit (Wave 8: `schedgen/eval/realism.ts`).
#[wasm_bindgen]
pub fn analysis_schedgen_realism_dur_fit_typed(
    type_ids: &[i32],
    durs: &[f64],
    ref_durs: &[f64],
    ref_sigs: &[f64],
    ref_ns: &[i32],
) -> Vec<f64> {
    schedgen_realism_dur_fit_typed(type_ids, durs, ref_durs, ref_sigs, ref_ns)
}

/// Zero-JSON ALICE resource cost & utilization report (Wave 9: `alice/costReport.ts`).
#[wasm_bindgen]
pub fn analysis_alice_cost_report_typed(
    usage_flat: &[f64],
    is_work: &[u8],
    rates: &[f64],
    caps: &[f64],
    makespan: u32,
) -> Vec<f64> {
    alice_cost_report_typed(usage_flat, is_work, rates, caps, makespan)
}

/// Zero-JSON XLG PLV S-curve progress evaluator (Wave 9: `xlg/plvDash.ts`).
#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_plv_scurve_typed(
    line_weights: &[f64],
    line_joints: &[f64],
    ev_line: &[u32],
    ev_kind: &[u8],
    ev_t0: &[f64],
    ev_t1: &[f64],
    ev_joints: &[f64],
    points: &[f64],
) -> Vec<f64> {
    plv_scurve_typed(
        line_weights,
        line_joints,
        ev_line,
        ev_kind,
        ev_t0,
        ev_t1,
        ev_joints,
        points,
    )
}

/// Zero-JSON XLG PLV vessel time aggregator (Wave 9: `xlg/plvDash.ts`).
#[wasm_bindgen]
pub fn analysis_plv_vessel_time_typed(cls_codes: &[u8], hours: &[f64]) -> Vec<f64> {
    plv_vessel_time_typed(cls_codes, hours)
}

/// Zero-JSON XLG Vessel Utilisation period/total aggregator (Wave 9: `xlg/vesselUse.ts`).
#[wasm_bindgen]
pub fn analysis_vessel_utilisation_typed(
    states_flat: &[u8],
    vessel_lens: &[u32],
    rates: &[f64],
    period: u32,
) -> Vec<f64> {
    vessel_utilisation_typed(states_flat, vessel_lens, rates, period)
}

/// Zero-JSON XLG HLV vessel time breakdown (Wave 9: `xlg/hlvDash.ts`).
#[wasm_bindgen]
pub fn analysis_hlv_vessel_time_typed(
    cls_ids: &[u8],
    starts: &[f64],
    ends: &[f64],
    cutoff: f64,
) -> Vec<f64> {
    hlv_vessel_time_typed(cls_ids, starts, ends, cutoff)
}

/// Zero-JSON XLG WGS84 UTM-to-LatLon batch converter (Wave 9: `xlg/tracks.ts`).
#[wasm_bindgen]
pub fn analysis_utm_to_latlon_batch_typed(
    eastings: &[f64],
    northings: &[f64],
    zones: &[u32],
    south_flags: &[u8],
) -> Vec<f64> {
    utm_to_latlon_batch_typed(eastings, northings, zones, south_flags)
}

/// Zero-JSON XLG Nautical-Mile Haversine distance matrix (Wave 9: `xlg/tracks.ts`).
#[wasm_bindgen]
pub fn analysis_nmi_distance_matrix_typed(lats: &[f64], lons: &[f64]) -> Vec<f64> {
    nmi_distance_matrix_typed(lats, lons)
}

/// Zero-JSON SchedGen calendar holiday & weather-season scanner (Wave 9: `schedgen/generate/calendar.ts`).
#[wasm_bindgen]
pub fn analysis_schedgen_calendar_scan_typed(
    start_epoch_day: i32,
    week: &[u8],
    day0: u32,
    holiday_md: &[u16],
    season_mask: u16,
    weather: f64,
    horizon: u32,
) -> Vec<u32> {
    schedgen_calendar_scan_typed(
        start_epoch_day,
        week,
        day0,
        holiday_md,
        season_mask,
        weather,
        horizon,
    )
}

/// Zero-JSON Schedule Logic Open-End Counts (Wave 10: `analysis/logic/generate.ts`).
#[wasm_bindgen]
pub fn analysis_logic_open_counts_typed(
    flags: &[u8],
    pred_offsets: &[u32],
    pred_from: &[u32],
) -> Vec<u32> {
    logic_open_counts_typed(flags, pred_offsets, pred_from).to_vec()
}

/// Zero-JSON Schedule Logic Generator (Wave 10: `analysis/logic/generate.ts`).
#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_logic_generate_typed(
    flags: &[u8],
    id_rank: &[u32],
    starts: &[f64],
    finishes: &[f64],
    req_counts: &[u32],
    wbs_groups: &[i32],
    pred_offsets: &[u32],
    pred_from: &[u32],
    res_offsets: &[u32],
    res_acts: &[u32],
    depth: u32,
    pass: u32,
) -> Vec<f64> {
    logic_generate_typed(
        flags,
        id_rank,
        starts,
        finishes,
        req_counts,
        wbs_groups,
        pred_offsets,
        pred_from,
        res_offsets,
        res_acts,
        depth,
        pass,
    )
}

/// Zero-JSON Time-Cost Playback S-Curve (Wave 10: `analysis/timecost/playback.ts`).
#[wasm_bindgen]
pub fn analysis_playback_scurve_typed(
    starts: &[f64],
    finishes: &[f64],
    costs: &[f64],
    data_date: i32,
    t0: i32,
    t1: i32,
) -> Vec<f64> {
    playback_scurve_typed(starts, finishes, costs, data_date, t0, t1)
}

/// Zero-JSON Time-Cost Playback Activity Count Curve (Wave 10: `analysis/timecost/playback.ts`).
#[wasm_bindgen]
pub fn analysis_playback_count_curve_typed(finishes: &[f64], t0: i32, t1: i32) -> Vec<f64> {
    playback_count_curve_typed(finishes, t0, t1)
}

#[wasm_bindgen]
pub fn analysis_accrued_cost_curve(daily: &[f64]) -> Vec<f64> {
    solvarium_analysis::accrued_cost_curve(daily)
}

/// Zero-JSON XLG Rate Dashboard S-Curve (Wave 10: `analysis/xlg/rateCurves.ts`).
#[wasm_bindgen]
pub fn analysis_xlg_rate_scurve_typed(qty: &[f64], prod_min: &[f64], plan_rate: f64) -> Vec<f64> {
    xlg_rate_scurve_typed(qty, prod_min, plan_rate)
}

/// Zero-JSON XLG Rate Dashboard Pearson Correlation (Wave 10: `analysis/xlg/rateCurves.ts`).
#[wasm_bindgen]
pub fn analysis_xlg_rate_pearson_typed(xs: &[f64], ys: &[f64]) -> f64 {
    xlg_rate_pearson_typed(xs, ys)
}

/// Zero-JSON XLG Rate Dashboard Event Histogram (Wave 10: `analysis/xlg/rateCurves.ts`).
#[wasm_bindgen]
pub fn analysis_xlg_rate_histogram_typed(mins: &[f64], bounds: &[f64]) -> Vec<u32> {
    xlg_rate_histogram_typed(mins, bounds)
}

/// Zero-JSON XLG Rate Dashboard Line Table (Wave 10: `analysis/xlg/rateCurves.ts`).
#[wasm_bindgen]
pub fn analysis_xlg_rate_line_table_typed(
    km: &[f64],
    lay_days: &[f64],
    joints: &[f64],
    prod_h: &[f64],
) -> Vec<f64> {
    xlg_rate_line_table_typed(km, lay_days, joints, prod_h)
}

/// Zero-JSON XLG Rate Dashboard Downtime Split (Wave 10: `analysis/xlg/rateCurves.ts`).
#[wasm_bindgen]
pub fn analysis_xlg_rate_downtime_split_typed(
    h_flat: &[f64],
    n_rows: u32,
    n_causes: u32,
) -> Vec<f64> {
    xlg_rate_downtime_split_typed(h_flat, n_rows as usize, n_causes as usize)
}

/// Zero-JSON XLG Rate Dashboard Repair Rates (Wave 10: `analysis/xlg/rateCurves.ts`).
#[wasm_bindgen]
pub fn analysis_xlg_rate_repair_rates_typed(repairs: &[f64], joints: &[f64]) -> Vec<f64> {
    xlg_rate_repair_rates_typed(repairs, joints)
}

/// Zero-JSON XLG Rate Dashboard Activity-Location Matrix (Wave 10: `analysis/xlg/rateCurves.ts`).
#[wasm_bindgen]
pub fn analysis_xlg_rate_matrix_typed(h_flat: &[f64], n_rows: u32, n_locs: u32) -> Vec<f64> {
    xlg_rate_matrix_typed(h_flat, n_rows as usize, n_locs as usize)
}

/// Zero-JSON ALICE Resource Tagging Maturity Classifier (Wave 10: `analysis/alice/resourceLevel.ts`).
#[wasm_bindgen]
pub fn analysis_alice_resource_level_typed(
    durs: &[f64],
    asg_offsets: &[u32],
    asg_rsrc_idx: &[i32],
    asg_budgeted: &[f64],
    rsrc_is_trade: &[u8],
) -> Vec<u32> {
    alice_resource_level_typed(durs, asg_offsets, asg_rsrc_idx, asg_budgeted, rsrc_is_trade)
}

/// Zero-JSON Contract LD Exposure & Working-Day Gap Calculator (Wave 10: `analysis/contract/exposure.ts`).
#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_contract_exposure_typed(
    status_code: &[u8],
    mode_code: &[u8],
    due_val: &[f64],
    fc_val: &[f64],
    rate: &[f64],
    is_week: &[u8],
    cap: &[f64],
    grace: &[f64],
    week_mask: &[u8],
    off_days: &[i32],
    on_days: &[i32],
) -> Vec<f64> {
    contract_exposure_typed(
        status_code,
        mode_code,
        due_val,
        fc_val,
        rate,
        is_week,
        cap,
        grace,
        week_mask,
        off_days,
        on_days,
    )
}

/// Stateful WASM handle caching a parsed `AnalysisProject` (and optional comparison revision)
/// across calls, eliminating repeated JS↔WASM JSON serialization overhead on large schedules.
#[wasm_bindgen]
pub struct AnalysisSession {
    project: AnalysisProject,
    start_date: String,
    label: String,
    compare: Option<ForensicRevision>,
}

#[wasm_bindgen]
impl AnalysisSession {
    /// Create a session from a JSON `AnalysisProject`.
    #[wasm_bindgen(constructor)]
    pub fn new(project_json: &str) -> Result<AnalysisSession, String> {
        let project: AnalysisProject =
            serde_json::from_str(project_json).map_err(|e| format!("bad project JSON ({e})"))?;
        let start_date = project
            .start_date
            .clone()
            .unwrap_or_else(|| "2024-07-15".to_owned());
        Ok(Self {
            project,
            start_date,
            label: "Base".to_owned(),
            compare: None,
        })
    }

    /// Attach a comparison revision for `diff()` calls.
    pub fn set_compare(&mut self, rev_json: &str) -> Result<(), String> {
        let rev: ForensicRevision =
            serde_json::from_str(rev_json).map_err(|e| format!("bad revision JSON ({e})"))?;
        self.compare = Some(rev);
        Ok(())
    }

    /// Run DCMA 14-point on the cached project.
    pub fn dcma(&self, thresholds_json: &str) -> String {
        let thr: Option<DcmaThresholds> = if thresholds_json.is_empty() || thresholds_json == "null"
        {
            None
        } else {
            match serde_json::from_str(thresholds_json) {
                Ok(t) => Some(t),
                Err(e) => return err_json(format!("bad thresholds JSON ({e})")),
            }
        };
        serde_json::to_string(&run_dcma14(&self.project, thr.as_ref()))
            .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
    }

    /// Run EVA on the cached project (with optional `dd` / `pf` / `includeCurve` overrides).
    pub fn eva(&self, dd: Option<i32>, include_curve: bool) -> String {
        let req = EvaRequest {
            project: self.project.clone(),
            baseline: None,
            dd,
            pf: None,
            scope: None,
            material_actual_cost: 0.0,
            include_curve,
        };
        serde_json::to_string(&eva_compute(&req))
            .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
    }

    /// Run schedule & resource feasibility verification on the cached project.
    pub fn verify(&self) -> String {
        let req = VerifyRequest {
            project: self.project.clone(),
            starts: std::collections::HashMap::new(),
            finishes: std::collections::HashMap::new(),
            weights: solvarium_analysis::VerifyWeights::default(),
        };
        serde_json::to_string(&verify_schedule(&req))
            .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
    }

    /// Run forensic revision diff between the cached base project and the attached compare revision.
    pub fn diff(&self) -> String {
        let Some(ref cmp) = self.compare else {
            return err_json("no compare revision set");
        };
        let req = DiffRequest {
            base: ForensicRevision {
                label: self.label.clone(),
                start_date: self.start_date.clone(),
                project: self.project.clone(),
            },
            compare: cmp.clone(),
        };
        serde_json::to_string(&diff_revisions(&req))
            .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
    }
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_objective_mobilisation_typed(
    usage_flat: &[f64],
    stride: u32,
    n_res: u32,
    gap: u32,
) -> Vec<u32> {
    objective_mobilisation_typed(usage_flat, stride, n_res, gap)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_objective_rank_metrics_typed(
    usage_flat: &[f64],
    stride: u32,
    n_res: u32,
    act_wbs: &[i32],
    act_s: &[f64],
    act_f: &[f64],
    n_wbs: u32,
    ms_f: &[f64],
    ms_target: &[f64],
    ms_early: &[f64],
    ms_late: &[f64],
) -> Vec<f64> {
    objective_rank_metrics_typed(
        usage_flat, stride, n_res, act_wbs, act_s, act_f, n_wbs, ms_f, ms_target, ms_early, ms_late,
    )
}

#[wasm_bindgen]
pub fn analysis_scorecard_composite_typed(nos: &[u32], results: &[u8], weights: &[f64]) -> f64 {
    scorecard_composite_typed(nos, results, weights)
}

#[wasm_bindgen]
pub fn analysis_scorecard_group_cards_typed(
    cat_ids: &[u32],
    results: &[u8],
    weights: &[f64],
    n_cats: u32,
) -> Vec<f64> {
    scorecard_group_cards_typed(cat_ids, results, weights, n_cats)
}

#[wasm_bindgen]
pub fn analysis_scorecard_maturity_typed(score: f64) -> i32 {
    scorecard_maturity_typed(score)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_hlv_shift_hours_typed(
    cell_shifts: &[u32],
    a_h: &[f64],
    b_h: &[f64],
    lars: &[f64],
    bottom: &[f64],
    recover: &[f64],
    cuts_per_dive: f64,
) -> Vec<f64> {
    hlv_shift_hours_typed(cell_shifts, a_h, b_h, lars, bottom, recover, cuts_per_dive)
}

#[wasm_bindgen]
pub fn analysis_hlv_check_main_typed(
    task_is_main: &[u8],
    task_starts: &[f64],
    task_h: &[f64],
    shift_starts: &[f64],
    shift_a_h: &[f64],
    shift_b_h: &[f64],
) -> Vec<f64> {
    hlv_check_main_typed(
        task_is_main,
        task_starts,
        task_h,
        shift_starts,
        shift_a_h,
        shift_b_h,
    )
}

#[wasm_bindgen]
pub fn analysis_hlv_vessel_pool_typed(
    vessel_ids: &[u32],
    project_ids: &[u32],
    starts: &[f64],
    ends: &[f64],
    n_vessels: u32,
) -> Vec<f64> {
    hlv_vessel_pool_typed(vessel_ids, project_ids, starts, ends, n_vessels)
}

#[wasm_bindgen]
pub fn analysis_hlv_fuel_plan_typed(
    capacity: f64,
    rob: f64,
    min_frac: f64,
    leg_starts: &[f64],
    leg_hours: &[f64],
    leg_rates: &[f64],
) -> Vec<f64> {
    hlv_fuel_plan_typed(capacity, rob, min_frac, leg_starts, leg_hours, leg_rates)
}

#[wasm_bindgen]
pub fn analysis_xlg_earned_vs_planned_typed(
    day_offsets: &[f64],
    qtys: &[f64],
    plan_rate: f64,
    total: f64,
) -> Vec<f64> {
    xlg_earned_vs_planned_typed(day_offsets, qtys, plan_rate, total)
}

#[wasm_bindgen]
pub fn analysis_xlg_rate_alarm_typed(avg3: &[f64], p10: f64) -> Vec<u8> {
    xlg_rate_alarm_typed(avg3, p10)
}

#[wasm_bindgen]
pub fn analysis_xlg_weekly_report_typed(
    day_nums: &[i32],
    qtys: &[f64],
    prod_mins: &[f64],
    from_day: i32,
    to_day: i32,
) -> Vec<f64> {
    xlg_weekly_report_typed(day_nums, qtys, prod_mins, from_day, to_day)
}

#[wasm_bindgen]
pub fn analysis_hlv_lift_register_typed(
    dry: &[f64],
    rig: &[f64],
    daf: &[f64],
    cont: &[f64],
    cap: &[f64],
    has_signoff: &[u8],
) -> Vec<f64> {
    hlv_lift_register_typed(dry, rig, daf, cont, cap, has_signoff)
}

#[wasm_bindgen]
pub fn analysis_hlv_lift_kpis_typed(
    dry: &[f64],
    done_times: &[f64],
    pile_pen: &[f64],
    pile_hours: &[f64],
    from: f64,
    to: f64,
) -> Vec<f64> {
    hlv_lift_kpis_typed(dry, done_times, pile_pen, pile_hours, from, to)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_plv_lay_log_typed(
    days: &[i32],
    shifts: &[u8],
    joints: &[f64],
    rep_counts: &[u32],
    joint_len: f64,
    from_day: f64,
    to_day: f64,
    plan: f64,
) -> Vec<f64> {
    plv_lay_log_typed(
        days, shifts, joints, rep_counts, joint_len, from_day, to_day, plan,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_plv_close_out_typed(
    line_joints: &[f64],
    line_joint_len: &[f64],
    line_lay_hours: &[f64],
    shift_line: &[u32],
    shift_day: &[i32],
    shift_joints: &[f64],
    shift_reps: &[u32],
    shift_anchors: &[f64],
    threshold: f64,
) -> Vec<f64> {
    plv_close_out_typed(
        line_joints,
        line_joint_len,
        line_lay_hours,
        shift_line,
        shift_day,
        shift_joints,
        shift_reps,
        shift_anchors,
        threshold,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_plv_day_rate_typed(
    shift_days: &[i32],
    shift_joints: &[f64],
    log_days: &[i32],
    log_is_pl: &[u8],
    log_h: &[f64],
    cycle_days: &[i32],
    cycle_mins: &[f64],
    target_day: i32,
    plan: f64,
    target: f64,
) -> Vec<f64> {
    plv_day_rate_typed(
        shift_days,
        shift_joints,
        log_days,
        log_is_pl,
        log_h,
        cycle_days,
        cycle_mins,
        target_day,
        plan,
        target,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_field_downtime_summary_typed(
    vessel_ids: &[u32],
    day_ids: &[i32],
    mins: &[f64],
    group_codes: &[u8],
    weather_codes: &[u8],
    critical_flags: &[u8],
    vessel_cal: &[f64],
    vessel_rep: &[f64],
    n_vessels: u32,
) -> Vec<f64> {
    field_downtime_summary_typed(
        vessel_ids,
        day_ids,
        mins,
        group_codes,
        weather_codes,
        critical_flags,
        vessel_cal,
        vessel_rep,
        n_vessels,
    )
}

#[wasm_bindgen]
pub fn analysis_field_pob_capacity_typed(
    vessel_ids: &[u32],
    group_ids: &[u32],
    beds: &[f64],
    n_vessels: u32,
    n_groups: u32,
) -> Vec<f64> {
    field_pob_capacity_typed(vessel_ids, group_ids, beds, n_vessels, n_groups)
}

#[wasm_bindgen]
pub fn analysis_field_pob_forecast_typed(
    start_pob: &[f64],
    beds: &[f64],
    move_vessel: &[u32],
    move_day: &[i32],
    move_in: &[f64],
    move_out: &[f64],
    n_vessels: u32,
) -> Vec<f64> {
    field_pob_forecast_typed(
        start_pob,
        beds,
        move_vessel,
        move_day,
        move_in,
        move_out,
        n_vessels,
    )
}

#[wasm_bindgen]
pub fn analysis_field_pob_cert_checks_typed(
    person_ids: &[u32],
    vessel_ids: &[u32],
    bosiet_days: &[i32],
    medical_days: &[i32],
    ref_day: i32,
    lim_day: i32,
) -> Vec<i32> {
    field_pob_cert_checks_typed(
        person_ids,
        vessel_ids,
        bosiet_days,
        medical_days,
        ref_day,
        lim_day,
    )
}

#[wasm_bindgen]
pub fn analysis_cd_risk_pdates_typed(
    samples: &[f64],
    required_day: f64,
    p_values: &[f64],
) -> Vec<f64> {
    cd_risk_pdates_typed(samples, required_day, p_values)
}

#[wasm_bindgen]
pub fn analysis_cd_risk_ld_exposure_typed(
    req_days: &[f64],
    fc_days: &[f64],
    p80_days: &[f64],
    rate: f64,
    has_cap: u8,
    cap_pct: f64,
    cap_of: f64,
) -> Vec<f64> {
    cd_risk_ld_exposure_typed(req_days, fc_days, p80_days, rate, has_cap, cap_pct, cap_of)
}

#[wasm_bindgen]
pub fn analysis_cd_risk_eot_tracker_typed(
    first_days: &[i32],
    notified_days: &[i32],
    noticed_days: &[i32],
    notify_days: i32,
    notice_days: i32,
    data_date: i32,
) -> Vec<i32> {
    cd_risk_eot_tracker_typed(
        first_days,
        notified_days,
        noticed_days,
        notify_days,
        notice_days,
        data_date,
    )
}

#[wasm_bindgen]
pub fn analysis_alice_check_group_typed(
    n_nodes: u32,
    start_nodes: &[u32],
    edge_u: &[u32],
    edge_v: &[u32],
) -> Vec<u32> {
    alice_check_group_typed(n_nodes, start_nodes, edge_u, edge_v)
}

#[wasm_bindgen]
pub fn analysis_alice_spanning_forest_typed(
    n_nodes: u32,
    start_nodes: &[u32],
    edge_u: &[u32],
    edge_v: &[u32],
    use_random: u8,
    seed: u32,
) -> Vec<i32> {
    alice_spanning_forest_typed(n_nodes, start_nodes, edge_u, edge_v, use_random, seed)
}

#[wasm_bindgen]
pub fn analysis_dsv_derive_log_typed(starts: &[f64], end: f64) -> Vec<f64> {
    dsv_derive_log_typed(starts, end)
}

#[wasm_bindgen]
pub fn analysis_dsv_day_check_typed(starts: &[f64], end_refs: &[i32], end: f64) -> Vec<f64> {
    dsv_day_check_typed(starts, end_refs, end)
}

#[wasm_bindgen]
pub fn analysis_dsv_breakdowns_typed(
    starts: &[f64],
    ends: &[f64],
    cat_codes: &[u8],
    platform_ids: &[u32],
) -> Vec<f64> {
    dsv_breakdowns_typed(starts, ends, cat_codes, platform_ids)
}

#[wasm_bindgen]
pub fn analysis_dsv_charter_table_typed(
    starts: &[f64],
    ends: &[f64],
    cat_ids: &[u32],
    cat_shares: &[f64],
    claim_flags: &[u8],
    n_cats: u32,
    rate_day: f64,
) -> Vec<f64> {
    dsv_charter_table_typed(
        starts,
        ends,
        cat_ids,
        cat_shares,
        claim_flags,
        n_cats,
        rate_day,
    )
}

#[wasm_bindgen]
pub fn analysis_dsv_charter_period_typed(
    starts: &[f64],
    ends: &[f64],
    on_hire: f64,
    has_off_hire: u8,
    off_hire: f64,
) -> f64 {
    dsv_charter_period_typed(starts, ends, on_hire, has_off_hire, off_hire)
}

#[wasm_bindgen]
pub fn analysis_dsv_spool_status_typed(
    spool_kinds: &[u8],
    step_spool_ids: &[i32],
    step_weights: &[f64],
    step_prog14: &[f64],
    step_afinish: &[f64],
    step_ffinish: &[f64],
    n_spools: u32,
) -> Vec<f64> {
    dsv_spool_status_typed(
        spool_kinds,
        step_spool_ids,
        step_weights,
        step_prog14,
        step_afinish,
        step_ffinish,
        n_spools,
    )
}

#[wasm_bindgen]
pub fn analysis_dsv_tiein_counts_typed(
    spool_kinds: &[u8],
    line_ids: &[u32],
    up_gsk: &[u8],
    up_to_kind: &[u8],
    down_gsk: &[u8],
    down_to_kind: &[u8],
    n_lines: u32,
) -> Vec<u32> {
    dsv_tiein_counts_typed(
        spool_kinds,
        line_ids,
        up_gsk,
        up_to_kind,
        down_gsk,
        down_to_kind,
        n_lines,
    )
}

#[wasm_bindgen]
pub fn analysis_dsv_lift_check_typed(
    spool_kinds: &[u8],
    dry_weights: &[f64],
    swl: f64,
) -> Vec<f64> {
    dsv_lift_check_typed(spool_kinds, dry_weights, swl)
}

#[wasm_bindgen]
pub fn analysis_dsv_punch_summary_typed(
    closed_flags: &[u8],
    due_dates: &[f64],
    due_by: f64,
) -> Vec<u32> {
    dsv_punch_summary_typed(closed_flags, due_dates, due_by)
}

#[wasm_bindgen]
pub fn analysis_cd_edate_batch_typed(epoch_days: &[i32], months: &[i32]) -> Vec<i32> {
    cd_edate_batch_typed(epoch_days, months)
}

#[wasm_bindgen]
pub fn analysis_cd_ntp_chain_typed(
    stated_days: &[i32],
    has_stated: &[u8],
    intervals: &[i32],
) -> Vec<i32> {
    cd_ntp_chain_typed(stated_days, has_stated, intervals)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_cd_from_ntp_typed(
    effective_day: i32,
    months: i32,
    first_qty: &[i32],
    first_rule_days: &[i32],
    first_struck: &[u8],
    further_qty: &[i32],
    further_rule_days: &[i32],
    further_struck: &[u8],
    ext_days: &[i32],
    ext_cd: &[u8],
    ext_approved: &[u8],
) -> Vec<i32> {
    cd_from_ntp_typed(
        effective_day,
        months,
        first_qty,
        first_rule_days,
        first_struck,
        further_qty,
        further_rule_days,
        further_struck,
        ext_days,
        ext_cd,
        ext_approved,
    )
}

#[wasm_bindgen]
pub fn analysis_cd_time_to_cd_typed(
    start_days: &[i32],
    req_days: &[i32],
    data_dates: &[i32],
    has_actual: &[u8],
    fc_offsets: &[u32],
    fc_finish_days: &[i32],
) -> Vec<f64> {
    cd_time_to_cd_typed(
        start_days,
        req_days,
        data_dates,
        has_actual,
        fc_offsets,
        fc_finish_days,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_cd_register_batch_typed(
    ntp_eff_days: &[i32],
    ntp_stated_days: &[i32],
    ntp_months: &[i32],
    first_sum: &[i32],
    further_sum: &[i32],
    actual_cd1: &[i32],
    fc_cd1: &[i32],
    actual_cd2: &[i32],
    fc_cd2: &[i32],
) -> Vec<i32> {
    cd_register_batch_typed(
        ntp_eff_days,
        ntp_stated_days,
        ntp_months,
        first_sum,
        further_sum,
        actual_cd1,
        fc_cd1,
        actual_cd2,
        fc_cd2,
    )
}

#[wasm_bindgen]
pub fn analysis_cd_key_dates_typed(
    chain_days: &[i32],
    months: &[i32],
    actual_days: &[i32],
    fc_days: &[i32],
) -> Vec<i32> {
    cd_key_dates_typed(chain_days, months, actual_days, fc_days)
}

#[wasm_bindgen]
pub fn analysis_exc_check_summary_typed(outcome_codes: &[u8]) -> Vec<u32> {
    exc_check_summary_typed(outcome_codes)
}

#[wasm_bindgen]
pub fn analysis_exc_submission_calendar_typed(
    anchor_days: &[i32],
    offsets: &[i32],
    everys: &[i32],
    has_submitted: &[u8],
    has_approved: &[u8],
    data_date: i32,
) -> Vec<i32> {
    exc_submission_calendar_typed(
        anchor_days,
        offsets,
        everys,
        has_submitted,
        has_approved,
        data_date,
    )
}

#[wasm_bindgen]
pub fn analysis_exc_lookahead_typed(
    starts: &[i32],
    finishes: &[i32],
    cats: &[u8],
    done_flags: &[u8],
    early_flags: &[u8],
    from_day: i32,
    days: i32,
) -> Vec<i32> {
    exc_lookahead_typed(
        starts,
        finishes,
        cats,
        done_flags,
        early_flags,
        from_day,
        days,
    )
}

#[wasm_bindgen]
pub fn analysis_field_actuals_from_log_typed(
    row_act_ids: &[i32],
    row_starts: &[f64],
    row_ends: &[f64],
    row_is_op: &[u8],
    plan_hours: &[f64],
    has_cutoff: u8,
    cutoff: f64,
) -> Vec<f64> {
    field_actuals_from_log_typed(
        row_act_ids,
        row_starts,
        row_ends,
        row_is_op,
        plan_hours,
        has_cutoff,
        cutoff,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_field_forecast_rerun_typed(
    finish_min: f64,
    row_confirmed: &[u8],
    row_is_op: &[u8],
    row_rework: &[u8],
    row_starts: &[f64],
    row_ends: &[f64],
    row_until_min: &[f64],
    has_buffer: u8,
    buffer_rem_h: f64,
    open_off_path: &[u8],
) -> Vec<f64> {
    field_forecast_rerun_typed(
        finish_min,
        row_confirmed,
        row_is_op,
        row_rework,
        row_starts,
        row_ends,
        row_until_min,
        has_buffer,
        buffer_rem_h,
        open_off_path,
    )
}

#[wasm_bindgen]
pub fn analysis_field_in_window_typed(
    confirmed: &[u8],
    day_nos: &[i32],
    from_day: i32,
    to_day: i32,
) -> Vec<u8> {
    field_in_window_typed(confirmed, day_nos, from_day, to_day)
}

#[wasm_bindgen]
pub fn analysis_hlv_hookup_counts_typed(done_flags: &[u8]) -> Vec<f64> {
    hlv_hookup_counts_typed(done_flags)
}

#[wasm_bindgen]
pub fn analysis_hlv_hookup_delays_typed(
    targets: &[f64],
    done_flags: &[u8],
    cutoff_day: f64,
) -> Vec<f64> {
    hlv_hookup_delays_typed(targets, done_flags, cutoff_day)
}

#[wasm_bindgen]
pub fn analysis_hlv_hookup_step_plan_typed(
    targets: &[f64],
    done_flags: &[u8],
    cutoff_day: f64,
    days: f64,
) -> Vec<f64> {
    hlv_hookup_step_plan_typed(targets, done_flags, cutoff_day, days)
}

#[wasm_bindgen]
pub fn analysis_hlv_hookup_rollup_typed(
    bar_ids: &[u32],
    done_flags: &[u8],
    n_bars: u32,
) -> Vec<f64> {
    hlv_hookup_rollup_typed(bar_ids, done_flags, n_bars)
}

#[wasm_bindgen]
pub fn analysis_field_passage_plans_typed(
    step_counts: &[u32],
    done_counts: &[u32],
    cancelled_flags: &[u8],
    transit_mins: &[f64],
    lead_min: f64,
) -> Vec<f64> {
    field_passage_plans_typed(
        step_counts,
        done_counts,
        cancelled_flags,
        transit_mins,
        lead_min,
    )
}

#[wasm_bindgen]
pub fn analysis_field_handover_lags_typed(
    effective_day: i32,
    site_memo_day: i32,
    qc_memo_day: i32,
) -> Vec<i32> {
    field_handover_lags_typed(effective_day, site_memo_day, qc_memo_day)
}

#[wasm_bindgen]
pub fn analysis_field_mws_chain_typed(
    has_coa: &[u8],
    has_rfi: &[u8],
    has_install: &[u8],
    has_planned: &[u8],
) -> Vec<u8> {
    field_mws_chain_typed(has_coa, has_rfi, has_install, has_planned)
}

#[wasm_bindgen]
pub fn analysis_cd_source_spread_typed(row_offsets: &[u32], fc_days: &[i32]) -> Vec<i32> {
    cd_source_spread_typed(row_offsets, fc_days)
}

#[wasm_bindgen]
pub fn analysis_cd_driving_path_typed(
    finishes: &[f64],
    pred_offsets: &[u32],
    pred_targets: &[u32],
    target_idx: u32,
) -> Vec<i32> {
    cd_driving_path_typed(finishes, pred_offsets, pred_targets, target_idx)
}

#[wasm_bindgen]
pub fn analysis_cd_seasonal_inside_typed(
    req_mmdd: &[u32],
    from_mmdd: u32,
    to_mmdd: u32,
) -> Vec<u8> {
    cd_seasonal_inside_typed(req_mmdd, from_mmdd, to_mmdd)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_rate_to_duration_typed(
    km: f64,
    joint_m: f64,
    rate_val: f64,
    rate_basis_code: u8,
    u: f64,
    has_cross: u8,
    cross_val: f64,
    cross_basis_code: u8,
    p10: f64,
    p90: f64,
    has_held: u8,
    held_days: f64,
) -> Vec<f64> {
    rate_to_duration_typed(
        km,
        joint_m,
        rate_val,
        rate_basis_code,
        u,
        has_cross,
        cross_val,
        cross_basis_code,
        p10,
        p90,
        has_held,
        held_days,
    )
}

#[wasm_bindgen]
pub fn analysis_rate_spider_feed_typed(joints: f64, day_rate: f64) -> Vec<f64> {
    rate_spider_feed_typed(joints, day_rate)
}

#[wasm_bindgen]
pub fn analysis_rate_airl_feed_typed(
    joints: f64,
    day_rate: f64,
    factor: f64,
    first_n: f64,
) -> Vec<f64> {
    rate_airl_feed_typed(joints, day_rate, factor, first_n)
}

#[wasm_bindgen]
pub fn analysis_rate_risk_feed_typed(
    joints: f64,
    p10: f64,
    p50: f64,
    p90: f64,
    weather_on: u8,
    u: f64,
    u_free: f64,
) -> Vec<f64> {
    rate_risk_feed_typed(joints, p10, p50, p90, weather_on, u, u_free)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_rate_to_duration_batch_typed(
    kms: &[f64],
    joint_ms: &[f64],
    rate_vals: &[f64],
    rate_basis_codes: &[u8],
    us: &[f64],
    cross_vals: &[f64],
    cross_basis_codes: &[u8],
    p10s: &[f64],
    p90s: &[f64],
    held_days: &[f64],
) -> Vec<f64> {
    rate_to_duration_batch_typed(
        kms,
        joint_ms,
        rate_vals,
        rate_basis_codes,
        us,
        cross_vals,
        cross_basis_codes,
        p10s,
        p90s,
        held_days,
    )
}

#[wasm_bindgen]
pub fn analysis_rate_benchmark_typed(
    a_vals: &[f64],
    b_vals: &[f64],
    same_basis: &[u8],
    factor_vals: &[f64],
) -> Vec<f64> {
    rate_benchmark_typed(a_vals, b_vals, same_basis, factor_vals)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_rate_tender_estimate_typed(
    joint_m: f64,
    per_prod_h: f64,
    learn: f64,
    first_n: f64,
    start_end_d: f64,
    day_rate_k: f64,
    p50: f64,
    line_avgs: &[f64],
    line_kms: &[f64],
    line_prod_hd: &[f64],
) -> Vec<f64> {
    rate_tender_estimate_typed(
        joint_m,
        per_prod_h,
        learn,
        first_n,
        start_end_d,
        day_rate_k,
        p50,
        line_avgs,
        line_kms,
        line_prod_hd,
    )
}

#[wasm_bindgen]
pub fn analysis_gantt_daily_sum_series_typed(
    usage_flat: &[f64],
    n_res: u32,
    win: u32,
    is_hours: u8,
) -> Vec<f64> {
    gantt_daily_sum_series_typed(usage_flat, n_res, win, is_hours)
}

#[wasm_bindgen]
pub fn analysis_gantt_bucketize_typed(
    series: &[f64],
    cap: f64,
    bucket_mode: u8,
    day0_ms: f64,
    is_hours: u8,
) -> Vec<f64> {
    gantt_bucketize_typed(series, cap, bucket_mode, day0_ms, is_hours)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_gantt_departments_typed(
    res_dept_ids: &[u32],
    res_rates: &[f64],
    n_depts: u32,
    act_durs: &[f64],
    act_hpds: &[f64],
    act_starts: &[f64],
    act_finishes: &[f64],
    req_act_ids: &[u32],
    req_res_ids: &[u32],
    req_units: &[f64],
) -> Vec<f64> {
    gantt_departments_typed(
        res_dept_ids,
        res_rates,
        n_depts,
        act_durs,
        act_hpds,
        act_starts,
        act_finishes,
        req_act_ids,
        req_res_ids,
        req_units,
    )
}

#[wasm_bindgen]
pub fn analysis_gantt_eva_panel_typed(
    act_starts: &[f64],
    act_finishes: &[f64],
    act_bacs: &[f64],
    act_pcts: &[f64],
    data_date: i32,
    makespan: f64,
) -> Vec<f64> {
    gantt_eva_panel_typed(
        act_starts,
        act_finishes,
        act_bacs,
        act_pcts,
        data_date,
        makespan,
    )
}

// =========================================================================
// Wave 13 WASM typed-array exports (14 engines)
// =========================================================================

#[wasm_bindgen]
pub fn analysis_std_core_class_rollup_typed(cls_codes: &[i32], mins: &[f64]) -> Vec<f64> {
    std_core_class_rollup_typed(cls_codes, mins)
}

#[wasm_bindgen]
pub fn analysis_std_core_op_minutes_typed(
    matched: &[u8],
    from_min_day: &[f64],
    row_mins: &[f64],
    win_from: f64,
    win_to: f64,
) -> f64 {
    std_core_op_minutes_typed(matched, from_min_day, row_mins, win_from, win_to)
}

#[wasm_bindgen]
pub fn analysis_std_core_day_check_typed(
    stream_ids: &[u32],
    starts: &[f64],
    ends: &[f64],
    n_streams: u32,
) -> Vec<f64> {
    std_core_day_check_typed(stream_ids, starts, ends, n_streams)
}

#[wasm_bindgen]
pub fn analysis_std_core_ledger_typed(
    opening: f64,
    received: f64,
    transferred: f64,
    used: f64,
    last7: &[f64],
) -> Vec<f64> {
    std_core_ledger_typed(opening, received, transferred, used, last7)
}

#[wasm_bindgen]
pub fn analysis_std_core_to_date_typed(values: &[f64], n_days: u32, n_keys: u32) -> Vec<f64> {
    std_core_to_date_typed(values, n_days, n_keys)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_rules_apply_risk_run_typed(
    rem_days: &[f64],
    req_days: &[f64],
    d0: f64,
    iterations: u32,
    seed: i32,
    spread_min: f64,
    spread_max: f64,
    p_vals: &[f64],
) -> Vec<f64> {
    rules_apply_risk_run_typed(
        rem_days, req_days, d0, iterations, seed, spread_min, spread_max, p_vals,
    )
}

#[wasm_bindgen]
pub fn analysis_rules_apply_ld_total_typed(
    days: &[f64],
    rate: f64,
    has_cap: u8,
    cap_val: f64,
) -> Vec<f64> {
    rules_apply_ld_total_typed(days, rate, has_cap, cap_val)
}

#[wasm_bindgen]
pub fn analysis_rules_apply_eval_cd_checks_typed(
    kind: u8,
    req_days: &[i32],
    other_days: &[i32],
    has_other: &[u8],
    limit: f64,
    data_date: i32,
) -> Vec<i32> {
    rules_apply_eval_cd_checks_typed(kind, req_days, other_days, has_other, limit, data_date)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_rules_std_semver_cmp_batch_typed(
    a_maj: &[i32],
    a_min: &[i32],
    a_pat: &[i32],
    a_rel: &[u8],
    b_maj: &[i32],
    b_min: &[i32],
    b_pat: &[i32],
    b_rel: &[u8],
) -> Vec<i32> {
    rules_std_semver_cmp_batch_typed(a_maj, a_min, a_pat, a_rel, b_maj, b_min, b_pat, b_rel)
}

#[wasm_bindgen]
pub fn analysis_rules_std_section_counts_typed(sec_ids: &[u8], n_secs: u32) -> Vec<u32> {
    rules_std_section_counts_typed(sec_ids, n_secs)
}

#[wasm_bindgen]
pub fn analysis_rules_std_validate_batch_typed(
    val_nums: &[f64],
    has_num_range: &[u8],
    range_lo: &[f64],
    range_hi: &[f64],
    enum_ok: &[u8],
    has_draft: &[u8],
    has_clause: &[u8],
) -> Vec<u8> {
    rules_std_validate_batch_typed(
        val_nums,
        has_num_range,
        range_lo,
        range_hi,
        enum_ok,
        has_draft,
        has_clause,
    )
}

#[wasm_bindgen]
pub fn analysis_rules_std_km_qty_batch_typed(kms: &[f64], round_up: u8) -> Vec<f64> {
    rules_std_km_qty_batch_typed(kms, round_up)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_p6_edit_critical_path_typed(
    n_acts: u32,
    target_idx: u32,
    mode: u8,
    max_paths: u32,
    dur: &[f64],
    es: &[f64],
    ef: &[f64],
    tf: &[f64],
    pred_offsets: &[u32],
    pred_ids: &[u32],
    pred_lags: &[f64],
    succ_offsets: &[u32],
    succ_ids: &[u32],
    succ_lags: &[f64],
    res_offsets: &[u32],
    res_ids: &[u32],
) -> Vec<u8> {
    p6_edit_critical_path_typed(
        n_acts,
        target_idx,
        mode,
        max_paths,
        dur,
        es,
        ef,
        tf,
        pred_offsets,
        pred_ids,
        pred_lags,
        succ_offsets,
        succ_ids,
        succ_lags,
        res_offsets,
        res_ids,
    )
}

#[wasm_bindgen]
pub fn analysis_p6_edit_dissolve_bridge_typed(
    pred_ids: &[u32],
    pred_types: &[u8],
    pred_lags: &[f64],
    succ_ids: &[u32],
    succ_types: &[u8],
    succ_lags: &[f64],
    retain_lag: u8,
) -> Vec<f64> {
    p6_edit_dissolve_bridge_typed(
        pred_ids, pred_types, pred_lags, succ_ids, succ_types, succ_lags, retain_lag,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_xlg_book_ripple_typed(
    before_v: &[u32],
    before_s: &[i32],
    before_e: &[i32],
    after_idx: &[i32],
    after_v: &[u32],
    after_s: &[i32],
    after_e: &[i32],
    n_vessels: u32,
) -> Vec<i32> {
    xlg_book_ripple_typed(
        before_v, before_s, before_e, after_idx, after_v, after_s, after_e, n_vessels,
    )
}

#[wasm_bindgen]
pub fn analysis_xlg_book_revision_compare_typed(
    base_keys: &[u32],
    base_s: &[i32],
    base_e: &[i32],
    cmp_keys: &[u32],
    cmp_s: &[i32],
    cmp_e: &[i32],
    n_keys: u32,
) -> Vec<i32> {
    xlg_book_revision_compare_typed(base_keys, base_s, base_e, cmp_keys, cmp_s, cmp_e, n_keys)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_gantt_free_floats_typed(
    n_acts: u32,
    es: &[f64],
    ef: &[f64],
    tf: &[f64],
    act_cal: &[u32],
    cal_offsets: &[u32],
    cal_wd_before: &[i32],
    link_succ: &[u32],
    link_pred: &[u32],
    link_type: &[u8],
    link_lag: &[f64],
) -> Vec<f64> {
    gantt_free_floats_typed(
        n_acts,
        es,
        ef,
        tf,
        act_cal,
        cal_offsets,
        cal_wd_before,
        link_succ,
        link_pred,
        link_type,
        link_lag,
    )
}

#[wasm_bindgen]
pub fn analysis_gantt_split_gaps_typed(
    is_work: &[u8],
    week: &[u8],
    horizon: u32,
    day0: u32,
    s: f64,
    f: f64,
    min_gap_h: f64,
) -> Vec<i32> {
    gantt_split_gaps_typed(is_work, week, horizon, day0, s, f, min_gap_h)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_gantt_resource_deps_typed(
    n_acts: u32,
    n_res: u32,
    usage_stride: u32,
    ev_act: &[u32],
    ev_start: &[i32],
    ev_prec_start: &[i32],
    ev_delayed: &[f64],
    res_s: &[f64],
    res_f: &[f64],
    act_req_offsets: &[u32],
    act_req_res: &[u32],
    act_req_qty: &[f64],
    res_caps: &[f64],
    usage_flat: &[f64],
    act_cal: &[u32],
    cal_offsets: &[u32],
    cal_is_work: &[u8],
) -> Vec<u32> {
    gantt_resource_deps_typed(
        n_acts,
        n_res,
        usage_stride,
        ev_act,
        ev_start,
        ev_prec_start,
        ev_delayed,
        res_s,
        res_f,
        act_req_offsets,
        act_req_res,
        act_req_qty,
        res_caps,
        usage_flat,
        act_cal,
        cal_offsets,
        cal_is_work,
    )
}

#[wasm_bindgen]
pub fn analysis_gantt_non_work_bands_typed(
    is_work: &[u8],
    week: &[u8],
    horizon: u32,
    day0: u32,
    win: u32,
    ppd: f64,
) -> Vec<f64> {
    gantt_non_work_bands_typed(is_work, week, horizon, day0, win, ppd)
}

#[wasm_bindgen]
pub fn analysis_gantt_project_months_typed(day0_utc_day: i32, ts: &[i32]) -> Vec<i32> {
    gantt_project_months_typed(day0_utc_day, ts)
}

#[wasm_bindgen]
pub fn analysis_gantt_align_days_typed(
    day0_utc_day: i32,
    ts: &[i32],
    mode: u8,
    hi: u8,
) -> Vec<i32> {
    gantt_align_days_typed(day0_utc_day, ts, mode, hi)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_register_map_eval_rows_typed(
    prob_val: &[f64],
    prob_is_pct: &[u8],
    has_title: &[u8],
    has_prob_text: &[u8],
    o_val: &[f64],
    ml_val: &[f64],
    p_val: &[f64],
    has_ml_text: &[u8],
    has_acts: &[u8],
    ranged: u8,
) -> Vec<f64> {
    register_map_eval_rows_typed(
        prob_val,
        prob_is_pct,
        has_title,
        has_prob_text,
        o_val,
        ml_val,
        p_val,
        has_ml_text,
        has_acts,
        ranged,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_progress_effective_batch_typed(
    status: &[u8],
    pct_type: &[u8],
    orig_dur: &[f64],
    dur_for_rem: &[f64],
    rem_dur: &[f64],
    phys: &[f64],
    explicit_pct: &[f64],
    budgeted_units: &[f64],
    actual_units: &[f64],
) -> Vec<f64> {
    progress_effective_batch_typed(
        status,
        pct_type,
        orig_dur,
        dur_for_rem,
        rem_dur,
        phys,
        explicit_pct,
        budgeted_units,
        actual_units,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_progress_apply_batch_typed(
    cur_status: &[u8],
    pct_type: &[u8],
    act_dur: &[f64],
    cur_pct: &[f64],
    cur_rem: &[f64],
    budgeted_units: &[f64],
    act_start: &[f64],
    act_finish: &[f64],
    fallback_start: &[f64],
    patch_status: &[u8],
    patch_pct: &[f64],
    patch_rem: &[f64],
    patch_units: &[f64],
    patch_act_start: &[f64],
    patch_act_finish: &[f64],
    patch_act_cost: &[f64],
    data_date: f64,
) -> Vec<f64> {
    progress_apply_batch_typed(
        cur_status,
        pct_type,
        act_dur,
        cur_pct,
        cur_rem,
        budgeted_units,
        act_start,
        act_finish,
        fallback_start,
        patch_status,
        patch_pct,
        patch_rem,
        patch_units,
        patch_act_start,
        patch_act_finish,
        patch_act_cost,
        data_date,
    )
}

#[wasm_bindgen]
pub fn analysis_p6_progress_line_points_typed(
    es: &[f64],
    ef: &[f64],
    is_complete: &[u8],
    pct_complete: &[f64],
    data_date: f64,
) -> Vec<f64> {
    p6_progress_line_points_typed(es, ef, is_complete, pct_complete, data_date)
}

#[wasm_bindgen]
pub fn analysis_p6_spotlight_activities_typed(
    es: &[f64],
    ef: &[f64],
    start_day: f64,
    end_day: f64,
) -> Vec<u32> {
    p6_spotlight_activities_typed(es, ef, start_day, end_day)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_p6_preview_update_progress_typed(
    in_scope: &[u8],
    dur: &[f64],
    es: &[f64],
    ef: &[f64],
    status: &[u8],
    expected_finish: &[f64],
    existing_start: &[f64],
    target_dd: f64,
    honour_expected_finish: u8,
) -> Vec<f64> {
    p6_preview_update_progress_typed(
        in_scope,
        dur,
        es,
        ef,
        status,
        expected_finish,
        existing_start,
        target_dd,
        honour_expected_finish,
    )
}

#[wasm_bindgen]
pub fn analysis_p6_recalc_asg_costs_typed(
    bud: &[f64],
    act: &[f64],
    rem: &[f64],
    eff_rate: &[f64],
) -> Vec<f64> {
    p6_recalc_asg_costs_typed(bud, act, rem, eff_rate)
}

#[wasm_bindgen]
pub fn analysis_p6_dates_project_finish_typed(
    af: &[f64],
    ef: &[f64],
    rf: &[f64],
    base_ms: f64,
) -> f64 {
    p6_dates_project_finish_typed(af, ef, rf, base_ms)
}

#[wasm_bindgen]
pub fn analysis_p6_dates_day_batch_typed(ms: &[f64], finish_flags: &[u8]) -> Vec<f64> {
    p6_dates_day_batch_typed(ms, finish_flags)
}

#[wasm_bindgen]
pub fn analysis_p6_dates_delta_batch_typed(
    p6_ms: &[f64],
    eng_ms: &[f64],
    is_minute: &[u8],
    finish_flags: &[u8],
) -> Vec<f64> {
    p6_dates_delta_batch_typed(p6_ms, eng_ms, is_minute, finish_flags)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_std_plv_production_typed(
    laid_before: f64,
    joint_dm: f64,
    shift_joints: &[f64],
    shift_mins: &[f64],
    shift_fjc: &[f64],
    shift_ndt: &[f64],
    shift_acc: &[f64],
    shift_rep: &[f64],
) -> Vec<f64> {
    std_plv_production_typed(
        laid_before,
        joint_dm,
        shift_joints,
        shift_mins,
        shift_fjc,
        shift_ndt,
        shift_acc,
        shift_rep,
    )
}

#[wasm_bindgen]
pub fn analysis_std_plv_line_quantity_typed(
    joint_dm: f64,
    joints: &[f64],
    laid_j: &[f64],
    repairs: &[f64],
    lay_min: &[f64],
) -> Vec<f64> {
    std_plv_line_quantity_typed(joint_dm, joints, laid_j, repairs, lay_min)
}

#[wasm_bindgen]
pub fn analysis_std_plv_balance_days_typed(balance: f64, avg7: f64, cutoff_min: f64) -> Vec<f64> {
    std_plv_balance_days_typed(balance, avg7, cutoff_min)
}

#[wasm_bindgen]
pub fn analysis_std_plv_special_ops_typed(
    is_ar: &[u8],
    abandon_min: &[f64],
    recover_min: &[f64],
) -> Vec<f64> {
    std_plv_special_ops_typed(is_ar, abandon_min, recover_min)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_std_hlv_lift_register_typed(
    dry: &[f64],
    rig: &[f64],
    daf: &[f64],
    cont: &[f64],
    cap: &[f64],
    status_set: &[u8],
    has_coa: &[u8],
    set_min: &[f64],
    flag_at: f64,
    from_min: f64,
    to_min: f64,
) -> Vec<f64> {
    std_hlv_lift_register_typed(
        dry, rig, daf, cont, cap, status_set, has_coa, set_min, flag_at, from_min, to_min,
    )
}

#[wasm_bindgen]
pub fn analysis_std_hlv_pile_register_typed(step_codes: &[u8], n_piles: u32) -> Vec<u32> {
    std_hlv_pile_register_typed(step_codes, n_piles)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_std_hlv_hookup_typed(
    items: &[f64],
    fitup: &[f64],
    weld: &[f64],
    visual: &[f64],
    ndt: &[f64],
    paint: &[f64],
    other_done: &[f64],
    other_appl: &[f64],
) -> Vec<f64> {
    std_hlv_hookup_typed(
        items, fitup, weld, visual, ndt, paint, other_done, other_appl,
    )
}

#[wasm_bindgen]
pub fn analysis_std_hlv_weighted_wbs_typed(
    jacket_pts: &[f64],
    piles: &[f64],
    topside: &[f64],
    platform_pts: f64,
    pile_pts: f64,
    max_piles: f64,
) -> Vec<f64> {
    std_hlv_weighted_wbs_typed(
        jacket_pts,
        piles,
        topside,
        platform_pts,
        pile_pts,
        max_piles,
    )
}

#[wasm_bindgen]
pub fn analysis_std_hlv_limit_windows_typed(
    hs: &[f64],
    wind: &[f64],
    curr: &[f64],
    lim_hs: f64,
    lim_wind: f64,
    lim_curr: f64,
) -> Vec<u32> {
    std_hlv_limit_windows_typed(hs, wind, curr, lim_hs, lim_wind, lim_curr)
}

#[wasm_bindgen]
pub fn analysis_std_hlv_downtime_flags_typed(
    is_downtime: &[u8],
    is_wx: &[u8],
    is_critical: &[u8],
    wx_agreed: &[u8],
    mins: &[f64],
) -> Vec<f64> {
    std_hlv_downtime_flags_typed(is_downtime, is_wx, is_critical, wx_agreed, mins)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_std_dsv_dive_log_typed(
    ls: &[f64],
    rb: &[f64],
    lb: &[f64],
    rs: &[f64],
    depth: &[f64],
    is_surd: &[u8],
    diver_ids: &[u32],
    standby_ids: &[u32],
    n_divers: u32,
    surd_min: f64,
    min_interval_min: f64,
) -> Vec<f64> {
    std_dsv_dive_log_typed(
        ls,
        rb,
        lb,
        rs,
        depth,
        is_surd,
        diver_ids,
        standby_ids,
        n_divers,
        surd_min,
        min_interval_min,
    )
}

#[wasm_bindgen]
pub fn analysis_std_dsv_spool_progress_typed(
    new_c: &[f64],
    inst_c: &[f64],
    rem_c: &[f64],
    remd_c: &[f64],
    weight: &[f64],
    pct: &[f64],
    punch: &[f64],
) -> Vec<f64> {
    std_dsv_spool_progress_typed(new_c, inst_c, rem_c, remd_c, weight, pct, punch)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_std_dsv_simops_conflicts_typed(
    dive_zone: &[u32],
    dive_from: &[f64],
    dive_to: &[f64],
    other_zone: &[u32],
    other_unit: &[u32],
    other_from: &[f64],
    other_to: &[f64],
    rule_zone: &[u32],
    excl_offsets: &[u32],
    excl_units: &[u32],
) -> Vec<u32> {
    std_dsv_simops_conflicts_typed(
        dive_zone,
        dive_from,
        dive_to,
        other_zone,
        other_unit,
        other_from,
        other_to,
        rule_zone,
        excl_offsets,
        excl_units,
    )
}

// =========================================================================
// Wave 14 (16 engines: 97 total)
// =========================================================================

#[wasm_bindgen]
pub fn analysis_timecost_accel_price_cuts_typed(
    act_cut: &[f64],
    opt_offsets: &[u32],
    opt_cap: &[f64],
    opt_mode_step: &[u8],
    opt_total: &[f64],
    opt_slope: &[f64],
) -> Vec<f64> {
    timecost_accel_price_cuts_typed(
        act_cut,
        opt_offsets,
        opt_cap,
        opt_mode_step,
        opt_total,
        opt_slope,
    )
}

#[wasm_bindgen]
pub fn analysis_timecost_accel_snap_picks_typed(
    caps: &[f64],
    pick_on: &[u8],
    pick_cut: &[f64],
    opt_offsets: &[u32],
    opt_cap: &[f64],
    step_mode: u8,
) -> Vec<f64> {
    timecost_accel_snap_picks_typed(caps, pick_on, pick_cut, opt_offsets, opt_cap, step_mode)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_quality_cleanse_rank_cands_typed(
    n: u32,
    live: &[u8],
    es: &[f64],
    ef: &[f64],
    wbs_id: &[u32],
    wbs1_id: &[u32],
    reach_off: &[u32],
    reach_to: &[u32],
    have_off: &[u32],
    have_to: &[u32],
    query_idx: &[u32],
    is_succ_mode: u8,
    excl_id: i32,
    cand_n: u32,
) -> Vec<i32> {
    quality_cleanse_rank_cands_typed(
        n as usize,
        live,
        es,
        ef,
        wbs_id,
        wbs1_id,
        reach_off,
        reach_to,
        have_off,
        have_to,
        query_idx,
        is_succ_mode,
        excl_id,
        cand_n,
    )
}

#[wasm_bindgen]
pub fn analysis_report_movement(
    prior_finish: &[f64],
    finish: &[f64],
    prior_float: &[f64],
    total_float: &[f64],
) -> Vec<f64> {
    solvarium_analysis::report_movement::report_movement(
        prior_finish,
        finish,
        prior_float,
        total_float,
    )
}

#[wasm_bindgen]
pub fn analysis_reports_portfolio_score_sub_typed(
    find_status: &[u8],
    find_cat_mask: &[u8],
    find_is_hard: &[u8],
    cat_mins: &[f64],
    min_score: f64,
    score: f64,
) -> Vec<f64> {
    reports_portfolio_score_sub_typed(
        find_status,
        find_cat_mask,
        find_is_hard,
        cat_mins,
        min_score,
        score,
    )
}

#[wasm_bindgen]
pub fn analysis_reports_portfolio_top_risks_typed(
    is_closed: &[u8],
    scores: &[f64],
    threshold: f64,
) -> Vec<u32> {
    reports_portfolio_top_risks_typed(is_closed, scores, threshold)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_handover_delay_split_typed(
    ev_party: &[u8],
    ev_concurrent: &[u8],
    ev_impact: &[f64],
    eval_finish_wd: f64,
    baseline_wd: f64,
    ab_completion_wd: f64,
    eot_awarded: f64,
    base_target_wd: f64,
    ld_per_day: f64,
    ld_cap: f64,
    gross_ld_exposure: f64,
    daily_indirect_cost: f64,
) -> Vec<f64> {
    handover_delay_split_typed(
        ev_party,
        ev_concurrent,
        ev_impact,
        eval_finish_wd,
        baseline_wd,
        ab_completion_wd,
        eot_awarded,
        base_target_wd,
        ld_per_day,
        ld_cap,
        gross_ld_exposure,
        daily_indirect_cost,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_simple_brief_kpis_typed(
    costs: &[f64],
    pcts: &[f64],
    actual_costs: &[f64],
    bl_starts: &[f64],
    bl_finishes: &[f64],
    sched_starts: &[f64],
    sched_finishes: &[f64],
    tfs: &[f64],
    dd: f64,
    makespan_finish_day: f64,
) -> Vec<f64> {
    simple_brief_kpis_typed(
        costs,
        pcts,
        actual_costs,
        bl_starts,
        bl_finishes,
        sched_starts,
        sched_finishes,
        tfs,
        dd,
        makespan_finish_day,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_simple_brief_scurve_typed(
    costs: &[f64],
    durs: &[f64],
    pcts: &[f64],
    starts: &[f64],
    finishes: &[f64],
    dd: f64,
    span: f64,
    points_count: u32,
) -> Vec<f64> {
    simple_brief_scurve_typed(costs, durs, pcts, starts, finishes, dd, span, points_count)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_forensics_monthly_metrics_typed(
    is_loe: &[u8],
    in_base: &[u8],
    mile_kind: &[u8],
    started: &[u8],
    done: &[u8],
    underway: &[u8],
    bl_start_day: &[i32],
    bl_fin_day: &[i32],
    cur_tf: &[f64],
    base_dur: &[f64],
    cur_span: &[f64],
    from_day: i32,
    to_day: i32,
    near_wd: f64,
) -> Vec<f64> {
    forensics_monthly_metrics_typed(
        is_loe,
        in_base,
        mile_kind,
        started,
        done,
        underway,
        bl_start_day,
        bl_fin_day,
        cur_tf,
        base_dur,
        cur_span,
        from_day,
        to_day,
        near_wd,
    )
}

#[wasm_bindgen]
pub fn analysis_forensics_diff_match_typed(
    a_id: &[u32],
    b_id: &[u32],
    a_nw: &[u32],
    b_nw: &[u32],
) -> Vec<i32> {
    forensics_diff_match_typed(a_id, b_id, a_nw, b_nw)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_forensics_diff_numeric_typed(
    dur_a: &[f64],
    dur_b: &[f64],
    rem_a: &[f64],
    rem_b: &[f64],
    tf_a: &[f64],
    tf_b: &[f64],
    active_a: &[u8],
    active_b: &[u8],
    is_loe_both: &[u8],
) -> Vec<u8> {
    forensics_diff_numeric_typed(
        dur_a,
        dur_b,
        rem_a,
        rem_b,
        tf_a,
        tf_b,
        active_a,
        active_b,
        is_loe_both,
    )
}

#[wasm_bindgen]
pub fn analysis_quality_ribbon_scores_typed(results: &[u8], n_rows: u32, n_cols: u32) -> Vec<i32> {
    quality_ribbon_scores_typed(results, n_rows, n_cols)
}

#[wasm_bindgen]
pub fn analysis_quality_ribbon_order_typed(ranks: &[u8], nums: &[f64]) -> Vec<u32> {
    quality_ribbon_order_typed(ranks, nums)
}

#[wasm_bindgen]
pub fn analysis_forensics_eot_add_wd_batch_typed(
    start_days: &[i32],
    deltas: &[i32],
    week_mask: u8,
    off_days: &[i32],
    on_days: &[i32],
) -> Vec<i32> {
    forensics_eot_add_wd_batch_typed(start_days, deltas, week_mask, off_days, on_days)
}

#[wasm_bindgen]
pub fn analysis_forensics_eot_wd_between_batch_typed(
    a_days: &[i32],
    b_days: &[i32],
    week_mask: u8,
    off_days: &[i32],
    on_days: &[i32],
) -> Vec<i32> {
    forensics_eot_wd_between_batch_typed(a_days, b_days, week_mask, off_days, on_days)
}

#[wasm_bindgen]
pub fn analysis_forensics_eot_totals_typed(
    ms_offsets: &[u32],
    claimed: &[f64],
    awarded: &[f64],
    status_code: &[u8],
    notice_days: &[f64],
    limit_days: &[f64],
) -> Vec<f64> {
    forensics_eot_totals_typed(
        ms_offsets,
        claimed,
        awarded,
        status_code,
        notice_days,
        limit_days,
    )
}

#[wasm_bindgen]
pub fn analysis_forensics_halfstep_delta_typed(
    a_days: &[i32],
    s_days: &[i32],
    b_days: &[i32],
    week_mask: u8,
    off_days: &[i32],
    on_days: &[i32],
) -> Vec<i32> {
    forensics_halfstep_delta_typed(a_days, s_days, b_days, week_mask, off_days, on_days)
}

#[wasm_bindgen]
pub fn analysis_forensics_halfstep_plan_changes_typed(
    cats: &[u8],
    fields: &[u8],
    fkeys: &[u8],
) -> Vec<u32> {
    forensics_halfstep_plan_changes_typed(cats, fields, fkeys)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_parity_certify_fixedpoint_typed(
    n: u32,
    live: &[u8],
    late_carrier: &[u8],
    status: &[u8],
    has_exp_end: &[u8],
    not_start_ok: &[u8],
    not_late_ok: &[u8],
    has_mand: &[u8],
    stale_cal: &[u8],
    dd_idx: &[f64],
    es_idx: &[f64],
    ls_idx: &[f64],
    lf_idx: &[f64],
    dur: &[f64],
    max_in_idx: &[f64],
    fin_lim_idx: &[f64],
    has_scd_end: u8,
    retained_logic: u8,
    pred_off: &[u32],
    pred_from: &[u32],
    pred_aref_idx: &[f64],
    succ_off: &[u32],
    succ_to: &[u32],
    succ_type: &[u8],
    succ_arls_idx: &[f64],
    succ_same_cal: &[u8],
    succ_lag: &[f64],
    lag_cal_blocked: u8,
    has_ext_ref_eq_es: &[u8],
    has_ext_rls_eq_lf: &[u8],
    has_fin_eq_lf: &[u8],
    ext_rls_all_have_arls: &[u8],
    ext_rls_all_lt: &[u8],
) -> Vec<u32> {
    parity_certify_fixedpoint_typed(
        n as usize,
        live,
        late_carrier,
        status,
        has_exp_end,
        not_start_ok,
        not_late_ok,
        has_mand,
        stale_cal,
        dd_idx,
        es_idx,
        ls_idx,
        lf_idx,
        dur,
        max_in_idx,
        fin_lim_idx,
        has_scd_end,
        retained_logic,
        pred_off,
        pred_from,
        pred_aref_idx,
        succ_off,
        succ_to,
        succ_type,
        succ_arls_idx,
        succ_same_cal,
        succ_lag,
        lag_cal_blocked,
        has_ext_ref_eq_es,
        has_ext_rls_eq_lf,
        has_fin_eq_lf,
        ext_rls_all_have_arls,
        ext_rls_all_lt,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_risk_hour_kernel_fwd_typed(
    order: &[i32],
    typ: &[u8],
    st: &[u8],
    dur: &[f64],
    a_start: &[f64],
    a_end: &[f64],
    ext_es: &[f64],
    has_cstr: &[u8],
    date_cstr: &[u8],
    task_cal: &[u32],
    p_s: &[i32],
    p_from: &[i32],
    p_type: &[u8],
    p_lag: &[f64],
    p_off: &[u8],
    p_cal: &[u32],
    cstr_off: &[u32],
    cstr_kind: &[u8],
    cstr_t: &[f64],
    cal_seg_off: &[u32],
    seg_starts: &[f64],
    seg_ends: &[f64],
    seg_cum: &[f64],
    unit_ms: f64,
    dd: f64,
    override_flag: u8,
    ext_start: u8,
) -> Vec<f64> {
    risk_hour_kernel_fwd_typed(
        order,
        typ,
        st,
        dur,
        a_start,
        a_end,
        ext_es,
        has_cstr,
        date_cstr,
        task_cal,
        p_s,
        p_from,
        p_type,
        p_lag,
        p_off,
        p_cal,
        cstr_off,
        cstr_kind,
        cstr_t,
        cal_seg_off,
        seg_starts,
        seg_ends,
        seg_cum,
        unit_ms,
        dd,
        override_flag,
        ext_start,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_gantt_interrupt_batch_typed(
    stage_off: &[u32],
    stage_pct: &[f64],
    piece_s: &[f64],
    piece_f: &[f64],
    pause_off: &[u32],
    pause_x0: &[f64],
    pause_x1: &[f64],
    work_dur: &[f64],
    ppd: f64,
    merge_px: f64,
) -> Vec<f64> {
    gantt_interrupt_batch_typed(
        stage_off, stage_pct, piece_s, piece_f, pause_off, pause_x0, pause_x1, work_dur, ppd,
        merge_px,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_progress_status_conflicts_typed(
    act_exists: &[u8],
    act_status: &[u8],
    act_start: &[f64],
    act_finish: &[f64],
    prot_status: &[u8],
    prot_start: &[u8],
    prot_finish: &[u8],
    row_pct: &[f64],
    row_start: &[f64],
    row_finish: &[f64],
    row_as_of: &[f64],
    is_partial: u8,
) -> Vec<u8> {
    progress_status_conflicts_typed(
        act_exists,
        act_status,
        act_start,
        act_finish,
        prot_status,
        prot_start,
        prot_finish,
        row_pct,
        row_start,
        row_finish,
        row_as_of,
        is_partial,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_three_scenarios_batch_typed(
    model_code: u8,
    cw: u8,
    q_pct: &[f64],
    hpd: &[f64],
    dur: &[f64],
    fin: &[f64],
    given: &[f64],
    target_day: &[f64],
    cost: &[f64],
    units_sum: &[f64],
    npv: &[f64],
    irr: &[f64],
    has_crit: &[u8],
    crit_wb: &[f64],
    ml_idx: &[f64],
) -> Vec<f64> {
    three_scenarios_batch_typed(
        model_code, cw, q_pct, hpd, dur, fin, given, target_day, cost, units_sum, npv, irr,
        has_crit, crit_wb, ml_idx,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_solution_metrics_batch_typed(
    res_off: &[u32],
    is_lab: &[u8],
    direct: &[f64],
    idle: &[f64],
    util: &[f64],
    busy_ud: &[f64],
    n_acts: &[u32],
    n_crit: &[u32],
    cpm_ok: &[u8],
) -> Vec<f64> {
    solution_metrics_batch_typed(
        res_off, is_lab, direct, idle, util, busy_ud, n_acts, n_crit, cpm_ok,
    )
}

// ============================ Wave 15 (18 engines) ============================

#[wasm_bindgen]
pub fn analysis_spider_rsc_segments_batch_typed(
    cal_starts: &[f64],
    cal_ends: &[f64],
    unit: f64,
    q_starts: &[f64],
    q_counts: &[f64],
) -> Vec<f64> {
    spider_rsc_segments_batch_typed(cal_starts, cal_ends, unit, q_starts, q_counts)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_spider_rsc_first_conflict_typed(
    seg_s: &[f64],
    seg_e: &[f64],
    occ_s: &[f64],
    occ_e: &[f64],
    occ_u: &[f64],
    occ_seg_off: &[u32],
    occ_seg_s: &[f64],
    occ_seg_e: &[f64],
    av_s: &[f64],
    av_f: &[f64],
    av_cap: &[f64],
    req: f64,
    cap: f64,
    span_occ: u8,
) -> Vec<f64> {
    spider_rsc_first_conflict_typed(
        seg_s,
        seg_e,
        occ_s,
        occ_e,
        occ_u,
        occ_seg_off,
        occ_seg_s,
        occ_seg_e,
        av_s,
        av_f,
        av_cap,
        req,
        cap,
        span_occ,
    )
}

#[wasm_bindgen]
pub fn analysis_spider_rsc_team_weights_batch_typed(
    share: &[f64],
    lag: &[f64],
    member_prod_sum: &[f64],
    dd: f64,
) -> Vec<f64> {
    spider_rsc_team_weights_batch_typed(share, lag, member_prod_sum, dd)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_risk_mc_stats_batch_typed(
    finish0: &[i32],
    idx_before: &[i32],
    cost: &[f64],
    d_sum: &[f64],
    d_sq: &[f64],
    dx_c: &[f64],
    dx_t: &[f64],
    spans: &[f64],
    every: u32,
) -> Vec<f64> {
    risk_mc_stats_batch_typed(
        finish0, idx_before, cost, d_sum, d_sq, dx_c, dx_t, spans, every,
    )
}

#[wasm_bindgen]
pub fn analysis_risk_mc_fnv_i32_typed(init_h: u32, vals: &[i32]) -> u32 {
    risk_mc_fnv_i32_typed(init_h, vals)
}

#[wasm_bindgen]
pub fn analysis_quality_metrics_composite_typed(
    result_codes: &[u8],
    weights: &[f64],
    severities: &[f64],
    gates: &[u8],
) -> Vec<f64> {
    quality_metrics_composite_typed(result_codes, weights, severities, gates)
}

#[wasm_bindgen]
pub fn analysis_quality_metrics_alice_chain_typed(
    n_acts: u32,
    is_crit: &[u8],
    start_idx: i32,
    sink_idx: i32,
    link_from: &[u32],
    link_to: &[u32],
) -> Vec<u8> {
    quality_metrics_alice_chain_typed(n_acts, is_crit, start_idx, sink_idx, link_from, link_to)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_quality_metrics_start_peak_and_cost_var_typed(
    es: &[f64],
    dur: &[f64],
    incomplete: &[u8],
    is_loe: &[u8],
    open_only: u8,
    bac: &[f64],
    pct: &[f64],
    act_cost: &[f64],
) -> Vec<f64> {
    quality_metrics_start_peak_and_cost_var_typed(
        es, dur, incomplete, is_loe, open_only, bac, pct, act_cost,
    )
}

#[wasm_bindgen]
pub fn analysis_parity_network_open_ends_and_wbs_typed(
    task_type: &[u8],
    task_status: &[u8],
    task_wbs_idx: &[i32],
    wbs_parent_idx: &[i32],
    link_from: &[u32],
    link_to: &[u32],
) -> Vec<u32> {
    parity_network_open_ends_and_wbs_typed(
        task_type,
        task_status,
        task_wbs_idx,
        wbs_parent_idx,
        link_from,
        link_to,
    )
}

#[wasm_bindgen]
pub fn analysis_timecost_costs_ld_batch_typed(
    ld_rate: f64,
    ld_cap: f64,
    ld_wd: f64,
    steps_wd: &[f64],
) -> Vec<f64> {
    timecost_costs_ld_batch_typed(ld_rate, ld_cap, ld_wd, steps_wd)
}

#[wasm_bindgen]
pub fn analysis_timecost_costs_spread_union_typed(
    n_acts: u32,
    spread_off: &[u32],
    day_rates: &[f64],
    act_idx: &[u32],
    iv_start: &[f64],
    iv_finish: &[f64],
) -> Vec<f64> {
    timecost_costs_spread_union_typed(n_acts, spread_off, day_rates, act_idx, iv_start, iv_finish)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_spider_level_stretch_durations_typed(
    base_dur: &[f64],
    cur_dur: &[f64],
    unit: f64,
    asg_off: &[u32],
    a_units: &[f64],
    a_min: &[f64],
    step_off: &[u32],
    step_s: &[f64],
    step_f: &[f64],
    step_u: &[f64],
) -> Vec<f64> {
    spider_level_stretch_durations_typed(
        base_dur, cur_dur, unit, asg_off, a_units, a_min, step_off, step_s, step_f, step_u,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_risk_register_scores_and_heat_typed(
    prob: &[f64],
    post_prob: &[f64],
    ml: &[f64],
    post_ml: &[f64],
    is_weather: &[u8],
    id_num: &[f64],
    use_post: u8,
) -> Vec<f64> {
    risk_register_scores_and_heat_typed(prob, post_prob, ml, post_ml, is_weather, id_num, use_post)
}

#[wasm_bindgen]
pub fn analysis_risk_register_conflict_days_typed(
    res_cap: &[f64],
    res_off: &[u32],
    span_es: &[i32],
    span_ef: &[i32],
    span_qty: &[f64],
) -> Vec<f64> {
    risk_register_conflict_days_typed(res_cap, res_off, span_es, span_ef, span_qty)
}

#[wasm_bindgen]
pub fn analysis_forensics_tia_float_paths_typed(
    tf_base: &[f64],
    tf_imp: &[f64],
    pred_off: &[u32],
    pred_idx: &[u32],
) -> Vec<f64> {
    forensics_tia_float_paths_typed(tf_base, tf_imp, pred_off, pred_idx)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_forensics_tia_overlay_sort_typed(
    skip: &[u8],
    is_fragnet: &[u8],
    imp_s: &[f64],
    imp_f: &[f64],
    base_s: &[f64],
    base_f: &[f64],
    id_rank: &[u32],
    max_rows: u32,
) -> Vec<f64> {
    forensics_tia_overlay_sort_typed(
        skip, is_fragnet, imp_s, imp_f, base_s, base_f, id_rank, max_rows,
    )
}

#[wasm_bindgen]
pub fn analysis_gen_generate_tarjan_scc_typed(
    n_nodes: u32,
    link_from: &[u32],
    link_to: &[u32],
) -> Vec<u32> {
    gen_generate_tarjan_scc_typed(n_nodes, link_from, link_to)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_gen_generate_hours_batch_typed(
    leaf_off: &[u32],
    scope_qty: &[f64],
    scope_unit_cost: &[f64],
    daily_output: &[f64],
    crew: &[f64],
    meth_hours: &[f64],
    hpd: f64,
    def_h: f64,
) -> Vec<f64> {
    gen_generate_hours_batch_typed(
        leaf_off,
        scope_qty,
        scope_unit_cost,
        daily_output,
        crew,
        meth_hours,
        hpd,
        def_h,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_spider_optimize_verify_occ_typed(
    res_seg_off: &[u32],
    seg_s: &[f64],
    seg_e: &[f64],
    seg_u: &[f64],
    res_av_off: &[u32],
    av_s: &[f64],
    av_f: &[f64],
    av_cap: &[f64],
    res_cap: &[f64],
    res_use: &[u8],
) -> Vec<f64> {
    spider_optimize_verify_occ_typed(
        res_seg_off,
        seg_s,
        seg_e,
        seg_u,
        res_av_off,
        av_s,
        av_f,
        av_cap,
        res_cap,
        res_use,
    )
}

#[wasm_bindgen]
pub fn analysis_spider_optimize_score_typed(
    units: &[f64],
    sum_fin: &[f64],
    n_real: u32,
) -> Vec<f64> {
    spider_optimize_score_typed(units, sum_fin, n_real)
}

#[wasm_bindgen]
pub fn analysis_spider_parity_score_batch_typed(
    live: &[f64],
    exp: &[f64],
    present: &[u8],
    tol_h: f64,
) -> Vec<f64> {
    spider_parity_score_batch_typed(live, exp, present, tol_h)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_schedgen_generate_peak_caps_typed(
    n_res: u32,
    makespan: u32,
    act_es: &[i32],
    act_ef: &[i32],
    act_dur: &[f64],
    req_off: &[u32],
    req_res: &[u32],
    req_qty: &[f64],
    res_rate: &[f64],
    mat_cost_per_act: &[f64],
    is_ms: &[u8],
) -> Vec<f64> {
    schedgen_generate_peak_caps_typed(
        n_res,
        makespan,
        act_es,
        act_ef,
        act_dur,
        req_off,
        req_res,
        req_qty,
        res_rate,
        mat_cost_per_act,
        is_ms,
    )
}

#[wasm_bindgen]
pub fn analysis_schedgen_library_merge_stats_typed(
    na: &[f64],
    ma: &[f64],
    sa: &[f64],
    nb: &[f64],
    mb: &[f64],
    sb: &[f64],
) -> Vec<f64> {
    schedgen_library_merge_stats_typed(na, ma, sa, nb, mb, sb)
}

#[wasm_bindgen]
pub fn analysis_gen_scope_sets_range_match_typed(
    scope_val: &[f64],
    scope_qty: &[f64],
    scope_unit_cost: &[f64],
    zone_from: &[f64],
    zone_to: &[f64],
) -> Vec<f64> {
    gen_scope_sets_range_match_typed(scope_val, scope_qty, scope_unit_cost, zone_from, zone_to)
}

#[wasm_bindgen]
pub fn analysis_spider_drag_compute_hours_typed(
    a_val: &[f64],
    b_val: &[f64],
    mean_day: &[f64],
    valid: &[u8],
    u_per_hour: f64,
    is_24h: u8,
    is_backward: u8,
) -> Vec<f64> {
    spider_drag_compute_hours_typed(
        a_val,
        b_val,
        mean_day,
        valid,
        u_per_hour,
        is_24h,
        is_backward,
    )
}

#[wasm_bindgen]
pub fn analysis_spider_drag_adjust_bounds_typed(
    adj_off: &[u32],
    pred_is_start: &[u8],
    pred_w: &[f64],
    sb_init: &[f64],
    floor_dur: &[f64],
    cur_dur: &[f64],
) -> Vec<f64> {
    spider_drag_adjust_bounds_typed(adj_off, pred_is_start, pred_w, sb_init, floor_dur, cur_dur)
}

#[wasm_bindgen]
pub fn analysis_forensics_windows_longest_path_typed(
    skip: &[u8],
    st_arr: &[f64],
    ef_arr: &[f64],
    pred_off: &[u32],
    pred_idx: &[u32],
    pred_implied: &[f64],
    end_idx: i32,
) -> Vec<u32> {
    forensics_windows_longest_path_typed(
        skip,
        st_arr,
        ef_arr,
        pred_off,
        pred_idx,
        pred_implied,
        end_idx,
    )
}

#[wasm_bindgen]
pub fn analysis_tlchart_derive_bands_typed(xs: &[f64], xf: &[f64]) -> Vec<f64> {
    tlchart_derive_bands_typed(xs, xf)
}

#[wasm_bindgen]
pub fn analysis_tlchart_derive_geometry_bands_typed(from: f64, to: f64, count: u32) -> Vec<f64> {
    tlchart_derive_geometry_bands_typed(from, to, count)
}

#[wasm_bindgen]
pub fn analysis_gen_period_map_typed(
    zone_act_off: &[u32],
    act_s: &[f64],
    act_f: &[f64],
    base_s: &[f64],
    base_f: &[f64],
    col_to: &[f64],
    has_base: u8,
) -> Vec<u32> {
    gen_period_map_typed(zone_act_off, act_s, act_f, base_s, base_f, col_to, has_base)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_gen_period_task_report_typed(
    col_from: &[i32],
    col_to: &[i32],
    act_s: &[i32],
    act_f: &[i32],
    act_cost: &[f64],
    act_qty: &[f64],
    act_labour_rate: &[f64],
    act_cal: &[u32],
    cal_wd_off: &[u32],
    cal_idx_before: &[i32],
) -> Vec<f64> {
    gen_period_task_report_typed(
        col_from,
        col_to,
        act_s,
        act_f,
        act_cost,
        act_qty,
        act_labour_rate,
        act_cal,
        cal_wd_off,
        cal_idx_before,
    )
}

// ============================================================================
// Wave 16 — 24 Analysis & SchedGen Engines (zero-JSON typed buffers)
// ============================================================================

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_gen_regen_classify_typed(
    old_has_gen: &[u8],
    old_started: &[u8],
    old_match_leaf: &[i32],
    old_dur: &[f64],
    old_has_gen_dur: &[u8],
    old_gen_dur: &[f64],
    old_gen_hours: &[f64],
    old_gen_qty: &[f64],
    old_gen_cost: &[f64],
    leaf_hours: &[f64],
    leaf_qty: &[f64],
    leaf_cost: &[f64],
    hpd: f64,
    remove_unstarted: u8,
) -> Vec<f64> {
    gen_regen_classify_typed(
        old_has_gen,
        old_started,
        old_match_leaf,
        old_dur,
        old_has_gen_dur,
        old_gen_dur,
        old_gen_hours,
        old_gen_qty,
        old_gen_cost,
        leaf_hours,
        leaf_qty,
        leaf_cost,
        hpd,
        remove_unstarted,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_gen_regen_links_diff_typed(
    old_act: &[u32],
    old_is_gen: &[u8],
    old_pred_alive: &[u8],
    old_keep_old: &[u8],
    old_key: &[i32],
    old_lag: &[f64],
    old_lag_h: &[f64],
    fresh_act: &[u32],
    fresh_key: &[i32],
    fresh_lag: &[f64],
    fresh_lag_h: &[f64],
) -> Vec<u32> {
    gen_regen_links_diff_typed(
        old_act,
        old_is_gen,
        old_pred_alive,
        old_keep_old,
        old_key,
        old_lag,
        old_lag_h,
        fresh_act,
        fresh_key,
        fresh_lag,
        fresh_lag_h,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_schedgen_enrich_calc_typed(
    act_dur: &[f64],
    act_has_vol: &[u8],
    act_vol: &[f64],
    prod: &[f64],
    ro: &[f64],
    rp: &[f64],
    crew_off: &[u32],
    crew_units: &[f64],
    crew_rate: &[f64],
    mat_off: &[u32],
    mat_per: &[f64],
    mat_price: &[f64],
) -> Vec<f64> {
    schedgen_enrich_calc_typed(
        act_dur,
        act_has_vol,
        act_vol,
        prod,
        ro,
        rp,
        crew_off,
        crew_units,
        crew_rate,
        mat_off,
        mat_per,
        mat_price,
    )
}

#[wasm_bindgen]
pub fn analysis_schedgen_enrich_missing_links_typed(
    act_has_pred: &[u8],
    act_type: &[i32],
    n_types: u32,
    succ_matrix: &[u32],
) -> Vec<i32> {
    schedgen_enrich_missing_links_typed(act_has_pred, act_type, n_types, succ_matrix)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_parity_benchmark_score_typed(
    stored_s: &[f64],
    app_s: &[f64],
    stored_f: &[f64],
    app_f: &[f64],
    stored_tf: &[f64],
    app_tf: &[f64],
    stored_cost: &[f64],
    app_cost: &[f64],
    is_p6_day: &[u8],
    tol_date_ms: f64,
    tol_float_h: f64,
    tol_cost: f64,
) -> Vec<f64> {
    parity_benchmark_score_typed(
        stored_s,
        app_s,
        stored_f,
        app_f,
        stored_tf,
        app_tf,
        stored_cost,
        app_cost,
        is_p6_day,
        tol_date_ms,
        tol_float_h,
        tol_cost,
    )
}

#[wasm_bindgen]
pub fn analysis_schedgen_rules_rank_cols_typed(
    counts: &[u32],
    valid: &[u8],
    max_take: u32,
) -> Vec<u32> {
    schedgen_rules_rank_cols_typed(counts, valid, max_take)
}

#[wasm_bindgen]
pub fn analysis_schedgen_rules_signals_typed(tf: &[f64], cost: &[f64]) -> Vec<f64> {
    schedgen_rules_signals_typed(tf, cost)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_spider_delay_find_drivers_typed(
    task_is_ham: &[u8],
    task_is_complete: &[u8],
    task_is_active_started: &[u8],
    task_is_not_start: &[u8],
    task_has_es: &[u8],
    task_dur: &[f64],
    task_es_w: &[f64],
    task_dd_w: &[f64],
    task_es_ms: &[f64],
    task_es0_ms: &[f64],
    task_is_alap: &[u8],
    to_off: &[u32],
    link_orig_idx: &[i32],
    link_from: &[u32],
    link_type: &[u8],
    link_shifted_w: &[f64],
    link_shifted_ms: &[f64],
    restore_in_progress: u8,
) -> Vec<i32> {
    spider_delay_find_drivers_typed(
        task_is_ham,
        task_is_complete,
        task_is_active_started,
        task_is_not_start,
        task_has_es,
        task_dur,
        task_es_w,
        task_dd_w,
        task_es_ms,
        task_es0_ms,
        task_is_alap,
        to_off,
        link_orig_idx,
        link_from,
        link_type,
        link_shifted_w,
        link_shifted_ms,
        restore_in_progress,
    )
}

#[wasm_bindgen]
pub fn analysis_progress_credit_batch_typed(
    step_off: &[u32],
    step_w: &[f64],
    step_done: &[f64],
) -> Vec<f64> {
    progress_credit_batch_typed(step_off, step_w, step_done)
}

#[wasm_bindgen]
pub fn analysis_progress_qty_pct_batch_typed(installed: &[f64], total: &[f64]) -> Vec<f64> {
    progress_qty_pct_batch_typed(installed, total)
}

#[wasm_bindgen]
pub fn analysis_forensics_snapshot_matrix_typed(
    n_acts: u32,
    n_revs: u32,
    states: &[u8],
) -> Vec<i32> {
    forensics_snapshot_matrix_typed(n_acts, n_revs, states)
}

#[wasm_bindgen]
pub fn analysis_forensics_top_movements_typed(df: &[f64], top_k: u32) -> Vec<u32> {
    forensics_top_movements_typed(df, top_k)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_xlg_sequence_check_typed(
    n_platforms: u32,
    act_pf: &[i32],
    act_phase: &[i32],
    act_start: &[i32],
    act_end: &[i32],
    act_id_rank: &[u32],
    rule_before: &[u8],
    rule_after: &[u8],
    rule_gap: &[i32],
    exc_pf: &[i32],
    exc_before: &[u8],
    exc_after: &[u8],
    exc_skip: &[u8],
    exc_gap: &[i32],
) -> Vec<i32> {
    xlg_sequence_check_typed(
        n_platforms,
        act_pf,
        act_phase,
        act_start,
        act_end,
        act_id_rank,
        rule_before,
        rule_after,
        rule_gap,
        exc_pf,
        exc_before,
        exc_after,
        exc_skip,
        exc_gap,
    )
}

#[wasm_bindgen]
pub fn analysis_alice_formula_eval_rpn_typed(
    ops: &[u8],
    args: &[u32],
    consts: &[f64],
    n_sets: u32,
    n_vars: u32,
    var_matrix: &[f64],
) -> Vec<f64> {
    alice_formula_eval_rpn_typed(ops, args, consts, n_sets, n_vars, var_matrix)
}

#[wasm_bindgen]
pub fn analysis_alice_formula_range_typed(
    ops: &[u8],
    args: &[u32],
    consts: &[f64],
    n_sets: u32,
    n_vars: u32,
    var_matrix: &[f64],
) -> Vec<f64> {
    alice_formula_range_typed(ops, args, consts, n_sets, n_vars, var_matrix)
}

#[wasm_bindgen]
pub fn analysis_alice_hours_to_days_batch_typed(hours: &[f64], hpd: f64) -> Vec<i32> {
    alice_hours_to_days_batch_typed(hours, hpd)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_gen_level_range_peaks_typed(
    from: i32,
    to: i32,
    act_s: &[i32],
    act_f: &[i32],
    act_cal: &[u32],
    cal_off: &[u32],
    cal_is_work: &[u8],
    n_res: u32,
    req_flat: &[f64],
    limits: &[f64],
    skip_grid: &[u8],
) -> Vec<f64> {
    gen_level_range_peaks_typed(
        from,
        to,
        act_s,
        act_f,
        act_cal,
        cal_off,
        cal_is_work,
        n_res,
        req_flat,
        limits,
        skip_grid,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_xlg_plv_kp_strip_typed(
    line_kp_from: &[f64],
    line_kp_to: &[f64],
    line_joint_len: &[f64],
    shift_line: &[u32],
    shift_day: &[f64],
    shift_joints: &[f64],
    base_line: &[u32],
    base_t0: &[f64],
    base_t1: &[f64],
    base_joints: &[f64],
    cutoff: f64,
) -> Vec<f64> {
    xlg_plv_kp_strip_typed(
        line_kp_from,
        line_kp_to,
        line_joint_len,
        shift_line,
        shift_day,
        shift_joints,
        base_line,
        base_t0,
        base_t1,
        base_joints,
        cutoff,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_xlg_plv_lay_forecast_batch_typed(
    cutoff: f64,
    remaining: f64,
    rates: &[f64],
    on_deck: f64,
    line_left: f64,
    has_next: u8,
    next_arrival: f64,
    fixed_h: f64,
) -> Vec<f64> {
    xlg_plv_lay_forecast_batch_typed(
        cutoff,
        remaining,
        rates,
        on_deck,
        line_left,
        has_next,
        next_arrival,
        fixed_h,
    )
}

#[wasm_bindgen]
pub fn analysis_xlg_plv_ar_ticks_typed(
    ev_line: &[u32],
    ev_joint: &[f64],
    line_joint_len: &[f64],
    row_line: &[u32],
    row_is_lay: &[u8],
    row_kp_from: &[f64],
    row_kp_to: &[f64],
) -> Vec<f64> {
    xlg_plv_ar_ticks_typed(
        ev_line,
        ev_joint,
        line_joint_len,
        row_line,
        row_is_lay,
        row_kp_from,
        row_kp_to,
    )
}

#[wasm_bindgen]
pub fn analysis_xlg_plv_tally_cum_typed(
    line_rank: &[u32],
    joints: &[f64],
    lens: &[f64],
    joint_len: f64,
) -> Vec<f64> {
    xlg_plv_tally_cum_typed(line_rank, joints, lens, joint_len)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_xlg_plv_cargo_balance_typed(
    ship_shipped: &[f64],
    ship_rejected: &[f64],
    ship_returned: &[f64],
    ship_arrived: &[u8],
    ship_late: &[u8],
    ship_laid: &[f64],
    ship_deck: &[f64],
    line_joints: f64,
) -> Vec<f64> {
    xlg_plv_cargo_balance_typed(
        ship_shipped,
        ship_rejected,
        ship_returned,
        ship_arrived,
        ship_late,
        ship_laid,
        ship_deck,
        line_joints,
    )
}

#[wasm_bindgen]
pub fn analysis_gen_cost_version_rollup_typed(
    n_codes: u32,
    scope_code: &[u32],
    scope_qty: &[f64],
    code_unit_cost: &[f64],
) -> Vec<f64> {
    gen_cost_version_rollup_typed(n_codes, scope_code, scope_qty, code_unit_cost)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_gen_cost_compare_typed(
    a_present: &[u8],
    a_qty: &[f64],
    a_unit: &[f64],
    b_present: &[u8],
    b_qty: &[f64],
    b_unit: &[f64],
    a_total: f64,
    b_total: f64,
) -> Vec<f64> {
    gen_cost_compare_typed(
        a_present, a_qty, a_unit, b_present, b_qty, b_unit, a_total, b_total,
    )
}

#[wasm_bindgen]
pub fn analysis_forensics_recovery_crit_rank_typed(
    is_open: &[u8],
    tf: &[f64],
    dur: &[f64],
) -> Vec<u32> {
    forensics_recovery_crit_rank_typed(is_open, tf, dur)
}

#[wasm_bindgen]
pub fn analysis_forensics_recovery_opt_gains_typed(
    is_tia: &[u8],
    dur: &[f64],
    before_f: &[f64],
    after_f: &[f64],
    max_rows: u32,
) -> Vec<f64> {
    forensics_recovery_opt_gains_typed(is_tia, dur, before_f, after_f, max_rows)
}

#[wasm_bindgen]
pub fn analysis_forensics_spread_union_typed(
    n_vessels: u32,
    span_vessel: &[u32],
    span_start: &[i32],
    span_end: &[i32],
) -> Vec<i32> {
    forensics_spread_union_typed(n_vessels, span_vessel, span_start, span_end)
}

#[wasm_bindgen]
pub fn analysis_reports_ld_share_batch_typed(
    contrib_wd: &[f64],
    rate: f64,
    has_cap: u8,
    cap: f64,
) -> Vec<f64> {
    reports_ld_share_batch_typed(contrib_wd, rate, has_cap, cap)
}

#[wasm_bindgen]
pub fn analysis_alice_zones_grid_typed(
    levels: u32,
    n_sections: u32,
    n_recipes: u32,
    level_totals: &[f64],
) -> Vec<f64> {
    alice_zones_grid_typed(levels, n_sections, n_recipes, level_totals)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_gen_task_acts_batch_typed(
    task_off: &[u32],
    row_time_based: &[u8],
    row_qty: &[f64],
    row_daily_output: &[f64],
    row_crew: &[f64],
    row_unit_cost: &[f64],
    task_mode: &[u8],
    task_days: &[f64],
    use_computed_days: u8,
) -> Vec<f64> {
    gen_task_acts_batch_typed(
        task_off,
        row_time_based,
        row_qty,
        row_daily_output,
        row_crew,
        row_unit_cost,
        task_mode,
        task_days,
        use_computed_days,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_parity_branch_state_typed(
    dph_kind: &[u8],
    switch_no: &[u8],
    trigger_prob: &[f64],
    forced_state: &[u8],
    ml_on: u8,
    ml_threshold_mode: u8,
    ml_threshold: f64,
    link_from: &[u32],
    link_to: &[u32],
    link_cond: &[u8],
) -> Vec<u8> {
    parity_branch_state_typed(
        dph_kind,
        switch_no,
        trigger_prob,
        forced_state,
        ml_on,
        ml_threshold_mode,
        ml_threshold,
        link_from,
        link_to,
        link_cond,
    )
}

#[wasm_bindgen]
pub fn analysis_alice_operations_batch_typed(
    is_continuous: &[u8],
    hours: &[f64],
    cal_hpd: &[f64],
    base_hpd: f64,
    ot_hpd: f64,
    req_units: &[f64],
) -> Vec<f64> {
    alice_operations_batch_typed(is_continuous, hours, cal_hpd, base_hpd, ot_hpd, req_units)
}

#[wasm_bindgen]
pub fn analysis_alice_whatif_compare_batch_typed(
    base_finish: f64,
    base_cost: f64,
    scen_finish: &[f64],
    scen_cost: &[f64],
) -> Vec<f64> {
    alice_whatif_compare_batch_typed(base_finish, base_cost, scen_finish, scen_cost)
}

#[wasm_bindgen]
pub fn analysis_alice_whatif_cap_validate_typed(res_exists: &[u8], cap_val: &[f64]) -> Vec<i32> {
    alice_whatif_cap_validate_typed(res_exists, cap_val)
}

#[wasm_bindgen]
pub fn analysis_schedgen_apply_plan_typed(
    act_has_req: &[u8],
    row_act: &[i32],
    row_kind: &[u8],
    row_apply: &[u8],
    row_link_ticked: &[u8],
    row_link_pred_exists: &[u8],
) -> Vec<u8> {
    schedgen_apply_plan_typed(
        act_has_req,
        row_act,
        row_kind,
        row_apply,
        row_link_ticked,
        row_link_pred_exists,
    )
}

#[wasm_bindgen]
pub fn analysis_xlg_plv_crossings_typed(
    joints: &[f64],
    joint_lens: &[f64],
    kp_design: &[f64],
    sep_design: &[f64],
    sep_laid: &[f64],
) -> Vec<f64> {
    xlg_plv_crossings_typed(joints, joint_lens, kp_design, sep_design, sep_laid)
}

#[wasm_bindgen]
pub fn analysis_xlg_plv_ar_log_typed(
    abandon: &[f64],
    recover: &[f64],
    cls_code: &[u8],
) -> Vec<f64> {
    xlg_plv_ar_log_typed(abandon, recover, cls_code)
}

#[wasm_bindgen]
pub fn analysis_xlg_plv_head_box_typed(
    along: &[f64],
    across: &[f64],
    lim_along: f64,
    lim_across: f64,
) -> Vec<f64> {
    xlg_plv_head_box_typed(along, across, lim_along, lim_across)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_forensics_asbuilt_batch_typed(
    base_s: &[f64],
    base_f: &[f64],
    base_dur_fb: &[f64],
    cur_s: &[f64],
    cur_f: &[f64],
    cur_dur_fb: &[f64],
    base_cal: &[u32],
    cur_cal: &[u32],
    cal_off: &[u32],
    cal_idx_before: &[i32],
    finish_var_wd: &[f64],
) -> Vec<f64> {
    forensics_asbuilt_batch_typed(
        base_s,
        base_f,
        base_dur_fb,
        cur_s,
        cur_f,
        cur_dur_fb,
        base_cal,
        cur_cal,
        cal_off,
        cal_idx_before,
        finish_var_wd,
    )
}

// =========================================================================
// Wave 17 FINAL WASM bindings (22 engines — 100% pure compute in Rust)
// =========================================================================

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_alice_autoparam_modes_typed(
    act_eligible: &[u8],
    act_dur: &[f64],
    req_offsets: &[u32],
    req_res: &[u32],
    req_qty: &[f64],
    res_is_crew: &[u8],
    res_cap: &[f64],
) -> Vec<f64> {
    alice_autoparam_modes_typed(
        act_eligible,
        act_dur,
        req_offsets,
        req_res,
        req_qty,
        res_is_crew,
        res_cap,
    )
}

#[wasm_bindgen]
pub fn analysis_alice_crews_bounds_typed(n_res: u32, req_res: &[u32], req_qty: &[f64]) -> Vec<f64> {
    alice_crews_bounds_typed(n_res, req_res, req_qty)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_alice_ratedur_batch_typed(
    act_eligible: &[u8],
    act_dur: &[f64],
    act_qty: &[f64],
    req_offsets: &[u32],
    req_res: &[u32],
    req_qty: &[f64],
    res_rate: &[f64],
    res_is_crew: &[u8],
    interval: f64,
) -> Vec<f64> {
    alice_ratedur_batch_typed(
        act_eligible,
        act_dur,
        act_qty,
        req_offsets,
        req_res,
        req_qty,
        res_rate,
        res_is_crew,
        interval,
    )
}

#[wasm_bindgen]
pub fn analysis_alice_round_up_days_batch_typed(days: &[f64], interval: f64) -> Vec<f64> {
    alice_round_up_days_batch_typed(days, interval)
}

#[wasm_bindgen]
pub fn analysis_gantt_overload_segments_typed(
    span: u32,
    win_from: &[i32],
    win_to: &[i32],
) -> Vec<i32> {
    gantt_overload_segments_typed(span, win_from, win_to)
}

#[wasm_bindgen]
pub fn analysis_gantt_overload_rects_typed(
    span: u32,
    win_from: &[i32],
    win_to: &[i32],
    ppd: f64,
) -> Vec<f64> {
    gantt_overload_rects_typed(span, win_from, win_to, ppd)
}

#[wasm_bindgen]
pub fn analysis_gantt_overload_windows_at_typed(
    win_from: &[i32],
    win_to: &[i32],
    from: i32,
    to: i32,
) -> Vec<u32> {
    gantt_overload_windows_at_typed(win_from, win_to, from, to)
}

#[wasm_bindgen]
pub fn analysis_gantt_overload_deficits_typed(win_peak: &[f64], win_cap: &[f64]) -> Vec<f64> {
    gantt_overload_deficits_typed(win_peak, win_cap)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_gantt_progress_pct_batch_typed(
    dur: &[f64],
    done: &[u8],
    target: &[f64],
    remain: &[f64],
    own_phys: &[f64],
    p6_phys: &[f64],
    bac: &[f64],
    field_code: u8,
) -> Vec<f64> {
    gantt_progress_pct_batch_typed(
        dur, done, target, remain, own_phys, p6_phys, bac, field_code,
    )
}

#[wasm_bindgen]
pub fn analysis_gantt_steps_pct_batch_typed(
    step_offsets: &[u32],
    step_weights: &[f64],
    step_pcts: &[f64],
) -> Vec<f64> {
    gantt_steps_pct_batch_typed(step_offsets, step_weights, step_pcts)
}

#[wasm_bindgen]
pub fn analysis_gantt_activity_bac_batch_typed(
    act_cost: &[f64],
    act_dur: &[f64],
    req_offsets: &[u32],
    req_units: &[f64],
    req_raw: &[f64],
    req_rates: &[f64],
) -> Vec<f64> {
    gantt_activity_bac_batch_typed(
        act_cost,
        act_dur,
        req_offsets,
        req_units,
        req_raw,
        req_rates,
    )
}

#[wasm_bindgen]
pub fn analysis_gantt_row_tops_typed(heights: &[f64]) -> Vec<f64> {
    gantt_row_tops_typed(heights)
}

#[wasm_bindgen]
pub fn analysis_gantt_row_window_batch_typed(
    tops: &[f64],
    scroll_tops: &[f64],
    view_hs: &[f64],
    over: u32,
) -> Vec<f64> {
    gantt_row_window_batch_typed(tops, scroll_tops, view_hs, over)
}

#[wasm_bindgen]
pub fn analysis_gen_units_to_days_batch_typed(hours: &[f64], hpd: f64) -> Vec<f64> {
    gen_units_to_days_batch_typed(hours, hpd)
}

#[wasm_bindgen]
pub fn analysis_gen_units_lag_to_days_batch_typed(hours: &[f64], hpd: f64) -> Vec<f64> {
    gen_units_lag_to_days_batch_typed(hours, hpd)
}

#[wasm_bindgen]
pub fn analysis_gen_units_to_minutes_batch_typed(hours: &[f64]) -> Vec<f64> {
    gen_units_to_minutes_batch_typed(hours)
}

#[wasm_bindgen]
pub fn analysis_parity_elapsed_idx_batch_typed(ts: &[f64], unit: f64) -> Vec<f64> {
    parity_elapsed_idx_batch_typed(ts, unit)
}

#[wasm_bindgen]
pub fn analysis_parity_elapsed_add_batch_typed(ts: &[f64], ns: &[f64], unit: f64) -> Vec<f64> {
    parity_elapsed_add_batch_typed(ts, ns, unit)
}

#[wasm_bindgen]
pub fn analysis_parity_msp_present_batch_typed(
    zero_ms: f64,
    task_status: &[u8],
    task_dur: &[f64],
    cal_hpd: &[f64],
    act_start_ms: &[f64],
    act_end_ms: &[f64],
) -> Vec<f64> {
    parity_msp_present_batch_typed(
        zero_ms,
        task_status,
        task_dur,
        cal_hpd,
        act_start_ms,
        act_end_ms,
    )
}

#[wasm_bindgen]
pub fn analysis_parity_msp_finish_day_typed(
    makespan: f64,
    msp_progress: u8,
    act_s: &[f64],
    act_f: &[f64],
) -> f64 {
    parity_msp_finish_day_typed(makespan, msp_progress, act_s, act_f)
}

#[wasm_bindgen]
pub fn analysis_parity_rsc_drag_map_typed(
    unit: f64,
    units_by_task: &[f64],
    cal_hpd: &[f64],
) -> Vec<f64> {
    parity_rsc_drag_map_typed(unit, units_by_task, cal_hpd)
}

#[wasm_bindgen]
pub fn analysis_parity_spider_mat_amounts_typed(
    row_task: &[u32],
    row_has_fix: &[u8],
    row_fix: &[f64],
    row_has_hour: &[u8],
    row_hour: &[f64],
    row_plan: &[f64],
    task_hrs: &[f64],
) -> Vec<f64> {
    parity_spider_mat_amounts_typed(
        row_task,
        row_has_fix,
        row_fix,
        row_has_hour,
        row_hour,
        row_plan,
        task_hrs,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_parity_spider_cost_limits_agg_typed(
    n_tasks: u32,
    n_comps: u32,
    n_res: u32,
    task_hrs: &[f64],
    ac_comp: &[u32],
    ac_task: &[u32],
    ac_fix: &[f64],
    ac_hour: &[f64],
    rc_comp: &[u32],
    rc_res: &[u32],
    rc_hour: &[f64],
    asg_res: &[u32],
    asg_task: &[u32],
    asg_num: &[f64],
) -> Vec<f64> {
    parity_spider_cost_limits_agg_typed(
        n_tasks, n_comps, n_res, task_hrs, ac_comp, ac_task, ac_fix, ac_hour, rc_comp, rc_res,
        rc_hour, asg_res, asg_task, asg_num,
    )
}

#[wasm_bindgen]
pub fn analysis_parity_spider_res_rates_typed(
    n_res: u32,
    row_res: &[u32],
    row_hour: &[f64],
) -> Vec<f64> {
    parity_spider_res_rates_typed(n_res, row_res, row_hour)
}

#[wasm_bindgen]
pub fn analysis_parity_spider_pool_order_typed(priors: &[f64], rates: &[f64]) -> Vec<u32> {
    parity_spider_pool_order_typed(priors, rates)
}

#[wasm_bindgen]
pub fn analysis_parity_spider_project_duration_typed(
    task_cal: &[u32],
    es: &[f64],
    ef: &[f64],
    cal_off: &[u32],
    cal_starts: &[f64],
    cal_ends: &[f64],
) -> f64 {
    parity_spider_project_duration_typed(task_cal, es, ef, cal_off, cal_starts, cal_ends)
}

#[wasm_bindgen]
pub fn analysis_parity_spider_finish_float_typed(ef_idx: &[f64], lf_idx: &[f64]) -> Vec<f64> {
    parity_spider_finish_float_typed(ef_idx, lf_idx)
}

#[wasm_bindgen]
pub fn analysis_parity_spider_cost_rollup_typed(plans: &[f64], exported: f64) -> Vec<f64> {
    parity_spider_cost_rollup_typed(plans, exported)
}

#[wasm_bindgen]
pub fn analysis_progress_check_data_date_typed(status_ms: f64, actual_ms: &[f64]) -> Vec<f64> {
    progress_check_data_date_typed(status_ms, actual_ms)
}

#[wasm_bindgen]
pub fn analysis_quality_trend_sparkline_typed(
    scores: &[f64],
    w: f64,
    h: f64,
    pad: f64,
) -> Vec<f64> {
    quality_trend_sparkline_typed(scores, w, h, pad)
}

#[wasm_bindgen]
pub fn analysis_risk_fnv1a_str_typed(s: &str) -> u32 {
    risk_fnv1a_str_typed(s)
}

#[wasm_bindgen]
pub fn analysis_risk_fnv1a_utf16_typed(code_units: &[u16]) -> u32 {
    risk_fnv1a_utf16_typed(code_units)
}

#[wasm_bindgen]
pub fn analysis_risk_fnv1a_bytes_typed(bytes: &[u8]) -> u32 {
    risk_fnv1a_bytes_typed(bytes)
}

#[wasm_bindgen]
pub fn analysis_risk_spider_scale_durs_typed(
    base_dur: &[f64],
    planned_wd: &[f64],
    sampled_wd: &[f64],
) -> Vec<f64> {
    risk_spider_scale_durs_typed(base_dur, planned_wd, sampled_wd)
}

#[wasm_bindgen]
pub fn analysis_risk_spider_map_days_typed(
    day0_ms: f64,
    res_s: &[f64],
    res_f: &[f64],
    tf: &[f64],
    is_complete: &[u8],
) -> Vec<f64> {
    risk_spider_map_days_typed(day0_ms, res_s, res_f, tf, is_complete)
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_risk_uncertainty_coverage_typed(
    is_complete: &[u8],
    is_loe: &[u8],
    is_active: &[u8],
    dur: &[f64],
    remain: &[f64],
    has_input: &[u8],
    is_crit: &[u8],
    es: &[f64],
    has_es: u8,
) -> Vec<i32> {
    risk_uncertainty_coverage_typed(
        is_complete,
        is_loe,
        is_active,
        dur,
        remain,
        has_input,
        is_crit,
        es,
        has_es,
    )
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn analysis_risk_uncertainty_expand_typed(
    is_complete: &[u8],
    is_loe: &[u8],
    is_active: &[u8],
    dur: &[f64],
    remain: &[f64],
    filter_pass: &[u8],
    lo: f64,
    hi: f64,
    min_dur: f64,
) -> Vec<f64> {
    risk_uncertainty_expand_typed(
        is_complete,
        is_loe,
        is_active,
        dur,
        remain,
        filter_pass,
        lo,
        hi,
        min_dur,
    )
}

#[wasm_bindgen]
pub fn analysis_saturate_caps_typed(
    n_res: u32,
    res_cap: &[f64],
    prior_cap: &[f64],
    is_locked: &[u8],
    req_res: &[u32],
    req_qty: &[f64],
) -> Vec<f64> {
    saturate_caps_typed(n_res, res_cap, prior_cap, is_locked, req_res, req_qty)
}

#[wasm_bindgen]
pub fn analysis_schedgen_is_holdout_batch_typed(hashes: &[u32]) -> Vec<u8> {
    schedgen_is_holdout_batch_typed(hashes)
}

#[wasm_bindgen]
pub fn analysis_schedgen_holdout_dur_eval_typed(
    act_type: &[u32],
    act_dur: &[f64],
    n_types: u32,
    lib_dur: &[f64],
) -> Vec<i32> {
    schedgen_holdout_dur_eval_typed(act_type, act_dur, n_types, lib_dur)
}

#[wasm_bindgen]
pub fn analysis_schedgen_hash32_str_typed(s: &str) -> u32 {
    schedgen_hash32_str_typed(s)
}

#[wasm_bindgen]
pub fn analysis_schedgen_mulberry32_batch_typed(seed: u32, n: u32) -> Vec<f64> {
    schedgen_mulberry32_batch_typed(seed, n)
}

#[wasm_bindgen]
pub fn analysis_schedgen_normal_batch_typed(seed: u32, n: u32) -> Vec<f64> {
    schedgen_normal_batch_typed(seed, n)
}

#[wasm_bindgen]
pub fn analysis_schedgen_logn_batch_typed(seed: u32, n: u32, median: f64, sigma: f64) -> Vec<f64> {
    schedgen_logn_batch_typed(seed, n, median, sigma)
}

#[wasm_bindgen]
pub fn analysis_schedgen_stats_typed(xs: &[f64]) -> Vec<f64> {
    schedgen_stats_typed(xs)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wasm_compute_float_paths_ranks_paths() {
        let input = json!({
            "activities": [
                { "id": "A1", "name": "Start", "dur": 2, "preds": [] },
                { "id": "A2", "name": "Critical", "dur": 8, "preds": [{ "id": "A1", "type": "FS", "lag": 0 }] },
                { "id": "A3", "name": "Near Critical", "dur": 5, "preds": [{ "id": "A1", "type": "FS", "lag": 0 }] },
                { "id": "A4", "name": "Finish", "dur": 2, "preds": [{ "id": "A2", "type": "FS", "lag": 0 }, { "id": "A3", "type": "FS", "lag": 0 }] }
            ],
            "maxPaths": 5,
            "orderBy": "TotalFloat"
        })
        .to_string();
        let out: serde_json::Value =
            serde_json::from_str(&compute_float_paths(&input)).expect("valid json");
        assert_eq!(out["ok"], true);
        let paths = out["paths"].as_array().expect("paths array");
        assert_eq!(paths.len(), 2);
        assert_eq!(paths[0]["pathNo"], 1);
        assert_eq!(paths[0]["totalFloat"], 0);
        assert_eq!(paths[1]["pathNo"], 2);
        assert_eq!(paths[1]["totalFloat"], 3);
    }
}
