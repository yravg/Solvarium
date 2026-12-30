//! `solvarium-analysis`: Pure, allocation-conscious Rust schedule analysis and
//! verification engines for Solvarium (Item #140, Wave 2A).
//!
//! Modules:
//! - [`dcma`] — DCMA 14-point schedule health checks & composite metrics
//! - [`risk`] — Deterministic seeded Monte Carlo schedule simulation & co-critical DAG driver ranking
//! - [`eva`] — Earned Value Analysis (`PV`, `EV`, `AC`, `SV`, `CV`, `SPI`, `CPI`, `EAC`, `ETC`, `VAC`, `TCPI`, Earned Schedule)
//! - [`forensics`] — Baseline vs current schedule diff (`MIP 3.3`) & Time Impact Analysis (`MIP 3.6 / 3.7`)
//! - [`verify`] — Deterministic schedule & resource feasibility verifier + research benchmark KPI scorer

pub mod acumen_stats;
pub mod alice_adjacency;
pub mod alice_cost;
pub mod alice_resource_level;
pub mod baseline_evm;
pub mod cd_monitor;
pub mod cd_register;
pub mod cd_risk;
pub mod cd_rules;
pub mod collapsed;
pub mod contingency;
pub mod contract_exposure;
pub mod correlate;
pub mod cpm_fast;
pub mod crash;
pub mod dcma;
pub mod dcma14_eval;
pub mod drag;
pub mod dsv_curves;
pub mod dsv_log;
pub mod dsv_registers;
pub mod earned_schedule;
pub mod eva;
pub mod exc_checks;
pub mod exposure;
pub mod field_actuals;
pub mod field_downtime;
pub mod field_gates;
pub mod field_pob;
pub mod float_diag;
pub mod forensics;
pub mod gantt_layers;
pub mod gantt_resource;
pub mod gantt_timescale;
pub mod hlv_hookup;
pub mod hlv_lifts;
pub mod hlv_simops;
pub mod integrity;
pub mod jcl;
pub mod logic_gen;
pub mod manpower;
pub mod materials;
pub mod measured_mile;
pub mod model;
pub mod network_layout;
pub mod objective_score;
pub mod p6_dates;
pub mod p6_edit_ops;
pub mod p6_progress;
pub mod pareto;
pub mod playback_curves;
pub mod plv_laylog;
pub mod plv_scurve;
pub mod progress_model;
pub mod qsra;
pub mod rate_bench;
pub mod rate_feeds;
pub mod rate_forecast;
pub mod register_map;
pub mod risk;
pub mod risk_benchmark;
pub mod risk_cpm_kernel;
pub mod risk_sample;
pub mod rules_apply;
pub mod rules_std;
pub mod schedgen_calendar;
pub mod schedgen_classify;
pub mod schedgen_features;
pub mod schedgen_progress;
pub mod scorecard_eval;
pub mod sensitivity;
pub mod spider_area;
pub mod spider_summary;
pub mod std_core;
pub mod std_dsv;
pub mod std_hlv;
pub mod std_plv;
pub mod tighten_float;
pub mod value_dist;
pub mod verify;
pub mod vessel_use;
pub mod wbs_rollup;
pub mod weather;
pub mod xlg_book;
pub mod xlg_geo;
pub mod xlg_rate_curves;
pub mod xlg_rates;
pub mod xlg_weather;
// Wave 14 (16 engines)
pub mod forensics_diff;
pub mod forensics_eot;
pub mod forensics_halfstep;
pub mod forensics_monthly;
pub mod gantt_interrupt;
pub mod handover_delay;
pub mod parity_certify;
pub mod progress_status;
pub mod quality_cleanse;
pub mod quality_ribbon;
pub mod report_movement;
pub mod reports_portfolio;
pub mod risk_hour_kernel;
pub mod simple_brief;
pub mod solution_metrics;
pub mod three_scenarios;
pub mod timecost_accel;
// Wave 15 (18 engines)
pub mod forensics_tia;
pub mod forensics_windows;
pub mod gen_generate;
pub mod gen_period;
pub mod gen_scope_sets;
pub mod parity_network;
pub mod quality_metrics;
pub mod risk_mc;
pub mod risk_register;
pub mod schedgen_generate;
pub mod schedgen_library;
pub mod spider_drag;
pub mod spider_level;
pub mod spider_optimize;
pub mod spider_parity;
pub mod spider_rsc;
pub mod timecost_costs;
pub mod tlchart_derive;
// Wave 16 (24 engines)
pub mod alice_formula;
pub mod alice_operations;
pub mod alice_whatif;
pub mod alice_zones;
pub mod forensics_asbuilt;
pub mod forensics_history;
pub mod forensics_recovery;
pub mod forensics_spread;
pub mod gen_cost_versions;
pub mod gen_level_range;
pub mod gen_regen;
pub mod gen_task_acts;
pub mod parity_benchmark;
pub mod parity_branches;
pub mod progress_credit;
pub mod reports_ld_share;
pub mod schedgen_apply;
pub mod schedgen_enrich;
pub mod schedgen_rules;
pub mod spider_delay;
pub mod xlg_plv_cross;
pub mod xlg_plv_kp;
pub mod xlg_plv_tally;
pub mod xlg_sequence;
// Wave 17 FINAL (22 engines — 100% pure compute in Rust)
pub mod alice_autoparam;
pub mod alice_crews;
pub mod alice_ratedur;
pub mod alice_roundup;
pub mod gantt_overload_bar;
pub mod gantt_progress;
pub mod gantt_row_window;
pub mod gen_units;
pub mod parity_lag_calendar;
pub mod parity_msp_progress;
pub mod parity_rsc_drag_core;
pub mod parity_spider_limits;
pub mod parity_spider_pools;
pub mod parity_spider_project;
pub mod progress_data_date;
pub mod quality_trend;
pub mod risk_fingerprint;
pub mod risk_spider_sampler;
pub mod risk_uncertainty;
pub mod saturate_lock;
pub mod schedgen_holdout;
pub mod schedgen_rng;

