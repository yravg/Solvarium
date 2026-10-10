# Spider support baseline, 10 Oct 2026

Read-only measurement on `main` (working tree shared with other sessions that had uncommitted edits). No source file was changed.
Client files are named neutrally: `spider-json-a` and `spider-sprj-a` are two files of the owner's "SP Demo" library folder, a 1 km road project (about 17 to 21 activities, 16 resources). Nothing was copied into the repo.

## 1. Suites (from `app/`)

| Suite | Result | Checks |
|---|---|---|
| test:spider-minute-cpm | pass | 156 |
| test:spider-golden | pass | 59 |
| test:spider-floats | pass | 185 |
| test:spider-rsc | pass | 79 |
| test:spider-app | pass | 232 |
| test:agent-spider | pass | 64 |
| test:spider | pass | 50 |
| test:engine | pass | all |
| test:projects | pass | all |
| scripts/test-sprj.mjs | pass | 159/159 real .sprj files decode; also passes the Bridge_link check |
| scripts/test-spider-library-ui.mjs | pass | 15 checks, against the dev server on :33033 |
| scripts/test-spider-ui.mjs | FAIL | 10 checks pass, then `page.click: Timeout 30000ms exceeded. waiting for locator('[data-testid="gt-unit-d"]')` (test-spider-ui.mjs:88). Repeated on a second dev server: same failure. |

Notes on the one failure:
- The Gantt columns before it pass (minute dates, float in hours, critical flag, drag in hours). Only the hours/days unit chip `gt-unit-d` is not found.
- `src/views/GanttTab.jsx` has uncommitted edits (a "days" toggle `ws.q.tg_days`, `gantt-modes` testid) from another session. This is the likely cause, not a regression of the Spider logic. Re-run once that session commits.
- Every fixture gate of the Spider suites SKIPS: `AIRL_SPIDER_DIR` is unset and `scripts/fixtures.local.json` has no `spider-*` keys. So the 100 % match against real Spider exports is not exercised on this machine. Only synthetic hand-computed cases ran.
- `app/library.local.json` does not exist; the library defaults to `AIRL_P6_DIR`, which contains the `SP Demo` folder (102 Spider files: 86 .sprj, the rest .json).
- The pre-existing dev server on :33033 (not started by me) served raw `/node_modules/react/index.js` ("does not provide an export named 'default'") when queried late in the run, so the page did not load. A fresh `vite --port 33034` worked and was used for the file probes, then stopped. Likely a stale Vite dependency cache or another session's `perf.config.mjs` edit.

## 2. Real Spider files through Projects > Project folders

Both open in about 2 s from the "Spider Project" category with Open. Both show the import note "Spider source kept (32-36 KB): minute CPM, floats, drag and RSC levelling are available", the header chip "Spider", the status "BASELINE · SPIDER CPM" and the stamp "Calculation: Spider minute CPM". No page errors.

Files:
- spider-json-a: `.json` export with costs, 17 activities, USD 790k, 5 crews, 4 participants, RBS with 17 nodes.
- spider-sprj-a: native `.sprj` (decoded by the sprj reader, shows as "SPJ"), 21 activities, USD 0, 5 crews, 0 participants.

### Per window

"Shows" means the window displays data that came from the Spider file. "Empty" means the window opened with nothing for this file.

