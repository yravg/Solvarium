# ALICE parity: gap list (roadmap)

Goal: every ALICE Technologies capability found in the thesis reference folder exists in Solvarium, built or improved, with a test.
Status: sources fully captured (2026-11-03); G1-G30 built (2026-11-04). Second source audited 2026-11-08: G31-G46 open. Live state: [docs/handoff/alice-parity.md](../handoff/alice-parity.md).

## Sources read

Thesis folder `_DATA STATISTIK ENRICO` (outside the repo, never copied in):

- `03 REFERENSI/ALICE—Core.pdf`, `ALICE—Pro.pdf`, `US_ALICE Core One Pager_Oct 2024-1.pdf`, `Transforming your business with ALICE. JC.pdf` (text).
- `03 REFERENSI/ALICE - Optimization.pdf`, `ALICE - Intelligent Sequencing.pdf` (image pages, read as images).
- `03 REFERENSI/Teaching generative construction scheduling Tri-constraint method.pdf` (TCM paper, text).
- `03 REFERENSI/02 Excel/*Recipe Matrix*` (CSV read; the XLSX are the same books).
- `01 MAIN FILE/EMAIL DISCUSSION WITH FOUNDER SPIDER PROJECT/*.pdf`: Spider topics (bottleneck, delay reason, resource links, idle time through a hammock). Already covered by the Spider parity track (`analysis/parity/spiderDelay.js`, `spiderRsc.js`, `gantt/layers.js`); not repeated here.
- The 11 ALICE training videos: transcribed (faster-whisper) and filmed into contact sheets with `/reanimate`; three per-topic notes (recipes, constraints, ETH talk) in the session scratchpad. The ETH talk shows slides only, never the app.
- The zipped reading lists: academic background; one relevant item, RCPSP with Alternative Subgraphs (a recipe = an alternative branch of several activities, G2).

## Already in Solvarium (keep, improve only where a row below says so)

What already exists for generative what-ifs is described in `docs/references/generative-scheduling.md`.

| ALICE capability | Solvarium |
|---|---|
| What-if "optioneering" (add a crane, double a crew, resequence, change method, downtime) | `agent/generative.js` |
| Generate many feasible schedules, keep time vs cost front | `generateStrategies` (Pareto finish vs cost, order-only mode) |
| Recipes as alternative methods per activity | `ext.OPT.cfg.modes` (per activity only, see G2) |
| Objectives: duration, cost, idle, peak, lateness, milestones, mobilisations | `analysis/optimize/objective.js` (weighted, see G10) |
| Idle cost per resource | `engine.computeCosts` `idleByRes` |
| Space as unary resource (no two crews in one area) | exclusion groups `ext.OPT.exclusion`, `optSoft.resolveExclusion` |
| Time windows | ARCL `project.domain.timeWindows` |
| Un-interruptible activity | F69 continuous work `a.intr.continuous` |
| P6 XER / XML in and out, MS Project XML in | `io/xer.js`, `io/p6xml*.js`, `io/mspxml.js` |
| Scenario compare / accept, Monte Carlo, progress, as-built | Scenarios window, `analysis/risk`, `analysis/progress` |

## Gaps (G = missing or partial)

