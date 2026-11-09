# Handoff: P6 Mode (PM)

Roadmap: [../roadmap/p6-mode.md](../roadmap/p6-mode.md). PRD: [../requirements/p6-mode.prd.md](../requirements/p6-mode.prd.md). Evidence: PrimaveraP6 workspace `docs/p6-menubar/` (read-only).
Updated 2026-11-07 by the lead session after merging M2-M5; 2026-11-09 by agent p6m (M3, M5, M6 on wave/p6m).

## Status

| Step | State | Evidence |
|---|---|---|
| PRD (21 rows, decisions M1-M10) | done | this commit |
| Roadmap | done | this commit |
| M0 Canvas | done | 13 boards, lint 13/13, renders ok; e4f6faf3e + 0331fc50b; https://claude.ai/artifact/TiE8aeESqGjw9rgpjdcV3u |
| Mode tab (the frame every mode plugs into) | done | 9649e8b68, merged dc0fdb8d3: `logic/modes.js` MODES with `menuBar` / `layoutGroup` hooks, Mode tab after Home, test:mode-tab 48 |
| M1 Frame (+ menu icons PM-025, Menus dropdown icons PM-026) | done | 425e7bb14 (Antigravity); P6 menubar with 213 live rows, AWPRNX enable pure function, icons in gutter (PM-025, PM-026), 4 wired actions (Open Layout, F19, Help, What's New), greyed tooltips, Solvarium return menu, ARIA & Alt+key shortcuts; 613 unit checks, browser smoke on 33103 green |
| Action registry | done | f62966194: one `p6mode/actions<Menu>.js` per P6 menu, merged by `actions.js` |
| M2 File + Edit + Help + shortcuts | done | 02911370f (Cursor, after OpenCode Go froze twice at a prompt). File 13 wired / 2 grey, Edit 20 wired / 3 grey, Help 4 wired. PM-020 partly: those menus' keys only, five clashes won by P6, shadowed commands on the Solvarium menu. Redo is not a P6 row. |
| M3 View + mechanics | done | c5abec4a6 merged f30e5e4c3 (43 of 105). Finished 2026-11-09 by agent p6m on wave/p6m: 81 of 105 View leaves wired, 24 grey with reason; PM-023 mechanics in `p6mode/mechanics.js` (live toggles, one-of radios, split items with presets, numbered Recent Projects 1-4 + More..., optional short menus). Reset the Toolbars asks P6's question (PM-022). Unit `scripts/test-p6mode-m3.mjs` (286 checks, chained from `test:p6mode`); browser smoke on :33161 (Show on Top radio, split arrow, 20 toolbars, Reset prompt default No, Details docks the bottom panel, short form + »). |
| M4 Project + Enterprise | done | c9d29d13d merged cae525155: Project 9 / 12, Enterprise 18 / 21 wired. PM-021 guard fixed in menuItems.js (5ce4b71db): a row greyed by its letter has no run; test over every such wired row. |
| M5 Tools + Admin + prompts | done | d22c9bd66 merged f42ca0cc4 (Tools 15 / 24). Finished 2026-11-09 by agent p6m: Tools 17 / 24, Admin 3 / 4. Schedule F9 / Level Shift+F9 run the engine via barActions `calc` -> `shellCalc` (PRD PM-015: the version's F19 profile; F19 / F18 first only when "show before" is set). Monitor Thresholds fixed to F52 (was F23 Project properties). Keys F9, Shift+F9, Alt+F1, Shift+F12 added (PM-020 done). Prompts (PM-022): Close All and Reset the Toolbars through the shared Confirm, Open Layout = P6BP-305, Report Wizard cancel not applicable. Unit `scripts/test-p6mode-m5.mjs` (38 checks, chained from `test:p6mode`); browser smoke: F9 ran CPM and opened the F10 report, Ctrl+W asked the P6 question, Esc = No. |
| M6 Dialog parity | partly | 2026-11-09, agent p6m on wave/p6m: the 74 P6 dialog rows open a Solvarium window or dialog (64) or are grey with a reason (10); Bottom Layout Options opens Customize Activity Details (BottomPanel listens on the view bus key `p6bp.customize`); Activity / Resource Usage Profile open F14 on its profile tab; Admin Financial Period Templates opens F77; Project > Thresholds F23 -> F52; 66 menu rows checked against the P6 toolbar of the same caption. Unit `scripts/test-p6mode-m6.mjs` (154 checks, chained from `test:p6mode`); browser smoke: Bottom Layout Options opened the dialog. Open: controls per `menu-dialogs.md` + `dialogs/<FORM>.outline.txt` (not on the VPS, not in the repo). |

## Inputs (both arrived)

- `menu-dialogs.md` + `dialogs/<FORM>.outline.txt`: arrived 2026-11-07 (228 items, 66 forms; PM-030). Forwarded to the canvas worker.
- `solvarium-gap.md`: arrived 2026-11-07 (202 items: 51 Yes / 106 Partly / 45 No; clashes Ctrl+E, Ctrl+R, F7, Ctrl+F1, F10). Forwarded to the canvas worker; M1 folds its verdicts into `menu.js` (PM-031).

## Related

- Mode-tab session kickoff: `mode-tab.md` (the Mode switch grows to Spider Project and PlanLab there).
- Spider evidence for a later Spider Mode: `E:\dev\Spider Project\rea-spider-mode\REPORT.md`.

## Workers

Owner (2026-11-07, this session): Antigravity Gemini 3.8 Flash (medium or high) is allowed, and a task may move to Antigravity or Cursor when OpenCode Go is slow. M1 runs on Antigravity because OpenCode Go returned prefill_cap_refused on the canvas and stalled on p6bp-232. M2+: OpenCode Go first, then Antigravity or Cursor.

## Known leftovers

- Worktree p6bp-w5 holds uncommitted, untested edits from the manager's stopped duplicate M5 worker (`gen-p6menu.mjs` fills null P6 ids from menu-dialogs.md, rewrites of actionsTools / actionsAdmin and test-p6mode.mjs). Kept as input for M6; review before use.
- OpenCode Go workers stop at a permission prompt when they read outside their worktree. Wave inputs were copied into each worktree under `.checkpoints/ctx/` (git-excluded). A wider `opencode.json` was refused by the auto-mode classifier.
- `p6mode/keys.js` runs a P6 key even when the crawl letters grey its row (commented shortcut there); F9 / Shift+F9 guard themselves (no project = nothing runs).

## Menu / toolbar alignment (owner decision 2026-11-09, agent p6m, branch wave/p6m-align)

In P6 the menu item and the toolbar button of one command open the same dialog; the four mismatches now follow that.

| Command | Menu and P6 toolbar now | Why |
|---|---|---|
| Enterprise > OBS | F21 Structures, opened on the first OBS (`props.type = 'OBS'`); an OBS shows a "User access..." button that opens F74 | F21 is the only window that edits the OBS tree (add / remove / nodes, responsible); F74 has users and access rights but no OBS. The command is not split: access is a link from the OBS window. |
| Enterprise > Resource Curves | both grey, same reason ("No resource curve dictionary: the curve (Uniform, Front, Back, Bell) is picked per activity in the Inspector") | Neither F17 (resource master) nor F57 (resource periods) lists or edits curves; curves are fixed shapes in `logic/curves.js`, picked per activity in the Inspector. Nothing to open without inventing a dictionary. |
| View > Collapse To... | both ask "Collapse to" (`p6mode/CollapseToDialog.jsx`): the levels of the structure the Gantt shows (`lensModel` over the group keys), default the level shown now else the deepest, OK / Cancel; OK runs the Alt+N command `wbs-level-N` | P6 asks the level in TfrmCollapseTo. Toolbar spec `act:collapse-to`, barActions `collapse-to` -> `p6mode/collapseTo.js`. P6 Confirm look (p6bp-dlg, useDialog): OK focused, Enter in the list = OK, Esc / backdrop = Cancel. Own React root, so it works from the ribbon too. |
| View > Launch > Private / Public Documents | both grey, same reason ("P6 opens the file from its document path; a browser cannot open local paths") | No target window. The toolbar spec `na:r_launch` (new `na:<key>` kind in styleBars.js) and the menu REASONS share the key. |

Evidence: `scripts/test-p6mode-m6.mjs` (181 checks: menu and toolbar resolve to the same target or the same reason for all four; Collapse To asks from both, OK collapses to the chosen level, Cancel and an out-of-range level do nothing). Browser smoke on :33161: Collapse to listed the levels with OK focused, OK closed it, Esc cancelled; Resource Curves showed its reason; OBS opened F21.

## Next step

PM-030 controls: bring `menu-dialogs.md` and the 66 form outlines into reach (copy under `.checkpoints/ctx/`, git-excluded) and compare each Solvarium dialog control by control. Canvas: https://claude.ai/artifact/TiE8aeESqGjw9rgpjdcV3u (version 6, icons in).
