# Intelligent Scheduling: coverage matrix

One row per item from the PRD and its references. The canvas (`docs/design/is-canvas`, boards IS01 to IS20) draws every screen named in the Screen column. The build follows the canvas after the owner's go. Linked from [docs/roadmap/intelligent-scheduling.md](../roadmap/intelligent-scheduling.md) and [docs/handoff/intelligent-scheduling.md](../handoff/intelligent-scheduling.md).

- PRD: rev B "Intelligent Scheduling module for Solvarium" (owner's Drive, 3 Nov 2026). Sections 5, 6, 8, 9, 13, 14.
- Webinar: BEXEL Learn Live Day 04, youtube ZVbCkgO2hOE (1:08:11, 2021-06-17). Times are h:mm:ss. K-numbers are the keyframes of the research package; they stay internal (clean room: no vendor screenshots, icons, logos or text ship).
- Recorded commands: the research package's behaviour table, rows B001 to B044 (from the vendor's public help pages).
- Help pages and method notes: the research package (`methods/`, `features/`), summarised in the Lessons section below.

Status: **built** = in the app and covered by a test. **partial** = the logic or part of the screen exists; the row says what is missing. **missing** = not in the app.

Stage: S1 to S6 as in the roadmap. S7 (proposed, owner to confirm) holds the PRD rows that no stage named yet: cost versions, library exchange, task activities, range levelling, scope update, snapshots, BI.

Board codes: IS01 Schedule editor, IS02 BoQ to zones, IS03 Methodology editor, IS04 Zone editor, IS05 Scope sets and location check, IS06 Schedule settings, IS07 Creation template and wizard, IS08 Preview and cycle report, IS09 Regeneration diff, IS10 Task editor, IS11 Line of balance by zone, IS12 Look-ahead, IS13 Range levelling, IS14 Custom task fields, IS15 Library exchange, IS16 Scope update, IS17 Cost versions, IS18 Period map and task report, IS19 Export codes and BI, IS20 Skedy generator tools, IS21 Generate tab (one workflow tab for ALICE and Intelligent Scheduling, built like Assure), IS22 to IS28 its seven steps (Scope, Zones, Methods, Generate, Optimize, Compare and Regenerate, 4D / Dashboard); every screen above has one entry there, not-built entries greyed with their stage.

## Counts

| Group | Rows | built | partial | missing |
|---|---|---|---|---|
| A. Functional requirements (PRD 6) | 43 | 6 | 29 | 8 |
| B. Behaviour rules (PRD 8, 9) | 24 | 13 | 3 | 8 |
| C. Workflows (PRD 5) | 5 | 0 | 2 | 3 |
| D. Acceptance tests (PRD 13) | 7 | 3 | 2 | 2 |
| F. Webinar features (V00 to V45, incl. V00b) | 47 | 4 | 25 | 18 |
| G. Recorded commands (B001 to B044) | 44 | 11 | 17 | 16 |
| Total | 170 | 37 | 78 | 55 |

E. Open questions: 12 rows, 9 assumed (the canvas draws the assumption), 3 open for the owner (Q3 cost versions, Q5 library location, Q12 ALICE recipe as item).

Most "partial" rows in A and F mean: the S1 generator logic is built and tested, but the screen that drives it is missing. The canvas draws those screens.

## A. Functional requirements (PRD section 6)

