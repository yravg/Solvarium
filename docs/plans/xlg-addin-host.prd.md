# PRD / roadmap: Solvarium for Excel, the add-in host (every canvas board as one ribbon command)

Status: owner request 2026-10-24 ("create what we have built on the canvas, make engine if required in Rust, test and ensure
everything works with several demo projects; yes, add F114-F117 to the same add-in ribbon"). Design source:
https://claude.ai/artifact/TwihwkRJ1rZkiTetts3tDo (76 boards, 15 rows). Handoff: `docs/handoff/xlg-addin-host.md`.
Cards: `XLG-231..` (this PRD), `RS-XLG.n` for Rust ports (engine-rs/CHANGELOG.md).

## Goal

The canvas draws Solvarium as an Excel add-in: the spreadsheet itself (title bar, Quick Access Toolbar, native ribbon tabs
File .. Automate, name box, formula bar, grid, sheet tabs, status bar) with three extra ribbon tabs, each marked ADD-IN:

- **Solvarium** (rows 1-5): Sync (Push bar, Ripple, Sequence, Write back), Workbook (Link, Name map, NTP, Trace, Revisions),
  Scenarios (From chat, Compare, Book, Weather), Vessels (Map, Time-location, Utilisation, SIMOPS, Transit), Reports (Report,
  PDF, Deck, Export, Log).
- **Solvarium Field** (rows 6-12, 15): Standard (DSV book, HLV book, PLV book, Cut-offs, Rev diff), Logbook (Logbook, Charter,
  Downtime), Progress (Dashboard, S-curve, Registers, Punch), Field reports (Inbox, Extract, Review, To schedule), Crew & gates
  (POB, Actions, Gates), Templates (Standards, New book), Profiles (Vessels, Rates, Curves, Feeds, Forecast, Benchmark).
- **Solvarium Contract** (rows 13-14): Register (CDs, NTPs, Scope), Calculate (Calculate, Options, Extensions), Monitor
  (Countdown, Forecast, Driver, Path), Risk (Risk to CD, LD, Payments), Exhibit C (Checks, Submissions, Look-ahead, Disputes),
  Standard (Library, Rules, Apply).

Every board is one command; its UI is a task pane (right), a dialog over the sheet, or a sheet the add-in writes. Native
features stay where Excel has them (Name Manager and Trace precedents on Formulas, What-if on Data); Solvarium adds to them.

## Cards

| Card | What | Done when |
|---|---|---|
| XLG-231 (built a36449ad, e3be307d, 5eb1921b, 3129a6bd) | Add-in host window F144: Excel chrome, three ADD-IN tabs from one registry (`workspace/xlhost/ribbon.js`), the linked workbook in the grid (shared `XlGrid` with F115), command opens its feature as pane / dialog / sheet with `props.cmd`, Undock to a window, status bar in-sync line | every ribbon command of the canvas is in the registry; a command whose feature exists opens it; a missing one says which card builds it |
| XLG-232 (built: F114 push/ripple 7524c4db, F116 views 2471ca36, F117 map and linear views 7b9fce41) | F114-F117 inside the Solvarium tab (Push bar, Ripple, Write back, View as written, Map, Time-location, Report, PDF, Deck) | the four windows honour `props.cmd` and open from the ribbon on a demo book |
| XLG-233 (built 458bc83b, 7524c4db, c6910d36, 2c35c730, 6dade286) | Sync and Workbook panes (boards 3-11): F145 Sequence rules + Resolve break, F146 Write-back preview, F147 Link a workbook, F148 Name map, F149 NTP milestones, F150 Formula trace, F151 Revision compare | each pane shows the board's state on a demo book with hand-computed numbers |
| XLG-234 (built 7b9fce41) | Scenario and vessel panes (boards 12-20): F152 Scenarios from chat, F153 Scenario compare, F154 Scenario book export, F155 Weather windows, F156 Vessel utilisation, F157 SIMOPS board (permit + checklist), F158 Transit calculator; new pure cores ported to Rust | hand-computed cases; Rust = JS golden |
| XLG-235 (built 2471ca36) | Report panes (boards 21-25): F116 Report builder / PDF / Deck by cmd, F159 Export center, F160 Activity log | builder sections equal the screens; export center lists every writer; log lists every add-in write |
| XLG-236 (built 16567749, 5a91e17c) | Row 14 standards as Rules windows F137-F139 (finish the row 14 build) | XLG-187..206 ticked with commits |
| XLG-237 (built 517cfc05, 593e4d70, d47c95fd, 9298eade; open: 108 OCR needs an owner decision on tesseract.js, 135 Gantt marker waits for the GanttTab claim) | Field cards left open or partly built (XLG-24, 33, 39, 44, 49, 57, 58, 108, 121-123, 129, 135, 137, 138, 160-164) | each ticked with a commit, or stated why it stays open |
| XLG-238 (built 81b9ded4) | Demo projects: synthetic vessel campaign book (.xlsm), DSV, HLV and PLV books, CD book, loadable from Projects; `test:xlg-demos` runs every XLG core on each; `test-xlg-addin-ui.mjs` opens every ribbon command on each demo | all demos open, every command renders without an error boundary |

## Feature id plan (reserved, so parallel builders never collide)

F144 host. F145-F151 Sync / Workbook. F152-F158 Scenarios / Vessels. F159-F160 Reports. Existing: F114-F143.

## Rules

Workspace contract `docs/WORKSPACE.md`; pure cores in `app/src/analysis/xlg/`, hand-computed test first, Rust port in
`engine-rs/crates/solvarium-xlg` with golden files where a core computes numbers; strings in `app/src/i18n/ws/`; no client
data; every new `test:*` in `ci-suites.mjs` and `test.yml` in the same commit; push to main after each unit.
