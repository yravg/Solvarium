# 0013 Pack computation is Rust first; third-party WASM stays priority.rule only

- Status: proposed
- Date: 2026-11-25
- Source: owner message 2026-11-25 ("everything for the engine should based on Rust"); engine-rs/ (crates solvarium-core, -cpm, -airl, -opt, -wasm, ...); app/src/plugins/manifest.js

## Context

The browser already runs the Rust WASM engine by default (`?engine=js` opts out); CPM, airl, costs, drag and the memetic search equal their JS twins on golden files. The manifest validator accepts a `.wasm` engine rule for `priority.rule` only.

## Decision

Computation shipped by Solvarium for packs (gate runner, the value objective, geometry processing) is a Rust crate in `engine-rs/crates/` (new: `solvarium-value`), built to WASM for the browser and native for the server, with a JS twin as fallback. A Rust result must equal its JS twin on golden files before it is the default (the RS-* method). Third-party add-ins keep `.wasm` for `priority.rule` only; widening that to other points needs a validator change and its own ADR.

## Consequences

- New crate, golden files and a `test:` suite wired into `test.yml` in the same commit.
- Third-party value objectives or risk models stay JS until a later ADR.
- Rust does not move any UI; views stay JS and draw buffers produced by Rust.
