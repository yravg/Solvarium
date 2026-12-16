# PRD: Complete Full-Rust Runtime & Engine Migration (`RSF-01`..`RSF-32`)

- **Owner:** Enrico
- **Date:** 2026-12-16
- **Plan:** [../plans/full-rust-runtime.plan.md](../plans/full-rust-runtime.plan.md)
- **Roadmap:** [../roadmap/full-rust-runtime.md](../roadmap/full-rust-runtime.md)
- **Handoff:** [../handoff/full-rust-runtime.md](../handoff/full-rust-runtime.md)

> **UI/UX Preservation & In-Place Upgrade Contract:** React (`app/src/**`) remains the single UI/UX source of truth. Every requirement below upgrades and revamps our existing **18 Rust crates** in place (no redundant crates, no reinventing the wheel) so all schedule formats (`.sprj`, `.xer`, P6 XML, MSP `.xml`/`.mspdi`/`.mpp`), engines, and server runtime reach OpenXER-grade lossless fidelity while keeping the UI, layouts, tokens, interactions, and `?engine=js` fallback 100% identical.

---

## Requirements

### Wave 1 (`RSF-W1`) — 100% API Parity (`solvarium-server` 228/228 Routes)

| ID | Wave | Area | Requirement | Status | Acceptance |
|---|---|---|---|---|---|
| RSF-01 | RSF-W1 | `solvarium-server` | Export `RELEASES` from `app/src/workspace/logic/whatsNew.js` to `engine-rs/crates/solvarium-server/data/releases.json` via `app/scripts/gen-server-rs-data.mjs` with `--check` drift guard. | planned | `node app/scripts/gen-server-rs-data.mjs --check` passes and fails on any un-synced `whatsNew.js` edit. |
| RSF-02 | RSF-W1 | `solvarium-server` | Port `POST /api/community/sync` and `POST /api/community/release-notes/sync` in `solvarium-server` so `NODE_ROUTES` reaches 228/228 ported (0 `None`). | planned | `solvarium-server --routes` reports `ported: true` for all 228/228 routes. |
| RSF-03 | RSF-W1 | `solvarium-server` | Pass strict SQLite side-by-side parity gate covering all 228 routes including community sync scenarios. | planned | `SERVER_RS_STRICT=1 npm run test:server-rs` passes with 0 GAP and 0 FAIL. |
| RSF-04 | RSF-W1 | `solvarium-server` | Re-verify PostgreSQL backend parity (`db.rs`, `.pg.sql` twins, advisory lock) against PostgreSQL 16 matching VPS. | planned | `DATABASE_URL=... node --no-warnings app/scripts/test-server-rs-pg.mjs` passes 100% (schema, migrations, CRUD, 23505->409). |
| RSF-05 | RSF-W1 | `solvarium-bridge` | Re-verify Rust MCP & HTTP Bridge binary (`solvarium-bridge`) parity with Node `server/bridge`. | planned | `node --no-warnings app/scripts/test-bridge-rs.mjs` passes 100% (HTTP auth/rate-limit/isolation, `keys.json` interop, stdio MCP). |

### Wave 2 (`RSF-W2`) — Complete Browser WASM + Web Worker Engine Coverage

