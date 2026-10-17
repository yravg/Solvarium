# engine-rs changelog

One section per tracking card (see README.md, "Tracking codes"). Newest entry last in each section.

## RS-CORE: RNG, calendars, shared types

- RS-CORE.1 (2026-10-17): Cargo workspace with `solvarium-core` and `solvarium-cli`. `Mulberry32` and `Calendar`
  ported from engine.js; bit-exact against the JS engine on 13 seeds x 64 outputs and 43 calendars (construction,
  j30, drag-calendar datasets, exception and edge cases, 30 seeded random calendars).

## RS-GATE: golden files, fuzz, CI

- RS-GATE.1 (2026-10-17): `app/scripts/gen-engine-golden.mjs` writes `golden/*.json` (`--check` fails on drift);
  `npm run test:engine-rs` runs it plus fmt, clippy and `cargo test`, skips without cargo; step in `test.yml`.

## RS-CLI: command line

- RS-CLI.1 (2026-10-17): `solvarium rng <seed> [count]`.

## RS-UI: user interface

- RS-UI.1 (2026-10-17): `solvarium-ui-egui` (binary `solvarium-egui`), an egui 0.37 prototype of the Gantt (table +
  timeline, WBS bands, links, float, zoom, histogram on the same day axis) and a small dashboard, light and dark, on a
  schedule exported by `app/scripts/export-egui-sample.mjs`. kittest smoke test through AccessKit; screenshots and the
  egui assessment in the crate README. Prototype only, not wired to the app.

## RS-CPM, RS-AIRL, RS-OPT, RS-WASM

Not started.
