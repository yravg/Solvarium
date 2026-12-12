# Handoff: Simple mode (chat + tabs, Now ↔ Levelled)

Updated: 2026-12-12. Branch `feat/simple-mode`, draft PR (not merged). Worktree `/Users/ricodmarlon/orca/workspaces/yravgSolvarium/trout`.

## Continue prompt

```
Repo: yravg/yravgSolvarium, branch feat/simple-mode (draft PR, do not merge without the owner).
Read first: docs/handoff/simple-mode.md, then app/src/workspace/logic/simpleMode.js, app/src/state/simple.js, app/src/views/simple/SimpleShell.jsx.
Next: owner review of the draft PR; then the open items below.
Checks (from app/): node scripts/test-simple-mode.mjs ; npm run test:rules ; npm run typecheck ; npm run build
Browser: SOLV_API_URL=http://127.0.0.1:9 npx vite --port 33071 --strictPort --host 127.0.0.1
         UI_URL=http://127.0.0.1:33071/ node scripts/test-simple-mode-ui.mjs   (1440 and 1024 wide)
```

## What it is

- A Simple | Full switch sits right after the Mode button in the top bar (`workspace/shell/SimpleSwitch.jsx`). Ctrl+Shift+M (Cmd+Shift+M on macOS) flips it. The choice is stored per user in the panels store as `header.simple` (sanitized to a boolean; default Full).
- Full is today's app. `App.jsx` returns `views/simple/SimpleShell.jsx` only when Simple is on; nothing else in Full's render changed except the switch in the header.
- Simple: quiet top bar (project name, the switch), Skedy's chat on the left (360 px, 300 px at a 1024 px viewport; tokens `--w-chat`, `--w-chat-narrow`), browser-style tabs on the right (Gantt, Resources, Reports by default; + opens Timeline, Dashboard, Data, Checks). Every tab has Open in Full, which switches to Full on the same view (`appStateFor` in `simpleMode.js`).
- Source chips under an answer open and close the references panel on the right.
- Levelling from the chat in Simple mode is a proposal: `state/agent.js` calls `simpleLevelPropose` instead of committing, and a Now ↔ Levelled tab opens next to the others with both plans side by side. Apply commits through the same `agentLevelCommit` the Full chat uses, with an undo step, closes the tab and shows the Gantt tab with an Undo button. Reject closes it and changes nothing. A proposal on a schedule that changed since is refused (stale), and a viewer cannot apply.
- A tab Skedy opened is held by Skedy ("Skedy is acting in this tab"); Take over gives it to the user (and stops a running turn), Hand back returns it.
- Open in Full on Now ↔ Levelled opens the new screen F208 (`features/F208.js`, `windows/F208Window.jsx`, locked in `app/scripts/fid-lock.json`), the same view with Apply / Reject.
- If something in Simple opens a floating window (`wsOpen`), Simple switches to Full so the window shows; Simple does not draw the window layer.

## Combined with #37 (Pipeline, F207), 2026-12-12

Owner choice: combine #37 (`claude/option-e-pipeline-canvas`) into this branch, #38 as base. #37's commits 2d4f69e89 and 7a90aad4a are merged unchanged (merge 2817b2e06).

- Two Simple | Full switches met: the app-wide one (this branch) and #37's own one inside the Pipeline window (overlay vs window, first mode from Home's density). The coordinator stopped without answering, so the worker chose option C: in app Simple the Pipeline is a tab (+ menu, `pipeline` kind), drawn in place with no overlay and no second switch (`embed` prop on `F207Window`); Open in Full opens the F207 window, which keeps #37's own switch. Options A (both as they are) and B (one switch, remove #37's overlay) remain open for the owner.
- Changed in #37's files: `F207Window.jsx` gains the `embed` prop (16 lines; the window path is unchanged); `logic/pipeline.js` uses the shared `csvCell` from `util/csv.js` (test:shared-utils).
- Fixed on this side: a screen opened from outside the app (`airl-ws-open`) while in Simple was dropped, because only WindowHost listens; the Simple shell now switches to Full and opens it.

## Status

| Item | State | Evidence |
|---|---|---|
| Switch, shortcut, stored choice | done | `test:simple-mode` (41 checks), `test:simple-mode-ui` |
| Chat left 360 / 300 px, tabs right, no overlap, no horizontal overflow | done | `test:simple-mode-ui` at 1440 and 1024 |
| Open in Full per tab (same view) | done | UI test: Resources tab lands on the resource Gantt in Full |
| References panel from source chips | done | UI test |
| Take over / Hand back | done | UI test |
| Now ↔ Levelled, Apply, Reject, Undo | done | UI test on Riverside Depot: finish 20-Nov-24 → 10-Dec-24 → Undo 20-Nov-24 |
| Pipeline (F207) as a Simple tab, Open in Full = F207 window | done | UI test: 19 cards in the tab, no overlay, one switch |
| F208 in Full | done | UI test, `test:fid-lock`, `test:workspace`, `test:registry` |

## Open, with a recommendation

- Only levelling from the chat opens a comparison tab. Other Skedy edits keep their Apply / Reject buttons in the Simple chat. Recommendation: route `q:optimize` the same way next.
- Open tabs are not remembered across a reload; only Simple or Full is. Recommendation: keep it so until the owner asks.
- `app/package.json`, `app/scripts/ci-suites.mjs`, `.github/workflows/test.yml`, `whatsNew.js`, `fid-lock.json`, `docs/registry/` were edited here while a stale coord claim of `claus-w2-lead` holds them (coordinator approved, 2026-12-12). This branch may need a rebase if that branch lands first.

- F207 is taken by draft PR #37 (`claude/option-e-pipeline-canvas`, "Pipeline"), so this screen is F208. If #37 is dropped, F207 stays unused: numbers are never reused or filled.

## Known failures (not from this branch: same failing checks on origin/main 69b51b4a1)

- Fast gate: 14 suites red on main and here with identical failing lines: analysis-i18n, pl3-tia, engine-rs, ws-c11-server, bridge-rs, surface, ws-c07, run-tests, shell-map, p6-dates, pl2-reports, plg-schema, ws-w2, key-storage.
- `test:perf-budget`: initial JS over the 1347 KB budget on main (1361 KB); this branch adds the switch, the mixin and the strings to the entry chunk.
- `test:ui-props`: `dialogFocusTrap` in the random run on main and here (scripted part passes). Port 33033 is the desk (caddy) on this machine, so run it with `UI_URL`.
- `bench:gate`: calls `nproc` (Linux only); fails the same way on main on macOS.

## Not checked

- No real AI model was connected; the chat used the rules route.
- Not viewed on Windows, in the Tauri desktop window, or on a phone (Simple does not change the phone digest).
- The surface map (`docs/registry/surface.json`) is crawler output and was not regenerated.
