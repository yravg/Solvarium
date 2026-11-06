# Roadmap: P6 Activity Details bottom panel (P6BP)

PRD: [../requirements/p6-bottom-panel.prd.md](../requirements/p6-bottom-panel.prd.md). Live state: [../handoff/p6-bottom-panel.md](../handoff/p6-bottom-panel.md). Canvas: [../design/p6bp-canvas/](../design/p6bp-canvas/).
Written 2026-11-07 by solvarium-manager under the owner mandate (`.checkpoints/manager-mandate.md`). Changes only when the scope changes.

## Goal

Every option of the Primavera P6 Activity Details panel works in Solvarium's bottom dock (U05): the sixteen P6 tabs, the header with Prev / Next, the Customize Activity Details dialog, a column chooser on every grid, the P6 button rule, and the data each tab needs, kept through XER and P6 XML import and export. Solvarium's look (B1 Neutral, tokens, light and dark, en and id), not P6's.

## Gap list (from the audit, 167 items: Yes 4 / Partly 63 / No 100)

1. The dock has five thin activity tabs; eleven P6 tabs are missing (Codes, Discussion, Expenses, Feedback, Notebook, Relationships, Risks, Steps, Summary, UDF, WPs & Docs).
2. No Customize Activity Details dialog, no header with Prev / Next and Project, no WBS-row greying, no column choosers.
3. General and Status show read-only text; P6 edits type, duration type, % complete type, calendar, WBS, primary resource, actuals, constraints.
4. Assignments are one summed number per resource; P6 has one row per assignment with role, lag, dates, units.
5. Predecessors / Successors cannot add, remove or change type; no Relationships tab.
6. Data the tabs need is dropped on import: task type, duration type, % complete type, physical %, expected finish, suspend / resume, roles, expense lines, memo topics, code descriptions; P6 XML drops codes, UDFs, steps, notebooks.
7. Status bar lacks Portfolio, Access Mode, Baseline, DB segments.
8. No P6 layouts (Classic WBS, Gantt Chart, Classic Schedule).

## Waves

Each wave is built by one worker in its own worktree branch off main (`p6bp-<wave>`), failing test first, gated by the manager (diff, area suites, `test:engine` 43 / 227), then merged on LOCAL main. Nothing is pushed without the owner.

| Wave | Rows | Observable acceptance | Depends on |
|---|---|---|---|
| W1 Frame | P6BP-001 to 011, 080 (dialog shell) | Dock shows the P6 tab registry; Customize Activity Details dialog moves, orders, applies and defaults tabs; header with Activity ID, Name (editable), Project, Prev / Next; right-click menu; WBS band and no-selection grey every control; old stored tab ids still open; shared column-chooser dialog component exists with a unit test. New suite `test:p6bp` green; `test:ws-w2` green. | canvas boards B01, B02 |
| W2 General and Status | P6BP-020 to 040, 140, 143 | Each General and Status control of the P6 shots edits the activity (one undo step) or is read-only as in P6; milestone and WBS states match the shots; the new fields round-trip through XER (`test:xer`, `test:xer-export` green); engine untouched (43 / 227). | W1 |
| W3 Grids | P6BP-045 to 072, 081, 141, 144, 148 | Resources grid one row per assignment with P6 columns, Assign Resources window, Remove; Predecessors / Successors with P6 columns, type editor, Assign / Remove / GoTo; Relationships two grids; column chooser per grid with the catalogue. `a.req` unchanged for every built-in project (engine result unchanged). | W1; catalogue for 081 |
| W4 Codes, Notebook, Steps, UDF, Summary | P6BP-090 to 100, 146 | Five tabs render from today's data (codes, memos, steps, F49 fields) and edit through the existing helpers; Summary numbers equal the Status box. | W1 |
| W5 Discussion, Feedback, Expenses, Risks, WPs & Docs, Tasks, CM Docs | P6BP-110 to 125, 142, 145 | Seven tabs render; posts, notes, expense lines and document rows save with the project version; risks assign from the register; Tasks and CM Docs listed off by default. | W1 |
| W6 Status bar and P6 XML | P6BP-130 to 135, 147, 149 | Status bar shows the six P6 segments where data exists; a P6 XML file with codes and UDFs shows them on the panel. | W2, W4 |
| W7 Layouts | P6BP-150 to 173 | Three presets set the columns, widths, band colours, row height and panel tab of the P6 layouts. | W1 to W3; Gantt table owners |

Order: W1, then W2 and W3 in parallel (disjoint files: General / Status vs grids), then W4 and W5 in parallel, then W6, then W7.

File split, so parallel workers do not collide:

- W1 owns `app/src/workspace/logic/panels.js`, `shell/BottomPanel.jsx`, `shell/BottomBody.jsx` (dispatch only), new `app/src/workspace/p6bp/` (registry, header, Customize dialog, column chooser shell), new suite `app/scripts/test-p6bp.mjs`, `app/src/i18n/ws/p6bp.js`.
- Each later wave adds its own files under `app/src/workspace/p6bp/` (one per tab), its own string file `app/src/i18n/ws/p6bp<n>.js`, its own suite `app/scripts/test-p6bp-<n>.mjs`, and one line per tab in the registry. Data-model changes: W2 the TASK fields in `io/xer.js`, W3 TASKRSRC and TASKPRED, W5 PROJCOST.
- Shared files (`package.json`, `scripts/ci-suites.mjs`, `.github/workflows/test.yml`, `CHANGELOG.md`, `whatsNew.js`) are edited by the worker in its branch; the manager resolves the merge.

## Added 2026-11-07 05:50 (owner)

| Wave | Rows | Observable acceptance | Depends on |
|---|---|---|---|
| W8 Two panels | P6BP-190 to 192 | Old Bottom panel restored as at 1e5d62137 beside Activity Details (default), per-project memory, switch; `test:p6bp-dock2`, `test:ws-w2`, browser `test-ws-w2-ui` + `test-p6bp-ui` | W1-W7 |
| W9 .plf reader | section M (rows from the spec) | Every sample .plf parses into a layout object with no unknown section left unreported | spec + samples |
| W10 .plf apply | section M | Applying a sample .plf sets columns, widths, group / sort, filters, bars, timescale and bottom panel as the sample's P6 screenshots show | W9 |
| W11 .plf writer | section M | Export of an applied layout re-imports to the same object (round trip) and opens in P6 (owner check) | W9, W10 |
| W12 .plf gaps | section M | Every option of the spec mapped or listed as not supported with the reason | W9-W11 |

Push rule (owner, standing): after a wave passes the manager gate (area suites, engine 43 / 227, build, single-file size, CHANGELOG, What's new) it is pushed to origin main. Never force push.

## Open questions (owner)

1. When should Duration Type, Expected Finish and Suspend / Resume move dates (engine change, D6)?
2. Should Discussion sync between users through the server (D7)?
3. Is a contract-management link wanted at all (P6BP-125)?
4. Approve the canvas boards before the look of W4 to W7 is final.
