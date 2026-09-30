# Reference digest: Acumen-style analysis and Time–Cost features

## 1. Purpose and sources

This file turns a folder of reference material into a list of candidate SchedMate features, each with task titles and acceptance criteria. It is input for planning. It is not a plan and it approves nothing.

The Hermes bots work on the same features from the reference folder. Before changing F42–F46, read `HANDOFF.md` in that folder: it maps their story IDs to these features, lists owner decisions still to copy across, and holds a shared log. Copy any owner decision made here into that log in the same session.

Written 29 Sep 2026 from the reference folder `Deltek Acumen and TimeCostCurve`:

- `acumen-schedmate-prd.html` (v1.2 draft PRD, primary source)
- `acumen-prd-domain-review.md` and `acumen-prd-v1.1-recheck.md` (domain reviews; every correction applied, see section 2)
- `acumen-suite-overview.html`, `acumen-fuse-features.html`, `acumen-risk360-features.html`, `acumen-touchstone-features.html`, `acumen-complete-reference.html` (feature inventories)
- `PRD - Time-Cost features.md` (time–cost curve inventory)
- `Acumen Schedana v2.dc.html`, `yraverage-schedana.dc.html`, `EPCI Scheduler.dc.html` (the owner's own analyser prototypes; only their screen names and purposes are used)

The Deltek material is used as a **feature reference only**. Features are described here in our own words. Do not copy Deltek text, screenshots, icons or layouts into SchedMate. Fuse, Risk, 360, Touchstone and Dela are named only to point at the source module. SchedMate screens must not use those names. Client schedules, client names, contract figures and rates in the folder are deliberately left out. Placeholders such as `<client>` and `<LD rate per contract>` stand in for them.

**Baseline this file assumes (see `CLAUDE.md` and `HANDOFF.md`):**

- XER import already exists (`app/src/io/xer.js`). It reads calendars, WBS, constraints (primary and secondary), status, LOE and some scheduling options. It schedules on a whole-day grid, so it matches most P6 early starts but not all. The remaining gaps come from P6 scheduling to the hour and from hour lags.
- The DCMA suite (`app/src/agent/dcma.js`) has 13 checks, a 0–100 health score, a Markdown report and an assurance narrative. The Dashboard tab has a float histogram.
- The engine (`app/src/engine/engine.js`) must not change. Every new analysis in this file sits beside it (proposed home: `app/src/analysis/`) and may call its exported functions read-only.
- The Hub board already covers the offline ZIP, XER date constraints, the folder picker, the engine regression test, the App.jsx split, Playwright e2e, anonymised fixtures and docs (Phase 1); accounts, hosting, the AI proxy, the upload guard, roles and the audit log (Phase 2); and billing, landing, help and release notes (Phase 3). This file does not repeat any of those. Where a feature needs one of them, it says so.

## 2. Corrections carried over from the domain reviews

The draft PRD and the feature inventories contain errors that the reviews corrected. Every feature below follows these corrections.

1. **Import parity is the foundation.** Every metric, simulation and diff depends on SchedMate calculating the same dates as P6. The draft says "extend the XER parser". The review says "no XER reader exists", which does not match today's repo: SchedMate has an importer. The work that is still missing is: a minute-resolution CPM, every scheduling option honoured, and a zero-tolerance parity test. This work comes first.
2. **Read the scheduling options; never assume them.** These are: retained logic vs progress override vs actual dates; which calendar applies lags; whether total float is measured on start, finish or the smaller of the two; whether critical means TF ≤ x or the longest path; open-end handling; external relationships. A change of scheduling options between two updates is a forensic red flag.
3. **The parity test has preconditions.** Reference files must be exported right after a reschedule, at the same data date. Compare unlevelled dates, or levelled dates only when levelling was applied. Honour the multiple-float-path setting and the LOE and WBS-summary rules. A file that fails a precondition is rejected, not scored. Durations stored in hours convert to days on each activity's own calendar, never with one global hours-per-day value.
4. **DCMA denominators differ by check.** The default denominator is incomplete normal activities plus milestones (LOE and WBS summary excluded). The exceptions:
   - Leads, lags and relationship-type checks count relationships whose successor is incomplete.
   - Missed tasks divides by activities whose baseline finish is on or before the data date.
   - CPLI uses the project-finish float measured against the contract or baseline completion date.
   - The 44-day limits are working days on the activity's own calendar.
   - The critical path test inserts a delay and re-runs CPM. A static filter does not count.
5. **Hard and soft constraints.**
   - Hard (counted): Start On, Finish On, Start On or Before, Finish On or Before, Mandatory Start and Mandatory Finish.
   - Soft (not counted): Start On or After, Finish On or After, and As Late As Possible.
   - Check both the primary and the secondary constraint.
   - Some feature inventories list the On-or-After codes as hard. That is wrong.
6. **Some DCMA check lists in the inventories are wrong.** Examples: an SF/FF-only relationship check, and a "high % complete" check in place of missed tasks. The per-check specification in point 4 wins.
7. **Metrics are data, not code.** The "600+ metrics" are really one metric definition language: filter, count or sum, threshold bands, drill-down. Build the language and ship the metrics as JSON profiles. The ribbon analyzer is almost free once the language exists, so it moves early.
8. **Cleanse produces proposals only.** SchedMate never invents logic. Every rule proposes changes and the planner accepts or rejects each one. The corrected rules:
   - A lead of FS−n becomes SS+(predecessor duration − n), not an equal lag.
   - MSO becomes SNET and MFO becomes FNET.
   - Contract milestones keep their constraints.
   - Negative float is reported with its driving constraints and is never relaxed automatically.
   - Accepted changes go into a new revision with a change log. The source is never modified. DCMA is re-run before and after.
9. **AIRL naming.** AIRL is SchedMate's CPM and resource-constrained optimiser (serial placement, memetic search, drag, crash what-if). It is not a rule engine and not "AI Risk & Logic". Class names such as `AIRL.MonteCarlo…` do not exist and must not be created. Quality, risk and forensic logic live in separate modules. AIRL is used only for levelling, optimisation, drag and crash.
10. **Forensics follow AACE 29R-03 method labels.**
    - Label every output with its method: diff and trend = MIP 3.3, half-step = 3.4, recast = 3.5, time impact analysis = 3.6/3.7.
    - Half-step (bifurcated) analysis splits the slip into a progress effect and a revision effect. It does **not** assign responsibility; that needs an event log.
    - Time impact analysis with fragnets was missing from the draft and is the highest-value forensic feature.
    - Match activities on activity code and relationships on (predecessor, successor, type). Flag renumbered activities instead of reporting a delete plus an add.
    - Concurrency is a flag, never a conclusion.
    - Schedule-proven days stay separate from commercial valuation.
11. **Monte Carlo.**
    - Rank the tornado by cruciality, or by Schedule Sensitivity Index (criticality × activity σ ÷ project σ), not by raw duration–finish correlation. Show separate tornados for risk events and for duration uncertainty.
    - Discrete risk events mapped to activities are the core input.
    - There is no hidden ±% default: unmodelled activities stay deterministic and are flagged.
    - Every iteration runs a full CPM on native calendars, on SchedMate's own recalculated network (after parity passes), never on the dates stored in the file.
    - Report merge bias.
    - A pre-simulation estimate is called a "criticality heuristic". A criticality index comes only from iterations.
    - Weather downtime for offshore work is modelled from seasonal weather windows, not 3-point ranges. The hindcast source and the contract's weather allowance are required inputs.
12. **Money.**
    - The LD date comes from a Contract/EoT register (contract date + EoT awarded), never from a schedule calculation.
    - A claimed EoT that is time-barred, or whose notice does not comply, does not move the LD date.
    - Model the LD cap and sectional vs whole-works LD.
    - Model vessel standby / day-rate exposure next to LD; in offshore installation it is often the larger amount.
    - All rates are placeholders until confirmed from the contract.
    - The time–cost curve outputs only (duration, direct + indirect cost, crashed set) per step. LD is computed downstream from the register.
13. **Unverified claims stay open questions.** These are: which quality standard or threshold set a contract references, whether a contract uses P80, and whether a recipient accepts SchedMate reports instead of Acumen output. User roles: the contractor's project-controls team uses SchedMate; the client receives its outputs.
14. **Backlog.** IPMDAR, DOE PARS and DECM stay in the backlog; no US-federal client is expected.

## 3. Feature inventory

Each feature lists what the user can do, its status against SchedMate, candidate tasks, and acceptance criteria. Status "new" means nothing like it exists. "extend X" means it builds on existing feature X. Paths under `app/src/analysis/` are proposed, not existing.

### Phase 4: P6 parity foundation

#### F01 Minute-resolution CPM with P6 scheduling options
The planner opens a P6 file and SchedMate recalculates it the way P6 would. Each activity is calculated to the minute on its own calendar, with seconds available as a finer option. Dates show as date plus hours:minutes by default, and a units switch offers days, hours:minutes and hours:minutes:seconds. Once parity passes, this CPM drives the Gantt and KPI dates as well as the analysis screens (owner decision, 29 Sep 2026). The project's scheduling options are applied as stored: progress logic, lag calendar, float definition, critical definition, open ends and external links. The engine's day-grid CPM stays as it is for levelling and optimisation.
**Status:** extend XER import (`app/src/io/xer.js`); the analysis CPM is new.
**Tasks:**
1. Read every PROJECT scheduling-option flag into the import metadata in `app/src/io/xer.js`.
2. Build a minute-resolution forward/backward pass (seconds as an option) beside the engine in `app/src/analysis/cpm/timeCpm.js`.
3. Apply retained logic, progress override and actual-dates modes to in-progress work in the analysis CPM.
4. Apply the lag-calendar rule, the total-float definition and the critical definition (TF ≤ x or longest path).
5. Handle open ends, external relationship dates, LOE and WBS-summary activities as P6 does.
6. Cache calendar arithmetic and the topological order so the CPM can be re-run many times, as Monte Carlo will need.
7. Add a time-units setting (minute default, second optional) and a display switch (days, hours:minutes, hours:minutes:seconds; hours:minutes default).
8. Feed the Gantt and KPI dates from this CPM for projects whose parity has passed; other projects keep today's dates and show why.

**Acceptance criteria:**
- Opening a P6 file shows, for each activity, early and late dates as date plus hours:minutes and total float in hours:minutes and working days.
- Switching the display to hours:minutes:seconds shows seconds on the same dates without recalculating.
- After parity passes, the Gantt bars and KPI cards show the same dates as the analysis screens.
- The project info panel lists every scheduling option read from the file with its value.
- Changing one scheduling option in a copy of the project and recalculating changes float in the way the option describes, and the change is visible in the Gantt.

#### F02 P6 parity gate
A parity report compares SchedMate's dates with the dates stored in the file for every activity and lists each mismatch, with the calendar and option in play. Every later analysis shows whether the file it ran on has passed parity.
**Status:** new.
**Tasks:**
1. Check the preconditions on each reference file (exported after a reschedule at the same data date, levelled vs unlevelled, multiple-float-path setting) and reject files that fail.
2. Compare ES/EF/LS/LF/TF against the stored P6 values with zero tolerance in `app/src/analysis/cpm/parity.js`.
3. Add a parity report panel listing mismatches by activity, with the calendar, lag calendar and option involved.
4. Add `npm run test:parity`, reading reference files through `AIRL_P6_DIR` and `fixtures.local.json`, skipping missing files as `test:xer` does.
5. Stamp every analysis output with the parity status of its source revision (passed, failed, not checked).

**Acceptance criteria:**
- A qualifying reference file shows "Parity passed: 0 mismatches" in the parity report.
- A file exported without a reschedule is rejected with the reason named, not scored.
- Every metric, diff and simulation screen shows a parity badge for its source revision.

#### F03 XER write-back fidelity
The planner exports a revision (cleansed, crashed or accepted proposals) to XER and P6 reads it without losing status, actuals, calendar exceptions or minute-level durations.
**Status:** extend XER export (`projectToXER` / `engine.toXER` wrapper). Constraint export is already planned on the Hub board as "XER date constraints" and is not repeated here.
**Tasks:**
1. Write activity status, actual start/finish and remaining duration in `app/src/io/xer.js` export.
2. Write calendar exceptions and per-calendar hours per day.
3. Write minute-level durations and lags from the analysis CPM when present.
4. Carry the source file's scheduling options into the exported PROJECT row.
5. Extend `test:xer` with a round trip that compares status, actuals, exceptions and options.

**Acceptance criteria:**
- Exporting an in-progress revision and importing the result into SchedMate shows the same status, actuals and remaining durations.
- The round-trip report shows 0 mismatches on status, actuals, calendar exceptions and scheduling options.

#### F04 P6 XML and MS Project XML import
The planner can open P6 XML and MS Project XML files as well as XER, for example subcontractor schedules, and get the same project model.
**Status:** extend the import panel (`ImportPanel.jsx`); the parsers are new.
**Owner decision:** MS Project XML import (task 2) moved to Phase 2 and is nice to have. P6 XML stays in this phase.
**Tasks:**
1. Parse P6 XML into the same project model as XER in `app/src/io/p6xml.js`.
2. Parse MS Project XML (tasks, links, calendars, resources, baseline) in `app/src/io/mspxml.js`, mapping MSP task types to P6 activity types.
3. Accept both formats in the drag-and-drop import panel and the Projects folder shelf.
4. Add `test:xml` suites that skip missing fixtures.

**Acceptance criteria:**
- Dropping a P6 XML or an MSP XML file opens a project with activities, links, calendars and WBS visible in the Gantt.
- The import summary lists anything that was not mapped.

### Phase 5: Schedule quality

#### F05 Logic integrity guards
Before any metric runs, SchedMate checks the network for loops, reverse logic, redundant links, out-of-sequence progress and open ends. It refuses to score a network that contains a loop and names the loop.
**Status:** new (open ends partly exist in `openEndInfo`).
**Tasks:**
1. Detect circular logic and report each loop's activities in `app/src/analysis/logic/integrity.js`.
2. Detect reverse logic (successor dates before predecessor dates against the link type).
3. Detect redundant relationships by a transitive-closure test.
4. Detect out-of-sequence progress (actuals before predecessors complete).
5. Run the guards before every metric, diff or simulation; block scoring on loops.
6. Show integrity findings in the Validation tab with click-through to the Gantt.

**Acceptance criteria:**
- A project with a loop shows "Scoring blocked: circular logic" and lists the activities in the loop.
- Each redundant link is listed with the path that makes it redundant.
- Clicking any finding selects that activity in the Gantt.

#### F06 DCMA 14-point to specification
The planner runs the full 14 checks with the correct numerators, denominators and thresholds, and sets thresholds per project. The workflow matches the reference analysis tool step for step: choose a check scheme, run it, read the results ribbon, drill down to the offending activities, and issue the report (owner decision, 29 Sep 2026). Today's 13-check suite is replaced; the three checks that are not DCMA move to the metric library.
**Status:** extend DCMA suite (`app/src/agent/dcma.js`, 13 checks today).
**Tasks:**
1. Recount checks 2–4 over relationships whose successor is incomplete, and all others over incomplete normal activities plus milestones, excluding LOE and WBS summary.
2. Map P6 constraint codes to hard or soft (both constraint slots) for the hard-constraint check.
3. Measure the high-float and high-duration limits as 44 working days on each activity's own calendar (today: float > 40 wd, duration > 20 wd).
4. Add missed tasks (#11), CPLI (#13, against the contract or baseline completion date) and BEI (#14).
5. Run the critical path test on the analysis CPM when parity has passed.
6. Keep today's zero-duration, critical-path-density and unassigned-work checks as extra metrics in the library, not DCMA checks, and update the `test:agent` "exactly 13 checks" invariant on purpose.
7. Store per-project threshold overrides with the project version.

**Acceptance criteria:**
- The DCMA panel lists 14 checks, each with its numerator, denominator, value, threshold and pass/warn/fail.
- An activity with a Start-On-or-After constraint is not counted as a hard constraint; one with Start On is.
- Changing a threshold for one project changes its result and leaves other projects unchanged.
- The steps scheme, run, ribbon, drill-down and report are reachable in that order from the Assurance tab, and each result row opens its activities.

#### F07 DCMA drill-down and report
Clicking a failing check lists the activities behind it with the failing value, and the full result exports as a report.
**Status:** extend DCMA Markdown report and Validation tab.
**Tasks:**
1. Open a filtered activity list (ID, name, WBS, failing value) from each check.
2. Link each row back to the activity in the Gantt.
3. Export the drill-down lists to Excel, one sheet per check.
4. Add a DCMA-format tabular report (printable HTML/PDF) next to the Markdown one.

**Acceptance criteria:**
- Clicking a failing check shows exactly as many activities as its numerator.
- The Excel export has one sheet per check, and its row counts match the panel.

#### F08 Metric definition language
Each metric is defined as data: a filter, a count or sum, pass/warn/fail bands, a weight and a drill-down. The same definitions drive the scorecard, ribbon, benchmarking and submittal gate.
**Status:** new.
**Tasks:**
1. Define the metric schema (code, name, standard, filter, aggregate, bands, direction, weight, denominator) in `app/src/analysis/metrics/schema.js`.
2. Build the evaluator returning value, band and offending activity IDs in `app/src/analysis/metrics/evaluate.js`.
3. Re-express the DCMA checks as metric definitions and prove equal results in a test.
4. Load and save metric profiles ("schemes") as JSON, with import/export.

**Acceptance criteria:**
- Adding a metric by importing a JSON profile makes it appear in the scorecard without a code change.
- The DCMA checks computed from definitions show the same values as the DCMA panel.

#### F09 Metric library and contract schemes
The planner browses a library of standard metrics (logic, constraints, float, duration, progress, resources and cost, critical path, calendars, baseline) with formula, bands and weight. They assemble a scheme per contract from it.
**Status:** new.
**Tasks:**
1. Ship a starter pack of about 44 metrics as JSON in `app/src/analysis/metrics/packs/`.
2. Build the metric library screen (grouped by category, with formula, bands, weight and current value).
3. Mark metrics whose data the file lacks (for example cost) as "not computable" instead of passing them.
4. Let the planner add a metric to a project scheme and adjust its bands and weight.
5. Ship generic preset schemes (DCMA, a GAO-style set, an AACE-style set) with no contract claims attached.

**Acceptance criteria:**
- The library shows each metric's current value for the open revision, or "not computable" with the missing data named.
- A scheme saved on one project can be exported and imported into another.

#### F10 Health scorecard and file reading
A one-screen health read of an imported file: file facts, headline checks, a WBS level-1 table, float distribution, relationship types and constraints, an auto-written headline, a weighted composite score and a maturity level.
**Status:** extend the Dashboard tab (`DashboardTab.jsx`) and `buildAssuranceNarrative`.
**Tasks:**
1. Show file facts: export version, project ID, calendars, WBS nodes, resources loaded, data date.
2. Show 12 headline checks with value, target and activity count, from the active scheme.
3. Add the WBS level-1 table (activities, done, critical, flags, window).
4. Show relationship-type and constraint counts next to the existing float histogram.
5. Compute a weighted composite score and a maturity level (L1–L5) from the scheme.
6. Extend the narrative with a "reading the file" headline that cites the metrics behind each sentence.

**Acceptance criteria:**
- The scorecard loads for any imported file and every number links to its activity list.
- The composite score changes when a scheme weight changes, and the new weight is shown.

#### F11 Ribbon analyzer
A pivot of every metric against WBS, time period or revision. Reading across a row shows where a deficiency concentrates. Reading down a column shows the health of one phase or snapshot.
**Status:** new.
**Tasks:**
1. Compute metric × column cells (pass/warn/fail) for WBS, half-year period and revision axes in `app/src/analysis/metrics/ribbon.js`.
2. Build the ribbon grid with a per-column score (n pass, warn, fail, n activities).
3. Open the activity list for any cell (ID, name, WBS, start, finish, TF).
4. Export the grid to Excel.

**Acceptance criteria:**
- Switching the axis between WBS, period and revision redraws the grid with the same metrics.
- The activity count in a cell equals the rows in its drill-down list.

### Phase 6: Change, trend and forensics

#### F12 Forensic diff of two revisions (MIP 3.3)
The analyst picks two revisions and gets a structured list of changes: added and deleted activities, durations, logic, lags, relationship types, constraints, calendars, activity type and status, input fields, calculated outputs, data date and scheduling options. Only changes are shown.
**Status:** extend Projects tab versions (`app/src/projects/store.js`); the diff engine is new.
**Tasks:**
1. Match activities on activity code and relationships on (predecessor, successor, type); flag renumbered activities (same name and WBS, new code) in `app/src/analysis/forensic/diff.js`.
2. Classify changes into project rollup, activities, relationships, calendars, leads and lags, general, inputs and outputs.
3. Diff data date, calendars and scheduling options, and raise a red flag on a scheduling-option change.
4. Let the analyst set, per field, whether it is shown and whether it is compared.
5. Build the diff view with filters by WBS and change type, and a "show in Gantt" filter.
6. Export the change register to Excel with the MIP 3.3 label.

**Acceptance criteria:**
- Comparing a revision with a copy where one activity code changed reports one renumber, not one delete plus one add.
- A switch from retained logic to progress override appears as a red-flag row.
- Clicking "show in Gantt" filters the Gantt to the changed activities.

#### F13 Milestone history and snapshot matrix
The analyst tracks milestone dates across every revision. They see the largest finish movements and can pick a field (critical, negative float, constrained) to see which activities carried it in each revision.
**Status:** new.
**Tasks:**
1. Build the milestone × revision grid with change against a chosen comparison revision.
2. Build the largest-finish-movements table (was, now, Δ finish, Δ TF).
3. Build the snapshot matrix (activity × revision: present, absent, not in file) for a chosen field.
4. Highlight activities entering or leaving the critical path between updates.

**Acceptance criteria:**
- The milestone grid shows one column per revision of the project.
- The snapshot matrix for "critical" marks an activity present exactly in the revisions where its TF is at or below the critical threshold.

#### F14 Update window analysis
For each pair of consecutive updates, the analyst sees the longest path before and after, float erosion on contract milestones, and a concurrency flag where two parties' delays reach critical paths in the same window.
**Status:** new.
**Tasks:**
1. Trace the longest path in each revision on the analysis CPM.
2. Report float erosion per contract milestone per window.
3. Raise a concurrency flag (flag only, with the wording "for review") from tagged delay events.
4. Label every window output MIP 3.3 and keep schedule days separate from any money value.

**Acceptance criteria:**
- Each window shows the longest path before and after, as activity lists.
- A concurrency flag is worded as a flag and never states responsibility.

#### F15 Half-step (bifurcated) analysis (MIP 3.4)
The analyst splits the slip between two updates into the part caused by progress and the part caused by plan revisions.
**Status:** new.
**Tasks:**
1. Build A* = update A plus only the actual progress from update B (no logic or duration revisions) in `app/src/analysis/forensic/halfStep.js`.
2. Reschedule A* on the analysis CPM and compute (A* − A) and (B − A*) at completion and at each milestone.
3. Draw a waterfall of progress effect vs revision effect.
4. State on the output that responsibility is not assigned and needs an event log.

**Acceptance criteria:**
- Progress effect plus revision effect equals the total movement between the two updates, to the day.
- The output carries the MIP 3.4 label and the "responsibility not assigned" note.

#### F16 Time impact analysis with fragnets (MIP 3.6/3.7)
The claims engineer builds a fragnet for a delay event and inserts it into the update just before the event. They reschedule and read the delta to completion and each contract milestone, over one or several windows.
**Status:** new.
**Tasks:**
1. Store a fragnet library per event (activities, links, tie-in points, source document reference).
2. Insert a fragnet into a chosen update as a proposal and reschedule on the analysis CPM.
3. Report the delta to completion and to each contract milestone.
4. Run multiple events across windows in sequence (MIP 3.7).
5. Keep schedule-proven days separate from commercial valuation in every output.
6. Export the TIA pack (per-window tables and before/after Gantt) as printable HTML.

**Acceptance criteria:**
- Inserting a fragnet never changes the source update; the impacted schedule is saved as a new revision.
- The report shows days of impact per window and per milestone, with no currency values in the same table.

#### F17 Trend and forecasting
The controls engineer sees how the schedule is moving: S-curves (activity count, or cost when loaded), earned schedule with SPI(t), BEI, CPLI, float and forecast-finish trends across revisions, and critical path volatility.
**Status:** new (the Dashboard's updates feed is the only trend today).
**Tasks:**
1. Compute planned vs actual finishes per period (activity-count basis) and cost-based S-curves when cost is loaded in `app/src/analysis/trend/scurve.js`.
2. Compute earned schedule and SPI(t) per revision.
3. Chart BEI, CPLI, total float on the finish milestone and forecast finish across revisions.
4. Measure critical path volatility (share of critical activities that changed) per update.
5. Show the trends on a trend panel with a data-date cursor.

**Acceptance criteria:**
- With no cost loaded, the S-curve says "activity-count basis" and still draws.
- Each trend point links to the revision it came from.

#### F18 Contract / EoT register
One register of contract milestones: contract date, EoT awarded, notice reference and time-bar status. It feeds the LD date, CPLI's contract date and the time–cost curve. It is read-only to schedule calculations.
**Status:** new.
**Tasks:**
1. Store register rows per project (milestone, contract date, EoT claimed, EoT awarded, notice ref, time-bar status).
2. Compute the LD date as contract date + EoT awarded; exclude time-barred or non-compliant claims.
3. Link register milestones to schedule activities.
4. Expose the register to CPLI, LD exposure and time–cost screens as a read-only input.

**Acceptance criteria:**
- Marking a claimed EoT as time-barred leaves the LD date unchanged.
- The register never shows a date computed from the schedule in the contract-date column.

### Phase 7: Cleanse and time–cost

#### F19 Schedule cleanse (proposal-only)
The planner runs the corrected cleanse rules on a revision. Each rule proposes changes, with a found count and score gain. The planner accepts or rejects each change one by one. Only accepted changes are written, to a new revision with a change log.
**Status:** extend agent proposals (Accept/Reject) and Projects versions.
**Tasks:**
1. Implement the rules as proposal generators in `app/src/analysis/cleanse/rules.js`:
   - open ends: candidate successors for the planner to pick
   - FS−n → SS+(pred dur − n)
   - lags > threshold: an explicit activity
   - MSO → SNET and MFO → FNET, contract milestones excluded
   - high float: flag a missing successor or an LOE candidate
   - high duration: propose a split
   - negative float: report the driving constraints only
2. Show per-rule found count, score gain and projected score before → after.
3. Route each change through the existing proposal card for individual accept/reject.
4. Write accepted changes to a new revision with a change log (rule, activity, before, after, accepted by, when).
5. Re-run DCMA and the scheme before and after and show both.

**Acceptance criteria:**
- Running cleanse and rejecting every proposal leaves no new revision and the source unchanged.
- The cleansed revision's change log has one row per accepted proposal.
- No proposal ever removes a constraint from a milestone marked as contractual.

#### F20 Time–cost crashing engine
Given normal cost, crash limit and cost slope per activity plus a project indirect rate, SchedMate crashes step by step. Each step takes the cheapest critical activity whose cut actually shortens the finish, checked by re-running CPM. When no single activity works on parallel critical paths, it tries the cheapest pair. It finds the least-cost and least-duration points.
**Status:** extend Drag Lab crash what-if (`engine.crashWhatIf`, `crashAdvice`).
**Tasks:**
1. Store per-activity normal cost, crash limit and cost slope, and a project indirect rate (placeholder `<indirect cost rate per week>`).
2. Implement "crash one step" with the pair test for parallel critical paths in `app/src/analysis/timecost/crash.js`.
3. Implement "crash to least cost" and "fully crash".
4. Record each step (activity, cut, slope, new finish, total cost) and support undo and reset.
5. Output only (duration, direct + indirect cost, crashed set) per step, for LD to consume downstream.

**Acceptance criteria:**
- Each automatic step shortens the finish, or the log says why no step is possible.
- Undo after three steps returns the exact schedule and cost of step two.

#### F21 Time–cost screen
A screen with the total-cost vs duration curve, the step log, a Normal / Current / Least cost / Least duration summary, a manual cut on any critical activity, and save as scenario.
**Status:** new screen; extends Scenarios.
**Tasks:**
1. Draw the curve with applied steps, projected steps dashed, and the least-cost and least-duration points marked.
2. Add the step log and summary cards.
3. Add a manual cut per crashable critical activity; the log flags a cut that bought no time.
4. Save the crashed schedule as a scenario that appears in the scenario list.
5. Reflect the active crash steps in the Gantt and KPI strip immediately.

**Acceptance criteria:**
- A planner reaches the least-cost schedule from normal in three clicks or fewer.
- A saved crash scenario reopens with the same finish and total cost.

#### F22 Network view (AON with AOA mode)
A logic network view, time-scaled, with activity-on-node as the default and a toggle to activity-on-arrow (events as circles, activities as arrows, dummies and leads dashed).
**Status:** new (SchedMate has no logic network view; the agent's Network view is the knowledge graph).
**Tasks:**
1. Build a time-scaled AON layout in `app/src/views/NetworkView.jsx`.
2. Derive the AOA event graph with dummies in `app/src/analysis/network/aoa.js`.
3. Add the AON | AOA toggle; critical arrows highlighted, lags labelled.
4. Clicking an activity selects it in the shared inspector and the Gantt.

**Acceptance criteria:**
- Switching to AOA and back keeps the selected activity selected.
- Each dummy arrow is dashed, and the AOA view has one arrow per activity.

#### F23 Time-lapse Gantt and S-curve strip
Play/pause on the Gantt. The data-date line sweeps forward at a chosen speed and bars fill with planned progress. An optional S-curve strip under the Gantt shows cumulative planned cost (baseline in grey) with the same cursor.
**Status:** extend the Gantt tab.
**Tasks:**
1. Add play, pause, speed and reset controls that move a playback date across the Gantt.
2. Fill bars with planned progress at the playback date.
3. Add the S-curve strip with the baseline curve and a cursor linked to playback.
4. Show the playback date in the header while playing.

**Acceptance criteria:**
- Pressing play moves the date line one period per tick, and pause stops it.
- The S-curve cursor and the Gantt date line always show the same date.

### Phase 8: Schedule risk

#### F24 Monte Carlo engine
A seeded simulation that runs the analysis CPM on native calendars in every iteration, in a web worker. It samples durations and risk events and runs thousands of iterations on large schedules.
**Status:** new.
**Tasks:**
1. Run a performance spike: iterations per second on a large synthetic network with the cached CPM, in JS worker vs WASM.
2. Build the sampler (triangular, PERT, uniform, lognormal) with a seeded RNG in `app/src/analysis/risk/sample.js`.
3. Build the iteration loop in a worker in `app/src/analysis/risk/mc.worker.js`, storing finish and milestone dates and critical flags per iteration.
4. Refuse to run until the source revision has passed parity, or run with a visible "parity not passed" warning.
5. Show progress, cancel and a convergence indicator.

**Acceptance criteria:**
- Running twice with the same seed and inputs gives identical P-values.
- Every simulation result shows its iteration count, seed and parity status.

#### F25 Uncertainty inputs
The analyst enters optimistic / most likely / pessimistic durations inline or through an Excel template. They can apply templates by activity type. Unmodelled activities stay deterministic and are flagged.
**Status:** new.
**Tasks:**
1. Add O/ML/P columns to the Data tab with O ≤ ML ≤ P validation.
2. Add Excel template export and bulk import (activity ID, O, ML, P, basis of estimate).
3. Add uncertainty templates by activity type, applied as proposals.
4. Show a count and list of unmodelled activities before each run.

**Acceptance criteria:**
- Entering O greater than ML shows an error naming the activity and blocks saving.
- The pre-run summary shows how many activities are unmodelled.

#### F26 Risk register and risk events
A register of discrete risks: probability, schedule impact (O/ML/P), cost impact, mapped activities, owner, due date and mitigation. It has pre- and post-mitigation values and a 5×5 heatmap. Risks can also be proposed from schedule analysis for the analyst to accept.
**Status:** new.
**Tasks:**
1. Store register rows in `app/src/analysis/risk/register.js` and map each to one or more activities.
2. Build the register table and the 5×5 probability × impact heatmap with click-through.
3. Propose candidate risks from schedule findings (near-critical paths, constrained milestones, resource conflicts); accept or reject each.
4. Sample risk events in the Monte Carlo loop; run pre- and post-mitigation.
5. Export and import the register as Excel.

**Acceptance criteria:**
- A proposed risk appears in the register only after the analyst accepts it.
- Pre- and post-mitigation runs show P80 side by side with the mitigation cost.

#### F27 Confidence dates and sensitivity
Results show P10–P90 dates and costs for completion and each milestone, a histogram and cumulative curve with the contract date line, and the probability of meeting each milestone. They also show tornados ranked by cruciality/SSI, one for risk events and one for duration uncertainty, plus a cost tornado.
**Status:** new.
**Tasks:**
1. Build the percentile table and milestone probability list.
2. Draw the histogram and cumulative curve with P50/P80/P90 and contract-date markers.
3. Compute cruciality and SSI per activity and per risk event in `app/src/analysis/risk/sensitivity.js`.
4. Draw the two schedule tornados and the cost tornado, top N configurable, exportable as SVG/PNG.
5. Click a tornado bar to open the activity or risk.

**Acceptance criteria:**
- The tornado legend states its ranking method (cruciality or SSI) and never "correlation".
- The P80 date on the curve equals the P80 row in the table.

#### F28 Criticality and hidden critical paths
The analyst sees each activity's criticality index as a colour on the Gantt, near-critical activities, paths ranked by the share of iterations in which they drove completion (flagging "hidden critical" paths with positive float) and merge-bias points. An optional resource-constrained run uses AIRL placement.
**Status:** new; the optional run calls AIRL read-only.
**Tasks:**
1. Colour Gantt bars by criticality index and list the top near-critical activities.
2. Group iterations by driving path and list paths with terminal activity, length, deterministic TF and index.
3. Flag paths with positive deterministic float and a high index as hidden critical.
4. Report merge-bias points where P80 exceeds the deterministic date.
5. Show a pre-simulation "criticality heuristic" per WBS chain, labelled as a heuristic.
6. Offer a resource-constrained iteration mode that levels each iteration through `airl()`.

**Acceptance criteria:**
- Before any simulation, the path panel says "criticality heuristic" and never "criticality index".
- Every hidden critical path shows its positive float and its index together.

#### F29 Weather-window simulation (offshore)
Weather downtime for marine operations is simulated from seasonal weather windows. The inputs are the operation's limits (Hs/Tp), an α-factor and imported hindcast data. Only downtime beyond the contract's weather allowance counts.
**Status:** new; the Excel vessel-Gantt import supplies marine spreads.
**Tasks:**
1. Import and version a hindcast dataset per project (source, location, years of record, resolution).
2. Store operation limits and α-factor per marine activity type.
3. Sample weather-dependent working time per iteration on the activity's calendar.
4. Store the contract weather allowance (included in the programme vs measured and claimable) and apply it.
5. Show marine activities against seasonal windows, with expected standby per scenario.

**Acceptance criteria:**
- A run without a hindcast dataset refuses weather modelling and names the missing input.
- The results state which allowance treatment was applied.

#### F30 Cost and LD exposure (placeholder rates)
From the simulation, the commercial manager sees an LD exposure distribution per milestone. It applies the cap and sectional or whole-works LD. Vessel standby / day-rate exposure sits next to it, and so does the acceleration cost vs LD avoided. Every rate is a placeholder until confirmed.
**Status:** new.
**Tasks:**
1. Store LD rate (`<LD rate per contract>`), cap and sectional/whole-works per register milestone.
2. Compute LD per iteration from the LD date in the Contract/EoT register.
3. Compute vessel standby exposure from vessel-days per revision, taken from the Excel vessel-Gantt import.
4. Show the exposure histogram, P50/P80/P90 values and a delay-days vs cost dual-axis chart.
5. Overlay LD avoided on the time–cost curve (acceleration vs LD trade-off).
6. Mark every figure computed from a placeholder rate.

**Acceptance criteria:**
- Every money figure computed from a placeholder rate shows a "placeholder rate" marker.
- Exposure never uses a date computed from the schedule as the LD date.

#### F31 Correlation and conditional branching
The analyst correlates uncertainties that share a cause (for example, all marine work). They also define risk events that switch in extra activities, such as a rework loop.
**Status:** new.
**Tasks:**
1. Enter rank correlation groups and apply them in sampling in `app/src/analysis/risk/correlate.js`.
2. Define conditional branches (probability, inserted fragnet) that apply per iteration.
3. Show the effect of correlation on P80 (with and without).

**Acceptance criteria:**
- The results show P80 with and without correlation for the same seed.
- A branch with probability 0 gives the same results as no branch.

#### F32 Risk scenario comparison
Save a simulation state as a named scenario linked to its revision, and compare two or more with overlaid curves and a P50/P80/P90 table.
**Status:** extend Scenarios (`airl.scenarios.v1`).
**Tasks:**
1. Save inputs, seed and results summary as a scenario linked to the source revision.
2. Overlay cumulative curves of chosen scenarios.
3. Build the comparison table of P-dates, P-costs and exposure.

**Acceptance criteria:**
- Each scenario shows the revision and seed it came from.
- Reopening a scenario and re-running reproduces its stored P-values.

### Phase 9: Benchmarking, governance, reporting and agent

#### F33 Local benchmarking library
The reviewer positions a revision against the P25/P50/P75 of a local library of past projects on nine metrics: missing logic, hard constraints, negative float, high float, lags, non-FS links, high duration, logic density and overall score. Comparison sets can be filtered by sector or contractor tag. The library stores only derived metric values, never the schedules.
**Status:** new; builds on Projects and the library folders.
**Tasks:**
1. Compute and store the nine metric values per library revision in `app/src/analysis/benchmark/library.js`, with no activity data kept.
2. Tag library entries (sector, contractor type) and choose comparison sets.
3. Compute quartiles with a direction per metric and show a position bar and quartile label.
4. Write a narrative line ("n of 9 in bottom quartile").
5. Show and edit which projects are in the library.

**Acceptance criteria:**
- The library panel shows how many schedules each quartile is based on.
- Deleting a project from the library removes its values from every quartile.

#### F34 Portfolio assurance dashboard
One view of every project: current score with trend, slip, next milestone, P80 and exposure when a simulation exists, last update, and click-through.
**Status:** extend the Projects tab.
**Tasks:**
1. Add a portfolio table or cards with score, trend sparkline, slip and next milestone.
2. Add P80 and exposure columns when a simulation exists, otherwise "not run".
3. Add filters by status and RAG, and click-through to the project.

**Acceptance criteria:**
- Each row shows the timestamp of the revision its numbers came from.
- A project without a simulation shows "not run", not zero.

#### F35 Submittal gate (single-user)
A received schedule is scored on arrival against the contract scheme. Gates apply: minimum score, hard-stop metrics and category minimums. It gets a disposition and a deficiency list the planner can send back. Multi-party upload, roles and the audit trail wait for the Hub's accounts, roles and audit-log work.
**Status:** new; depends on Hub Phase 2 for the multi-party parts.
**Tasks:**
1. Configure gates per scheme (minimum score, hard-stop metrics, category minimums).
2. Score a dropped file against the scheme and record the disposition (pass, conditional, return).
3. Export the deficiency list per submission.
4. Keep a submission history per project (revision, received, score, disposition).

**Acceptance criteria:**
- A file failing a hard-stop metric is returned whatever its overall score, and the metric is named.
- The history lists every submission with its score and disposition.

#### F36 Progress collection (accept-then-write)
Discipline leads propose status updates. The scheduler sees proposed vs current values with variance, chases missing returns and accepts in a batch. Nothing writes until accepted.
**Status:** extend progress import; multi-user parts depend on Hub Phase 2.
**Tasks:**
1. Import proposed status from an Excel return template as proposals.
2. Show proposed vs current with variance and outstanding returns.
3. Accept selected proposals in a batch into a new revision.

**Acceptance criteria:**
- Before acceptance, the Gantt and KPIs show no proposed values.
- The new revision records which proposals were accepted and when.

#### F37 Report and export pack
One place to generate:
- executive summary
- scheduler workbook (Excel, one sheet per category with activity lists)
- DCMA report
- forensic package (diff, windows, half-step, TIA)
- risk package (P-dates, curves, tornados, register)
Every report carries the source revision, parity status and activity IDs.
**Status:** extend the Markdown DCMA report and Export menu.
**Tasks:**
1. Add a report picker to the Export menu, with a generic template and a logo/recipient slot.
2. Build the scheduler workbook export in `app/src/io/reportXlsx.js`.
3. Build printable HTML/PDF reports with embedded SVG charts.
4. Stamp every report with revision, data date, parity status, SchedMate version and generated date.
5. Export any chart as SVG/PNG.

**Acceptance criteria:**
- Every table row in a report that names an activity carries its activity ID.
- Each report footer shows the source revision and its parity status.

#### F38 Assurance narrative and single-source trace
An auto-composed narrative for each update, marked "review before issue", where every finding cites the module that produced it. A trace panel opens from any activity and shows the checks it fails, the days it contributed to the current slip and its share of exposure.
**Status:** extend `buildAssuranceNarrative`; the trace panel is new.
**Tasks:**
1. Compose findings from quality, compare, trend and risk results, each citing its module and revision.
2. Offer an optional model rewrite through the configured provider, keeping the citations.
3. Build the activity trace panel (checks failed, days contributed, exposure share).
4. List the top traced activities that drive all three.

**Acceptance criteria:**
- Every sentence in the narrative ends with a citation to a module and revision.
- The trace panel opens from the Gantt, DCMA lists, diff and risk screens for the same activity.

#### F39 Agent parity for analysis
Every analysis above can be asked for from chat. Answers cite their source (module, revision, parity status, activity IDs). Anything that changes a schedule (cleanse, crash, fragnet, uncertainty template, progress) comes back as a proposal, never a direct edit. These tasks can land with each phase.
**Status:** extend the scheduling agent (`app/src/agent/`).
**Tasks:**
1. Add query intents and templates for scorecard, DCMA check, ribbon, diff, milestone history, half-step, TIA, P-dates, tornado and benchmark.
2. Add each analysis result to the grounding, with a citation block (module, revision, parity).
3. Route cleanse, crash, fragnet and template actions through `propose_edits` proposals.
4. Add task presets for the new analyses and make each parse on the construction demo.
5. Add evalset cases per new intent and keep `test:agent` green.

**Acceptance criteria:**
- Asking "what is the P80 finish" returns a date plus the scenario, seed and revision it came from.
- Asking "crash to least cost" shows a proposal card and changes nothing until accepted.
- Every analysis answer shows a reference chip that opens the screen it came from.

### Added 29 Sep 2026: owner answers and the reference PRD v1.3

These six features come from the owner's answers in section 7 and from four user stories added in v1.3 of the reference PRD (free-plan limit, monthly report metrics, cost risk, acceleration write-back). Client names in that PRD are left out.

#### F41 Demo analysis data generator (Phase 4)
Demo projects come with every input the analysis needs, generated by SchedMate: revisions with data dates, contract dates, an EoT register, money inputs, crash data, a risk register and uncertainty ranges. Every generated value is marked "demo value". Real projects never receive generated values.
**Status:** extend the construction demo project.
**Tasks:**
1. Generate a revision series (rev 01 to rev 07) for the demo project with data dates, progress and one revision that fails each parity precondition.
2. Generate a Contract/EoT register, LD terms, vessel and indirect rates, and crash limits and cost slopes, all as placeholder-scaled demo values.
3. Generate a risk register and three-point ranges for the remaining work.
4. Mark every generated value "demo value" in the UI, reports and agent answers.
5. Keep all demo data in one seeded file so every screen shows the same numbers.

**Acceptance criteria:**
- Opening the demo project shows the same current revision, data date and score on every analysis screen.
- Every generated input shows a "demo value" tag.
- A newly imported real project shows "set in project setup" in each empty input, not a demo value.

#### F42 Project contract and cost setup (Phase 6)
The planner or contract engineer enters the project's contract and money inputs in one setup screen: contract milestones and dates, EoT awarded, LD rate, cap and sectional LD, vessel day rate, indirect rate, the time-dependent and fixed cost split, crash limits and cost slopes, and the weather allowance. The same screen holds the time units (F01). Every change is audited.
**Status:** new. Feeds F18, F20, F29, F30, F44 and F45.
**Tasks:**
1. Add a project setup screen with sections for time units, contract dates, money inputs and crash data.
2. Import contract dates from the Contract/EoT register and crash data from an Excel template.
3. Record who entered and who reviewed each value, with timestamps, in the audit log.
4. Show "set in project setup" wherever an analysis needs an input that is still empty, with a link to the field.
5. Store the inputs with the project version so an old revision's analysis keeps its inputs.

**Acceptance criteria:**
- An LD exposure screen on a project with no LD rate shows "set in project setup" and a link that opens the LD rate field.
- Changing the LD rate in setup changes the exposure figures and adds an audit row naming the user and time.
- Reopening a saved scenario uses the inputs it was run with, even after setup changes.

#### F43 Monthly report metrics (Phase 6)
Each month the planner produces the monthly report metrics for the current revision against the previous month-end revision: 18 ribbon metrics (planned and critical planned starts and finishes, SPI(t) = baseline duration ÷ (actual + remaining duration), average float, average near-critical float, near-critical count with TF of 30 days or less, negative-float count, score, and the percentages), a control log, rolling 12-period trends and a filled slide workbook.
**Status:** new; uses F08 metrics and the F10 score.
**Tasks:**
1. Pick the previous month-end revision as the comparison automatically, with an override.
2. Compute the 18 metrics, converting TF with each activity's own calendar hours per day.
3. Write a control log row per period: schedule file, data date, activity count, whether scheduling options are identical, baseline status.
4. Fill the monthly workbook template (control log, ribbon input, tables, dashboard with nine charts) over a rolling 12 periods.
5. Add a test that matches the reference tool's values for at least one past period of a local fixture.

**Acceptance criteria:**
- Running a period shows 18 metrics with this period, last period and the change.
- A period whose scheduling options differ from the last one is flagged in the control log.
- The exported workbook opens with its dashboard charts filled for up to 12 periods.

#### F44 Acceleration and accelerated XER write-back (Phase 7)
From the time–cost screen the planner proposes acceleration: cut up to 20% of the remaining duration on candidate critical activities, and compare the net days saved with the variance and the acceleration price with the LD exposure avoided. An accepted plan is written back as a new XER revision with all logic kept.
**Status:** extend F20/F21 and F03.
**Tasks:**
1. Select acceleration candidates from remaining critical and near-critical work, capped at 20% of remaining duration each.
2. Show net days saved against the current variance to the contract date.
3. Show the acceleration price against the LD exposure avoided (placeholder rates).
4. Write the accepted plan to a new XER revision with every relationship, lag and constraint unchanged.
5. Extend `test:xer` with a round trip that proves logic is unchanged after acceleration.

**Acceptance criteria:**
- The acceleration panel never cuts a completed activity or more than 20% of any remaining duration.
- The written XER re-imports with the same relationships, lags and constraints and the shorter durations.
- Price and LD avoided show a "placeholder rate" marker until real rates are entered.

#### F45 Cost risk and joint confidence (Phase 8)
The same simulation that produces the P-dates also samples cost: time-dependent cost follows the sampled durations, fixed lump sums stay fixed, and risk-event costs apply per iteration. The commercial manager sees cost P50/P80/P90, contingency at P80, the joint confidence of a chosen finish date and budget, and a cost-vs-finish scatter. LD stays separate and is never netted into contingency.
**Status:** new; extends F24 and F30.
**Tasks:**
1. Split each activity's cost into time-dependent and fixed parts from project setup (F42).
2. Sample risk-event costs per iteration together with their schedule impact.
3. Output cost P50/P80/P90 and contingency at P80.
4. Compute the joint confidence level for a chosen finish date and budget.
5. Draw the cost-vs-finish scatter with the chosen date and budget lines.

**Acceptance criteria:**
- The cost results come from the same run (seed, iterations, revision) as the schedule results, and both show it.
- Changing the chosen date or budget updates the joint confidence percentage.
- LD exposure is shown in its own panel and is not part of the contingency figure.

#### F46 Free plan: two active projects (Phase 3)
The hosted free plan allows two active projects per account. A project is one schedule identity (project short name plus source database); its revisions and baselines never use a slot. Archiving a project frees its slot, at most twice per calendar week. A third import is refused with a plain message and an upgrade prompt. After a downgrade, projects beyond the limit become read-only and are never deleted. The check runs on the server at import and at un-archive, in one transaction, and every decision is audited.
**Status:** new; uses the Phase 2 accounts and audit log.
**Tasks:**
1. Define a project's identity from its short name and source database, and count active projects per account.
2. Enforce the two-project limit on the server at import and un-archive in one transaction.
3. Add archive and un-archive, with a limit of two archives per calendar week (reset Monday 00:00) and the counter on screen.
4. Refuse a third import with a message naming the limit, the archives left this week and an upgrade prompt.
5. Make projects beyond the limit read-only after a downgrade.
6. Write every allow and refuse decision to the audit log.
7. Leave the offline single-file build without limits.

**Acceptance criteria:**
- With two active projects, importing a third schedule is refused and the message offers archive or upgrade.
- Importing a new revision of an existing project succeeds with two active projects.
- After two archives in one week, a third archive is refused until Monday 00:00, and the screen shows when it resets.
- Two imports sent at the same moment with one free slot result in exactly one new project.
- Each allow or refuse decision appears in the audit log with the user and time.

## 4. Proposed phases

Numbering continues after the Hub board's Phases 1–3.

- **Phase 4: P6 parity foundation.** F01–F04 and F41: minute-resolution CPM with scheduling options, parity gate, write-back fidelity, XML import.
- **Phase 5: Schedule quality.** F05–F11: logic guards, DCMA to spec, drill-down, metric language, library and schemes, scorecard, ribbon.
- **Phase 6: Change, trend and forensics.** F12–F18: diff, milestone history, windows, half-step, TIA, trends, Contract/EoT register.
- **Phase 7: Cleanse and time–cost.** F19–F23: proposal-only cleanse, crashing engine and screen, network view with AOA, time-lapse and S-curve strip.
- **Phase 8: Schedule risk.** F24–F32: Monte Carlo core, inputs, register, confidence and sensitivity, criticality, weather, exposure, correlation, scenarios.
- **Phase 9: Benchmarking, governance, reporting and agent.** F33–F39: local benchmarks, portfolio, submittal gate, progress collection, report pack, narrative and trace, agent parity (its tasks can also land with each earlier phase).
- **Added 29 Sep 2026:** F41 in Phase 4, F42 and F43 in Phase 6, F44 in Phase 7, F45 in Phase 8, F46 in the existing Phase 3 (the hosted plan).
- **Backlog:** IPMDAR, DOE PARS and DECM outputs (no US-federal client).

## 5. Design screens

Screens to draw on a design canvas before implementation. The prototypes named at the end of each line already contain a version.

| Screen / panel | Purpose | Serves | In prototype |
|---|---|---|---|
| Import dropzone + schedule vitals | Drop a file, see revision list, score and headline vitals | F01, F04, F10 | yraverage-schedana |
| Parity report | Mismatches per activity with calendar and option; parity badge | F02 | new |
| Logic integrity panel | Loops, reverse, redundant, out-of-sequence, open ends | F05 | new |
| Health scorecard + reading the file | File facts, 12 checks, WBS L1 table, TF distribution, narrative | F10 | Schedana v2 |
| Quality checks (DCMA + contract set) | Check list, offending activities, threshold and weight side panel, exclusions | F06, F07 | both Schedana |
| Metric library | Metrics by category with formula, bands, weight, current value; add to scheme | F08, F09 | both Schedana |
| Ribbon analyzer | Metric × WBS/period/revision grid with ribbon scores and intersection list | F11 | both Schedana |
| Schedule view / trace set | Read-only Gantt grouped by WBS with baseline ghost and flag column | F10, F38 | both Schedana |
| Compare & delay | Revision picker, change log, largest finish movements, milestone history | F12, F13 | both Schedana |
| Forensic diff by check type | Exception-based diff across the eight change categories with show/compare field settings | F12 | new |
| Forensic snapshot matrix | Field picker, activity × revision matrix, critical entry/exit | F13 | both Schedana |
| Window analysis | Longest path before/after, milestone float erosion, concurrency flags | F14 | new |
| Half-step waterfall | Progress effect vs revision effect with MIP label | F15 | yraverage-schedana (compare) |
| TIA fragnet editor + results | Build and insert a fragnet, per-window impact tables | F16 | new |
| Trend panel | S-curves, earned schedule, BEI/CPLI/float/forecast trends | F17 | both Schedana (earned schedule/EV) |
| Contract / EoT register | Milestones, contract dates, EoT awarded, notices, time-bar | F18 | new |
| Schedule cleanse | Rules, found counts, score gain, projected score, proposal accept list | F19 | both Schedana |
| Time–cost curve | Curve, step log, summary cards, per-activity cut, undo/reset, save scenario | F20, F21 | EPCI Scheduler |
| Network view AON / AOA | Time-scaled logic network with AOA toggle and drag ranking | F22 | EPCI Scheduler |
| Workspace Gantt with playback + S-curve strip | Time-lapse controls, S-curve under Gantt, weather band | F23, F29 | EPCI Scheduler |
| Uncertainty input grid | O/ML/P columns, templates, unmodelled count, Excel template | F25 | new |
| Risk register + heatmap | Register table, 5×5 heatmap, proposed risks to accept | F26 | new |
| Simulation results | Percentile table, histogram/cumulative curve, milestone probabilities, two tornados | F24, F27 | yraverage-schedana |
| Probabilistic critical paths | Path table with index, hidden critical call-out, criticality Gantt colouring | F28 | yraverage-schedana; Schedana v2 (chains) |
| Marine spread & weather windows | Vessel-days by revision, marine activities against seasonal windows | F29, F30 | Schedana v2; EPCI Scheduler |
| Risk & LD exposure | Exposure at chosen confidence, cap use, delay drivers, net of EoT | F30 | both Schedana |
| Acceleration & recovery scenario | Candidate measures, days recovered, cost, LD avoided, export | F21, F30 | both Schedana |
| Scenario comparison | Scenario cards/table with P-dates, finish, cost, weather exposure | F32 | EPCI Scheduler |
| Benchmarking | Metric vs P25/P50/P75 with position bars, comparison set picker | F33 | both Schedana |
| Portfolio assurance | Projects with score trend, slip, P80, exposure | F34 | both Schedana; EPCI Scheduler |
| Submittal gate | Submissions, auto-score, failed gates, disposition, criteria in force | F35 | yraverage-schedana |
| Progress collection | Proposed vs current status, outstanding returns, batch accept | F36 | yraverage-schedana |
| Reports & issue | Report picker, draft narrative marked review-before-issue | F37, F38 | yraverage-schedana; EPCI Scheduler |
| Single-source trace + activity inspector | Quality → delay → money per activity; finish across revisions; logic | F38 | both Schedana |
| Agent side panel with analysis chips | Chat answers with source chips and proposal cards for analysis actions | F39 | EPCI Scheduler (agent panel) |

## 6. Open questions for the owner

1. **Two CPMs.** Answered, see section 7.
2. **Parity reference files.** Answered, see section 7.
3. **DCMA suite change.** Answered, see section 7.
4. **Standards per contract.** Which quality standard, threshold set and P-level (for example P80) does each contract actually reference? The drafts assumed some of these; none are verified.
5. **Money inputs.** Answered, see section 7.
6. **Crash data.** P6 files carry no crash limits or cost slopes. Should they come from an Excel template, from resource rates, or be entered per activity?
7. **Weather.** Is there a hindcast dataset for the relevant locations? How does each contract treat weather downtime: allowance in the programme, or measured and claimable?
8. **Monte Carlo runtime.** Is a JS web worker acceptable, or should the spike (F24 task 1) consider WASM from the start? What size of schedule and what run time are the targets?
9. **Benchmark library contents.** Which past projects may feed the local library? Is storing only derived metric values acceptable under the client data policy?
10. **Multi-party features.** Should the submittal gate and progress collection wait for the Hub's accounts, roles and audit-log work, or ship single-user first as proposed?
11. **Import formats.** Is MS Project XML import needed soon, or can it follow P6 XML?
12. **Correlation method.** Is rank correlation acceptable as the only method for F31?
13. **Report acceptance.** Will recipients accept SchedMate-generated quality and risk reports in place of Acumen output? This is unverified.
14. **Backlog.** Confirm that IPMDAR, DOE PARS and DECM stay in the backlog.
15. **Paid features.** Answered, see section 7.

## 7. Owner answers (29 Sep 2026)

1. **Time resolution and the two CPMs.** The analysis CPM calculates to the minute as standard, with seconds available when needed. The default display is hours and minutes. Once parity passes it drives both the Gantt and KPI dates and the analysis screens. Applied to F01.
2. **Parity reference files.** The owner keeps a local folder of P6 exports (71 XER files counted on 29 Sep 2026). It stays outside the repo and is reached through `AIRL_P6_DIR` and `fixtures.local.json`; file names are not written here. Each file is checked against the parity preconditions (F02 task 1) before use.
3. **DCMA suite change.** Accepted, on the condition that the workflow matches the reference analysis tool step for step. Applied to F06.
4. **Money inputs.** On demo projects SchedMate generates them (F41). On real projects the planner or contract engineer enters them in project setup (F42).
   **Cost source when the XER has no cost** (Claude, delegated by the owner, 29 Sep 2026). Most real monthly updates carry resource hours but zero cost. Setup reads cost in this order, first match wins per activity:
   1. Cost already in the XER (resource assignment costs), when present.
   2. A resource rate card: one hourly or daily rate per P6 resource, matched on the resource short name; cost = hours in the XER x rate. A tested update needs only 18 labour rates to price 98% of its resource rows. Rates carry over to the next monthly update because resource names stay the same.
   3. Spread day rates for vessels and equipment that are not loaded as P6 resources: one day rate per spread, and the activities that use it are tagged.
   4. Lump sums per activity or per WBS for fixed costs (mobilisation, procurement).
   5. A WBS estimate spread over the unfinished activities under each WBS, only for schedules with no resource loading.
   One Excel template holds sheets 2 to 5. The coverage check shows the share of the driving path that has cost; anything unpriced is marked missing, never 0.
5. **Free plan.** Two active projects per account. Archiving a project frees its slot, at most twice a week. Applied as F46. This settles the free-tier choice in `f40-i18n-free-tier.md` section 5 as Option B with one cap (projects); other caps are not set.
6. **Paid features.** No feature is paid-only. The free plan is every feature on up to two active projects; a third active project needs the paid plan. Portfolio (F34) therefore works on two projects for free and on more with the paid plan.
7. **Multi-language UI (F40).** The owner confirms the twelve locales and the approach in `f40-i18n-free-tier.md`.

## 8. Synced from the reference folder handoff (29 Sep 2026)

Findings the Hermes bots logged in the reference folder's `HANDOFF.md` (PRD v1.3.2, cost spec v0.4). They refine the features above; where they conflict, this section wins. Client names, file names and rates stay out of this repo.

**F01/F02 parity rules (prototype `engine/xer_parity.py` in the reference folder, 3,361 of 3,361 activities exact on ES/EF/LS/LF/TF on one fixture):**
- A zero-lag FS or SS successor starts at the predecessor's finish (or start) moment, then snaps to its own calendar. No extra working minute is added.
- Start milestones take start semantics on late dates too.
- When `SCHEDOPTIONS.sched_use_project_end_date_for_float = Y`, the backward pass starts from `PROJECT.plan_end_date`, not from the early finish.
- Scheduling options live in `SCHEDOPTIONS` (P6 19.12 and later), not `PROJECT`. The reader handles P6 19.12, 20.12 and 22.12 layouts, and reads only projects flagged as exported.
- A working moment such as Fri 17:00 equals the next Mon/Sat 08:00; compare moments, not wall-clock strings.
- Parity test order: a not-started plan pair (retained logic), then a progressed pair with progress override, then the monthly update chain.
- Link projects on a SchedMate project ID plus activity ID; `proj_short_name` changes every month. On import, propose the parent project by activity-ID overlap and let the user confirm.

**Parity triage, 30 Sep 2026 (`npm run test:parity`, fixtures numbered in sorted `AIRL_P6_DIR` order; 41 of 52 pass, 8 are rejected as unrescheduled, 3 still fail):**
- Fixed: finish milestone behind a completed activity that P6 pushed to the data date, with lag still to run after it. P6 lands on a finish moment (Fri 17:00), we landed on the next shift start (Mon 08:00), which a successor on a 24 h calendar then reads as 15 h later. The moment is compared by working-unit index on the milestone's own calendar, so only the ES/EF/TF of successors on another calendar showed it (one file, 228 mismatches, now exact). A milestone held by the data date with no lag left keeps the start moment, as before.
- Still failing, #17 (1062 mismatches), #18 (1576), #19 (618): all three are cascades of one P6 behaviour not decoded yet. Seeding P6's own stored late dates into every successor and taking one backward step per activity (2,300 to 2,400 not-started activities) leaves only 1 to 6 activities whose late date differs, all on the same path: a chain of finish milestones and one task with an SS 0 link to a start milestone and an FF link. In each case P6's late date equals or nearly equals its early date, earlier than any successor limit allows, so P6 applies a cap that the stored links, constraints, external dates, LOE or WBS links, ALAP descendants and `plan_end_date` do not explain. The cap moves between updates of the same project (one milestone has late = early in one file, late 2025-10-31 in the next), so it is not a static attribute. The one task, in #19 (the only root there): total and free float stored as 0 while its FF successor has 78.9 h of float; using the successor's early finish instead of its late finish for that link reproduces P6 exactly, which fits a P6 path or float calculation option that the XER does not carry.
- Not fixed on purpose: adding a per-file cap would make three files pass by matching, not by rule, and would break the other 41. Next step if a P6 export with the exact option set (float path and multiple-float-path settings, hammock and open-end flags) is available: retest the successor-early-finish idea against all fixtures.
- Not-checked stays honest: these three files show `failed` with their mismatch counts and the first roots on the parity panel; no analysis result is presented as parity-checked for them.

**F43 monthly metrics (Fuse rules decoded from the workbook, 17 of 18 metrics reproduced exactly on two months):**
- Baseline = the previous month-end update. Period start = baseline data date; period finish = current data date; both inclusive.
- Planned starts/finishes = activities whose baseline start/finish falls in the period; "started"/"finished" adds an actual date in the current file.
- Critical = current total float rounded to whole days ≤ 30; blank float counts as 0. Leave out LOE and WBS-summary activities.
- SPI(t) = SUM(baseline duration) / SUM(actual duration + remaining duration) over normal activities in progress or complete with baseline duration above 0; durations in working days on each activity's own calendar (actual = actual start to actual finish, or to the data date while in progress). SchedMate gives 0.584 on Jan-24 against Fuse 0.54 (Feb-24 0.552 against 0.52): the same 0.5842 comes out of an independent minute-calendar read of the XERs, so the remaining gap is Fuse's own actual-duration rule, still open.

**F20/F21/F44 crash curve (prototype `engine/crash_curve.py`):**
- The project names an `indirect_end_milestone`. Indirect cost saved = weekly rate / 7 x calendar days that milestone moves after a re-run. Without the milestone or the indirect rate, show no least-cost point and warn.
- Candidates = the longest path to that milestone, re-traced after each step; only activities whose duration is on the path (both ends zero float to the milestone, driven in and out by logic) count.
- Mandatory and "on or before" constraints on the driving path stop the curve; report them as the reason and offer a "soften constraints" what-if the user accepts first, as in Cleanse.
- Leave out activities with no resources, placeholders and activities over a length threshold unless the user adds them back.
- `total_cost` of a crash option is its net extra cost. STEP (all-or-nothing) options make the result "best found", not "optimal". Only remaining work is crashed.
- Parallel paths: single-activity steps stall; the next step is a minimum-cost cut across the zero-float subnetwork.
- A project with no cost, or partial cost on the driving path, is labelled "no cost" or "partial"; never priced as 0.

**F42 cost import (cost spec v0.4, template with sheets Project, Rates, Spreads, Spread_Tags, LumpSums, WBSEstimate, Crash_Options):** XER cost wins; rates, spreads and lump sums add; WBSEstimate fills only unpriced activities. Rates are matched on resource short name; progress-weight resources are marked `exclude`. A spread is charged once over the union of its tagged activities' dates. Costs live in a sidecar `<project>.schedmate-costs.json` keyed on project ID + activity ID; the XER is never modified.

**F44 acceleration plan (PRD v1.3.3, US-CX01; `accel.js`). These rules replace the near-critical filter and the "no resources" exclusion above:**
- Candidates = activities whose duration drives `indirect_end_milestone` (`dur_on_path`, from the float-to-milestone backward pass: both the start and the finish event on the driving path). An SS link out or an FF link in decouples the far end, so that activity does not drive. Constraint-pinned finishes (FO, MFO) also fall off the path.
- Left out and listed with the reason: ALAP, and any activity with a hard constraint in either slot (SO, FO, MSO, MFO, SNLT, FNLT); and any activity with no cost from any section F source (XER cost, rate card, spread, lump sum, WBS estimate) or from a setup crash option or slope. An activity with no resources but a spread price stays a candidate. The user can add any left-out activity back.
- Remaining durations above a user threshold (default 100 wd) are flagged for review as possible placeholders or holds; they are never crashed automatically, and neither the 20 % rule nor the least-cost start ticks them.
- Crash side-table (`crashOptions` in the costs sidecar, keyed on library project + activity task_code, never `proj_short_name` or `task_id`): per option the days saved, cost, discrete (STEP, charged once) or per-day (LINEAR) and the measure type. The template's `Crash_Options` sheet carries `measure_type` and `risk_note`.
- Write-back is a copy of the source XER named `<source>_ACC01.xer` (a later run counts up). Each changed task gets a shorter remaining duration (not-started work also a shorter planned duration) and one task note in the notebook topic "SchedMate acceleration": measure, cost, revision, old and new remaining days. No activity, resource or relationship is added. A change log lists old and new remaining duration, measure and cost per activity; the file is re-imported and diffed (links, lags, activities, WBS, constraints, statuses, durations) before download.
- The editor starts from the 20 % rule or, on request, from the US-CC01 least-cost sequence (the cuts at its least-cost step).
