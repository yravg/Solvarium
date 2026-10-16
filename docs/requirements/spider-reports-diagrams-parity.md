# Spider "Reports and diagrams" parity: work items

Date: 2026-10-14. Source of truth for Spider behaviour: the script command list and dialog names extracted from
the Spider binary (`E:\dev\Spider Project\sp code\spdemo_strings.txt`, lines ~29690-29900; dialogs `dlg_DistrProp`,
`dlg_AggregatePhase`, `dlg_TruncateProj`, `dlg_StatisticPropPage1`, `dlg_TrendPropPage1`, `dlg_RepTrendPropPage2`,
`dlg_GraphSectMonteCarloProp`) and the owner's Spider screenshots (Activity Gantt with the Mode list and the
stacked cost histogram panes). Design canvas: https://claude.ai/artifact/5CLPnwgSbeUv8u2ttnUhTd (one artboard per
item below; sample data only).

Current state (origin/main, checked 2026-10-14): `app/src/workspace/logic/reportsMenu.js` mirrors the whole Spider
menu. Only `d_dur` and `d_res` (Data distribution submenu) are still `soon`. Transfer to results statistics (I-01), Data
distribution (I-02, F66 Distribution tab), Availability (F47 avail) and the Aggregate report (F47 aggregate) are routed.
Gantt panes already cover cost, S-curve, EVA, ACWP, workload, trends, material balance, user field and cash flow
(`settings.js` PANELS). The items below are what remains; each artboard lists what is built today and the code it found.

## A. Diagrams window (F55) cleanup

**RD-01 Diagrams list holds diagrams only.** `logic/diagrams.js` `DIAGRAMS` mixes screen launchers (Activity Gantt,
Resource Gantt, 2D Modeling, Dashboard) with charts. Replace the list with Spider's diagram families, grouped:
Gantt panes (cost / resource / material histogram), Curves (banana curve, possible x feasible, EV curves), Flows
(cash, disbursement, financing, materials IN x OUT), Space (time x location), Risk (success probability trends,
probability distribution). Move Network / WBS / OBS charts to their own "Network" window entry (same F55 code,
own descriptor or view).
- Accept: the F55 nav lists no entry that only opens another tab; every entry renders in the F55 pane; Network,
  WBS and OBS charts stay reachable from View and the ☰ Menus (no main feature lost); `test-ws-*` smoke updated.
- Open (owner): chart entries are links that open the Gantt in their Mode (recommended), or charts are also drawn in F55.
- Artboard: `Main`.

**RD-02 Gantt + histogram panes per Mode.** Spider shows charts as panes UNDER the Activity Gantt on the same
timescale, chosen by a saved Mode (e.g. "035 Project cost histogram" = three stacked panes TOTAL / INDIRECT /
DIRECT cost, cumulative). Add a Mode picker; a Mode = Gantt layout + list of panes (field, cumulative, colour,
period). Panes resize, share zoom/scroll with the Gantt, show the data-date line.
- Accept: Mode 035 shows total = indirect + direct to the penny at every period; scrolling the Gantt scrolls the
  panes; a Mode saves with the Gantt layout (`layouts.js`) and survives reload; SVG/XLSX export of the panes.
- Artboard: `Mode035`.

## B. Charts (each one opens from the F55 list and as a Gantt pane)

| ID | Chart (Spider mode) | Accept | Artboard |
|---|---|---|---|
| RD-03 | Resource histogram qty & hours (055) + availability line + overloads in red + Resource overloads bar strip | demand per period equals the plan's usage (levelled or CPM, picker); red = demand above the resource calendar's capacity; the overloads bar equals the over-capacity KPI days | `ResourceHist` |
| RD-04 | Material histogram (045) + IN x OUT balance (110) | per-period consumption from material demands; stock line = deliveries − consumption; negative stock shaded and listed; works per material, material center, material set | `MaterialBalance` |
| RD-05 | Disbursement (550), financing (560), cash flow (570) | spend from the cost roll-up per period; financing tranches from F64; balance line; below-zero months shaded; cost of money matches F64 | `CashFlow` |
| RD-06 | Banana curve total spending (059) | early and late cumulative cost envelope, current plan, actual to data date; values equal the cost roll-up at early / late dates | `BananaCurve` |
| RD-07 | Possible x Feasible HR (100) | possible = CPM (no limits) demand, feasible = levelled demand; finishes shown equal CPM finish and RSC finish | `BananaCurve` |
| RD-08 | Time x Location (590) | reuse F72 data; crews coloured; buffer bands; clash list when a later crew enters an earlier crew's buffer | `TimeLocation` |
| RD-09 | Success probability trends (3 scenarios / Monte Carlo) + probability distribution | rows = project / phases / WBS / activities; targets = finish, cost, cost components, cost centers, materials, material sets; required-probability line; histogram + cumulative with P50 / P80 | `ProbTrends` |

