# engine-rs changelog

One section per tracking card (see README.md, "Tracking codes"). Newest entry last in each section.

## RS-CORE: RNG, calendars, shared types

- RS-CORE.1 (2026-10-17): Cargo workspace with `solvarium-core` and `solvarium-cli`. `Mulberry32` and `Calendar`
  ported from engine.js; bit-exact against the JS engine on 13 seeds x 64 outputs and 43 calendars (construction,
  j30, drag-calendar datasets, exception and edge cases, 30 seeded random calendars).

## RS-GATE: golden files, fuzz, CI

- RS-GATE.1 (2026-10-17): `app/scripts/gen-engine-golden.mjs` writes `golden/*.json` (`--check` fails on drift);
  `npm run test:engine-rs` runs it plus fmt, clippy and `cargo test`, skips without cargo; step in `test.yml`.
- RS-GATE.2 (2026-10-17): `golden/cpm.json` (full `solveCPM` output, 68 cases incl. a seeded fuzz of plain networks:
  four link types, negative lags, milestones, unknown predecessors, mixed calendars with exceptions and short / long horizons).
- RS-GATE.3 (2026-10-17): `npm run test:engine-wasm` in `npm test` (FAST) and a `test.yml` step (wasm32 target + the wasm-bindgen
  0.2.129 release binary); skips without cargo, the target or wasm-bindgen.

## RS-CLI: command line

- RS-CLI.1 (2026-10-17): `solvarium rng <seed> [count]`.

## RS-CPM: critical path method

- RS-CPM.1 (2026-10-17): crate `solvarium-cpm`: `Project::from_json` (the JS project, calendars as constructor arguments),
  `topo_order`, `find_cycle`, `cycle_message`, `solve_cpm` (ES / EF / S / F / LS / LF / TF / RS / REM, critical, makespan,
  makespanWd, usage as `Int16Array`, overloads). Plain projects only: progress, a data date, date constraints, LOE, continuous
  work and solver options are `CpmError::Unsupported` (stay in JS); calendar exceptions are allowed. Equal to `solveCPM` on
  `golden/cpm.json`: construction, j30 (CPM 38), j120, the three drag datasets, j12051_2, a cycle and 60 seeded random networks.

## RS-WASM: the engine in the browser

- RS-WASM.1 (2026-10-17): crate `solvarium-wasm` (`solve_cpm(json) -> json` via wasm-bindgen 0.2.129, on `solvarium-cpm`; refusals
  `{ error, unsupported: true }` tell the caller to use the JS engine), `app/scripts/build-engine-wasm.mjs` (output
  `app/src/engine/wasm/pkg/`, gitignored), `app/src/engine/engineApi.js` (`engineApi.cpm`: JS unless `?engine=wasm` /
  `localStorage airl.engine = wasm`; falls back to JS on a refusal, solver options, a calendar it cannot rebuild, a missing
  package or any error; `lastEngine` / `lastFallbackReason`), wired into the open project's baseline CPM (`state/schedule.js`
  `initDataset`). `npm run test:engine-wasm`: 68 golden cases + construction, j30, j12051_2 equal to `solveCPM`.

## RS-SVC: server services for the desktop app and launcher

- RS-SVC.1 (2026-10-17): `GET /v1/apps/release_info` on the Node API (`server/releases.mjs`): public release feed read from
  `releases.json` in `SCHEDMATE_DATA_DIR`, every entry validated, empty list without a file; `npm run test:server-releases`.
  Format and writer: docs/ops/DEPLOY.md section 10. No GitHub releases mirror.

## RS-AIRL, RS-OPT

Not started.

## RS-UI

Cancelled 2026-10-17 (owner): the UI stays React; egui stays a prototype on branch `rs/egui-gantt`, never merged. Desktop is
RS-DESK (Tauri 2 shell around the same React build), then RS-SVC and RS-LAUNCH.