| ID | Source | What it does | Screen | Status | Stage |
|---|---|---|---|---|---|
| SOLIS-001 | PRD 6.1, 0:08:24 | Scope item store: id, cost code, description, qty, unit, location tags, source file and row | IS02 | built: `gen/boq.js scopeFromRows`, saved with `setExt('F186')` | S2 |
| SOLIS-002 | PRD 6.1 | Import scope from xlsx/csv with a saved column mapping | IS02 | built: F186 window, `test:f186-ui` | S2 |
| SOLIS-003 | PRD 6.1, K01 | Import IFC elements with building, storey, property sets; qty from a formula per cost item | IS05 | partial: ALICE `ifcElements` reads Level and Volume; no cost-item formula | S6 |
| SOLIS-004 | PRD 6.1, 0:21:59, K17 | Scope sets by rule (and / or / not over tags and properties), re-evaluated on import | IS05 | missing | S3 |
| SOLIS-005 | PRD 6.1, 0:13:02, K07 | Location check: items with no or conflicting location, suggested fix | IS05 | partial: F186 lists rows with errors; no location check | S3 |
| SOLIS-010 | PRD 6.2, 0:14:07, K08 | Cost breakdown with versions; a schedule bound to one cost version | IS17 | partial: activity cost and BAC exist; no versions | S7 |
| SOLIS-011 | PRD 6.2, 0:48:28 | Cost items without scope can be methodology items | IS03 | partial: generator `allowEmpty`; no screen | S3 |
| SOLIS-012 | PRD 6.2, K21 | Task cost = scope qty x unit cost + activity costs, Gantt column | IS01 | partial: generator writes cost; Gantt cost column exists; activity costs missing | S3 |
| SOLIS-020 | PRD 6.3, 0:10:05, K04, K05 | Methodology editor: graph, items from cost codes (one per code or merged), two levels | IS03 | partial: generator input format; no editor | S3 |
| SOLIS-021 | PRD 6.3, 0:11:14, K05 | Template relations FS/SS/FF/SF, lag in hours or % of predecessor, colour by type | IS03 | partial: generator handles them; no editor | S3 |
| SOLIS-022 | PRD 6.3, 0:17:30, K12 | Copy To Children flag on a relation | IS03, IS04 | partial: generator; no editor | S3 |
| SOLIS-023 | PRD 6.3, 0:19:22, K14, K16 | Constructive flag with integer offset (+ or -) | IS03 | partial: generator; no editor | S3 |
| SOLIS-024 | PRD 6.3, K05 | Canvas tools: new item, select, zoom, fit, auto arrange, duplicate methodology | IS03 | missing | S3 |
| SOLIS-025 | PRD 6.3, K26, K35 | Library of methodologies, zone sets, templates; import / export one JSON package | IS15 | missing | S7 |
| SOLIS-030 | PRD 6.4, K06, K17, K18 | Zone sets with ordered items; item = scope set, tag value or chainage range | IS02, IS04 | partial: zone sets from a BoQ column (F186); no editor, no chainage range, no scope-set item | S2/S3 |
| SOLIS-031 | PRD 6.4, 0:23:08 | Create relations: FS chain in item order, editable after | IS02, IS04 | partial: F186 makes and removes the chain; single links not editable | S2/S3 |
| SOLIS-032 | PRD 6.4, K22 | Zone relations with lag in hours or % DUR | IS04 | partial: generator; no editor | S3 |
| SOLIS-033 | PRD 6.4, K15 | Zone set flag "constructive" | IS04 | partial: generator; no editor | S3 |
| SOLIS-040 | PRD 6.5, K23, K29 | Creation template: ordered rule list (Up / Down); rule = zone set, methodology level 1/2 or classification level | IS07 | partial: generator `template.levels`; no screen | S3 |
| SOLIS-041 | PRD 6.5, 0:07:51 | Leaves only where scope exists; relink around missing items | IS08 | built: `gen/generate.js`, `test:gen` acceptance 1 | S1 |
| SOLIS-042 | PRD 6.5, 0:16:20 | Default duration from settings (40 h); name = item names joined by " – " | IS06, IS07 | partial: generator; settings screen missing | S3 |
| SOLIS-043 | PRD 6.5, K45 | Option "Create child tasks from cost items without scope" | IS07 | partial: generator; no screen | S3 |
| SOLIS-044 | PRD 6.5, K10 | Preview counts before writing; write into a new version; save template | IS07, IS08 | missing | S3 |
| SOLIS-045 | PRD 6.5 | Stable `gen_key` on every activity, WBS node and link | IS09 | built: `test:gen` | S1 |
| SOLIS-046 | PRD 6.5 | Skedy "Build a schedule" calls the generator and explains the result | IS20 | partial: Skedy button exists; no generator tools | S3 |
| SOLIS-050 | PRD 6.6, K09 | Settings: start, first day of week, default duration, lag calendar, constraint priority | IS06 | partial: Options and calendars exist; no generator defaults | S3 |
| SOLIS-051 | PRD 6.6, K42 | Manual tasks inside a generated schedule, with own duration and links | IS01, IS10 | built: normal Add / Link (kept on regeneration from S4) | S1/S4 |
| SOLIS-052 | PRD 6.6, K42 | Activities under a task: qty, unit, daily output, crew, unit cost, time-based cost | IS10 | partial: Materials view and resources exist; no activity rows | S7 |
| SOLIS-053 | PRD 6.6 | Duration from daily output, mode Sum or Max | IS10 | partial: ALICE `rateDurations` (volume / rate); no Sum / Max mode | S7 |
| SOLIS-054 | PRD 6.6, K48 | Custom task fields (text, number, list); bulk set; Gantt column, filter, group | IS14 | partial: Gantt settings know user fields; no field editor or bulk set | S5 |
| SOLIS-060 | PRD 6.7, K20 | Gantt with cost, critical path, relations | IS01 | built (existing Gantt) | — |
| SOLIS-061 | PRD 6.7, K30 | Logic view | IS01 | partial: Logic view exists; no generator origin on links | S3 |
| SOLIS-062 | PRD 6.7, K25, K40 | Line of balance: y-axis = zone items, one line per methodology item, drag to shift | IS11 | partial: F72 time-location chart and `logic/lob.js`; axis is not the zone set | S5 |
| SOLIS-063 | PRD 6.7, K20 | Status bar: total, leaf, relations, max level, generated vs manual | IS01 | partial: status bar exists; no generator counts | S3 |
| SOLIS-064 | PRD 6.7, K33, K56 | Task report: cost, labour, quantity per month | IS18 | partial: Reports and earned value charts | S7 |
| SOLIS-065 | PRD 6.7, K34 | Period map: zones x periods coloured by status (4D stand-in) | IS18 | missing | S6 |
| SOLIS-070 | PRD 6.8, K41 | Level on a date range, a resource subset, a task subset; mode delay or stretch | IS13 | partial: Level for the whole schedule (F18) | S7 |
| SOLIS-071 | PRD 6.8, K50, K51 | Look-ahead for a period, grouped by any fields | IS12 | partial: `analysis/lookahead`, Skedy preset; no grouping by field | S5 |
| SOLIS-072 | PRD 6.8, K53 | Scope update: match sources, missing-item policy | IS16 | missing | S7 |
| SOLIS-073 | PRD 6.8, K55 | Update a schedule from new scope, keep manual edits, report changes | IS09 | missing | S4 |
| SOLIS-074 | PRD 6.8, 1:07:30 | Monthly snapshots and compare | IS17 | partial: Save version and baseline exist | S7 |
| SOLIS-075 | PRD 6.8 | Export with zone and methodology as P6 activity codes | IS19 | partial: XER / P6 XML write activity codes; generator codes not mapped | S5 |
| SOLIS-076 | PRD 6.8, K46, K47 | BI export: tasks, cost by zone, EV by period as flat tables | IS19 | missing | S7 |

