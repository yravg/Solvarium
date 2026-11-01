# Spec: next-light, the light pass window standard

51 windows hold the light pass verdict with no mockup (`docs/handoff/main-pages/jev-screens.md`). 5 boards set a standard per shape, 10 boards cover the highest scoring windows that do not fit it, 36 follow a standard with no board of their own. Design only; no app code changed.

Boards: `S\canvas\project\<Board>.dc.html`, each at the window's true size in `$preview`. Before crops: `S\before2\<Board>.png`, src `BEFORE:<Board>`, for the lead to upload and swap. Live app: main on 33081, Riverside Depot, 30 activities, A3 selected. In the Before crops the floating selection bar and the left panel hint are hidden, because they sit over the window; that bug is listed below.

## What every window does (the grammar)

1. Real window chrome, 32 px. The name lives there only; the repeated page title inside the window goes.
2. No black header band. F01, F20, F24 and F26 have one. Black is not a state (DESIGN.md).
3. Sub-screens are flat `Tabs`. Actions that belong to the whole window sit at the right end of the tab row.
4. One surface with rules. No card inside a card, no bordered box per section. `Section` headers at 11 px semibold, no capitals with tracking.
5. Commit actions sit in a 40 px footer: status on the left, Cancel then the accent button on the right. Exactly one accent button per window.
6. Type: 12 px body, 11 px labels and notes, 16 px only for a KPI value. All 15 boards measure 2 or 3 sizes (Jev counted 6 to 10 on these same windows).
7. Native selects become `Select`. Pills of two to five modes become `Segmented`. Tables are `Table`, 24 px rows, `dense` where columns are many.
8. The window's job fills the window: chart and table take the free height, side tools go in a fixed side column that scrolls by itself.

Global checks, per the owner's rules:
- 1024 px: the window clamps to the viewport (F14, F15, F69, F72, F03 are wider than 1024). A side column folds into `Fold` sections under the main area below 1100 px of window width; a table scrolls inside itself; the footer never scrolls away. No board draws this state.
- Long strings: one-line cells use ellipsis plus `title`. Long activity names, 40 character filter names.
- Keyboard: tabs with arrows, rows with up and down, Esc closes, every icon button has an `aria-label`. Row actions stay real buttons.
- No project open: the window shows `EmptyState` naming what it needs, not an empty table with headers. Server windows keep their signed-out text.

## The shape standards

| Board | Real window | Size | Rule the others follow |
|---|---|---|---|
| WindowForm | F23 Project properties | 860 x 640 | Context row, tabs, sections split by rules, fields on a 4 or 2 column grid with `Field`, footer. A readout sits next to the control that drives it. |
| WindowListDetail | F52 Signals & indicators | 1040 x 660 | Left `SideNav` 200 px with its add actions pinned at the bottom; the detail is a form with one footer. Selecting a row never moves the list. |
| WindowTable | F15 Links | 1260 x 800 | `Segmented` filters with counts left, search and Columns and CSV right, one table, properties pane under it, tools in a 248 px side column. |
| WindowChart | F14 Resource loading | 1280 x 740 | Controls in one row, `KpiBand` as one strip with rules, view tabs, chart takes all remaining height, legend in the footer. Row heights flex: the board removes the dead 100 px under the chart. |
| WindowReport | F85 Health checks | 980 x 660 | `KpiBand` first, method note beside it, tabs with exports at the right, one grouped table (rule column added). No window scroll, the table scrolls. |

## All 51

`std` = draws the standard. `board` = own board. `follow` = no board, follows the shape. Score and order are the Jev table's.

