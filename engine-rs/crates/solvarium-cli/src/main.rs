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
use solvarium_io::{
    ActivityListOpts, MspPx, MspWriteOpts, UniversalSheets, YrmReadOpts, YrmWriteInput,
    detect_format, normalize_universal_sheets, parse_mspxml_tables, precheck, project_to_yrm,
    read_csv_activity_list, write_mspxml, xml_problem, yrm_to_project,
};
use solvarium_opt::{DragMode, compute_costs, drag_table, from_json};
use solvarium_schedgen::{GenProject, GenSpecInput, evaluate_project, generate_project};

const USAGE: &str = "usage: solvarium rng <seed (u32)> [count (default 10)] | solvarium check cpm|floats < input.json | solvarium analyze dcma|risk|eva|forensics|tia|verify [--bench <N>] [file] | solvarium io mspxml-parse|mspxml-write|mspxml-roundtrip|yrm-parse|yrm-write|csv-list|universal-normalize|detect|precheck|xml-problem [--bench <N>] [file] | solvarium schedgen generate|evaluate [--bench <N>] [file]";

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

fn read_input_and_bench(rest: &[&str]) -> Result<(usize, String), (String, ExitCode)> {
    let mut bench_iters: usize = 1;
    let mut file_path: Option<&str> = None;
    let mut i = 0;
    while i < rest.len() {
        if rest[i] == "--bench" {
            let Some(n_str) = rest.get(i + 1) else {
                return Err((
                    "--bench requires an iteration count".to_string(),
                    ExitCode::from(2),
                ));
            };
            let Ok(n) = n_str.parse::<usize>() else {
                return Err((format!("invalid --bench count: {n_str}"), ExitCode::from(2)));
            };
            bench_iters = n.max(1);
            i += 2;
        } else {
            file_path = Some(rest[i]);
            i += 1;
        }
    }
    let text = match file_path {
        Some(path) => fs::read_to_string(path)
            .map_err(|e| (format!("read {path}: {e}"), ExitCode::from(2)))?,
        None => {
            let mut s = String::new();
            std::io::stdin()
                .read_to_string(&mut s)
                .map_err(|e| (format!("stdin: {e}"), ExitCode::from(2)))?;
            s
        }
    };
    Ok((bench_iters, text))
}