pub use acumen_stats::{acumen_histogram_typed, acumen_p_value_sorted, acumen_summary_typed};
pub use alice_adjacency::{alice_check_group_typed, alice_spanning_forest_typed};
pub use alice_cost::alice_cost_report_typed;
pub use alice_resource_level::alice_resource_level_typed;
pub use baseline_evm::baseline_evm_typed;
pub use cd_monitor::{cd_driving_path_typed, cd_seasonal_inside_typed, cd_source_spread_typed};
pub use cd_register::{cd_key_dates_typed, cd_register_batch_typed};
pub use cd_risk::{cd_risk_eot_tracker_typed, cd_risk_ld_exposure_typed, cd_risk_pdates_typed};
pub use cd_rules::{
    cd_edate_batch_typed, cd_from_ntp_typed, cd_ntp_chain_typed, cd_time_to_cd_typed,
};
pub use collapsed::{
    CollapsedEachResult, CollapsedEventInput, CollapsedFinish, CollapsedMissingEvent,
    CollapsedRemovedEvent, CollapsedRequest, CollapsedResult, compute_collapsed,
};
pub use contingency::schedule_contingency_typed;
pub use contract_exposure::contract_exposure_typed;
pub use correlate::{
    CheckMatrixResult, CorrGroupInput, GroupConflict, MatrixChange, MatrixSuggestion, check_matrix,
    eig_sym, pearson_for, spearman, spearman_for,
};
pub use crash::{
    CrashCurveRequest, CrashCurveResult, CrashOptionSeg, CrashStepRow, MinCutInLink, MinCutRequest,
    MinCutResult, crash_curve, min_cut,
};
pub use dcma::{DcmaResult, DcmaThresholds, run_dcma14};
pub use dcma14_eval::dcma14_eval_typed;
pub use drag::{DragRequest, DragResult, DragRow, compute_drag};
pub use dsv_curves::{
    dsv_actual_curve_typed, dsv_forecast_curve_typed, dsv_planned_curve_typed,
    dsv_spool_curve_typed,
};
pub use dsv_log::{
    dsv_breakdowns_typed, dsv_charter_period_typed, dsv_charter_table_typed, dsv_day_check_typed,
    dsv_derive_log_typed,
};
pub use dsv_registers::{
    dsv_lift_check_typed, dsv_punch_summary_typed, dsv_spool_status_typed, dsv_tiein_counts_typed,
};
pub use earned_schedule::{cumulative_plan_typed, earned_schedule_batch_typed, float_bands_typed};
pub use eva::{EvaRequest, EvaResult, eva_compute, indicators};
pub use exc_checks::{exc_check_summary_typed, exc_lookahead_typed, exc_submission_calendar_typed};
pub use exposure::{
    ld_delay_curve_typed, ld_histogram_typed, ld_money_histogram_typed, ld_summary_typed,
    ld_tradeoff_typed,
};
pub use field_actuals::{
    field_actuals_from_log_typed, field_forecast_rerun_typed, field_in_window_typed,
};
pub use field_downtime::field_downtime_summary_typed;
pub use field_gates::{
    field_handover_lags_typed, field_mws_chain_typed, field_passage_plans_typed,
};
pub use field_pob::{
    field_pob_capacity_typed, field_pob_cert_checks_typed, field_pob_forecast_typed,
};
pub use float_diag::{
    ConstraintFloatResult, ConstraintFloatRow, FloatDiagRequest, FloatDiagResult, NegFloatGroup,
    NegFloatRow, NegativeFloatGroupsResult, compute_float_diag,
};
pub use forensics::{
    DiffRequest, DiffResult, ForensicRevision, TiaEvent, TiaRequest, TiaResult, diff_revisions,
    tia_run,
};
pub use forensics_diff::{forensics_diff_match_typed, forensics_diff_numeric_typed};
pub use forensics_eot::{
    forensics_eot_add_wd_batch_typed, forensics_eot_totals_typed,
    forensics_eot_wd_between_batch_typed,
};
pub use forensics_halfstep::{
    forensics_halfstep_delta_typed, forensics_halfstep_plan_changes_typed,
};
pub use forensics_monthly::forensics_monthly_metrics_typed;
pub use gantt_interrupt::gantt_interrupt_batch_typed;
pub use gantt_layers::{
    gantt_free_floats_typed, gantt_resource_deps_typed, gantt_split_gaps_typed,
};
pub use gantt_resource::{
    gantt_bucketize_typed, gantt_daily_sum_series_typed, gantt_departments_typed,
    gantt_eva_panel_typed,
};
pub use gantt_timescale::{
    gantt_align_days_typed, gantt_non_work_bands_typed, gantt_project_months_typed,
};
pub use handover_delay::handover_delay_split_typed;
pub use hlv_hookup::{
    hlv_hookup_counts_typed, hlv_hookup_delays_typed, hlv_hookup_rollup_typed,
    hlv_hookup_step_plan_typed,
};
pub use hlv_lifts::{hlv_lift_kpis_typed, hlv_lift_register_typed};
pub use hlv_simops::{
    hlv_check_main_typed, hlv_fuel_plan_typed, hlv_shift_hours_typed, hlv_vessel_pool_typed,
};
pub use integrity::{
    GuardOosRow, GuardsResult, IntegrityRequest, LoopBlock, OosResult, OosRow, OpenEndsResult,
    RedundantRow, ReverseRow, find_loops, find_open_ends, find_redundant, find_reverse,
    out_of_sequence, out_of_sequence_run, run_guards,
};
pub use jcl::{cost_histogram_typed, cost_summary_typed, jcl_typed, late_buckets_typed};
pub use logic_gen::{logic_generate_typed, logic_open_counts_typed};
pub use manpower::manpower_peak_typed;
pub use materials::{stock_check_typed, walk_cash_typed};
pub use measured_mile::{
    MeasuredMileRef, MeasuredMileRequest, MeasuredMileResult, MeasuredMileRow, MeasuredMileSheet,
    measured_mile, measured_mile_typed,
};
pub use model::{
    ActivityStatus, AnalysisActivity, AnalysisCalendar, AnalysisConstraint, AnalysisLink,
    AnalysisProject, AnalysisResource, LinkKind,
};
pub use network_layout::{aon_pack_lanes_typed, find_loop_typed};
pub use objective_score::{objective_mobilisation_typed, objective_rank_metrics_typed};
pub use p6_dates::{
    p6_dates_day_batch_typed, p6_dates_delta_batch_typed, p6_dates_project_finish_typed,
};
pub use p6_edit_ops::{p6_edit_critical_path_typed, p6_edit_dissolve_bridge_typed};
pub use p6_progress::{
    p6_preview_update_progress_typed, p6_progress_line_points_typed, p6_recalc_asg_costs_typed,
    p6_spotlight_activities_typed,
};
pub use pareto::pareto_optimal_typed;
pub use parity_certify::parity_certify_fixedpoint_typed;
pub use playback_curves::{accrued_cost_curve, playback_count_curve_typed, playback_scurve_typed};
pub use plv_laylog::{plv_close_out_typed, plv_day_rate_typed, plv_lay_log_typed};
pub use plv_scurve::{plv_scurve_typed, plv_vessel_time_typed};
pub use progress_model::{progress_apply_batch_typed, progress_effective_batch_typed};
pub use progress_status::progress_status_conflicts_typed;
pub use qsra::{
    ShapeOutcome, ShapeResult, TailAnalysisResult, TailGroupRow, detect_shape_typed,
    tail_analysis_typed,
};
pub use quality_cleanse::quality_cleanse_rank_cands_typed;
pub use quality_ribbon::{quality_ribbon_order_typed, quality_ribbon_scores_typed};
pub use rate_bench::{rate_benchmark_typed, rate_tender_estimate_typed};
pub use rate_feeds::{
    rate_airl_feed_typed, rate_risk_feed_typed, rate_spider_feed_typed,
    rate_to_duration_batch_typed, rate_to_duration_typed,
};
pub use rate_forecast::{
    xlg_earned_vs_planned_typed, xlg_rate_alarm_typed, xlg_weekly_report_typed,
};
pub use register_map::register_map_eval_rows_typed;
pub use reports_portfolio::{reports_portfolio_score_sub_typed, reports_portfolio_top_risks_typed};
pub use risk::{
    BLOCK, DistKind, DotnetRandom, DriverRow, RiskEvent, RiskRequest, RiskResult, UncertaintySpec,
    acumen_p_value, block_seed, norm_inv, simulate_mc, trigen_to_tri,
};
pub use risk_benchmark::risk_benchmark_curve_typed;
pub use risk_cpm_kernel::cpm_kernel_solve_batch_typed;
pub use risk_hour_kernel::risk_hour_kernel_fwd_typed;
pub use risk_sample::{norm_cdf_batch_typed, norm_inv_batch_typed, risk_inverse_batch_typed};
pub use rules_apply::{
    rules_apply_eval_cd_checks_typed, rules_apply_ld_total_typed, rules_apply_risk_run_typed,
};
pub use rules_std::{
    rules_std_km_qty_batch_typed, rules_std_section_counts_typed, rules_std_semver_cmp_batch_typed,
    rules_std_validate_batch_typed,
};
pub use schedgen_calendar::schedgen_calendar_scan_typed;
pub use schedgen_classify::schedgen_classify_batch_typed;
pub use schedgen_features::{schedgen_net_metrics_typed, schedgen_realism_dur_fit_typed};
pub use schedgen_progress::{schedgen_progress_snapshots_typed, schedgen_three_point_typed};
pub use scorecard_eval::{
    scorecard_composite_typed, scorecard_group_cards_typed, scorecard_maturity_typed,
};
pub use sensitivity::{cost_tornado_events_typed, histogram_typed};
pub use spider_area::spider_area_typed;
pub use spider_summary::{
    spider_summary_union_typed, spider_topo_order_typed, spider_work_days_batch_typed,
};
pub use std_core::{
    std_core_class_rollup_typed, std_core_day_check_typed, std_core_ledger_typed,
    std_core_op_minutes_typed, std_core_to_date_typed,
};
pub use std_dsv::{
    std_dsv_dive_log_typed, std_dsv_simops_conflicts_typed, std_dsv_spool_progress_typed,
};
pub use std_hlv::{
    std_hlv_downtime_flags_typed, std_hlv_hookup_typed, std_hlv_lift_register_typed,
    std_hlv_limit_windows_typed, std_hlv_pile_register_typed, std_hlv_weighted_wbs_typed,
};
pub use std_plv::{
    std_plv_balance_days_typed, std_plv_line_quantity_typed, std_plv_production_typed,
    std_plv_special_ops_typed,
};
pub use tighten_float::tighten_float_typed;
pub use value_dist::value_dist_samples_typed;
pub use verify::{VerifyRequest, VerifyResult, VerifyWeights, verify_schedule};
pub use vessel_use::{hlv_vessel_time_typed, vessel_utilisation_typed};
pub use wbs_rollup::wbs_rollups_typed;
pub use weather::{monthly_workability_typed, waiting_time_typed};
pub use xlg_book::{xlg_book_revision_compare_typed, xlg_book_ripple_typed};
pub use xlg_geo::{nmi_distance_matrix_typed, utm_to_latlon_batch_typed};
pub use xlg_rate_curves::{
    xlg_rate_downtime_split_typed, xlg_rate_histogram_typed, xlg_rate_line_table_typed,
    xlg_rate_matrix_typed, xlg_rate_pearson_typed, xlg_rate_repair_rates_typed,
    xlg_rate_scurve_typed,
};
pub use xlg_rates::{xlg_curve_stats_typed, xlg_learning_curve_typed};
pub use xlg_weather::xlg_weather_downtime_typed;
// Wave 15 re-exports (18 engines)
pub use forensics_tia::{forensics_tia_float_paths_typed, forensics_tia_overlay_sort_typed};
pub use forensics_windows::forensics_windows_longest_path_typed;
pub use gen_generate::{gen_generate_hours_batch_typed, gen_generate_tarjan_scc_typed};
pub use gen_period::{gen_period_map_typed, gen_period_task_report_typed};
pub use gen_scope_sets::gen_scope_sets_range_match_typed;
pub use parity_network::parity_network_open_ends_and_wbs_typed;
pub use quality_metrics::{
    quality_metrics_alice_chain_typed, quality_metrics_composite_typed,
    quality_metrics_start_peak_and_cost_var_typed,
};
pub use risk_mc::{risk_mc_fnv_i32_typed, risk_mc_stats_batch_typed};
pub use risk_register::{risk_register_conflict_days_typed, risk_register_scores_and_heat_typed};
pub use schedgen_generate::schedgen_generate_peak_caps_typed;
pub use schedgen_library::schedgen_library_merge_stats_typed;
pub use simple_brief::{simple_brief_kpis_typed, simple_brief_scurve_typed};
pub use solution_metrics::solution_metrics_batch_typed;
pub use spider_drag::{spider_drag_adjust_bounds_typed, spider_drag_compute_hours_typed};
pub use spider_level::spider_level_stretch_durations_typed;
pub use spider_optimize::{spider_optimize_score_typed, spider_optimize_verify_occ_typed};
pub use spider_parity::spider_parity_score_batch_typed;
pub use spider_rsc::{
    spider_rsc_first_conflict_typed, spider_rsc_segments_batch_typed,
    spider_rsc_team_weights_batch_typed,
};
pub use three_scenarios::three_scenarios_batch_typed;
pub use timecost_accel::{timecost_accel_price_cuts_typed, timecost_accel_snap_picks_typed};
pub use timecost_costs::{timecost_costs_ld_batch_typed, timecost_costs_spread_union_typed};
pub use tlchart_derive::{tlchart_derive_bands_typed, tlchart_derive_geometry_bands_typed};
// Wave 16 re-exports (24 engines)
pub use alice_formula::{
    alice_formula_eval_rpn_typed, alice_formula_range_typed, alice_hours_to_days_batch_typed,
};
pub use alice_operations::alice_operations_batch_typed;
pub use alice_whatif::{alice_whatif_cap_validate_typed, alice_whatif_compare_batch_typed};
pub use alice_zones::alice_zones_grid_typed;
pub use forensics_asbuilt::forensics_asbuilt_batch_typed;
pub use forensics_history::{forensics_snapshot_matrix_typed, forensics_top_movements_typed};
pub use forensics_recovery::{
    forensics_recovery_crit_rank_typed, forensics_recovery_opt_gains_typed,
};
pub use forensics_spread::forensics_spread_union_typed;
pub use gen_cost_versions::{gen_cost_compare_typed, gen_cost_version_rollup_typed};
pub use gen_level_range::gen_level_range_peaks_typed;
pub use gen_regen::{gen_regen_classify_typed, gen_regen_links_diff_typed};
pub use gen_task_acts::gen_task_acts_batch_typed;
pub use parity_benchmark::parity_benchmark_score_typed;
pub use parity_branches::parity_branch_state_typed;
pub use progress_credit::{progress_credit_batch_typed, progress_qty_pct_batch_typed};
pub use reports_ld_share::reports_ld_share_batch_typed;
pub use schedgen_apply::schedgen_apply_plan_typed;
pub use schedgen_enrich::{schedgen_enrich_calc_typed, schedgen_enrich_missing_links_typed};
pub use schedgen_rules::{schedgen_rules_rank_cols_typed, schedgen_rules_signals_typed};
pub use spider_delay::spider_delay_find_drivers_typed;
pub use xlg_plv_cross::{xlg_plv_ar_log_typed, xlg_plv_crossings_typed, xlg_plv_head_box_typed};
pub use xlg_plv_kp::{
    xlg_plv_ar_ticks_typed, xlg_plv_kp_strip_typed, xlg_plv_lay_forecast_batch_typed,
};
pub use xlg_plv_tally::{xlg_plv_cargo_balance_typed, xlg_plv_tally_cum_typed};
pub use xlg_sequence::xlg_sequence_check_typed;
// Wave 17 FINAL re-exports
pub use alice_autoparam::alice_autoparam_modes_typed;
pub use alice_crews::alice_crews_bounds_typed;
pub use alice_ratedur::alice_ratedur_batch_typed;
pub use alice_roundup::{alice_round_interval_typed, alice_round_up_days_batch_typed};
pub use gantt_overload_bar::{
    gantt_overload_deficits_typed, gantt_overload_rects_typed, gantt_overload_segments_typed,
    gantt_overload_windows_at_typed,
};
pub use gantt_progress::{
    gantt_activity_bac_batch_typed, gantt_progress_pct_batch_typed, gantt_steps_pct_batch_typed,
};
pub use gantt_row_window::{gantt_row_tops_typed, gantt_row_window_batch_typed};
pub use gen_units::{
    gen_units_lag_to_days_batch_typed, gen_units_to_days_batch_typed,
    gen_units_to_minutes_batch_typed,
};
pub use parity_lag_calendar::{parity_elapsed_add_batch_typed, parity_elapsed_idx_batch_typed};
pub use parity_msp_progress::{parity_msp_finish_day_typed, parity_msp_present_batch_typed};
pub use parity_rsc_drag_core::parity_rsc_drag_map_typed;
pub use parity_spider_limits::{
    parity_spider_cost_limits_agg_typed, parity_spider_mat_amounts_typed,
};
pub use parity_spider_pools::{parity_spider_pool_order_typed, parity_spider_res_rates_typed};
pub use parity_spider_project::{
    parity_spider_cost_rollup_typed, parity_spider_finish_float_typed,
    parity_spider_project_duration_typed,
};
pub use progress_data_date::progress_check_data_date_typed;
pub use quality_trend::quality_trend_sparkline_typed;
pub use risk_fingerprint::{risk_fnv1a_bytes_typed, risk_fnv1a_str_typed, risk_fnv1a_utf16_typed};
pub use risk_spider_sampler::{risk_spider_map_days_typed, risk_spider_scale_durs_typed};
pub use risk_uncertainty::{risk_uncertainty_coverage_typed, risk_uncertainty_expand_typed};
pub use saturate_lock::saturate_caps_typed;
pub use schedgen_holdout::{schedgen_holdout_dur_eval_typed, schedgen_is_holdout_batch_typed};
pub use schedgen_rng::{
    schedgen_hash32_str_typed, schedgen_logn_batch_typed, schedgen_mulberry32_batch_typed,
    schedgen_normal_batch_typed, schedgen_stats_typed,
};

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::{BTreeMap, HashMap};

    fn sample_project() -> AnalysisProject {
        let mut req1 = BTreeMap::new();
        req1.insert("R1".to_owned(), 2.0);
        let mut req2 = BTreeMap::new();
        req2.insert("R1".to_owned(), 3.0);

        AnalysisProject {
            horizon: 120,
            default_cal: "wd5".to_owned(),
            data_date: 7,
            start_date: Some("2024-07-15".to_owned()),
            deadline_wd: Some(25),
            day_cost: 500.0,
            penalty_per_day: 1000.0,
            out_of_sequence: Default::default(),
            calendars: vec![AnalysisCalendar {
                id: "wd5".to_owned(),
                name: "5d".to_owned(),
                week: [1, 1, 1, 1, 1, 0, 0],
                day0: 0,
                horizon: 120,
                hours_per_day: 8.0,
                exceptions: vec![],
                work_exceptions: vec![],
            }],
            resources: vec![AnalysisResource {
                id: "R1".to_owned(),
                name: "Crew A".to_owned(),
                cap: 4.0,
                rate: 100.0,
            }],
            activities: vec![
                AnalysisActivity {
                    id: "A1".to_owned(),
                    name: "Mobilise".to_owned(),
                    wbs: "Site".to_owned(),
                    dur: 5,
                    remain: None,
                    cal: None,
                    kind: None,
                    status: ActivityStatus::Complete,
                    preds: vec![],
                    req: req1.clone(),
                    cstr: None,
                    cstr2: None,
                    act_start: Some(0),
                    act_finish: Some(5),
                    bl_start: Some(0),
                    bl_finish: Some(5),
                    cost: 1000.0,
                    act_cost: 1100.0,
                    pct_complete: 100.0,
                    start: None,
                    finish: None,
                },
                AnalysisActivity {
                    id: "A2".to_owned(),
                    name: "Excavate".to_owned(),
                    wbs: "Civil".to_owned(),
                    dur: 10,
                    remain: Some(6),
                    cal: None,
                    kind: None,
                    status: ActivityStatus::Active,
                    preds: vec![AnalysisLink {
                        id: "A1".to_owned(),
                        kind: LinkKind::FS,
                        lag: 0,
                    }],
                    req: req2.clone(),
                    cstr: None,
                    cstr2: None,
                    act_start: Some(5),
                    act_finish: None,
                    bl_start: Some(5),
                    bl_finish: Some(19),
                    cost: 3000.0,
                    act_cost: 1200.0,
                    pct_complete: 40.0,
                    start: None,
                    finish: None,
                },
                AnalysisActivity {
                    id: "A3".to_owned(),
                    name: "Pour concrete".to_owned(),
                    wbs: "Civil".to_owned(),
                    dur: 8,
                    remain: None,
                    cal: None,
                    kind: None,
                    status: ActivityStatus::NotStart,
                    preds: vec![AnalysisLink {
                        id: "A2".to_owned(),
                        kind: LinkKind::FS,
                        lag: 0,
                    }],
                    req: req1,
                    cstr: None,
                    cstr2: None,
                    act_start: None,
                    act_finish: None,
                    bl_start: Some(19),
                    bl_finish: Some(31),
                    cost: 2000.0,
                    act_cost: 0.0,
                    pct_complete: 0.0,
                    start: None,
                    finish: None,
                },
            ],
        }
    }

    #[test]
    fn dcma14_runs_all_14_checks() {
        let p = sample_project();
        let res = run_dcma14(&p, None);
        assert!(res.ok);
        assert_eq!(res.rows.len(), 14);
        assert_eq!(res.population, 2);
        assert_eq!(res.link_population, 2);
        assert_eq!(res.rows[0].key, "logic");
        assert_eq!(res.rows[13].key, "bei");
        let cpt = res.cpt.as_ref().expect("cpt");
        assert!(cpt.pass);
        assert_eq!(cpt.finish_shift, 10);
    }

    #[test]
    fn risk_mc_is_deterministic_and_ranks_drivers() {
        let p = sample_project();
        let mut inputs = HashMap::new();
        inputs.insert(
            "A2".to_owned(),
            UncertaintySpec {
                o: 4.0,
                ml: 6.0,
                p: 12.0,
                dist: DistKind::Tri,
            },
        );
        inputs.insert(
            "A3".to_owned(),
            UncertaintySpec {
                o: 6.0,
                ml: 8.0,
                p: 14.0,
                dist: DistKind::Pert,
            },
        );
        let req = RiskRequest {
            project: p,
            inputs,
            events: vec![],
            iterations: 500,
            seed: 42,
            top_drivers: 5,
            include_samples: true,
        };
        let r1 = simulate_mc(&req);
        let r2 = simulate_mc(&req);
        assert!(r1.ok);
        assert_eq!(r1.samples, r2.samples);
        assert!(!r1.drivers.is_empty());
        assert!(r1.finish.p80 >= r1.finish.p50);
    }

    #[test]
    fn eva_computes_project_and_phases() {
        let p = sample_project();
        let res = eva_compute(&EvaRequest {
            project: p,
            baseline: None,
            dd: Some(7),
            pf: None,
            scope: None,
            material_actual_cost: 0.0,
            include_curve: true,
        });
        assert!(res.ok);
        let proj = res.project.as_ref().expect("project");
        assert!((proj.bac - 6000.0).abs() < 1e-6);
        assert!((proj.bcwp - 2200.0).abs() < 1e-6);
        assert!((proj.acwp.unwrap() - 2300.0).abs() < 1e-6);
        assert_eq!(res.phases.len(), 2);
        assert_eq!(res.activities.len(), 3);
    }

    #[test]
    fn forensics_diff_and_tia() {
        let p1 = sample_project();
        let mut p2 = p1.clone();
        p2.activities[2].dur = 12;
        let d = diff_revisions(&DiffRequest {
            base: ForensicRevision {
                label: "BL".to_owned(),
                start_date: "2024-07-15".to_owned(),
                project: p1.clone(),
            },
            compare: ForensicRevision {
                label: "U1".to_owned(),
                start_date: "2024-07-15".to_owned(),
                project: p2,
            },
        });
        assert!(d.ok);
        assert_eq!(d.dur_shift_wd, 4);
        assert_eq!(d.finish_shift_wd, Some(4));

        let tia = tia_run(&TiaRequest {
            revisions: vec![ForensicRevision {
                label: "BL".to_owned(),
                start_date: "2024-07-15".to_owned(),
                project: p1,
            }],
            events: vec![TiaEvent {
                id: "EV-01".to_owned(),
                title: "Permit delay".to_owned(),
                date: "2024-07-22".to_owned(),
                tag: "employer".to_owned(),
                fragnet: forensics::TiaFragnet {
                    acts: vec![forensics::FragnetAct {
                        id: "F1".to_owned(),
                        name: "Wait permit".to_owned(),
                        dur: 5,
                        cal: None,
                    }],
                    links: vec![],
                    ties: vec![
                        forensics::FragnetLink {
                            from: "A2".to_owned(),
                            to: "F1".to_owned(),
                            kind: LinkKind::FS,
                            lag: 0,
                        },
                        forensics::FragnetLink {
                            from: "F1".to_owned(),
                            to: "A3".to_owned(),
                            kind: LinkKind::FS,
                            lag: 0,
                        },
                    ],
                    snet: None,
                },
            }],
            milestones: vec![],
            mode: "sequential".to_owned(),
            into: None,
        });
        assert!(tia.ok);
        assert_eq!(tia.total_impact_wd, 5);
    }

    #[test]
    fn verify_detects_feasible_and_infeasible_schedules() {
        let p = sample_project();
        let ok_res = verify_schedule(&VerifyRequest {
            project: p.clone(),
            starts: HashMap::new(),
            finishes: HashMap::new(),
            weights: VerifyWeights::default(),
        });
        assert!(ok_res.ok);
        assert!(ok_res.feasible);
        assert_eq!(ok_res.precedence_violation_count, 0);

        let mut bad_starts = HashMap::new();
        bad_starts.insert("A3".to_owned(), 0);
        let bad_res = verify_schedule(&VerifyRequest {
            project: p,
            starts: bad_starts,
            finishes: HashMap::new(),
            weights: VerifyWeights::default(),
        });
        assert!(bad_res.ok);
        assert!(!bad_res.feasible);
        assert!(bad_res.precedence_violation_count > 0);
    }
}