| Jev # | Window | Score | Shape | Treatment | Why it follows or needs a board |
|---|---|---|---|---|---|
| 22 | Admin · Plans (Projects sub-screen) | 1.27 | Table | follow | Three columns of inputs per tier: `Table sheet`, states loading, denied, error. Highest score but a plain fit. Not captured with data: it needs the server. |
| 32 | F89 Workspace home | 1.13 | Form | board F89 | 11 tiles of Open + Hide are really a table. |
| 33 | F101 Project menu dialogs | 1.11 | Form | follow | Small form with two notices. |
| 35 | F26 Bulk editing | 1.08 | Form | board F26 | Form on top of a live preview table, black band. |
| 36 | F31 Undo list and logbook | 1.06 | Table | follow | Filter chips, one table, footnote. |
| 37 | U12 Discoverability | 1.05 | Report | board U12 | Reference sheet, four columns of keys with no table. |
| 40 | F69 Interruptions | 1.02 | Chart | board F69 | A chart driven by a per-activity form, not by a control row. |
| 41 | F71 Script editor, library & recorder | 1.01 | List and detail | board F71 | An IDE: the editor sits below the fold today. |
| 42 | F178 Solver challenge | 1.00 | Form | follow | One `Select` and two sections. |
| 43 | F14 Resource loading | 0.99 | Chart | std WindowChart | |
| 44 | U06 Quick access | 0.97 | Form | board U06 | Three unrelated lists; two card columns of unequal height. |
| 45 | F10 Calculation report | 0.95 | Report | follow | See finding 2: opens docked 184 px tall. |
| 47 | F12 Export | 0.94 | List and detail | follow | Formats list, options detail. |
| 48 | F24 Filters and sort | 0.92 | Form | board F24 | Builder with two independent parts, black band. |
| 49 | F85 Health checks | 0.91 | Report | std WindowReport | |
| 50 | F56 Themes, accessibility and contrast | 0.91 | Form | board F56 | Eight long sections in one scroll, four tables. |
| 51 | F15 Links | 0.91 | Table | std WindowTable | |
| 52 | F159 Export center | 0.90 | Table | follow | Grouped rows with last run and Download. |
| 53 | F48 Fragnets & reference books | 0.90 | List and detail | follow | Copy form plus library list. |
| 54 | U05 Bottom panel | 0.89 | Report | board U05 | A panel, 760 x 380: tiles cannot fit, needs one strip. |
| 55 | F46 Earned value | 0.89 | Report | follow | KPIs plus one level table. |
| 58 | F42 Guided tutorials | 0.87 | List and detail | follow | `Stepper` is the list. |
| 60 | F23 Project properties | 0.87 | Form | std WindowForm | |
| 61 | F03 Calendars | 0.87 | List and detail | board F03 | Table on top of an editor plus a side column; a week grid. |
| 62 | F52 Signals & indicators | 0.86 | List and detail | std WindowListDetail | |
| 63 | F60 Three scenarios | 0.86 | Form | follow | Sheet tables inside sections, 11 selects to `Select quiet`. |
| 66 | U07 Drag and drop | 0.84 | Form | follow | Switches, drop zone, six notes. |
| 67 | F87 Knowledge base | 0.83 | List and detail | follow | |
| 68 | F55 Diagrams | 0.83 | Chart | follow | Left view list, chart fills. |
| 69 | F54 Control cycle and change control | 0.83 | Report | follow | Remove the duplicate action row: it repeats the tabs. |
| 70 | F59 Materials, sets and entries | 0.82 | Table | follow | |
| 73 | F74 Users, access rights, notifications & chat | 0.80 | Form | follow | |
| 75 | F39 Motion & feedback | 0.79 | Form | follow | |
| 76 | F43 SolvaRisk Analyze risks | 0.79 | Table | follow | Parameters above a sheet table. |
| 77 | F66 SolvaRisk Risk analysis (Monte Carlo) | 0.79 | Form | follow | Use the RiskInputs look for the setup tab. |
| 79 | F171 Store | 0.78 | List and detail | follow | Category nav, cards become rows. |
| 82 | U04 Context inspector | 0.77 | Form | follow | Narrow 380 px: single column, same `Field`. |
| 88 | F47 SolvaReport | 0.73 | Report | follow | Use the Reports board's look. |
| 91 | F32 Cost components | 0.72 | Table | follow | 8 selects to `Select quiet`. |
| 94 | F70 Command reference | 0.70 | List and detail | follow | |
| 109 | F09 Table | 0.64 | Table | follow | Keep the grid; only the top controls change. |
| 111 | F158 Transit calculator | 0.64 | Form | follow | |
| 118 | F72 SolvaTL Time-location chart | 0.63 | Chart | follow | |
| 124 | F41 Levelling benchmark vs Spider | 0.61 | Report | follow | |
| 131 | F65 Publish | 0.59 | Form | follow | |
| 140 | F01 Activity properties | 0.55 | Form | follow | `SideNav` for its pages; black band goes. |
| 143 | F20 Selector bar and layouts | 0.54 | Table | follow | Black band goes. |
| 148 | F40 Workplace settings and colours | 0.52 | Form | follow | |
| 167 | F33 Spider discrepancy & gap register | 0.46 | Table | follow | 25 selects to `Select quiet`. |
| 181 | F99 General Report | 0.42 | Form | follow | |
| 187 | F35 Command registry | 0.39 | List and detail | follow | |

