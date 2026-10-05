# CI, test health and dead code: what landed and what is left (T-08-12)

Review: `docs/reviews/2026-10-05-strict-review.json`, findings QA-20, QA-21, CODE-15, CODE-19, CODE-08, CODE-18.

## Landed on `wt/rv-ci`

| Finding | State | What |
|---|---|---|
| QA-20 | fixed | Every Node-only `test:*` script is a step of `.github/workflows/test.yml` (28 added; `test:reports` and `test:reports-offline` in the e2e job, which has Chromium). `scripts/ci-suites.mjs` lists the deliberate exceptions (`NOT_IN_CI`, each with a reason) and `test:ci-suites` fails on a script that is in neither. |
| CODE-15 | partial | `npm test` runs the fast gate (`FAST` in `ci-suites.mjs`, about 1 minute) through `scripts/run-suites.mjs`, with a time per suite and the failed list. The node:test migration and folder layout are not done (plan below). |
| QA-21 | partial | `npm run coverage` = c8 over the fast gate. Measured: engine + agent + shell cover 72 % lines, 68 % branches, 38 % functions of the code they load. There is no coverage step in CI and no hostile-input suite yet (plan below). |
| CODE-19 | fixed | Deleted `agent/ollama.js` and `views/analysis/Preview.jsx`, plus the 41 dead exports and `pickOllamaModel`. `scripts/check-dead.mjs` (`test:dead`) is the gate. It keeps `agent/liveTrain.js` (Node only, used by `train-apply.mjs`), `alerts/notify.js` (ALR-017) and `workspace/logic/opc.js` (IMP-005) on purpose. |
| CODE-18 | fixed (scoped) | `src/ids.js`: `TAB`, `TABS`, `tabLabelKey`, `STORAGE_KEYS`. The two hard-coded English tab maps are gone and tab labels now go through `tr()` (EN + ID). `test:ids`. |
| CODE-08 | partial | `util/safe.js` `reportFailure` / `bestEffort`; the high-value user-visible sites are converted. `test:safe` holds the count of remaining swallows (174 `catch {}` and 24 `.catch(() => {})`), so it can only go down. |

## Left, with the plan

### CODE-15: node:test and folders (effort L)
1. Add `scripts/lib/assert.mjs` that maps the local `ok / check / eq` helpers onto `node:assert` and also counts like today, so output stays the same.
2. Move suites in batches: `tests/unit` (pure logic), `tests/server`, `tests/fixtures-gated`, `tests/ui`. Keep each `test:<topic>` alias pointing at the new path until the owner agrees to drop the aliases.
3. `npm test` = `node --test tests/unit`, and the CI job generates its steps from the folders. When that lands, `ci-suites.mjs` `FAST` and `NOT_IN_CI` go away.
Owner question: may the 165 `test:*` aliases collapse to about 8 (`test`, `test:ui`, `test:server`, `test:pg`, `test:fixtures`, `bench`, `build`, `lint`)? CLAUDE.md, HANDOFF.md and every agent brief name them.

### QA-21: coverage in CI and hostile inputs
- CI: add a step `npx -y c8@10 --reporter=text-summary --reporter=lcov --include=src/** node scripts/run-suites.mjs` and upload `app/coverage` as an artifact. Do not set a threshold until two runs give a stable baseline.
- Hostile-input suite `test:hostile`: an XER with `__proto__` / `constructor` table and field names, an xlsx zip bomb (inflate cap in `io/uploadGuard.js`), deeply nested P6 XML / MSP XML, a row with 10^5 fields, negative and NaN floats in Spider JSON.
- TZ matrix: run `test:engine test:xer test:spider test:progress` with `TZ=UTC`, `TZ=Asia/Jakarta` and `TZ=America/Los_Angeles` (a CI matrix on the step).

### CODE-08: the remaining swallows
`node scripts/test-safe.mjs --list` prints every site. By area: workspace/logic 42, state 27 (owned by the structure worker this wave), workspace/windows 27, projects 15, agent 10, workspace/shell 9, io 6, views 17. Most guard localStorage, the clipboard or an optional API (convert those to `bestEffort(why)` so they become greppable). The ones that lose user data silently and should become `reportFailure`:
- `workspace/logic/versions.js` (7): `extItems` skips unreadable versions, and backup / journal writes fail on quota.
- `projects/remoteStorage.js:109` pull, `projects/auditLog.js:78` sync, `projects/UploadLocal.jsx:15`.
- `views/AccountSettings.jsx:21` members load, `billing/BillingViews.jsx` (3) quote / summary.
- `workspace/shell/ActivityList.jsx:33` last backup.
Lower `MAX_BARE` / `MAX_DOT` in `scripts/test-safe.mjs` with each batch.

### CODE-19: file-local exports
`node scripts/check-dead.mjs --list` prints 398 exports used only inside their own file. Dropping those `export` keywords is mechanical, but it touches about 150 files that the other workers are editing this wave. Do it in one commit right after the merge, then make `check-dead.mjs` fail on them too.

### CODE-18: the rest
- `state/shared.js`, `state/scenarios.js` and `state/agentChat.js` still spell `airl.updates.v1`, `airl.scenarios.v1:` and `airl.wiki.v1`. The structure worker owns `state/*.js` this wave. After the merge, import `STORAGE_KEYS` there and empty `LEGACY` in `scripts/test-ids.mjs`.
- About 40 single-file keys (`airl.ws.*`, `airl.rail.*`, ...) stay next to their only reader. Moving them buys nothing until a schema version or migration hook needs them.
- Out of scope here: the 249 `tab === '<id>'` comparisons (they now have `TAB.<id>` available) and `isCustomProject(p)` for the 23 `key === 'custom'` sites.

## Pre-existing failures (not from this branch)
I ran all 138 steps of the CI Node job locally on this branch (`DEPLOY_TEST_DOCKER=0`, `AIRL_P6_DIR` pointing nowhere). Three fail. The files involved are the same as on origin/main 1154cf45, and all three suites were already CI steps, so main CI is red on them:
- `test:agent-spider`: two golden hashes ("the model grounding with / without a CPM"). The same hashes come out in the main checkout.
- `test:pl5-worker`: `agent/generative.js` imports `engine/engine.js` and calls `solveCPM` / `makeOrder` directly instead of going through `scheduleApi.js`.
- `test:pl2-collab`: the assertion expects the literal `this.snapUndo('Accept')` in `state/agentChat.js`, but main has `this.snapUndo(auto ? 'Auto-apply' : 'Accept')` (AGT-003 auto-apply).
