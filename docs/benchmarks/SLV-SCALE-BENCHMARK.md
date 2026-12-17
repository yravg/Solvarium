# `.slv` (`SLV1`) & `ScaleArena` 1k / 10k / 35k Enterprise Scale Benchmark

- **Date:** 2026-12-17
- **Toolchain:** Rust `1.99.1` (`wasm32-unknown-unknown` release, `wasm-bindgen 0.2.130`), Node `v24.24.0`
- **Command:** `cd app && node scripts/bench-slv-scale.mjs` (backed by `app/src/engine/slvBench.js` `runSlvScaleBench()` and `engine-rs/crates/solvarium-p6-cpm/src/scale_arena.rs`)
- **Seed:** `42` (deterministic `Mulberry32` multi-calendar, multi-WBS, multi-resource DAG)

## Measured Results

| Scale | Activities | Relationships | Rust WASM CPM (`ScaleArena`) | JS Oracle CPM | Budget (`WASM CPM`) | `.slv` (`SLV1`) Encode + Decode RT | `.slv` Size | Exact Checksum Match | FNV-1a 64-bit Checksum |
|---|---:|---:|---:|---:|---:|---:|---:|---|---|
| **1k** | 1,000 | 1,634 | **2.56 ms** | 3.48 ms | — | 44.10 ms | 33.1 KB | `true` | `12152129385817412085` |
| **10k** | 10,000 | 16,397 | **7.63 ms** | 13.31 ms | `< 150 ms` (**PASS**) | 136.67 ms | 303.9 KB | `true` | `18279992919733673342` |
| **35k** | 35,000 | 57,468 | **21.42 ms** | 25.80 ms | `< 600 ms` (**PASS**) | 476.99 ms | 1,052.8 KB | `true` | `7783688637510289625` |

## Integration Hook for `F212` (`Engine Benchmark`)

`app/src/engine/slvBench.js` exports `runSlvScaleBench({ sizes, seed, wasm })` cleanly without touching `F212Window.jsx` (owned by PR `#73`), allowing `F212Window.jsx` to mount the 1k/10k/35k scale comparison cards directly after PR `#73` lands.