Count: 5 standards, 10 boards, 36 follow, 51 in all.

## Findings to route

1. U06: `app/src/workspace/windows/U06Window.jsx:26` joins with a raw 0xB7 byte, so the file is not valid UTF-8 and history rows show a replacement character. It is the only non-UTF-8 source file under `app/src`. The board shows the intended dot. Also `1 rows` and `1 windows`: the board shows singular.
2. F10 opens docked at the bottom, 1005 x 184 at 1600 x 1000, despite a registered size of 980 x 680, floating 760 x 520. Its report must keep the KPI strip and tabs at 184 px; the table scrolls.
3. F52 has two tabs labelled Markers (`f52-tab-markers`, `f52-tab-mtable`). The board labels the second Marker table; this is a text change to approve.
4. Known and not fixed: with an activity selected the floating selection bar covers nearly every window (seen across the captures), and the left panel hint covers the bottom right corner.
5. Admin · Plans shows `Could not load the plan limits. Try again.` without the server, with no retry button. The app has no Try again action there.

## Board notes

Scores 0 to 5: H hierarchy, D density, L library match, R no ribbon duplication, S state coverage, T type discipline. Evidence is from the live window. Verdict for all 15: light pass. Source files are under `app/src/workspace/windows/`. Keep every `data-testid` in the source; the list is the window's own prefix (`f23-*`, `f52-*` and so on) and no control is removed.

### WindowForm, F23 (H3 D3 L2 R5 S3 T2)
Evidence: 7 sizes, title twice, card per section, 14 inputs, Save at top. Source: `F23Window.jsx`. Library: `Tabs`, `Field`, `Input`, `Select`, `Segmented`, `Section`. Moved: Cancel and Save to the footer; variance note to the context row, it must update with the target date; `Current user` to the footer. Risk: tests clicking `f23-save` are unaffected; check the sticky footer on the other five tabs, which are not drawn.

### WindowListDetail, F52 (H3 D4 L2 R5 S3 T3)
Evidence: 6 sizes, 4 native selects, tabs as pills. Source: `F52Window.jsx`, `F52Markers.jsx`. Library: `Tabs`, `SideNav`, `Table sheet`, `Field`, `Select`. Moved: Save signal to the footer. Risk: native colour input stays under the swatch; keyboard must reach it.

### WindowTable, F15 (H4 D4 L2 R4 S3 T2)
Evidence: 8 sizes, 3 selects, cramped names. Source: `F15Window.jsx`, `F15Pair.jsx`. Library: `Segmented`, `Input`, `Table dense`, `Select`, `Field`, `Section`. Moved: names get 192 px; side column narrows to 248 px, Restore mode becomes a `Select`. Risk: `Restore` is a segmented control today, tests may click its options; keep the values. The Columns menu must still fit 14 columns; hiding is how 1024 stays usable.

### WindowChart, F14 (H4 D3 L3 R3 S4 T1)
Evidence: 9 sizes, 37 buttons, tiles as cards, action row of its own, 100 px dead below the chart. Source: `F14Window.jsx`, `F14Edit.jsx`. Library: `Segmented`, `KpiBand`, `KpiTile`, `Tabs`. Bars use the real rects of the live chart. Moved: New resource, New department, Replace assignments to the tab row; Histogram of to the footer. Risk: Calculate peaks repeats the ribbon, kept as it is the window's main action. Histogram of only applies to Histograms; show it only there.

### WindowReport, F85 (H3 D3 L3 R5 S4 T2)
Evidence: 6 sizes, list of paragraphs, 32 buttons. Source: `F85Window.jsx`. Library: `KpiBand`, `Tabs`, `Table` with group rows, `StatusPill`. Moved: exports to the tab row; the rule text to its own column with ellipsis and `title`. Risk: `f85-f-*` rows become table rows; test selectors by id survive, by role may not. Activity chips stop at 3 plus a count, the live list shows up to 14 plus one.

### F89 Workspace home (H2 D2 L2 R4 S3 T2)
Evidence: 860 x 640, 11 cards, 31 inputs, 18 buttons, needs scrolling. Source: `F89Window.jsx`. Library: `Table`, `Field`, `Segmented`. Now one table beside the settings, no scroll. Moved: nothing removed. Risk: the context line `Choose what this workspace shows` is new text in place of the repeated title; drop it if the owner objects.

