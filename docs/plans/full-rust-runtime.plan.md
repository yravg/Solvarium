# Plan: Complete Full-Rust Runtime & Engine Migration (`RSF`)

- **Owner:** Enrico
- **Date:** 2026-12-16
- **Baseline Commit:** `3f2209ee1` (`origin/main`)
- **Roadmap:** [../roadmap/full-rust-runtime.md](../roadmap/full-rust-runtime.md)
- **PRD / Spec:** [../requirements/full-rust-runtime.prd.md](../requirements/full-rust-runtime.prd.md) (`RSF-01`..`RSF-32`)
- **Handoff:** [../handoff/full-rust-runtime.md](../handoff/full-rust-runtime.md)
- **Related Prior Plans:** [../roadmap/rust-server.md](../roadmap/rust-server.md), [../handoff/rust-server.md](../handoff/rust-server.md), [../roadmap/openxer-p6-parity.md](../roadmap/openxer-p6-parity.md)

---

## 1. Objective & UI/UX Preservation Contract

Owner request:
> *"And I want to make it more on Rust fully as well while maintaining the UI UX same"*

### Non-Negotiable UI/UX Preservation Contract
1. **React (`app/src/**`) stays the single UI/UX source of truth.** Per `yravgbuilder-rust` and the `RS-UI` decision (egui cancelled `2026-10-17`), the UI is never rewritten in Rust. All layout, design tokens, CSS, screens (`F01`–`F211`), shortcuts, dialogs, and visual polish remain 100% React + Vite (`app/dist`).
2. **Zero visual or behavioral drift.** Every Rust compute slice and server endpoint must match its JavaScript reference output field-for-field and byte/number-for-number on golden suites, parity gates, and live Playwright flows.
3. **JS oracle & fallback stay intact during transition.** `?engine=js` in the URL and `localStorage['airl.engine'] = 'js'` continue to select the JS reference engine, and any Rust refusal or missing WASM bundle automatically falls back to JS via `app/src/engine/engineApi.js`. Node `server/` and `deploy/serve.mjs` stay in the repo as fallback for one full release after production cut-over before any retirement.
4. **Pure-core rule (`yravgbuilder-rust`).** Only pure, deterministic, CPU-heavy, or cross-platform-consistent compute/parser/server logic moves to Rust. DOM rendering, React state glue, browser file pickers, and thin UI formatters stay in JS.
5. **In-Place Upgrade Principle (No Reinventing the Wheel).** Reuse, revamp, and upgrade our existing **18 crates** (`solvarium-sprj`, `solvarium-xer`, `solvarium-p6-cpm`, `solvarium-cpm`, `solvarium-core`, `solvarium-rcpsp`, `solvarium-opt`, `solvarium-airl`, `solvarium-fields`, `solvarium-fuse`, `solvarium-xlg`, `solvarium-field`, `solvarium-wasm`, `solvarium-server`, etc.) **in place** rather than creating parallel parsers or redundant crates. Upgrade `solvarium-sprj` (Spider Project `.sprj`), `solvarium-xer` (Primavera P6 `.xer`), and our existing Microsoft Project / XML (`.xml` / `.mspdi` / `.mpp` / P6 XML) parsers & writers in place to reach the exact same **OpenXER-grade lossless fidelity** (unknown tables/columns/tags/metadata preserved verbatim across round-trips, full fidelity for calendars/exceptions/shifts, WBS trees, resources/roles, 21-point curves, baselines, UDFs, financial periods, constraint types, and structured validation/repair diagnostics exposed through `solvarium-wasm`). Fold any missing scheduling, health, diff, global-change, or curve-spreading capabilities straight into the matching existing crate, and upgrade `solvarium-server` in place to serve both the API and `app/dist` static files (no second server binary).

---

## 2. Verified Full-Stack Rust Inventory (Commit `3f2209ee1`)

### 2.1 All 18 Crates Under `engine-rs/crates/`

`engine-rs/Cargo.toml` defines **17 workspace members** plus **1 excluded crate** (`solvarium-desktop`), totaling **18 crates**. Workspace lints enforce `unsafe_code = "forbid"` and clippy `deny` on `unwrap_used`, `expect_used`, `panic`, `dbg_macro`, and `todo` (Rust `1.99`, edition `2024`).

