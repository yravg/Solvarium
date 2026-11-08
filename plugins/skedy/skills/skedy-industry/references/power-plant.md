<!-- Generated from app/src/agent/industry by build-skedy-plugin.mjs; do not edit -->

# Power plants (combined-cycle gas turbine) (power-plant)

A power plant planner runs engineering, long-lead procurement, civil works, mechanical erection, electrical and instrumentation, then cold commissioning, first fire, synchronisation and the reliability run to commercial operation. The gas turbine and HRSG supply chain usually fixes the dates, and the testing sequence fixes the finish.

## Calendar and cadence

- Calendar: 6 days a week, 10 h a day. power plant construction runs six days of ten-hour shifts; night work is reserved for critical lifts and for commissioning once the plant is energised
- Update cadence: monthly
- Detected by: `/\b(power plant|power station|ccgt|combined[- ]cycle|gas turbine|steam turbine|hrsg|synchronisation|synchronization)\b/i`

## Contracts

- epc-lstk: EPC lump sum turnkey
- fidic-silver-2017: FIDIC Silver Book 2017 (EPC / turnkey)
- fidic-yellow-2017: FIDIC Yellow Book 2017 (plant and design-build, contractor designs)

## Standards

- AACE RP 29R-03 - Forensic Schedule Analysis: Choose and name the delay-analysis method (as-planned vs as-built, windows, time impact) and keep the update files that method needs.
- AACE RP 49R-06 - Identifying the Critical Path: Agree what "critical" means (longest path, total float) before reporting it.
- DCMA 14-Point Assessment - Schedule quality assessment: Run the 14 checks (missing logic, leads, lags, relationship types, hard constraints, high float, negative float, high duration, invalid dates, resources, missed tasks, critical path test, CPLI, BEI) on every update.
- ASME B31.1 - Power piping: Plan pressure test and inspection of power and boiler external piping as gates inside the mechanical completion dossier.

## Scopes

- ccgt: Combined-cycle gas turbine plant. WBS: Engineering, Procurement, Civil works, Mechanical erection, Electrical and instrumentation, Commissioning, Project milestones. Milestones: Mechanical completion, First fire, Commercial operation date
- open-cycle: Open-cycle gas turbine addition. WBS: Engineering, Procurement, Civil works, Mechanical erection, Commissioning, Project milestones. Milestones: First fire, Commercial operation date

## What a planner expects

### Concepts (activity names the review looks for)

- ntp: `/notice to proceed/i`
- engineering: `/detailed design|supplier engineering/i`
- procurement: `/procurement/i`
- gtProcurement: `/gas turbine and generator procurement/i`
- hrsgProcurement: `/hrsg procurement/i`
- stProcurement: `/steam turbine and condenser procurement/i`
- civil: `/site preparation|piling|foundations and civil|intake works/i`
- stFoundation: `/steam turbine pedestal/i`
- gtErection: `/gas turbine and generator erection/i`
- hrsgErection: `/hrsg erection/i`
- stErection: `/steam turbine and condenser erection/i`
- bopErection: `/balance of plant/i`
- pressureTest: `/pressure testing/i`
- electricalInstall: `/electrical and control system installation/i`
- loopChecking: `/instrumentation and loop checking/i`
- gasSupply: `/gas supply connection/i`
- gridConnection: `/grid connection works/i`
- mechCompletion: `/mechanical completion/i`
- coldCommissioning: `/cold commissioning|flushing/i`
- firstFire: `/first fire/i`
- openSync: `/open-cycle gas turbine synchronisation/i`
- steamBlow: `/steam blow/i`
- synchronisation: `/combined-cycle synchronisation/i`
- reliabilityRun: `/reliability run|performance test/i`
- cod: `/commercial operation/i`

### Sequences (before, then after)

- civil then gtErection
- gtProcurement then gtErection
- civil then hrsgErection
- hrsgProcurement then hrsgErection
- stProcurement then stErection
- stFoundation then stErection
- bopErection then pressureTest
- pressureTest then mechCompletion
- gtErection then mechCompletion
- stErection then mechCompletion
- electricalInstall then loopChecking
- loopChecking then mechCompletion
- mechCompletion then coldCommissioning
- coldCommissioning then firstFire
- gasSupply then firstFire
- gridConnection then firstFire
- firstFire then openSync
- openSync then steamBlow
- steamBlow then synchronisation
- synchronisation then reliabilityRun
- reliabilityRun then cod

### Milestones (zero duration)

ntp, mechCompletion, cod

### Resources

- Heavy lift crane (equipment), exclusive: one place at a time
- Commissioning team (labour)

### Planner shorthand

- `/\bfirst fire\b/i` means firstFire: first ignition of the gas turbine, the start of hot commissioning
- `/\bsynchronis|\bsynchroniz/i` means synchronisation: the generator is paralleled with the grid
- `/\bCOD\b/i` means cod: commercial operation date, after the reliability run
- `/\bMC\b|mechanical completion/i` means mechCompletion: mechanical completion closes erection and opens commissioning
- `/\bsteam blow\b/i` means steamBlow: steam blow cleans the steam lines before synchronisation

## DCMA profile

- criticalDensityMax: 0.65
- highFloatDays: 60
- note: pack heuristic, adjusted from DCMA default: erection and commissioning form one linear chain, so a principal planner expects well over half the activities driving; switchgear and electrical installation are deliberately early and carry two to three months of float before they threaten the sequence

## KPIs

- SPI
- first fire date
- equivalent forced outage rate at COD
