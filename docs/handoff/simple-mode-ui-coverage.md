# Simple Mode browser coverage

> Continue in Solvarium by running `app/scripts/test-simple-mode-ui.mjs` on the candidate with Aside. Read the mapping below and use the pinned Riverside Depot version for schedule comparisons. Run `test-simple-mode-e.mjs` separately for the legacy sample and `test-planner-workflows-ui.mjs` for approval, rework, rejection, and run persistence.

PR #38 shipped the Board E sample and the older real-project board. PR #58 (`60ac4e0c5`) approved the Simple Mode workbench requirements and PR #63 (`957ddf821`) replaced the real-project renderer with `SimpleWorkbench`. PR #113 (`33e04fe70`) added the F218 progress workflow and live status pack. PR #222 (`1b3139822`) added review gates ahead of downstream workflow stages. [Board E handoff](simple-mode.md) · [Workbench requirements](../requirements/simple-mode-real-work.prd.md) · [Warp and OPS handoff](warp-ops-integrated-e2e.md)

| Earlier real-project assertion | Current coverage |
| --- | --- |
| Full startup, switch next to Mode, keyboard entry, Simple hides Full ribbon and rails | The same shell and keyboard checks run at 1440 and 1024 px. Workspace entry verifies Riverside Depot and its data date. |
| Cards came from the project, omitted unavailable sources, showed Gantt, cost/S-curve, and Progress report | The pinned Riverside project renders 30 activity rows and real Gantt bars, 14 computed DCMA checks, the live status pack, the planned S-curve and a populated F218 look-ahead. Skedy's baseline review names the missing variance. Progress entry is available before actuals are entered so planners can post them. Snapshots live in the project menu. The old conditional card inventory and consolidated missing-source note belonged to the replaced board. |
| Selected card preview held real results, opened a tab, and could close and reopen | Checks and Reports are live tabs. Skedy's result opens an activity-reference drawer and its action block collapses and reopens. Selecting a stage shows its settings and highlights it on the Workflows minimap. The original outline icon, preview-to-tab and pin controls are also exercised by opening the read-only sample from the current project's menu. |
| Minimap selected a card and panned, and the background fit the canvas | Workflows selects a stage from its outline, reflects the selection on the minimap, and verifies that Fit restores the canvas transform after zoom. The legacy sample's minimap opens the whole canvas, matching its original sample behavior. |
| Run computed CPM, levelling, DCMA and a comparison, with a run record | F9 preserves the already calculated schedule; a local WASM action block records its completed steps and changed activities. The workflow timeline shows real DCMA and WASM stages and records the rejected run and reason. The old `R-0001` display remains a sample concern. |
| Take over paused between steps, Hand back resumed, Stop prevented mutation, and Run again was offered | Read-only sample Take over, Hand back and Stop/Resume remain in `test-simple-mode-e.mjs`. Live Workflows halts at a review gate and rejects without committing or producing the approved report. `test-planner-workflows-ui.mjs` covers rework, approval and persistence. Live Skedy rerun creates a separate result without changing the schedule. A manual mid-call pause of an individual local WASM action has no equivalent control in the approved Workbench. |
| Duration/overload/moved diff before Apply; Apply updated the live project and Undo reverted it; Discard stayed non-mutating | A real proposal renders both durations, a reduction to zero overloads, affected activities and a populated comparison table. Compare applies a 93 → 107 working-day change with shifted activities and updated health metrics. Undo restores all activity start/finish dates and the health metrics. Discard leaves the schedule unchanged and offers no Undo for the discarded proposal. |
| Side by side entered Full F208 and back; real Skedy response and product wording; geometry and errors | Open in Full displays the same comparison in F208; Discard closes F208 and the keyboard shortcut returns to the same schedule. “What is critical?” produces a real schedule answer with activity IDs. The checks also cover Skedy wording, chat/canvas/inspector bounds, status bar clearance, scrolling and runtime errors. |

The Workbench-level Discard regression was reproduced when both comparison decisions triggered the applied banner. Compare now reports its decision to the caller. The Workbench presents Undo after Apply, and the F208 window closes after either decision.

Open in Full could lose F208 when the window host restored the active project's layout after the window had been opened. Simple now loads the active project's layout before opening its Full feature window. The targeted state test verifies that order.

At 1024 px the Workflows filters intercepted clicks on the minimap button. When the canvas itself is narrow, the controls now use separate rows and the minimap opens below them.

The isolated Aside run passed both viewports with zero page or console errors. The Simple Mode state suite passed 54 checks. The Planners Workflows browser regression also passed, covering execution, rework, approval, rejection and persistence. Browser and state logs are under `~/.local/share/solvarium/report-redesign-implementation/qa/final-gates/simple-workbench-clownfish/`.

For focused verification, start an isolated loopback app with its test API and run from `app/` with Node 24 and an installed Aside app.

```sh
ASIDE_EXECUTABLE="$HOME/Applications/Aside.app/Contents/MacOS/Aside" \
UI_URL=http://127.0.0.1:48725 \
node --import ./scripts/lib/aside-test-runtime.ts scripts/test-simple-mode-ui.mjs
```