| # | Crate | Scope & Modules Ported Today | In `solvarium-wasm`? | Runtime Surface / Notes |
|---|---|---|---|---|
| 1 | `solvarium-core` | `Mulberry32` RNG (`rng.rs`), day-grid `Calendar` (`calendar.rs`) | Transitive | Shared engine core; golden-tested (`golden/cpm.json`, `airl.json`). |
| 2 | `solvarium-cpm` | Day-grid `solve_cpm`, `topo_order`, `find_cycle`, `Project::from_json` | **Yes** (`solve_cpm`) | Plain day-grid networks; progressed/P6 schedules use `solvarium-p6-cpm`. |
| 3 | `solvarium-p6-cpm` | Minute-level P6 `WorkCalendar` (overnight shifts, exceptions), full P6 CPM (Retained Logic / Progress Override / Actual Dates, Expected Finish, Suspend/Resume, 9 constraints + secondary, `TT_LOE`/`TT_WBS`, driving links, Multiple Float Paths), minute-level P6 resource leveling (`level_p6_resources`, `TT_Rsrc`, 21-point `spread_assignment`) | **Partial** (`solve_p6_cpm`, `level_p6_resources`) | `spread_assignment` (21-point curve spreading) is implemented in `level.rs` but not exported standalone to WASM. |
| 4 | `solvarium-xer` | Lossless Primavera P6 XER `parse_xer`, `serialize_xer`, `preserve_xer_roundtrip` (`XerDocument`, `XerTable`) | **Partial** (`preserve_xer_tables`) | `parse_xer` & `serialize_xer` already exist in Rust but are not yet exposed in `solvarium-wasm` or wired to `app/src/io/xer.js`. |
| 5 | `solvarium-airl` | Serial placement `airl`, `make_order` (`LST`/`LFT`/`SLK`/`ES`/`MTS`/`RND`), V8 `timsort` | **Indirect only** | Linked via `solvarium-opt`; `airl` & `make_order` are **not** exported directly to WASM, so `engineApi.wasmOptimizer` still replays `best.res` in JS `airl`. |
| 6 | `solvarium-opt` | `compute_costs`, `score_of`, `drag_table`, memetic `Search` | **Partial** (`SearchRun`) | `compute_costs` and `drag_table` are golden-tested in Rust (`golden/opt.json`) but **not** yet exported in `solvarium-wasm`. |
| 7 | `solvarium-fields` | Spider activity fields: `attrs`, `floats` (`FloatCal`), `assign`, `cost` + `formula`, `finance` (NPV/IRR/MIRR/payback), `eva`, `risk` | **Yes** (7 exports) | `fields_attrs`, `FloatCals`, `fields_assign`, `fields_cost`, `fields_finance`, `fields_eva`, `fields_risk`. |
| 8 | `solvarium-fuse` | Acumen Fuse formula language (`formula.rs`), filters, `eval_metric`, `band_of` | **Yes** (`fuse_metrics`) | Covers built-in Schedule Quality & DCMA-14 Fuse metrics; golden-tested (`golden/fuse.json`). |
| 9 | `solvarium-xlg` | Excel Gantt Studio cores: `sequence`, `names`, `ntp`, `tracks`, `dsv_*` (7 mods), `cd`, `contract`, `rates`, `rules`, `rules_apply`, `std_*` (6 mods), `field_time`, `field_issue`, `hlv_*` (5 mods), `plv_*` (5 mods), `book`, `vessels`, `weather` | **Partial** (`xlg`, `xlg_tracks`) | `xlg()` currently dispatches only `sequenceCheck`, `remapNames`, `evalNtp`, and `dsv`; **11 families** (`cd`, `contract`, `rates`, `rules`, `rules_apply`, `std_*`, `hlv_*`, `plv_*`, `book`, `vessels`, `weather`) are golden-tested in Rust but not yet exposed via WASM. |
| 10 | `solvarium-rcpsp` | Single-mode RCPSP (`Solver` DBGA, `solve_jsp` tabu, `bounds`, `verify`, `solve_auto`, `.sm`/`.rcp` parsers) | **Yes** (`solve_rcpsp_auto`) | Runs disjunctive & cumulative RCPSP auto-selection with independent verifier. |
| 11 | `solvarium-wasm` | `wasm-bindgen =0.2.130` browser bridge (`cdylib` + `rlib`), 14 exported items (12 functions + 2 structs: `FloatCals`, `SearchRun`) | *Self* | Built via `app/scripts/build-engine-wasm.mjs` into gitignored `app/src/engine/wasm/pkg/`. |
| 12 | `solvarium-field` | Field report cores: `util`, `downtime`, `gates`, `ocr` (`inkOf`, `ocrPlan`) | **No** | Golden-tested (`golden/xlg-field.json`); not yet in `solvarium-wasm/Cargo.toml`. |
| 13 | `solvarium-sprj` | Spider `.sprj` binary reader (tables 142 access rights & 143 users, redacted `Secret`, `check_password`) | **No** | Library/CLI only; binary reader verified on 353 real files. |
| 14 | `solvarium-rule-priority` | `PLG-062` standalone `wasm32` plugin (`workFirst` priority rule, scalar ABI, no imports) | Standalone `.wasm` | Fuel-metered by `app/src/plugins/wasmRule.js` (`app/scripts/plg-fixtures/rule-priority.wasm`). |
| 15 | `solvarium-cli` | CLI binary: `solvarium rng`, `solvarium check cpm`, `solvarium check floats` | CLI binary | Used by independent verification gate `npm run test:rust-check`. |
| 16 | `solvarium-cli-pty` | Native PTY manager for Home CLI Terminal Studio (`claude`/`codex`/`gemini`/`opencode`, `portable-pty`, 512 KB scrollback ring, env key stripping) | Native binary/lib | Local desktop/host interactive terminal runtime. |
| 17 | `solvarium-server` | Native Rust API server (`solvarium-server`) + MCP/Bridge binary (`solvarium-bridge`), SQLite + PostgreSQL (`db.rs`), **226 of 228** `NODE_ROUTES` ported | Server binaries | Only **2** routes remain `None`/501 (`POST /api/community/sync`, `POST /api/community/release-notes/sync`). Does **not** yet serve `app/dist` static files, `.br`/`.gz`, SPA routing, CSP headers, or `/api/desktop/update`. |
| 18 | `solvarium-desktop` | Excluded from workspace; Tauri 2 shell (`com.solvarium.desktop`) wrapping `app/dist` | Desktop shell | Currently spawns an ~88 MB Node 24 SEA sidecar (`sidecar/server.mjs` -> `deploy/serve.mjs` + `sidecar/update.mjs`) named `solvarium-server`. |

