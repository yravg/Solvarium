//! Golden Lock Integration Suite for Ported Analysis & SchedGen Engines (Waves 2–9).
//!
//! Locks exact, deterministic Rust reference outputs across all 8 waves (40 ported engines)
//! so upcoming JS fallback retirement cannot introduce silent numerical regressions.

use solvarium_analysis::*;

fn approx_eq(a: f64, b: f64, tol: f64) {
    assert!(
        (a - b).abs() <= tol,
        "expected {a} ≈ {b} (diff {}, tol {tol})",
        (a - b).abs()
    );
}

// ============================================================================
// Wave 2 — Measured Mile, Spearman, Weather Workability, QSRA Shape, Sensitivity
// ============================================================================

#[test]
fn golden_lock_wave2_engines() {
    // 1. Measured Mile
    let mm = measured_mile_typed(
        &[100.0, 120.0, 80.0, 90.0],
        &[50.0, 60.0, 80.0, 90.0],
        &[0, 0, 1, 1],
        100.0,
    );
    // Unimpacted: qty=220, hours=110 -> refRate=2.0 u/h; impacted: qty=170, actualH=170, expectedH=85 -> lostH=85, cost=8500
    approx_eq(mm[0], 220.0, 1e-12);
    approx_eq(mm[1], 110.0, 1e-12);
    approx_eq(mm[2], 2.0, 1e-12);
    approx_eq(mm[3], 85.0, 1e-12);
    approx_eq(mm[4], 8500.0, 1e-12);

    // 2. Spearman Rank Correlation
    let rho = spearman(&[1.0, 2.0, 3.0, 4.0, 5.0], &[2.0, 4.0, 6.0, 8.0, 10.0]);
    approx_eq(rho, 1.0, 1e-12);
    let rho_neg = spearman(&[1.0, 2.0, 3.0, 4.0], &[10.0, 7.0, 4.0, 1.0]);
    approx_eq(rho_neg, -1.0, 1e-12);

    // 3. Weather Monthly Workability & Waiting Time
    // 24 hourly timestamps in Jan 2025 (UTC ms for 2025-01-01 = 1735689600000, or check month)
    let base_ms = 1_735_689_600_000.0f64;
    let ts: Vec<f64> = (0..24)
        .map(|h| base_ms + (h as f64) * 3_600_000.0)
        .collect();
    let hs: Vec<f64> = (0..24).map(|h| if h < 18 { 1.0 } else { 3.0 }).collect();
    let tp = vec![8.0f64; 24];
    let mw = monthly_workability_typed(&ts, &hs, &tp, 2.0, 1.0, 0.0, 0.0);
    assert_eq!(mw.len(), 12);
    assert!(mw[0].is_finite());

    let wt = waiting_time_typed(&ts, &hs, &tp, 1.0, 2.0, 1.0, 0.0, 0.0, 6.0, 0, 20, 42);
    assert!(!wt.is_empty());

    // 4. QSRA Detect Shape (needs >= 20 samples)
    let finishes = [
        10.0, 10.5, 11.0, 11.5, 12.0, 12.0, 12.5, 13.0, 13.0, 13.5, 14.0, 14.0, 14.5, 15.0, 15.0,
        15.5, 16.0, 16.5, 17.0, 18.0,
    ];
    let wd_idx: Vec<i32> = (0..30).collect();
    let shape = detect_shape_typed(&finishes, &wd_idx);
    assert_eq!(shape.n, 20);
    approx_eq(shape.p50.unwrap_or(0.0), 13.5, 1.0);

    // 5. Sensitivity Histogram & Cost Tornado
    let hist = histogram_typed(&finishes, 4);
    assert!(!hist.is_empty());
    let torn = cost_tornado_events_typed(
        &[
            100.0, 150.0, 105.0, 155.0, 110.0, 160.0, 100.0, 150.0, 110.0, 160.0,
        ],
        &[0, 1, 0, 1, 0, 1, 0, 1, 0, 1],
        1,
    );
    assert_eq!(torn.len(), 1);
    assert!(torn[0] > 0.95 && torn[0] <= 1.0); // strong positive point-biserial correlation
}

// ============================================================================
// Wave 3 — LD Exposure, Cost/JCL, Acumen Stats, Contingency, Pareto
// ============================================================================

#[test]
fn golden_lock_wave3_engines() {
    // 6. LD Exposure Summary & Histogram
    let days = [0.0, 0.0, 2.0, 5.0, 10.0, 15.0, 20.0, 25.0];
    let ld_sum = ld_summary_typed(&days, 30.0);
    assert!(ld_sum.len() >= 6);
    approx_eq(ld_sum[0], 5.0, 1e-12); // p50 = 5.0 days
    let ld_h = ld_histogram_typed(&days);
    assert!(!ld_h.is_empty());

    // 7. Cost Summary & JCL
    let costs = [100.0, 110.0, 120.0, 130.0, 140.0];
    let fins = [10.0, 12.0, 14.0, 16.0, 18.0];
    let csum = cost_summary_typed(&costs, 125.0);
    assert_eq!(csum.len(), 5);
    approx_eq(csum[0], 120.0, 1e-12); // p50 = 120.0
    approx_eq(csum[3], 5.0, 1e-12); // n = 5
    approx_eq(csum[4], 0.6, 1e-12); // probWithin(125) = 3/5
    let j = jcl_typed(&fins, &costs, 15.0, 125.0);
    approx_eq(j, 0.6, 1e-12); // 3 of 5 meet both finish <= 15 and cost <= 125

    // 8. Acumen Summary & Histogram
    let ac = acumen_summary_typed(&fins, 12.0, 0.0, &[10.0, 50.0, 80.0]);
    assert!(ac.len() >= 6);
    let ach = acumen_histogram_typed(&fins, 2.0);
    assert!(!ach.is_empty());

    // 9. Schedule Contingency
    let wd_idx: Vec<i32> = (0..30).collect();
    let cont = schedule_contingency_typed(&fins, &wd_idx, 12.0, 0.8, &[], &[]);
    assert!(cont.len() >= 4);

    // 10. Pareto Optimal (min-min: dx = -1, dy = -1)
    let pareto = pareto_optimal_typed(
        &[10.0, 12.0, 15.0, 11.0],
        &[200.0, 150.0, 180.0, 210.0],
        &[1.0, 2.0, 3.0, 4.0],
        -1.0,
        -1.0,
    );
    // (10,200) and (12,150) dominate (15,180) and (11,210)
    assert_eq!(pareto, vec![0, 1]);
}

// ============================================================================
// Wave 4 — Materials, Manpower Peak, Spider Area, Earned Schedule, WBS Rollup
// ============================================================================

#[test]
fn golden_lock_wave4_engines() {
    // 11. Materials Stock & Cash Check (qty=5 triggers shortage on day 0 with 10/day draw)
    let stock = stock_check_typed(&[0, 0], &[0, 2], &[3, 5], &[10.0, 5.0], &[5.0], 6);
    assert!(!stock.is_empty());
    let cash = walk_cash_typed(&[0, 2, 4], &[0, 1, 0], &[100.0, -40.0, 50.0], &[0, 1, 2], 5);
    assert!(cash.len() >= 2);

    // 12. Manpower Peak
    let mp = manpower_peak_typed(&[2.0, 5.0, 3.0, 4.0, 1.0], &[0], &[5], &[4.0], 0, 5);
    assert!(mp.len() >= 3);
    approx_eq(mp[0], 5.0, 1e-12); // peak = 5.0

    // 13. Spider Area Filter
    let wd_idx: Vec<i32> = (0..30).collect();
    let area = spider_area_typed(
        &[10.0, 15.0, 20.0, 25.0],
        &wd_idx,
        &[100.0, 200.0, 300.0, 400.0],
        &[0],
        &[0],
        &[16.0],
        0,
    );
    assert_eq!(area, vec![2, 0, 0, 0, 1, 1, 0, 0]);

    // 14. Earned Schedule & Float Bands
    let cp = cumulative_plan_typed(&[5.0, 10.0, 15.0], &[100.0, 200.0, 300.0], 1);
    assert!(!cp.is_empty());
    let es = earned_schedule_batch_typed(&[0.0, 5.0, 10.0], &[0.0, 50.0, 100.0], 1, &[25.0, 75.0]);
    approx_eq(es[0], 2.5, 1e-12);
    approx_eq(es[1], 7.5, 1e-12);
    let fb = float_bands_typed(&[-2.0, 0.0, 3.0, 10.0, 25.0, 60.0]);
    assert_eq!(fb.iter().sum::<u32>(), 6);

    // 15. WBS Rollups
    let idx_before: Vec<i32> = (0..30).collect();
    let wbs = wbs_rollups_typed(
        &[0.0, 5.0],
        &[5.0, 15.0],
        &[0.0, 2.0],
        &[1, 0],
        &[5.0, 10.0],
        &[100.0, 50.0],
        &[1000.0, 2000.0],
        &[0, 2],
        &[0, 1],
        &idx_before,
        29,
        &[3000.0],
    );
    assert!(!wbs.is_empty());
    approx_eq(wbs[0], 2.0, 1e-12); // count = 2
    approx_eq(wbs[1], 1.0, 1e-12); // crit = 1
    approx_eq(wbs[2], 0.0, 1e-12); // min start
    approx_eq(wbs[3], 15.0, 1e-12); // max finish
}

// ============================================================================
// Wave 5 — Tighten Float, SchedGen Classify, Risk Sample, XLG Weather, CPM Kernel
// ============================================================================

#[test]
fn golden_lock_wave5_engines() {
    // 16. Tighten Float
    let wl: Vec<i32> = (0..30).collect();
    let fi: Vec<i32> = (0..32).map(|i| i.min(30)).collect();
    let ib: Vec<i32> = (0..32).map(|i| i.min(30)).collect();
    let tf = tighten_float_typed(
        &[5, 20, 2],
        &[0, 0, 0],
        &[0, 1, 2],
        &[0, 0, 0],
        &[0, 1, 2],
        &[0, 0, 1, 2],
        &[0, 1],
        &[0, 0],
        &[0, 0],
        &[0, 30],
        &wl,
        &[0, 32],
        &fi,
        &[0, 32],
        &ib,
        &[29],
        0,
        5,
    );
    assert!(tf.len().is_multiple_of(2));

    // 17. SchedGen Classify Batch (3 f64s per activity: [typeIdx, confidence, alt])
    let cls = schedgen_classify_batch_typed(
        &[5.0, 5.0],
        &[10.0, 10.0],
        4,
        &[0, 1, 2],
        &[0, 1],
        &[4.0, 4.0],
        &[10.0, 0.0],
        &[0, 1, 1],
        &[0],
    );
    assert_eq!(cls.len(), 6);
    assert_eq!(cls[0], 0.0); // act 0 classified as type 0
    assert_eq!(cls[3], -2.0); // act 1 dur == 0 -> milestone (-2)

    // 18. Risk Sampling (Norm CDF / Inv / Inverse Batch)
    let cdf = norm_cdf_batch_typed(&[0.0, 1.959963984540054]);
    approx_eq(cdf[0], 0.5, 1e-9);
    approx_eq(cdf[1], 0.975, 1e-6);
    let inv = norm_inv_batch_typed(&[0.5]);
    approx_eq(inv[0], 0.0, 1e-9);
    let smp = risk_inverse_batch_typed(&[0], &[10.0], &[15.0], &[20.0], &[0.5]);
    approx_eq(smp[0], 15.0, 1e-9);

    // 19. XLG Weather Downtime
    let wx = xlg_weather_downtime_typed(
        &[0],
        &[3],
        &[0],
        &[0],
        &[2.0],
        &[15.0],
        0,
        &[1.0, 3.0, 1.0, 1.0, 1.0],
        &[10.0, 10.0, 10.0, 10.0, 10.0],
        1,
    );
    assert!(!wx.is_empty());

    // 20. CPM Kernel Solve Batch
    let cpm_out = cpm_kernel_solve_batch_typed(
        &[0, 1],
        &[0, 0, 1],
        &[0],
        &[0],
        &[0],
        &[0, 1, 1],
        &[1],
        &[0],
        &[0],
        &[0, 0],
        &[0, 0],
        &[0, 0],
        &[0, 0],
        &[0, 0],
        &[0, 0, 0],
        &[],
        &[],
        &[0, 30],
        &wl,
        &[0, 32],
        &fi,
        &[0, 32],
        &ib,
        &[29],
        0,
        0,
        1,
        &[5, 7],
        &[5, 7],
    );
    assert_eq!(cpm_out[0], 12); // makespan = 5 + 7 = 12
}

// ============================================================================
// Wave 6 & 7 — Network Layout, XLG Rates, Risk Benchmark, Value Dist, SchedGen Progress
// ============================================================================

