# Handoff: P6-style toolbars

Roadmap: [docs/roadmap/p6-toolbars.md](../roadmap/p6-toolbars.md). Agent checkpoint: `.checkpoints/solv-p6-toolbars.md`. Committed on branch yravg/p6-toolbars by main-sweep (2026-11-02), rebased onto origin/main; `p6Key` now uses underscores to fit the ws key shape. Waits for owner OK before landing.

| Step | State | Evidence |
|---|---|---|
| 1 Fixture, failing suite | done | `app/scripts/test-p6-toolbars.mjs` failed on the missing module first, passes now |
| 2 Bars data and mapping | done | `logic/p6Toolbars.js`: 20 bars, 187 commands, 145 mapped, 42 disabled |
| 3 Icons | done | `logic/p6Icons.js`: 185 distinct hand-written SVG icons (the two usage spreadsheets sit on two toolbars each and keep one picture, as in P6) |
| 4 Ribbon wiring | done | `Ribbon.jsx ribbonBars`, `styleBars.js allToolbars / tbOn`, `test-p6-toolbars-ui.mjs` |
| 5 i18n | done | `i18n/ws/p6bars.js`: en and id. Other locales fall back to English like every shell table |
| 6 Old testids | done | all 87 old `rb-p6-*` ids kept (`oldTestids` in the fixture is checked); 10 with no P6 command moved to Solvarium Checks and Solvarium Tools |
| 7 Gate | done, 2 reds not from this work | see Gate below |

## How it works
- All toolbars = `maintain` on. `ribbonBars` puts the 20 first and passes every other toolbar through `allToolbars`: a command a showing P6 button runs leaves the later bars, a dark P6 button leaves it where it was, an empty bar goes, a bar captioned like a P6 one gets a " +".
- Ribbon mode (Maintain off) is unchanged except that a group's old P6-like bars are now the real P6 bars with that home group, and every old test id of the group clusters stays there.
- `rp.off` now means "flipped from the default": default-on buttons in it hide, default-off buttons in it show. `tbOn` is the one rule; Reset still works. The list cap went from 80 to 300.
- `G` draws `p6:<id>` as a colour icon. `p6IconOf` gives any item whose key or spec is a P6 command that command's icon, so AIRL, SP, Fuse buttons and header pins match. First P6 command with a spec wins.
- Dark theme is a root invert filter, so `svg.p6i` is counter-filtered in `a11y.js`.

## Disabled commands (42, tooltip "Not available yet")
Project: Work Products and Documents, Set Default Project. Assign: Steps. Edit: Dissolve, Spell Check, Private Documents, Public Documents, Discussion, Send, Monitor Selected Thresholds. Layout: New (a custom Tracking layout), Line Numbers. Action: Send Project, Check In, Check Out, Work Offline. Dictionaries: Stored Image, Activity Step Templates. Display: Enable Hints, Attachments. Standard: Refresh Data. Tools: Progress Spotlight, Progress Line, Top Down Estimation, Disable Auto-Reorganize, Summarize, Job Services, Timesheets. Top Layout: Hide Left Column, Hide Top Window (both Tracking commands), Arrange Children, Align Children, Chart Box Template. Move: Move Left, Move Right. Activity Critical Path: Backward Resource Driven Critical Path, the four Maximum Multiple Critical Path Count commands, Enable Group and Sort, Forward Activity Critical Path.

Also conditional: Fill Down needs a clicked cell, the three tab-group buttons need an open window; each says so.