### F26 Bulk editing (H3 D3 L1 R5 S3 T1)
Evidence: 8 sizes, black band, tall empty table. Source: `F26Window.jsx`. Library: `Tabs`, `Field`, `Input`, `Segmented`, `Select`, `Table`, `SourceNote`. The board shows a real search, `zone A` to `zone 1`, which matches A4 and A7, so the preview shows; the Before crop is the empty default. The rows are worked out from the activity names, not run in the app: the `Activity name` field label and the 2 matches are to be confirmed. The `Whole cell` and `Whole word` choices stay in the `Select`. Risk: the four other tabs are not drawn.

### U12 Discoverability (H3 D3 L2 R5 S4 T2)
Evidence: 6 sizes, names wrap to three lines, tooltip example under the fold. Source: `U12Window.jsx`. Library: `Tabs`, `Section`. Keys in `<kbd>`. Three columns; every row one line with ellipsis plus `title`. Tooltip example moves to the footer. Risk: other languages run longer; the list is generated, so the balance of columns must be measured at runtime or use CSS columns.

### F69 Interruptions (H2 D3 L2 R5 S3 T2)
Evidence: 7 sizes, 2 selects, half the window empty, activity name cut to `Mobilise & si`. Source: `F69Window.jsx`. Library: `Segmented`, `SourceNote`, `Table`, `Select`, `Field`, `Section`. Chart gets a day axis and full names; Interruptions mode stays top right. Apply and the stage buttons go in the side footer. Risk: the empty chart area is true for this schedule (only A2 shows). With Spider data it fills; the stage table has no rows at 0 % stages.

### F71 Script editor (H2 D2 L2 R4 S3 T2)
Evidence: 6 sizes, editor starts 470 px down, output panels below the window bottom. Source: `F71Window.jsx`, `F71Scripts.jsx`, `F71Bindings.jsx`. Library: `Tabs`, `Segmented`, `Field`, `Table`. Editor first; properties and macros in a 290 px side column; Errors and warnings, Command help, Log, Proposal, Hosted workflow behind tabs under the editor. Risk: Log and Proposal are always in view today; behind tabs, the tab must switch on Run so a proposal is never hidden. Applying a proposal stays Accept only.

### U06 Quick access (H2 D3 L2 R4 S3 T2)
Evidence: 6 sizes, 21 buttons, history rows as big buttons, 2 card columns. Source: `U06Window.jsx`. Library: `Table`, `Section`. History rows stay clickable to jump, `u06-hist-*`. Snapshot text varies (view, zoom, collapsed, windows, scroll), so one column. Risk: finding 1.

### F24 Filters and sort (H3 D3 L2 R4 S3 T1)
Evidence: 9 sizes, 3 selects, black band. Source: `F24Window.jsx`. Library: `Section`, `Segmented`, `Select`, `Field`, `Input`. Match count moves to the context row. Show only selected and Hide selected move to the footer left. Risk: the Sort `Select` holds more than 80 fields and native search by typing must stay.

### F56 Themes, accessibility and contrast (H2 D3 L2 R5 S4 T2)
Evidence: 7 sizes, 4 tables, 8 sections in one scroll, sample palettes as two cards. Source: `F56Window.jsx`, `F56Themes.jsx`. Library: `SideNav`, `Table`, `Section`, `SourceNote`. Sections move behind a side list; the two palette cards become one table. Radio choices stay radios. Risk: the two sample cards show real colours on a real panel; the board's table shows only ratios, so keep the sample colours in the Sample column when built. Sections not drawn: Colour themes, Theme, Critical-bar style, Scale preview, Reduced motion, Keyboard map.

### U05 Bottom panel (H3 D3 L3 R3 S4 T2)
Evidence: 7 sizes, 12 tabs, tiles scroll off at 380 px. Source: `U05Window.jsx`. Library: `Tabs`, `KpiBand`, `Table dense`. All nine figures on one strip, resources and runs side by side. Risk: `KpiBand` needs a variant with flexible widths; 12 tabs fit at 760 only with 5 px padding, in other languages they need the overflow menu.

### F03 Calendars (H3 D2 L2 R5 S3 T1)
Evidence: 10 sizes, 2 selects, black result card, shading cut at the bottom. Source: `F03Window.jsx`. Library: `Tabs`, `Table dense`, `Field`, `Select`, `Segmented`, `Section`. Result loses the black card; the whole side column now fits at 760 high. Hour bars use the accent. Risk: `Exceptions` page and the Weeks and Calendar exceptions tabs are not drawn.

## Not drawn

Non-default tabs of every window, the 1024 fold, and empty states. Boards are static except Before and After.
