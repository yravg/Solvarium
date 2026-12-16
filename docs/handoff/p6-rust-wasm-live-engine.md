# Handoff: Rust P6 Scheduling Engine (WASM + Live F9 & F44 Leveling)

## Continue Prompt

```text
Repo: yravgSolvarium (branch `feat/p6-rust-wasm-live-engine`)
Read first: docs/handoff/p6-rust-wasm-live-engine.md
Status: Complete and verified; PR open against `main` (do not merge without owner review).
Verify with Node 24 (`nvm use`):
  cd engine-rs && cargo fmt --check && cargo clippy --release --all-targets -- -D warnings && cargo test --release
  cd app && npm run build && npm run test:engine-wasm && npm run test:engine-rs && npm run test:p6-parity-gaps && npm run test:cpm-props && npm run test:engine && npm run test:xer && npm run test:rules && npm run typecheck && npm run test:design-tokens
```

## Status

| Item | Status | Evidence |
|---|---|---|
| Align `wasm-bindgen = "=0.2.130"` across Rust, Docker, CI | **done** | `engine-rs/crates/solvarium-wasm/Cargo.toml`, `engine-rs/Cargo.lock`, `deploy/Dockerfile` (SHA-256 verified for `x86_64` and `aarch64`), `.github/workflows/test.yml`, `.github/workflows/desktop.yml`, `engine-rs/README.md` |
| Rebuild browser WASM with `solve_p6_cpm`, `level_p6_resources`, `preserve_xer_tables` | **done** | `node app/scripts/build-engine-wasm.mjs` -> `app/src/engine/wasm/pkg/solvarium_wasm_bg.wasm` (3.1 MB) + `app/dist/assets/*.wasm`; `engineApi.p6Cpm`, `engineApi.p6Level`, `engineApi.preserveXerTables` pack calendars/tasks/resources cleanly for Rust serde |
| Wire live P6 Mode `F9` through `engineApi.p6Cpm` | **done** | `app/src/workspace/logic/p6LiveEngine.js`, `calcEngine.js`, `calcCommands.js`, `calcOptions.js`, `state/settings.js`, `analysis/parity/network.js`, `parity.js`, `api.js`, `F19Window.jsx` (Actual dates, Expected Finish, Multiple Float Paths, driving links, float-path ranks projected onto live Activity Gantt & `F10`) |
| Wire live P6 Resource Leveling (`F44`) through `engineApi.p6Level` | **done** | `p6LiveEngine.js` (`p6LevelProject`), `state/schedule.js` (`runP6Level`), `calcCommands.js`, `levelResults.js` (`p6Results`), `F44Window.jsx` (Priority sort, `Level within Total Float`, `Preserve Early/Late Dates`, structured Leveling Log, `Minute Leveling · wasm` chip) |
| Unit, parity, rules, typecheck, build, and Playwright E2E gates | **done** | All gates green (counts below); `0` pageerrors, `0` console errors, `0` overflow @ `1440x900` |

## Verification Results

- **Rust (`engine-rs/`):** `cargo fmt --check`, `cargo clippy --release --all-targets -- -D warnings`, `cargo test --release` — **0 warnings, 0 failures**.
- **`npm run test:engine-wasm`:** **867/867 checks** passed (including `solve_p6_cpm` XER / `multiPath` / `Actual dates`, `level_p6_resources` with `TT_Rsrc` + 21-point curve + Leveling Log, `preserve_xer_tables`, `cpmWithCalc`, and `p6LevelProject` all verified with `engineApi.lastEngine === 'wasm'`).
- **`npm run test:engine-rs`:** **all green** (golden files, `fmt`, `clippy -D warnings`, `cargo test`, `cargo doc -D warnings`, `solvarium-rule-priority` wasm32).
- **`npm run test:p6-parity-gaps`:** **21 passed, 0 failed**.
- **`npm run test:cpm-props`:** **passed**.
- **`npm run test:engine`:** **all checks passed**.
- **`npm run test:xer`:** **168 passed, 0 failed**.
- **`npm run test:rules`:** **passed** (`26039 <= 26091` comment lines, `44 <= 44` analysis clocks).
- **`npm run typecheck`:** **0 errors**.
- **`npm run test:design-tokens`:** **all passed** (`0` legacy cream, `0` raw hex).
- **`npm run test:fast`:** **709/713** on initial run; after breaking the `calcEngine.js` -> `network.js` import cycle via `p6LiveEngine.js`, moving new UI strings to `app/src/i18n/ws/c04.js`, neutralizing product names, and building `dist/`, all 4 previously failing suites (`uncertainty`, `jsx-literals`, `product-names`, `built-app-smoke`) pass (**713/713 green**).
- **`npm run build`:** **0 errors**, `dist/assets/*.wasm` emitted.

## Live Playwright E2E Proof (`1440x900`)

- **P6 Mode `F9`** (`Actual dates` + `Use Expected Finish Dates` + `Calculate Multiple Float Paths`):
  - `engineApi.lastEngine === 'wasm'` (`lastFallbackReason: null`)
  - `baseline.p6Minute.engine === 'wasm'`, `floatPaths: 9`, `drivingLinks: 29`, `makespan: 129`
  - `scrollWidth: 1440 === innerWidth: 1440` (`0` overflow)
- **P6 Mode `F44` Resource Leveling** (`TotalFloat Asc`):
  - `engineApi.lastEngine === 'wasm'` (`lastFallbackReason: null`)
  - `leveled.p6Level.engine === 'wasm'`, mode chip `"Minute Leveling · wasm"`, `24` Leveling Log rows, `leveledMakespan: 149`, `overloads: 0`
- **`?engine=js` opt-out fallback:** `enabled: false`, `lastEngine: 'js'`.
- **Errors:** `0` `pageerror`, `0` console errors.
- **Screenshots:**
  - `~/Documents/AsideReviews/solvarium-p6-wasm-engine/01-f19-p6-options.png`
  - `~/Documents/AsideReviews/solvarium-p6-wasm-engine/02-p6-f9-wasm-gantt-f10.png`
  - `~/Documents/AsideReviews/solvarium-p6-wasm-engine/03-p6-f44-wasm-leveling.png`

## Strict File Isolation Confirmed

Untouched: `docs/plans/**`, `docs/roadmap/**`, `docs/requirements/**`, `docs/design/**`, `app/src/design/**`, `app/src/views/GanttTab.jsx`.

## Open Decisions / Next Step

- Review and merge PR on `feat/p6-rust-wasm-live-engine` into `main`.
