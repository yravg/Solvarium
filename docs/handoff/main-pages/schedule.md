# Schedule group: page specs

Scores 0 to 5, higher is better. Measured at 1600 x 900 on Riverside Depot, 30 activities (S\pages\audit.json, S\pages\schedule\*.png; mock renders in S\pages\schedule\mock\). Drawings in the artboards are the app's own SVGs, captured from :33044 with tokens inlined, so their numbers are real; their inner SVG text is not restyled and is not counted in the type limit. Generator: S\tools\schedule-mock.mjs. Render check: S\tools\schedule-rend.mjs (real dc runtime, every state, 0 errors, at most 3 sizes on any state: 11, 12, 18).

## gantt (tab `gantt`), bars and tabs only
Artboard: canvas\project\Gantt.dc.html. Verdict: **light pass**.
| Criterion | Score | Evidence |
|---|---|---|
| Hierarchy | 4 | The canvas is the page; three stacked rows under it take 72 px from it. |
| Density | 4 | Rows are P6 tight; `gantt-foot`, `gantt-status`, `gantt-mat-empty` repeat "30 activities" and "materials: none yet". |
| Library | 3 | Toolbar is close to it; pills of radius 9, native selects in playbar and Gantt settings; settings tabs and selection bar use black as a state. |
| Ribbon duplication | 3 | Filters, Sort, Timescale also sit on the Layout group; view modes sit on Display. |
| States | 4 | `gantt-mat-error`, `-locked`, `-empty`, `gt-intr-loading`, `gt-intr-reason` exist. |
| Type | 3 | 9, 9.5, 10, 11, 11.5 px across bars. |

Changes: toolbar groups split by hairlines, same controls. Filters and Sort stay: they show the live state and need context. Foot, status and materials notice become one 28 px strip; the long caption moves to an info tooltip, the materials notice to a pill tooltip beside Open Materials. Playbar: library select, Play in accent. Selection bar: light surface, not black. Settings: flat underlined tabs, segmented controls, library selects. Gantt options popover: same controls, library buttons. Canvas untouched.
Files: `views/GanttTab.jsx` (tool, opts, selection bar, foot, status, settings aside), `views/GanttPlay.jsx`, `design/b1-screens.css`.
Library: segmented-control, select-menu, button, status-pill, tooltip, text-input.
Must stay: `gantt-toolbar`, `gantt-modes`, `gantt-mode-*`, `fs-f-open`, `fs-s-open`, `gantt-view-lens`, `gantt-crit-split|path|menu|toggle`, `gantt-zoom-select|slider|in|out`, `gantt-play-strip`, `gantt-diagrams`, `gantt-asg-show|expand|collapse`, `gt-formulas`, `gantt-foot`, `gantt-status`, `gantt-status-cursor`, `gantt-mat-*`, `gantt-opts-*`, `wq-tg-*`, `gt-intr*`, `gt-unit*`, `gt-cols-*`, `gantt-settings*`, `gantt-tab-*`, `gantt-layout-*`, `gantt-playbar`, `gantt-play-*`, `gantt-export-svg`. Conditional items not drawn keep their place: back and focus chips, ACWP count, sort chip, Spider units, timeline style and lanes, `tl-legend`.
Risks: `test:surface` and any suite that reads the two foot rows as separate boxes; legend text must survive the shorter strip at 1024 wide, so legend drops before status there. Gantt options keeps two rows at under 830 px.

## sim (tab `sim`)
Artboard: canvas\project\Simulate.dc.html. Verdict: **light pass**.
| Criterion | Score | Evidence |
|---|---|---|
| Hierarchy | 3 | Schedule leads, but five cards compete; only 7 rows of bars show above Resource profiles at 900 high. |
| Density | 3 | Priority order fits 16 of 30; 12 px gutters around every card. |
| Library | 2 | Own `card` boxes, mono caps labels, black bottom bar and black speed chip. |
| Ribbon duplication | 4 | Level and Optimize are ribbon only; the page repeats nothing. |
| States | 2 | Move log has an empty text; Convergence is a blank box; no loading state on a run. |
| Type | 1 | 8 sizes in the audit: 8.5 to 13. |

