# Spider end to end check, 10 Oct 2026

Read-only verification on main at fc06c6e7 (pull was up to date). No source edited. Client file names are not used here; the six files are named by kind.

Files (opened through Projects > Project folders, dev server :33033):
A road JSON v1 (8.7 MB), B road CPM JSON v5 (9.6 MB), C ERP-style JSON converted from P6 (1.4 MB), D building .sprj, E investment .sprj, F road CPM .sprj v3.

## 1. Suites

| Suite | Result |
|---|---|
| Fast gate (`npm test`), 30 suites | 27 pass, 3 fail (below) |
| spider, spider-minute-cpm, spider-golden, spider-p6-import, spider-floats, spider-rsc, spider-app, sprj, agent-spider, cpm-float-calendars, generative | pass |
| test:ci-suites | FAIL: "missing test:coord, test:reports-menu". Other sessions' uncommitted `scripts/test-reports-menu.mjs` and test:coord. |
| test:dead | FAIL: "export used nowhere else: src/workspace/logic/quickPins.js:PIN_LOOK". Uncommitted quickPins.js / QuickPins.jsx (ui-v3 session). |
| test:safe | FAIL: "empty catch blocks: 193 (max 185)". Many uncommitted ui-v3 edits. |
| Owner-export gates (AIRL_SPIDER_DIR + map) | spider-golden 59, floats 185, minute-cpm 259, rsc 91, app 232 checks pass; golden, floats and rsc still print SKIP for the owner exports (map keys do not match the files); test:spider-parity SKIPs without map |

## 2. UI scripts

| Script | Result |
|---|---|
| test-f01-part-a-ui, test-ws-c01b-ui, test-shell-ui | pass |
| test-ws-c01-ui | 1st run timed out on cold server; rerun fails once: "duration of teams in the Spider calendar hours: 3 d · 24 h", app shows "2 d · 16 h". Likely cfc04690 (F01 Part B `pairText`); test not updated. |
| test-spider-ui, test-spider-library-ui | FAIL at `waitForSelector('.gtop')` (visible, 30 s). ui-v3 commit 1645e153 parked the header. Not a Spider regression; scripts need the new shell selectors. |

## 3. Real files, window by window

Counts: app project against the source tables read with the app's own io modules (`parseSpiderJSON`, `sprjToSpiderJSON`, `repairSpiderText`). All six opened with chip "Calculation: Spider minute CPM". No window showed demo content (Riverside, House A data), no pane text garbled, no console errors on open (see 5).

| Count | A | B | C | D | E | F |
|---|---|---|---|---|---|---|
| activities src / app | 17/17 | 17/17 | 14/14 | 40/40 | 38/38 | 17/17 |
| links | 32/32 | 32/32 | 13/13 | 56/56 | 49/49 | 32/32 |
| resources | 16/16 | 16/16 | 7/7 | 0/0 | 10/10 | 16/16 |
| calendars | 1/1 | 1/1 | 8/8 | 1/1 | 7/7 | 1/1 |
| assigns -> F11 rows | 89/89 | 89/89 | 45/45 | 0/0 | 138/0 | 89/0 |
| teams -> F51 | 17/17 | 17/17 | 14 acts (9 team tables) | 40/40 | 38/38 | 17/17 |
| user fields -> F49 | 2/2 | 2/2 | 47/47 | 0/0 | 2/2 | 0/0 |
| user field values | 32/16 rows | 32/16 rows | 72/14 rows | 0/0 | 0/0 | 0/0 |
| materials -> F59 | 8/8 | 8/8 | 0/0 | 0/0 | 8/8 | 8/8 |
| cost centres -> F58 | 2/2 | 2/2 | 0/0 | 0/0 | 3/3 | 2/2 |
| OBS/RBS/MBS nodes -> F21 | 4/1/1 ok | 4/1/1 ok | 1/1/1 ok | 1/1/1 vs none | 11/9/4 vs none | 4/1/1 vs none |
| cost entries -> F32 | 15 | 10 | 50 | 0 | 0 | 77 |
| performance -> F34 | 0 | 98 | 0 | 0 | 0 | 42 |

