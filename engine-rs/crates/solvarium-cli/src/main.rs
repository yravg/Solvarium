//! `solvarium rng <seed> [count]`: print the engine RNG sequence, one value per line.
//! `solvarium check cpm`: a plain project JSON on stdin -> CPM, `computeCosts`, and drag table as JSON.
//! `solvarium check floats`: `{ calendars: [{ starts, ends, unit }], request }` on stdin -> Spider float set.
//! `solvarium analyze <dcma|risk|eva|forensics|tia|verify> [--bench <N>] [file]`: run `solvarium-analysis`
//! engine on JSON input (stdin or file) and emit machine-readable JSON with `timingMs`.

use std::fs;
use std::io::Read;
use std::process::ExitCode;
use std::time::Instant;

use serde_json::{Value, json};
use solvarium_analysis::{
    AnalysisProject, DcmaThresholds, DiffRequest, EvaRequest, RiskRequest, TiaRequest,
    VerifyRequest, diff_revisions, eva_compute, run_dcma14, simulate_mc, tia_run, verify_schedule,
};
use solvarium_core::Mulberry32;
use solvarium_cpm::solve_cpm;
use solvarium_fields::calendar::FloatCal;
use solvarium_opt::{DragMode, compute_costs, drag_table, from_json};

const USAGE: &str = "usage: solvarium rng <seed (u32)> [count (default 10)] | solvarium check cpm|floats < input.json | solvarium analyze dcma|risk|eva|forensics|tia|verify [--bench <N>] [file]";

fn check_cpm(v: &Value) -> Result<Value, String> {
    let (p, c) = from_json(v).map_err(|e| e.to_string())?;
    let r = solve_cpm(&p).map_err(|e| e.to_string())?;
    let k =
        compute_costs(&p, &c, r.makespan, r.makespan_wd, &r.usage).map_err(|e| e.to_string())?;
    let drag = drag_table(&p, c.day_cost, DragMode::Cpm, None).map_err(|e| e.to_string())?;
    let id = |i: usize| p.activities[i].id.as_str();
    Ok(json!({
        "ids": (0..p.activities.len()).map(id).collect::<Vec<_>>(),
        "ES": r.es, "EF": r.ef, "LS": r.ls, "LF": r.lf, "TF": r.tf,
        "critical": (0..p.activities.len()).filter(|&i| r.critical[i]).map(id).collect::<Vec<_>>(),
        "makespan": r.makespan, "makespanWd": r.makespan_wd,
        "costs": { "timeCost": k.time_cost, "idleCost": k.idle_cost, "penalty": k.penalty, "total": k.total, "lateWd": k.late_wd },
        "drag": drag.iter().map(|d| json!({ "id": id(d.act), "drag": d.drag, "dragWd": d.drag_wd, "dragCost": d.drag_cost, "critical": d.critical, "float": d.float })).collect::<Vec<_>>(),
    }))
}

fn check_floats(v: &Value) -> Result<Value, String> {
    let nums = |x: &Value| -> Vec<f64> {
        x.as_array()
            .map_or_else(Vec::new, |a| a.iter().filter_map(Value::as_f64).collect())
    };
    let store = v["calendars"]
        .as_array()
        .map_or(&[][..], Vec::as_slice)
        .iter()
        .map(|c| {
            FloatCal::new(
                nums(&c["starts"]),
                nums(&c["ends"]),
                c["unit"].as_f64().unwrap_or(0.0),
            )
            .map_err(|e| e.to_string())
        })
        .collect::<Result<Vec<_>, _>>()?;
    let out = solvarium_fields::floats::run(&v["request"].to_string(), &store)
        .map_err(|e| e.to_string())?;
    serde_json::from_str(&out).map_err(|e| e.to_string())
}

fn check(kind: &str) -> ExitCode {
    let mut text = String::new();
    if let Err(e) = std::io::stdin().read_to_string(&mut text) {
        eprintln!("stdin: {e}");
        return ExitCode::from(2);
    }
    let out = serde_json::from_str::<Value>(&text)
        .map_err(|e| format!("bad JSON: {e}"))
        .and_then(|v| match kind {
            "cpm" => check_cpm(&v),
            _ => check_floats(&v),
        });
    match out {
        Ok(v) => {
            println!("{v}");
            ExitCode::SUCCESS
        }
        Err(e) => {
            eprintln!("{e}");
            ExitCode::FAILURE
        }
    }
}

fn run_bench_loop<T, F>(bench_iters: usize, mut f: F) -> (T, f64, f64)
where
    F: FnMut() -> T,
{
    if bench_iters <= 1 {
        let t0 = Instant::now();
        let res = f();
        let ms = t0.elapsed().as_secs_f64() * 1000.0;
        return (res, ms, ms);
    }
    // Warmup
    let _ = f();
    let mut min_ms = f64::INFINITY;
    let mut total_ms = 0.0;
    let mut last = None;
    for _ in 0..bench_iters {
        let t0 = Instant::now();
        let res = f();
        let ms = t0.elapsed().as_secs_f64() * 1000.0;
        if ms < min_ms {
            min_ms = ms;
        }
        total_ms += ms;
        last = Some(res);
    }
    let final_res = last.unwrap_or_else(f);
    (final_res, total_ms / bench_iters as f64, min_ms)
}

