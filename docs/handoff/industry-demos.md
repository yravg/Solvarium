# Industry demo projects in Spider .sprj (T-DEMO-01, 2026-11-11)

Owner ask: several `.sprj` projects like the 1km road demo, one per industry, each with five versions (progress updates) and the
optimistic / expected / pessimistic scenario files, carrying everything a Spider file carries (project performance, Monte Carlo ...).

## What

Eight invented projects (no client data: names, places, people, quantities and rates are made up), in Projects > Demos, one folder each:

| industry | file stem | activities | links | calendar |
|---|---|---|---|---|
| Commercial building (tower) | `Harbourview_Tower` | 173 | 315 | 5 x 9 h |
| Bridge / civil infrastructure | `Kestrel_Bridge` | 84 | 149 | 6 x 10 h |
| Offshore platform hook-up and commissioning | `Corvina_Alpha_HUC` | 96 | 177 | 7 x 12 h |
| Refinery turnaround | `Saltmarsh_CDU2_TAR` | 98 | 158 | 7 x 24 h |
| Solar farm | `Redgum_Solar` | 86 | 156 | 6 x 9.5 h |
| Pipeline | `Tamarind_Pipeline` | 112 | 208 | 6 x 10 h |
| Mining (pit and plant) | `Ironbark_Mine` | 84 | 145 | 7 x 11 h |
| Hospital fit-out (MEP heavy) | `St_Aldric_Hospital` | 118 | 248 | 5 x 8.5 h |

Each folder: `<stem>.001-.005.sprj` (baseline, then four progress updates) and `<stem>_opt / _exp / _pes.001-.005.sprj` (the three Spider
risk scenarios of each update): 20 files per industry, 160 in all.

Every file carries: WBS (areas, units such as levels / spans / modules / sections / zones), OBS (resource kinds), MBS, RBS root; calendar with
its week and its holidays (calendar exceptions); resources with hourly rates, crews (resourcesMults) and skill pools (resourcesSkills) with
their assignments; materials with prices and their Pes / Exp / Opt prices, activity and assignment consumption, diesel per equipment hour;
cost components (labour, machine, material, subcontract, plus two formula components: indirect cost = 8 % of labour + machine, contract
value = markup x the expense components), cost centres (Expenses, Contract Cost) and the resource centre; activity, assignment, resource,
team and WBS / OBS cost and material rows (Plan = remaining, Fact = actual); the performance archive (one activity row and one row per
assignment for each input period: start, finish, volume, hours, actual cost); TargetStart / TargetFin (the baseline dates) on every
activity; the two user fields of the template (B / C: unit and position); Monte Carlo samples (300 rows), success probability trend
heads, the change log, eight Spider Modes (layouts: schedule, critical path, progress, EVA, resources, materials, risk, baseline).

## How it is generated

- `app/src/demos/industry/specs/<id>.js`: one plain-data spec per industry (areas, units, steps with duration, quantity, resources /
  crew / pool, materials, lump sum, risk class, logic; resources, materials, crews, pools; holidays; risk and slippage factors).
- `app/src/demos/industry/build.js`: `buildIndustryProject(spec, { version = 5, scenario = 'base', seed = 1 }) -> Spider JSON shape` (the
  shape `io/sprj.js` decodes). Pure and deterministic (every draw is a hash of spec id, seed and a key). Baseline CPM on working days; a
  hidden as-built run (duration x a seeded factor per risk class, cost x a seeded cost factor) gives the actuals; data dates at
  `spec.updates` fractions of the baseline (default 0 / 16 / 32 / 48 / 62 %); remaining work at the planned rate; scenario files scale
  the remaining work by the opt / exp / pes factor of each activity's risk class and the unit rates by `costRisk`.
- `app/src/demos/industry/catalog.js` (specs and file names, light), `index.js` (`industryFileBytes(name, templateBytes, donorBytes)`),
  `browser.js` (`industryDemoBytes(name)`: fetches the template and donor once, loads the builder and the writer on first use).
- `app/src/io/sprjWrite.js`: `encodeSprj(spiderJson[, templateBytes]) -> Uint8Array` (template default: `setSprjTemplate(bytes)`), and
  `withDonorTables(templateBytes, donorBytes, kinds = [146])`. The writer keeps the template's layout byte for byte and re-encodes in place
  each table the model carries (activities, links, resources, assignments, materials, costs, performance, teams, crews, pools, crew / pool
  assignments, cost and resource centres, weeks, calendars, exceptions, WBS / OBS / MBS / RBS, Monte Carlo, change log, Modes, trend heads):
  records from the template's dictionary (field code -> tag and type), the marker bits the decoder reads (duration type, ALAP, link type and
  lag unit, Variable, activity vs assignment input row) and the cross-reference blobs (link -> activities, assignment -> activity /
  resource / input rows, cost sub tables 0x3F00+n, material sub tables 0x7000+m, crews, pools, centres, structures, calendars). A table the
  model has no array for is copied; an empty array drops it.
