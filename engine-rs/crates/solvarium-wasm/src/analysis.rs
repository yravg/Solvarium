//! WASM bindings for `solvarium-analysis`: DCMA 14-point, seeded Monte Carlo risk & drivers,
//! Earned Value Analysis, Forensics diff/TIA, and schedule feasibility/KPI verification.

use serde::Deserialize;
use serde_json::json;
use solvarium_analysis::forensics::{
    as_planned_vs_as_built, window_attribution, AsBuiltRequest, WindowAttributionRequest,
};
use solvarium_analysis::{
    acumen_histogram_typed, acumen_summary_typed, check_matrix, compute_collapsed, compute_drag,
    compute_float_diag, cost_histogram_typed, cost_summary_typed, cost_tornado_events_typed,
    crash_curve, cumulative_plan_typed, detect_shape_typed, diff_revisions,
    earned_schedule_batch_typed, eva_compute, float_bands_typed, histogram_typed, jcl_typed,
    late_buckets_typed, ld_delay_curve_typed, ld_histogram_typed, ld_money_histogram_typed,
    ld_summary_typed, ld_tradeoff_typed, manpower_peak_typed, measured_mile, measured_mile_typed,
    min_cut, monthly_workability_typed, out_of_sequence_run, pareto_optimal_typed, run_dcma14,
    run_guards, schedule_contingency_typed, simulate_mc, spearman, spider_area_typed,
    stock_check_typed, tail_analysis_typed, tia_run, verify_schedule, waiting_time_typed,
    walk_cash_typed, wbs_rollups_typed, AnalysisProject, CollapsedRequest, CorrGroupInput,
    CrashCurveRequest, DcmaThresholds, DiffRequest, DragRequest, EvaRequest, FloatDiagRequest,
    ForensicRevision, IntegrityRequest, MeasuredMileRequest, MinCutRequest, RiskRequest,
    TiaRequest, VerifyRequest,
};
use solvarium_core::{compute_multiple_float_paths, FloatPathRequest};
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
    spider_area_typed(finish0, wd_idx, cost, field_codes, cond_codes, targets, invert)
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