---

### 2.2 Verified API Server & Static/Desktop Runtime Audit

| Layer | Current State (Verified) | Exact Gap to Full-Rust Runtime |
|---|---|---|
| **Hosted API (`solvarium-server` vs `server/`)** | `routes.rs` declares `NODE_ROUTES: [_; 228]`. **226/228** routes are ported (slices 0–14 + People/SharedAccess/Feedback). Live PostgreSQL gate (`test-server-rs-pg.mjs` 9/9 PASS) and Bridge gate (`test-bridge-rs.mjs` 21/21 PASS) already landed. *(Note: earlier `docs/handoff/rust-server.md` tracked 202/204 before 24 People/SharedAccess/Feedback routes were added and ported.)* | Only **2 routes** remain `None` (501): `POST /api/community/sync` and `POST /api/community/release-notes/sync`, which read `RELEASES` from `app/src/workspace/logic/whatsNew.js`. Closing them via `gen-server-rs-data.mjs` (`releases.json`) brings parity to **228/228** (`SERVER_RS_STRICT=1`, 0 GAP, 0 FAIL). |
| **Static Web Server (`deploy/serve.mjs`)** | Node `node:http` server (323 LOC) serves `app/dist` with `.br`/`.gz` precompressed negotiation, on-the-fly gzip fallback, immutable `/assets/*` cache headers, weak `ETag` + `304`, SPA fallback to `index.html`, `/healthz`, per-path CSP (`contentSecurityPolicy`, `FRAME_PAGE_CSP`, `GRIDCRAFT_CSP`, `SKILL_WORKER_CSP`, `IFC_WORKER_CSP`, `OCR_WORKER_CSP`), plus local planner middlewares (`modelsetup.mjs`, `storagetargets.mjs`, `webviewer.mjs`, `library.mjs`, `mcpserver.mjs`). | `solvarium-server` has no static file server, no `.br`/`.gz` asset negotiation, no SPA fallback, and no per-path HTML/worker CSP matching `deploy/serve.mjs` (including `'wasm-unsafe-eval'` for the WASM engine & workers). |
| **Tauri Desktop Sidecar (`solvarium-desktop/sidecar/`)** | `src/main.rs` spawns `solvarium-server` (currently a ~88 MB Node 24 SEA wrapping `deploy/serve.mjs` + `sidecar/update.mjs` Ed25519 signed updater on `/api/desktop/update`), binding loopback `127.0.0.1:<port>` with DNS-rebinding `Host` check and stdin-close auto-exit. | Replace the ~88 MB Node SEA sidecar with the native Rust `solvarium-server` binary (~15–20 MB) in `--desktop-sidecar` / `SCHEDMATE_DIST_DIR` mode (loopback-only guard, Host header check, stdin-EOF exit, `library.json` folder library, local planner JSON endpoints, and Ed25519 updater via `ed25519-dalek` + `outbound.rs`). |