Changes: three columns on one surface with rules. All 30 priority rows fit. Resource profiles keep the same time scale. Convergence gets empty axes and ruled tiles. Bottom bar turns light: Play in accent, speed as a segmented control, Skip and Tour as quiet buttons. Rail collapse stays. The activity box stays at the foot of the right column; the j12051_2 reference box takes the same slot above it. Tour overlay is unchanged apart from colours.
Files: `views/SimulateTab.jsx`, `views/Footer.jsx` (the bar), style strings in `App.jsx`, `design/b1-screens.css`.
Library: data-table, kpi-tiles, segmented-control, status-pill, button.
Must stay: rails `sim-left`, `sim-right`, row click, bar click, `simulatetab.*` strings, tour controls, speed chips, the Step and Play actions, the transitions on rows and bars.
Risks: the bar runs live animation state from `App.jsx`, change styles only. Dense rows must keep the absolute-position animation of the priority list, so the table look is CSS on the existing rows, not a real table.

## how (tab `how`)
Artboard: canvas\project\HowItWorks.dc.html, all 5 steps click. Verdict: **light pass**.
| Criterion | Score | Evidence |
|---|---|---|
| Hierarchy | 4 | Step list leads to one stage. Black active card is the loudest thing on screen. |
| Density | 3 | Step 1 pushes its chart under the bottom pane at 900 high; a table and chart stack. |
| Library | 2 | Own table grid, stat boxes, arrow rows between steps. |
| Ribbon duplication | 5 | Nothing repeats. |
| States | 3 | Fixed demo, no empty state needed; step 5 has no loading state during its run. |
| Type | 2 | 7 sizes: 9 to 17, plus mono labels. |

Changes: steps become a numbered list, active is raised neutral with an accent number, arrows go. Table and chart sit side by side on steps 1 and 4 so nothing falls below the fold. Stats become ruled tiles. Controls stay under the drawing.
Files: `views/HowTab.jsx`, `state/how.js` (node style strings), `design/b1-screens.css`.
Library: data-table, kpi-tiles, button, source-note, status-pill.
Must stay: rail `how-left`, `howNodes` click, Reset, Prev, Next, Place all, all `how*` values.
Risks: `howJustVisible` and `howConsistVisible` are set false and never true in `state/how.js`, so `JustifySchematic`, the recipe, Replay stored best and Run the demo search twice are unreachable. Not drawn. Left in place; owner decides whether they return.

## drag (tab `drag`)
Artboard: canvas\project\Drag.dc.html, the 4 samples switch. Verdict: **redesign**.
| Criterion | Score | Evidence |
|---|---|---|
| Hierarchy | 2 | The answer is the table, yet the rail takes 300 px of explanation and it opens below a sample chart. |
| Density | 2 | Row buttons wrap to two lines, 28 rows need a scroll past 900 high. |
| Library | 1 | Four stacked cards in the rail, a native select, black and orange active chips, a dark Net payoff block. |
| Ribbon duplication | 4 | Page is clean; ribbon only opens it. |
| States | 3 | "run to calc" before a run, parity badge; no loading text while Run all works. |
| Type | 2 | 10 sizes in source, 8.5 to 14. |

Also broken today: at content width Run all, DRAG COST and FLOAT sit off the right edge (`dlGridCols` is wider than the column; the sample chart clips too) and the Agent button covers the table.
Changes: the rail stays (`rail-drag-left`, owner decision 2026-11-01) and holds the definition and the explanation; it folds by default below 1440 px wide and keeps its stored state. Samples become a segmented control in one top bar with the parity badge; the definition is one line. Table takes full width, all columns visible, Run all and Reset durations in its header. Sample schedule sits above it for the three samples. Current dataset adds a right column: Drag mode, then Acceleration what-if with library select, slider and an ok-tinted Net payoff.
Files: `views/DragLabTab.jsx`, drag style strings in `App.jsx`, `design/b1-screens.css`.
Library: segmented-control, data-table, select-menu, status-pill, button, source-note.
Must stay: `draglab-parity`, `onCrashPick`, `onCrashCut`, `onDlRunAll`, `onDlReset`, every `r.onZero`, sample and mode chips.
Risks: The what-if select shows a shortened option; the real list keeps `−2d max @ £2k/d`. "new duration 106wd" comes from the app while the project reads 93 wd; check that before release.