fn run_io(kind: &str, rest: &[&str]) -> ExitCode {
    let (bench_iters, text) = match read_input_and_bench(rest) {
        Ok(v) => v,
        Err((msg, code)) => {
            eprintln!("{msg}");
            return code;
        }
    };
    let res: Result<Value, String> = match kind {
        "mspxml-parse" => {
            let (out, avg_ms, min_ms) = run_bench_loop(bench_iters, || parse_mspxml_tables(&text));
            out.map(|r| {
                json!({ "ok": true, "module": "io.mspxml-parse", "iterations": bench_iters, "timingMs": avg_ms, "minMs": min_ms, "result": r })
            })
        }
        "mspxml-write" => {
            #[derive(serde::Deserialize)]
            struct W {
                px: MspPx,
                #[serde(default)]
                opts: MspWriteOpts,
            }
            serde_json::from_str::<W>(&text)
                .map_err(|e| format!("bad MSP XML write JSON: {e}"))
                .and_then(|w| {
                    let (out, avg_ms, min_ms) =
                        run_bench_loop(bench_iters, || write_mspxml(&w.px, &w.opts));
                    out.map(|r| {
                        json!({ "ok": true, "module": "io.mspxml-write", "iterations": bench_iters, "timingMs": avg_ms, "minMs": min_ms, "result": r })
                    })
                })
        }
        "mspxml-roundtrip" => {
            let opts = MspWriteOpts::default();
            let (out, avg_ms, min_ms) = run_bench_loop(bench_iters, || {
                let parsed = parse_mspxml_tables(&text)?;
                let written = write_mspxml(&parsed.px, &opts)?;
                Ok::<_, String>((parsed, written))
            });
            out.map(|(parsed, written)| {
                json!({
                    "ok": true, "module": "io.mspxml-roundtrip", "iterations": bench_iters,
                    "timingMs": avg_ms, "minMs": min_ms,
                    "result": { "px": parsed.px, "unmapped": parsed.unmapped, "xml": written.xml, "warnings": written.warnings }
                })
            })
        }
        "yrm-parse" => {
            let opts = YrmReadOpts::default();
            let (out, avg_ms, min_ms) =
                run_bench_loop(bench_iters, || yrm_to_project(&text, &opts));
            out.map(|r| {
                json!({ "ok": true, "module": "io.yrm-parse", "iterations": bench_iters, "timingMs": avg_ms, "minMs": min_ms, "result": r })
            })
        }
        "yrm-write" => serde_json::from_str::<YrmWriteInput>(&text)
            .map_err(|e| format!("bad YRM write JSON: {e}"))
            .and_then(|inp| {
                let (out, avg_ms, min_ms) = run_bench_loop(bench_iters, || project_to_yrm(&inp));
                out.map(|yrm| {
                    json!({ "ok": true, "module": "io.yrm-write", "iterations": bench_iters, "timingMs": avg_ms, "minMs": min_ms, "result": yrm })
                })
            }),
        "csv-list" => {
            #[derive(serde::Deserialize)]
            struct CsvReq {
                csv: String,
                #[serde(default)]
                opts: ActivityListOpts,
            }
            serde_json::from_str::<CsvReq>(&text)
                .map_err(|e| format!("bad CSV list JSON: {e}"))
                .map(|req| {
                    let (r, avg_ms, min_ms) =
                        run_bench_loop(bench_iters, || read_csv_activity_list(&req.csv, &req.opts));
                    json!({ "ok": r.ok, "module": "io.csv-list", "iterations": bench_iters, "timingMs": avg_ms, "minMs": min_ms, "result": r })
                })
        }
        "universal-normalize" => serde_json::from_str::<UniversalSheets>(&text)
            .map_err(|e| format!("bad universal sheets JSON: {e}"))
            .map(|sheets| {
                let (r, avg_ms, min_ms) =
                    run_bench_loop(bench_iters, || normalize_universal_sheets(&sheets));
                json!({ "ok": r.ok, "module": "io.universal-normalize", "iterations": bench_iters, "timingMs": avg_ms, "minMs": min_ms, "result": r })
            }),
        "detect" => {
            let (r, avg_ms, min_ms) =
                run_bench_loop(bench_iters, || detect_format(text.as_bytes(), ""));
            Ok(json!({ "ok": true, "module": "io.detect", "iterations": bench_iters, "timingMs": avg_ms, "minMs": min_ms, "result": r }))
        }
        "precheck" => {
            let (r, avg_ms, min_ms) =
                run_bench_loop(bench_iters, || precheck(text.as_bytes(), ""));
            Ok(json!({ "ok": r.ok, "module": "io.precheck", "iterations": bench_iters, "timingMs": avg_ms, "minMs": min_ms, "result": r }))
        }
        "xml-problem" => {
            let (r, avg_ms, min_ms) = run_bench_loop(bench_iters, || xml_problem(&text));
            Ok(json!({ "ok": r.ok, "module": "io.xml-problem", "iterations": bench_iters, "timingMs": avg_ms, "minMs": min_ms, "result": r }))
        }
        _ => Err(format!("unknown io subcommand: {kind}")),
    };
    match res {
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

fn run_schedgen(kind: &str, rest: &[&str]) -> ExitCode {
    let (bench_iters, text) = match read_input_and_bench(rest) {
        Ok(v) => v,
        Err((msg, code)) => {
            eprintln!("{msg}");
            return code;
        }
    };
    let res: Result<Value, String> = match kind {
        "generate" => {
            let spec: GenSpecInput = if text.trim().is_empty() {
                GenSpecInput::default()
            } else {
                match serde_json::from_str(&text) {
                    Ok(s) => s,
                    Err(e) => {
                        eprintln!("bad schedgen spec JSON: {e}");
                        return ExitCode::FAILURE;
                    }
                }
            };
            let (r, avg_ms, min_ms) = run_bench_loop(bench_iters, || generate_project(&spec));
            Ok(json!({ "ok": r.ok, "module": "schedgen.generate", "iterations": bench_iters, "timingMs": avg_ms, "minMs": min_ms, "result": r }))
        }
        "evaluate" => serde_json::from_str::<GenProject>(&text)
            .map_err(|e| format!("bad schedgen project JSON: {e}"))
            .map(|proj| {
                let (r, avg_ms, min_ms) = run_bench_loop(bench_iters, || evaluate_project(&proj));
                json!({ "ok": true, "module": "schedgen.evaluate", "iterations": bench_iters, "timingMs": avg_ms, "minMs": min_ms, "result": r })
            }),
        _ => Err(format!("unknown schedgen subcommand: {kind}")),
    };
    match res {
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
        [
            "io",
            kind @ ("mspxml-parse"
            | "mspxml-write"
            | "mspxml-roundtrip"
            | "yrm-parse"
            | "yrm-write"
            | "csv-list"
            | "universal-normalize"
            | "detect"
            | "precheck"
            | "xml-problem"),
            rest @ ..,
        ] => run_io(kind, rest),
        ["schedgen", kind @ ("generate" | "evaluate"), rest @ ..] => run_schedgen(kind, rest),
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
