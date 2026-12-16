# Handoff: `.slv` Universal Spider-Superset Engine & Global OpenXER Parity

> **Status:** Spekin Stage 1 (`spekin-spec` + `spekin-canvas`) Complete — Ready for Build Waves A–D
> **Date:** 2026-12-17
> **Branch:** `feat/slv-openxer-universal-spekin`
> **PRD:** [../requirements/slv-universal-parity.prd.md](../requirements/slv-universal-parity.prd.md) (`SLV-01`..`SLV-48`, 48 requirements)
> **Design Canvas:** [../design/slv-universal-parity-canvas/project/Main.dc.html](../design/slv-universal-parity-canvas/project/Main.dc.html) (5 boards, 13 states, 100% mapped)

---

## Continue Prompt

```text
Continue `.slv` Universal Spider-Superset Engine & Global OpenXER Parity in yravg/yravgSolvarium.
- Repo: yravg/yravgSolvarium (branch from origin/main after Stage 1 PR merges, or from feat/slv-openxer-universal-spekin).
- Node: Node 24 (.nvmrc). Rust: 1.99.1 (engine-rs/).
- Coordinate file claims first: `node tools/coord.mjs status` and `node tools/coord.mjs claim --as <you> ...`.
- Read first:
  1. AGENTS.md
  2. docs/architecture/slv-universal-engine.md (Glossary, Domain Model, SLV1 Container Spec, In-Place Rust Architecture)
  3. docs/plans/slv-universal-parity.plan.md (Engineering Decisions SD-1..SD-6 & Wave file ownership)
  4. docs/requirements/slv-universal-parity.prd.md (SLV-01..SLV-48)
  5. docs/design/slv-universal-parity-canvas/canvas-states.json (5 boards, 13 states)
- Next step: Start Wave A (Rust SLV1 codec/IR + SourceEnvelope in solvarium-core, lossless .sprj/.xer/P6XML/MSPDI/MPP/XLSX bridges in-place in solvarium-sprj & solvarium-xer, unified P6+Spider minute-level CPM + leveling + scale_arena in solvarium-p6-cpm, solvarium-wasm + engineApi.js door, test-p6-golden.mjs on Rust, 10k/35k scale benchmarks in F212).
- Permanent Screen IDs: F209–F211 exist on main; F212 is reserved for PR #73 (Engine Benchmark); register F213 (Enterprise Dictionaries) in Wave B and F214 (EPS & Multi-Project Workspace) in Wave C.
- Mandatory gates before PR:
  - Rust: `cargo fmt --check`, `cargo clippy --release --all-targets -- -D warnings`, `cargo test --release`
  - JS/TS: `npm run test:rules`, `npm run typecheck`, `npm run test:prd-record`, `npm run test:design-tokens`, `npm run test:registry`, `npm run test:engine-rs`, `npm run test:engine-wasm`, `npm run bench:engine:gate`, `npm run build`
```

---

## Status Table

