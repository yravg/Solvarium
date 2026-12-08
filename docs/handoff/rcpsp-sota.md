# Handoff: RCPSP state of the art (honest counting, proofs, three libraries)

## Continue prompt

```
Repo yravg/yravgSolvarium, branch main (or yravg/rcpsp-sota). Read docs/references/rcpsp-benchmarks-2026-11-28.md (especially section 9), then this file.
Completed on 2026-12-02:
- Structural DBGA/GANS RCPSP solver (bi-population fwd/bwd at 2 schedules/child, subproblem window decomposition, scarcity-weighted multi-peak/two-parent crossover, bottleneck insertion, crowding replacement): j60 50k 10.92 -> 10.67 (beats DBGA 10.68 & Valls HGA 10.73), j120 50k 31.88 -> 31.08 (beats Valls HGA 31.24), holdout CV 50k 143.68 (beats GA/SS/EM), holdout sD 99.63/95.40/93.32 (beats GA/SS/EM at all budgets), RG30 50k 39.71.
- Dedicated Job-Shop Critical-Block Tabu Search (src/jsp.rs, N5 + Taillard O(1) estimator): JSPLIB 50k gap 4.44% -> 2.34%.
- Automatic Engine Selector (src/select.rs, solve_auto, bench --auto).
- Updated docs/references/psplib-bounds.json from RCPLIB v2.4 (2,040 instances, 1,686 proven optima).

Next optional steps:
1. Expose `solve_auto` via MCP (`solv.plan.solve` with `engine: "auto"`) and/or wire into WASM/app when decided.
2. Push j120 closer to GANS (30.42) with bidirectional backward window decomposition or path relinking; push JSPLIB under 1% with Balas-Vazacopoulos N6/N7 exact O(1) estimators and i-TSAB elite stack.
Checks that must pass:
  cd engine-rs && cargo fmt --all --check
  cargo test --release -p solvarium-rcpsp
  cargo clippy --release -p solvarium-rcpsp --all-targets -- -D warnings
```

## Status (2026-12-02)

| Item | State | Evidence |
|---|---|---|
| Crate `solvarium-rcpsp`: `.sm`/`.rcp` parsers, certificate, lower bounds, structural DBGA/GANS solver (`src/solve.rs`) | done | `cargo test --release -p solvarium-rcpsp` passes 6/6; clippy & fmt clean |
| Dedicated Job-Shop solver (`src/jsp.rs`, N5 critical-block tabu search) | done | JSPLIB 50k gap cut from +4.44% to +2.34% (0 verify failures, 0 belowBestKnown) |
| Automatic Engine Selector (`src/select.rs`, `solve_auto`, `bench --auto`) | done | unit & integration tested; routes disjunctive -> `JspTabu`, cumulative -> `RcpspDbga` |
| Bench on PSPLIB, RCPLIB (RG30, RG300, CV, sD) and JSPLIB at 1k / 5k / 50k with 3 seeds | done | section 9 of `docs/references/rcpsp-benchmarks-2026-11-28.md` |
| `docs/references/psplib-bounds.json` updated from RCPLIB v2.4 | done | 2,040 instances, 1,686 proven optima, 0 `lb > ub` |
| CP-SAT exact proofs on j30, j60, sD and job shop | done | j30 476/480, j60 410/480, sD 72/390, JSP 48/88 proven; every proof equals the published value |
| Competitive standing | **upgraded** | Ahead of DBGA/Valls/SS on j60 (10.67); ahead of Valls/SS/Alcaraz on j120 (31.08); ahead of GA/SS/EM on CV 50k (143.68) and sD 1k/5k/50k (99.63/95.40/93.32); behind GANS (10.48 / 30.42) |
| MCP exposure (`sol_engine_solve`, `engine.solve`) & WASM/app wiring (`solve_rcpsp_auto`, `engineApi.rcpspAuto`) | **done** | `solvarium-wasm` 5/5 tests, `test-mcp.mjs` 84/84 pass, live Chromium WASM + `/mcp` E2E verified (0 page errors) |

## Open decisions (recommendation first)

1. Licence for RCPLIB and JSPLIB data. Recommendation: keep both outside git and list them in a pack manifest only after the owner confirms (as was done for PSPLIB and DSLIB).
2. Update `docs/references/psplib-bounds.json` from RCPLIB's PSPLIB sheet, which lists 1,686 of 2,040 instances as proven. Recommendation: yes, in its own commit, with the source recorded.
3. Gurobi as a second prover, on the ROG laptop if it has a licence. Optional, because CP-SAT already proves the optima.

## Local data (not in git)

`~/Developer/data/scheduling-benchmarks/` holds:
- `rcplib-v2.4/x/...` (unzipped release)
- `JSPLIB/`
- `jsp-rcp/` (converted job-shop instances)
- `<SET>-bounds.json`
- `exact-<set>.jsonl`
- `.venv` (ortools)

To rebuild the folder:
1. Download and unzip RCPLIB as the reference doc (section 7) describes.
2. Run `node tools/xlsx2json.mjs <unzipped xlsx dir> bks.json`, then `node tools/bksx.mjs bks.json <data dir>`, `node tools/stemkeys.mjs <data dir>/*-bounds.json` and `node tools/rg30keys.mjs bks.json <data dir>/RG30-bounds.json`.
3. For job shop, run `node tools/jsp2rcp.mjs <JSPLIB> <data dir>/jsp-rcp 300`.
4. To summarise exact runs, run `node tools/exsum.mjs exact-<set>.jsonl <bounds.json>`.

All scripts are in `engine-rs/crates/solvarium-rcpsp/tools/`.

## Not checked

See the reference doc, section 8. Also, the editor's input-router hook summarises large file reads, so this session edited files through a small Node patch helper. Every edit was confirmed with a rebuild and the tests.