- Template: `public/uploads/demo-files/spider/1km_road_CPM.005.sprj` (Spider's own sample, shipped; it carries the RBS and the performance
  table); donor of the calendar exceptions table: `Building.001.sprj`.
- Nothing is committed as a binary: the files are made in the browser on a click (Open, + My projects, Download), about 0.5-0.7 MB and
  well under a second each. The Risk screen generates the `_opt / _exp / _pes` siblings the same way when it runs (`views/analysis/risk/common.jsx`).

For SchedGen (lead's request): specs are plain data, one module per industry; `buildIndustryProject(spec, { version 1-5, scenario
'base'|'opt'|'exp'|'pes', seed }) -> Spider JSON shape` from `app/src/demos/industry/index.js`; `encodeSprj(spiderJson[, templateBytes])
-> Uint8Array` from `app/src/io/sprjWrite.js`.

## App fixes made on the way (each small, each found by the demos)

- `io/spider.js`: an activity's `actCost` = the resource rows of the performance archive (CostFact per assignment and period), the same
  basis as the rate-based budget; the Dashboard CPI tile was "no actual cost entered" for every Spider file (1km road too).
- `analysis/gantt/spiderPanes.js`: the earned share of the EVA pane divides by the total volume (VolPlan, the work remaining, + VolFact),
  not VolPlan alone.
- `analysis/parity/network.js` and `io/spider.js` `spiderProgress`: a milestone with an actual start on or before the data date is Complete at
  that instant (both the minute CPM and the day grid left it at the data date with negative float; Spider's own samples never complete one).
- `analysis/logic/generate.js` `openCounts`: a link to or from a completed activity counts as logic, so a progressed schedule no longer shows
  "No usable logic found" (every .005 demo did; the 1km road chain did not only because it is a chain).

## Gates (`npm run test:industry-demos`, in CI; about 2 minutes)

- writer on Spider's own files: decode(encode(decode(f))) = decode(f) for all 38 shipped samples (numbers to 1e-12; a derived Total
  re-adds rounded parts).
- every generated file (160): decode(encode(x)) carries every field of x (numbers to 1e-9), no decoder error; output hash per industry pinned.
- engine schedules .001-.005; the in-app Spider parity check passes on every version (the minute CPM reproduces the Start / Fin the files
  carry); data dates increase; actuals only before the data date and none in the baseline; remaining work opt <= exp <=
  pes; the update trend has five rows; Monte Carlo (1000 iterations, seed 7) P50 between the optimistic and pessimistic finish; no
  assignment books more units than its resource has; formula cost components evaluate.
- table coverage: every table any shipped Spider sample fills is filled in every demo (55 of 55), but `fieldsEnumerableValues` (excepted:
  enumerated user-field values live in dictionary entries, the writer does not add dictionary entries). With `SPIDER_REF_DIR` set to a
  local folder the reference project's filled tables join the target (counts only, nothing from it is written anywhere).

## Assumed, not proven

- **Nobody has opened these files in Spider Project.** The format has no public specification; the decoder is a reverse-engineered
  research aid and the writer is its inverse. What the decoder does not read is copied from the template or follows the layout seen there
  (an activity blob `[0, preds, succs, assignments, inputs, -1, team, 0]`, a resource blob `[0, assignments, 0, 0, 0]`, a crew's constant
  words `(4n << 8) | 1, 0x280400, (8n << 8) | 1, 0x500800`, cost centre constants, structure level words). The template's other blocks
  (reports, print templates, users, access rights, areas, dictionaries, project header settings) are Spider's own and unchanged.
- Spider does not store calculated dates in a .sprj; the files carry Start / Fin only on finished work (= its actual dates, so the app's day 0
  stays the project start across the updates), TargetStart / TargetFin (the baseline) on every activity, and the generator's cost totals.
- A structure's tree is rebuilt from Level and row order (decoded rows carry no parent): Spider's own non-tree-ordered WBS (1km CS) round
  trips to the same decoded rows but may be a different tree inside the file.
- Strings are written in cp1252; a character it cannot hold becomes '?'.

## Not done / gaps (for the extension the lead relayed)

- Spider scripts, triggers, filters, markers, risks, statistics, signals: the `.sprj` reader has no table kinds for them, so a file cannot
  carry them in a way the app reads; the reference project's own `.sprj` shows none of them as decodable tables either. Automation rules the
  files do carry: the two formula cost components (evaluated by `workspace/logic/costFormula.js`).
- User fields: only the template's two numeric user fields (B / C); new user fields, enumerations or user-field formulas need dictionary
  entries the writer does not create yet.
- The Dashboard SPI tile compares the version with itself (progress stripped), so it reads about 1.00 on every demo; the schedule
  performance against the baseline shows in the update trend (SPI(t), BEI) of the Forensics screen.
- The Gantt EVA pane takes the assignment CostTotal (Spider: actual + remaining) as the budget, so its CPI is about 1 on finished work.
