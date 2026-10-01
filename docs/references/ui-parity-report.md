# UI parity report

Differences between the design canvas boards and the app that were not changed in the views. One section per agent; append, do not overwrite.

## crash-options (Time-Cost: Crash, Candidates, Network, Playback, Setup money)

Compared with a Playwright text-node and geometry pass at 1440x900 (boards converted to static HTML) on the Riverside demo.
Fixed in the views: Crash header row no longer wraps under the KPI cards, chart header no longer takes three lines, the "net of LD avoided" label no longer overprints the least-cost label, the Manual cut "Limit 20%" header is no longer clipped, the acceleration cut editor moved to its own Candidates sub-tab (AccelCandidates) so the step log is visible again, and the Crash screen keeps the compact acceleration strip of the TimeCost board.

### Demo data versus the TimeCost board (not changed)
| Board element | Board | App demo |
| --- | --- | --- |
| Normal finish, cost | 39 wd, 546.5k = 410.0 + 136.5 ind | 39 wd, 546.3k = 410.0 + 136.3 ind |
| Least cost | 35 wd, 538.3k after step 2 | 34 wd, 541.8k after step 5 |
| Least duration | 32 wd, 540.1k, 6 steps | 34 wd, 541.8k, 5 steps |
| Indirect rate | 3.5k per wd | 18.0k per week, priced per calendar day (2.57k/cd) |
| A1220 / A1240 remaining | 15 wd each | 7 wd / 9 wd |
| Manual cut candidates | 7 (A1290, A1220, A1250, A1260, A1270, A1240, A1200), multi-day cuts | 5, one-day cuts |
Why: the Riverside network is shared and pinned by the forensics, risk and timelapse tests, and the crash engine prices indirect cost per calendar day (PRD v1.3.3), not per working day. Changing the demo to the board would move those pins.

### Crash (TimeCost board)
- KPI row: board shows only the indirect KPI plus the placeholder tag and hint; app adds Send to review and a scenarios button.
- Chart panel: app adds the Total cost / Delay vs cost toggle and the LD-avoided line; caption is clamped to two lines (full text on hover). Board has none of these.
- Step log: app adds a .csv button. Board subtitle "CPM to the minute, seconds optional" reads "CPM on the day grid" in the app (no time-unit setting yet).
- Header (all screens, chrome, not changed here): app shows a "Not applicable" status beside the project pill, a Help link, a language select and the Score pill; the boards have none.

### Candidates (AccelCandidates board)
- Board: two-column screen with a least-cost toggle, long-duration flag input, Step selector (1 wd, 2 wd, Discrete), chips (selected, excluded by rule, no cost, costs demo value), per-row Measure type select, Days saved and Cost k inputs, Slope and Flag / Reason columns, Excluded by rule and Excluded no cost sections, Sequence, Step options, Change-log preview and Export panels.
- App (candidates-fidelity, F44): same two-column screen. Toolbar: least-cost toggle, flag input, Step selector (1 wd, 2 wd, Discrete; cuts snap to the step, off-grid cuts are refused), 20% rule start, driving-path tag. Left: chips, per-row Measure select, Days saved, Cost k (row edits are what-ifs on the crash side-table; Save to Project setup writes them), Slope, Flag / reason, Excluded by rule and Excluded no cost (Add back) sections, notes, add by ID. Right: Sequence (least cost per day gained, stops at the target date or at a lock, Use sequence), Step options (sizes of the selected row, pricing mode, risk note), Change-log preview with the exact note text patchXER writes, Export card (_ACC01.xer, self-check chip, from XER / from schedule / accept / choose). Remaining differences: the row measure is a select over Add crew, Overtime, Shift work, Resequence, Other plus existing measures, not a free list from the template; the Sequence is single-activity steps (parallel driving paths only give in together, use the crash log least-cost start for those) and is off above 30 ticked rows; Accept plan works on the saved version, not unsaved screen edits.

### Network and Playback (TimeCostNetwork board)
- App adds a toolbar (WBS bands, Find activity, zoom, Trace, Critical only, SVG, PNG), WBS band labels and a date scale header; board draws only the AON/AOA switch. WBS bands are on by default when the version has WBS.
- Playback: app adds step arrows and a Cost / Labour-hours toggle and a delta on the totals line.