## Mapped, but not one for one (owner to judge)
- Check Schedule: P6 filters the view to the failing activities. Here 14 of the 17 open the health checks window on its list of failures instead (F85 cannot open on one check or filter the view yet). Logic opens Cleanse, Out of Sequence opens F111, Settings opens the own-checks tab (P6 sets only three thresholds there).
- All code dictionaries (resource, project, activity, role, assignment) open F49 User fields and formulas.
- Timescaled Logic opens the Timeline view, not a separate diagram; Collapse To collapses to level 1, it does not ask for a band; Tracking opens F54 Control cycle; Project Checker opens the health checks, not key and rule violations; Admin Categories opens F49.
- Second Activities opens two versions side by side (needs a second version); Replace opens the find bar, where Replace is one toggle further; Open / Save / Save as of Layout open the Gantt layouts panel; Users and Security Profiles open F74; Report Modify / Import / Export / Groups open the F47 templates tab; Backward Activity Critical Path opens the Why? trace; Details toggles the right inspector; Activity Layouts and Tracking Layouts of Publish open F65; Merge All Tab Groups docks the focused window to the centre.
- Two old buttons changed: Move Left was dead and Move Right changed the outline level, neither promotes a row, so both are now disabled. Relationships opened Cleanse and now toggles the lines (Cleanse stays on Logic). Hide left keeps its old job and id, in Solvarium Tools. Publish Tracking Layouts no longer opens F62 (F62 stays on the Analyse toolbar).

## Shortcuts
Shown (bound to the same command): Ctrl+Z, Ctrl+A, Ctrl+P, Ctrl+F, F3, Ctrl+O, F9. Key bindings did not change.
P6 keys not shown because Solvarium differs: Level Shift+F9 (ours Ctrl+F9), Fill Down Ctrl+E (ours Alt+D), Commit F10 (ours Ctrl+S; F10 runs the favourite script), Local Help Ctrl+F1 (ours F1; Ctrl+F1 folds the ribbon), Spell Check F7 (F7 is Find), New Ctrl+N, Close All Ctrl+W, Replace Ctrl+R, Refresh F5, Enable Hints Alt+F1, Online Help Ctrl+Alt+F1, Reorganize (the form says Shift+F12, the vendor page Shift+F2; not bound here either way).

## Docking
P6 docks Project, Enterprise on the left and Assign, Edit, Move, Activity Critical Path, Check Schedule on the right. Here they stay in the ribbon; a user can drag any bar to an edge, there is no default dock. Default docking is a small `edges` default if the owner wants it.

## Gate
`node scripts/run-suites.mjs`: 253 of 255 green, build green. test:p6-toolbars, test:style-bars, test:shell, test:dead, test:ci-suites, test:jsx-literals, test:surface (static), test:i18n-parity-rows, test:ws-w2 green.
- `test:plg-packs` red: 3 of 28, the three .solx differ from a fresh build. Same 3 of 28 in the clean worktrees wt-hard-sec and lucid-nightingale, so not from this work.
- `test:acumen-risk-golden` red: 2920/2928 cells, evTotal and actRisk. Same result on a clean checkout of c7c9369fc with `fixtures.local.json` copied in, so not from this work.
- Fixed after the gate: Icons mode hid the sub-screen buttons' icons (`styles.css` rule now applies to text mode only; `shell-top.css` lays them in one row). All 243 ribbon buttons draw an icon. test:p6-toolbars, test:shell and test:style-bars rerun green; the full gate and build were not rerun after this CSS fix.
Labels follow the catalogue of 2026-11-01 (four runtime captions, corrected usage text); the data matches it by position, the fixture keeps the ids.

## Known limits
- 20 bars plus about 30 Solvarium bars wrap to about 6 rows at 1707 px. Open question: put the Solvarium ones behind More in All toolbars.
- A browser with a saved dragged order keeps it until Reset all toolbars.
- Redo and the Undo menu keep their stroke icons (views/UndoMenu.jsx not touched).
- `test:surface` with `UI_URL` (live crawl) not run: old ids of default-off buttons need Add or remove buttons to show, so the crawl may list them; add them to `offCrawl` if so.
- What's new entry P6-TB written. No registry record: toolbars are not a window or PRD row.
- Pre-existing, not touched: in All toolbars mode the sub-screen bar (`plan.subs`) draws an empty highlighted button.

Next step: owner review at http://localhost:33033 (Toolbar style > Icons), then commit.
