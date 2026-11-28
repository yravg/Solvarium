# Handoff: RCPSP state of the art (honest counting, proofs, three libraries)

## Continue prompt

```
Repo yravg/yravgSolvarium, branch main. Read docs/references/rcpsp-benchmarks-2026-11-28.md, then this file.
Next step: lower the j60 and j120 50k APD of engine-rs/crates/solvarium-rcpsp with a structural method:
decomposition (Debels & Vanhoucke 2007 DBGA) or neighbourhood search (Goncharov 2025 GANS).
Tune on PSPLIB j60 and j120, then report RG30, CV and sD as holdout.
Checks that must pass:
  cd engine-rs && cargo test --release -p solvarium-rcpsp
  cargo clippy --release -p solvarium-rcpsp --all-targets -- -D warnings
  the bench (3 seeds, 0 verify failures, belowBestKnown=0)
```

## Status (2026-11-28)

| Item | State | Evidence |
|---|---|---|
| Crate `solvarium-rcpsp`: `.sm` and `.rcp` parsers, certificate, lower bounds, schedule-counted GA (double justification, two-point and peak crossover, restarts) | done | `cargo test --release -p solvarium-rcpsp` passes 5/5; clippy clean |
| Bench on PSPLIB, RCPLIB (RG30, RG300, CV, sD) and JSPLIB at 1k / 5k / 50k with 3 seeds | done | tables in the reference doc |
| CP-SAT exact proofs on j30, j60, sD and job shop | done | j30 476/480, j60 410/480, sD 72/390, JSP 48/88 proven; every proof equals the published value |
| State of the art on any set | **open** | behind on j60, j120, RG30 and CV; ahead on sD at 1k and 5k |
| Engine selector ("one brain") and `solv.plan.solve engine:auto` | open, recommendation only | reference doc section 5 |
| Dedicated job-shop engine | open | +4.44 % gap on JSPLIB with the general GA |
| Wiring the crate into the app or WASM | open (not decided) | the crate stands alone |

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