| ID | Wave | Area | Requirement | Status | Acceptance |
|---|---|---|---|---|---|
| RSF-06 | RSF-W2 | `solvarium-xer` | Expose `parse_xer_tables` and `serialize_xer_tables` from `solvarium-xer` through `solvarium-wasm` and `engineApi.js` for `app/src/io/xer.js` and `xerExport.js`. | planned | `npm run test:xer` and `npm run test:engine-wasm` pass with 0 lost tables/columns/rows and `lastEngine === 'wasm'`. |
| RSF-07 | RSF-W2 | `solvarium-airl` / `solvarium-opt` | Expose `solve_airl`, `make_order`, `compute_costs`, and `compute_drag_table` through `solvarium-wasm` and `engineApi.js`, removing JS `airl` replay inside `wasmOptimizer`. | planned | Golden parity (`golden/airl.json`, `golden/opt.json`) passes through `solvarium-wasm` with 0 mismatches. |
| RSF-08 | RSF-W2 | `solvarium-p6-cpm` | Expose standalone 21-point `spread_resource_curves` and period bucketing from `solvarium-p6-cpm` through `solvarium-wasm` for `F210`, `P6BP` Usage Profile/Spreadsheets, and S-curves. | planned | Rust WASM curve spreading matches `app/src/workspace/logic/curves.js` within 0 ULP/rounding diff across all 21-point curves. |
| RSF-09 | RSF-W2 | `solvarium-fuse` | Port DCMA-14 Check Schedule (`app/src/analysis/quality/schedule.js`) to Rust + golden file + `solvarium-wasm` with `engineApi` JS fallback. | planned | All 14 DCMA metrics, counts, and highlighted activity IDs match JS oracle 100% on synthetic & P6 demo schedules. |
| RSF-10 | RSF-W2 | `solvarium-p6-cpm` | Fold pure Baseline Comparison & Schedule Diff (`app/src/analysis/baselines/baselines.js` & variance diff) into existing `solvarium-p6-cpm` + golden file + `solvarium-wasm`. | planned | Date, duration, float, cost, and logic deltas match JS oracle 100% across multi-baseline test cases. |
| RSF-11 | RSF-W2 | `solvarium-p6-cpm` | Fold Global Change `If All/Any -> Then/Else` AST evaluator and dry-run patch generator (`app/src/analysis/globalChange/globalChange.js`) into existing `solvarium-p6-cpm` + golden file + `solvarium-wasm`. | planned | Dry-run diffs, exception logs, and applied field mutations match JS oracle 100% (`F211` tests green). |
| RSF-12 | RSF-W2 | `solvarium-field` / `solvarium-xlg` | Wire `solvarium-field` (`util`, `downtime`, `gates`, `ocr`) and remaining 11 `solvarium-xlg` families (`cd`, `contract`, `rates`, `rules`, `rules_apply`, `std_*`, `hlv_*`, `plv_*`, `book`, `vessels`, `weather`) into `solvarium-wasm` and `engineApi`. | planned | Every golden-tested XLG and Field core is callable via `engineApi` in WASM with 0 mismatches. |
| RSF-13 | RSF-W2 | Web Worker | Upgrade `engineJob.js` / `engineJob.worker.js` into a dedicated WASM Web Worker executing heavy scheduling, leveling, XER parsing, DCMA-14, Baseline Diff, Global Change, and RCPSP off the main thread. | planned | Main thread stays responsive (<50 ms frame budget) during 10k-activity P6 F9 / leveling / XER parse while UI renders identically. |
| RSF-14 | RSF-W2 | Web Worker | Support job cancellation (`AbortController` / worker cancel token) and throttled progress callbacks (~50 ms) in the WASM Web Worker. | planned | Cancelling an in-flight optimize/level/parse job drops stale results cleanly with zero UI state corruption. |
| RSF-15 | RSF-W2 | `engineApi` | Preserve `?engine=js` URL param, `localStorage['airl.engine'] = 'js'`, and automatic JS fallback on refusal, missing `.wasm`, or non-Worker environments. | planned | `npm run test:engine-wasm` proves both default WASM execution and clean `?engine=js` / refusal fallbacks. |
| RSF-16 | RSF-W2 | CI / Gates | Keep `test:engine-rs` (`gen-engine-golden --check`, `cargo fmt`, `clippy -D warnings`, `cargo test`, `cargo doc -D warnings`) and `test:engine-wasm` 100% green on Node 24. | planned | Both gates pass with 0 warnings and 0 numeric mismatches across all golden files. |
| RSF-29 | RSF-W2 | `solvarium-sprj` | Revamp and upgrade existing `solvarium-sprj` in place to full OpenXER-grade lossless Spider Project `.sprj` parser/writer (all schedule tables, calendars/exceptions/shifts, WBS/OBS trees, resources/roles/teams, baselines, UDFs, financial periods, constraints, unknown tables/tags preserved verbatim) exposed via `solvarium-wasm`. | planned | Round-tripping `.sprj` files preserves every unknown table/tag with 0 data loss and passes `test:sprj` + `test:engine-wasm` with `?engine=js` oracle parity. |
| RSF-30 | RSF-W2 | `solvarium-xer` | Upgrade existing `solvarium-xer` in place with lossless Microsoft Project (`.xml` / `.mspdi` + `.mpp` bridge/metadata) and P6 XML (`APIBusinessObjects`) interchange preserving unknown elements/fields, calendars/shifts, WBS, resources/curves, baselines, UDFs, financial periods, and constraints via `solvarium-wasm`. | planned | Round-tripping P6 XML and MSPDI XML preserves unknown fields with 0 data loss and passes `test:xml` + `test:engine-wasm` against JS `mspxml.js`/`p6xml.js` oracles. |
| RSF-31 | RSF-W2 | `solvarium-wasm` | Expose structured validation & repair diagnostics across `.sprj`, `.xer`, P6 XML, and MSPDI/MSP parsers through `solvarium-wasm` (warnings, orphan links, invalid dates/calendars, safe repairs) with exact JS fallback parity. | planned | Import validation returns typed diagnostic records in both WASM and `?engine=js` modes with 0 panics on malformed inputs. |
| RSF-32 | RSF-W2 | `engine-rs` | Enforce the In-Place Upgrade invariant: fold all new parser, analysis, and server features into the existing 18 crates (`engine-rs/crates/`) without introducing redundant parallel parser, engine, or server crates. | planned | Workspace crate count stays <= 18 with no duplicate parser or server binaries; every new capability lives inside its matching existing crate. |

### Wave 3 (`RSF-W3`) — Pure-Rust Static + API Server & Desktop Sidecar Cut-Over

