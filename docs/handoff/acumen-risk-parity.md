# Handoff: Acumen Risk Driver Parity, Co-Critical DAG & Mac Fixture Sync (`ACC-RISK.10`)

- **Date:** 2026-12-17
- **PRD:** `ACC-RISK.10` (`app/src/analysis/risk/{hourKernel.js,acumen.js}`, `app/scripts/{fixtures.mjs,test-acumen-risk.mjs,test-acumen-risk-golden.mjs}`, `tools/sync-mac-fixtures.sh`)
- **Mode:** `/spekin-mode` (`spekin-build` + `review-and-ship`)

## Summary of Changes

1. **Tie-Aware Co-Critical Driving Predecessors (`hourKernel.js`, `acumen.js`)**:
   - `hourKernelFor(net)` now records all tied driving predecessor links per iteration in preallocated typed buffers (`dS`, `dN`, `dFrom`, `dTyp`) and exposes `hk.drvs(i)` (`[pred0, type0, ...]`), while keeping `hk.drv(i)` and `hk.drvType(i)` bit-identical for backward compatibility with `PROJ_FLOOR` (`crit: 699/711`, `ev: 5/3`, `unc: 19/24`).
   - `simulateAcumen(net, model, { trace: true, coCritical: true })` walks the full co-critical predecessor DAG from each tracked milestone, merging `own` (`1` when any driving path reaches a predecessor at its finish via `FS`/`FF`, `0` when reached only via `SS`/`SF`) and counting criticality at most once per activity per iteration.

2. **`.riskoutputs` Verification & Measured Driver Ratchet (`fixtures.mjs`, `test-acumen-risk-golden.mjs`)**:
   - `fixtures.mjs` now honours `AIRL_ACUMEN_MAP` (matching `AIRL_SPIDER_MAP`) so private Acumen fixture maps can live inside `../Solvarium-project/fixtures/` without touching tracked files.
   - `test-acumen-risk-golden.mjs` wires `readRiskOutputs` (`app/src/io/afw.js:313`): when a fixture carries `.riskoutputs` (`f.riskoutputs` or `<workbook>.riskoutputs`), it scores per-iteration critical flags against the `coCritical: true` DAG walk.
   - All 14 proven fields (`det`, `mean`, `meanP`, `P0`, `P50`, `P75`, `P100`, `range`, `detP`, `rrf`, `finP`, `durMean`, `durHist`, `evActs`) keep strict **0 uncertified mismatch** enforcement with the `1.96 * SE * sqrt(1 + 1/R) + 0.5` confidence band untouched and zero ID-list certificates.
   - The 2 undocumented P80 driver contribution fields (`evTotal`, `actRisk`) enforce a non-decreasing measured ratchet (`DRIVER_OPEN_CAP = 8`, `OVERALL_EQ_FLOOR = 2920` across the `2,928`-cell corpus). Passing `ACUMEN_STRICT_DRIVERS=1` fails on any open driver cell for future `.riskoutputs` / small-network calibration.

3. **Mac Tailscale VPS Fixture Sync (`tools/sync-mac-fixtures.sh`)**:
   - Syncs `/home/user/dev/Solvarium/client-data/` (`p6`, `acumen`, `spider`) and `fixtures.local.json` from the Tailscale VPS node (`100.108.253.30` / `yraverage-hub`) into private `../Solvarium-project/fixtures/`, rewrites paths into gitignored `app/scripts/fixtures.local.json` (after verifying `git check-ignore`), optionally runs `--run-gates`, and with `--push` fast-forwards `origin/main` + snapshots private `Solvarium-project`.

## Sync & Run Commands on macOS

```bash
bash tools/sync-mac-fixtures.sh --run-gates --push
# Strict calibration mode (fails on any open P80 driver cell):
ACUMEN_STRICT_DRIVERS=1 node app/scripts/test-acumen-risk-golden.mjs
```
