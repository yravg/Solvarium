# What-if review findings: what is left (T-04-10)

Strict review 2026-10-05 (`docs/reviews/2026-10-05-strict-review.json`), what-if track. Branch `wt/rv-whatif`.
Shipped on the branch, with checks in `npm run test:whatif-review`: FEAT-01, UX-03, FEAT-02, FEAT-13, FEAT-14 (code), FEAT-18, UX-17, FEAT-28,
plus slices of FEAT-03 and FEAT-19. This file covers the rest.

## FEAT-03: weather as calendar exceptions (remaining slice)
Shipped: `weather_downtime` uses the stored hindcast workability by start month (`opts.weather`, `chatWire.weatherOf`), and falls back to the percentage.
Left:
1. A new intent shape `weather_window { res | cal, from, to }` (dates, parsed with `agent.js parseCalendarDate`): the days become `nonWorkDays`
   on a copy of the calendar (`E.makeCalendarWithExceptions`), and the activities of that resource are moved onto the copy. Declare the kind in
   `agent/intents.js` first.
2. Parser wording: "no HLV work from 1 Nov to 15 Dec 2026", "monsoon window 1/11/2026 - 15/12/2026" (EN + ID).
3. Test: on `buildOffshore()`, a window that covers an HLV activity pushes it past the window; CPM still solves.

## FEAT-15: Methods (modes) screen and Modes.xlsx import
Smallest safe slice:
1. Pure `workspace/logic/modes.js`: `normalizeModes(raw, project)` (known ids only, `dur > 0`, `req` keys = resource ids, cost >= 0) and
   `modesFromRows(rows)` for one row per activity × mode (columns: Activity, Mode, Duration or factor, resource demand columns, Cost).
2. F80 Optimiser levers: a compact table under the levers (activity / WBS, mode name, duration, demand, cost), saved with
   `api.setExt('OPT', { ...opt, cfg: { ...cfg, modes } })`, and an Import button that reads the sheet with `analysis/quality/xlsx.js`.
3. Test: `change_method` and `generateStrategies` see the imported modes on the construction demo.
Design question for the owner: per activity only, or also per WBS (one mode list copied to every activity of the WBS)?

## FEAT-16: objective builder (owner decision, OPT-004)
Not built: the PRD marks the F18 priority model as deliberately not added. Question for the owner: should `generateStrategies` and the lever annealer
rank on a weighted sum of finish, cost, LD (exposure.js rates) and per-milestone penalty days, stored on `ext.OPT.objective`? If yes, the slice is
`objectiveOf(project)` in `workspace/logic/generate.js` and a weights row on the strategy table.

## FEAT-17: persist the strategy front, F80 Strategies tab
Now: `app._genStrategies` (per session).
Plan:
1. On `chatGenerate`, store `{ at, mode, baseline, strategies: [{ rank, label, finish, cost, levers, order? }] }` on `ext.GEN.last` through
   `wsSetExt` (versioned with the schedule, like QSR-014 run records). Do not store projects: `save the top N` rebuilds each one by replaying its
   levers / order on the open schedule, and refuses when the schedule changed (`projectHash`).
2. F80 tab "Strategies": the finish-vs-cost scatter (reuse the alerts/chart.js model), one "Save as scenario" button per point.
3. `scenarioBook`: an optional Strategies sheet (rank, label, finish, cost, levers).
4. Tests: front survives a reload of the version; save from the tab equals save from chat.

## FEAT-19: the rest of the generative wording in Indonesian
Shipped: the chat what-if header, table columns, SIMOPS / window notes and the book reply go through `tr` (`ws.pls.wt_*`, `ws.pls.book_chat_*`).
Left: the notes and caveats built inside `agent/generative.js` (per kind) and `agent/analysisLive.js`. Plan: give each sentence a key in a new
`i18n/ws/gen.js` cluster with `{placeholders}`, have generative.js return `{ key, vals }` items, and translate them where chatWire lands the reply
(generative.js stays free of the i18n import, so the node evaluators keep their English output). Parity checked by `test:locale-parity`.

## FEAT-14: model-mode score
The `propose_what_if` tool and the `set_constraint` op are in `agent/models.js` with unit checks. The broad eval set in model mode
(`AR_MODEL_SETUP=... node autoresearch/loop.mjs --mode model --once`) needs a connected provider and was not run on this branch.
