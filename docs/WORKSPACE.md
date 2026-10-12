# Workspace and Spider feature build (U01..U12, F01..F75)

How a feature screen of the "SchedMate Spider Feature Screens" design canvas becomes code. Read this before building one.

## The pieces

| What | Where |
|---|---|
| Feature descriptor (data, one per screen) | `app/src/workspace/features/<ID>.js` (`defineFeature`, `workspace/registry.js`) |
| Window component (React, lazy) | `app/src/workspace/windows/<ID>Window.jsx` (default export, props `{ api, win, props, close }`) |
| Pure logic (node-testable, no React) | `app/src/workspace/logic/<name>.js` (or the existing module the feature belongs to) |
| App access | `workspace/api.js` `makeApi(app)`: `project / cpm / commit / ext / setExt / prefs / open / toast / t ...` |
| Strings | `app/src/i18n/ws/<cluster>.js` `{ en, id }`, keys `ws.<area>.<slug>`, both languages carry the same keys |
| Test | `app/scripts/test-ws-<cluster>.mjs` (+ npm script `test:ws-<cluster>`), UI smoke `scripts/test-ws-<cluster>-ui.mjs` |

* One descriptor per ID, file name = ID. `import.meta.glob` (Vite) and `scripts/lib-workspace.mjs` (node) collect them, so **no shared
  file lists the features**: the Project Window (U01), the left rail, the palette (F28) and the hotkey sheet read the registry.
* A feature that already exists in the app (a tab, a dialog) is **reused, not rebuilt**: its descriptor's `load` returns a thin window that
  hosts the existing view, or `open(api)` navigates to it (`api.goTab`). Build only what the screen adds. Say in the commit which stories are
  covered by existing code, which are built, which stay open and why.