## B. Behaviour rules (PRD sections 8 and 9)

| ID | Source | Rule | Screen | Status | Stage |
|---|---|---|---|---|---|
| B8.1a | PRD 8.1 | Paths = cartesian product of the template's zone levels, in template order | IS07, IS08 | built: `test:gen` | S1 |
| B8.1b | PRD 8.1 | Scope of a path = intersection of its zone items' scope | IS08 | built: `test:gen` | S1 |
| B8.1c | PRD 8.1 | Leaf (M, P) only when scope with M's cost codes exists in P, or M is no-scope and allowed | IS08 | built: `test:gen` | S1 |
| B8.1d | PRD 8.1 | Leaf qty = sum of qty; cost = sum of qty x unit cost | IS08 | built: `test:gen` | S1 |
| B8.1e | PRD 8.1 | WBS follows the template rule order; level 1 items become WBS nodes | IS07, IS08 | built: `test:gen` | S1 |
| B8.2.1 | PRD 8.2 | Methodology link with Copy To Children repeats in every path where both ends exist | IS03, IS08 | built: `test:gen` | S1 |
| B8.2.2 | PRD 8.2, 0:07:51 | Relink around one or more missing items, with B's type and the larger lag, marked "relink" | IS08 | built: `test:gen` | S1 |
| B8.2.3 | PRD 8.2 | Zone link Z1 to Z2: copy per methodology item, or one WBS-node link when not copied | IS04, IS08 | built: `test:gen` | S1 |
| B8.2.4 | PRD 8.2, K14, K16 | Constructive offset k: (A, Li) to (B, Li+k); +1 next level, -1 level above | IS03, IS04 | built: acceptance 2 and 3 | S1 |
| B8.2.5 | PRD 8.2 | Drop duplicate links, keep the larger lag | IS08 | built: `test:gen` | S1 |
| B8.2.6 | PRD 8.2 | Report every cycle with the rule that made it; no write until fixed or accepted | IS08 | partial: report built; accept / fix screen missing | S1/S3 |
| B8.3 | PRD 8.3, K22 | % DUR lag = pct x predecessor duration, recomputed when durations change | IS04, IS09 | partial: computed at generation; recompute in S4 | S1/S4 |
| B8.4a | PRD 8.4a | Hours convert once on write: Spider minutes exact, day engines ceil with 1-day minimum | IS06 | built: `gen/units.js`, rounding table | S1 |
| B8.4b | PRD 8.4 | Duration from daily output: d = Q / DO / crew; Sum or Max | IS10 | missing | S7 |
| B8.4c | PRD 8.4 | Manual duration override wins and is kept on regeneration | IS09, IS10 | missing | S4 |
| B8.4d | PRD 8.4 | Time-based cost = rate x working days, updated each CPM run | IS10 | missing | S7 |
| B8.5a | PRD 8.5 | Same gen_key: keep id, progress, manual overrides; update qty, cost, default duration | IS09 | missing | S4 |
| B8.5b | PRD 8.5 | New key: add | IS09 | missing | S4 |
| B8.5c | PRD 8.5 | Removed key: started work kept and flagged "scope removed"; else removed (setting) | IS09 | missing | S4 |
| B8.5d | PRD 8.5 | Manual activities and links never touched; diff, accept, new version, CPM | IS09 | missing | S4 |
| B8.6 | PRD 8.6, K50 | Look-ahead: overlap with period, group by fields, qty pro-rated, table + xlsx + saved filters | IS12 | partial: period selection exists in `analysis/lookahead` | S5 |
| B8.7 | PRD 8.7, K41 | Range levelling: freeze outside range and subset; delay or stretch | IS13 | missing | S7 |
| B9a | PRD 9 | Output through the importer path; one full CPM after write | IS08 | built: `toDayProject` passes `solveCPM` | S1/S3 |
| B9b | PRD 9 | 5,000 leaves and 8,000 links under 30 s | IS08 | built: synthetic 5,000-leaf case in `test:gen` | S1 |