---

### 2.3 Remaining JS-Only Compute, Parsers & Hot Paths Audit (`app/src/**`)

| Area | JS Source (LOC) | Current Rust Status | Target Wave & Decision |
|---|---|---|---|
| **XER Full Parse, Export & Diagnostics** | `io/xer.js` (1,276), `io/xerExport.js` (151) | `solvarium-xer` already implements `parse_xer`, `serialize_xer`, `preserve_xer_roundtrip`; only `preserve_xer_tables` is in WASM. | **Wave 2 (Upgrade in place -> `solvarium-xer`):** Expose full `parse_xer_tables`, `serialize_xer_tables`, and structured validation/repair diagnostics in `solvarium-wasm` so 10k–100k row `.xer` files parse/validate off the main thread with full OpenXER lossless fidelity. |
| **Spider `.sprj` Full Lossless Parser & Writer** | `io/sprj.js` (581), `io/sprjWrite.js` (380) | `solvarium-sprj` already decodes binary `.sprj` framing + tables 142/143 (`read_access`), verified on 353 real files, not yet in WASM. | **Wave 2 (Upgrade in place -> `solvarium-sprj`):** Revamp `solvarium-sprj` in place from access-only to full OpenXER-grade lossless `.sprj` parse/write (all schedule tables, calendars/exceptions/shifts, WBS/OBS trees, resources/roles/teams, baselines, UDFs, financial periods, constraints, unknown tables/tags preserved verbatim + structured validation/repair diagnostics) and expose via `solvarium-wasm`. |
| **Microsoft Project & P6 XML Interchange** | `io/mspxml.js` (339), `io/mpp.js` (88), `io/p6xml.js` (176), `io/p6xmlWrite.js` (97) | JS only (`mspxml.js`, `p6xml.js`, `p6xmlWrite.js`; `mpp.js` reads/bridges MSP binary/XML). | **Wave 2 (Upgrade in place -> `solvarium-xer` interchange module):** Fold lossless P6 XML (`APIBusinessObjects`) and MSPDI / Microsoft Project XML (`.xml` / `.mspdi`, plus `.mpp` metadata/bridge) parse/serialize + unknown-element/field preservation + validation/repair diagnostics into `solvarium-xer` (no new redundant crate) and expose via `solvarium-wasm` with `?engine=js` oracle parity. |
| **DCMA-14 Check Schedule** | `analysis/quality/schedule.js` (141) | `solvarium-fuse` handles Fuse metrics; `checkSchedule` (14-point health check + activity filter lists) runs in JS. | **Wave 2 (Fold into `solvarium-fuse`):** Port deterministic `check_schedule` core into existing `solvarium-fuse` and expose via `solvarium-wasm` with golden parity. |
| **Baseline Comparison & Diff** | `analysis/baselines/baselines.js` (267), `analysis/forensics/diff.js` | JS only. | **Wave 2 (Fold into `solvarium-p6-cpm`):** Port pure baseline variance & schedule diff engine (date/duration/cost/float/logic deltas) into existing `solvarium-p6-cpm` + WASM for instant 10k-activity comparisons. |
| **Global Change Evaluator** | `analysis/globalChange/globalChange.js` (420) | JS only (`If All/Any -> Then/Else` AST + dry-run diff). | **Wave 2 (Fold into `solvarium-p6-cpm`):** Port pure AST evaluator + dry-run patch generator into existing `solvarium-p6-cpm` + WASM; thin JS applier commits patches & Undo stack. |
| **21-Point Resource Curve & S-Curve Spreading** | `workspace/logic/curves.js` (76), `workspace/p6bp/` usage aggregations | `solvarium-p6-cpm::level::spread_assignment` already exists in Rust; not exported standalone to WASM. | **Wave 2 (Export from `solvarium-p6-cpm`):** Export `spread_resource_curves` / period bucketing in `solvarium-wasm` so `F210`, `P6BP` Usage Profile/Spreadsheet, and S-curve charts compute in Rust. |
| **AIRL Replay, Costs & Drag Table** | `engine/engine.js` (`airl`, `makeOrder`, `computeCosts`, `computeDragTable`) | Already golden-tested in `solvarium-airl` & `solvarium-opt`; **not** exported in `solvarium-wasm`. | **Wave 2 (Export from `solvarium-airl` & `solvarium-opt`):** Export `solve_airl`, `compute_costs`, and `compute_drag_table` in `solvarium-wasm` so `wasmOptimizer` and Drag analysis stop falling back to JS. |
| **Already-Ported Crates Missing WASM Wiring** | `analysis/xlg/{cd*,contract*,rate*,rules*,std*,hlv*,plv*,xlgBook,field*}.js` | Already golden-tested in `solvarium-xlg` (11 families) & `solvarium-field` (`util`/`downtime`/`gates`/`ocr`). | **Wave 2 (Wire existing crates):** Add `solvarium-field` to `solvarium-wasm` and expose the remaining `solvarium-xlg` dispatchers through `xlg(name, json)` + `engineApi`. |
| **Monte Carlo Risk Simulation** | `analysis/risk/mc.js` (772), `mc.worker.js` | `solvarium-fields::risk` computes post-run stats; sampling loop runs in JS `mc.worker.js`. | **Wave 2 (Optional/Stretch -> `solvarium-fields`):** Evaluate hot-path profiling first; `cpmKernel.js` / `hourKernel.js` iteration loop folds into `solvarium-fields` if profiled >250 ms on 1,000 iterations. |
| **Gantt Bar/Link Geometry & Row Expansion** | `analysis/gantt/expandRows.js` (106), `groupSort.js` (88), `linkPath.js` (41) | JS only. | **Stay JS (unless profiled):** Small, fast per-frame viewport helpers tightly coupled to React virtualized rows; per `yravgbuilder-rust`, do not port fast UI glue unless profiling proves >16 ms frame jank on 50k rows. |
| **XLSX / PDF / DOCX Container Glue** | `io/xlsx*.js`, `io/fieldPdf.js`, `io/fieldDocx.js` | Thin ZIP/DOM wrappers around `fflate` / browser APIs. | **Stay JS:** File-picker/ZIP/DOM-adjacent glue; pure formula/diff cores (`evalNtp`, `remapNames`, `readCdBook`) are already in `solvarium-xlg`. |