* A change to the schedule goes through `api.commit(editedProject, label)` (same path as Data-tab Apply and the agent's Accept), never by
  writing `app.project`. Feature data that is not part of the day-grid project (notes, user fields, layouts, request lists ...) goes to
  `api.setExt(featureId, data)` -> `project.ext[featureId]`, saved with every version.
* `engine.js` and the Spider engine (`analysis/parity/spider*.js`, `timeCpm.js`) are trusted math. A feature reads them; a change needs a failing
  test that justifies it. The chat agent, AIRL and generative scheduling stay as they are.
* The screen's visual mock (`mocks/<ID>.mock.html` in the design scratchpad) is the target look; the app's own look (`styles.css`, the
  header chrome, Rail) wins where they differ. Cleaner and calmer than the mock is fine, less functional is not.
* Spider semantics: every number a feature shows comes from the Spider minute CPM / RSC / float set when the Spider profile is on
  (`api.cpm()` follows the profile), the day grid otherwise. Floats are working time of the activity's own calendar.

## Rules every builder follows

1. **Strict TDD**: failing test first (pure logic in node; the window in Playwright when the screen has behaviour a test can see).
2. Run, and keep green: `npm run test:workspace`, the suites of every area you touched, `npm run build`, `npm run test:singlefile-size`
   (1.95 MB budget: lazy windows and no new heavy dependency), the i18n tests if you added strings.
3. No client data in the repo (names, activity codes, file names); synthetic or the Riverside demo only. Real exports are optional gates
   behind `AIRL_SPIDER_DIR` and skip when absent.
4. No emoji in UI text or code; short comments that say why; match the surrounding style (plain JS/JSX, CSS in `styles.css` or inline `sx`).
5. Chained `setState` calls use the functional form (React 18 batching, HANDOFF.md).
6. Commit small and often on your own branch; the commit message names the story ids (`SP-nn-nn`) covered.
7. Do not edit shared files outside your own area beyond a one-line registration (`package.json` script, one CI line, the `App.jsx` mixin
   list). Add your npm script and CI step each on its own line; the integrator resolves conflicts keep-both.
8. Honest reporting: finish with a table story id -> done / reused existing / open (reason). Never claim a story that has no test or that you
   did not see working.

## Tooltips and right-click help (every control)

Every control of the shell and of every window shows a tooltip (500 ms hover or keyboard focus) and its right-click menu offers **What is this?**.
Nothing to wire per control: one delegated layer (`quick/TipLayer.jsx`, `quick/QuickAccess.jsx`) reads, in order, `data-tip`, `title`, `aria-label`, the
`<label>`, `placeholder` and the visible text (`logic/ctrlName.js`); the help scope is `data-help`, then `data-ctx`, then the feature id of the window the
control sits in, then the main tab (`logic/helpFor.js`, falling back to the F38 documentation hub). Write a `title=` (en + id string) on a control whose only
content is an icon or a bare input. The coverage audit is generated from the registry, never listed by hand: `node scripts/test-ws-w3.mjs` (every feature has a tip
text and an existing help target) and `scripts/ws-w3-ui/audit.mjs` (opens every window and every shell zone, fails when a control has no name or a window has no
What is this?). `scripts/ws-w3-ui/auditOpen.mjs` is the honest open list; it only shrinks. Windows with their own menu (the Gantt row menu, c11 `.c11-ctx`) keep it:
the generic menu skips an event whose default was prevented.

## Seeing the result

Mock parity: `UI_URL=http://localhost:33033 node scripts/ui-parity.mjs [top|left|right|bottom|all]` (`npm run test:ui-parity`) compares the live app with `docs/prds/four-panel-layout-mock.html` panel by panel on a Spider project from the Project folders shelf (SKIPs, exit 0, without one; ribbon mode and viewport are set the same in both). Rows are data in `app/scripts/parity/<panel>.mjs`: [id, mock selector, live selector, props, opts], 1 px tolerance. It prints `PASS|FAIL panel/mode row mock=... live=...` and exits 1 on a FAIL. A live extra after the mock part is allowed; an extra that moves a mock box fails. On a FAIL re-measure by hand first: it is a table error or a real gap.


`npm run dev` (port 33033) locally, or the preview deployment (docs/ops/DEPLOY.md). Every feature opens from the Project Window.

## Build clusters (who builds what)

| Cluster | Scope | Screens | i18n module | Test script |
|---|---|---|---|---|
| w1 | Workspace foundation: Project Window, dockable windows, project shell | F02 U01 U02 | `i18n/ws/w1.js` | `test-ws-w1.mjs` |
| w2 | Workspace panels: left rail + navigator, right inspector, bottom panel, header, activity centre | U03 U04 U05 U10 U11 | `i18n/ws/w2.js` | `test-ws-w2.mjs` |
| w3 | Workspace quick access: palette + hotkeys, drag and drop, multi-project, presets, discoverability | F28 U06 U07 U08 U09 U12 | `i18n/ws/w3.js` | `test-ws-w3.mjs` |
| c01 | Activity and data editing | F01 F09 F20 F24 F26 F49 | `i18n/ws/c01.js` | `test-ws-c01.mjs` |
| c02 | Calendars, activity types, links, structure | F03 F04 F15 F21 F61 F69 | `i18n/ws/c02.js` | `test-ws-c02.mjs` |
| c03 | Gantt, diagrams, signals | F06 F07 F22 F39 F52 F53 F55 F72 | `i18n/ws/c03.js` | `test-ws-c03.mjs` |
| c04 | Calculation options, RCS, reports, performance | F10 F18 F19 F23 F25 F41 F44 | `i18n/ws/c04.js` | `test-ws-c04.mjs` |
| c05 | Resources | F11 F14 F17 F51 F57 | `i18n/ws/c05.js` | `test-ws-c05.mjs` |
| c06 | Cost, materials, finance | F32 F58 F59 F64 F68 F73 | `i18n/ws/c06.js` | `test-ws-c06.mjs` |
| c07 | Import, export, interchange | F12 F13 F16 F45 F65 F70 | `i18n/ws/c07.js` | `test-ws-c07.mjs` |
| c08 | Versions, progress, control | F05 F31 F34 F36 F46 F54 F62 F67 | `i18n/ws/c08.js` | `test-ws-c08.mjs` |
| c09 | Risk | F43 F60 F63 F66 | `i18n/ws/c09.js` | `test-ws-c09.mjs` |
| c10 | Testing, documentation, help, reports | F08 F27 F29 F33 F37 F38 F42 F47 | `i18n/ws/c10.js` | `test-ws-c10.mjs` |
| c11 | Automation, platform, portfolio | F30 F35 F71 F74 F75 | `i18n/ws/c11.js` | `test-ws-c11.mjs` |
| c12 | Settings and appearance | F40 F48 F50 F56 | `i18n/ws/c12.js` | `test-ws-c12.mjs` |

## Dev harness and browsers

* Before the shell hosts a window, or to test one in isolation: `http://localhost:<port>/ws-harness.html?f=F03` mounts the real App and your
  descriptor's window over it with the real `api` (`app/src/workspace/dev/harness.jsx`, dev only, not in the build). `window.__wsApi` and
  `window.__wsApp` are exposed for tests.
* Playwright in this sandbox needs the matching browser build: run UI tests with
  `PLAYWRIGHT_BROWSERS_PATH=/tmp/claude-0/-home-user-yraverageSchedMate/7ff82e3e-9d3e-52d6-a882-e0251418c039/scratchpad/pw node scripts/test-....mjs`
  (the default `/opt/pw-browsers` lacks chromium 1243; the shim folder has it).
* Each builder serves Vite on its own port (`npx vite --port <port>`), never on 33033.
