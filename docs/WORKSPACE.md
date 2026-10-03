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
   (1.8 MB budget: lazy windows and no new heavy dependency), the i18n tests if you added strings.
3. No client data in the repo (names, activity codes, file names); synthetic or the Riverside demo only. Real exports are optional gates
   behind `AIRL_SPIDER_DIR` and skip when absent.
4. No emoji in UI text or code; short comments that say why; match the surrounding style (plain JS/JSX, CSS in `styles.css` or inline `sx`).
5. Chained `setState` calls use the functional form (React 18 batching, HANDOFF.md).
6. Commit small and often on your own branch; the commit message names the story ids (`SP-nn-nn`) covered.
7. Do not edit shared files outside your own area beyond a one-line registration (`package.json` script, one CI line, the `App.jsx` mixin
   list). Add your npm script and CI step each on its own line; the integrator resolves conflicts keep-both.
8. Honest reporting: finish with a table story id -> done / reused existing / open (reason). Never claim a story that has no test or that you
   did not see working.

## Seeing the result

`npm run dev` (port 33033) locally, or the preview deployment (docs/ops/DEPLOY.md). Every feature opens from the Project Window.