## C. Workflows (PRD section 5)

| ID | Source | Steps | Screen | Status | Stage |
|---|---|---|---|---|---|
| W1 | PRD 5 | BoQ, mapping, methodology, zone sets, wizard with preview, generate into a version, review, level | IS02, IS03, IS04, IS07, IS08, IS01, IS11 | partial: steps 1, 2, 4 built (F186) | S2/S3 |
| W2 | PRD 5, K12 to K16 | Copy To Children, constructive levels, stairs offset -1, regenerate with diff | IS03, IS04, IS09 | partial: logic built; screens missing | S3/S4 |
| W3 | PRD 5, K42, K45 | Manual tower crane task with time-based cost; no-scope methodology | IS10, IS07 | missing | S3/S7 |
| W4 | PRD 5, K48, K50 | Custom field Subcontractor, bulk set, look-ahead Month, Subcontractor, Building, Level | IS14, IS12 | missing | S5 |
| W5 | PRD 5, K53, K55 | New BoQ, match sources, re-price, duplicate and update or regenerate | IS16, IS17, IS09 | missing | S4/S7 |

## D. Acceptance tests (PRD section 13)

| ID | Test | Screen | Status | Stage |
|---|---|---|---|---|
| AT1 | Road 5 x 12, 3 missing = 57 leaves, no open ends, relink marked | IS08 | built: `test:gen` | S1 |
| AT2 | 2 buildings x 6 levels, constructive +1 | IS08 | built: `test:gen` | S1 |
| AT3 | Stairs offset -1 | IS08 | built: `test:gen` | S1 |
| AT4 | 30 % DUR lag; change B1 duration and the lag follows | IS09 | partial: generation half in `test:gen`; follow-on in S4 | S1/S4 |
| AT5 | Remove 10 BoQ rows, regenerate: 10 changes, manual crane task and SS link kept | IS09 | missing | S4 |
| AT6 | XER round trip keeps count, links, codes | IS19 | missing | S5 |
| AT7 | 5,000-leaf generation under 30 s on the demo server | IS08 | partial: local synthetic case passes; server not checked | S3 |

