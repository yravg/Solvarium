# Analyse group: Validation, Assurance, Forensics

Scores 0 to 5, higher is better. Measured at 1600 x 900 on Riverside Depot, plus every sub-screen at 1600 x 1400 (captures in pages/analyse/).
Artboards are rendered with the real dc-runtime at 1288 x 900: 0 console errors, 0 page overflow, at most 4 type sizes on each sub-screen (11, 12.5, 14, 20).
The generator is tools/analyse-valid.mjs, analyse-assure.mjs, analyse-forensics.mjs, analyse-lib.mjs.

Same look on all three: B1 neutral tokens, one white surface with rules, sentence-case section titles instead of tracked caps, no black fills, library status pill for every result.

## Validation (tab id `valid`)

| Rubric | Score | Evidence |
|---|---|---|
| Hierarchy | 1 | Top right of the page is a red-bordered "ALGORITHM UPDATE — SEARCH V2" box about the build, level with "SCHEDULE HEALTH". The schedule answer competes with release notes. |
| Density | 2 | Each check is a 41 px two-line row; only #1 to #5 show above the fold. Two columns scroll separately, 11 stacked cards on the demo. |
| Library match | 1 | Inline-styled cards; StatusBadge uses raw hex (#DCE8DD, #F9EFD3); health score is a 44 px circle; native select on "J120 INSTANCE PICKER"; `.btn` raw `b.btnStyle` on benchmark Run. |
| Ribbon duplication | 4 | Ribbon DCMA only opens this tab. "Re-run" and exports are page-only. Little repeats. |
| State coverage | 3 | Empty (`validation.health_empty`) and loop (`dcma-not-scored`, `loop-banner`) exist. No loading state; benchmarks only show a 5 px progress bar. |
| Type discipline | 1 | 11 sizes: 8.5, 9, 9.5, 10, 10.5, 11, 11.5, 12, 12.5, 13, 15. |

Verdict: **redesign**.

Artboard: canvas/project/Validation.dc.html. One 20-row health table on the left, all 18 checks visible with no scroll; everything else is one accordion rail on the right, with the status on each closed row. The rows work on the canvas.

Moves: the other 10 cards become 11 rail rows, self-tests and Method split apart (Logic integrity, Feasibility audit, Engine self-tests, Method, Algorithm update, two PSPLIB benchmarks, Tool comparison, J120 picker, Benchmark, Translation coverage). Rail order puts schedule facts first and build facts after. The score circle becomes a KPI tile.

Source files: `app/src/views/ValidationTab.jsx`, `DcmaDrill.jsx`, `TranslationCoverage.jsx`, `SpiderBits.jsx` (SpiderParityCard), `views/analysis/quality/Benchmark.jsx` (compact mode), `design/b1-screens.css`.

Library: kpi-tiles, data-table, status-pill, expandable-row, button, select-menu, definitions-table, source-note, tooltip (help dot).

Must stay: `valid-lead valid-health help-dot-dcma health-set ask-dcma dcma-report-md dcma-items-csv validation-open-scorecard dcma-parity dcma-rule dcma-not-scored dcma-group-dcma dcma-group-extras dcma-check-<key> dcma-drill-table dcma-drill-row dcma-drill-empty valid-selftests logic-integrity loop-banner guard-<name> parity-card benchmark-section bench-export bench-add bench-* translation-coverage coverage-<lang>`. `validation.open_in_gantt` activity links. Drill row click opens the Gantt. `v.onRunDcma`, `v.onRerunTests`, `b.onRun`.

Not drawn because the demo does not show them, same rail row when present: Spider parity card, Source-tool parity card, loop banner, not-scored state, benchmark progress and results.

Risks:
- Closed rail rows must keep their body mounted (or tests must open them): `logic-integrity`, `benchmark-section`, `translation-coverage` are read by suites without a click. `valid-selftests` is a `<details>` today; suites may toggle it.
- States to add when built: skeleton for the benchmark run. The roadmap's "no lost control" check should run on open rows.

## Assurance (tab id `assurance`, 8 sub-screens)

| Rubric | Score | Evidence |
|---|---|---|
| Hierarchy | 3 | Parity leads with `0 mismatches`, but Quality shows the same 14 checks twice (tiles, then table). Cleanse has three equal columns. |
| Density | 3 | Tables are dense; panels cost the room. Parity spends 80 px on revision cards. Benchmark KPI boxes wrap to three lines. |
| Library match | 2 | `.panel` boxes on every screen; black active stepper chip "1 Pick scheme"; black waterfall and float bars on Scorecard; native selects on Parity, Quality, Metrics (4), Ribbon (2), Benchmark (2), Cleanse. |
| Ribbon duplication | 2 | Ribbon Sub-screens group repeats all 8 `sub-*` tabs. On Metrics and Ribbon the stepper pushes "Parity passed" and Agent to a second row. |
| State coverage | 3 | `scorecard-empty`, `fuse-empty`, `parity-rejected`, `demo-inputs-error`, `an-load-failed`. Loading is one text line, `an-loading`. Quality, Metrics and Cleanse have no empty handling. |
| Type discipline | 2 | Parity 7 sizes, Scorecard 12 (up to 46 px "78.0"), Cleanse 10, Benchmark 11. |

Verdict: **redesign**. Per sub-screen: Parity, Quality, Scorecard, Metrics, Cleanse redesign; Ribbon, Benchmark light pass; Fuse leave.

Artboard: canvas/project/Assurance.dc.html, all 8 sub-screens, tabs switch on the canvas. Metrics rail and Quality rail tabs switch too.

Moves:
- Strip: one row always; the stepper gets its own row on Metrics and Ribbon. Agent is an icon button with its label as tip.
- Parity: KPI row carries the 7 revision results; result and mismatch tables take the width; options and preconditions in a right rail.
- Quality: guards as a KPI row, the 14 tiles become one row of numbered result cells (`dcma-chip-N`, still jump to the row), Thresholds and Constraint mapping behind rail tabs.
- Scorecard: file facts row, 12 headline cells on rules, right rail for composite and reading.
- Metrics: right rail tabs Scheme, Edit FL1, Definition.
- Cleanse: projected score and lag options as a band above the three columns; proposals become a table with the decision in a column.
- Benchmark: KPI band, quartile bar on a thin track, library table.
- Fuse: empty state only; the real-file Fuse grid is not in the demo and stays as is.

Source files: `app/src/views/analysis/Shell.jsx`, `parity/Parity.jsx`, `quality/Quality.jsx`, `Scorecard.jsx`, `Metrics.jsx`, `Ribbon.jsx`, `Cleanse.jsx`, `Benchmark.jsx`, `quality/quality.css`, `design/b1-screens.css`. `FuseMetrics.jsx` unchanged.

Library: pill-tabs (flat), kpi-tiles, data-table, data-table-plus, status-pill, segmented-control, select-menu, filter-chips, stepper-form, meter, text-input, chip, source-note, review-center (decision column only, no animation).

Must stay: `analysis-strip sub-<key> an-open-demo score-tag parity-tag agent-fab quality-stepper parity-screen parity-copy parity-rejected parity-export-md parity-rerun parity-rows parity-cause parity-mismatches quality-screen dcma-export-menu dcma-issue-report dcma-report-csv quality-scheme quality-run dcma-ribbon dcma-chip-N dcma-N dcma-gao-N dcma-drill dcma-drill-gantt dcma-drill-csv dcma-drill-head dcma-drill-sort-* scorecard-screen scorecard-empty headline-N wbs-row-* float-bar scorecard-how-toggle composite scorecard-trend scorecard-trend-none scorecard-reading scorecard-markdown metrics-screen metric-<code> metrics-scorecard-md metric-preset-* metric-set-picker metric-set-save metric-set-duplicate metric-set-delete weight-total score-panel score-band score-version score-failing-first metric-edit metric-std metric-filter-builder metric-filter-add metric-fixture-preview metric-drill metric-drill-gantt metric-drill-csv ribbon-screen ribbon-layout ribbon-layout-side ribbon-layout-below ribbon-csv ribbon-md ribbon-sort-* ribbon-<code> ribbon-cell ribbon-cell-close ribbon-cell-row ribbon-reading fuse-empty fuse-* cleanse-screen cleanse-projected cleanse-opts cleanse-opt-lag cleanse-opt-hard cleanse-rule-* cleanse-bulk-* cleanse-prop cleanse-neg cleanse-dcma cleanse-log cleanse-write benchmark-screen bench-narrative bench-result bench-library bench-import bench-band-N bench-entry bench-tags`.

Risks:
- `an-strip` is shared with Risk, Time-Cost, Reports and Projects: the strip change reaches them.
- Threshold inputs, the Metrics editor and the Metrics Definition move behind tabs: keep them mounted, tests read them on open.
- `ribbon-layout-side` / `-below`: the mock shows below; side stays selectable.
- Finding: Validation says health 90, 12 pass · 1 warn · 1 fail while Quality says 78.0, 9 pass · 2 warn · 3 fail on the same open project. Validation runs on the live 30 activities, Assurance on the rev 07 demo dataset. Owner should decide whether the demo stays separate.
- Finding: Scorecard says "No project is open" while Riverside Depot shows as open.
- Finding: Validation Method says "9 self-tests"; the page runs 13.

## Forensics (tab id `forensics`, 6 sub-screens)

| Rubric | Score | Evidence |
|---|---|---|
| Hierarchy | 3 | Each sub-screen has one main table or diagram; TIA and EoT share a right panel that competes with the editor. |
| Density | 3 | Windows path cards truncate ("Roof she…", "EF 04/10 · T…"). Compare shows 11 rows then cuts one in half. |
| Library match | 2 | Black "MIP 3.3" chips everywhere, black W6 card, black "All changes" row, black waterfall bars; 11 native selects on EoT; browser date inputs show `mm/dd/yyyy` and `10/25/2024` while the rest of the app reads DD/MM. |
| Ribbon duplication | 2 | Ribbon Sub-screens group repeats the 6 tabs. Page exports are not on the ribbon and stay. |
| State coverage | 3 | Trend shows "no activities", Windows and Half-step need two versions. Loading is the same text line. |
| Type discipline | 2 | 8 to 10 sizes on each sub-screen. |

Verdict: **light pass**, with Compare and EoT register as **redesign**. The layouts of Windows, Half-step, TIA and Trend hold; they take the same flat surface and tokens.

Artboard: canvas/project/Forensics.dc.html, all 6 sub-screens, tabs switch on the canvas.

Moves:
- Compare: the Revisions and Change type rail runs full height, which fixes a live bug: at 900 and at 1400 px the change-type list overflows onto Milestone history ("Resource periods", "Overtime", "Costs" print over it). Export, .csv, .md and Print / PDF go behind one Export menu.
- Windows: window cells in one row, longest path full width so no card truncates, half-step in the right rail.
- Half-step: split, plan changes and past analyses on the left, same half-step rail on the right.
- TIA: the fragnet is the library flow diagram; form fields become text-input and select-menu.
- Trend: 5 KPI, 6 small charts in one grid, then float, phase and revision tables; scrolls inside the sub-screen.
- EoT: inputs become library fields on DD/MM/YYYY, all 8 columns fit with no clipped Wellhead or Load-out date; claim rows nest under their milestone.

Source files: `app/src/views/analysis/forensics/Compare.jsx`, `Windows.jsx`, `HalfStep.jsx`, `Tia.jsx`, `Trend.jsx`, `EotRegister.jsx`, `OverlayBars.jsx`, `forensics.css`. `Monthly.jsx` belongs to Reports, not this page.

Library: data-table, compare-view, inline-diff, flow-diagram, stepper-form (TIA), line-chart, kpi-tiles, side-nav, filter-chips, segmented-control, select-menu, text-input, date-range-picker (date field only), status-pill, source-note.

Must stay: `fx-compare fx-show-gantt fx-compare-csv fx-compare-md fx-compare-print fx-compare-run fx-compare-swap fx-compare-chips fx-chip-<kind> fx-hist-csv fx-hist-md fx-mv-csv fx-windows fx-window-gantt fx-halfstep fx-halfstep-changes fx-halfstep-md fx-halfstep-save fx-halfstep-past fx-tia fx-tia-insert fx-tia-recover fx-tia-save-analysis fx-eot fx-eot-mip fx-eot-totals fx-eot-var fx-eot-notice-period fx-eot-governing fx-eot-rfd-N fx-eot-location-N fx-eot-wellhead-N fx-eot-loadout-N fx-trend fx-trend-md fx-trend-tiles fx-trend-tile-spit fx-trend-tile-bei fx-trend-tile-cpli fx-trend-scurve fx-trend-scurve-mode fx-trend-scurve-legend fx-trend-spi(t) fx-trend-cpli fx-trend-tf fx-trend-forecast fx-trend-critical fx-trend-phases fx-trend-spit-defs fx-trend-bands fx-trend-losers fx-trend-losers-gantt`.

Risks:
- `fx-compare-csv`, `-md`, `-print` go behind a menu: suites that click them directly must open it first.
- Charts in the mock are drawn from the real per-revision values. The S-curve is by revision, the app's is by date with the baseline running to 21/11; the chart renderer stays, only its frame changes.
- Native date input gives a free calendar popup and keyboard entry: the library field must keep both, and stored values stay ISO.
- Finding: Half-step demo row "A1260 → A1270 Landscaping → Snagging" names A1260 Landscaping; everywhere else A1260 is Commissioning.
- Open question (owner): the ribbon Sub-screens group and the page tab strip are the same list. Mocks keep the strip because the ribbon can collapse.