fn analyze(kind: &str, rest: &[&str]) -> ExitCode {
    let mut bench_iters: usize = 1;
    let mut file_path: Option<&str> = None;
    let mut i = 0;
    while i < rest.len() {
        if rest[i] == "--bench" {
            let Some(n_str) = rest.get(i + 1) else {
                eprintln!("{USAGE}");
                return ExitCode::from(2);
            };
            let Ok(n) = n_str.parse::<usize>() else {
                eprintln!("bad --bench count: {n_str}");
                return ExitCode::from(2);
            };
            bench_iters = n.max(1);
            i += 2;
        } else if file_path.is_none() {
            file_path = Some(rest[i]);
            i += 1;
        } else {
            eprintln!("{USAGE}");
            return ExitCode::from(2);
        }
    }

    let text = match file_path {
        Some(path) => match fs::read_to_string(path) {
            Ok(s) => s,
            Err(e) => {
                eprintln!("read {path}: {e}");
                return ExitCode::from(2);
            }
        },
        None => {
            let mut s = String::new();
            if let Err(e) = std::io::stdin().read_to_string(&mut s) {
                eprintln!("stdin: {e}");
                return ExitCode::from(2);
            }
            s
        }
    };

    let out = analyze_json(kind, &text, bench_iters);

    match out {
        Ok(v) => {
            println!("{v}");
            ExitCode::SUCCESS
        }
        Err(e) => {
            eprintln!("{e}");
            ExitCode::FAILURE
        }
    }
}

fn analyze_json(kind: &str, text: &str, bench_iters: usize) -> Result<Value, String> {
    match kind {
        "dcma" => {
            #[derive(serde::Deserialize)]
            #[serde(rename_all = "camelCase")]
            struct DcmaWrap {
                project: AnalysisProject,
                #[serde(default)]
                thresholds: Option<DcmaThresholds>,
            }
            let (project, thresholds) = match serde_json::from_str::<DcmaWrap>(text) {
                Ok(w) => (w.project, w.thresholds),
                Err(_) => serde_json::from_str::<AnalysisProject>(text)
                    .map(|p| (p, None))
                    .map_err(|e| format!("bad DCMA JSON: {e}"))?,
            };
            let (res, avg_ms, min_ms) =
                run_bench_loop(bench_iters, || run_dcma14(&project, thresholds.as_ref()));
            Ok(json!({
                "ok": res.ok,
                "module": "dcma",
                "iterations": bench_iters,
                "timingMs": avg_ms,
                "minMs": min_ms,
                "result": res,
            }))
        }
        "risk" => {
            let req: RiskRequest =
                serde_json::from_str(text).map_err(|e| format!("bad Risk JSON: {e}"))?;
            let (res, avg_ms, min_ms) = run_bench_loop(bench_iters, || simulate_mc(&req));
            Ok(json!({
                "ok": res.ok,
                "module": "risk",
                "iterations": bench_iters,
                "timingMs": avg_ms,
                "minMs": min_ms,
                "result": res,
            }))
        }
        "eva" => {
            let req: EvaRequest =
                serde_json::from_str(text).map_err(|e| format!("bad EVA JSON: {e}"))?;
            let (res, avg_ms, min_ms) = run_bench_loop(bench_iters, || eva_compute(&req));
            Ok(json!({
                "ok": res.ok,
                "module": "eva",
                "iterations": bench_iters,
                "timingMs": avg_ms,
                "minMs": min_ms,
                "result": res,
            }))
        }
        "forensics" => {
            let req: DiffRequest =
                serde_json::from_str(text).map_err(|e| format!("bad Forensics diff JSON: {e}"))?;
            let (res, avg_ms, min_ms) = run_bench_loop(bench_iters, || diff_revisions(&req));
            Ok(json!({
                "ok": res.ok,
                "module": "forensics",
                "iterations": bench_iters,
                "timingMs": avg_ms,
                "minMs": min_ms,
                "result": res,
            }))
        }
        "tia" => {
            let req: TiaRequest =
                serde_json::from_str(text).map_err(|e| format!("bad Forensics TIA JSON: {e}"))?;
            let (res, avg_ms, min_ms) = run_bench_loop(bench_iters, || tia_run(&req));
            Ok(json!({
                "ok": res.ok,
                "module": "tia",
                "iterations": bench_iters,
                "timingMs": avg_ms,
                "minMs": min_ms,
                "result": res,
            }))
        }
        "verify" => {
            let req: VerifyRequest =
                serde_json::from_str(text).map_err(|e| format!("bad Verify JSON: {e}"))?;
            let (res, avg_ms, min_ms) = run_bench_loop(bench_iters, || verify_schedule(&req));
            Ok(json!({
                "ok": res.ok,
                "module": "verify",
                "iterations": bench_iters,
                "timingMs": avg_ms,
                "minMs": min_ms,
                "result": res,
            }))
        }
        _ => Err(format!("unknown analyze module: {kind}")),
    }
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let refs: Vec<&str> = args.iter().map(String::as_str).collect();
    match refs.as_slice() {
        ["check", kind @ ("cpm" | "floats")] => check(kind),
        [
            "analyze",
            kind @ ("dcma" | "risk" | "eva" | "forensics" | "tia" | "verify"),
            rest @ ..,
        ] => analyze(kind, rest),
        ["rng", seed, rest @ ..] if rest.len() <= 1 => {
            let (Ok(seed), Ok(count)) = (
                seed.parse::<u32>(),
                rest.first().map_or(Ok(10), |c| c.parse::<usize>()),
            ) else {
                eprintln!("{USAGE}");
                return ExitCode::from(2);
            };
            let mut rng = Mulberry32::new(seed);
            for _ in 0..count {
                println!("{:.17}", rng.next_f64());
            }
            ExitCode::SUCCESS
        }
        _ => {
            eprintln!("{USAGE}");
            ExitCode::from(2)
        }
    }
}
