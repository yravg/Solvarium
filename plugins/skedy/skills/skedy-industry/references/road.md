<!-- Generated from app/src/agent/industry by build-skedy-plugin.mjs; do not edit -->

# Roads and highways (earthworks, drainage, pavement, furniture) (road)

A planner schedules a linear job by sections and crews: clearing, earthworks and drainage, then pavement layers in order, with traffic management stages in between. The critical path is often a utility diversion or a drainage run, then the pavement layers section by section with one crew, then the paving crew.

## Calendar and cadence

- Calendar: 6 days a week, 10 h a day. Civil spreads commonly work six days; weather days are an allowance, not a calendar change. Check the contract for the working week.
- Update cadence: weekly
- Detected by: `/\b(roads?|highways?|pavements?|asphalt|sub-?base|carriageway|earthworks|kerbs?|embankments?|culverts?|traffic management|guardrail|road markings)\b/i`

## Contracts

- fidic-red-2017: FIDIC Red Book 2017 (construction, employer designs)
- unit-rate: Unit rate / bill of quantities
- nec4-ecc-b: NEC4 Engineering and Construction Contract, Option B (priced contract with bill of quantities)
- nec4-ecc-c: NEC4 Engineering and Construction Contract, Option C (target contract with activity schedule)
- fidic-red-1999: FIDIC Red Book 1999 (construction, employer designs)

## Standards

- Owner's highway specification (placeholder) - Placeholder for the client's own specification for highway works; it is not a published code: Take the hold points, test frequencies and curing or compaction periods from the owner's specification; they set minimum durations between layers.
- AACE RP 37R-06 - Schedule Levels of Detail As Applied in Engineering, Procurement and Construction: Pick the schedule level (summary to detailed) that matches who reads the schedule and what it is for.
- AACE RP 49R-06 - Identifying the Critical Path: Agree what "critical" means (longest path, total float) before reporting it.
- AACE RP 52R-06 - Time Impact Analysis, As Applied in Construction: Insert a delay event into the accepted programme and measure the effect on completion before it is claimed.
- DCMA 14-Point Assessment - Schedule quality assessment: Run the 14 checks (missing logic, leads, lags, relationship types, hard constraints, high float, negative float, high duration, invalid dates, resources, missed tasks, critical path test, CPLI, BEI) on every update.
- SCL Delay and Disruption Protocol (2nd edition, 2017) - Delay and Disruption Protocol: Keep the records and the programme versions the protocol asks for, so delay can be shown later.

## Scopes

- new-road: New road on a new alignment. WBS: Preliminaries, Earthworks and drainage, Pavement, Road furniture, Completion. Milestones: Start of works, Formation complete, Surfacing complete, Taking-over certificate
- widening-rehab: Widening and rehabilitation under traffic. WBS: Preliminaries, Traffic management, Earthworks and drainage, Pavement, Road furniture, Completion. Milestones: Start of works, Traffic switched to widened side, Surfacing complete, Taking-over certificate
- resurfacing: Resurfacing and maintenance. WBS: Traffic management, Milling and repair, Surfacing, Road markings. Milestones: Start of works, Surfacing complete, Reopening to traffic

## What a planner expects

### Concepts (activity names the review looks for)

- start: `/start of works/i`
- mixDesign: `/mix design/i`
- utilities: `/utility/i`
- tmSetup: `/traffic management stage 1/i`
- clearing: `/clearing/i`
- drainage: `/drainage and culverts/i`
- earthworks: `/earthworks/i`
- subBase: `/sub-?base/i`
- base: `/base course/i`
- binder: `/binder course/i`
- binderWidened: `/binder course, widened side/i`
- tmSwitch: `/traffic switch|stage 2/i`
- rehab: `/rehabilitation/i`
- binderExisting: `/binder course, existing side/i`
- wearing: `/wearing course/i`
- shoulders: `/shoulders/i`
- guardrail: `/guardrail/i`
- markings: `/road markings/i`
- testing: `/pavement testing/i`
- tmEnd: `/traffic management stage 3/i`
- takeOver: `/taking-over/i`

### Sequences (before, then after)

- mixDesign then binder
- tmSetup then clearing
- clearing then earthworks
- earthworks then subBase
- drainage then subBase
- subBase then base
- base then binderWidened
- binderWidened then tmSwitch
- tmSwitch then rehab
- rehab then binderExisting
- binderWidened then wearing
- binderExisting then wearing
- wearing then shoulders
- shoulders then guardrail
- wearing then markings
- markings then testing
- testing then tmEnd
- tmEnd then takeOver

### Milestones (zero duration)

start, takeOver

### Resources

- Earthworks spread (equipment), exclusive: one place at a time
- Asphalt paving crew (equipment), exclusive: one place at a time
- Compaction and grading crew (labour)

### Planner shorthand

- `/\bsubgrade\b|\bformation\b/i` means earthworks: the prepared ground the pavement sits on
- `/\bcapping\b/i` means earthworks: a layer on weak subgrade, part of earthworks for programming
- `/\bsub-?base\b/i` means subBase: first unbound pavement layer on the subgrade
- `/\bbase\b/i` means base: unbound or bound base course under the asphalt
- `/\bbinder\b|\bbasecourse\b/i` means binder: lower asphalt layer
- `/\bwearing\b|\bsurfacing\b|\bsurface course\b/i` means wearing: top asphalt layer
- `/\btm\b|\btraffic management\b/i` means tmSetup: traffic management stages; each stage change is a milestone
- `/\btoc\b|\btaking over\b/i` means takeOver: taking-over certificate

## DCMA profile

- highFloatDays: 60
- note: High-float limit adjusted from 44 wd to 60 wd: utility diversions and material approvals run beside the main chain and carry long float; sections worked in sequence by one crew are not parallel.

## KPIs

- SPI
- metres of pavement layer per day
- asphalt tonnes per day
- traffic management days