---

## 3. Target Architecture

### 3.1 Dedicated Web Worker WASM Engine (`app/src/workspace/logic/engineJob.worker.js`)
Today, `engineJob.worker.js` handles `runSearch` (which loads WASM) and `runEngineJob` (which still calls JS `E.solveCPM`/`levelWithOptions`), while `engineApi.p6Cpm`, `p6Level`, `rcpspAuto`, `preserveXerTables`, and XER parsing run synchronously on the main thread.

Target design (Wave 2):
- **Single WASM Worker Pool / Coordinator (`engineWorker.js`):** Keeps one warm `solvarium_wasm` instance off the main thread so 10k+ activity P6 CPM, resource leveling, XER parsing, DCMA-14, Baseline Diff, Global Change, and RCPSP never block React paint frames.
- **Structured Request/Response + Cancellation:** Every async job carries `{ id, op, payload, wasm: engineApi.enabled() }`, supports `cancel(id)` (terminating/respawning on long-running loops or checking a cancellation flag between steps), and streams throttled `{ id, progress }` updates (~50 ms cadence).
- **Zero-Regression Sync & JS Fallback:** Small schedules (<500 activities) or environments where `Worker` is unavailable (Node unit tests, single-file `file://` builds) transparently run through the same `engineApi` door, with `?engine=js` / `localStorage['airl.engine'] = 'js'` routing every call to the JS oracle.
- **Worker CSP Alignment:** Serve the engine worker script with `'wasm-unsafe-eval'` in its CSP (matching `IFC_WORKER_CSP` and `OCR_WORKER_CSP`) while keeping the main page CSP tight and passing `test:security` and `test:deploy-wasm-csp`.