| ID | Wave | Area | Requirement | Status | Acceptance |
|---|---|---|---|---|---|
| RSF-17 | RSF-W3 | `solvarium-server` | Add static `app/dist` file serving (`SCHEDMATE_DIST_DIR` / `--dist`) with `.br` / `.gz` precompressed negotiation, on-the-fly gzip fallback, `Vary: Accept-Encoding`, immutable `/assets/*` cache headers, weak `ETag` + `304`, `Last-Modified`, path-traversal protection, SPA fallback to `index.html`, and `/healthz`. | planned | Rust static responses match `deploy/serve.mjs` status, MIME types, encoding, cache headers, and 304 behavior across all asset classes. |
| RSF-18 | RSF-W3 | `solvarium-server` | Port exact security headers and per-path Content-Security-Policy (`contentSecurityPolicy()` with `VIEWER_SCRIPT_HASH` and `'wasm-unsafe-eval'` for WASM engine/workers, plus `FRAME_PAGE_CSP`, `GRIDCRAFT_CSP`, `SKILL_WORKER_CSP`, `IFC_WORKER_CSP`, `OCR_WORKER_CSP`). | planned | `npm run test:security` and WASM CSP checks pass against `solvarium-server`. |
| RSF-19 | RSF-W3 | `solvarium-server` | Port local planner endpoints (`model-setup`, `storage-targets`, `web-viewer`, `/view/*`, `library.json` folder library `/api/library/*`) with `modelSetupWriteAllowed` auth rules (`SCHEDMATE_ADMIN_TOKEN`, `SCHEDMATE_FRONT_AUTH`, loopback/private IP). | planned | Local planner & folder-library routes pass parity checks against `deploy/serve.mjs`. |
| RSF-20 | RSF-W3 | `solvarium-server` | Add desktop sidecar mode (`SOLVARIUM_DESKTOP_SIDECAR=1`): loopback-only bind guard (`127.0.0.1`/`::1`), DNS-rebinding `Host` check, `0o077` data-dir file permissions, and automatic exit on parent stdin EOF. | planned | Non-loopback host exits code 2; bad Host header returns 403; closing stdin exits cleanly with code 0. |
| RSF-21 | RSF-W3 | `solvarium-server` | Port `/api/desktop/update` signed updater (release feed validation, semver comparison, Ed25519 signature check via `ed25519-dalek`, SHA-256 + size verification, exit code 75 on install) into `solvarium-server`. | planned | `npm run test:desktop-update` passes 100% against the Rust binary. |
| RSF-22 | RSF-W3 | `solvarium-desktop` | Replace the ~88 MB Node 24 SEA sidecar (`sidecar/build.mjs`) with the native Rust `solvarium-server` binary in `solvarium-desktop` and `.github/workflows/desktop.yml`. | planned | `npm run test:desktop-config` and `DESKTOP_SERVER_EXE=... npm run test:desktop-server` pass with the Rust binary. |
| RSF-23 | RSF-W3 | `deploy/` | Update `deploy/Dockerfile` runtime stage to run the native Rust `solvarium-server` binary (serving `app/dist` + `/api/*`) while retaining `server/` and `deploy/serve.mjs` in git for one-release rollback. | planned | `npm run test:deploy` passes (container serves `.wasm` as `application/wasm`, `/healthz` 200, precompressed assets). |

### Wave 4 (`RSF-W4`) — Production Cut-Over & Live Playwright Proof

| ID | Wave | Area | Requirement | Status | Acceptance |
|---|---|---|---|---|---|
| RSF-24 | RSF-W4 | Deploy / Ops | Obtain explicit owner approval and switch Tailscale desk (`https://solvarium.tail314bf8.ts.net/`) and VPS (`https://solvarium.yraveragehub.io`) to the unified Rust `solvarium-server` binary. | planned | Owner approval recorded; live `/health` and `/healthz` answer HTTP 200 from Rust `solvarium-server`. |
| RSF-25 | RSF-W4 | Live Proof | Verify in Playwright on the live desk that default flows execute in Rust WASM (`engineApi.lastEngine === 'wasm'`) across P6 CPM (`F9`), Leveling, XER round-trip, DCMA-14, Baseline Diff, and Global Change. | planned | Playwright log confirms `lastEngine === 'wasm'` and `lastFallbackReason === null` on every ported workflow. |
| RSF-26 | RSF-W4 | Live Proof | Prove zero UI/UX visual, layout, or numeric drift by comparing live rendered rows, Gantt bars, KPIs, and floats between default (`?engine=wasm`) and oracle (`?engine=js`). | planned | Side-by-side Playwright assertions record 0 numeric diffs, 0 missing rows/bars, and `scrollWidth <= innerWidth + 2`. |
| RSF-27 | RSF-W4 | Live Proof | Assert 0 console errors, 0 `pageerror`, and 0 CSP violations across Home, Work Area, P6 Mode (`F110`, `F209`, `F210`, `F211`, `P6BP`), and Community/Admin screens on the live Rust server. | planned | Playwright error collectors report `consoleErrors: 0`, `pageErrors: 0`, `cspViolations: 0`. |
| RSF-28 | RSF-W4 | Ops / Rollback | Document and verify the one-command rollback back to Node `server/` + `deploy/serve.mjs` for one full release cycle before any Node server code removal. | planned | Rollback runbook verified in `docs/handoff/full-rust-runtime.md`; Node fallback remains intact for one release. |
