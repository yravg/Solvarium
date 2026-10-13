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
