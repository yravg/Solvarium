# Handoff: Wave A — Rust `.slv` Universal Engine, Multi-Format In-Place Crates & 10k/35k Scale Benchmarks

- **Status:** Complete & Verified
- **Date:** 2026-12-17
- **Branch:** `feat/slv-wave-a-rust-engine`
- **PRD Rows Covered:** `SLV-01`..`SLV-05`, `SLV-12`, `SLV-30`..`SLV-38`

## Continue Prompt

```text
Continue `.slv` Universal Parity after Wave A (`feat/slv-wave-a-rust-engine`) in yravg/yravgSolvarium.
- Node: Node 24 (.nvmrc). Rust: 1.99.1 (engine-rs/).
- Read first:
  1. AGENTS.md
  2. docs/handoff/slv-wave-a.md (this file)
  3. docs/architecture/slv-universal-engine.md (Section 3.3 Full-Solvarium Domain Modules & Engine Adapters)
  4. docs/benchmarks/SLV-SCALE-BENCHMARK.md
- Next step: Wave B (wire `.slv` Open/Save/Import/Export into File menu, F12, F16; Conflict Policy modal; Undo Last Import; multi-sheet XLSX diff UI; multi-baseline export UI; permanent screen F213 Enterprise Dictionaries; 2nd editable Activities view + P6BP Table/Gantt; 4 P6 menubar items).
- Hook `runSlvScaleBench()` from `app/src/engine/slvBench.js` into `F212Window.jsx` once PR #73 merges.
```

## Delivered Modules (In-Place, Zero New Crates)

| Crate / Area | Files Added / Updated | Capability |
|---|---|---|
| `solvarium-core` | `slv_ir.rs`, `slv_domains.rs`, `source_envelope.rs`, `slv_codec.rs`, `shared_dicts.rs`, `slv_adapters.rs` | Canonical Spider-superset + P6/MSPDI `SlvProject` IR; 10 typed Full-Solvarium domain modules (`project`, `baselines`, `risk`, `optimization`, `forensics`, `generative`, `quality_and_field`, `views`, `extensions`, `dictionaries`); deterministic `SLV1` ZIP+JSON+SHA-256 codec; lossless `SourceEnvelope`; `schema 3` shared dictionaries with `where_used` & safe-delete guards; format/encoding auto-detection (`SLV-12`); engine projection adapters. |
| `solvarium-sprj` | `slv_bridge.rs` | Lossless `.sprj` <-> `SlvDocument` round-trip preserving raw binary tags & access metadata in `envelope/sprj_tags.bin`. |
| `solvarium-xer` | `slv_bridge.rs`, `merge_policy.rs`, `multi_baseline.rs` | Lossless `.xer`, P6 `.xml`, MSPDI `.xml`, `.mpp` probe, and multi-sheet `.xlsx` (`TASK`/`TASKPRED`/`TASKRSRC`/`SLV`) + field diff; `CreateNew`/`ReplaceExisting`/`MergeUpdate` with per-dictionary `keep`/`update`/`copy` + pre-import rollback snapshot; multi-baseline export in `.xer`/`p6xml`/`json`. |
| `solvarium-p6-cpm` | `spider_rules.rs`, `cost_rates.rs`, `scale_arena.rs` | Unified minute-level P6 + Spider CPM (`Productivity`, `Hammock`, `Switch`, `Trigger`, volume lags, ALAP, splits); unified leveling; 5-tier effective-dated `RSRCRATE` + EVM rollup; SoA/CSR `ScaleArena` + 1k/10k/35k fixture generator. |
| `solvarium-wasm` + JS | `solvarium-wasm/src/slv.rs`, `app/src/engine/engineApi.js`, `app/src/engine/slvBench.js` | Full `.slv` WASM boundary (`wasm-bindgen =0.2.130`), `?engine=js` oracle preserved, `runSlvScaleBench()` exported for `F212Window.jsx`. |
| Tests & Docs | `app/scripts/test-p6-golden.mjs`, `app/scripts/test-slv-engine.mjs`, `app/scripts/bench-slv-scale.mjs`, `docs/architecture/slv-universal-engine.md`, `docs/benchmarks/SLV-SCALE-BENCHMARK.md` | `test-p6-golden.mjs` wired to Rust `solvarium-p6-cpm` (`--js` preserved); 38-check full-domain & multi-format `.slv` test suite; 1k/10k/35k scale benchmark gate. |