## E. Open questions (PRD section 14 and roadmap)

| ID | Question | Assumption the canvas draws | Status |
|---|---|---|---|
| Q1 | BoQ first or IFC too | BoQ now, IFC in S6 | assumed |
| Q2 | Road zones: chainage ranges, named sections, or both | both: zone item "Tag value" or "Range from / to" (IS04) | assumed |
| Q3 | Cost-version concept behind BAC | new cost versions; a schedule binds one (IS17) | open |
| Q4 | Spider volume-based duration covers daily output | reuse ALICE `rateDurations`, add Sum / Max (IS10) | assumed |
| Q5 | Libraries: per user, company or shared | per project plus a company library file (IS15) | open |
| Q6 | Regeneration deletes started work | never (IS09) | assumed |
| Q7 | Line of balance own view or Timeline mode | a mode of the F72 time-location chart: axis "Zone set" (IS11) | assumed |
| Q8 | SolvaMods API for look-ahead scripts | look-ahead is a built-in window; no script console (IS12) | assumed |
| Q9 | Vendor unknowns: multi-gap relink, offset counting, % lag frozen, leveller priorities | rules as in B8.2.2, B8.2.4, B8.3; stretch mode as B8.7 | assumed |
| Q10 | Paths and owners of roadmap and handoff | this repo's roadmap and handoff files | assumed |
| Q11 | Part days in the day engines | whole days, ceil, 1-day minimum | assumed |
| Q12 | ALICE recipe as a methodology item | not drawn; later | open |

## F. Webinar features (ZVbCkgO2hOE, in video order)