#[test]
fn golden_lock_wave6_and_wave7_engines() {
    // 21. AON Pack Lanes & Find Loop (returns [numLanes, lane0, lane1, lane2])
    let lanes = aon_pack_lanes_typed(&[0, 5, 2], &[4, 9, 6], &[1, 1, 0], &[0, 0, 0], 1, 1, 0);
    assert_eq!(lanes, vec![2, 0, 0, 1]);
    let lp = find_loop_typed(3, &[0, 1, 2, 3], &[1, 2, 0]);
    assert!(!lp.is_empty());

    // 22. XLG Curve Stats & Learning Curve
    let cs = xlg_curve_stats_typed(&[10.0, 20.0, 30.0, 40.0, 50.0]);
    assert_eq!(cs[0], 5.0);
    approx_eq(cs[2], 30.0, 1e-12); // p50
    approx_eq(cs[4], 30.0, 1e-12); // mean
    let lc = xlg_learning_curve_typed(&[50, 60, 80, 100, 100, 100], &[0, 0, 0, 0, 0, 0], 1, 2, 6);
    assert_eq!(lc.len(), 17);
    assert!(lc[0].is_finite() && lc[0] >= 0.0);

    // 23. Risk Benchmark Curve
    let rb = risk_benchmark_curve_typed(
        &[10.0, 12.0, 14.0, 16.0, 18.0],
        &[10.0, 15.0, 20.0],
        &[0.1, 0.5, 0.9],
        &[12.0, 16.0],
    );
    assert!(!rb.is_empty());

    // 24. Value Distribution Samples
    let vd = value_dist_samples_typed(
        &[10.0, 12.0, 14.0, 16.0],
        &[1000.0, 12.0, 10.0, 50.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        4,
    );
    assert!(!vd.is_empty());

    // 25. SchedGen Progress Snapshots & Three-Point PERT
    let idx_b: Vec<i32> = (0..32).collect();
    let is_w = vec![1u8; 32];
    let ps =
        schedgen_progress_snapshots_typed(&[5, 5], &[0, 5], &[5, 10], &idx_b, &is_w, 30, 10, 2);
    assert!(!ps.is_empty());
    let tp = schedgen_three_point_typed(&[10, 20], &[0.8, 0.75], &[1.3, 1.5]);
    assert_eq!(tp, vec![8, 10, 13, 10, 15, 20, 30, 21]);
}

// ============================================================================
// Wave 8 — Baseline EVM, DCMA 14-Point, DSV Curves, Spider Summary, SchedGen Features
// ============================================================================

#[test]
fn golden_lock_wave8_engines() {
    // 26. Baseline EVM
    let evm = baseline_evm_typed(
        &[0.0, 10.0],
        &[10.0, 20.0],
        &[10.0, 22.0],
        &[1000.0, 2000.0],
        &[100.0, 50.0],
        &[1100.0, 900.0],
        &[0, 0],
        1,
        15.0,
        20.0,
        4,
    );
    approx_eq(evm[0], 3000.0, 1e-9); // total BAC
    approx_eq(evm[1], 2000.0, 1e-9); // PV at dd=15 (1000 + 0.5*2000)
    approx_eq(evm[2], 2000.0, 1e-9); // EV (1000 + 0.5*2000)
    approx_eq(evm[3], 2000.0, 1e-9); // AC (1100 + 900)

    // 27. DCMA 14-Point Eval
    let dcma = dcma14_eval_typed(
        &[0b0000_0001, 0b0000_0001],
        &[0.0, 5.0],
        &[10.0, 12.0],
        &[f64::NAN, f64::NAN],
        &[f64::NAN, f64::NAN],
        &[0.0, 10.0],
        &[10.0, 22.0],
        &[0b0000_0000],
        &[0.0],
        1,
        1,
        0.0,
        44.0,
        44.0,
    );
    assert!(dcma.len() >= 14);

    // 28. XLG DSV Curves
    let dsv_p =
        dsv_planned_curve_typed(&[0.5, 0.5], &[0.0, 10.0], &[10.0, 20.0], &[0.0, 10.0, 20.0]);
    approx_eq(dsv_p[0], 0.0, 1e-9);
    approx_eq(dsv_p[1], 50.0, 1e-9);
    approx_eq(dsv_p[2], 100.0, 1e-9);
    let dsv_a = dsv_actual_curve_typed(&[0.0, 10.0], &[0.0, 45.0], &[0.0, 10.0, 20.0], 10.0);
    approx_eq(dsv_a[1], 45.0, 1e-9);
    assert!(dsv_a[2].is_nan());
    let dsv_f = dsv_forecast_curve_typed(
        &[0.5, 0.5],
        &[1.0, 0.5],
        &[0.0, 10.0],
        &[10.0, 20.0],
        &[10.0, 20.0],
        10.0,
    );
    approx_eq(dsv_f[0], 0.75, 1e-9);
    let dsv_s = dsv_spool_curve_typed(&[0, 1], &[5.0, 15.0], &[10.0, 20.0], 10.0);
    assert_eq!(dsv_s[0], 1); // 1 forecast spool

    // 29. Spider Summary Union, Topo Order & WorkDays Batch
    let su = spider_summary_union_typed(&[0.0, 5.0, 20.0], &[10.0, 15.0, 25.0], &[0, 0, 0]);
    approx_eq(su[0], 20.0, 1e-9); // [0,15] U [20,25] = 15 + 5 = 20
    let topo = spider_topo_order_typed(3, &[0, 1], &[1, 2]);
    assert_eq!(topo, vec![0, 1, 2]);
    let swd = spider_work_days_batch_typed(
        &[0.0, 10.0 * 86_400_000.0],
        &[5.0 * 86_400_000.0, 15.0 * 86_400_000.0],
        &[0.0],
        &[15.0 * 86_400_000.0],
    );
    assert_eq!(swd, vec![10]);

    // 30. SchedGen Net Metrics & Realism Fit
    let nm = schedgen_net_metrics_typed(
        &[5.0, 5.0],
        &[2.0, 2.0],
        &[0, 5],
        &[5, 10],
        &[0.0, 0.0],
        &[1, 1],
        10,
    );
    approx_eq(nm[1], 1.0, 1e-12); // critShare = 1.0
    let rf = schedgen_realism_dur_fit_typed(&[0, 0], &[10.0, 10.0], &[10.0], &[0.5], &[10]);
    approx_eq(rf[0], 1.0, 1e-12); // exact median match -> fit = 1.0
}

// ============================================================================
// Wave 9 — ALICE Cost, PLV S-Curve, Vessel Use / HLV Time, Geodesy, SchedGen Calendar
// ============================================================================

#[test]
fn golden_lock_wave9_engines() {
    // 31. ALICE Cost Report
    let is_work = [1u8, 1, 1, 1, 1, 0];
    let usage = [0.0, 2.0, 4.0, 1.0, 3.0, 0.0];
    let ac = alice_cost_report_typed(&usage, &is_work, &[100.0], &[5.0], 5);
    assert_eq!(ac, vec![10.0, 1000.0, 600.0, 0.5]);

    // 32. XLG PLV S-Curve & Vessel Time
    let sc = plv_scurve_typed(
        &[0.6, 0.4],
        &[100.0, 50.0],
        &[0, 0, 0, 1, 1],
        &[1, 0, 4, 2, 0],
        &[0.0, 10.0, 100.0, 20.0, 30.0],
        &[0.0, 110.0, 100.0, 20.0, 80.0],
        &[0.0, 100.0, 0.0, 0.0, 50.0],
        &[0.0, 55.0, 110.0],
    );
    assert_eq!(sc, vec![3.0, 40.3, 86.0]);
    let pvt = plv_vessel_time_typed(&[0, 4, 1, 2, 3], &[12.5, 2.5, 5.0, 3.0, 2.0]);
    assert_eq!(pvt[0], 25.0);
    assert_eq!(pvt[1], 12.5);
    assert_eq!(pvt[2], 50.0);

    // 33. XLG Vessel Utilisation & HLV Time
    let vu = vessel_utilisation_typed(&[3, 0, 3, 0, 3], &[5], &[1000.0], 5);
    assert_eq!(vu[0], 1.0);
    assert_eq!(vu[19], 3.0); // onHire
    assert_eq!(vu[20], 66.7); // workPct
    assert_eq!(vu[21], 3000.0); // cost
    let hlv = hlv_vessel_time_typed(&[0, 4], &[0.0, 1200.0], &[1200.0, 1800.0], 1440.0);
    assert_eq!(hlv[0], 20.0);
    assert_eq!(hlv[21], 24.0);
    assert_eq!(hlv[23], 83.3);

    // 34. XLG UTM-to-LatLon & NMI Distance Matrix
    let ll = utm_to_latlon_batch_typed(
        &[612_345.0, 620_000.0],
        &[1_078_000.0, 1_090_000.0],
        &[47, 47],
        &[0, 0],
    );
    approx_eq(ll[0], 9.750_525_525, 1e-9);
    approx_eq(ll[1], 100.024_264_193, 1e-9);
    let dm = nmi_distance_matrix_typed(&[ll[0], ll[2]], &[ll[1], ll[3]]);
    assert_eq!(dm[0], 0.0);
    assert_eq!(dm[3], 0.0);
    assert_eq!(dm[1], dm[2]);
    assert!(dm[1] > 7.5 && dm[1] < 7.8);

    // 35. SchedGen Calendar Scanner
    let wk = [1u8, 1, 1, 1, 1, 0, 0];
    let hols = [101u16, 1225, 1226];
    let season_mask = (1u16 << 11) | (1u16 << 0) | (1u16 << 1);
    let cal = schedgen_calendar_scan_typed(20_089, &wk, 2, &hols, season_mask, 0.1, 364);
    assert_eq!(cal[0], 4);
    assert_eq!(cal[1], 4);
    assert_eq!(cal[2], 63);
}

// ============================================================================
// Wave 10 — Logic Gen, Playback Curves, XLG Rate Curves, ALICE Resource Level, Contract Exposure
// ============================================================================

#[test]
fn golden_lock_wave10_engines() {
    // 36. Schedule Logic Generator & Open-End Graph Engine
    let oc = logic_open_counts_typed(&[0, 0, 0, 0], &[0, 0, 0, 0, 0], &[]);
    assert_eq!(oc, [3, 3, 4]);
    let links = logic_generate_typed(
        &[0, 0, 0, 0],
        &[0, 1, 2, 3],
        &[0.0, 5.0, 10.0, 15.0],
        &[5.0, 10.0, 15.0, 20.0],
        &[1, 1, 1, 1],
        &[0, 0, 1, 1],
        &[0, 0, 0, 0, 0],
        &[],
        &[0, 4],
        &[0, 1, 2, 3],
        2,
        0,
    );
    assert_eq!(links.len(), 18); // 3 links * 6 floats
    assert_eq!(&links[0..6], &[0.0, 1.0, 0.0, 0.0, 0.0, 0.7]);
    assert_eq!(&links[6..12], &[1.0, 2.0, 0.0, 0.0, 0.0, 0.7]);
    assert_eq!(&links[12..18], &[2.0, 3.0, 0.0, 0.0, 0.0, 0.7]);

    // 37. Time-Cost Playback Curves
    let sc = playback_scurve_typed(&[0.0, 2.0], &[4.0, 6.0], &[400.0, 800.0], 0, 0, 6);
    assert_eq!(
        sc,
        vec![1.0, 0.0, 100.0, 200.0, 500.0, 800.0, 1000.0, 1200.0]
    );
    let cc = playback_count_curve_typed(&[4.0, 6.0], 0, 6);
    assert_eq!(cc, vec![1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 1.0, 2.0]);

    // 38. XLG Production Rate Curves & Statistics
    let xsc = xlg_rate_scurve_typed(&[10.0, 20.0, 20.0], &[600.0, 1200.0, 1200.0], 25.0);
    assert_eq!(
        xsc,
        vec![50.0, 2.0, 3.0, 20.0, 60.0, 100.0, 20.0, 60.0, 100.0]
    );
    approx_eq(
        xlg_rate_pearson_typed(&[1.0, 2.0, 3.0, 4.0], &[2.0, 4.0, 6.0, 8.0]),
        1.0,
        1e-12,
    );
    assert_eq!(
        xlg_rate_histogram_typed(&[5.0, 15.0, 25.0, 35.0], &[10.0, 20.0, 30.0]),
        vec![1, 1, 1, 1]
    );
    let xlt = xlg_rate_line_table_typed(&[12.345], &[10.0], &[100.0], &[120.0]);
    assert_eq!(
        xlt,
        vec![10.0, 0.83, 0.5, 12.345, 10.0, 100.0, 120.0, 10.0, 0.83, 0.5]
    );
    let xdt = xlg_rate_downtime_split_typed(&[10.0, 30.0, 20.0, 40.0], 2, 2);
    assert_eq!(xdt, vec![100.0, 30.0, 70.0, 30.0, 70.0, 40.0, 60.0]);
    let xrr = xlg_rate_repair_rates_typed(&[5.0, 10.0], &[100.0, 200.0]);
    assert_eq!(xrr, vec![5.0, 5.0, 15.0, 300.0, 5.0]);
    let xmx = xlg_rate_matrix_typed(&[4.0, 8.0, 6.0, 2.0], 2, 2);
    assert_eq!(xmx, vec![4.0, 2.0, 8.0, 6.0, 4.0, 4.0, 10.0, 10.0, 20.0]);

    // 39. ALICE Resource Tagging Maturity Classifier
    let rl = alice_resource_level_typed(
        &[5.0, 5.0, 5.0, 5.0, 0.0],
        &[0, 0, 1, 2, 3, 3],
        &[0, 1, 1],
        &[0.0, 0.0, 40.0],
        &[0, 1],
    );
    assert_eq!(rl, vec![1, 1, 1, 1, 1, 1, 2, 3, 4, 0]);

    // 40. Contract LD Exposure & Working-Day Gap Calculator
    let ce = contract_exposure_typed(
        &[0, 0, 1],
        &[2, 1, 0],
        &[20_458.0, 100.0, 0.0],
        &[20_465.0, 120.0, 0.0],
        &[10_000.0, 50_000.0, 1_000.0],
        &[0, 1, 0],
        &[40_000.0, f64::NAN, f64::NAN],
        &[0.0, 5.0, 0.0],
        &[1, 1, 1, 1, 1, 0, 0],
        &[],
        &[],
    );
    assert_eq!(ce[0], 190_000.0);
    assert_eq!(ce[1], 40_000.0);
    assert_eq!(ce[2], 100.0);
    assert_eq!(ce[3], 2.0);
    assert_eq!(ce[4], 1.0);
    assert_eq!(ce[5], 1.0);
    assert_eq!(ce[6], 2.0);
    assert_eq!(ce[7], 5.0);
    assert_eq!(ce[9], 40_000.0);
    assert_eq!(ce[11], 3.0);
}

#[test]
fn golden_lock_wave11_engines() {
    let mob = objective_mobilisation_typed(
        &[1.0, 1.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0],
        10,
        1,
        2,
    );
    assert_eq!(mob, vec![2, 2]);
    let rm = objective_rank_metrics_typed(
        &[0.0, 3.0, 2.0, 1.0, 5.0, 0.0],
        3,
        2,
        &[0, 0, 1],
        &[2.0, 5.0, 1.0],
        &[6.0, 10.0, 4.0],
        2,
        &[12.0, 8.0],
        &[10.0, 10.0],
        &[-1.0, -2.0],
        &[5.0, 4.0],
    );
    approx_eq(rm[0], 8.0, 1e-12);
    approx_eq(rm[1], 11.0, 1e-12);
    approx_eq(rm[2], 6.0, 1e-12);

    let sc = scorecard_composite_typed(&[1, 2, 3, 4], &[0, 1, 2, 3], &[12.0, 6.0, 6.0, 6.0]);
    approx_eq(sc, 62.5, 1e-12);
    assert_eq!(scorecard_maturity_typed(sc), 2);
    let gc = scorecard_group_cards_typed(&[0, 0, 1], &[0, 1, 2], &[2.0, 2.0, 1.0], 2);
    approx_eq(gc[0], 75.0, 1e-12);
    approx_eq(gc[6], 0.0, 1e-12);

    let sh = hlv_shift_hours_typed(
        &[0, 0, 0, 1],
        &[6.0, 6.0],
        &[6.0, 6.0],
        &[0.5, 0.5],
        &[2.0, 2.0],
        &[0.5, 0.5],
        2.0,
    );
    assert_eq!(sh[0], 4.0);
    assert_eq!(sh[1], 9.0);
    let cm = hlv_check_main_typed(
        &[1],
        &[60.0],
        &[2.0],
        &[0.0, 720.0],
        &[6.0, 6.0],
        &[6.0, 6.0],
    );
    assert_eq!(cm[0], 1.0);
    let vp = hlv_vessel_pool_typed(&[0, 0], &[0, 1], &[10.0, 15.0], &[25.0, 30.0], 1);
    assert_eq!(vp[0], 1.0);
    let fp = hlv_fuel_plan_typed(
        1000.0,
        300.0,
        0.2,
        &[0.0, 1440.0],
        &[24.0, 24.0],
        &[80.0, 80.0],
    );
    assert_eq!(fp[0], 1.0);
    assert_eq!(fp[4], 1.0);

    let ep = xlg_earned_vs_planned_typed(
        &[0.0, 1.0, 2.0, 3.0],
        &[50.0, 40.0, 30.0, 70.0],
        50.0,
        500.0,
    );
    assert_eq!(ep[0], 190.0);
    assert_eq!(ep[2], 95.0);
    let al = xlg_rate_alarm_typed(&[f64::NAN, f64::NAN, 40.0, 38.0, 52.0], 45.0);
    assert_eq!(al, vec![0, 0, 1, 2, 3]);
    let wk = xlg_weekly_report_typed(
        &[10, 11, 12],
        &[50.0, 60.0, 70.0],
        &[720.0, 720.0, 720.0],
        10,
        12,
    );
    assert_eq!(wk[0], 180.0);
    assert_eq!(wk[3], 5.0);

    let lr = hlv_lift_register_typed(
        &[400.0, 500.0],
        &[40.0, 50.0],
        &[1.1, 1.1],
        &[0.05, 0.1],
        &[600.0, 600.0],
        &[0, 0],
    );
    assert_eq!(lr[2], 0.0);
    assert_eq!(lr[6], 1.0);
    let lk = hlv_lift_kpis_typed(
        &[400.0, 500.0],
        &[100.0, f64::NAN],
        &[25.0, 0.0],
        &[12.0, 0.0],
        0.0,
        200.0,
    );
    assert_eq!(lk[0], 1.0);
    assert_eq!(lk[6], 12.0);

    let ll = plv_lay_log_typed(
        &[1, 1, 2],
        &[0, 1, 0],
        &[30.0, 35.0, 25.0],
        &[1, 0, 2],
        12.2,
        1.0,
        2.0,
        60.0,
    );
    assert_eq!(ll[2], 90.0);
    let co = plv_close_out_typed(
        &[100.0],
        &[12.2],
        &[48.0],
        &[0, 0],
        &[1, 1],
        &[30.0, 35.0],
        &[2, 2],
        &[4.0, 3.0],
        2.5,
    );
    assert_eq!(co[2], 65.0);
    assert_eq!(co[8], 1.0);
    let dr = plv_day_rate_typed(
        &[1, 1],
        &[30.0, 35.0],
        &[1, 1],
        &[1, 0],
        &[12.0, 4.0],
        &[1, 1, 1],
        &[18.0, 14.0, 16.0],
        1,
        60.0,
        80.0,
    );
    assert_eq!(dr[5], 16.0);

    let dt = field_downtime_summary_typed(
        &[0, 0],
        &[100, 100],
        &[120.0, 60.0],
        &[0, 1],
        &[1, 0],
        &[1, 0],
        &[24.0],
        &[3.0],
        1,
    );
    assert_eq!(dt[2], 3.0);
    assert_eq!(dt[13], 3.0);
    assert_eq!(dt[19], 1.0);

    let pc = field_pob_capacity_typed(&[0, 0, 1], &[0, 1, 0], &[10.0, 20.0], 2, 2);
    assert_eq!(pc[0], 3.0);
    assert_eq!(pc[3], 36.0);
    let pf = field_pob_forecast_typed(
        &[5.0],
        &[8.0],
        &[0, 0],
        &[2, 1],
        &[4.0, 2.0],
        &[1.0, 0.0],
        1,
    );
    assert_eq!(pf[8], 2.0);
    let cc = field_pob_cert_checks_typed(&[0, 0], &[0, 1], &[90, 110], &[150, 150], 100, 130);
    assert_eq!(cc[0], 1);
    assert_eq!(cc[3], 1);
    assert_eq!(cc[6], 1);

    let pd = cd_risk_pdates_typed(&[100.0, 102.0, 104.0, 106.0, 110.0], 104.0, &[50.0, 80.0]);
    approx_eq(pd[1], 0.6, 1e-12);
    let ld = cd_risk_ld_exposure_typed(
        &[100.0, 110.0],
        &[105.0, 108.0],
        &[110.0, 115.0],
        1000.0,
        1,
        10.0,
        500_000.0,
    );
    assert_eq!(ld[0], 5000.0);
    assert_eq!(ld[1], 15000.0);
    let eot =
        cd_risk_eot_tracker_typed(&[100, 100], &[110, i32::MIN], &[120, i32::MIN], 7, 28, 135);
    assert_eq!(eot, vec![107, 128, 1, 3, 107, 128, 2, 7]);

    let cut = alice_check_group_typed(4, &[0], &[0, 1], &[1, 2]);
    assert_eq!(cut, vec![3]);
    let bfs = alice_spanning_forest_typed(3, &[0], &[0, 1], &[1, 2], 0, 1);
    assert_eq!(&bfs[..3], &[-1, 0, 1]);
}

#[test]
fn golden_lock_wave12_engines() {
    let dl = dsv_derive_log_typed(&[0.0, 720.0, 1440.0], 2880.0);
    assert_eq!(dl.len(), 15);
    assert_eq!(dl[1], 720.0);
    assert_eq!(dl[14], 1.0);
    let dc = dsv_day_check_typed(&[0.0, 720.0, 1440.0], &[1, 1, 1], 2880.0);
    assert_eq!(dc, vec![0.0, 1440.0, 0.0, 1440.0, 1440.0, 0.0]);
    let bd = dsv_breakdowns_typed(
        &[0.0, 120.0, 300.0],
        &[120.0, 300.0, 480.0],
        &[1, 0, 2],
        &[0, 0, 0],
    );
    assert_eq!(bd, vec![0.0, 2.0, 300.0]);
    let ct = dsv_charter_table_typed(
        &[0.0, 720.0],
        &[720.0, 1440.0],
        &[0, 1],
        &[1.0, 0.0],
        &[0, 1],
        2,
        100_000.0,
    );
    assert_eq!(ct[0], 1.0);
    assert_eq!(ct[2], 1440.0);
    assert_eq!(ct[3], 50_000.0);
    assert_eq!(
        dsv_charter_period_typed(&[0.0, 100.0], &[100.0, 500.0], 50.0, 1, 400.0),
        150.0
    );

    let ss = dsv_spool_status_typed(
        &[0, 1],
        &[0, 0, 1],
        &[0.4, 0.6, 1.0],
        &[100.0, 100.0, 50.0],
        &[1000.0, 1200.0, f64::NAN],
        &[1100.0, 1300.0, 2000.0],
        2,
    );
    assert_eq!(ss[0], 1.0);
    assert_eq!(ss[1], 100.0);
    assert_eq!(ss[2], 1200.0);
    assert_eq!(ss[3], 5.0);
    let tc = dsv_tiein_counts_typed(&[0, 1], &[0, 0], &[1, 0], &[1, 0], &[2, 0], &[3, 0], 1);
    assert_eq!(tc, vec![2, 1, 1, 1, 1, 0, 1, 0, 2]);
    let lc = dsv_lift_check_typed(&[0, 0], &[25.0, 40.0], 100.0);
    assert_eq!(lc, vec![1.0, 40.0, 40.0]);
    let ps = dsv_punch_summary_typed(&[0, 1, 0], &[100.0, 50.0, 200.0], 150.0);
    assert_eq!(ps, vec![2, 1, 1, 0]);

    let ed = cd_edate_batch_typed(&[20_119], &[1]);
    assert_eq!(ed, vec![20_147]);
    let nc = cd_ntp_chain_typed(&[20_000, 20_050], &[1, 1], &[30, 30]);
    assert_eq!(nc, vec![20_000, 0, 20_030, 20]);
    let cf = cd_from_ntp_typed(
        20_000,
        1,
        &[2],
        &[7],
        &[0],
        &[1],
        &[15],
        &[0],
        &[5],
        &[1],
        &[1],
    );
    assert_eq!(cf[0], 20_031);
    assert_eq!(cf[1], 20_050);
    assert_eq!(cf[2], 20_065);
    let tt = cd_time_to_cd_typed(&[20_000], &[20_100], &[20_080], &[0], &[0, 1], &[20_090]);
    assert_eq!(tt[0], 20.0);
    approx_eq(tt[1], 0.8, 1e-12);
    assert_eq!(tt[2], 2.0);
    assert_eq!(tt[3], 10.0);

    let cr = cd_register_batch_typed(
        &[20_000],
        &[20_000],
        &[1],
        &[10],
        &[20],
        &[i32::MIN],
        &[20_050],
        &[20_055],
        &[i32::MIN],
    );
    assert_eq!(cr[0], 20_041);
    assert_eq!(cr[3], 1);
    assert_eq!(cr[4], -9);
    assert_eq!(cr[8], 0);
    let kd = cd_key_dates_typed(&[20_000], &[2], &[i32::MIN], &[20_050]);
    assert_eq!(kd[0], 20_061);
    assert_eq!(kd[1], 2);
    assert_eq!(kd[2], 11);

    assert_eq!(
        exc_check_summary_typed(&[0, 0, 1, 2, 3]),
        vec![2, 1, 1, 1, 5]
    );
    let sc = exc_submission_calendar_typed(
        &[20_000, 20_000],
        &[14, 0],
        &[0, 7],
        &[0, 0],
        &[0, 1],
        20_020,
    );
    assert_eq!(sc[0], 20_014);
    assert_eq!(sc[1], 2);
    assert_eq!(sc[2], 6);
    assert_eq!(sc[4], 0);
    let la = exc_lookahead_typed(
        &[20_010, 20_005],
        &[20_015, 20_012],
        &[1, 0],
        &[0, 0],
        &[0, 0],
        20_014,
        30,
    );
    assert_eq!(la[0], 2);
    assert_eq!(la[1], 1);
    assert_eq!(la[3], 1);

    let fa = field_actuals_from_log_typed(
        &[0, 0],
        &[0.0, 360.0],
        &[360.0, 720.0],
        &[1, 0],
        &[12.0],
        0,
        0.0,
    );
    assert_eq!(fa[0], 0.0);
    approx_eq(fa[2], 0.5, 1e-12);
    assert_eq!(fa[3], 6.0);
    let fr = field_forecast_rerun_typed(
        10_000.0,
        &[1, 1],
        &[1, 0],
        &[0, 0],
        &[0.0, 100.0],
        &[100.0, 400.0],
        &[f64::NAN, f64::NAN],
        1,
        2.0,
        &[0, 1],
    );
    assert_eq!(fr[1], 3.0);
    assert_eq!(fr[3], 1.0);
    assert_eq!(fr[4], 1.0);
    assert_eq!(
        field_in_window_typed(&[1, 0, 1], &[10, 12, 20], 10, 15),
        vec![1, 2, 0]
    );

    assert_eq!(hlv_hookup_counts_typed(&[1, 1, 0, 0]), vec![2.0, 4.0, 50.0]);
    assert_eq!(
        hlv_hookup_delays_typed(&[10.0, 20.0], &[0, 0], 15.0),
        vec![0.0, 5.0]
    );
    let sp = hlv_hookup_step_plan_typed(&[10.0, 17.0, 30.0], &[0, 0, 0], 15.0, 6.0);
    assert_eq!(sp, vec![0.0, 1.0, 1.0, 5.0, 1.0, 3.0, 0.0, 0.0]);
    let ru = hlv_hookup_rollup_typed(&[0, 0, 1], &[1, 0, 1], 2);
    assert_eq!(ru[0], 2.0);
    assert_eq!(ru[3], 1.0);
    assert_eq!(ru[6], 1.0);

    let pp = field_passage_plans_typed(&[3, 2], &[3, 1], &[0, 0], &[10_000.0, 20_000.0], 720.0);
    assert_eq!(pp[0], 2.0);
    assert_eq!(pp[1], 1.0);
    assert_eq!(pp[3], 1.0);
    assert_eq!(pp[5], 9_280.0);
    assert_eq!(
        field_handover_lags_typed(100, 105, i32::MIN),
        vec![5, i32::MIN, 1]
    );
    assert_eq!(
        field_mws_chain_typed(&[1, 0], &[1, 1], &[1, 0], &[0, 1]),
        vec![1, 0, 0, 1]
    );

    assert_eq!(
        cd_source_spread_typed(&[0, 3], &[100, 115, 105]),
        vec![100, 115, 15]
    );
    assert_eq!(
        cd_driving_path_typed(
            &[10.0, 25.0, 20.0, 40.0],
            &[0, 0, 1, 2, 4],
            &[0, 0, 1, 2],
            3
        ),
        vec![3, 1, 0]
    );
    assert_eq!(
        cd_seasonal_inside_typed(&[1115, 201, 615], 1101, 228),
        vec![1, 1, 0]
    );

    let rtd = rate_to_duration_typed(12.2, 12.2, 10.0, 0, 0.5, 1, 120.0, 2, 80.0, 150.0, 1, 10.0);
    assert_eq!(rtd[0], 1000.0);
    assert_eq!(rtd[3], 8.3);
    assert_eq!(
        rate_spider_feed_typed(1000.0, 120.0),
        vec![5.0, 1000.0, 200.0, 8.3]
    );
    let af = rate_airl_feed_typed(1000.0, 100.0, 2.0, 2.0);
    assert_eq!(af[2], 10.0);
    assert_eq!(
        rate_risk_feed_typed(1000.0, 80.0, 100.0, 125.0, 0, 0.8, 0.9),
        vec![8.0, 10.0, 12.5]
    );

    let bm = rate_benchmark_typed(&[10.0, 10.0], &[12.0, 15.0], &[1, 0], &[f64::NAN, 1.2]);
    assert_eq!(bm[0], 0.0);
    assert_eq!(bm[2], 1.2);
    assert_eq!(bm[4], 12.0);
    let te = rate_tender_estimate_typed(
        12.2,
        5.0,
        1.5,
        3.0,
        2.0,
        100.0,
        80.0,
        &[70.0, 90.0],
        &[12.2],
        &[16.0],
    );
    assert_eq!(te[0], 1000.0);

    let gs = gantt_daily_sum_series_typed(&[1.0, 2.0, 3.0, 2.0, 1.0, 0.0], 2, 3, 1);
    assert_eq!(gs, vec![24.0, 24.0, 24.0]);
    let bk = gantt_bucketize_typed(&[2.0, 5.0, 3.0, 1.0, 4.0, 6.0, 2.0], 5.0, 1, 0.0, 0);
    assert_eq!(bk, vec![0.0, 7.0, 6.0, 5.0, 1.0]);
    let dp = gantt_departments_typed(
        &[0],
        &[80.0],
        1,
        &[5.0],
        &[8.0],
        &[0.0],
        &[5.0],
        &[0],
        &[0],
        &[2.0],
    );
    assert_eq!(dp, vec![80.0, 5.0, 800.0, 0.0, 5.0, 80.0]);
    let ev = gantt_eva_panel_typed(
        &[0.0, 2.0],
        &[4.0, 6.0],
        &[400.0, 800.0],
        &[50.0, 25.0],
        4,
        6.0,
    );
    assert_eq!(ev[8], 400.0);
    assert_eq!(ev[9], 0.5);
}

#[test]
fn golden_lock_wave13_engines() {
    // 1. std_core
    let cr = std_core_class_rollup_typed(&[0, 1, 4, -1], &[120.0, 90.0, 30.0, 60.0]);
    assert_eq!(cr, vec![2.0, 1.5, 0.0, 0.0, 0.5, 0.0, 4.0]);
    assert_eq!(
        std_core_op_minutes_typed(
            &[1, 0, 1],
            &[0.0, 360.0, 600.0],
            &[360.0, 360.0, 240.0],
            0.0,
            720.0
        ),
        480.0
    );
    let dc = std_core_day_check_typed(&[0, 0], &[0.0, 720.0], &[720.0, 1440.0], 1);
    assert_eq!(dc, vec![1440.0, 0.0, 0.0]);
    let lg = std_core_ledger_typed(100.0, 50.0, 10.0, 20.0, &[10.0, 20.0, 30.0]);
    assert_eq!(lg, vec![120.0, 6.0]);
    let td = std_core_to_date_typed(&[5.0, 2.0, 3.0, 4.0], 2, 2);
    assert_eq!(
        td,
        vec![5.0, 0.0, 5.0, 2.0, 0.0, 2.0, 3.0, 5.0, 8.0, 4.0, 2.0, 6.0]
    );

    // 2. rules_apply
    let rr = rules_apply_risk_run_typed(
        &[100.0],
        &[20_105.0],
        20_000.0,
        200,
        42,
        -10.0,
        20.0,
        &[50.0, 80.0],
    );
    assert_eq!(rr.len(), 3);
    assert!(rr[0] >= 20_090.0 && rr[1] >= rr[0] && rr[2] >= 0.0 && rr[2] <= 1.0);
    let ld = rules_apply_ld_total_typed(&[5.0, -2.0, 10.0], 1000.0, 1, 12_000.0);
    assert_eq!(ld, vec![12_000.0, 1.0, 5000.0, 0.0, 10_000.0]);
    assert_eq!(
        rules_apply_eval_cd_checks_typed(0, &[100, 200], &[105, 201], &[1, 1], 2.0, 150),
        vec![0]
    );

    // 3. rules_std
    assert_eq!(
        rules_std_semver_cmp_batch_typed(
            &[1, 1],
            &[2, 2],
            &[0, 0],
            &[1, 0],
            &[1, 1],
            &[2, 2],
            &[0, 0],
            &[0, 1]
        ),
        vec![1, -1]
    );
    assert_eq!(
        rules_std_section_counts_typed(&[0, 0, 2, 7], 8),
        vec![2, 0, 1, 0, 0, 0, 0, 1]
    );
    assert_eq!(
        rules_std_validate_batch_typed(
            &[10.0, 99.0, 5.0],
            &[1, 1, 0],
            &[0.0, 0.0, 0.0],
            &[20.0, 20.0, 0.0],
            &[1, 1, 1],
            &[0, 0, 1],
            &[1, 1, 1]
        ),
        vec![0, 3, 1]
    );
    assert_eq!(
        rules_std_km_qty_batch_typed(&[5.0, 7.1, 8.5], 1),
        vec![0.0, 1.0, 2.0]
    );

    // 4. p6_edit_ops
    let cp = p6_edit_critical_path_typed(
        3,
        2,
        0,
        1,
        &[5.0, 5.0, 5.0],
        &[0.0, 5.0, 10.0],
        &[5.0, 10.0, 15.0],
        &[0.0, 0.0, 0.0],
        &[0, 0, 1, 2],
        &[0, 1],
        &[0.0, 0.0],
        &[0, 1, 2, 2],
        &[1, 2],
        &[0.0, 0.0],
        &[0, 0, 0, 0],
        &[],
    );
    assert_eq!(cp, vec![1, 1, 1]);
    let br = p6_edit_dissolve_bridge_typed(&[0], &[0], &[2.0], &[2], &[0], &[3.0], 1);
    assert_eq!(br, vec![0.0, 2.0, 0.0, 5.0]);

    // 5. xlg_book
    let rp = xlg_book_ripple_typed(
        &[0, 0],
        &[10, 20],
        &[15, 25],
        &[0, 1],
        &[0, 0],
        &[10, 24],
        &[15, 29],
        1,
    );
    assert_eq!(rp, vec![1, 1, 1, 25, 29]);
    let rc = xlg_book_revision_compare_typed(&[0], &[10], &[15], &[0, 1], &[12, 20], &[18, 25], 2);
    assert_eq!(rc, vec![1, 0, 2, 1, 0, 7, 6, 1, 1, 1, 0]);

    // 6. gantt_layers
    let ff = gantt_free_floats_typed(
        2,
        &[0.0, 10.0],
        &[5.0, 15.0],
        &[2.0, 2.0],
        &[0, 0],
        &[0, 16],
        &[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
        &[1],
        &[0],
        &[0],
        &[1.0],
    );
    assert_eq!(ff, vec![4.0, 2.0]);
    let sg = gantt_split_gaps_typed(
        &[1, 1, 0, 0, 1, 1],
        &[1, 1, 1, 1, 1, 0, 0],
        5,
        0,
        0.0,
        6.0,
        24.0,
    );
    assert_eq!(sg, vec![2, 4]);

    // 7. gantt_timescale
    let nw = gantt_non_work_bands_typed(&[1, 1, 0, 0, 1], &[1, 1, 1, 1, 1, 0, 0], 4, 0, 5, 10.0);
    assert_eq!(nw, vec![2.0, 20.0, 20.0]);
    assert_eq!(
        gantt_project_months_typed(20_089, &[0, 31, 60]),
        vec![1, 2, 3]
    );
    assert_eq!(gantt_align_days_typed(20_089, &[3], 1, 0), vec![-2]);

    // 8. register_map
    let rm = register_map_eval_rows_typed(
        &[0.4, 0.8],
        &[0, 0],
        &[1, 1],
        &[1, 1],
        &[2.0, 5.0],
        &[5.0, 3.0],
        &[10.0, 8.0],
        &[1, 1],
        &[1, 0],
        1,
    );
    assert_eq!(rm[0], 2.0); // fraction
    assert_eq!(rm[1], 40.0);
    assert_eq!(rm[6], 0.0);
    assert_eq!(rm[12], (128 + 256) as f64);

    // 9. progress_model
    let pe = progress_effective_batch_typed(
        &[1, 2],
        &[0, 0],
        &[10.0, 10.0],
        &[10.0, 10.0],
        &[4.0, 0.0],
        &[f64::NAN, f64::NAN],
        &[f64::NAN, f64::NAN],
        &[10.0, 10.0],
        &[f64::NAN, f64::NAN],
    );
    assert_eq!(pe, vec![60.0, 4.0, 100.0, 0.0]);
    let pa = progress_apply_batch_typed(
        &[0],
        &[0],
        &[10.0],
        &[0.0],
        &[10.0],
        &[10.0],
        &[f64::NAN],
        &[f64::NAN],
        &[0.0],
        &[255],
        &[50.0],
        &[f64::NAN],
        &[f64::NAN],
        &[f64::NAN],
        &[f64::NAN],
        &[123.456],
        5.0,
    );
    assert_eq!(pa[0], 1.0);
    assert_eq!(pa[1], 50.0);
    assert_eq!(pa[2], 5.0);
    assert_eq!(pa[8], 123.46);

    // 10. p6_progress
    let pl = p6_progress_line_points_typed(&[0.0, 10.0], &[10.0, 20.0], &[0, 0], &[50.0, 0.0], 6.0);
    assert_eq!(pl, vec![5.0, -1.0, 6.0, 4.0]);
    assert_eq!(
        p6_spotlight_activities_typed(&[0.0, 10.0, 20.0], &[5.0, 15.0, 25.0], 4.0, 12.0),
        vec![0, 1]
    );
    let pu = p6_preview_update_progress_typed(
        &[1],
        &[10.0],
        &[0.0],
        &[10.0],
        &[0],
        &[f64::NAN],
        &[f64::NAN],
        5.0,
        1,
    );
    assert_eq!(pu[0], 0.0);
    assert_eq!(pu[1], 1.0);
    assert_eq!(pu[4], 5.0);
    assert_eq!(pu[5], 50.0);
    assert_eq!(
        p6_recalc_asg_costs_typed(&[10.0], &[4.0], &[6.0], &[100.0]),
        vec![1000.0, 400.0, 600.0]
    );

    // 11. p6_dates
    assert_eq!(
        p6_dates_project_finish_typed(
            &[f64::NAN, 120.0],
            &[60.0, 100.0],
            &[f64::NAN, f64::NAN],
            1_000_000.0
        ),
        1_000_000.0 + 120.0 * 60_000.0
    );
    assert_eq!(
        p6_dates_day_batch_typed(&[86_400_000.0 * 2.0], &[1]),
        vec![86_400_000.0]
    );
    let pd = p6_dates_delta_batch_typed(&[86_400_000.0 * 5.0], &[86_400_000.0 * 3.0], &[0], &[0]);
    assert_eq!(pd, vec![2.0, 1.0]);

    // 12. std_plv
    let pp = std_plv_production_typed(
        100.0,
        122.0,
        &[30.0, 30.0],
        &[600.0, 600.0],
        &[30.0, 30.0],
        &[30.0, 30.0],
        &[29.0, 30.0],
        &[1.0, 0.0],
    );
    assert_eq!(pp[10], 60.0);
    assert_eq!(pp[14], 20.0);
    let lq = std_plv_line_quantity_typed(122.0, &[100.0], &[50.0], &[2.0], &[720.0]);
    assert_eq!(lq[2], 50.0);
    assert_eq!(lq[3], 4.0);
    let bd = std_plv_balance_days_typed(100.0, 50.0, 20_000.0 * 1440.0);
    assert_eq!(bd, vec![2.0, 20_002.0]);
    assert_eq!(
        std_plv_special_ops_typed(&[1, 0], &[100.0, 100.0], &[220.0, 220.0])[0],
        2.0
    );

    // 13. std_hlv
    let lr = std_hlv_lift_register_typed(
        &[400.0],
        &[40.0],
        &[1.1],
        &[10.0],
        &[600.0],
        &[1],
        &[1],
        &[100.0],
        90.0,
        0.0,
        200.0,
    );
    assert_eq!(lr[0], 532.0);
    assert_eq!(lr[4], 1.0);
    assert_eq!(std_hlv_pile_register_typed(&[0, 0, 1, 2, 2, 2], 1)[0], 1);
    let hu = std_hlv_hookup_typed(
        &[10.0],
        &[10.0],
        &[8.0],
        &[8.0],
        &[6.0],
        &[4.0],
        &[2.0],
        &[10.0],
    );
    assert_eq!(hu, vec![38.0, 60.0, 63.3, 6.0]);
    let ww = std_hlv_weighted_wbs_typed(&[400.0], &[4.0], &[0.056], 2500.0, 110.0, 8.0);
    assert_eq!(ww[2], 56.0);
    assert_eq!(
        std_hlv_limit_windows_typed(
            &[1.0, 1.5, 2.5, 1.0],
            &[10.0, 12.0, 10.0, 10.0],
            &[f64::NAN; 4],
            2.0,
            15.0,
            f64::NAN
        ),
        vec![0, 2, 3, 3]
    );
    let df = std_hlv_downtime_flags_typed(&[1, 1], &[1, 0], &[1, 0], &[1, 0], &[120.0, 60.0]);
    assert_eq!(df[0], 3.0);
    assert_eq!(df[1], 2.0);

    // 14. std_dsv
    let dl = std_dsv_dive_log_typed(
        &[60.0],
        &[70.0],
        &[130.0],
        &[140.0],
        &[45.0],
        &[1],
        &[0],
        &[1],
        2,
        62.0,
        600.0,
    );
    assert_eq!(dl[0], 1.0);
    assert_eq!(dl[1], 60.0);
    assert_eq!(dl[2], 80.0);
    assert_eq!(dl[3], 62.0);
    let sp = std_dsv_spool_progress_typed(&[4.0], &[2.0], &[2.0], &[1.0], &[10.0], &[50.0], &[1.0]);
    assert_eq!(sp[0], 10.0);
    assert_eq!(sp[1], 5.0);
    assert_eq!(sp[8], 50.0);
    let sc = std_dsv_simops_conflicts_typed(
        &[0],
        &[10.0],
        &[50.0],
        &[0],
        &[1],
        &[30.0],
        &[60.0],
        &[0],
        &[0, 1],
        &[1],
    );
    assert_eq!(sc, vec![0, 0, 0]);
}

#[test]
fn golden_lock_wave14_engines() {
    // 1. timecost_accel
    let pc = timecost_accel_price_cuts_typed(
        &[5.0],
        &[0, 2],
        &[3.0, 4.0],
        &[0, 1],
        &[0.0, 3500.0],
        &[500.0, 0.0],
    );
    assert_eq!(pc, vec![5000.0, 1.0, 2.0, 5000.0]);
    let sp = timecost_accel_snap_picks_typed(
        &[7.0, 7.0],
        &[1, 1],
        &[5.0, 2.0],
        &[0, 2, 4],
        &[3.0, 4.0, 3.0, 4.0],
        2,
    );
    assert_eq!(sp, vec![3.0, 0.0]);

    // 2. quality_cleanse
    let qc = quality_cleanse_rank_cands_typed(
        4,
        &[1, 1, 1, 1],
        &[0.0, 5.0, 10.0, 12.0],
        &[5.0, 10.0, 15.0, 16.0],
        &[1, 1, 2, 1],
        &[1, 1, 2, 1],
        &[0, 0, 1, 1, 1],
        &[0],
        &[0, 1, 1, 1, 1],
        &[1],
        &[0],
        1,
        3,
        3,
    );
    assert_eq!(qc, vec![2, 3, -1]);

    // 3. reports_portfolio
    let ps = reports_portfolio_score_sub_typed(
        &[0, 1, 2],
        &[1, 1, 2],
        &[0, 0, 1],
        &[75.0, 60.0, f64::NAN, f64::NAN],
        70.0,
        72.0,
    );
    assert_eq!(ps[0], 75.0);
    assert_eq!(ps[1], 0.0);
    assert_eq!(ps[4], 1.0);
    assert_eq!(ps[6], 2.0);
    assert_eq!(
        reports_portfolio_top_risks_typed(&[0, 0, 1], &[16.0, 10.0, 20.0], 15.0),
        vec![1, 2]
    );

    // 4. handover_delay
    let hd = handover_delay_split_typed(
        &[0, 0, 2, 1],
        &[0, 1, 0, 0],
        &[10.0, 5.0, 4.0, 6.0],
        130.0,
        100.0,
        25.0,
        20.0,
        100.0,
        5000.0,
        500_000.0,
        150_000.0,
        2000.0,
    );
    assert_eq!(hd[0], 30.0);
    assert_eq!(hd[1], 20.0);
    assert_eq!(hd[2], 10.0);
    assert_eq!(hd[3], 10.0);
    assert_eq!(hd[5], 10.0);
    assert_eq!(hd[6], 1.0);
    assert_eq!(hd[12], 100_000.0);
    assert_eq!(hd[13], 20_000.0);
    assert_eq!(hd[14], 120_000.0);

    // 5. simple_brief
    let sb = simple_brief_kpis_typed(
        &[1000.0, 2000.0],
        &[100.0, 50.0],
        &[1000.0, 1000.0],
        &[0.0, 10.0],
        &[10.0, 20.0],
        &[0.0, 10.0],
        &[10.0, 25.0],
        &[0.0, 5.0],
        15.0,
        25.0,
    );
    assert_eq!(sb[0], 3000.0);
    assert_eq!(sb[1], 2000.0);
    assert_eq!(sb[2], 2000.0);
    assert_eq!(sb[6], 1.0);
    assert_eq!(sb[12], 5.0);
    let sc = simple_brief_scurve_typed(
        &[1000.0, 1000.0],
        &[10.0, 10.0],
        &[100.0, 50.0],
        &[0.0, 10.0],
        &[10.0, 20.0],
        10.0,
        20.0,
        2,
    );
    assert_eq!(sc[4], 50.0);
    assert_eq!(sc[5], 75.0);

    // 6. forensics_monthly
    let fm = forensics_monthly_metrics_typed(
        &[0, 0],
        &[1, 1],
        &[0, 0],
        &[1, 0],
        &[1, 0],
        &[1, 0],
        &[10, 15],
        &[12, 25],
        &[0.0, -5.0],
        &[10.0, 10.0],
        &[8.0, 0.0],
        10,
        20,
        30.0,
    );
    assert_eq!(fm[0], 2.0);
    assert_eq!(fm[1], 1.0);
    approx_eq(fm[8], 1.25, 1e-12);
    assert_eq!(fm[18], 1.0);

    // 7. forensics_diff
    assert_eq!(
        forensics_diff_match_typed(&[1, 2, 3], &[1, 4, 5], &[10, 20, 30], &[10, 20, 99]),
        vec![0, 1, -1]
    );
    assert_eq!(
        forensics_diff_numeric_typed(
            &[5.0, 5.0],
            &[5.0, 8.0],
            &[2.0, 3.0],
            &[2.0, 1.0],
            &[4.0, 2.0],
            &[4.0, -1.0],
            &[1, 1],
            &[1, 1],
            &[0, 0]
        ),
        vec![0, 15]
    );

    // 8. quality_ribbon
    assert_eq!(
        quality_ribbon_scores_typed(&[0, 1, 2, 3], 4, 1),
        vec![1, 1, 1, 1, 3, 33]
    );
    assert_eq!(
        quality_ribbon_order_typed(&[2, 0, 1, 0], &[5.0, 2.0, 9.0, 8.0]),
        vec![3, 1, 2, 0]
    );

    // 9. forensics_eot
    assert_eq!(
        forensics_eot_add_wd_batch_typed(&[20_458], &[5], 0b0011111, &[], &[]),
        vec![20_465]
    );
    assert_eq!(
        forensics_eot_wd_between_batch_typed(&[20_458], &[20_465], 0b0011111, &[], &[]),
        vec![5]
    );
    let et = forensics_eot_totals_typed(
        &[0, 2],
        &[10.0, 5.0],
        &[6.0, f64::NAN],
        &[0, 0],
        &[10.0, 35.0],
        &[28.0, 28.0],
    );
    assert_eq!(et[0], 1.0);
    assert_eq!(et[2], 15.0);
    assert_eq!(et[3], 6.0);
    assert_eq!(et[5], 1.0);

    // 10. forensics_halfstep
    assert_eq!(
        forensics_halfstep_delta_typed(&[20_458], &[20_460], &[20_465], 0b0011111, &[], &[]),
        vec![2, 3, 5]
    );
    let hp = forensics_halfstep_plan_changes_typed(&[0, 1, 4], &[1, 0, 0], &[0, 0, 2]);
    assert_eq!(&hp[..6], &[1, 0, 1, 1, 0, 0]);

    // 11. parity_certify
    let pc2 = parity_certify_fixedpoint_typed(
        2,
        &[1, 1],
        &[1, 1],
        &[0, 0],
        &[0, 0],
        &[1, 1],
        &[1, 1],
        &[0, 0],
        &[0, 0],
        &[0.0, 0.0],
        &[5.0, 15.0],
        &[0.0, 10.0],
        &[10.0, 20.0],
        &[10.0, 10.0],
        &[0.0, 0.0],
        &[20.0, 20.0],
        1,
        1,
        &[0, 0, 1],
        &[0],
        &[15.0],
        &[0, 1, 1],
        &[1],
        &[0],
        &[10.0],
        &[1],
        &[0.0],
        0,
        &[0, 0],
        &[0, 0],
        &[0, 1],
        &[1, 1],
        &[1, 1],
    );
    assert_eq!(pc2[0], 1); // task 0 ES early
    assert_eq!(pc2[6], 6); // task 1 ES derived

    // 12. risk_hour_kernel
    let hk = risk_hour_kernel_fwd_typed(
        &[0, 1],
        &[0, 0],
        &[0, 0],
        &[10.0, 12.0],
        &[f64::NAN, f64::NAN],
        &[f64::NAN, f64::NAN],
        &[f64::NAN, f64::NAN],
        &[0, 0],
        &[0, 0],
        &[0, 0],
        &[0, 0, 1],
        &[0],
        &[0],
        &[2.0],
        &[0],
        &[0],
        &[0, 0, 0],
        &[],
        &[],
        &[],
        &[],
        &[],
        &[],
        3_600_000.0,
        0.0,
        0,
        0,
    );
    assert_eq!(hk[0], 24.0 * 3_600_000.0);
    assert_eq!(hk[1 + 4 + 2], 0.0); // task 1 driven by task 0

    // 13. gantt_interrupt
    let gi = gantt_interrupt_batch_typed(
        &[0, 2],
        &[40.0, 60.0],
        &[0.0, 10.0],
        &[8.0, 22.0],
        &[0, 0],
        &[],
        &[],
        &[20.0],
        2.0,
        3.0,
    );
    assert_eq!(gi[2], 1.0);
    assert_eq!(gi[3], 0.0);
    assert_eq!(gi[5], 8.0);
    assert_eq!(gi[6], 12.0);

    // 14. progress_status
    assert_eq!(
        progress_status_conflicts_typed(
            &[0, 1, 1],
            &[0, 1, 0],
            &[f64::NAN, 5.0, f64::NAN],
            &[f64::NAN, f64::NAN, f64::NAN],
            &[0, 1, 0],
            &[0, 1, 0],
            &[0, 0, 0],
            &[50.0, 0.0, 50.0],
            &[f64::NAN, f64::NAN, f64::NAN],
            &[f64::NAN, f64::NAN, f64::NAN],
            &[10.0, 10.0, 10.0],
            0,
        ),
        vec![1, 6, 0],
    );

    // 15. three_scenarios
    let ts = three_scenarios_batch_typed(
        1,
        1,
        &[50.0],
        &[8.0],
        &[10.0, 15.0, 20.0],
        &[10.0, 15.0, 20.0],
        &[f64::NAN],
        &[f64::NAN],
        &[100.0, 150.0, 200.0],
        &[2.0, 2.0, 2.0],
        &[f64::NAN, f64::NAN, f64::NAN],
        &[f64::NAN, f64::NAN, f64::NAN],
        &[1],
        &[5.0, 3.0, 20.0, 17.0],
        &[0.0, 5.0, 10.0, 15.0, 20.0],
    );
    approx_eq(ts[1], 15.0, 1e-12);
    assert_eq!(ts[5], 3.0);
    assert_eq!(ts[16], 16.0);
    assert_eq!(ts[17], 24.0);

    // 16. solution_metrics
    let sm = solution_metrics_batch_typed(
        &[0, 3],
        &[0, 0, 1],
        &[100.0, 200.0, 999.0],
        &[10.0, 20.0, 99.0],
        &[0.5, 1.0, 1.0],
        &[10.0, 20.0, 50.0],
        &[10],
        &[3],
        &[1],
    );
    assert_eq!(sm[0], 300.0);
    assert_eq!(sm[1], 30.0);
    approx_eq(sm[2], 0.75, 1e-12);
    approx_eq(sm[3], 0.3, 1e-12);
}

#[test]
fn golden_lock_wave15_engines() {
    // 1. spider_rsc
    let seg = spider_rsc_segments_batch_typed(&[0.0, 100.0], &[40.0, 140.0], 10.0, &[10.0], &[5.0]);
    assert_eq!(seg, vec![0.0, 2.0, 10.0, 40.0, 100.0, 120.0]);
    let cf = spider_rsc_first_conflict_typed(
        &[10.0],
        &[40.0],
        &[0.0],
        &[30.0],
        &[2.0],
        &[0, 1],
        &[0.0],
        &[30.0],
        &[],
        &[],
        &[],
        1.0,
        2.0,
        1,
    );
    assert_eq!(cf, vec![1.0, 30.0, 0.0, 10.0]);
    assert_eq!(
        spider_rsc_team_weights_batch_typed(&[f64::NAN, f64::NAN], &[0.0, 5.0], &[3.0, 2.0], 4.0),
        vec![3.0, 0.0]
    );

    // 2. risk_mc
    let idx = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    let mc = risk_mc_stats_batch_typed(
        &[10, 8, 6, 10],
        &idx,
        &[100.0, 90.0, 80.0, 110.0],
        &[20.0],
        &[104.0],
        &[1920.0],
        &[174.0],
        &[4.0],
        2,
    );
    approx_eq(mc[0], 8.5, 1e-12);
    approx_eq(mc[2], 95.0, 1e-12);
    assert_eq!(mc[4], 2.0);
    assert_eq!(mc[6], 10.0);
    assert_eq!(
        risk_mc_fnv_i32_typed(0x811c_9dc5, &[10, 8, 6]),
        2_760_438_080
    );

    // 3. quality_metrics
    let qm = quality_metrics_composite_typed(
        &[2, 1, 0, 3],
        &[10.0, 10.0, 10.0, 5.0],
        &[1.0, 1.0, 2.0, 1.0],
        &[0, 0, 0, 0],
    );
    approx_eq(qm[0], 37.5, 1e-12);
    assert_eq!(
        quality_metrics_alice_chain_typed(3, &[1, 1, 1], 0, 2, &[0, 1], &[1, 2]),
        vec![1, 1, 1, 1]
    );
    let sp = quality_metrics_start_peak_and_cost_var_typed(
        &[0.0, 0.0, 5.0],
        &[4.0, 3.0, 2.0],
        &[1, 1, 1],
        &[0, 0, 0],
        1,
        &[100.0, 200.0, 100.0],
        &[50.0, 50.0, 0.0],
        &[60.0, 90.0, 0.0],
    );
    assert_eq!(sp[0], 2.0);
    approx_eq(sp[5], 0.0, 1e-12);

    // 4. parity_network
    let pn = parity_network_open_ends_and_wbs_typed(
        &[4, 0, 0, 3],
        &[0, 0, 0, 0],
        &[0, 1, 1, 1],
        &[-1, 0],
        &[1],
        &[2],
    );
    assert_eq!(pn, vec![2, 1, 0, 2, 1, 2]);

    // 5. timecost_costs
    let ld = timecost_costs_ld_batch_typed(1000.0, 5000.0, 10.0, &[8.0, 12.0, 20.0]);
    assert_eq!(ld, vec![5.0, -2.0, 0.0, 2.0, 2000.0, 10.0, 5000.0]);
    let su = timecost_costs_spread_union_typed(
        2,
        &[0, 2],
        &[100.0],
        &[0, 1],
        &[0.0, 5.0],
        &[10.0, 15.0],
    );
    assert_eq!(su, vec![15.0, 750.0, 750.0]);

    // 6. spider_level
    let sl = spider_level_stretch_durations_typed(
        &[10.0, 10.0],
        &[10.0, 10.0],
        1000.0,
        &[0, 1, 1],
        &[2.0],
        &[1.0],
        &[0, 1],
        &[0.0],
        &[10000.0],
        &[1.0],
    );
    assert_eq!(sl, vec![20.0, -1.0]);

    // 7. risk_register
    let rr = risk_register_scores_and_heat_typed(
        &[10.0, 75.0],
        &[f64::NAN, f64::NAN],
        &[1.0, 12.0],
        &[f64::NAN, f64::NAN],
        &[0, 0],
        &[1.0, 2.0],
        0,
    );
    assert_eq!(
        &rr[0..10],
        &[0.0, 0.0, 1.0, 0.0, 4.0, 3.0, 20.0, 3.0, 1.0, 0.0]
    );
    assert_eq!(
        risk_register_conflict_days_typed(&[2.0], &[0, 2], &[0, 3], &[5, 8], &[2.0, 1.0]),
        vec![1.0, 3.0, 3.0]
    );

    // 8. forensics_tia
    let fp = forensics_tia_float_paths_typed(
        &[10.0, 10.0, 10.0],
        &[5.0, 4.0, 3.0],
        &[0, 0, 1, 2],
        &[0, 1],
    );
    assert_eq!(fp, vec![1.0, 10.0, 3.0, 7.0, 3.0, 0.0, 1.0, 2.0]);
    let ov = forensics_tia_overlay_sort_typed(
        &[0, 0, 0],
        &[0, 1, 0],
        &[10.0, 5.0, 0.0],
        &[20.0, 8.0, 5.0],
        &[8.0, f64::NAN, 0.0],
        &[18.0, f64::NAN, 5.0],
        &[0, 1, 2],
        14,
    );
    assert_eq!(ov, vec![2.0, 2.0, 5.0, 20.0, 1.0, 0.0]);

    // 9. gen_generate
    assert_eq!(
        gen_generate_tarjan_scc_typed(4, &[0, 1, 2, 2], &[1, 2, 0, 3]),
        vec![1, 3, 0, 1, 2]
    );
    assert_eq!(
        gen_generate_hours_batch_typed(
            &[0, 2, 2],
            &[10.0, 20.0],
            &[5.0, 10.0],
            &[15.0, 0.0],
            &[2.0, 1.0],
            &[f64::NAN, 24.0],
            8.0,
            40.0
        ),
        vec![30.0, 250.0, 8.0, 0.0, 0.0, 24.0]
    );

    // 10. spider_optimize
    assert_eq!(
        spider_optimize_verify_occ_typed(
            &[0, 2],
            &[0.0, 5.0],
            &[10.0, 15.0],
            &[2.0, 2.0],
            &[0, 0],
            &[],
            &[],
            &[],
            &[3.0],
            &[1]
        ),
        vec![1.0, 0.0, 4.0, 3.0, 5.0]
    );
    approx_eq(
        spider_optimize_score_typed(&[100.0], &[500.0], 5)[0],
        100.0 + 100.0 / 101.0 * 1e-3,
        1e-12,
    );

    // 11. spider_parity
    let mut live = [0.0; 16];
    let mut exp = [0.0; 16];
    let mut pres = [0u8; 16];
    live[0] = 3_600_000.0;
    exp[0] = 3_600_000.0;
    pres[0] = 1;
    live[8] = 3_600_000.0 * 10.0;
    exp[8] = 3_600_000.0 * 12.0;
    pres[8] = 1;
    let sp_out = spider_parity_score_batch_typed(&live, &exp, &pres, 0.5);
    assert_eq!(sp_out[0], 1.0);
    assert_eq!(sp_out[2], 50.0);

    // 12. schedgen_generate
    let sg = schedgen_generate_peak_caps_typed(
        1,
        10,
        &[0, 0],
        &[5, 5],
        &[5.0, 5.0],
        &[0, 1, 2],
        &[0, 0],
        &[2.0, 2.0],
        &[100.0],
        &[50.0, 50.0],
        &[0, 0],
    );
    assert_eq!(&sg[0..3], &[2100.0, 25.0, 4.0]);

    // 13. schedgen_library
    let slib = schedgen_library_merge_stats_typed(&[2.0], &[3.0], &[2.0], &[2.0], &[7.0], &[2.0]);
    assert_eq!(&slib[0..3], &[4.0, 5.0, 20.0]);

    // 14. gen_scope_sets
    let gs = gen_scope_sets_range_match_typed(
        &[50.0, 150.0, f64::NAN],
        &[10.0, 20.0, 5.0],
        &[2.0, 3.0, 1.0],
        &[0.0, 100.0],
        &[100.0, 200.0],
    );
    assert_eq!(gs, vec![1.0, 10.0, 20.0, 1.0, 20.0, 60.0, 1.0, 1.0, 0.0]);

    // 15. spider_drag
    assert_eq!(
        spider_drag_compute_hours_typed(
            &[100.0, 80.0],
            &[82.0, 100.0],
            &[8.0, 8.0],
            &[1, 1],
            1.0,
            0,
            0
        ),
        vec![18.0, 2.25, -20.0, -2.5]
    );
    assert_eq!(
        spider_drag_adjust_bounds_typed(&[0, 2], &[1, 0], &[10.0, 74.0], &[0.0], &[16.0], &[32.0]),
        vec![1.0, 64.0]
    );

    // 16. forensics_windows
    assert_eq!(
        forensics_windows_longest_path_typed(
            &[0, 0, 0],
            &[0.0, 0.0, 10.0],
            &[5.0, 10.0, 15.0],
            &[0, 0, 0, 2],
            &[0, 1],
            &[5.0, 10.0],
            2
        ),
        vec![1, 2]
    );

    // 17. tlchart_derive
    assert_eq!(
        tlchart_derive_bands_typed(&[200.0, 0.0, 100.0, 50.0], &[100.0, 100.0, 200.0, 50.0]),
        vec![2.0, 0.0, 200.0, 0.0, 100.0, 100.0, 200.0]
    );
    assert_eq!(
        tlchart_derive_geometry_bands_typed(0.0, 300.0, 3),
        vec![0.0, 100.0, 100.0, 200.0, 200.0, 300.0]
    );

    // 18. gen_period
    assert_eq!(
        gen_period_map_typed(&[0, 1], &[5.0], &[15.0], &[0.0], &[10.0], &[10.0, 20.0], 1),
        vec![1, 1, 0, 1, 6, 3]
    );
    let idx30: Vec<i32> = (0..30).collect();
    assert_eq!(
        gen_period_task_report_typed(
            &[0, 10],
            &[10, 20],
            &[5],
            &[15],
            &[1000.0],
            &[200.0],
            &[4.0],
            &[0],
            &[0, 30],
            &idx30
        ),
        vec![500.0, 20.0, 100.0, 500.0, 20.0, 100.0]
    );
}

// ============================================================================
// Wave 16 — 24 Analysis & SchedGen Engines (139 Total Ported)
// ============================================================================

#[test]
fn golden_lock_wave16_engines() {
    // 1. gen_regen
    let rg = gen_regen_classify_typed(
        &[0, 1, 1, 1],
        &[0, 1, 0, 0],
        &[-1, -1, -1, 0],
        &[5.0, 4.0, 3.0, 2.0],
        &[0, 1, 1, 1],
        &[0.0, 4.0, 3.0, 2.0],
        &[0.0, 32.0, 24.0, 16.0],
        &[0.0, 10.0, 10.0, 10.0],
        &[0.0, 100.0, 100.0, 100.0],
        &[24.0, 16.0],
        &[15.0, 20.0],
        &[150.0, 200.0],
        8.0,
        1,
    );
    assert_eq!(&rg[16..22], &[1.0, 1.0, 1.0, 1.0, 0.0, 1.0]);
    assert_eq!(
        gen_regen_links_diff_typed(
            &[0, 1],
            &[1, 1],
            &[1, 1],
            &[0, 0],
            &[10, 20],
            &[1.0, 0.0],
            &[8.0, 0.0],
            &[0, 2],
            &[10, 30],
            &[2.0, 0.0],
            &[16.0, 0.0]
        ),
        vec![1, 1, 1, 2, 1]
    );

    // 2. schedgen_enrich
    let en = schedgen_enrich_calc_typed(
        &[10.0],
        &[0],
        &[0.0],
        &[12.5],
        &[0.8],
        &[1.3],
        &[0, 1],
        &[2.0],
        &[400.0],
        &[0, 1],
        &[1.5],
        &[20.0],
    );
    assert_eq!(
        en,
        vec![125.0, 8000.0, 3750.0, 11750.0, 8.0, 10.0, 13.0, 10.0]
    );
    assert_eq!(
        schedgen_enrich_missing_links_typed(&[0, 0, 1], &[0, 1, 1], 2, &[0, 7, 2, 0]),
        vec![-1, 0, 0, 7, -1, 0]
    );

    // 3. parity_benchmark
    let bm = parity_benchmark_score_typed(
        &[1000.0, 1000.0],
        &[1000.0, 200000.0],
        &[5000.0, 5000.0],
        &[5000.0, 5000.0],
        &[0.0, 0.0],
        &[0.0, 0.0],
        &[100.0, 100.0],
        &[100.005, 100.0],
        &[0, 0],
        60000.0,
        0.01,
        0.01,
    );
    assert_eq!(&bm[18..20], &[1.0, 1.0]);

    // 4. schedgen_rules
    assert_eq!(
        schedgen_rules_rank_cols_typed(&[5, 10, 10, 2], &[1, 1, 1, 0], 2),
        vec![1, 2]
    );
    assert_eq!(
        schedgen_rules_signals_typed(&[0.0, 8.0, 25.0], &[100.0, 200.0, 300.0]),
        vec![3.0, 10.0, 0.0, 2.0, 20.0, 1.0, 1.0, 30.0, 2.0]
    );

    // 5. spider_delay
    assert_eq!(
        spider_delay_find_drivers_typed(
            &[0, 0, 0],
            &[0, 0, 0],
            &[0, 0, 0],
            &[1, 1, 1],
            &[1, 1, 1],
            &[480.0; 3],
            &[0.0, 480.0, 960.0],
            &[0.0; 3],
            &[0.0, 86400000.0, 172800000.0],
            &[0.0, 86400000.0, 86400000.0],
            &[0, 0, 1],
            &[0, 0, 1, 2],
            &[0, 1],
            &[0, 1],
            &[0, 0],
            &[480.0, 960.0],
            &[86400000.0, 172800000.0],
            0
        ),
        vec![-1, 0, -2]
    );

    // 6. progress_credit
    assert_eq!(
        progress_credit_batch_typed(&[0, 3], &[60.0, 30.0, 10.0], &[1.0, 0.5, 0.0]),
        vec![75.0]
    );
    let qp = progress_qty_pct_batch_typed(&[120.0, 350.0], &[300.0, 300.0]);
    assert_eq!(qp, vec![40.0, 100.0]);

    // 7. forensics_history
    assert_eq!(
        forensics_snapshot_matrix_typed(2, 3, &[1, 2, 1, 1, 1, 1]),
        vec![1, 0, 1, 0, 0, 0, 1, 2]
    );
    assert_eq!(
        forensics_top_movements_typed(&[0.0, -5.0, 10.0, 5.0], 2),
        vec![2, 1]
    );

    // 8. xlg_sequence
    assert_eq!(
        xlg_sequence_check_typed(
            1,
            &[0, 0, -1],
            &[6, 7, -1],
            &[0, 5, 0],
            &[10, 15, 5],
            &[0, 1, 2],
            &[6],
            &[7],
            &[0],
            &[],
            &[],
            &[],
            &[],
            &[]
        ),
        vec![2, 1, 0, 0, 0, 1, 5, 0]
    );

    // 9. alice_formula
    assert_eq!(
        alice_formula_range_typed(&[1, 1, 5], &[0, 1, 0], &[], 2, 2, &[16.0, 2.0, 24.0, 3.0]),
        vec![8.0, 8.0]
    );
    assert_eq!(
        alice_hours_to_days_batch_typed(&[8.0, 8.5, 0.0], 8.0),
        vec![1, 2, 0]
    );

    // 10. gen_level_range
    assert_eq!(
        gen_level_range_peaks_typed(
            0,
            5,
            &[0, 1],
            &[4, 3],
            &[u32::MAX, u32::MAX],
            &[0],
            &[],
            1,
            &[2.0, 3.0],
            &[4.0],
            &[]
        ),
        vec![5.0, 1.0, 1.0, 0.0, 1.0]
    );

    // 11. xlg_plv_kp
    assert_eq!(
        xlg_plv_kp_strip_typed(
            &[0.0],
            &[10.0],
            &[12.2],
            &[0],
            &[1.0],
            &[100.0],
            &[0],
            &[0.0],
            &[2880.0],
            &[200.0],
            2880.0
        ),
        vec![100.0, 1.22, 10.0, 2.44]
    );
    assert_eq!(
        xlg_plv_lay_forecast_batch_typed(0.0, 200.0, &[100.0], 50.0, 200.0, 1, 1440.0, 12.0),
        vec![4320.0, 720.0, 720.0]
    );
    assert_eq!(
        xlg_plv_ar_ticks_typed(&[0], &[100.0], &[12.2], &[0], &[1], &[0.0], &[5.0]),
        vec![1.22, 0.0]
    );

    // 12. xlg_plv_tally
    assert_eq!(
        xlg_plv_tally_cum_typed(&[0, 0], &[2.0, 1.0], &[12.1, 12.2], 12.2),
        vec![1.0, 0.012, 0.012, 0.0, 0.024, 0.024]
    );
    let cg = xlg_plv_cargo_balance_typed(
        &[100.0],
        &[2.0],
        &[0.0],
        &[1],
        &[0],
        &[80.0],
        &[18.0],
        100.0,
    );
    assert_eq!(&cg[8..10], &[80.0, 100.0]);

    // 13. gen_cost_versions
    assert_eq!(
        gen_cost_version_rollup_typed(2, &[0, 0, 1], &[10.0, 5.0, 2.0], &[100.0, 50.0]),
        vec![15.0, 2.0, 1600.0]
    );
    let cc = gen_cost_compare_typed(
        &[1, 1, 0],
        &[10.0, 5.0, 0.0],
        &[10.0, 10.0, 0.0],
        &[1, 0, 1],
        &[12.0, 0.0, 3.0],
        &[10.0, 0.0, 20.0],
        150.0,
        180.0,
    );
    assert_eq!(cc[12], 30.0);

    // 14. forensics_recovery
    assert_eq!(
        forensics_recovery_crit_rank_typed(
            &[1, 1, 0, 1],
            &[0.0, 0.0, 0.0, 5.0],
            &[4.0, 10.0, 20.0, 15.0]
        ),
        vec![1, 0]
    );
    assert_eq!(
        forensics_recovery_opt_gains_typed(
            &[0, 0, 1],
            &[5.0, 5.0, 5.0],
            &[20.0, 30.0, 25.0],
            &[18.0, 22.0, 10.0],
            8
        ),
        vec![2.0, 1.0, 30.0, 22.0, 8.0, 0.0, 20.0, 18.0, 2.0]
    );

    // 15. forensics_spread
    assert_eq!(
        forensics_spread_union_typed(2, &[0, 0, 1], &[10, 15, 20], &[16, 20, 22]),
        vec![11, 2, 10, 20, 3, 1, 20, 22, 14]
    );

    // 16. reports_ld_share
    let lds = reports_ld_share_batch_typed(&[5.0, -2.0, 10.0], 1000.0, 1, 12000.0);
    assert_eq!(lds, vec![5000.0, 0.0, 10000.0, 12000.0]);

    // 17. alice_zones
    let az = alice_zones_grid_typed(2, 2, 2, &[100.0]);
    assert_eq!(az[0], 50.0);
    assert_eq!(&az[17..21], &[2.0, 0.0, 0.0, 1.0]);

    // 18. gen_task_acts
    assert_eq!(
        gen_task_acts_batch_typed(
            &[0, 3],
            &[0, 0, 1],
            &[100.0, 60.0, 0.0],
            &[25.0, 30.0, 0.0],
            &[1.0, 1.0, 1.0],
            &[10.0, 20.0, 500.0],
            &[1],
            &[6.0],
            1
        ),
        vec![6.0, 6.0, 2200.0, 3000.0, 5200.0]
    );

    // 19. parity_branches
    let br = parity_branch_state_typed(
        &[1, 0, 0, 0],
        &[0; 4],
        &[0.0; 4],
        &[0; 4],
        0,
        0,
        50.0,
        &[0, 0, 1, 2],
        &[1, 2, 3, 3],
        &[2, 3, 0, 0],
    );
    assert_eq!(&br[4..8], &[0, 0, 1, 0]);
    assert_eq!(&br[12..16], &[1, 0, 1, 0]);

    // 20. alice_operations
    let ao =
        alice_operations_batch_typed(&[1, 1], &[10.0, 6.0], &[8.0, 8.0], 8.0, 10.0, &[2.0, 0.0]);
    assert_eq!(ao[0], 1.0);
    assert_eq!(ao[6], 4.0);

    // 21. alice_whatif
    assert_eq!(
        alice_whatif_compare_batch_typed(100.0, 50000.0, &[92.0, 105.0], &[52345.678, 49000.0]),
        vec![-8.0, 2345.68, 5.0, -1000.0]
    );
    assert_eq!(
        alice_whatif_cap_validate_typed(&[1, 0, 1, 1], &[3.0, 2.0, 0.0, 1.5]),
        vec![0, 1, 2, 2]
    );

    // 22. schedgen_apply
    assert_eq!(
        schedgen_apply_plan_typed(
            &[0, 1],
            &[0, 1, 0, 1],
            &[1, 1, 2, 2],
            &[1, 1, 0, 0],
            &[0, 0, 1, 1],
            &[0, 0, 0, 1]
        ),
        vec![1, 0, 2, 0]
    );

    // 23. xlg_plv_cross
    assert_eq!(
        xlg_plv_crossings_typed(&[100.0], &[12.2], &[1.2], &[300.0], &[250.0]),
        vec![1.22, 20.0, 1.0]
    );
    assert_eq!(
        xlg_plv_ar_log_typed(&[0.0, 100.0], &[180.0, 220.0], &[0, 2]),
        vec![3.0, 2.0, 5.0, 3.0, 0.0, 2.0]
    );
    assert_eq!(
        xlg_plv_head_box_typed(&[5.0, 12.5], &[2.0, 1.0], 10.0, 5.0),
        vec![1.0, 0.0, 0.0, 2.5, 1.0]
    );

    // 24. forensics_asbuilt
    let idx30: Vec<i32> = (0..30).collect();
    assert_eq!(
        forensics_asbuilt_batch_typed(
            &[0.0, 5.0],
            &[5.0, 12.0],
            &[5.0, 7.0],
            &[0.0, 6.0],
            &[8.0, 15.0],
            &[8.0, 9.0],
            &[0, 0],
            &[0, 0],
            &[0, 30],
            &idx30,
            &[3.0, 5.0]
        ),
        vec![5.0, 8.0, 7.0, 9.0, 2.0, 1.0, 0.0]
    );
}

#[test]
fn golden_lock_wave17_final_engines() {
    // 1. alice_autoparam
    let ap = alice_autoparam_modes_typed(
        &[1, 0],
        &[10.0, 5.0],
        &[0, 1, 2],
        &[0, 0],
        &[2.0, 2.0],
        &[1],
        &[4.0],
    );
    assert_eq!(ap[0], 1.0); // 1 activity added
    assert_eq!(&ap[1..5], &[0.0, 0.0, 1.0, 20.0]); // k=1, dur=20
    assert_eq!(&ap[5..9], &[0.0, 0.0, 3.0, 7.0]); // k=3, dur=7
    assert_eq!(&ap[9..13], &[0.0, 0.0, 4.0, 5.0]); // k=4, dur=5

    // 2. alice_crews
    let cr = alice_crews_bounds_typed(2, &[0, 0, 1], &[2.0, 3.0, 4.0]);
    assert_eq!(cr, vec![3.0, 5.0, 4.0, 4.0]);

    // 3. alice_ratedur
    let rd = alice_ratedur_batch_typed(
        &[1, 1],
        &[10.0, 8.0],
        &[100.0, 0.0],
        &[0, 1, 2],
        &[0, 0],
        &[2.0, 2.0],
        &[10.0],
        &[1],
        5.0,
    );
    assert_eq!(rd, vec![5.0, 8.0]);

    // 4. alice_roundup
    assert_eq!(alice_round_interval_typed(5.0), 5);
    assert_eq!(alice_round_interval_typed(7.0), 1);
    assert_eq!(
        alice_round_up_days_batch_typed(&[0.0, 1.0, 6.0, 10.0], 5.0),
        vec![0.0, 5.0, 10.0, 10.0]
    );

    // 5. gantt_overload_bar
    assert_eq!(
        gantt_overload_segments_typed(10, &[1, 3, 7], &[4, 5, 8]),
        vec![1, 5, 7, 8]
    );
    assert_eq!(
        gantt_overload_rects_typed(10, &[2], &[2], 1.0),
        vec![2.0, 2.0, 2.0, 2.0]
    );
    assert_eq!(
        gantt_overload_windows_at_typed(&[1, 5], &[3, 8], 4, 6),
        vec![1]
    );
    assert_eq!(
        gantt_overload_deficits_typed(&[5.5, 3.0], &[4.0, 3.0]),
        vec![1.5, 0.0]
    );

    // 6. gantt_progress
    let gp = gantt_progress_pct_batch_typed(
        &[0.0, 10.0, 10.0],
        &[1, 0, 0],
        &[0.0, 10.0, 10.0],
        &[0.0, 4.0, 5.0],
        &[f64::NAN, 65.0, f64::NAN],
        &[f64::NAN, 50.0, 40.0],
        &[0.0, 100.0, 100.0],
        0,
    );
    assert_eq!(gp, vec![100.0, 65.0, 40.0]);
    assert_eq!(
        gantt_steps_pct_batch_typed(&[0, 2], &[2.0, 3.0], &[100.0, 50.0]),
        vec![70.0]
    );
    assert_eq!(
        gantt_activity_bac_batch_typed(
            &[0.0, 500.0],
            &[10.0, 5.0],
            &[0, 1, 1],
            &[2.0],
            &[1.8],
            &[100.0]
        ),
        vec![1800.0, 500.0]
    );

    // 7. gantt_row_window
    let rt = gantt_row_tops_typed(&[24.0, 30.0, 24.0]);
    assert_eq!(rt, vec![0.0, 24.0, 54.0, 78.0]);
    let rw = gantt_row_window_batch_typed(&rt, &[25.0], &[30.0], 0);
    assert_eq!(rw, vec![1.0, 3.0, 24.0, 0.0]);

    // 8. gen_units
    assert_eq!(
        gen_units_to_days_batch_typed(&[0.0, 8.0, 8.5], 8.0),
        vec![0.0, 1.0, 2.0]
    );
    assert_eq!(
        gen_units_lag_to_days_batch_typed(&[0.0, -8.5, 16.0], 8.0),
        vec![0.0, -2.0, 2.0]
    );
    assert_eq!(gen_units_to_minutes_batch_typed(&[1.5]), vec![90.0]);

    // 9. parity_lag_calendar
    assert_eq!(
        parity_elapsed_idx_batch_typed(&[120_000.0, 180_000.0], 60_000.0),
        vec![2.0, 3.0]
    );
    assert_eq!(
        parity_elapsed_add_batch_typed(&[120_000.0], &[5.0], 60_000.0),
        vec![420_000.0]
    );

    // 10. parity_msp_progress
    let mp = parity_msp_present_batch_typed(
        0.0,
        &[1, 0],
        &[480.0, 480.0],
        &[8.0, 8.0],
        &[86_400_000.0, f64::NAN],
        &[86_400_000.0 * 3.0, f64::NAN],
    );
    assert_eq!(&mp[0..3], &[1.0, 1.0, 3.0]);
    assert!(mp[3].is_nan());
    assert_eq!(
        parity_msp_finish_day_typed(10.0, 1, &[0.0, 5.0], &[5.0, 10.0]),
        9.0
    );
    assert_eq!(
        parity_msp_finish_day_typed(10.0, 1, &[0.0, 10.0], &[5.0, 10.0]),
        10.0
    );

    // 11. parity_rsc_drag_core
    let dm = parity_rsc_drag_map_typed(60_000.0, &[480.0, f64::NAN], &[8.0, 8.0]);
    assert_eq!(&dm[0..2], &[8.0, 1.0]);
    assert!(dm[2].is_nan());

    // 12. parity_spider_limits
    assert_eq!(
        parity_spider_mat_amounts_typed(
            &[0, 0],
            &[1, 0],
            &[100.0, 0.0],
            &[0, 1],
            &[0.0, 5.0],
            &[0.0, 0.0],
            &[10.0]
        ),
        vec![100.0, 50.0]
    );
    let cl = parity_spider_cost_limits_agg_typed(
        2,
        1,
        1,
        &[10.0, 5.0],
        &[0],
        &[0],
        &[100.0],
        &[2.0],
        &[0],
        &[0],
        &[10.0],
        &[0],
        &[1],
        &[2.0],
    );
    assert_eq!(cl, vec![120.0, 100.0, 120.0, 100.0]);

    // 13. parity_spider_pools
    let rr = parity_spider_res_rates_typed(2, &[0, 0], &[10.0, 5.0]);
    assert_eq!(rr[0], 15.0);
    assert!(rr[1].is_nan());
    assert_eq!(
        parity_spider_pool_order_typed(&[f64::NAN, 1.0, 1.0], &[5.0, 20.0, 10.0]),
        vec![2, 1, 0]
    );

    // 14. parity_spider_project
    let pd = parity_spider_project_duration_typed(
        &[0, 0],
        &[0.0, 3_600_000.0],
        &[7_200_000.0, 10_800_000.0],
        &[0, 1],
        &[0.0],
        &[14_400_000.0],
    );
    assert_eq!(pd, 3.0);
    assert_eq!(
        parity_spider_finish_float_typed(&[10.0, f64::NAN], &[15.0, 20.0])[0],
        5.0
    );
    assert_eq!(
        parity_spider_cost_rollup_typed(&[100.0, 50.0], 150.0),
        vec![150.0, 1.0]
    );

    // 15. progress_data_date
    let dd = progress_check_data_date_typed(1000.0, &[500.0, 2000.0]);
    assert_eq!(dd, vec![1000.0, 2000.0, 2.0]);

    // 16. quality_trend
    let sp = quality_trend_sparkline_typed(&[50.0, 75.0], 160.0, 36.0, 4.0);
    assert_eq!(&sp[0..3], &[50.0, 75.0, 25.0]);
    assert_eq!(sp.len(), 7);

    // 17. risk_fingerprint
    assert_eq!(risk_fnv1a_str_typed("hello"), 0x4f9f_2cab);
    assert_eq!(risk_fnv1a_bytes_typed(b"hello"), 0x4f9f_2cab);
    assert_eq!(
        risk_fnv1a_utf16_typed(&[104, 101, 108, 108, 111]),
        0x4f9f_2cab
    );

    // 18. risk_spider_sampler
    assert_eq!(
        risk_spider_scale_durs_typed(&[100.0], &[10.0], &[12.0]),
        vec![120.0]
    );
    assert_eq!(
        risk_spider_map_days_typed(0.0, &[86_400_000.0], &[86_400_000.0 * 4.0], &[0.0], &[0]),
        vec![1.0, 4.0, 1.0]
    );

    // 19. risk_uncertainty
    let uc = risk_uncertainty_coverage_typed(
        &[0, 0, 1],
        &[0, 0, 0],
        &[0, 0, 0],
        &[5.0, 10.0, 5.0],
        &[f64::NAN; 3],
        &[1, 0, 1],
        &[1, 1, 0],
        &[10.0, 2.0, 0.0],
        1,
    );
    assert_eq!(uc, vec![2, 1, 1, 1, 0, 0, 1]);
    let ue = risk_uncertainty_expand_typed(
        &[0, 1],
        &[0, 0],
        &[0, 0],
        &[10.0, 10.0],
        &[f64::NAN; 2],
        &[1, 1],
        0.9,
        1.4,
        3.0,
    );
    assert_eq!(&ue[0..3], &[9.0, 10.0, 14.0]);
    assert!(ue[3].is_nan());

    // 20. saturate_lock
    let sc = saturate_caps_typed(
        2,
        &[5.0, 5.0],
        &[f64::NAN, f64::NAN],
        &[0, 1],
        &[0, 0, 1],
        &[4.0, 3.0, 10.0],
    );
    assert_eq!(sc[0], 7.0);
    assert!(sc[1].is_nan());

    // 21. schedgen_holdout
    let ih = schedgen_is_holdout_batch_typed(&[0, 1, 2, 3]);
    assert_eq!(ih.len(), 4);
    assert_eq!(
        schedgen_holdout_dur_eval_typed(&[0, 0, 0], &[4.0, 5.0, 6.0], 2, &[6.0, 5.0]),
        vec![1, -1]
    );

    // 22. schedgen_rng
    assert_eq!(schedgen_hash32_str_typed("hello"), 0x4f9f_2cab);
    let m32 = schedgen_mulberry32_batch_typed(42, 3);
    assert_eq!(m32.len(), 3);
    assert!(m32[0] >= 0.0 && m32[0] < 1.0);
    let st = schedgen_stats_typed(&[2.0, 4.0, 6.0]);
    assert_eq!(&st[0..6], &[3.0, 12.0, 56.0, 2.0, 6.0, 4.0]);
    approx_eq(st[6], 2.0, 1e-12);
}
