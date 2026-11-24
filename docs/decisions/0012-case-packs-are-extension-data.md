# 0012 Case packs are data on the existing extension points

- Status: proposed (spec is a draft; owner has not accepted it)
- Date: 2026-11-25
- Source: owner messages 2026-11-24 (add-ins for industries and public research, "everything for the engine based on Rust"); docs/requirements/case-packs.prd.md

## Context

The owner wants industries (hospital, aircraft, vessel, logistics) and public scheduling research re-made as add-ins, each provable. The extension manifest validator (`app/src/plugins/manifest.js`) is a closed schema: an unknown top-level key is rejected (`TOP`), engine points are the ten in `ENGINE_POINTS`, and asset kinds are the fixed `ASSET_KINDS` list.

## Decision

A case pack is an ordinary extension. Its data goes under one new asset kind, `cases` (one entry added to `ASSET_KINDS`; the installer writes into a `cases` store tagged with the extension key, as every other kind does). Optional `engine` rules use the existing points; optional `windows` draw views. No new top-level manifest key and no new engine. The case file holds the data pointer, the reference result (source, date) and the proof gate (metric, tolerance, seed, evaluations). A gate runs on a copy and never edits a project.

## Consequences

- One validator change: add `cases` and check the case file (reference, gate.seed and data licence are required; a gate may not read the clock).
- Uninstall removes exactly the pack by extension key.
- `engine.js` is untouched; j301_1 stays at optimum 43.
- A pack that fails its gate is shown as failed (ADR 0014).