| ID | Time, frames | What is shown | Screen | Status | Stage |
|---|---|---|---|---|---|
| V00 | 0:06:14 to 0:08:24, K01 to K03 | Two axes: zones (where) and methodology (order); tasks = methodology x zones where elements exist; relink around missing | IS07 | built: generator logic | S1 |
| V00b | 0:08:58 to 0:10:02 | Cost breakdown required, prices optional; empty cash-flow without prices | IS17 | partial: costs optional today; no cost breakdown screen | S7 |
| V01 | 0:10:05, K04, K05 | New methodology from cost items: one item per cost item or one combined | IS03 | missing | S3 |
| V02 | 0:11:14, K05 | Relations FS / SS / SF / FF with lag; edge colour by type | IS03 | missing | S3 |
| V03 | 0:11:52, K06 | Zone set "Levels", items reference building storeys | IS04 | missing | S3 |
| V04 | 0:13:02, K07 | Auto distribute: move mis-levelled elements to the right storey | IS05 | missing | S6 |
| V05 | 0:14:07, K08 | New schedule bound to a cost version | IS01, IS17 | missing | S7 |
| V06 | 0:14:41, K09 | Settings: start, 40 h default, calendars, constraint priority | IS06 | partial: start and calendars exist | S3 |
| V07 | 0:15:14, K10 | Creation wizard: methodology items then levels; save as template | IS07 | missing | S3 |
| V08 | 0:15:48 | Generated tasks named from items, linked from both editors, 40 h each | IS08 | built: generator logic | S1 |
| V09 | 0:16:20, K11 | 4D / 5D view with legend and animation | IS18 | missing | S6 |
| V10 | 0:17:30, K12, K13 | Copy To Children | IS03 | partial: logic only | S3 |
| V11 | 0:19:22, K14, K15 | Constructive relation offset 1; Levels zone set constructive | IS03, IS04 | partial: logic only | S3 |
| V12 | 0:20:56, K16 | Negative offset for stairs | IS03 | partial: logic only | S3 |
| V13 | 0:21:26, K17 | Zone items from smart selection sets, one per storey name across buildings | IS04, IS05 | missing | S3 |
| V14 | 0:22:34, K18 | Extra zone level Phases from a property, Create Relations | IS04 | partial: F186 makes zone sets from a column | S2/S3 |
| V15 | 0:23:35, K19, K20 | Wizard with three levels; revision Gantt | IS07, IS01 | partial: logic only | S3 |
| V16 | 0:24:55, K21 | Property column in Gantt (Total Cost) | IS01 | built: Gantt columns | — |
| V17 | 0:25:50, K22 | Buildings zone link with lag 30 % of duration | IS04 | partial: logic only | S3 |
| V18 | 0:26:40, K23, K24 | 151 tasks, 102 leaf, 207 relations in the status bar | IS01 | partial: status bar has no generator counts | S3 |
| V19 | 0:27:49, K25 | Line of balance view | IS11 | partial: F72 | S5 |
| V20 | 0:29:00, K26, K27 | Import predefined methodologies through Exchange | IS15 | missing | S7 |
| V21 | 0:30:10 to 0:31:55, K28, K29 | Two-level methodology; 675 / 436 / 959; Duration (Days) column | IS03, IS01 | partial: logic only | S3 |
| V22 | 0:31:55, K29 | Rule reference types: Buildings, Methodology Items, Methodology Levels, Classification Level | IS07 | partial: logic only | S3 |
| V23 | 0:33:48, K30, K25 | Viewers: Gantt, Logic, Line of balance | IS01, IS11 | partial: Gantt and Logic exist | S3/S5 |
| V24 | 0:35:36, K31 | Context menu, select scope of tasks, find | IS01 | partial: context menu and find exist; scope selection missing | S3 |
| V25 | 0:35:36, K32 | Task editor tabs: Time, Relations, Rules, Cost, Quantities, Resources, Activities, Properties, Documents, Settings | IS10 | partial: Activity properties window has some tabs | S7 |
| V26 | 0:36:05, K33 | Task report: cost per month | IS18 | partial: Reports | S7 |
| V27 | 0:36:40, K34 | 5D simulation: cash flow and % complete legend | IS18 | missing | S6 |
| V28 | 0:36:50 to 0:38:40, K35 | Exchange: export cost, methodologies, zones, templates; import elsewhere | IS15 | missing | S7 |
| V29 | 0:39:20 to 0:42:44, K36 to K38 | Large project: auto distribute, relink level items to sets, buildings lag 40 % | IS04, IS05 | partial: logic only | S3 |
| V30 | 0:43:20, K39 | 4,338 tasks, 2,740 leaf, 6,765 relations, max level 5 | IS08 | built: 5,000-leaf case | S1 |
| V31 | 0:44:31, K40 | Line of balance for all buildings | IS11 | partial: F72 | S5 |
| V32 | 0:45:35, K41 | Levelling entry: date range, resource list, affected tasks | IS13 | missing | S7 |
| V33 | 0:46:40 to 0:47:51, K42 | Manual tower crane task, SS link, activity at 1,000 per working day | IS10 | partial: manual task and link exist; time-based cost missing | S7 |
| V34 | 0:48:28 to 0:51:24, K43 to K45 | Methodology from cost items with no elements; wizard option; Update refreshes link rules | IS03, IS07 | partial: logic only | S3 |
| V35 | 0:52:00, K46, K47 | BI export: cost by building / level, EV page | IS19 | missing | S7 |
| V36 | 0:53:55, K48 | New text property Subcontractor, bulk set, Gantt column | IS14 | partial: user fields in Gantt settings | S5 |
| V37 | 0:55:45, K49, K50 | Script console: look-ahead sets by subcontractor for a period | IS12 | partial: look-ahead without grouping | S5 |
| V38 | 0:57:10, K51 | Look-ahead without subcontractor grouping | IS12 | partial: `analysis/lookahead` | S5 |
| V39 | 0:58:33, K52 | Project update with three new sources | IS16 | missing | S7 |
| V40 | 0:59:40, K53 | Match sources; missing: delete, keep, keep and tag | IS16 | missing | S7 |
| V41 | 1:01:22 to 1:02:46, K54 | Auto-assign cost of the new design to a new cost version; compare | IS17 | missing | S7 |
| V42 | 1:03:20, K55 | Duplicate schedule, rebind to new cost version, Update keeps tasks, links, durations | IS09, IS17 | missing | S4/S7 |
| V43 | 1:04:25, K56 | Updated simulation and task report charts | IS18 | partial: Reports | S7 |
| V44 | 1:05:50 | Game-engine add-in announced | — | missing (out of scope) | — |
| V45 | 1:06:23 | Q&A: subcontractors by task property; claims by one schedule saved per month | IS14, IS17 | partial: Save version exists | S5/S7 |