### 3.2 Unified Native Rust Server (`solvarium-server`)
Target design (Waves 1 & 3):
- **One binary, two deployment modes:**
  1. **Hosted / Tailscale / VPS mode (`PORT`, `HOST`, `DATABASE_URL` or SQLite, optional `SCHEDMATE_DIST_DIR`):** Serves all **228/228** `/api/*` routes, `/health`, `/healthz`, `/ops`, `/mcp`, SSE streams, and precompressed `app/dist` static assets with exact `deploy/serve.mjs` headers, caching, ETag/304, SPA fallback, and per-path CSP.
  2. **Tauri Desktop Sidecar mode (`--desktop-sidecar` or `SOLVARIUM_DESKTOP_SIDECAR=1`):** Enforces loopback-only bind (`127.0.0.1`/`::1`), DNS-rebinding `Host` regex check, stdin-EOF auto-exit, `SCHEDMATE_DATA_DIR` permissions (`0o077`), `library.json` folder-library reading, local planner endpoints, and `/api/desktop/update` Ed25519-signed installer verification (`ed25519-dalek` + `outbound.rs`).
- **Binary Footprint & Startup:** Replaces ~88 MB Node 24 SEA sidecar + Node runtime dependency in Docker/VPS with a single static-linked/native Rust binary (~15–20 MB, <50 ms cold start).

---

## 4. Verification & Parity Strategy

Every wave is gated before merge:
1. **Golden & Unit Parity:** `npm run test:engine-rs`, `npm run test:engine-wasm` (0 numeric mismatches across all golden files + `?engine=js` oracle parity), `cargo fmt --check`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`, `cargo doc --workspace --no-deps`.
2. **Server & DB Parity:** `SERVER_RS_STRICT=1 npm run test:server-rs` (228/228 routes ported, 0 GAP, 0 FAIL), `node --no-warnings app/scripts/gen-server-rs-data.mjs --check`, `test-server-rs-pg.mjs` against PostgreSQL 16, `test-bridge-rs.mjs` (MCP/Bridge parity).
3. **Static, Security & Desktop Parity:** `test:security`, `test:deploy`, `test:desktop-config`, `test:desktop-server` (running against the Rust binary), `test:desktop-update`.
4. **Live UI/UX Proof (Wave 4):** Playwright verification on the deployed Tailscale desk (`https://solvarium.tail314bf8.ts.net/`) asserting `engineApi.lastEngine === 'wasm'`, Rust server headers, 0 `pageerror`/console errors, 0 horizontal overflow, and identical rendered rows/bars/KPIs across `?engine=wasm` vs `?engine=js`.

---

## 5. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| **Numeric drift between Rust & JS** (floats, `Math.pow`, `localeCompare`, date/TZ math) | Keep JS functions as golden oracles; use `gen-engine-golden.mjs --check`; avoid platform-dependent `Math.pow`; use integer minutes/days and deterministic sorts (`sort_by` / `timsort`). |
| **WASM bundle size bloat** | Keep `solvarium-wasm` focused on pure compute/parsers (no HTTP/DB/TLS crates); enable release LTO/opt-level tuning + precompressed `.wasm.br` serving (typically 70%+ size reduction over wire). |
| **Main-thread freeze or Worker serialization overhead** | Pass compact typed arrays / flat JSON payloads to the dedicated WASM Worker; keep small-project fast path synchronous when <500 activities; benchmark on 10k-activity XER before cut-over. |
| **CSP blocking WASM compilation in production** | Explicitly verify `'wasm-unsafe-eval'` on worker/page CSP in both `deploy/serve.mjs` and `solvarium-server` static layer, enforced by `test:security` and live Playwright checks. |
| **Production cut-over regressions** | Keep Node `server/` and `deploy/serve.mjs` intact as one-release rollback fallback; require owner approval before flipping VPS systemd/Docker entrypoint. |
