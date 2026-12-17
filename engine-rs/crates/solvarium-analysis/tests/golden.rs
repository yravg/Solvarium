#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::fs;
use std::path::PathBuf;

use serde::Deserialize;
use solvarium_analysis::{
    AnalysisProject, DcmaResult, DcmaThresholds, DiffRequest, DiffResult, EvaRequest, EvaResult,
    RiskRequest, RiskResult, VerifyRequest, VerifyResult, diff_revisions, eva_compute, run_dcma14,
    simulate_mc, verify_schedule,
};

fn golden_path(name: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..")
        .join("golden")
        .join(name)
}

#[derive(Deserialize)]
struct GoldenCase<I, E> {
    input: I,
    expected: E,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DcmaWrap {
    project: AnalysisProject,
    #[serde(default)]
    thresholds: Option<DcmaThresholds>,
}

fn assert_near(a: Option<f64>, b: Option<f64>, tol: f64, label: &str) {
    match (a, b) {
        (None, None) => {}
        (Some(x), Some(y)) => {
            assert!(
                (x - y).abs() <= tol,
                "{label}: got {x}, expected {y} (tol {tol})"
            );
        }
        _ => panic!("{label}: got {a:?}, expected {b:?}"),
    }
}

#[test]
fn golden_dcma_parity() {
    let raw = fs::read_to_string(golden_path("analysis-dcma.json")).expect("read analysis-dcma");
    let g: GoldenCase<DcmaWrap, DcmaResult> = serde_json::from_str(&raw).expect("parse dcma");
    let res = run_dcma14(&g.input.project, g.input.thresholds.as_ref());
    assert_eq!(res.ok, g.expected.ok);
    assert_eq!(res.population, g.expected.population);
    assert_eq!(res.link_population, g.expected.link_population);
    assert_eq!(res.makespan, g.expected.makespan);
    assert_eq!(res.rows.len(), 14);
    for (got, exp) in res.rows.iter().zip(g.expected.rows.iter()) {
        assert_eq!(got.no, exp.no);
        assert_eq!(got.key, exp.key);
        assert_eq!(got.result, exp.result);
        assert_eq!(got.ids, exp.ids);
        assert_near(got.value, exp.value, 1e-6, &got.key);
    }
}

#[test]
fn golden_risk_parity() {
    let raw = fs::read_to_string(golden_path("analysis-risk.json")).expect("read analysis-risk");
    let g: GoldenCase<RiskRequest, RiskResult> = serde_json::from_str(&raw).expect("parse risk");
    let res = simulate_mc(&g.input);
    assert_eq!(res.ok, g.expected.ok);
    assert_eq!(res.modelled, g.expected.modelled);
    assert_eq!(res.finish.det, g.expected.finish.det);
    assert_eq!(res.finish.p50, g.expected.finish.p50);
    assert_eq!(res.finish.p80, g.expected.finish.p80);
    assert_eq!(res.finish.p90, g.expected.finish.p90);
    assert_near(
        Some(res.finish.mean),
        Some(g.expected.finish.mean),
        1e-6,
        "risk.mean",
    );
    assert_near(
        Some(res.finish.std_dev),
        Some(g.expected.finish.std_dev),
        1e-6,
        "risk.std_dev",
    );
    assert_eq!(res.drivers.len(), g.expected.drivers.len());
    for (got, exp) in res.drivers.iter().zip(g.expected.drivers.iter()) {
        assert_eq!(got.id, exp.id);
        assert_near(
            Some(got.driver_score),
            Some(exp.driver_score),
            1e-6,
            &got.id,
        );
    }
}

#[test]
fn golden_eva_parity() {
    let raw = fs::read_to_string(golden_path("analysis-eva.json")).expect("read analysis-eva");
    let g: GoldenCase<EvaRequest, EvaResult> = serde_json::from_str(&raw).expect("parse eva");
    let res = eva_compute(&g.input);
    assert_eq!(res.ok, g.expected.ok);
    let gp = res.project.as_ref().expect("got project");
    let ep = g.expected.project.as_ref().expect("exp project");
    assert_near(Some(gp.bac), Some(ep.bac), 1e-6, "eva.bac");
    assert_near(Some(gp.bcws), Some(ep.bcws), 1e-6, "eva.bcws");
    assert_near(Some(gp.bcwp), Some(ep.bcwp), 1e-6, "eva.bcwp");
    assert_near(gp.acwp, ep.acwp, 1e-6, "eva.acwp");
    assert_near(gp.spi, ep.spi, 1e-6, "eva.spi");
    assert_near(gp.cpi, ep.cpi, 1e-6, "eva.cpi");
    assert_near(gp.eac, ep.eac, 1e-6, "eva.eac");
    assert_near(gp.tcpi, ep.tcpi, 1e-6, "eva.tcpi");
    assert_eq!(res.phases.len(), g.expected.phases.len());
    assert_eq!(res.activities.len(), g.expected.activities.len());
}

#[test]
fn golden_forensics_parity() {
    let raw = fs::read_to_string(golden_path("analysis-forensics.json"))
        .expect("read analysis-forensics");
    let g: GoldenCase<DiffRequest, DiffResult> =
        serde_json::from_str(&raw).expect("parse forensics");
    let res = diff_revisions(&g.input);
    assert_eq!(res.ok, g.expected.ok);
    assert_eq!(res.total, g.expected.total);
    assert_eq!(res.matched, g.expected.matched);
    assert_eq!(res.dur_shift_wd, g.expected.dur_shift_wd);
    assert_eq!(res.finish_shift_wd, g.expected.finish_shift_wd);
    assert_eq!(res.renumbers, g.expected.renumbers);
    assert_near(
        Some(res.pct_changed),
        Some(g.expected.pct_changed),
        1e-6,
        "forensics.pct_changed",
    );
}

#[test]
fn golden_verify_parity() {
    let raw =
        fs::read_to_string(golden_path("analysis-verify.json")).expect("read analysis-verify");
    let g: GoldenCase<VerifyRequest, VerifyResult> =
        serde_json::from_str(&raw).expect("parse verify");
    let res = verify_schedule(&g.input);
    assert_eq!(res.ok, g.expected.ok);
    assert_eq!(res.feasible, g.expected.feasible);
    assert_eq!(res.makespan, g.expected.makespan);
    assert_eq!(res.makespan_wd, g.expected.makespan_wd);
    assert_eq!(
        res.precedence_violation_count,
        g.expected.precedence_violation_count
    );
    assert_eq!(
        res.duration_violation_count,
        g.expected.duration_violation_count
    );
    assert_eq!(
        res.resource_overload_spans,
        g.expected.resource_overload_spans
    );
    assert_near(
        Some(res.weighted_score),
        Some(g.expected.weighted_score),
        1e-6,
        "verify.weighted_score",
    );
}