## G. Recorded commands (B001 to B044)

| ID | Vendor area | Command | Screen | Status | Stage |
|---|---|---|---|---|---|
| B001 | Schedule list | New schedule | IS01 | partial: new version exists; no cost-version binding | S3 |
| B002 | Schedule list | Edit | IS01 | built: version rename | — |
| B003 | Schedule list | Delete | IS01 | built: version delete | — |
| B004 | Schedule list | Duplicate | IS01, IS17 | built: Save as | — |
| B005 | Exchange | Import | IS15 | partial: schedules (XER / XML / xlsx); no library import | S7 |
| B006 | Exchange | Export | IS19 | partial: schedules; generator codes missing | S5 |
| B007 | Schedule list | Update (refresh from scope) | IS09 | missing | S4 |
| B008 | Creation | Creation wizard | IS07 | missing | S3 |
| B009 | Templates | Creation template | IS07 | missing | S3 |
| B010 | Templates | Methodology editor | IS03 | missing | S3 |
| B011 | Templates | Zone editor | IS04 | missing | S3 |
| B012 | Views | Logic view | IS01 | built | — |
| B013 | Views | Gantt view | IS01 | built | — |
| B014 | Views | Line of balance view | IS11 | partial: F72 | S5 |
| B015 | Gantt toolbar | Compare with | IS17 | partial: baseline compare | S7 |
| B016 | Gantt toolbar | Filter | IS01 | built | — |
| B017 | Gantt toolbar | Expand / collapse all | IS01 | built | — |
| B018 | Gantt toolbar | Show / hide relations | IS01 | built | — |
| B019 | Gantt toolbar | Show critical path | IS01 | built | — |
| B020 | Gantt toolbar | Colouring | IS01 | partial: bar styles; colour by zone or methodology missing | S3 |
| B021 | Window | Pop out | IS01 | partial: workspace windows float | — |
| B022 | Settings | Time tab | IS06 | partial: Options | S3 |
| B023 | Settings | Animation tab | IS18 | missing | S6 |
| B024 | Settings | Colour tab | IS06 | missing | S3 |
| B025 | Calendars | Calendars | IS06 | built: calendar editor | — |
| B026 | Task | Task editor | IS10 | partial: Activity properties | S7 |
| B027 | Task | Link rule (task to scope) | IS10 | missing | S4 |
| B028 | Selection | Select parent / leaf / linked scope | IS01 | partial: selection exists; leaf and scope selection missing | S3 |
| B029 | Optimisation | Update task duration (Sum / Max) | IS10 | missing | S7 |
| B030 | Optimisation | Levelling (range) | IS13 | partial: whole-schedule Level | S7 |
| B031 | Progress | Progress entry | IS01 | partial: progress update exists | — |
| B032 | Progress | Baseline selection | IS17 | partial: baseline exists | S7 |
| B033 | Animation | Play | IS18 | missing | S6 |
| B034 | Script console | Look-ahead scripts | IS12 | partial: look-ahead preset | S5 |
| B035 | Cost | Auto-assign cost items | IS17 | missing | S7 |
| B036 | Cost | Edit cost item (daily output, unit cost) | IS17 | partial: F186 reads unit rate | S7 |
| B037 | Cost | Export / import classification (Excel) | IS15 | missing | S7 |
| B038 | Cost | Resources | IS10 | partial: resources exist | S7 |
| B039 | Cost estimate | Cost versions and reports | IS17 | missing | S7 |
| B040 | Model | Selection sets | IS05 | missing | S3 |
| B041 | Model | Custom breakdown structure | IS05 | missing | S6 |
| B042 | App menu | Exchange import / export | IS15 | missing | S7 |
| B043 | App menu | Save | IS01 | built | — |
| B044 | Cloud | Publish / update to cloud | — | partial: project server save; out of scope | — |

