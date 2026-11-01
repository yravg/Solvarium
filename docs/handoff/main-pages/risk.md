# Mock specs, group risk: Risk, Reports, PlanLab

Scores 0 to 5, higher is better. Evidence from the live demo at 1600 x 900 / 1600 x 1100 (`S\pages\risk\`), `audit.json` and the page sources. Artboards under `S\canvas\project\`, checked through the real dc runtime at 1288 x 900 (at most 4 font sizes each: 11, 12, 13, 20).

Library note for step 3: `select-menu` in `app/vendor/yravg-ui` IS a styled native `<select class="c-select">`. The mockups keep a real `<select>` with `appearance: none` and a chevron, which also keeps keyboard and screen reader behaviour. The planned "guard on native selects" must therefore ban an unstyled select, not the element.

## risk (Risk, ten sub-screens)

Tab id `risk`; subs `inputs register results paths exposure costrisk scenarios weather benchmark acumen`.

| Rubric | Score | Evidence |
|---|---|---|
| Hierarchy | 1 | Inputs: "Before the run", "Critical path coverage", the grid and five stacked boxes compete. Results: confidence table, distribution and tornados have equal weight; the P80 headline appears only as a table row. |
| Density fit | 3 | Rows are dense (26 px) but at 1600 x 900 the grid shows 15 of 28 rows; the right column cuts Correlation groups and Conditional branches, the toast covers them. |
| Library match | 1 | No library import. 18 native selects on Inputs (29 in the DOM at 1100 px height), Triangular on every row; `.panel` boxes, uppercase tracked labels, black seg `Pre-mitigation` and `Days` (DESIGN.md: black is not a state). |
| Ribbon duplication | 2 | Ten sub-screens on the ribbon (Register ... Acumen) and again as the strip; `Re-run` vs ribbon Simulate; Acumen appears as tab, ribbon button and Inputs panel. |
| State coverage | 3 | Good states exist: `risk-blocked`, `risk-progress`, `risk-stale`, `risk-low-iterations`, `risk-no-scenarios`, `wx-empty`, `bench-empty`. Weak: no loading skeleton on lazy chunks. |
| Type discipline | 3 | 3 sizes in the audit, but inside `.rk` sources also 9.5, 10, 10.5 and SVG 8 to 9. |

Bugs seen: Register and Exposure header `Risk event` collapses over `Category` and the event name shows one letter (grid column width); segment `Pre-mitigation` and `Whole works` break to two lines on Exposure; `0 unmodelled` beside "Unmodelled activities (12)" in the SSI note; demo Results cite A1200 to A1300, the Riverside grid has A1 to A30, so Results and Inputs do not join on the demo; iterations field 10000 against "5,000 it" stamp.

Verdict: **redesign**.

Artboards: `RiskInputs.dc.html`, `RiskResults.dc.html`. The other eight subs reuse these two patterns, one line each:

| Sub | Treatment |
|---|---|
| register | Light pass: library table, fix header bug; P80 pre/post and mitigation cost become tiles; heat map stays. |
| paths | Light pass: table and notes as in RiskResults lower band. |
| exposure | Redesign: longest page (47 buttons); rates, register, LD exposure, vessel, weather as expandable sections; repeat of Register table behind one section. |
| costrisk | Light pass: same run bar, tiles for P50 / P80 / P90 cost, library table. |
| scenarios | Leave layout; run bar and empty state only. |
| weather | Light pass: limits table, hindcast import stays first; workable % strip kept. |
| benchmark | Light pass: tolerance inputs and tiles; no structure change. |
| acumen | Leave: mirrors Acumen's own ribbon layout on purpose (`acr-*`); swap 3 selects only. |

Inputs layout: tabs, toolbar, coverage strip, then one surface: the whole 28-row grid fits 900 px without scrolling, 420 px right rail of five expandable rows (Templates, Correlation groups, Conditional branches, Unmodelled, Acumen Risk run).
Results layout: tabs, run bar, KPI tiles (P80 hero, deterministic, four P(meet), convergence), distribution as the main thing beside confidence dates, then driving paths and two tornados.

Source files: `app/src/views/analysis/risk/Inputs.jsx`, `Results.jsx`, `common.jsx` (`RiskStyle`, run bar), `Paths.jsx`, `AcumenRun.jsx`, `Shell.jsx` (`SubStrip`), `app/src/design/b1-screens.css`.

Library: flat tabs (DESIGN.md, not pill-tabs), data-table (dense), select-menu, text-input, segmented-control, kpi-tiles, meter, status-pill, expandable-row, button, source-note, skeleton.

Must stay. Inputs: `risk-inputs risk-prerun risk-unmodelled-count risk-inputs-save risk-xlsx-template risk-crit-coverage risk-input-grid risk-input-errors risk-templates risk-template-list risk-template-preview risk-template-accept risk-template-overwrite risk-template-undo risk-unmodelled-list risk-correlation risk-corr-matrix risk-corr-consistent risk-corr-inconsistent risk-corr-repair risk-corr-effect risk-corr-scatter risk-corr-measured risk-corr-compare risk-group-missing risk-branch-missing risk-branch-problem risk-fragnet risk-import-review risk-import-apply risk-import-skip risk-acumen-files`; the aria-labels `<id> O|ML|P|distribution|basis`; the single-step template Undo; row focus highlight; per-row error line; `det` tag on unmodelled rows.
Results: `risk-results risk-runbar risk-run risk-cancel risk-progress risk-progress-bar risk-blocked risk-parity-warn risk-slow-run risk-low-iterations risk-low-iterations-setting risk-stale risk-out-of-date risk-stamp risk-confidence risk-confidence-md conf-P* risk-hours risk-distribution tornado-cruciality tornado-SSI tornado-top-* tornado-scale tornado-switch risk-paths risk-paths-empty risk-path-gantt path-hidden risk-saved-run saved-*`.
Not drawn on the static boards, states that keep their place: run progress and Cancel in the run bar; blocked and parity tags after the seed; stale, low-iterations and saved-run panels between run bar and tiles; Time / Cost switch in the tornado head after a real run; the grid error line under its row; import review above the grid.

Risks: a custom-styled select at 28 rows must stay a real `<select>` for speed. `Save` and `Discard` are disabled until dirty; the board shows the live look. `test:surface` will flag the moved panels only if a testid is lost, so keep the node, move it. Tiles repeat three values from the confidence table on purpose. The "demo value" stamp must stay visible beside the tiles.

## reports (Report)

Tab id `reports`; subs `reports monthly trace agent`.

| Rubric | Score | Evidence |
|---|---|---|
| Hierarchy | 2 | Three equal columns; the Draft narrative, the thing being issued, is the middle box between a long pack list and two stacked panels. |
| Density fit | 2 | At 900 px `Cover and template` is cut off inside `pack-scroll`, the Agent `Accept` button sits under the toast, the column widths 330 / 430 squeeze the narrative table so `Activity` and `Checks failed` overprint. |
| Library match | 1 | Radio cards with hand-drawn dots, 1.5 px black border on the selected pack, dashed red proposal, black chat bubbles, boxes inside boxes (`template-box`, `layout-box`, footer stamp). |
| Ribbon duplication | 3 | Reports / Monthly / Trace / Agent on ribbon and strip; Generate, Print preview and PDF act on the picked pack so they stay in context. |
| State coverage | 4 | `pack-need-*`, `banner-review|issued|stale`, draft discarded, frozen narrative, issued lock, no exports. |
| Type discipline | 1 | 10 sizes in the audit: 9, 9.5, 10.5, 11, 11.5, 12, 12.5, 18 and more. |

Verdict: **redesign**.

Artboard: `Reports.dc.html`. Three columns remain, on one surface with rules: pack list (312), narrative as a document (flex), trace and agent (340). Cover and template open, Footer stamp and Recent exports collapse. `Chart → SVG` moves behind the `...` menu, its testid-free button keeps its handler. Trace tiles on one line of rules. Citations become quiet source notes.

Source files: `app/src/views/analysis/reports/Reports.jsx`, `bits.jsx`, `Trace.jsx`, `Agent.jsx`, `app/src/design/b1-screens.css`. Reports.jsx is 52 KB and holds five panels; port panel by panel, no split asked for.

Library: flat tabs, data-table, select-menu, text-input, expandable-row, kpi-tiles, status-pill, button, source-note, writing-assistant, approval-card and change-summary (proposal), cited-answer.

Must stay: `reports pack-scroll pack-revision pack-exec|schedule|workbook|dcma|forensic|risk|qualityrisk pack-tick-* pack-need-* pack-recent pack-generate pack-build pack-preview pack-pdf template-box template-cover template-scope template-client template-accent template-note template-save template-source stamp-author layout-box layout-id layout-logo-text layout-accent layout-client layout-paper layout-rows layout-save layout-reset layout-col-* layout-group layout-crit layout-parity banner-review banner-issued banner-stale narrative narrative-ld narrative-issue narrative-locked rewrite-note rewrite-model rewrite-undo trace trace-panel trace-ld trace-exposure trace-row-ld agent-panel agent-ask reports-agent report-preview`. Keyboard: pack rows are `role="radio"` with Enter and Space today; native radios in the board keep that. `layout-box` opens only for Schedule report, in the same left rail. Colour stays `type="color"`.

Risks: an expandable row must not unmount `TemplateBox` drafts on collapse. The narrative is frozen after review, so the document view has to show the Issued banner, not hide it. Reports and Trace share `TracePanel`: restyling it changes both. Monthly belongs to the forensics area, so it is out of this page.

## planlab (PlanLab)

Tab id `planlab`; no subs; body is `F90Window` (also a workspace window, 980 x 680).

| Rubric | Score | Evidence |
|---|---|---|
| Hierarchy | 3 | Title and counts are clear, then two paragraphs, then boxed area sections. |
| Density fit | 2 | 40 px rows show six features at 900 px out of 176; the backlog sits after the last row, 176 rows down; the bottom pane "Select an activity in the Gantt" takes 170 px on a page with no activities. |
| Library match | 2 | Own `c4` kit, cleaner than most; radios for a filter, boxed `Sec` cards. |
| Ribbon duplication | 4 | No page action repeats, but the ribbon Edit group (Add, Delete, Link, Select all) does nothing here. |
| State coverage | 4 | `f90-none`, runner busy, error chip `f90-error-*`. |
| Type discipline | 4 | 3 to 4 sizes. |

Duplication inside the page: counts appear as chips and again in the radios. Agent button floats over the row list.

Verdict: **light pass**.

Artboard: `PlanLab.dc.html`. Status filter as flat tabs with counts (replaces chips plus radios); table of 28 px rows with area bands, shown scrolled to the expanded `Rank scenarios` runner; the Backlog moves to a right rail; the two intro paragraphs become one two-line note, text unchanged. `Open` stays absent on rows with no target (OPT-004).

Source files: `app/src/workspace/windows/F90Window.jsx`, `c04.css`, `c04kit.jsx` (imported by 47 windows, so restyle inside `.c4[data-testid="f90"]` only), `app/src/App.jsx:715` unchanged. No logic change.

Library: flat tabs, data-table, status-pill, button, text-input, kpi-tiles (runner), expandable-row.

Must stay: `f90 f90-count-total f90-count-existing|partial|missing|added f90-filter f90-day-grid f90-none f90-area-* f90-row-* f90-toggle-* f90-detail-* f90-try-* f90-open-* f90-runner-* f90-in-* f90-run-* f90-result-* f90-error-* f90-kpi-* f90-backlog f90-backlog-*`, stored filter pref, `data-help="F90"`. Runners with `act` inputs hold a native select: use select-menu.

Risks: the window is 980 wide, so the backlog rail must fold under the list below about 1100 px. Filter tabs with `f90-filter` change a radio group to tabs, so `test-ws-planlab` selectors need a look. Rail is hidden for filters other than All and Missing, as the section is today.

## Shared findings, not fixed here

- At 1288 the strip (tabs, tags, Score, Parity, Agent) wraps to two rows live; the boards fit it on one row at 12 px. `SubStrip` is shared by all analysis areas.
- Green filled Score and Parity tags go quiet (soft fill), a shared change in `Shell.jsx` and `b1-screens.css`.
