<!-- Generated from app/src/agent/industry by build-skedy-plugin.mjs; do not edit -->

# Mining (greenfield mine, pit, plant and tailings) (mining)

Mines are usually procured as EPCM (engineering, procurement and construction management, a reimbursable management contract), with the owner holding the interfaces. A mining planner sequences engineering and permitting, long-lead mill and fleet procurement, haul roads, pre-strip, the tailings facility and the processing plant to first ore, then plans the ramp-up to nameplate. The mill supply and the plant erection usually drive; the tailings embankment and pre-strip are the common late surprises.

## Calendar and cadence

- Calendar: 7 days a week, 12 h a day. mines run seven days on 12-hour shifts, often on a fly-in fly-out roster; weather seasons such as wet or winter seasons are held as calendar exceptions or as float in earthworks, not as separate activities
- Update cadence: monthly
- Detected by: `/\b(mine|mining|open[- ]pit|pre-strip|overburden|haul road|haul truck|tailings|concentrator|processing plant|ore body|first ore)\b/i`

## Contracts

- reimbursable: Cost reimbursable
- epc-lstk: EPC lump sum turnkey
- unit-rate: Unit rate / bill of quantities

## Standards

- AACE RP 29R-03 - Forensic Schedule Analysis: Choose and name the delay-analysis method (as-planned vs as-built, windows, time impact) and keep the update files that method needs.
- AACE RP 49R-06 - Identifying the Critical Path: Agree what "critical" means (longest path, total float) before reporting it.
- DCMA 14-Point Assessment - Schedule quality assessment: Run the 14 checks (missing logic, leads, lags, relationship types, hard constraints, high float, negative float, high duration, invalid dates, resources, missed tasks, critical path test, CPLI, BEI) on every update.
- Global Industry Standard on Tailings Management (2020) - Global Industry Standard on Tailings Management: Plan the independent design review, construction stages and readiness of a tailings facility before ore is processed.

## Scopes

- greenfield-mine: Greenfield mine and concentrator. WBS: Engineering and permitting, Procurement, Site infrastructure, Mine pre-production, Tailings and water, Processing plant, Commissioning and ramp-up. Milestones: Mechanical completion, First ore, Commercial production
- plant-expansion: Processing plant expansion. WBS: Engineering and permitting, Procurement, Processing plant, Commissioning and ramp-up. Milestones: Mechanical completion, First ore

## What a planner expects

### Concepts (activity names the review looks for)

- permits: `/permits granted/i`
- approval: `/project approval/i`
- design: `/detailed design and construction-level permits/i`
- millProcurement: `/mill procurement/i`
- fleetProcurement: `/mining fleet procurement/i`
- plantProcurement: `/process plant equipment procurement/i`
- clearing: `/site clearing and camp/i`
- haulRoad: `/haul road/i`
- power: `/power supply and substation/i`
- preStrip: `/pre-strip/i`
- stockpile: `/run-of-mine stockpile/i`
- tailingsReview: `/independent tailings design review/i`
- tsf: `/tailings storage facility/i`
- tailingsPipeline: `/tailings pipeline and process water/i`
- water: `/water management/i`
- foundations: `/plant earthworks and foundations/i`
- crusher: `/crushing circuit/i`
- millInstall: `/mill installation/i`
- steelPiping: `/structural steel, tanks and piping/i`
- electrical: `/electrical and instrumentation/i`
- mechCompletion: `/^mechanical completion/i`
- dryComm: `/dry commissioning/i`
- wetComm: `/wet commissioning/i`
- firstOre: `/first ore/i`
- rampUp: `/ramp-up/i`
- commercial: `/commercial production/i`

### Sequences (before, then after)

- permits then approval
- clearing then haulRoad
- clearing then foundations
- haulRoad then preStrip
- fleetProcurement then preStrip
- preStrip then stockpile
- tailingsReview then tsf
- foundations then millInstall
- millProcurement then millInstall
- foundations then steelPiping
- steelPiping then mechCompletion
- electrical then mechCompletion
- mechCompletion then dryComm
- dryComm then wetComm
- water then wetComm
- wetComm then firstOre
- stockpile then firstOre
- tsf then firstOre
- tailingsPipeline then firstOre
- firstOre then rampUp
- rampUp then commercial

### Milestones (zero duration)

permits, approval, mechCompletion, firstOre, commercial

### Resources

- Heavy lift crane (equipment), exclusive: one place at a time
- Mining fleet (equipment)

### Planner shorthand

- `/\bROM\b/i` means stockpile: run-of-mine ore is the ore stockpiled ahead of the crusher
- `/\bTSF\b/i` means tsf: tailings storage facility; its starter embankment must be ready before wet commissioning
- `/\bpre-?strip\b/i` means preStrip: overburden is removed to expose the first ore
- `/\bfirst ore\b|\bfirst concentrate\b/i` means firstOre: first ore through the crusher marks the start of commissioning with feed
- `/\bnameplate\b/i` means rampUp: nameplate capacity is the design throughput reached at the end of ramp-up

## DCMA profile

- criticalDensityMax: 0.5
- highFloatDays: 120
- note: pack heuristic, adjusted from DCMA default: a mine is a set of parallel streams (pit, plant, tailings, power) that join at wet commissioning, so only the longest stream is critical; pre-production and infrastructure streams are expected to carry months of float

## KPIs

- SPI
- plant mechanical completion percentage
- tonnes pre-stripped
- ramp-up percentage of nameplate