## C. Menu entries (routed today, shallower than Spider)

**RD-10 Data distribution: duration and resource peak.** The F66 Distribution tab is built (finish, cumulative, cost). Add
Activity duration distribution and Resource peak distribution: the Monte Carlo run keeps the sampled duration of a picked
activity and the peak demand per resource per iteration; histogram + cumulative + percentile table as the built tab.
- Accept: `d_dur` and `d_res` turn `open`; P50 of a fixed-duration activity equals its duration.
- Open (owner): the Spider dialog `dlg_DistrProp` (spread a field over time into a Gantt pane) is a separate reading; it
  overlaps RD-02 Modes and is not designed.
- Artboard: `DataDistribution`.

**RD-11 Resources availability report.** Rows resources / resource centers / skills, columns periods; show free =
available − demand (or available, demand, all three); unit units or hours; min free column; export XLSX / CSV / PDF.
- Built: F47 avail tab (available / used / free per resource; XLSX, CSV, print). Gap: centre / skill rows, Show and
  Units / Hours selectors, min free column, a negative flag that is not colour only, PDF.
- Accept: available per period follows the resource calendar and exceptions; demand equals RD-03; negative cells
  flagged.
- Artboard: `AvailabilityReport`.

**RD-12 Aggregate** (`dlg_AggregatePhase`, fields `f_UseInAggregate`, `f_Aggregated`). Fold each chosen phase / WBS
node / flagged set into one activity: duration, dates, cost, volume, labour hours summed; resource demand = average
or peak; external links move to the aggregate, internal links dropped; output a new version (default) or replace
with undo.
- Accept: aggregate cost and volume equal the folded totals; project finish unchanged when demand = average and
  no resource limits; originals untouched in "new version" mode.
- Built: F47 aggregate tab sums resources flagged Aggregate per resource centre; activity folding is not modelled.
- Open (owner): Spider's phase aggregation may instead mean merging distributed phase files back (F67 / F75).
- Artboard: `Aggregate`.

**RD-13 Transfer data to the results statistics.** Built (I-01, `F47Transfer.jsx`). No work left.

## D. Report depth (one shared change in `reportGrid.js`, used by every report; artboard `ReportDepth`)

Built: F99 General report has 7 row kinds and field pickers; F47 templates exist for report, variance, EVA, success-trend
and print. Gap: one row-level choice and one saved definition shared by every report.

**RD-14 Row levels.** General report rows: activities, phases, WBS, resources, departments, OBS, project, PBS,
multi-project (today: activities, resources, costs). EVA, variance trend and success-probability trend reports:
activities, phases, WBS.
- Accept: a phase / WBS row equals the roll-up of its activities for every numeric field; EVA phase totals equal
  the F46 project total when all phases are selected.

**RD-15 Field picker.** Per report: general fields, cost components, cost centers, materials, material centers,
material sets, user fields, resource workload, formula fields (today: fixed 5-7 fields).
- Accept: every Spider "select ... for <report>" family has a picker; chosen fields export to XLSX / CSV with the
  same values the grid shows.

**RD-16 Templates per report and row level.** Save / load a template for general, EVA, variance trend and
success-probability trend reports at each row level (today: general report only, F47).
- Accept: a saved template restores row level, fields, grouping and period; templates travel with the version.

## Order

RD-01 and RD-02 first (they host every chart), then RD-14 / RD-15 (shared depth), then RD-03..RD-09, then the
missing entries RD-10..RD-13, then RD-16. Each item: failing test first in the suite of the area touched; the
reports menu test asserts the entry flips from `soon` to `open`.
