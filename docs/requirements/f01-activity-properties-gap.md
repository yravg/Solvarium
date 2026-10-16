# F01 Activity properties: gap against the Spider PRD (10 Oct 2026)

Source: `E:\devReference\grok-review Spider Project\PRD Spider Project.html` §5.3, §5.6, §6.7, §6.8, §7.2 to §7.4, §8.1, §10.1 and screen 54 (Activity properties, 14 pages). Compared with `app/src/workspace/windows/F01Window.jsx` and `logic/activityProps.js`. Static read, no suite run.

Main finding: the models already exist in sibling windows (F04 types, F11 assignments, F49 cost, F57 production, F61 switch / trigger, F68 materials). The F01 dialog shows a thin slice of them. Most work is wiring each page to its model through `propsOf` / `applyProps`, not new engine code.

A page marked "hidden" shows `none` when the open project has no such data (`pagesFor`). That is why Materials, Material sets and User fields read `none` on a project without materials or user fields.

| # | Spider page | In F01 today | Missing | Model that exists | Engine support |
|---|---|---|---|---|---|
| 1 | Data | name, code, short name, type code, NET, NLT, actuals, priority, volume plan, unit, Duration / Productivity / Milestone / Hammock, duration, calendar, ASAP / ALAP, scalable, key volume, colour, font | Switch and Trigger in the Type DPH list (6 types in Spider, 4 here); Volume [Remaining]; duration hours and days [Remaining] as two fields; Split (interruptible), continuous-work minimum, adjustable duration, relative priority, Target start / finish, Risk code, "in Monte Carlo" flag | `activityTypes.js`, `switches.js` | interruptions, relative priority, adjust durations: `calcOptions.js` says `no` |
| 2 | Additional | WBS text, codes (read-only), contract flag | membership of OBS / RBS / MBS (one node per structure, WBS-001), phase manager, work interruptions (planned stages: volume plus lag) | structures in F23 | none yet |
| 3 | Links | predecessor type and lag (working days), successors | link calendar, lag unit, driving flag, link condition Yes / No / Always, second lag, remaining lag, broken-link state | `switches.js` `p.cond` | link-calendar lags run in the Spider minute CPM only |
| 4 | Resources | units per resource | add / remove assignment, Prod, Load, Variable with NumberMin and LoadMin, Team, crew and skill assignment, type key, Calculate workload and Calculate productivity (ASG-002) | `assignCalc.js`, `crews.js`, `resModel.js`, F11, F51 | variable load and teams: `no` |
| 5 | Resource production | derived read-only table | plus / minus quantity at activity start, finish or a date (RES-007) | `periods.js`, F57 | modelled |
| 6 | Cost components | resource cost, crash | cost component entries fixed / per hour / per volume, formula components, "unit cost applied / ignored" (CST-004), centres | `costModel.js`, `costFormula.js`, F49 | rolled up in F8 |
| 7 | Materials | list of names | consumption and supply per activity: fixed, per hour, per volume, profile (MAT-001) | `materials.js`, F68 | balance warning only (MAT-003) |
| 8 | Material sets | list of names | kit assignment and quantity | `materials.js` | as above |
| 9 | User fields | table, edit, formula result | done | `userFields.js`, F49 | done |
| 10 | Switch / Trigger | formula roles, read-only | switch state Yes / No (manual or formula), outgoing-link conditions, trigger probability and Monte Carlo flag | `switches.js` `a.sw`, `a.trig` | done in the Spider minute CPM |
| 11 | Performance | FactStart, FactFin, remaining, percent | volume done and remaining, duration spent, quantity actual, resource-hours done, workload actual, material consumed and cost actual, expected finish (PRG-001 columns) | `perfApply.js`, F34 | done |
| 12 | References | read-only list | links to documents and other structures | none | none |
| 13 | Calculated data | ES, EF, LS, LF, TF, FF, critical | Spider float set (super, flex, finish float), drag (hours, days), critical type, delay reason, ASAP and ALAP dates, EVA fields (ACWP, BCWP, BCWS, SPI), NPV / IRR / MIRR, critical index, probability term | `analysis/parity/spiderFloats.js`, `spiderDrag.js`, `eva.js` | computed, not shown |
| 14 | Notes | free text | done | | |

