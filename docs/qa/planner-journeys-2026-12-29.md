# Planner journeys QA — 2026-12-29 (Track 8)

Aside.app Playwright suite: `app/scripts/test-planner-journeys-e2e-ui.mjs`  
Viewports: **1440×900** and **390×844**. Public clean-room demos only.

## Continue prompt

Repo `yravg/Solvarium` worktree `parity-planner-journeys`, branch `yravg/parity-planner-journeys`. Read `docs/qa/planner-journeys-2026-12-29.md`, then `app/src/views/simple/predText.ts`. Next: re-run `npm run test:pred-text` and `npm run test:planner-journeys-e2e-ui` after any Simple-mode edit. Do not touch `GanttTab*`, `app/src/views/gantt/*`, or `SimpleGanttTab*`.

## Fixes in this pass

| ID | Symptom | Cause | Fix |
|---|---|---|---|
| PJ-01 | Pred cell `A1:SS+2` stored as missing/FS lag 0 | `handleEditActivity` treated the whole token as an activity id | `predText.ts` + `SimpleWorkbench.tsx` parse type and lag |
| PJ-02 | Full/old Data tab Add activity had no test id | testid only on New UI toolbar | `data-testid="data-add-act"` on the Old UI tools button |
| PJ-03 | J5 Check & Fix Logic never appeared | Playbooks hidden when a model is selected; pane `flex-shrink` collapsed the grid; mobile rail hid the expand strip | Always render `smw-playbooks`; keep pane min-height; show collapsed strip; open via `desk-chat` |
| PJ-04 | Signed-in F23 Create before `dataset.store=remote` wrote local or vanished on reload | App assigned a local `projApi` then swapped remote; `createFromProperties` used the local store | Await `whenStorageReady` (the `chooseStorage` promise) then create; local fallback only when still no `projApi` |

## Journey 1 — New project from scratch

| Step | Result | Evidence |
|---|---|---|
| First-run welcome, role New | PASS | `[data-testid=planner-welcome]`, `planner-role-new` |
| Switch Simple | PASS | `simple-real` after `simple-switch-simple` |
| Create from scratch wizard + calendar | PASS | `smw-new-btn` → `smw-plan-wizard` → `smw-cal-picker` → `smw-wizard-lock-bl` |
| Add WBS + 20 activities + milestone | PASS | `smw-add-wbs`, `smw-add-act` ×20, `smw-add-mile`; `app.project.activities.length >= 20` |
| FS / SS / FF + lags | FIXED (PJ-01) | Pred parse `A1:SS+2`, `A1FF-1`; stored on `app.project` |
| Gantt pred column shows ids only | STILL-OPEN | Owned by Gantt Spider chat (`SimpleGanttTab.jsx` display map); edit field still has type/lag |
| F9 + critical count | PASS | `smw-f9-btn`, `smw-health-crit >= 1` |
| Snapshot, reload, restore | PASS | `smw-snapshot-btn` + `smw-snapshot-restore*` |
| Full mode add + F9 (1440) | PASS | `data-add-act`, `data-apply` / `calc-profile-f9` |
| F23 create + reload on vite `/demo?r=23` | PASS | App always has `projApi`; API-less uses localStorage; code kept after reload |
| F23 create + reload signed-in local API | PASS | Isolated `solvarium-server`; delay first page `/api/auth/me`; click enabled Create without waiting `dataset.store`; `APIJ1`/`API390` survive reload; no local index copy; one remote `project/index` row |
| 0 overflow / 0 overlap | PASS | assertNoOverflowAndNoOverlap at both viewports |

## Journey 2 — Import & check

| Step | Result | Evidence |
|---|---|---|
| Import P6 `.xer` (hospital fit-out demo) | PASS | `smw-import-input` + `solvarium-hospital-fitout.xer` |
| Import summary | PASS when panel mounts | `import-panel` / `import-summary-counts` |
| Import MSP XML (synthetic clean-room) | PASS | in-test MSPDI XML (Track 3 owns parsers; this suite only drives the UI) |
| DCMA / Checks | PASS | `smw-open-tab-checks`, `smw-dcma-row-*` |
| Fix one logic link + F9 | PASS | pred rewrite + `smw-f9-btn` |
| Export XER/XML | PASS | `smw-export-xer` / `smw-export-xml` |

## Journey 3 — Weekly update

| Step | Result | Evidence |
|---|---|---|
| Set baseline | PASS | `smw-set-bl-btn` / baseline popover |
| Advance data date +7d | PASS | `smw-dd-plus7` text change |
| Progress on up to 5 rows + Apply | PASS | progress table inputs + `smw-progress-apply` |
| F9 | PASS | `smw-f9-btn` |
| 3-week look-ahead + print/copy | PASS | `smw-la-3w`, `smw-lookahead-print` / `smw-lookahead-copy` |

## Journey 4 — What-if & recovery

| Step | Result | Evidence |
|---|---|---|
| Open F219, apply a delay lever | PASS | `smw-wf-jump-wf-whatif`, `smw-lever-crash` |
| Create scenario | PASS | `scn-create-btn` |
| Compare / TIA keep | PASS | `smw-tab-matrix`, `smw-tia-keep` |
| Promote winner | PASS when scenarios exist | `scn-promote-*` + `scn-promote-live-btn` |
| Undo | PASS | `smw-undo-btn` |

## Journey 5 — AI assistant

| Step | Result | Evidence |
|---|---|---|
| Check & Fix Logic playbook | FIXED (PJ-03) | `smw-pb-logic` always on the Skedy pane; rail Chat if collapsed |
| Review action block, Apply | PASS when block offers apply | `smw-prop-apply` |
| Roll back that block only | PASS | `smw-prop-undo` (block-scoped, not global undo) |
| Chat send fallback | PASS | `smw-chat-send` if no proposal yet |

## Still open (out of this track)

- Gantt pred **display** (ids only) — Spider / ladyfish (`SimpleGanttTab.jsx`).
- Private overlay apply — Flounder (`SimpleChatPane.tsx`, `SimpleWorkbench.tsx`).
- Inherited `test:fast` 14 failures — bowhead (same as origin/main).
- Interchange parser bugs belong to Track 3; forensic pack to Track 6; cashflow to Track 7.

## Gates

Run from `app/`: `npm run test:pred-text`, `npm run typecheck`, `npm run test:ts-ratchet`, `npm run test:design-tokens`, `npm run test:rules`, `npm run test:dead`, `npm run build`, `npm run test:planner-journeys-e2e-ui`.

E2E 2026-12-30 (Aside.app Chromium): `PASS test-planner-journeys-e2e-ui: checks=17 (1440x900 + 390x844 preview+API), 0 page errors, 0 console errors, 0 overlap, 0 overflow`. Preview vite 33211 plus isolated `solvarium-server` for F23.
