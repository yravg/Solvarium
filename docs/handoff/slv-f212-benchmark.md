# Handoff: Wave A-Bench — `F212` Live 1k/10k/35k Scale & `.slv` Multi-Format Rust Benchmarks

- **Status:** Complete & Verified
- **Date:** 2026-12-17
- **Branch:** `feat/slv-f212-scale-benchmark-ui`
- **PRD Rows Covered:** `SLV-36`, `SLV-37`, `SLV-38` (Canvas board `SLV-04-benchmark-corpus-f212.dc.html`)

## Continue Prompt

```text
Continue Wave A-Bench (`feat/slv-f212-scale-benchmark-ui`) in yravg/yravgSolvarium.
- Node: Node 24 (.nvmrc). Rust WASM: `cd app && node scripts/build-engine-wasm.mjs`.
- Read first:
  1. AGENTS.md
  2. docs/handoff/slv-f212-benchmark.md (this file)
  3. docs/benchmarks/ENGINE-BENCHMARK.md
  4. app/src/analysis/benchmark/slvBenchSuites.js
  5. app/src/workspace/windows/F212Window.jsx
- Verify:
  cd app && npm run test:rules && npm run typecheck && npm run test:design-tokens && npm run bench && npm run bench:engine:gate && node scripts/test-benchmark.mjs && npm run build && node scripts/test-benchmark-ui.mjs
```

## Status Table

| Area | Status | Files | Evidence |
|---|---|---|---|
| `.slv` Scale (`1k`/`10k`/`35k`), SLV1 10-domain Codec + SHA-256 & 6-Format Round-Trip Suites | Done | `app/src/analysis/benchmark/slvBenchSuites.js`, `app/src/analysis/benchmark/engineBench.js` | `runAllBenchSuites()` runs 6 suites / 17 cases; enforces `< 150 ms` (10k), `< 600 ms` (35k), exact FNV-1a checksum parity, SHA-256 verification, and 6-format round-trip (`.slv`, `.sprj`, `.xer`, `p6xml`, `mspdi`, `json`) |
| In-App `F212` Benchmark Tab (`#tab=benchmark` & `#tab=gantt&r=F212`) | Done | `app/src/workspace/windows/F212Window.jsx`, `app/src/workspace/windows/benchmarkTab.css`, `app/src/i18n/ws/benchmark.js` | 6 suite cards, live 1k/10k/35k Rust WASM vs JS Oracle comparison panel, budget & `PASS` checksum parity badges, Run All / per-suite / filter / Copy MD / Export JSON; `0` raw hex |
| Headless CLI Harness & Reproducible Baseline | Done | `app/scripts/bench-engine.mjs`, `app/bench/baseline.json`, `docs/benchmarks/ENGINE-BENCHMARK.md` | `npm run bench` & `npm run bench:engine:gate` pass `17/17` (`pass=17, warn=0, fail=0, skip=0`); gracefully skips WASM-only cases in JS-only CI jobs |
| Unit & Playwright Browser Verification | Done | `app/scripts/test-benchmark.mjs`, `app/scripts/test-benchmark-ui.mjs` | `test-benchmark.mjs` passes (WASM verified); `test-benchmark-ui.mjs` passes `60 checks` against built `dist/` at `1440×900` (`0` pageerrors, `0` console errors, `0` horizontal overflow) |

## Measured Benchmarks (Node `v24.24.0`, Rust WASM release, Apple M5 Pro)

| Suite | Case | Median (ms) | Budget / Parity |
|---|---|---:|---|
| `slv-scale` | Scale 1k (WASM vs JS) | `0.54 ms` | `PASS (EXACT)` |
| `slv-scale` | Scale 10k (WASM vs JS) | `5.89 ms` | `< 150 ms` · `PASS (EXACT)` |
| `slv-scale` | Scale 35k (WASM vs JS) | `19.81 ms` | `< 600 ms` · `PASS (EXACT)` |
| `slv-codec` | SLV1 10-domain encode/decode + SHA-256 | `1.33 ms` | `PASS (SHA-256)` |
| `slv-formats` | `.slv`, `.sprj`, `.xer`, `P6 XML`, `MSPDI XML`, `JSON` | `0.08`–`0.62 ms` | `6/6 PASS (EXACT)` |