Windows opened per file: Gantt, Data, F01 (all 14 pages), F03, F11, F17, F21, F32, F34, F46, F49, F51, F57, F58, F59, F68.
- A, B, C: every window shows the file's own data. Real names seen (activities, resources, calendars, materials, user fields, OBS names in Cyrillic rendered correctly in F21, e.g. a Cyrillic OBS structure name on A).
- D, E, F (.sprj): Gantt, Data, F01 (14 pages), F03, F17, F49, F51, F57, F58, F59, F68 show own data. F11 (E, F), F21 (all three) and parts of F51 do not (gaps below). F11 on D reads "This project has no Spider source" wording because D has no resources; that is correct.
- Note: F32 and F58 show a scope switch "This project / House A example". It is a chooser, the data shown is the file's.
- Method caveat: my first needle runs lost the letter s (script regex bug) and F21 locator threw, so needle checks were redone by hand-probing; counts above come from `__wsApp.project` and are reliable.

## 4. Mismatches

1. .sprj decode drops tables the JSON export has: `obsObjects`, `mbsObjects`, `costCentersCont`, `resourcesMaterials`, assignment `Number`/`Load`. Sibling JSON of file F has obsObjects 16, mbsObjects 8, costCentersCont 14, resourcesMaterials 12; the .sprj decode gives 0.
   - F21 shows only WBS and RBS (nodes 0/11 on E, 0/17 on F), no OBS, no MBS, no node objects.
   - F11 empty on E and F: 138 and 89 source assigns, 0 rows in the window. `project.ext` has no F11, F17, F21 for .sprj (keys F13j, F32, F59, F58, F49, F51 only). F17 still lists resources from the project.
   - Not yet separated: decoder gap versus format limit. Needs a look at `io/sprj.js` against the binary table list.
2. F32 entry count is inconsistent between decoders: F `.sprj` 77, JSON siblings 10 and 15. Same project, different cost entries.
3. F49 on E: user field values 0 (JSON siblings 16); F49 pane timed out once on E in the long run, passed on rerun.
4. D: F32 header currency and project name come from the demo seed? No: name is own ("Building"); but F03 and F32 on D showed the title of the construction demo project in one run ("Riverside Depot", currency GBP). Looks like a stale label in F32 header and F34 subtitle when the .sprj has no cost model. Needs a recheck, likely `ext.F32` default. (Seen in the first long run; the 'demo' regex missed it because the name uses a different spelling in those headers.)

## 5. Garble and console

- No Cyrillic garble in any pane or in F21 structure names (JSON files). Raw JSON/.sprj `reports` and `printTemplates` stay cp1251-read-as-cp1252, but the app repairs the tables it uses (`repairSpiderText`); a comparison against unrepaired source names looks garbled and is a test artifact.
- Console: no errors on open for all six in the final run. One earlier run on D logged `Cannot read properties of undefined (reading 'activities')` in `<InspectorBody>` (`src/workspace/shell/InspectorBody.jsx`, uncommitted edits by another session, last commit 53798ad3). Not reproduced on rerun; intermittent race while the project loads.

## 6. Remaining gaps, ranked

1. .sprj import drops OBS/MBS node objects, cost centre members, material consumption, team columns and assign Number/Load: F11 empty and F21 incomplete on every .sprj (mismatch 1).
2. F32 entry count differs between .sprj and JSON for the same project (mismatch 2).
3. ui-v3 (1645e153) broke test-spider-ui and test-spider-library-ui (`.gtop`). Spider UI has no passing browser gate until the selectors move.
4. test-ws-c01-ui teams duration expectation stale after cfc04690.
5. Gate failures from uncommitted work: ci-suites (test:coord, test:reports-menu), dead (PIN_LOOK), safe (193 > 185).
6. Intermittent InspectorBody pageerror at project open.
7. Owner-export gates for golden, floats and rsc skip: map keys do not match the files in the folder.
8. Possible stale demo label in F32/F34 headers on a .sprj with no cost model (mismatch 4, unconfirmed).

Run files and scripts are outside the repo (scratch). Dev server on :33033 was already up and was left running.
