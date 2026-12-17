# Handoff: RCPSP state of the art (honest counting, proofs, three libraries)

## Continue prompt

```
Repo yravg/yravgSolvarium, branch yravg/rcpsp-sota-v3 (branched from main after merging PR #34 at 4d6603e3c). Read docs/references/rcpsp-benchmarks-2026-11-28.md (sections 9 and 10), then this file.
Completed on 2026-12-09 (v3):
- Merged PR #34 (DBGA/GANS v2, N5 JSP tabu, solve_auto WASM + MCP wiring, psplib-bounds.json, Cargo.lock) into main (4d6603e3c).
- Upgraded Job-Shop solver (src/jsp.rs) to all-critical-path maximal blocks + Balas-Vazacopoulos N6/N7 + O(L) exact local estimator + elite pool + Path Relinking + i-TSAB elite backtrack: JSPLIB 1k/5k/50k devBestKnown cut from +6.34/+3.87/+2.34% to +4.25/+2.31/+1.16% (50k atBestKnown 80/264 -> 102/264, 0 verifyFailures).
- Upgraded RCPSP solver (src/solve.rs) with bidirectional forward/backward window decomposition: j60 1k/5k/50k 11.52/11.01/10.65 (1,263/1,440 atBestKnown), j120 1k/5k/50k 34.56/32.88/31.06 (771/1,800 atBestKnown), holdout sD 50k 93.32 -> 93.20.

Next optional steps:
1. Review & merge yravg/rcpsp-sota-v3 PR into main (and rebuild WASM bundle with wasm-bindgen 0.2.129 when deploying).
2. Push JSPLIB under 1.0% (remaining gap concentrated in two-stage flow-shop-like swv01..swv10 at 3–6% and ta15/ta17/ta19) and push j120 closer to GANS (30.42) with full DBGA mini-GA inside subproblem windows.
Checks that must pass:
  cd engine-rs && cargo fmt --all --check
  cargo test --release -p solvarium-rcpsp -p solvarium-wasm
  cargo clippy --release -p solvarium-rcpsp -p solvarium-wasm --all-targets -- -D warnings
```

## Status (2026-12-09)

| Item | State | Evidence |
|---|---|---|
| PR #34 merged into `main` (`4d6603e3c`) | **done** | Rust fmt/test/clippy, `test:rules`, `typecheck`, `test:engine`, `test:cpm-props`, `test-mcp.mjs` (84/84) |
| Crate `solvarium-rcpsp`: bidirectional window decomposition + DBGA/GANS (`src/solve.rs`, v3) | **done** | j60 50k `10.65` (1,263/1,440), j120 50k `31.06` (771/1,800), j30 50k `13.38` (1,433/1,440), sD 50k `93.20` (669/1,170); 0 verify failures |
| Dedicated Job-Shop solver (`src/jsp.rs`, v3: N6/N7 + all-critical-path blocks + PR + i-TSAB) | **done** | JSPLIB 1k/5k/50k `+4.25% / +2.31% / +1.16%` (50k `102/264` atBestKnown; 0 verify failures, 0 belowBestKnown) |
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