| Window | spider-json-a | spider-sprj-a |
|---|---|---|
| Gantt (columns) | Shows: Spider minute dates (01/01/20 08:00 to 06/01/20 15:37), duration in hours, total float, free float, critical flag, drag; 17 rows | Shows the same set; 21 rows |
| Data tab | Shows: WBS navigator (4 phases), activities, resources with capacity and rate, predecessors / successors / assignments sub-tabs, saved filters | Shows: 21 activities in one "Other" node (no phase hierarchy), resources with capacity; rates are 0 |
| Dashboard | Opens; KPI strip shows 28.3 wd, USD 790k, Spider status | Opens; KPI strip 30 wd, USD 0 |
| F01 Activity properties (14 pages) | Data, Links, Resources (capacity and units), Resource production, Cost components (USD per resource), Calculated data show Spider data. Materials, Material sets, User fields, Switch/Trigger: none/empty. Notes: empty | Same pages; Resources and Production show data; Cost components all USD 0; Materials, Material sets, User fields, Switch: none. Performance and References pages did not open a separate body (the Data page stayed on screen) |
| F03 Calendars | Shows 1 calendar ("Work Calendar", 10 h Mon-Sat), used by 17 act / 16 res / 32 lnk; no exceptions | Shows the same calendar, 21 act / 16 res / 40 lnk; no exceptions |
| F11 Assignments (Resources) | Shows 91 rows (81 resource, 10 multi-resource), hours and cost per row; 0 productivity / skill / team rows | Shows 82 resource rows; cost column 0; 0 multi-resource rows |
| F21 Structures | WBS 1 (5 nodes with dates, cost, volume, hours) and RBS 1 (17 nodes) listed. No OBS and no MBS defined (Data tab offers OBS / MBS selectors, empty) | WBS 1 has one root only (start and finish, no cost); RBS 1 listed. OBS and MBS: none |
| F23 Project properties | Shows name, main calendar, critical-float limit (11 activities flagged); no target finish | Same (1 activity flagged) |
| F49 User fields | Empty ("No user fields yet") | Empty |
| F51 Crews, skills, teams | Shows 5 crews with members and USD/day, 2 skills, 4 participants; 0 team tables. Opens only after a delay of a few seconds (first probe at 1.8 s showed "not opened") | Shows 5 crews and 2 skills with USD 0 / day; 0 participants; 0 team tables |
| F57 Resource periods | Shows the project resources, but with the Riverside demo's data (LAB, EXC, PIL, ...) and no Spider periods | Shows the 16 Spider resources (grd, bld, scr, ...); no periods |
| F58 Cost centres | Empty ("No cost centres yet"); "4 components"; "House A example" loader is the demo, not Spider | Empty; "3 components" |
| F59 Materials | Empty ("0 materials"); "Riverside example CSV" loader is the demo | Empty |
| F68 Material balance / Material Gantt | Empty ("No materials or entries yet"); header dates are the demo's (15-Jul-24 to 20-Nov-24), not the Spider plan | Empty; header dates are the Spider plan (01-Jan-20 to 10-Feb-20, 33 wd) |
| F46 Earned value | Not Spider data: shows "Riverside Depot - new build", BCWS/BCWP/ACWP all 0 | Opened but output was cut off in the probe; not verified |
| F44 Levelling results | Empty ("No levelled plan on screen. Level first") | not captured |

OBS / RBS / MBS summary: WBS and RBS carry Spider data in both files. OBS and MBS exist as structure types in the app but hold nothing for these files.

### Gaps seen in the probes (candidates for the PRD gap list)

1. spider-sprj-a has no cost rates (USD 0 everywhere) and no participants; spider-json-a has both. Check whether the .sprj holds them and the decoder drops them, or the file simply has none.
2. spider-sprj-a collapses the WBS to a single "Other" node with 21 activities; spider-json-a has 4 phases.
3. F57, F58, F59, F68 and F46 show Riverside demo content or demo loaders ("House A example", "Riverside example CSV", "Riverside Depot - new build", demo dates) next to a Spider project. F46 and F57 on spider-json-a were not filled from the open project.
4. F01 Calculated data shows an unformatted float on spider-sprj-a ("Total float 4.014916666666666 d") and "Free float -1 d" on both files.
5. F01 Gantt shows the Spider duration in hours (47.6 h) while the F01 / Data views show the day-grid duration (5 d): two units for one activity.
6. F01 pages Performance and References did not switch the body on spider-sprj-a.
7. User fields (F49, F01 page 9) and Switch/Trigger are empty on both: either the files define none or the Spider reader does not carry them. Not determined.
8. Real-export gates (CPM parity, golden, floats, RSC) all SKIP here; set `AIRL_SPIDER_DIR` and the `spider-*` keys in `app/scripts/fixtures.local.json` to run them.

## 3. How this was measured

`npm run <suite>` for each suite, `node scripts/test-sprj.mjs`, the two Spider UI scripts, then a throwaway Playwright probe (scratch folder, not committed) that opens each file from the shelf (`lib-file-<name>` > Open) and dispatches the `airl-ws-open` event for each window id, reading `ws-pane-<id>` text. Window ids follow `src/workspace/catalog.js` (F49 is User fields there, F58 Cost centres, F59 Materials, F68 Material balance).