| Stage / Wave | Scope | PRD IDs | Status | Evidence / Notes |
|---|---|---|---|---|
| **Stage 1: Spekin Spec + Canvas** | Architecture (`SLV1`), Plan, Roadmap, PRD (`SLV-01`..`SLV-48`), 5 real-chrome `/spec-to-canvas` boards (`SLV-01`..`SLV-05`), `canvas-states.json`, Portable Handoff | All 48 (`SLV-01`..`SLV-48`) | `done` | Zero runtime edits (`engine-rs/`, `app/src/`, `server/` untouched); all 5 Stage 1 gates passed (see below). |
| **Wave A: Rust `.slv` Engine & 10k/35k Benchmarks** | `solvarium-core` `SLV1` IR/codec/envelope; in-place `solvarium-sprj` & `solvarium-xer` bridges; unified P6+Spider `solvarium-p6-cpm` + `scale_arena`; `solvarium-wasm` + `engineApi.js`; `test-p6-golden.mjs` on Rust; 10k/35k fixtures in `F212` | `SLV-01`..`SLV-05`, `SLV-12`, `SLV-30`..`SLV-38` | `open` | Depends on PR `#73` (`F212`) for `F212Window.jsx` UI extension; Rust crate work can start immediately. |
| **Wave B: Interchange, `F213` Dictionaries & UI Polish** | `.slv` File/`F12`/`F16`, Conflict Policy modal (`PXO-03`), `Undo Last Import` (`PXO-04`), Multi-sheet XLSX diff (`PXO-06`), Multi-baseline export (`PXO-09`), `F213` Enterprise Dictionaries (`PXO-27/31/34`), 2nd editable Activities view + `P6BP` Table/Gantt (`PXO-52`), 4 P6 menubar loose ends | `SLV-06`..`SLV-11`, `SLV-13`..`SLV-19`, `SLV-26`..`SLV-28` | `open` | Registers permanent screen `F213` in `app/src/workspace/catalog.js` & `fid-lock.json`. |
| **Wave C: Shared Dictionaries (`PXO-08`) & EPS (`F214`, `PXO-59`)** | Shared Workspace Enterprise Dictionaries (`schema 3`) with Where-Used & migration; permanent screen `F214` EPS hierarchy editor & multi-project side-by-side editable Activities + external links | `SLV-20`..`SLV-25`, `SLV-29` | `open` | Registers permanent screen `F214` in `app/src/workspace/catalog.js` & `fid-lock.json`. |
| **Wave D: Universal CLI/MCP CRUD, `F206` Skills & Deploy** | Format-universal `solvarium-changes/1`, full OpenXER `COVERAGE.md` CRUD/analysis/export tools, clean-room `F206` skills, Spekin dual review, Tailscale desk deploy & Aside E2E | `SLV-39`..`SLV-48` | `open` | Closes 100% App-to-CLI/MCP coverage gate (`test:bridge-catalog`). |

---

## Exact Commands for Build Waves A–D

### Rebuild & Re-Lint Stage 1 Design Canvas
```bash
node docs/design/slv-universal-parity-canvas/build.mjs
node ~/.claude/plugins/marketplaces/yra-skills/spec-to-canvas/skills/spec-to-canvas/scripts/lint_boards.mjs \
  docs/design/slv-universal-parity-canvas/project \
  --manifest docs/design/slv-universal-parity-canvas/canvas-states.json
```

### Wave A Commands (Rust & Benchmarks)
```bash
cd engine-rs
cargo fmt --check
cargo clippy --release --all-targets -- -D warnings
cargo test --release
cd ../app
npm run test:engine-rs
npm run test:engine-wasm
npm run test:p6-golden
npm run bench:engine:gate
```

### Wave B & C Commands (UI, Registry, Dictionaries & EPS)
```bash
cd app
npm run test:rules
npm run typecheck
npm run test:design-tokens
npm run test:registry
npm run test:prd-record
npm run test:p6mode
npm run test:p6bp
npm run test:baselines
npm run build
```

### Wave D Commands (CLI/MCP Bridge, Skills & Licences)
```bash
cd app
npm run test:bridge
npm run test:bridge-catalog
npm run test:mcp
npm run test:licences
npm run test:fast
```

---

## Recorded Stage 1 Verification Gate Results (2026-12-17, Node v24.24.0)

| Gate | Result | Measured Output |
|---|---|---|
| `npm run test:rules` | `passed` | `26035 <= 26091` comment lines, `44 <= 44` analysis clocks, 0 engine/analysis violations |
| `npm run test:prd-record` | `passed` | `48` new `SLV-01`..`SLV-48` rows seeded; `1665` items across `90` areas; committed record valid |
| `npm run test:design-tokens` | `passed` | `0` legacy cream colours, `0` raw hex in `b1.css`, both ribbon modes styled |
| `npm run test:registry` | `passed` | `486` records OK (`192` done, `274` partial, `20` missing) |
| `lint_boards.mjs` | `passed` | `5/5` boards pass (`SLV-01`..`SLV-05`), `48` stories (`33` new, `15` partial), `13` states written to `canvas-states.json` |
| Runtime Scope Guard (`git diff --stat`) | `passed` | `0` edits to `engine-rs/`, `app/src/`, or `server/` |

### Not Run / Out of Scope in Stage 1
- `cargo test --release`, `npm run build`, and Playwright browser renders were intentionally not run because Stage 1 modifies documentation, PRD records, and static canvas files only (zero runtime code touched).
