<!-- Generated from app/src/agent/industry by build-skedy-plugin.mjs; do not edit -->

# Data centres (shell and core, MEP, commissioning) (data-centre)

A data centre planner is driven by long-lead generators, switchgear and chillers and the utility power connection, builds the shell and core around them, and then runs the fixed chain of commissioning levels to an integrated systems test and ready for service. Data centres are usually let as design and build (FIDIC Yellow Book form first). The permanent power date is the usual make-or-break milestone.

## Calendar and cadence

- Calendar: 6 days a week, 10 h a day. construction runs six days of ten-hour shifts; commissioning levels 4 and 5 run extended hours with load banks and can run through weekends when the permanent power is on
- Update cadence: weekly
- Detected by: `/\b(data cent(re|er)|datacent(re|er)|hyperscale|colocation|server hall|data hall|ups|pue|integrated systems test|tier iii|tier iv)\b/i`

## Contracts

- fidic-yellow-2017: FIDIC Yellow Book 2017 (plant and design-build, contractor designs)
- aia-a201-2017: AIA A201-2017 (US general conditions)
- nec4-ecc-c: NEC4 Engineering and Construction Contract, Option C (target contract with activity schedule)

## Standards

- AACE RP 29R-03 - Forensic Schedule Analysis: Choose and name the delay-analysis method (as-planned vs as-built, windows, time impact) and keep the update files that method needs.
- AACE RP 49R-06 - Identifying the Critical Path: Agree what "critical" means (longest path, total float) before reporting it.
- DCMA 14-Point Assessment - Schedule quality assessment: Run the 14 checks (missing logic, leads, lags, relationship types, hard constraints, high float, negative float, high duration, invalid dates, resources, missed tasks, critical path test, CPLI, BEI) on every update.
- Uptime Institute Tier Standard - Tier Standard: Topology (data centre infrastructure): Plan the Tier certification demonstration alongside the integrated systems test; certification of the constructed facility is a separate engagement.
- ASHRAE Guideline 0 - The Commissioning Process: Plan the commissioning levels and their gates from design review through functional and integrated systems testing.
- ISO 19650 - Information management using building information modelling: Align the schedule with the information delivery plan and the model, so 4D links stay valid.

## Scopes

- new-build: New-build data centre hall. WBS: Design and permits, Procurement, Shell and core, Mechanical, electrical and plumbing, Commissioning. Milestones: Building watertight, Power on, Ready for service
- fit-out: Fit-out of a data hall in an existing building. WBS: Design and permits, Procurement, Mechanical, electrical and plumbing, Commissioning. Milestones: Power on, Ready for service

## What a planner expects

### Concepts (activity names the review looks for)

- ntp: `/notice to proceed/i`
- design: `/design development and permits/i`
- generatorProcurement: `/generator procurement/i`
- switchgearProcurement: `/switchgear and transformer procurement/i`
- chillerProcurement: `/chiller and cooling procurement/i`
- upsProcurement: `/ups and battery procurement/i`
- utility: `/utility power connection/i`
- piling: `/site works and piling/i`
- foundations: `/foundations and slab/i`
- frame: `/structural frame/i`
- envelope: `/roof and envelope/i`
- watertight: `/building watertight/i`
- generatorFat: `/generator factory acceptance/i`
- switchgearFat: `/switchgear and transformer factory acceptance/i`
- chillerFat: `/chiller factory acceptance/i`
- upsFat: `/ups and battery factory acceptance/i`
- level1: `/level 1/i`
- generatorInstall: `/generator installation/i`
- switchgearInstall: `/switchgear and transformer installation/i`
- coolingInstall: `/chiller and cooling pipework installation/i`
- upsInstall: `/ups and battery installation/i`
- busway: `/busway, containment and cabling/i`
- fire: `/fire detection and suppression/i`
- controls: `/bms and epms/i`
- hallFitOut: `/data hall fit-out/i`
- fibre: `/carrier fibre/i`
- level2Power: `/level 2 verification of the power chain/i`
- level2Cooling: `/level 2 verification of cooling/i`
- powerOn: `/power on/i`
- level3: `/level 3/i`
- level4: `/level 4/i`
- level5: `/level 5/i`
- tier: `/tier certification/i`
- ready: `/ready for service/i`

### Sequences (before, then after)

- piling then foundations
- foundations then frame
- frame then envelope
- envelope then watertight
- generatorFat then generatorInstall
- switchgearFat then switchgearInstall
- chillerFat then coolingInstall
- upsFat then upsInstall
- generatorInstall then level2Power
- switchgearInstall then level2Power
- upsInstall then level2Power
- busway then level2Power
- coolingInstall then level2Cooling
- fire then level2Cooling
- controls then level2Cooling
- level2Power then powerOn
- utility then powerOn
- powerOn then level3
- level3 then level4
- level2Cooling then level4
- hallFitOut then level4
- level4 then level5
- level5 then tier
- tier then ready
- fibre then ready

### Milestones (zero duration)

ntp, watertight, powerOn, ready

### Resources

- Tower crane (equipment), exclusive: one place at a time
- Mobile crane (equipment), exclusive: one place at a time
- Load bank set (equipment), exclusive: one place at a time

### Planner shorthand

- `/\bL1\b|level 1|\bFAT\b/i` means level1: level 1 is the factory acceptance test of generators, switchgear, UPS and chillers
- `/\bL2\b|level 2/i` means level2Power: level 2 verifies the delivered and installed equipment against design
- `/\bL3\b|level 3/i` means level3: level 3 is start-up and component functional testing once the supply is permanent
- `/\bL4\b|level 4/i` means level4: level 4 tests each system under load with load banks
- `/\bL5\b|\bIST\b|integrated systems test/i` means level5: level 5 is the integrated systems test with simulated failures
- `/\bRFS\b|ready for service/i` means ready: ready for service is the handover to the operator or tenant

## DCMA profile

- criticalDensityMax: 0.55
- highFloatDays: 90
- note: pack heuristic, adjusted from DCMA default: the procurement streams join at the factory test and the commissioning levels are one linear chain, so about half the activities drive; the shell, fire and controls work carry months of float

## KPIs

- SPI
- permanent power date
- commissioning level pass rate
- open punch items at ready for service
