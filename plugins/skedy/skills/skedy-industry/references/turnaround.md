<!-- Generated from app/src/agent/industry by build-skedy-plugin.mjs; do not edit -->

# Shutdowns and turnarounds (refineries, chemical and gas plants) (turnaround)

A turnaround planner freezes the scope, plans the work packages and orders material months ahead, then runs a short round-the-clock shutdown where the critical path is the equipment that is opened, cleaned, inspected and repaired. Discovery work found at inspection and late material are the usual threats to the shutdown duration.

## Calendar and cadence

- Calendar: 7 days a week, 24 h a day. the shutdown runs 24 hours a day, seven days a week on two 12-hour shifts, because every shutdown day is lost production; pre-shutdown planning and procurement durations are read as calendar days on the same grid
- Update cadence: weekly
- Detected by: `/\b(turnaround|shutdown|shut-down|t&i|major outage|planned outage|plant outage|decontamination|hydroblasting|box-up)\b/i`

## Contracts

- reimbursable: Cost reimbursable
- unit-rate: Unit rate / bill of quantities
- alliance: Alliance (project alliance contract)

## Standards

- AACE RP 29R-03 - Forensic Schedule Analysis: Choose and name the delay-analysis method (as-planned vs as-built, windows, time impact) and keep the update files that method needs.
- AACE RP 49R-06 - Identifying the Critical Path: Agree what "critical" means (longest path, total float) before reporting it.
- DCMA 14-Point Assessment - Schedule quality assessment: Run the 14 checks (missing logic, leads, lags, relationship types, hard constraints, high float, negative float, high duration, invalid dates, resources, missed tasks, critical path test, CPLI, BEI) on every update.
- ASME B31.3 - Process piping: Plan piping examination and pressure tests inside the mechanical completion test packs, before pre-commissioning and before shutdown box-up closes.
- API 510 - Pressure vessel inspection code: Drive the inspection scope and repair rules for vessels in a turnaround.
- API 570 - Piping inspection code: Drive the inspection scope and repair rules for process piping in a turnaround.
- API 580 - Risk-based inspection: Justify which equipment is opened in a turnaround and which stays closed.

## Scopes

- full-turnaround: Full unit turnaround. WBS: Planning and scope, Procurement and pre-work, Shutdown: preparation, Shutdown: inspection and repair, Shutdown: reinstatement, Start-up and close-out. Milestones: Scope freeze, Shutdown start, Unit back on stream
- short-outage: Short planned outage (a few days). WBS: Planning and scope, Shutdown: inspection and repair, Shutdown: reinstatement, Start-up and close-out. Milestones: Shutdown start, Unit back on stream

## What a planner expects

### Concepts (activity names the review looks for)

- scopeFreeze: `/scope freeze/i`
- planning: `/work package (preparation|planning)/i`
- procurement: `/material and spares procurement/i`
- prefab: `/pre-fabrication/i`
- scaffoldPre: `/scaffold pre-erection/i`
- readiness: `/shutdown readiness review/i`
- sdStart: `/^shutdown start/i`
- shutdownDown: `/unit shutdown and hydrocarbon freeing/i`
- decontam: `/decontamination|gas freeing/i`
- isolation: `/blinding/i`
- openUp: `/open vessels|bundle pull/i`
- cleaning: `/hydroblasting/i`
- inspection: `/inspection of vessels/i`
- exchangerInspection: `/inspection of exchanger bundles/i`
- discovery: `/discovery work allowance/i`
- exchangerRework: `/exchanger bundle rework/i`
- repair: `/vessel repairs/i`
- valves: `/valve overhaul/i`
- tieIns: `/piping replacement and tie-ins/i`
- ndt: `/ndt/i`
- boxUp: `/box-up/i`
- leakTest: `/leak and pressure test/i`
- startup: `/start-up: purge/i`
- onStream: `/unit back on stream/i`
- strike: `/scaffold strike/i`

### Sequences (before, then after)

- scopeFreeze then planning
- planning then prefab
- procurement then prefab
- prefab then readiness
- readiness then sdStart
- sdStart then shutdownDown
- shutdownDown then decontam
- decontam then isolation
- isolation then openUp
- openUp then cleaning
- cleaning then inspection
- inspection then discovery
- exchangerInspection then discovery
- discovery then repair
- discovery then exchangerRework
- isolation then tieIns
- tieIns then ndt
- repair then boxUp
- exchangerRework then boxUp
- ndt then boxUp
- valves then boxUp
- boxUp then leakTest
- leakTest then startup
- startup then onStream
- boxUp then strike

### Milestones (zero duration)

scopeFreeze, sdStart, onStream

### Resources

- Mobile crane (equipment), exclusive: one place at a time
- Hydroblasting crew (labour)

### Planner shorthand

- `/\bSD\b|shutdown/i` means sdStart: the shutdown window starts when the unit is taken off feed
- `/\bscope freeze\b|\bscope lock\b/i` means scopeFreeze: after the freeze, new work is discovery or goes through change control
- `/\bbox-?up\b/i` means boxUp: closing and reinstating equipment before the leak test
- `/\bSOR\b|start of run/i` means onStream: the unit is back on stream and begins its next run

## DCMA profile

- criticalDensityMax: 0.65
- highFloatDays: 90
- note: pack heuristic, adjusted from DCMA default: the shutdown is one tight chain so well over half the shutdown activities drive; procurement and pre-fabrication are allowed high float because they finish long before the shutdown start

## KPIs

- SPI
- shutdown duration versus plan
- discovery work percentage
- lost-time injury rate