## Delivery order proposed

- Part A (Data, Resources, Switch / Trigger): pages 1, 4, 10. Highest use, models ready.
- Part B (Production, Costs, Materials, Material sets, Performance): pages 5, 6, 7, 8, 11.
- Part C (Calculated data, Links, Additional, References): pages 13, 3, 2, 12.
- Engine-side fields of page 1 (Split, continuous work, adjustable duration, relative priority): show read-only with "engine support off" until the owner decides the engine item.

Each page ships with `applyProps` tests first (`test:ws-c01`), then the UI check in `scripts/test-ws-c01-ui.mjs`. Test on a Spider project (`SP Demo/1km_road_*.json`), not Riverside 30.

## T-07 Data page (parity/ui-T, 2026-10-13)

Page 1 now has the six-way kind row (Switch and Trigger locked on Free and Lite, ASSUMED), Volume [Remaining] (editable until progress exists, then derived; none for Milestone and Trigger), relative priority (stored on the activity, shown with the engine-support-off chip, not carried to a Spider source), Target start and finish (the error reads "Target finish is before target start.") and a Risk code list read from the carried `risks` table (Code column, ASSUMED). Tests: `test:f01-data`, `test:f01-data-ui`. Still open: Split, continuous-work minimum and adjustable duration (engine support off, read-only chips), time of day in the target dates (the day grid holds days).

## T-06 Links, Additional, References, Calculated data pages (parity/ui-T, 2026-10-13)

Links: one table for predecessors (type and lag edit; unit, calendar, condition, second lag, Left, Driving, State read-only), a pick radio plus Remove link with its reason text, successors read-only with the same columns, the mock lag error text. Additional: contract flag, one node per manual structure (assignMember moves the activity), work interruption stages as an editable table (volume plus lag in days, volumes must add up to the plan, stored as % through setStages). References: editable rows of kind, target and note (document links: http, https, mailto or no scheme, Ctrl+Click opens; activity targets must exist), stored on `a.refs`, engine off. Calculated data: two groups (Dates and float, Value and risk), Copy values, solved chip.

ASSUMED: stage lag is in days (the mock shows hours; the model keeps days); reference kinds are Document and Activity; the unit label for day-grid links is Working days. Not built: the phase manager select (no candidate list is documented), editing unit / calendar / condition / second lag (the engines do not run them), the Loading skeletons.
Tests: `test:f01-pages` (28 checks), `test:f01-pages-ui` (UI map).

## T-08 Resources, Production, Cost components, Materials pages (parity/ui-T, 2026-10-13)

Resources: a toolbar above the table (Add assignment, Remove, Calculate workload, Calculate productivity) works on the picked row; the buttons that cannot run say why as text (nothing picked; no volume or duration on the Data page); Calculate buttons are hidden for a viewer; the engine support off chip sits in the toolbar and next to each Variable box; the long per-row buttons that overflowed are gone. Production: the derived table is labelled read-only. Cost components: a Unit cost applied / ignored view (CST-004) filters the cost entries by the centre of their component. Materials: the engine-off chip "balance warning only"; with no project materials the page shows an empty state with Add material.

ASSUMED: a component with no cost centre counts as unit cost applied; Remove drops the picked assignment together with its edited Prod / Load / Team values; the type key column keeps its name (the mock calls it Assigned as and lists only Resource; crews and skills are in the Crews list below the table). Not built: Team as a select (no team list is documented), the Material Plan total column (no per-activity plan total exists in the model), the Loading skeletons.
Tests: `test:f01-res-ui` (UI map), the cost view check in `test-ws-c01b-ui`.
