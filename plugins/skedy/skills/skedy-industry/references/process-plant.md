<!-- Generated from app/src/agent/industry by build-skedy-plugin.mjs; do not edit -->

# Process plants (EPC, oil and gas, chemicals) (process-plant)

A process plant planner runs engineering and long-lead procurement in parallel with civil works, then erection, piping, electrical and instrumentation, mechanical completion and pre-commissioning to ready for start-up. The compressor package and the piping completion chain usually decide the finish.

## Calendar and cadence

- Calendar: 6 days a week, 10 h a day. site construction runs six days of ten-hour shifts; commissioning moves to continuous shifts only for the start-up window
- Update cadence: monthly
- Detected by: `/\b(process plant|process unit|refinery|chemical plant|gas plant|gas processing|lng|compressor|pressure vessel|heat exchanger|pipe spool|hazop|pre-commissioning|ready for start-up)\b/i`

## Contracts

- epc-lstk: EPC lump sum turnkey
- fidic-silver-2017: FIDIC Silver Book 2017 (EPC / turnkey)
- reimbursable: Cost reimbursable

## Standards

- AACE RP 29R-03 - Forensic Schedule Analysis: Choose and name the delay-analysis method (as-planned vs as-built, windows, time impact) and keep the update files that method needs.
- AACE RP 49R-06 - Identifying the Critical Path: Agree what "critical" means (longest path, total float) before reporting it.
- DCMA 14-Point Assessment - Schedule quality assessment: Run the 14 checks (missing logic, leads, lags, relationship types, hard constraints, high float, negative float, high duration, invalid dates, resources, missed tasks, critical path test, CPLI, BEI) on every update.
- ASME B31.3 - Process piping: Plan piping examination, hydrotest and leak test as gates before pre-commissioning and shutdown reinstatement.

## Scopes

- greenfield-epc: Greenfield process unit EPC. WBS: Engineering, Procurement and fabrication, Civil and structural, Mechanical and piping, Electrical and instrumentation, Commissioning, Project milestones. Milestones: Mechanical completion, Ready for start-up, Provisional acceptance
- brownfield-tie-in: Brownfield tie-in and debottleneck. WBS: Engineering, Procurement and fabrication, Mechanical and piping, Commissioning, Project milestones. Milestones: Mechanical completion, Ready for start-up

## What a planner expects

### Concepts (activity names the review looks for)

- ntp: `/notice to proceed/i`
- engineering: `/basic engineering|hazop|detailed engineering/i`
- procurement: `/procurement/i`
- vesselFab: `/vessel and heat exchanger fabrication/i`
- spoolFab: `/pipe spool fabrication/i`
- civil: `/site preparation|piling|foundations and civil/i`
- structural: `/structural steel/i`
- vesselInstall: `/vessel and heat exchanger installation/i`
- compressorInstall: `/compressor package installation/i`
- piping: `/pipe spool installation/i`
- mechPiping: `/mechanical completion of piping/i`
- electricalInstall: `/electrical and instrumentation installation/i`
- loopChecking: `/loop checking/i`
- mechCompletion: `/mechanical completion$/i`
- preCommissioning: `/pre-commissioning/i`
- rfsu: `/ready for start-up/i`
- firstFeed: `/first feed/i`
- performance: `/performance test|reliability run/i`
- handover: `/provisional acceptance|handover/i`

### Sequences (before, then after)

- civil then structural
- structural then vesselInstall
- vesselFab then vesselInstall
- spoolFab then piping
- vesselInstall then mechCompletion
- compressorInstall then mechCompletion
- piping then mechCompletion
- mechPiping then mechCompletion
- electricalInstall then loopChecking
- mechCompletion then preCommissioning
- loopChecking then rfsu
- preCommissioning then rfsu
- rfsu then firstFeed
- firstFeed then performance
- performance then handover

### Milestones (zero duration)

ntp, mechCompletion, rfsu, handover

### Resources

- Heavy lift crane (equipment), exclusive: one place at a time

### Planner shorthand

- `/\bMC\b|mechanical completion/i` means mechCompletion: mechanical completion closes construction and opens pre-commissioning
- `/\bRFSU\b|ready for start-up/i` means rfsu: ready for start-up is the handover from commissioning to operations
- `/\bpre-?comm\b/i` means preCommissioning: flushing, hydrotest, drying and system checks before first feed
- `/\bfirst feed\b/i` means firstFeed: first hydrocarbon or process feed into the unit
- `/\blong[- ]lead\b/i` means procurement: long-lead items such as compressors and vessels drive early engineering

## DCMA profile

- criticalDensityMax: 0.6
- note: engineering, procurement and one erection and commissioning chain make a largely linear programme, so a principal planner expects over half the activities driving; early procurement and electrical works are allowed high float

## KPIs

- SPI
- mechanical completion date
- punch list close-out rate
