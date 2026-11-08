<!-- Generated from app/src/agent/industry by build-skedy-plugin.mjs; do not edit -->

# Pipelines and linear utilities (onshore) (pipeline)

A pipeline planner builds the line as an overlapping spread down the right-of-way, driven by line pipe delivery and the spread rate, then closes it with special crossings, the hydrotest and tie-ins to the existing network. Land access, permits and crossings by drilling are the usual late surprises.

## Calendar and cadence

- Calendar: 6 days a week, 10 h a day. pipeline spreads work six days of ten-hour shifts; wet season and landowner restrictions are held as calendar exceptions, and the spread rate in kilometres per day sets the durations of the linear crews
- Update cadence: weekly
- Detected by: `/\b(pipeline|pipe ?line|right[- ]of[- ]way|\brow\b|girth weld|stringing|hydrotest|hydrostatic test|lowering-in|pig launcher|flowline|water main|gas main)\b/i`

## Contracts

- unit-rate: Unit rate / bill of quantities
- epc-lstk: EPC lump sum turnkey
- fidic-red-2017: FIDIC Red Book 2017 (construction, employer designs)

## Standards

- AACE RP 29R-03 - Forensic Schedule Analysis: Choose and name the delay-analysis method (as-planned vs as-built, windows, time impact) and keep the update files that method needs.
- AACE RP 49R-06 - Identifying the Critical Path: Agree what "critical" means (longest path, total float) before reporting it.
- DCMA 14-Point Assessment - Schedule quality assessment: Run the 14 checks (missing logic, leads, lags, relationship types, hard constraints, high float, negative float, high duration, invalid dates, resources, missed tasks, critical path test, CPLI, BEI) on every update.
- ASME B31.8 - Gas transmission and distribution piping systems: Plan weld NDT, hydrotest and tie-in testing on gas pipelines before gas-in.
- API 1104 - Welding of pipelines and related facilities: Plan welding procedure and welder qualification before welding starts, and weld NDT acceptance during the spread.
- ISO 13623 - Petroleum and natural gas industries: pipeline transportation systems: Plan design, testing and commissioning gates of transmission pipelines.

## Scopes

- trunk-pipeline: Onshore trunk pipeline. WBS: Engineering and permits, Procurement, Right-of-way, Pipeline spread, Special crossings, Stations, Testing and commissioning. Milestones: Mechanical completion, Pipeline in service
- utility-main: Water or gas utility main in an urban corridor. WBS: Engineering and permits, Procurement, Pipeline spread, Testing and commissioning. Milestones: Pipeline in service

## What a planner expects

### Concepts (activity names the review looks for)

- ntp: `/notice to proceed/i`
- permitting: `/regulatory permits and environmental approvals/i`
- qualification: `/welder qualification/i`
- pipeProcurement: `/line pipe procurement/i`
- fittingsProcurement: `/valves, fittings and pig trap procurement/i`
- scadaProcurement: `/scada, telecoms and leak detection procurement/i`
- clearing: `/right-of-way clearing/i`
- grading: `/topsoil strip and grading/i`
- stringing: `/stringing/i`
- welding: `/bending and welding/i`
- ndt: `/ndt of girth welds/i`
- coating: `/field joint coating/i`
- trenching: `/trenching/i`
- lowering: `/lowering-in/i`
- backfill: `/backfill/i`
- hddRoad: `/road and rail crossings/i`
- pullString: `/pull-string/i`
- hddRiver: `/river crossing/i`
- station: `/launcher and receiver station/i`
- hydrotest: `/hydrostatic test/i`
- dewatering: `/dewatering/i`
- tieIns: `/tie-ins to existing network/i`
- tieInNdt: `/ndt of tie-in/i`
- cp: `/cathodic protection/i`
- scada: `/scada, telecoms and leak detection commissioning/i`
- mechCompletion: `/^mechanical completion/i`
- ili: `/in-line inspection/i`
- reinstatement: `/reinstatement/i`
- gasIn: `/drying, nitrogen purge and gas-in/i`
- inService: `/pipeline in service/i`

### Sequences (before, then after)

- permitting then clearing
- qualification then welding
- pipeProcurement then stringing
- pullString then hddRiver
- hydrotest then dewatering
- hydrotest then tieIns
- tieIns then tieInNdt
- station then tieIns
- dewatering then mechCompletion
- tieInNdt then mechCompletion
- cp then mechCompletion
- mechCompletion then ili
- ili then gasIn
- scada then gasIn
- gasIn then inService

### Milestones (zero duration)

ntp, mechCompletion, inService

### Resources

- Drilling rig (equipment), exclusive: one place at a time
- Hydrotest pump spread (equipment), exclusive: one place at a time

### Planner shorthand

- `/\bROW\b|right[- ]of[- ]way/i` means clearing: the right-of-way is the working corridor; clearing needs permits and land access first
- `/\bHDD\b|directional drill/i` means hddRiver: horizontal directional drilling is used for rivers, roads and rail crossings
- `/\bhydro-?test\b/i` means hydrotest: hydrostatic strength and leak test of each pipeline section
- `/\btie-?in\b/i` means tieIns: the new line is welded into the existing network after the hydrotest
- `/\bgas-?in\b|\bfirst gas\b/i` means gasIn: drying and purging, then the line is filled with gas

## DCMA profile

- criticalDensityMax: 0.6
- highFloatDays: 90
- note: pack heuristic, adjusted from DCMA default: a linear spread is driven by start-to-start and finish-to-finish links with lags, so a low finish-to-start share and many positive lags are normal here and not a logic defect; stations and fittings procurement carry months of float

## KPIs

- SPI
- weld repair rate
- kilometres lowered-in per week
- crossings completed
