# 0005 Plain JS/JSX stack, engine kept byte-for-byte

- Status: accepted (first handoff, 2026-07-12)
- Source: docs/handoff/2026-09.md "Decisions made" 1-2

## Context
The repo started as a Claude Design handoff bundle with a verified JS engine.

## Decision
Vite + React 18, plain JS/JSX, no TypeScript. `app/src/engine/engine.js` is the prototype engine unchanged; `App.jsx` is a near-verbatim port of the prototype's class with dumb views over `renderVals()`.

## Consequences
Do not port the engine to TypeScript casually: self-tests and benchmark invariants (j301_1 = 43, j12051_2 = 227) cover it. Changes to engine.js need a failing test.