| # | ALICE capability | Evidence | Solvarium today | State |
|---|---|---|---|---|
| G1 | Recipe Matrix import / export: one row per operation, columns Recipe id, Recipe name, Type, Number, Operation, Precedence (`^FS` = from previous element, `$FS` = to next element, `nFS`, `nFS+8.0` lag in hours, `FaS`, `SaS`, `FaF`), External links, Subcontractor, Crew type, Min / Max crews, Equipment type(s) `;`-separated with qty, Crane type, Material + Action (Requires / Supplies) + qty, Production rate, Duration in hours (`2*10` = 2 days of 10 h) | Recipe Matrix CSVs | none | done (a2cb1c7e2) |
| G2 | Recipe library: a recipe applied to every element of a type (all columns), several recipes per element, library reused on the next project, template library for infrastructure | JC brochure, `Recipe Matrix with template library` | modes per activity, no library, no element type | done (9a6ea47d1) |
| G3 | Recipe editor: graph of operations with Previous / Next element nodes, Connect task, Auto layout, crew range and equipment icons on each node | Intelligent Sequencing p4 | none | done (9a6ea47d1) |
| G4 | Min / max crews per operation as a search variable; objective "minimize number of crews" | Recipe Matrix, Optimization p2 | scale lever `cap..2cap` per resource, no per-operation range, no crew-count objective | done (a2cb1c7e2) |
| G5 | Duration from production rate: work / (rate x crews x equipment); fixed or rate-based per operation | TCM paper | F140/F141 rate curves are reports; they do not drive durations | done: rateDur.js on any schedule (quantity / (rate x crews)), F185 rates; Recipe Matrix keeps its pr.* formulas |
| G6 | Resource pool sheet: crews ($/h, people per crew, qty), equipment ($/h, qty), cranes (radius ft, move time h, qty, $/h), production-rate table | ResourcePool CSV | generic resources (cap, rate); no crane radius / move time | done (a2cb1c7e2) |
| G7 | Materials: consumable vs reusable (formwork shutters: one operation supplies, another requires), material pool availability, material cost | Recipe Matrix, TCM paper | not in the engine | done (569d5895f) |
| G8 | Adjacency constraint: a group of elements with undirected links and starting points; an element may start only when it is a starting point or a linked neighbour is completed (OR precedence; ALICE picks direction and meeting point); 0 starting points = "infeasible"; links never cross groups | Adjacency video | exclusion groups only | done (569d5895f, F185 editing 9a6ea47d1) |
| G9 | "Operation Continuity": one operation is not split across working periods, plus a warning when its duration is longer than one working period of its calendar | Task Continuity video | F69 continuous work exists; the too-long check is missing | done (569d5895f) |
| G10 | Ordered objectives (drag to rank, lexicographic), presets, project end date, "prioritize precedence logic over resource logic", "maximize compactness by custom property / areas", "minimize constraint tardiness", resource-specific idle / peak targets, max run time | Optimization p1-p6 | weighted sum, fixed list | done (a2cb1c7e2) |
| G11 | Automatic parametrization on upload: every task gets a variable range (crews min / max) without manual setup | One Pager | levers come from `ext.OPT` set by hand | done: autoParam.js, F185 "Give every task a crew range" |
| G12 | Solutions scatter (time vs cost), click a point: "What if I add an extra crane?" card with working days, cost, deltas (+$53m, -32 days), Analyze solution | Intelligent Sequencing p3 | chat table; no scatter on the strategy front | done: F185 What if scatter |
| G13 | Cost report per schedule: crews, equipment, materials, each direct vs idle; utilization ratio of crews, equipment, cranes | TCM paper | `idleByRes` total only | done (a2cb1c7e2) |
| G14 | Workweek per crew (night shift) and overtime as a lever ("framing crew overtime for a week") | Core, TCM paper | calendars yes; overtime not a generative lever | done (569d5895f) |
| G15 | 4D: BIM / IFC upload, baseline generated from the model, 4D playback | Pro, JC | F72 2D zones only | done: baseline from the IFC model (ifcModel.js, F185 Zones) on top of the existing IFC 4D window (F12) |
| G16 | Supports: the order between elements (Previous / Next), a hard-coded sequence the search keeps while it varies the rest; Recipe Type Construction / Temporary / Demolition | Recipes video, ETH talk 31:28 | element supports in the Recipe Matrix import (`^` / `$` nodes) | done: kept sequences (setSequences, F185 Adjacency tab), kept by every search |
| G18 | Duration formula language (`el.*`, `el.$.<prop>`, `pr.*`, `mat.*`, `eq.*`, `num_crews`) with "#VALUE" / DURATION ERROR, Qty Required as an equation | all recipe videos | `analysis/alice/formula.js` | done |
| G19 | Calendar override per operation (Default / Night Shift / Overtime) while the crew keeps its own | Task Continuity video | none | done (569d5895f) |
| G20 | Subcontractors grouping crews (# Available, $/hr, workweek) | Equipment video | crews carry `subcontractor` from the pool | parked: shared subcontractor capacity needs a pooled resource in levelling (engine change); see docs/handoff/alice-parity.md |
| G21 | Crane rules: Moveable, Radius, Move Time, Locations, "requires a movable crane" | Equipment, Recipes videos | fields kept on the resource; no behaviour (not shown in any source) | partial |
| G22 | Selective import (New / Existing recipes, update by name) and export of selected recipes to move them between projects | Import / Export videos | whole-book import / export | done (9a6ea47d1) |
| G23 | Recipe list status (Incomplete, Warnings, Used By, Copy, Delete) | Recipes video | none | done (9a6ea47d1) |
| G24 | "Trickle down": unlimited crews (= CPM), then the fewest crews per type that keep the finish (ALICE leaves it to the user) | ETH talk 38:45 | `analysis/alice/crews.js` | done |
| G25 | What If card: Describe What's Different, Saturate all resources, LABOR / EQUIPMENT / MATERIALS / RATES levers, scenario list with day and cost range | Production rates video | chat what-ifs; no card | done: F185 What If card |
| G26 | Re-zoning (breakdown) as a parameter; placeholder model when no BIM exists | ETH talk 04:05, 21:24 | none | done: placeholder model and re-zoning sweep (zones.js, F185 Zones) |
| G27 | Manage update: re-plan only the work left after progress | ETH talk 35:35 | data date in the engine; not checked for the generator | done: rebuild, What If and the generator keep progress and the data date |
| G28 | Exact-tie links FaS / SaS / FaF / SaF | Recipe Matrix | read as FS / SS / FF / SF flagged `exact` (day grid) | partial |
| G29 | Generated schedules keep their own resource snapshot ("Changing these will not impact any schedules previously generated") | Import video | scenarios are copies | done |
| G30 | "Elastic Min" / "Elastic Max" duration toggles | Task Continuity video | not explained in any source | blocked (no source) |
| G17 | Binary .mpp import | One Pager | refused with a message (`uploadGuard.js` IMP-004, no pure-JS reader) | parked for the owner (see docs/handoff/alice-parity.md) |

### Second source: ALICE feature inventory (gap audit, 2026-11-08)

Source: the owner's Drive folder "alice" (a rebuild PRD of ALICE dated 5 Oct 2026: 177 feature IDs in 17 sections, workflows W01-W21, 93 help articles), outside the repo, never copied in. IDs below (P-03, I-05, W12 ...) are that inventory's. Audit: 177 rows, 63 built, 88 partial, 4 need an example, 20 missing, 2 maybe out of scope; detail per row stayed in the session scratchpad. Rows G1-G30 are not repeated.

| # | ALICE capability | Evidence | Solvarium today | State |
|---|---|---|---|---|
| G31 | Schedule Sync: merge an updated XER / MSP file into an existing plan and keep the parameters added in the app (crews, formulas, ranges); entry on the dashboard | I-05, D-11, W12 | MSP XML re-import matching only (`workspace/logic/mspMatch.js`, F16 preview); no XER path; added parameters not carried. `analysis/newschedule/merge.js` `mergePlan` (id, then WBS + name) is a reuse candidate, today called only on a template at creation | open (M-L) |
| G32 | One Optimize screen on any project: solutions scatter, clustering toggle, solutions filter / favourites; Optimize over several plans of a project | O-04, O-09, D-10 | scatter only in Explore (Development projects) and F185 What if; optimize runs on the open schedule | open (L) |
| G33 | Targeted Optimization wizard: target a milestone or the finish, max acceleration % per group, minimal set of accelerated tasks, result popup | TO-01 to TO-04 | `analysis/timecost/accel.js` `accelSequence` stops at a target (144-155); no per-group cap, no any-milestone goal, needs cost data | partial |
| G34 | ALICE Schedule Quality preset: Reliable / Limited / Unreliable bands, metrics M06 / M10 / M11, one "Export all issues" book | Q-01 to Q-03 | 46 metrics (DCMA strict + extras), no bands, no one-book export of every issue | open (M) |
| G35 | Saturate all resources but keep chosen resources locked (one TBM) | AS-04 | `analysis/alice/whatIf.js:44-56` lifts every cap | open (S) |
| G36 | Canvas: whiteboard over a site plan, blocks / shapes / snap, colour blocks, group by block | C-01, C-03, C-06, C-08 | none (F72 2D zones only) | open (L): canvas first, then build |
| G37 | Logic tools: batch logic review (ties inside / leaving a selection), soft vs hard logic under user control, isolate the driving path in the Gantt | PL-13, LG-02, LG-06 | F53 Why trace + Trace Logic (`p6Toolbars.js:51`); soft links only inside the generator | partial |
| G38 | Resource details: tagging levels L1-L4, default units pre-filled on assign, formulas in resource amounts, round-up interval | R-12, R-13, F-03, F-06 | formulas drive durations only (G18) | open (M) |
| G39 | Cash as a consumable constraint; automatic scenario description | CF-01, CF-02, CF-04 | Spider funding limits; F189 LD exposure is a cost view, not a limit | partial |
| G40 | Schedule Difference Report as written text | AI-03 | compare card, no written summary | partial |
| G41 | Milestones on BIM elements (lock a milestone to a model element) | M-05 | none | open (M) |
| G42 | Dashboard folders: create, rename, move projects, share a folder | D-02 | projects with versions, no user folders | open (M) |
| G43 | Admin and platform: last login, resend invite, deactivate user, SSO setup screen, password complexity, IT requirements / allow-list guide | P-03, P-04, P-06, W16 | `server/auth.mjs`, `server/sso.mjs` (OIDC only), `AccountSettings.jsx`, `TeamTab.jsx` | partial |
| G44 | Resource-ramp export safety; TILOS hand-off note via P6 XML | I-10, I-12 | no ramping feature; P6 XML export exists | open (S) |
| G45 | Example pack: a sample, demo and in-app how-to per use case (production rates table, target result popup, minimal-set acceleration, the 18 use-case articles; workflows import + quality, resource load via codes, overtime calendars, export back to P6 / MSP, resource smoothing, cash flow, area density, realistic resource needs) | R-06, TO-03, TO-04, RO-08, W02, W04, W05, W11, W18-W21 | features exist; samples, demo or how-to missing (W02 has one only on the F190 wizard path: DCMA card before Accept) | open (M) |
| G46 | Support-access switch (customer blocks support staff); trial folder; legacy P6 export from the Model screen | P-07, P-15, I-13 | operator access is audit-logged (`server/operator.mjs`); 14-day trial + demo shelf; F12 export | open: owner keeps all three (2026-11-08) |

D-04 (start from scratch with start date and currency) became built with the New schedule wizard F190 (`analysis/newschedule/questions.js`), merged 89bdc0e36.

## Proposed order (each step: failing test first, then code, then What's new entry)

1. G1 + G6 Recipe Matrix import (CSV / XLSX) into a project with modes and resources; export back. Acceptance: both sample books import, operation count and links match, round trip identical.
2. G5 + G4 rate-based durations and per-operation crew range as generator dimensions; crew-count objective.
3. G10 lexicographic objectives + presets + end date in the Optimize window.
4. G12 scatter of the strategy front with the what-if card.
5. G13 cost and utilization report (direct vs idle per category).
6. G8 adjacency and G9 crew continuity in the AIRL placement (engine change: needs a failing test, `engine.js` is trusted math).
7. G7 materials (reusable / consumable) as a resource kind.
8. G2 + G3 recipe library and recipe editor UI.
9. G14 overtime lever, G16 support groups.
10. G15 4D / IFC and G17 .mpp: large, separate decision.

Order for G31-G46 (proposed 2026-11-08): G45 example pack; G31 Schedule Sync; G32 one Optimize screen; G33 Targeted Optimization; G34 quality preset; G35 Saturate with locks; G36 canvas first, build last; the rest after.

## Open questions (owner)

- Q1 Scope: all 17 rows, or steps 1-5 first?
- Q2 Videos: transcribe them (needs a speech-to-text tool on this machine) before G8 / G9?
- Q3 G15 / G17: in scope at all?
- Q4 G46: answered 2026-11-08: keep P-07, P-15 and I-13 in scope.
- Q5 G31-G46: answered 2026-11-08: build in the proposed order, Cursor workers.