### GanttScenarioOverlay (Gantt tab, classic content, not changed)
Not compared: the Gantt tab throws "gtShiftLag is not defined" on load in the current working tree (uncommitted Spider-Gantt edits), so the overlay could not be rendered. Board shows: scenario chip in the header, KPI strip with finish shift, red scenario bar with Constraint softened toggle and Save as scenario / Exit overlay, crash overlay Gantt with cut hatching, lock icon and Selected cut / Finish / Source cards.

### Project setup (Setup board)
- The board's Projects > Setup page starts with A Time units (resolution, display, calendars); the app page starts with the money and crash-options panels. The Time units and calendar sections are not in the app setup page (Projects tab and setup form, not changed).
- No board draws the Crash options editor (US-CC02); its style follows the Setup panels and the AccelCandidates Measure / Days / Cost columns.

## ui-shell-reports (Header, KPI strip, analysis Shell, Reports, Agent drawer, all boards)

Method: the 18 live boards were rendered as static HTML at 1440x900 and compared with the running app (Riverside demo, own dev port) using a text-node plus geometry pass and screenshots. The boards are snapshots from different dates, so many differences are features the app gained later; those are listed as "app additions", not regressions.

### Fixed in the views
- KPI strip: card min-width 140 (content-box, as the board's `.kpi`), value line-height 1.15, side cards min-width 120; card widths now 170/212/170/170/207 like the board.
- Sub-tab strip: inactive pill colour `#5C6B60` (board), parity badge in the dark header only when the version has a parity result (`parityBadge.applicable`); it showed "Not applicable" on the demo.
- Header: language select styled as a dark-header control (28 px pill), status text hidden below 1560 px so the button row keeps the board's positions.
- Analysis screens and Projects: the floating "Agent" button covered the right-hand panels (Reports agent input, Portfolio gate). It is now an inline pill at the right end of the sub-strip (`data-testid="agent-fab"`, same drawer). Classic tabs keep the floating button.
- Reports: the pack panel now scrolls inside the column with Generate / Build pack / Print preview pinned at the bottom (it overflowed 900 px because of Schedule report, revision and recent exports).
- Dashboard: middle row height 290 px (was 340) so the critical path and health panels line up with the board.
- id.js: seven `import.*` keys added (learned export, sheet picker); `test-analysis-i18n` passes.

### App additions (in every screen, not on the boards)
Help link, language select, Score tag beside the parity tag, engine status text, "Not applicable" / parity states, Level now next-step button on the Overloaded card, Copy / Markdown on the deficiency list, Contract scheme picker, Search / disposition filters on the submittal history, Compare with previous, Send to review, Schedule report (DWTS layout) and Recent exports on Reports, LD rate fields, retention card on Plan & limits, Templates / Build a schedule / Audit log / train chip on the drawer and Agent tab, provider pills.

### Not changed (classic tab content or the Projects tab, or needs a data model)
| Board | Element | Board | App |
| --- | --- | --- | --- |
| Projects, Portfolio, Setup, Limits | Page head | Title "Projects", meta line, buttons Projects & documents / Import / + New project above the strip | Head lives on the Projects sub-tab only; the sub-strip has an extra Portfolio pill. Head buttons are in `app/src/projects/` (not edited). |
| Setup | A Time units | Resolution (hour / minute / second), default display, calendar table with working hours and breaks | Not present; the page starts with money and crash options (see crash-options section). Needs a time-resolution model. |
| Limits | Refused-import row | "Archive a project" button | Inline picker with radio choice and "Archive and retry" |
| Limits | Header text | "7 revisions · 1 baseline" beside title | Shown in the slot card |
| Portfolio | Row detail | Plain "not run" text, `›` chevron | "No simulation" plus "Run simulation ›" link, detail and history icon buttons, filter box, extra demo rows (Bridge, Office, Plant K error row) |
| Portfolio | Gate card | Static thresholds | Contract scheme select, hard-stop / fail / warning lists, Search and filter on history |
| ReportsAgent | Composer | "Ask about P80, quality, trace A1220, crash..." shown as text | Same text as input placeholder |
| ReportDwts | Layout designer | Three-pane designer (panels, page preview) | Compact Layout box in the pack panel (columns, paper, save); no page preview |
| DcmaStandards | Standards editor | Results / Standards tabs, per-check defaults vs this project | Different structure (Assurance > Quality); checks are edited in the settings menu |
| AuditRetention | Settings menu shell | Left nav (Account, Language, Projects & plan, Models, Notifications) with retention and audit log | Retention card lives on Plan & limits; audit log is its own view |
| Main / Simulate | Priority order rail | 16 rows, no collapse control | 22+ rows and a fold chevron (Rail); drawer sits lower (top 237 vs 152) because the header has two extra rows |
| Drawer | Proposal card | Accept / Reject in the card header, edit rows visible, source chips, Fork from here | Collapsible card, edit rows behind the chevron, Accept / Reject / Gantt / Scenario footer, Copy / Copy MD / Fork links |
| Dashboard | Health checks | "DCMA 13-point suite not run yet" | "Schedule health not run yet ... with the active metric set" (scheme-based); "Not applicable" chip |
| Dashboard | Updates feed | six seeded entries | Only real events (1 on a fresh session) |
| Models, Validation, Agent, AgentV2 | Whole tab | Older layout | Not compared in detail (classic tabs); Agent has the Task presets rail collapsed control and the ANALYSIS preset group |

### Suite (own port :33084, one suite at a time)
- Real, fixed in the tests (90e9cdf): compare CSV counted the new project stamp line as a J-row; weather and health Markdown now start with a stamp line; DCMA rows gained a GAO reference cell before the result badge. These were stale checks, not app bugs.
- Load flake, no change: `fixopenends` timed out once in the full run (20 s wait for the proposal card) and passes alone; `network` in `test-projects-ui` hit "Target crashed" while the C: drive was nearly full; `dcmadrill` "download canceled" and `roundtrip` selectOption timeout passed on rerun (the roundtrip one coincided with an uncommitted ExportP6Dialog edit by another agent).
- Hermes-caused (in-progress Gantt work, left alone): `playback`, `playfill`, `ganttcurve` and the "no page errors" line in `test:analysis-ui` fail with `playFills is not defined` in `GanttTab.jsx:39` (the name is used at HEAD too, commit 3c1e7d1, and defined nowhere; it breaks the Gantt whenever playback is on). `test-analysis-i18n` fails on hard-coded strings in `GanttTab.jsx` ("Settings" at 78, "remove" at 384). `test-analysis-shell` "App wires showInGantt and filters the activity rows" greps for `gtActs = focusIds ? ...` that moved into `state/ganttView.js` (uncommitted).
- Green: `test:engine`, `test:shell`, `test-shell-ui` (22 checks, including the new strip Agent pill check), `test:locale-parity` (81), `test-analysis-reports`, `test-analysis-ui` compare / weather / healthmd / dcma14 / dcmadrill / roundtrip / fixopenends, `npm run build`. Full `test:analysis-ui` run: 235 checks pass, 5 fail (the four Hermes ones plus the fixopenends flake).

## gaps-quality-forensics (Quality and Forensics)

Method: each board rendered from the canvas (`Ribbon`, `RibbonAxes`, `Cleanse`, `Benchmark`, `Compare`, `EotRegister`, `Monthly`, `Windows`, `TIA`, `HalfStep`, `Trend`) at 1440 x 900 with Playwright against the app on :33091, same Riverside 30 project. Compared layout (columns, row pitch, panel order, wrapping), not only text.

### Fixed in the views
- Ribbon: an axis that cannot be drawn (no saved revisions, no WBS, no period) shows one panel saying why, not an empty grid (2310a1f).
- Benchmark: library kept in the organisation store when signed in, browser storage otherwise (99a4d42); entry rows wrap to two lines with tags ellipsised, and the KPI tiles wrap their note instead of widening the row (01fdc35).
- Cleanse: rule and proposal rows grow to fit wrapped text instead of clipping at 22 px (01fdc35).
- EoT register: column widths follow the board so the last three columns no longer push the ID column out (01fdc35).
- Compare: the register grid gets a single `minmax(0, 1fr)` row so the detail pane scrolls inside the panel (01fdc35).
- Windows, Monthly, HalfStep, TIA: no differences beyond the list below.

### App additions (in these screens, not on the boards)
Cleanse writes a store version; Benchmark org-store sync toast; EoT contract calendar select; Show in Gantt by activity ids; SPI(t) metric (F43) with the definition line; Score tag beside the parity tag.

### Not changed
| Board | Element | Board | App |
| --- | --- | --- | --- |
| all | Shell header | one-line header with Level, Optimize, Export | adds Help link and language select; at 1440 the strip below wraps to two rows, pushing TIA and HalfStep footers below the fold (chrome, not this section) |
| Monthly | Ribbon row pitch | tiles 50 px pitch, score cells aligned to the tile grid | tiles 50 px pitch, score column starts 2 px higher; trend chart labels "rolling 4 periods" vs board "rolling 12 periods" (data has 7 revisions) |
| Monthly | Output panel | "Save to report pack" in the footer row | Button clipped at the right edge at 1440 (footer flex, panel width 420) |
| HalfStep | Plan changes | table below the fold | same, needs page scroll |
| Time-Cost | SPI(t) | Fuse reference 0.54 / 0.52 | 0.584 / 0.552 (documented in `acumen-timecost.md`; residual open) |

## risk-ui (Risk: Inputs, Register, Results, Paths, Exposure, Cost risk, Scenarios, Weather, Benchmark, LD rates)

Method: boards `Risk`, `RiskInputs`, `RiskRegister`, `RiskPaths`, `RiskScenarios`, `RiskBenchmark`, `CostRisk`, `Exposure`, `LdRates` rendered from the canvas and compared with the Riverside demo at 1440 x 900 (Playwright, after a 5,000-iteration run where the board shows results). Weather has no board; it was compared with the weather panel on `Exposure`.

### Fixed in the views
- Exposure: the LD, Standby and Weather panels collapsed to 2 px under the Rates table (grid row grew from the content, panel was `min-height: 0`). The screen now scrolls and each row keeps 330 px or more.
- Analysis strip (all Risk screens): meta text, tags and buttons wrap to a second line instead of clipping at the right edge (`.an-strip`).
- Run bar: the note and stamp truncate with an ellipsis; buttons and tags stay on one line.
- Paths: the Gantt drew at width 520 inside a 900 px panel and scaled its text to 16 px; it now draws at 1340. Scenarios and Set-up money charts got a `maxHeight` for the same reason.
- Results: tornado panel headers wrap under the title when the panel is narrow (top N, SVG, PNG, ranked-by tag were cut off).
- Benchmark: three columns as on the board (reference tool, model check and tolerance on the left; finish and criticality tables in the middle; S-curves and run time on the right). Table headers use the grid header row, the synthetic note is a dashed amber block, the S-curve "max gap" label flips side near the axis.
- Set-up LD rates table: headers read "Rate / day" and "Cap" (new keys `timecost.ld_hd_rate`, `timecost.ld_hd_cap`, en and id); the exhibit column is 150 px, so "Exhibit C (sample)" is no longer cut.
- Tests: `test:analysis-ui riskparity` (Exposure panel heights, Benchmark column order, chart text under 16 px on Paths, Scenarios and Benchmark, LD headers); `test:costrisk` npm script added.

### LD-rate test conflict
Not reproducible at HEAD: `test-analysis-costrisk.mjs` and `test-analysis-risk.mjs` pass alone and in parallel. The failure seen by crash-options was a timing race with da6eccb, which changed the source (a rate without exhibit, clause and page is a draft and stays out of the totals) and the test (`ldRefs`) in one commit while suites were running. No shared state or order dependency.

### App additions (not on the boards)
Rates table and reference columns on Exposure, template chips, coverage bar, Thresholds / near-critical / merge-bias / Gantt panels on Results, cost histogram on Cost risk, Score tag and Agent pill in the strip, tornado SVG / PNG export buttons.

### Not changed
| Board | Element | Board | App |
| --- | --- | --- | --- |
| Weather | whole screen | no board | compared with the Exposure weather panel only |
| LdRates | right column | "LD exposure on the time-cost curve" chart beside the rates | not in Set-up; the delay-against-cost chart sits below the audit trail |
| LdRates | screen structure | one E panel with Add rate and Generate sample rates in the header | Set-up page with sections A to E, a Save row and a milestone-rate form under the table (Projects tab structure, not touched) |
| CostRisk, Risk | numbers | board data (A1200 ids, P80 109) | Riverside demo (A2..A14, P80 115); copy and layout match |
| Results | footers | full note text | note scrolls inside its panel at 900 px height |

## network-diagram (Time-Cost › Network, boards NetworkAON and NetworkAOA)

Method: both boards rendered from the canvas (version 1790748683-aab9) at 1440 x 900 and compared with the Network screen on the Riverside demo (Playwright against the dev server). The board data is a hand-placed 10-activity mock; the app draws the real layout of the open version.

### Added in the views
- A **Simple** style (was called Diagram) that follows the boards, next to the earlier time-scaled drawing, now called **Detail**. A toggle in the panel header switches; the choice is remembered per project (`airl.network.view.v1`, key `style`). Diagram is the default; the Crash preview card keeps the time-scaled drawing.
- AON: 128 × 50 cards (line 1 `ID · dur wd · TF n` in mono 10 px, line 2 the name in 12 px semibold, cut at 17 characters), early start on a `wd N` axis every 5 working days, critical cards outlined red 1.8, others grey 1, selected 3. Links are cubic curves leaving the right edge (left for S-) and entering the left edge (right for -F), red 2 px when critical, with the type and lag on every non-FS arrow. Where the successor starts less than 40 px right of the exit the link steps around through the gap between rows. The critical chain sits on the middle row, the other rows alternate above and below.
- AOA: numbered circles r 16 in columns (longest path from the data-date event), straight arrows labelled `ID · dur`, dashed `6 5` dummies labelled `dummy` or `lead −n`, the selected arrow 4 px.
- Floating card for the selected activity (top right of the panel: id, name, critical chip, Start, Finish, Total float, Crew, Predecessors, Successors, Show in Gantt), the board notes under the drawing, the board caption and an "activity on node / arrow" tag. Zoom and Fit scale the whole drawing (SVG viewBox), so text and cards zoom together.
- Selection, Trace, Search, Critical only, playback line and fill, windowing for large networks, SVG and PNG export work in both styles.

### Differences that remain
| Element | Board | App |
| --- | --- | --- |
| Data | 10 hand-placed activities, ids A1 to A12 | the open version (30 activities, 41 links on the Riverside demo) |
| Row pitch | 120 px | 84 px, so a 30-activity network needs fewer scrolls |
| AON x scale | 22 px per wd, card 128 px | same; cards in one row keep a 16 px gap, so busy stretches use more rows than the mock |
| AOA layout | 7 columns, 3 rows | one column per event rank (37 events on the demo), 110 px row pitch; long arrows and parallel dummies can cross and their labels overlap on dense networks |
| Header | caption, AON / AOA, zoom tag, Fit, search | adds style toggle, WBS bands (Time-scaled only), Trace, Critical only, SVG, PNG |
| Empty / loop messages | two example boxes under the panel | shown in place when the state occurs (`tc-net-empty`, `tc-net-loop`) |

Tests: `test-analysis-timecost.mjs` (style, test ids, selection across AON ⇄ AOA, dummies), `test-analysis-ui.mjs networkdiagram` (19 checks: card size, no overlap, wd axis, floating card, AOA circles and labels, zoom and Fit, remembered style). The older `network` section now selects Time-scaled first.

### Not changed (boards RibbonAxes and PortfolioBoard)
Both describe behaviour the app already has (ribbon axes with the "axis cannot be drawn" message, drill-down panel; portfolio with an empty-store state and an unreadable-project row) in the layout of the older Ribbon and Portfolio boards. Their own layouts differ: RibbonAxes puts the failing-activities panel to the right of the grid; PortfolioBoard shows five summary tiles (Projects, Average health, Worst slip, Latest P80, Total exposure) and a "Reading the row" card.

### Ribbon and Portfolio, Simple / Detail (boards RibbonAxes and PortfolioBoard)
Same pattern as the Network: each screen has a **Simple** layout that follows its board and a **Detail** layout that is the earlier one, chosen with a toggle in the header and remembered (`airl.ribbon.layout.v1`, `airl.portfolio.view.v1`). Simple is the default.
- Ribbon, Simple: failing activities in a 430 px panel right of the grid (ID, activity, value, FL chip, Select in Gantt ›, × to close), axis "WBS | Time period | Revision", no score row and no reading panel. Detail: the earlier grid with the score row and the cell and reading panels below.
- Portfolio, Simple: five tiles (Projects, Average health, Worst slip, Latest P80, Total exposure), one row per project (latest version, health with trend arrow, slip chip, next milestone, P80, exposure), unreadable projects as a pink row, a "Reading the row" card. Detail: the earlier screen with RAG, simulations, submittals and progress tiles, filters, the submittal gate and progress collection.
- Differences from the boards: Total exposure is in working days (the LD rate is not set, so no currency amount); the tile sub-lines are computed from the rows (no "since last week" figure is stored); the board's illustrative empty-store card is not drawn, the app shows its own empty state.
