# Spider "Reports and diagrams" parity: work items

Date: 2026-10-14. Source of truth for Spider behaviour: the script command list and dialog names extracted from
the Spider binary (`E:\dev\Spider Project\sp code\spdemo_strings.txt`, lines ~29690-29900; dialogs `dlg_DistrProp`,
`dlg_AggregatePhase`, `dlg_TruncateProj`, `dlg_StatisticPropPage1`, `dlg_TrendPropPage1`, `dlg_RepTrendPropPage2`,
`dlg_GraphSectMonteCarloProp`) and the owner's Spider screenshots (Activity Gantt with the Mode list and the
stacked cost histogram panes). Design canvas: https://claude.ai/artifact/5CLPnwgSbeUv8u2ttnUhTd (one artboard per
item below; sample data only).

Current state: `app/src/workspace/logic/reportsMenu.js` already mirrors the whole Spider menu. Four entries are
greyed out (`soon`) and most open entries are shallower than Spider.

## A. Diagrams window (F55) cleanup

**RD-01 Diagrams list holds diagrams only.** `logic/diagrams.js` `DIAGRAMS` mixes screen launchers (Activity Gantt,
Resource Gantt, 2D Modeling, Dashboard) with charts. Replace the list with Spider's diagram families, grouped:
Gantt panes (cost / resource / material histogram), Curves (banana curve, possible x feasible, EV curves), Flows
(cash, disbursement, financing, materials IN x OUT), Space (time x location), Risk (success probability trends,
probability distribution). Move Network / WBS / OBS charts to their own "Network" window entry (same F55 code,
own descriptor or view).
- Accept: the F55 nav lists no entry that only opens another tab; every entry renders in the F55 pane; Network,
  WBS and OBS charts stay reachable from View and the ☰ Menus (no main feature lost); `test-ws-*` smoke updated.
- Artboard: `Main`.

**RD-02 Gantt + histogram panes per Mode.** Spider shows charts as panes UNDER the Activity Gantt on the same
timescale, chosen by a saved Mode (e.g. "035 Project cost histogram" = three stacked panes TOTAL / INDIRECT /
DIRECT cost, cumulative). Add a Mode picker; a Mode = Gantt layout + list of panes (field, cumulative, colour,
period). Panes resize, share zoom/scroll with the Gantt, show the data-date line.
- Accept: Mode 035 shows total = indirect + direct to the penny at every period; scrolling the Gantt scrolls the
  panes; a Mode saves with the Gantt layout (`layouts.js`) and survives reload; SVG/XLSX export of the panes.
- Artboard: `Main`.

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

## C. Missing menu entries (now greyed out in `reportsMenu.js`)

**RD-10 Data distribution on the graph** (`dlg_DistrProp`). Dialog: field (cost, cost component, cost center,
volume, material, material set, resource workload, user field), spread rule (evenly over working time / by
resource usage / at start / at finish), objects (filtered, selected, phases, WBS level), period, schedule
(current / early / late / baseline), cumulative, values on bars; result = a new Gantt pane, optionally saved in
the current Mode.
- Accept: the sum of the pane over all periods equals the field total of the chosen objects; "evenly" spreads by
  the activity's calendar working time; submenu `ddist` gets entries and stops being empty.
- Artboard: `DataDistribution`.

**RD-11 Resources availability report.** Rows resources / resource centers / skills, columns periods; show free =
available − demand (or available, demand, all three); unit units or hours; min free column; export XLSX / CSV / PDF.
- Accept: available per period follows the resource calendar and exceptions; demand equals RD-03; negative cells
  flagged; `avail` entry turns `open`.
- Artboard: `AvailabilityReport`.

**RD-12 Aggregate** (`dlg_AggregatePhase`, fields `f_UseInAggregate`, `f_Aggregated`). Fold each chosen phase / WBS
node / flagged set into one activity: duration, dates, cost, volume, labour hours summed; resource demand = average
or peak; external links move to the aggregate, internal links dropped; output a new version (default) or replace
with undo.
- Accept: aggregate cost and volume equal the folded totals; project finish unchanged when demand = average and
  no resource limits; originals untouched in "new version" mode; `aggregate` entry turns `open`.
- Artboard: `Aggregate`.

**RD-13 Transfer data to the results statistics.** Push actual results of completed (or in-progress) activities,
keyed by activity type / WBS / resource, into a statistics base: actual duration, productivity, unit cost,
material per unit. Append only; rows more than 30 % from the base mean are flagged for review first.
- Accept: a transfer adds exactly the previewed records; re-running the same transfer adds nothing (idempotent per
  activity + version); base stored per user/tenant through the server store (static build: localStorage);
  `transfer` entry turns `open`.
- Artboard: `TransferStats`.

## D. Report depth (one shared change in `reportGrid.js`, used by every report)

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
