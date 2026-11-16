# Poteto pyramid

Enrico asked for the scheduling app, and the agents that change it, to be trusted in Lauren Tan's order. The code and the checks come first. A person reviews last.

D1, D2, D3, and D4 are decided. They are not open defaults.

## Code

The day-grid CPM lives in `app/src/engine/engine.js`. It does not import React. Analysis does not import React either. The server stores each project as one JSON document on `records` (`server/db/migrations/004-records.sql`), keyed by account, kind, and id. Splitting activities into tables would fork that document. This change does not migrate the database, and it does not touch production data.

`app/src` is about 2200 JavaScript modules. Turning strict TypeScript on for all of them is a rewrite, so it was not done. Strict TypeScript covers `app/bombadil/**/*.ts` through `npm run typecheck`.

Dead modules stay on the existing `npm run test:dead` guard. This change did not delete modules that guard already accepts.

## Static checks

`npm run test:rules` is the linter. It is plain Node, which is D3. D1 freezes comment-only lines at 26091. The count may not grow, and comments are not banned. `Date.now` and `Math.random` are banned in `src/engine` (the count is 0) and frozen in `src/analysis` at 44. Details are in `docs/rules/RULES.md`.

## Verification

`npm run test:cpm-props` checks early start, float, a second recalculation, and an XER round trip on generated schedules. A built-in negative control rejects an early start that is one day too soon. The scope is in `.claude/skills/verify-cpm/SKILL.md`. `docs/statecharts/` belongs to another agent and was not edited.

Bombadil 0.7.10 is the UI property tool. The licence is MIT (`LICENCE` in `antithesishq/bombadil`). It is installed as `@antithesishq/bombadil`, not copied. `npm run test:ui-props` runs it for 45 seconds against the dev server. `npm run test:ui-props:long` runs it for 5 minutes. Bombadil has no numeric seed. A failing trace is the seed, copied to `app/bombadil/regressions/`, and later runs reproduce those traces.

The spec drives the activity grid (typing, unicode, a 4000 character paste, Fill Down, undo, redo), the Gantt (zoom, scroll, drag), menus, a malformed XER import, and opening the built-in J30 and Riverside demos. It checks uncaught exceptions, unhandled rejections, console errors, the shell returning within 15 seconds, numeric durations on the live project, an activity id leaving the same project only through the undo timeline (a new step, an Undo or a Redo), focus inside the topmost `aria-modal`, a Data tab edit landing on Apply and Undo putting every row back, and less than 15 seconds of main-thread work per step. Chrome's `task_duration` counts from page load, so the budget is the difference between two states.

`app/bombadil/scripted/*.ts` are specs with one fixed action order. `ui-props.mjs` runs each for 50 seconds before the random run. `undo-after-add.ts` replays the 2026-11-15 failure (Add activity, Apply, Fill Down, two pastes, Undo). That failure was the spec, not the app: a dispatched `blur` event never reaches a React 18 `onBlur`, and the Data tab keeps edits in a draft until Apply, so Undo took back the earlier Apply that had added A4. Open: `ui-props.mjs` copies a failing trace to `regressions/` only when it is a file, and Bombadil 0.7.10 writes a folder, so nothing has been copied yet.

A 45 second run on this machine finished with no violation. One earlier run saw a Chrome task of 5.06 seconds during project switches. That is slower than a frame and inside the 15 second hang bound. It was not changed in product code. The shell is empty during a reload. The property requires the shell to come back within 15 seconds. Popovers use `role="dialog"` without `aria-modal`. The focus check applies to `aria-modal="true"` only, and to the topmost one.

`docs/FEATURE-MAP.md` joins the feature registry and the surface map. 482 features are listed. A row with no proof is not verified.

## Prose

`AGENTS.md` has a Trust ladder. `CLAUDE.md` names the commands. `.cursor/rules/poteto-proof.mdc` points at the same commands. P6 parity, no filler copy, and copying behaviour rather than a competitor's source are in that rule.

## Agent

The in-app assistant is `app/src/agent`. It already routes edits through `normalizeArgs` and scores fixed tasks in `evalset.js`. The stored floors in `app/src/agent/versions/ratchet.json` are 37/37 core, 75/116 broad, 55/55 dash, 47/76 real-world, and 64/300 builder. This change does not edit that parser, so those floors are unchanged.

## Merge

D4. `.github/workflows/poteto-gate.yml` runs typecheck, rules, `test:engine`, `test:cpm-props`, the benchmark budget, the e2e smoke, and the 45 second Bombadil run. `.github/workflows/auto-merge.yml` squash-merges after that workflow succeeds, and it writes an `Evidence:` line onto the squash commit. It does not merge a pull request that edits the gate files or retargets those npm scripts. It also waits for the existing `test` check when that check exists, and it merges a docs-only pull request without it, because `test.yml` does not start for docs. A red run does not merge. There is no waiting period. `.github/workflows/revert-rate.yml` writes a weekly revert count into the job summary.

`.github/rulesets/main.json` requires the `gate` check only. Requiring `test` as well would leave a docs-only pull request waiting for a check that never starts. An admin still has to apply the ruleset. This agent cannot change GitHub branch protection. Until that ruleset is active, a direct push to `main` is not blocked by the gate. The commit-msg hook still requires `Evidence:` on a local `main` commit.

## Benchmark

`npm run bench` writes JSON and a markdown table. The before run is `docs/benchmarks/before.json`, taken on commit `de89deac` before these checks existed. `docs/BENCHMARKS.md` is the comparison. Generated schedules only. The budget gate allows wall-clock up to 3 times the before median, because a GitHub runner is not this machine, and bundle bytes up to 5 percent over.
