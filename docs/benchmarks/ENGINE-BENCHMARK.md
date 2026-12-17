# Engine Benchmark Tab & Headless Harness (`F212`, `SLV-36`..`SLV-38`)

Reproducible performance and parity benchmark suite for the Solvarium scheduling engine, available both as a dedicated in-app **Benchmark** tab (`#tab=benchmark`, permanent screen `F212`) and as a headless CLI harness (`npm run bench`).

## Suites Covered (6 Suites · 17 Cases)

| Suite ID | Name | Fixtures / Inputs | Engine Entrypoint | Hard Budget / Parity |
|---|---|---|---|---|
| `cpm` | CPM Forward/Backward Pass | `cpm-100.json`, `cpm-500.json`, `cpm-2000.json` | `solveCPM()` | Baseline regression gate (`maxFactor: 3.0x`) |
| `levelling` | Resource Levelling | `level-60.json`, `level-200.json` | `makeOrder()` + `airl()` | Baseline regression gate (`maxFactor: 3.0x`) |
| `xer` | XER/P6 Import Parse | `sample-100.xer`, `sample-500.xer` | `xerToProject()` | Baseline regression gate (`maxFactor: 3.0x`) |
| `slv-scale` | Rust ScaleArena (`1k` / `10k` / `35k`) | Seeded Mulberry32 DAG (`seed=42`) | `runSlvScaleBench()` (`solvarium-p6-cpm` WASM vs JS oracle) | `10k < 150 ms`, `35k < 600 ms`, exact FNV-1a 64-bit checksum + SLV1 decode |
| `slv-codec` | SLV1 10-Domain Codec & SHA-256 | Rich 10-domain `SlvDocument` | `slvEncode()` + `slvValidate()` + `slvDecode()` | `>= 10` SHA-256 checksums verified + byte-identical re-encode |
| `slv-formats` | Multi-Format Round-Trip (6 Formats) | Rich `SlvDocument` + synthetic `.sprj` | `slvExportForeign()` / `slvImportForeign()` across `.slv`, `.sprj`, `.xer`, `p6xml`, `mspdi`, `json` | Exact activity count / byte-exact `.sprj` round-trip |

All fixtures are generated deterministically from seeded PRNGs (`mulberry32`) or synthetic in-memory builders. No proprietary or client schedule files are used.

## Reproducing Headless Benchmarks

Use Node 24 (matches `.nvmrc` and CI) and build the Rust WASM package first to include the `slv-*` suites:

```bash
cd app
nvm use
node scripts/build-engine-wasm.mjs
npm run bench
```

### CLI Options

```bash
# Run all 6 suites (17 cases) with 5 timed iterations + 1 warmup (default)
npm run bench

# Run a single suite (cpm, levelling, xer, slv-scale, slv-codec, or slv-formats)
node scripts/bench-engine.mjs --suite slv-scale --runs 3 --warmup 0

# Gate against committed baseline & hard SLV scale/parity budgets (exits 1 on regression or mismatch)
npm run bench:engine:gate

# Save full JSON report
node scripts/bench-engine.mjs --runs 5 --json /tmp/bench-report.json

# Regenerate committed fixtures and refresh baseline JSON
node scripts/bench-engine.mjs --gen-fixtures --write-baseline --runs 5 --warmup 1
```

## Committed Baseline (`app/bench/baseline.json`)

The committed baseline records median/p95 timings, throughput (`act/s` or `KB/s`), output digests (makespan, critical count, parsed activity count, FNV-1a checksums, SHA-256 counts), hard latency budgets (`budgetMs`), environment metadata, and regression tolerances:

- `warnFactor`: `1.25` (flags `WARN` when median exceeds 1.25× baseline)
- `maxFactor`: `3.0` (fails `--gate` when median exceeds 3.0× baseline)
- `minFloorMs`: `0.5` ms (prevents sub-millisecond timer jitter from causing false positives)
- **Hard SLV Scale & Parity Gates:** Any case with `parityOk === false` (checksum mismatch, SHA-256 failure, or round-trip loss) or `medianMs > budgetMs` (`10k > 150 ms`, `35k > 600 ms`) fails `--gate` unconditionally.

## Using the In-App Benchmark Tab (`F212`)

1. Open **Analyse › Benchmark** from the header ribbon, press `G` then `X`, navigate directly to `#tab=benchmark`, or open as a floating workspace window via `#tab=gantt&r=F212`.
2. Choose the iteration count (`1`, `3`, or `5`) and click **Run all suites** (or run any single suite card including **Rust ScaleArena (1k / 10k / 35k)**, **SLV1 10-Domain Codec & SHA-256**, or **Multi-Format Round-Trip (6 Formats)**).
3. Inspect the live 1k/10k/35k Rust WASM vs JS Oracle comparison panel (speedup, SLV1 RT, budget badges, and `PASS` checksum parity badges) and the full 17-case results table.
4. Export results via **Copy Markdown** or **Export JSON**.

## Verification Suites

```bash
cd app
npm run test:unit        # Unit + CLI + WASM SLV scale/codec/formats + wiring checks (scripts/test-benchmark.mjs)
npm run test:browser     # Playwright E2E check of #tab=benchmark and #tab=gantt&r=F212 (scripts/test-benchmark-ui.mjs)
```