## timecost (tab `timecost`), sub-tabs crash, candidates, network
Artboard: canvas\project\TimeCost.dc.html, sub-tabs, lower tabs, plan tabs and curve switch. Verdict: **redesign**.
| Criterion | Score | Evidence |
|---|---|---|
| Hierarchy | 2 | Five KPI boxes, two tag rows and 26 buttons open the page; Manual cut, Logic network and Scenario comparison fall below the fold. |
| Density | 2 | Page needs about 1,100 px of height; bars of tags and helper text waste the first 180. |
| Library | 2 | 16 shadows, 37 pill shapes, tags and boxes in several radii; Candidates has 8 native selects and row labels colliding at this width. |
| Ribbon duplication | 3 | Candidates and Network on the ribbon repeat the page tabs; Peaks and Costs do not repeat. |
| States | 4 | `tc-empty` (gate, setup, cost, limits), `tc-gate`, `tc-delay-empty`, `tc-net-empty`, `tc-net-loop`. |
| Type | 3 | 5 sizes, 9.5 to 11.5, but the KPI and tag sizes are ad hoc. |

Changes, Crash: one surface. KPI band of 5 ruled tiles with Save as scenario and Send to review at its end; Scenarios (n) joins them when saved ones exist. One pill row. Curve and Step log share the first row; Acceleration is the Step log footer. Below, Manual cut and Scenario comparison are tabs, Logic network preview stays beside them. Nothing scrolls the page at 900 high. Step 5 tags sit under the log so columns stay clean.
Changes, Candidates: controls in one bar, library select per row, right column tabs Sequence (with Step options), Change-log preview, Export.
Changes, Network: one toolbar, drawing, note, Playback · S-curve with segmented controls and a library select.
Files: `views/analysis/timecost/Crash.jsx`, `Acceleration.jsx`, `Network.jsx`, `Compare.jsx`, `Playback.jsx`, `design/b1-screens.css`.
Library: kpi-tiles, data-table, segmented-control, select-menu, text-input, status-pill, button, source-note, tooltip.
Must stay: every `tc-*` testid, including `tc-crash`, `tc-view-*`, `tc-step`, `tc-least`, `tc-full`, `tc-series-*`, `tc-log-*`, `tc-undo`, `tc-cand-*`, `tc-addback-*`, `tc-removeback-*`, `tc-save-*`, `tc-send-review`, `tc-compare*`, `tc-cmp-*`, `tc-accel*`, `tc-cut-*`, `tc-step-*`, `tc-net-*`, `tc-mode-*`, `tc-zoom-*`, `tc-play-*`, `tc-aon`, `tc-aoa`, `tc-curve`, `tc-delay-*`, `tc-gate*`, `tc-empty`, `tc-label`, `tc-coverage`, `tc-deadline-*`, `tc-ld-*`, `tc-parallel`, `tc-zero-days`, `tc-p6-stop`.
Conditional items not drawn keep their place: gate banner above the KPI band, warnings and what-if tags in the pill row, soften button, the save dialog and scenario list popovers, row-level bought-no-time note, selected activity bar under Network in Timeline style, Timeline/diagram style switch, WBS bands toggle.
Risks: the Compare panel hides from the tree until its tab opens, so suites that read `tc-compare` on load must click the tab first, or the tab content stays mounted and hidden. The curve legend wraps in Delay view; series switches hide there as today. Step log needs 590 px; below 1400 px wide it scrolls inside as today.

## Unrelated findings, not fixed
- How step 4 caption says "green (top)" but the bars are blue, and says different duration while both orders give 19d.
- Simulate legend draws "activity" in ink while bars are blue. The mock shows blue.
- How step 3 pending labels D to H are tan on white, under 4.5:1. They are SVG text in the drawing and the drawing is unchanged.
