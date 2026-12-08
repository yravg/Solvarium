//! PSPLIB benchmark at a fixed schedule budget.
//!   cargo run --release -p solvarium-rcpsp --example bench -- <budget> <seeds> <bounds.json> <dir>...
//! Prints one line per instance (id, makespan, cpm, own lower bound, best-known, schedules to best) to stderr
//! and a summary to stdout. Every makespan is re-checked by `verify`.
#![allow(
    clippy::expect_used,
    clippy::panic,
    clippy::unwrap_used,
    reason = "bench binary"
)]

use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};

use solvarium_rcpsp::{Solver, SolverOpts, bounds, parse_rcp, parse_sm, solve_auto, verify};

fn known(text: &str) -> std::collections::HashMap<String, (i64, i64)> {
    // {"id":{"ub":43,"lb":43},...}
    let mut out = std::collections::HashMap::new();
    for part in text.split("},") {
        let id = part.split('"').nth(1).map(str::to_owned);
        let num = |key: &str| {
            part.split(&format!("\"{key}\":")).nth(1).and_then(|r| {
                r.chars()
                    .take_while(|c| c.is_ascii_digit())
                    .collect::<String>()
                    .parse::<i64>()
                    .ok()
            })
        };
        if let (Some(id), Some(ub)) = (id, num("ub")) {
            out.insert(id, (ub, num("lb").unwrap_or(0)));
        }
    }
    out
}

fn main() {
    let raw_args: Vec<String> = std::env::args().collect();
    let use_auto = raw_args.iter().any(|x| x == "--auto");
    let a: Vec<String> = raw_args.into_iter().filter(|x| x != "--auto").collect();
    if a.len() < 5 {
        eprintln!("usage: bench [--auto] <budget> <seeds> <bounds.json> <dir>...");
        std::process::exit(2);
    }
    let budget: u64 = a[1].parse().expect("budget");
    let seeds: u32 = a[2].parse().expect("seeds");
    let bk = known(&std::fs::read_to_string(&a[3]).expect("bounds file"));
    let mut files = Vec::new();
    for d in &a[4..] {
        for e in std::fs::read_dir(d).expect("dir") {
            let path = e.expect("entry").path();
            let name = path.file_name().unwrap().to_string_lossy().to_string();
            // PSPLIB: plain jNN_M.sm names only (the j120 folders also hold hashed copies); RCPLIB: any .rcp but macOS "._" files
            let plain = name.strip_suffix(".sm").is_some_and(|s| {
                s.starts_with('j') && s[1..].chars().all(|c| c.is_ascii_digit() || c == '_')
            }) || (name.ends_with(".rcp") && !name.starts_with("._"));
            if plain {
                files.push(path);
            }
        }
    }
    files.sort();
    let next = AtomicUsize::new(0);
    let rows = Mutex::new(Vec::new());
    let threads = std::thread::available_parallelism().map_or(4, |n| n.get());
    std::thread::scope(|s| {
        for _ in 0..threads {
            s.spawn(|| {
                loop {
                    let ix = next.fetch_add(1, Ordering::Relaxed);
                    let Some(f) = files.get(ix) else { break };
                    let stem = f.file_stem().unwrap().to_string_lossy().to_string();
                    let dir = f
                        .parent()
                        .and_then(|d| d.file_name())
                        .map(|d| d.to_string_lossy().to_string())
                        .unwrap_or_default();
                    let id = if bk.contains_key(&format!("{dir}|{stem}")) {
                        format!("{dir}|{stem}")
                    } else {
                        stem
                    };
                    let text = std::fs::read_to_string(f).expect("read");
                    let p = if f.extension().is_some_and(|x| x == "rcp") {
                        parse_rcp(&text)
                    } else {
                        parse_sm(&text)
                    }
                    .unwrap_or_else(|e| panic!("{id}: {e}"));
                    let b = bounds(&p);
                    let mut solver = Solver::new(&p);
                    for seed in 0..seeds {
                        let opts = SolverOpts {
                            seed: 12 + seed,
                            schedules: budget,
                            target: b.best,
                        };
                        let sol = if use_auto {
                            solve_auto(&p, &opts).solution
                        } else {
                            solver.solve(&opts)
                        };
                        let ok = verify(&p, &sol.start) == Ok(sol.makespan);
                        let (ub, lb) = bk.get(&id).copied().unwrap_or((0, 0));
                        eprintln!(
                            "{id} seed={} mk={} cpm={} lb={} bk={ub} bklb={lb} toBest={} ok={ok}",
                            12 + seed,
                            sol.makespan,
                            b.cpm,
                            b.best,
                            sol.schedules_to_best
                        );
                        rows.lock().unwrap().push((
                            id.clone(),
                            sol.makespan,
                            b.cpm,
                            b.best,
                            ub,
                            lb,
                            sol.schedules_to_best,
                            ok,
                        ));
                    }
                }
            });
        }
    });
    let rows = rows.into_inner().unwrap();
    let n = rows.len() as f64;
    let apd: f64 = rows
        .iter()
        .map(|r| (r.1 - r.2) as f64 / r.2 as f64 * 100.0)
        .sum::<f64>()
        / n;
    let withbk: Vec<_> = rows.iter().filter(|r| r.4 > 0).collect();
    let dev: f64 = withbk
        .iter()
        .map(|r| (r.1 - r.4) as f64 / r.4 as f64 * 100.0)
        .sum::<f64>()
        / withbk.len().max(1) as f64;
    let at_bk = withbk.iter().filter(|r| r.1 <= r.4).count();
    let below_bk = withbk.iter().filter(|r| r.1 < r.4).count();
    let own_proof = rows.iter().filter(|r| r.1 == r.3).count();
    let pub_proof = rows.iter().filter(|r| r.5 > 0 && r.1 == r.5).count();
    let lb_above_bk = rows.iter().filter(|r| r.4 > 0 && r.3 > r.4).count();
    let bad = rows.iter().filter(|r| !r.7).count();
    let tb: f64 = rows.iter().map(|r| r.6 as f64).sum::<f64>() / n;
    println!(
        "SUMMARY budget={budget} seeds={seeds} runs={} apdCpm={apd:.2} devBestKnown={dev:.2} atBestKnown={at_bk}/{} belowBestKnown={below_bk} provenOwnBound={own_proof} provenPublishedLb={pub_proof} ownLbAboveBestKnown={lb_above_bk} verifyFailures={bad} meanSchedulesToBest={tb:.0}",
        rows.len(),
        withbk.len()
    );
}
