//! `solvarium rng <seed> [count]`: print the engine RNG sequence, one value per line.
//! `solvarium check cpm`: a plain project JSON on stdin (the golden `cpm.json` input plus `dayCost` / `deadlineWd` /
//! `penaltyPerDay` / resource `rate`) -> the CPM, `computeCosts` and the CPM drag table as JSON on stdout.
//! `solvarium check floats`: `{ calendars: [{ starts, ends, unit }], request }` (the golden `fields-floats.json` input) on
//! stdin -> the Spider float set answer. Both are the independent Rust check of the JS numbers (`app/scripts/test-rust-check.mjs`).

use std::io::Read;
use std::process::ExitCode;

use serde_json::{Value, json};
use solvarium_core::Mulberry32;
use solvarium_cpm::solve_cpm;
use solvarium_fields::calendar::FloatCal;
use solvarium_opt::{DragMode, compute_costs, drag_table, from_json};

const USAGE: &str = "usage: solvarium rng <seed (u32)> [count (default 10)] | solvarium check cpm|floats < input.json";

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

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args
        .iter()
        .map(String::as_str)
        .collect::<Vec<_>>()
        .as_slice()
    {
        ["check", kind @ ("cpm" | "floats")] => check(kind),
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
                println!("{}", rng.next_f64());
            }
            ExitCode::SUCCESS
        }
        _ => {
            eprintln!("{USAGE}");
            ExitCode::from(2)
        }
    }
}
