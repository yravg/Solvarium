# Engine Benchmark Tab & Headless Harness (Item 131)

Reproducible performance benchmark suite for the Solvarium scheduling engine, available both as a dedicated in-app **Benchmark** tab (`#tab=benchmark`, permanent screen `F212`) and as a headless CLI harness (`npm run bench`).

## Suites Covered

| Suite ID | Name | Fixtures | Engine Entrypoint |
|---|---|---|---|
| `cpm` | CPM Forward/Backward Pass | `cpm-100.json`, `cpm-500.json`, `cpm-2000.json` | `solveCPM()` |
| `levelling` | Resource Levelling | `level-60.json`, `level-200.json` | `makeOrder()` + `airl()` |
| `xer` | XER/P6 Import Parse | `sample-100.xer`, `sample-500.xer` | `xerToProject()` |

All fixtures live in `app/bench/fixtures/` and are generated deterministically from seeded PRNGs (`mulberry32`). No proprietary or client schedule files are used.

## Reproducing Headless Benchmarks

Use Node 24 (matches `.nvmrc` and CI):

```bash
cd app
nvm use
npm run bench
```

### CLI Options

```bash
# Run all 3 suites with 5 timed iterations + 1 warmup (default)
npm run bench

# Run a single suite (cpm, levelling, or xer)
node scripts/bench-engine.mjs --suite cpm --runs 10 --warmup 2

# Gate against committed baseline (exits 1 if any case exceeds maxFactor)
npm run bench:engine:gate

# Save full JSON report
node scripts/bench-engine.mjs --runs 5 --json /tmp/bench-report.json

# Regenerate committed fixtures and refresh baseline JSON
node scripts/bench-engine.mjs --gen-fixtures --write-baseline --runs 7 --warmup 2
```

## Committed Baseline (`app/bench/baseline.json`)

The committed baseline records median/p95 timings, throughput (`act/s` or `KB/s`), output digests (makespan, critical count, parsed activity count), environment metadata, and regression tolerances:

- `warnFactor`: `1.25` (flags `WARN` when median exceeds 1.25× baseline)
- `maxFactor`: `3.0` (fails `--gate` when median exceeds 3.0× baseline)
- `minFloorMs`: `0.5` ms (prevents sub-millisecond timer jitter from causing false positives)

## Using the In-App Benchmark Tab (`F212`)

1. Open **Analyse › Benchmark** from the header ribbon, press `G` then `X`, navigate directly to `#tab=benchmark`, or open as a floating workspace window via `#tab=gantt&r=F212`.
2. Choose the iteration count (`1`, `3`, or `5`) and click **Run all suites** (or run any single suite card).
3. Inspect median/p95 timings, throughput, proportional bars, and baseline delta badges (`PASS` / `WARN` / `FAIL`).
4. Export results via **Copy Markdown** or **Export JSON**.

## Verification Suites

```bash
cd app
npm run test:unit        # Unit + CLI + wiring checks (scripts/test-benchmark.mjs)
npm run test:browser     # Playwright E2E check of #tab=benchmark and #tab=gantt&r=F212 (scripts/test-benchmark-ui.mjs)
```
