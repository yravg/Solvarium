//! Golden tests: `Search` must take the JS engine's fast `createOptimizer` path step for step (golden/search.json).
//! Regenerate the file with `node app/scripts/gen-engine-golden.mjs`.
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::path::PathBuf;

use serde_json::{Value, json};
use solvarium_airl::{AirlError, airl, project_from_json};
use solvarium_opt::{OptError, Search, SearchOpts};

fn golden() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../golden/search.json");
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| {
        panic!(
            "{}: {e} (run node app/scripts/gen-engine-golden.mjs)",
            path.display()
        )
    });
    serde_json::from_str(&text).expect("golden JSON")
}

fn opts(o: &Value) -> SearchOpts {
    let d = SearchOpts::default();
    SearchOpts {
        seed: o["seed"].as_i64().map_or(d.seed, |s| s as u32), // JS seed >>> 0
        iters: o["iters"].as_u64().map_or(d.iters, |i| i as usize),
        samples: o["samples"].as_u64().map(|s| s as usize),
        warm_starts: o["warmStarts"].as_array().map_or_else(Vec::new, |ws| {
            ws.iter()
                .map(|w| {
                    w.as_array()
                        .expect("warm start")
                        .iter()
                        .map(|id| id.as_str().expect("id").to_owned())
                        .collect()
                })
                .collect()
        }),
    }
}

#[test]
fn search_matches_js() {
    let g = golden();
    let (mut runs, mut steps) = (0, 0);
    for c in g["cases"].as_array().expect("cases") {
        let label = c["label"].as_str().expect("label");
        let p = project_from_json(&c["input"]).unwrap_or_else(|e| panic!("{label}: {e}"));
        let ids = |ix: &[usize]| {
            ix.iter()
                .map(|&i| p.activities[i].id.clone())
                .collect::<Vec<_>>()
        };
        for r in c["runs"].as_array().expect("runs") {
            runs += 1;
            let got = Search::new(&p, &opts(&r["opts"]));
            if let Some(err) = r["error"].as_str() {
                match got {
                    Err(OptError::Solve(e @ AirlError::Cycle(_))) => {
                        assert_eq!(e.to_string(), err, "{label}")
                    }
                    other => panic!("{label}: JS throws {err}, Rust {:?}", other.err()),
                }
                continue;
            }
            if r["fast"] == false {
                assert!(
                    matches!(got, Err(OptError::Unsupported(_))),
                    "{label}: JS takes the legacy optimiser, Rust must refuse"
                );
                continue;
            }
            let mut s = got.unwrap_or_else(|e| panic!("{label} {}: {e}", r["opts"]));
            assert_eq!(s.total() as u64, r["total"], "{label} total");
            let want_steps = r["steps"].as_array();
            let (mut k, mut mk_sum) = (0, 0);
            while s.iter() < s.total() {
                let st = s.step();
                mk_sum += st.makespan;
                if let Some(w) = want_steps {
                    let row = json!([
                        st.iter,
                        st.stall,
                        st.move_type.name(),
                        p.activities[st.a].id,
                        st.makespan,
                        st.accepted,
                        st.is_best,
                        st.best_makespan
                    ]);
                    let want = w[k].as_array().expect("step row");
                    assert_eq!(
                        row.as_array().map(Vec::as_slice),
                        Some(&want[..8]),
                        "{label} {} step {k}",
                        r["opts"]
                    );
                    // bit for bit (the file writes 1 where Rust has 1.0)
                    assert_eq!(
                        Some(st.accept_rate),
                        want[8].as_f64(),
                        "{label} step {k} acceptRate"
                    );
                    steps += 1;
                }
                k += 1;
            }
            if let Some(w) = want_steps {
                assert_eq!(k, w.len(), "{label} step count");
            }
            let (mk, order) = s.best();
            let got = json!({
                "evals": s.iter(), "gen": s.generation(), "T": s.stall(), "phase": s.phase().name(),
                "best": { "makespan": mk, "order": ids(order) }, "cur": ids(s.cur_order()), "mkSum": mk_sum,
            });
            let want = json!({
                "evals": r["evals"], "gen": r["gen"], "T": r["T"], "phase": r["phase"],
                "best": r["best"], "cur": r["cur"], "mkSum": r["mkSum"],
            });
            assert_eq!(got, want, "{label} {}", r["opts"]);
            // the best order is a placement order: airl replays it to the same makespan (JS buildRes)
            if let Ok(res) = airl(&p, order) {
                assert_eq!(res.makespan, mk, "{label}: airl replay");
            }
        }
    }
    assert_eq!(runs, 110, "golden runs");
    assert!(steps > 4000, "traced steps {steps}");
}
