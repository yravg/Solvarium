# Workspace layout lock: unlock from a blocked drag and the status bar

> Continue yravg/Solvarium on `feat/ws-lock-unlock`. Read this file, `app/src/workspace/quick/QuickCore.jsx` and `app/src/workspace/logic/presetOps.js`. Run Node 24 in `app` with `node scripts/test-ws-w3-ui.mjs` (section `u09`) and the AGENTS trust ladder.

| Status | Evidence |
| --- | --- |
| Done | A locked layout (U09 "Lock the layout" pref, or a viewer) still refuses the drag, but the refusal now answers: a toast says the layout is locked and its action button reads Unlock; a viewer gets the viewing-only notice with no action. |
| Done | The status bar shows a `Layout locked` chip while a planner's lock pref is on; clicking it unlocks in one step (same helper as the toast: `unlockLayout`). |
| Done | `toastAction(text, fn, ms, label?)` carries an optional action word (`actionLabel` on the toast object, ActivityCentre renders it, default stays Undo). |
| Done | u09 UI section: refused drag offers Unlock, chip appears and goes, unlocking lets the same drag move the window, U09 can lock again, viewer gets the notice without Unlock. |
| Open | Desk rebuild and signed-in desk re-test. |

## Root cause

The owner's report was "kita masih tidak bisa drag window nya" on the DEMO-RIV Calendars (F03) window. The window was docked in the centre zone with `airl.ws.U09.locked=true` and `airl.ws.U09.active=viewer` in his browser's localStorage: the Viewer workspace preset had been applied earlier. In that state `QuickCore`'s window capture `pointerdown` listener calls `stopPropagation` and `preventDefault` on `.ws-grip, .ws-tab` and on a title that is not a button, and `quick.css` hides the grips and dock/float buttons. Nothing on screen said the layout was locked, so the drag looked broken. With the pref off the same drag floated the window (560 x 420 at the drop point).

## What changed

- `app/src/workspace/logic/presetOps.js`: `layoutLocked(app)` (viewer or pref), `canUnlockLayout(app)` (a planner's pref lock) and `unlockLayout(app)` (sets the pref false and bumps `wsRev`).
- `app/src/workspace/quick/QuickCore.jsx`: the locked capture handler now calls `toastAction` with `Unlock` for a planner, `toastNote` for a viewer, after blocking the drag; `locked` uses `layoutLocked`.
- `app/src/state/schedule.ts`, `app/src/App.tsx`, `app/src/workspace/shell/ActivityCentre.jsx`: optional toast action label (`_toastLabel` -> `actionLabel`).
- `app/src/workspace/ShellChrome.jsx`: status bar chip `ws-sb-lock` while `canUnlockLayout(app)`.
- `app/src/i18n/ws/w1.json`: `ws.ps.lock_sb`, `ws.ps.lock_sb_tip`, `ws.ps.lock_dragged`, `ws.ps.lock_unlock`, `ws.ps.lock_viewer_drag` (en + id).
- `app/scripts/ws-w3-ui/u09.mjs`: the lock assertions above.

## Verification

- Lane worktree `/Users/ricodmarlon/orca/workspaces/Solvarium/ws-lock-unlock`, branch `feat/ws-lock-unlock` off `origin/main` 6db1f3c6a.
- Dev server `SOLV_API_URL=http://127.0.0.1:9 npx vite --port 41842` (502 on `/api/auth/me` opens the app without sign-in), then `UI_URL=http://localhost:41842` and the u09 section: all 40 checks pass, including the five new ones. The harness's own `start()` shows the onboarding welcome in a cleared profile, so the local run sets `solv.plannerOnboarding.v1` `{welcomeDismissed:true,checklistOpen:false,checklistMinimized:true}` before the section.
- The other ws-w3 sections that fail (f28, u06, u12, tips) fail identically on a baseline worktree at origin/main; ws-w1-ui is stale on both (no `ws-view-toggle`).
- Gates: `test:rules`, `test:workspace`, `test:shell`, `test:jsx-literals`, `test:css-raw-ratchet`, `test:i18n-parity-rows`, `test:cpm-props`, `test:engine`, `test-icon-button-a11y`, `test:a11y-i18n`, `npm run build`; `typecheck` leaves only the 27 pre-existing `scripts/verify-ui-focused.ts` / `node:*` type errors (no `@types/node` in the cloned node_modules).
- The lane needs three untracked pieces to build and test: cloned `app/node_modules`, the generated `app/src/engine/wasm/pkg`, and the desk's private `@yravg/extensions` (with `./charts`) copied over the public one.