## Lessons: how the reference models the problem

1. **Two axes, one product.** Methodology is the order of work (what follows what); zones are where work happens (in which order the places are done). The schedule is methodology items spread over zone paths, filtered to where scope exists. Neither axis knows durations.
2. **Methodology is built from the cost breakdown.** Items are picked from cost items, one per cost item or merged. That is how every generated task already carries scope, quantity and cost (5D for free). Level 1 = groups of works, level 2 = sub-works inside a group.
3. **Zones are references, not copies.** A zone item points at a building, a storey, a property value, or a rule-based set. When scope changes, the set re-evaluates and the next update follows. "Create relations" makes the default FS chain in item order; the planner then edits single links.
4. **Relations carry three switches.** Type and lag (hours or % of the predecessor), Copy To Children (repeat the link inside every zone path), and Constructive with an offset (link across zone items: +1 next level, -1 the level above). The zone set must also be marked constructive.
5. **The template is the WBS.** The order of rules in the creation template sets the levels of the task tree (for example Building, Level, Work group, Work). A different order gives a different tree and a "less optimised" schedule. Rules are fixed (items that exist now) or dynamic (new items create new tasks on update).
6. **Missing scope never leaves a hole.** No task where nothing exists; its links pass on to the next existing item (relink). Cycles are the planner's to fix.
7. **Uniform durations first, then optimise.** Leaves start at the default (40 h). Durations come later from daily output (Sum or Max over activities), from levelling (stretch), or by hand. The vendor advises duplicating the schedule first so the result can be compared. Manual edits must survive the next update.
8. **Quantities to durations.** Daily output sits on the cost item (work a crew does per day). Duration = qty / daily output; Max is the recommended mode. Time-based costs (crane per working day) follow duration.
9. **Update keeps the planner's work.** New design: match old and new sources, decide what happens to missing items, re-price into a new cost version, duplicate the schedule and update. Tasks, links and durations stay.
10. **The 4D link is a by-product.** Because tasks come from scope, each task already knows its elements, so 4D / 5D playback needs no linking step. Solvarium has no 3D; the period map (zones x periods) is the stand-in.
11. **Look-ahead is a selection, not a report.** The period's tasks are grouped by any field (month, subcontractor, building, level) and saved as sets to share.
12. **The vendor UI pattern.** Every editor is the same three-part window: a list or tree of objects on the left, a work area in the middle (graph, grid or chart), the selected object's properties on the right, a command bar on top and counts in the status bar. The canvas keeps this arrangement inside Solvarium's own chrome and B1 components; it copies no vendor text, icon or image.
