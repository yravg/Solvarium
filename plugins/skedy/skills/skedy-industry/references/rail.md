<!-- Generated from app/src/agent/industry by build-skedy-plugin.mjs; do not edit -->

# Rail (track, signalling, overhead line, systems) (rail)

A rail planner sequences design, civil works, permanent way, overhead line and signalling around possession windows, then proves the railway safe through static and dynamic testing and an authorisation case. The critical path is usually the longest possession chain or the signalling commissioning chain, not the earthworks.

## Calendar and cadence

- Calendar: 7 days a week, 8 h a day. the 7-day grid reflects the availability of the railway, not an office week; track and overhead line work is carried by extended blockades plus weekend and night possessions, and each duration is the elapsed window including possession booking, not shifts of work
- Update cadence: weekly
- Detected by: `/\b(rail|railway|rail line|track renewal|resignalling|signalling|overhead line|\bole\b|metro|tram|possession|blockade)\b/i`

## Contracts

- nec4-ecc-a: NEC4 Engineering and Construction Contract, Option A (priced contract with activity schedule)
- nec4-ecc-c: NEC4 Engineering and Construction Contract, Option C (target contract with activity schedule)
- fidic-yellow-2017: FIDIC Yellow Book 2017 (plant and design-build, contractor designs)

## Standards

- AACE RP 29R-03 - Forensic Schedule Analysis: Choose and name the delay-analysis method (as-planned vs as-built, windows, time impact) and keep the update files that method needs.
- AACE RP 49R-06 - Identifying the Critical Path: Agree what "critical" means (longest path, total float) before reporting it.
- DCMA 14-Point Assessment - Schedule quality assessment: Run the 14 checks (missing logic, leads, lags, relationship types, hard constraints, high float, negative float, high duration, invalid dates, resources, missed tasks, critical path test, CPLI, BEI) on every update.
- EN 50126 - Railway applications: the specification and demonstration of reliability, availability, maintainability and safety (RAMS): Plan the RAMS lifecycle and the demonstration evidence that feeds the authorisation to place into service.
- EN 50129 - Railway applications: communication, signalling and processing systems, safety related electronic systems for signalling: Plan the safety case for signalling and interlocking equipment, which must be approved before dynamic testing and authorisation.
- EN 50128 - Railway applications: software for railway control and protection systems: Plan software assurance and the interlocking data checks that precede signalling testing.

## Scopes

- track-renewal: Track renewal in possessions. WBS: Design and approvals, Procurement, Civil works, Permanent way, Project milestones. Milestones: Track ready for testing, Entry into service
- resignalling: Resignalling, overhead line and commissioning. WBS: Design and approvals, Procurement, Overhead line, Signalling, Testing and commissioning, Project milestones. Milestones: Entry into service

## What a planner expects

### Concepts (activity names the review looks for)

- ntp: `/notice to proceed/i`
- design: `/scheme design/i`
- possession: `/possession strategy|isolation plan/i`
- earthworks: `/earthwork|drainage/i`
- trackbed: `/trackbed/i`
- bridge: `/underbridge/i`
- procurement: `/procurement/i`
- trackLaying: `/ballast and track laying/i`
- points: `/points and crossings/i`
- tamping: `/tamping and alignment/i`
- oleMast: `/overhead line masts/i`
- oleWiring: `/overhead line wiring/i`
- oleEnergisation: `/overhead line energisation/i`
- sigDesign: `/signalling design|interlocking data/i`
- sigCables: `/signalling cable routes/i`
- sigEquipment: `/signalling equipment installation/i`
- sigPower: `/signalling power supply/i`
- sigTest: `/signalling static testing/i`
- cutover: `/commissioning cutover/i`
- trackReady: `/track ready for testing/i`
- testing: `/dynamic testing|trial running/i`
- authorisation: `/safety verification|authoris/i`
- handover: `/entry into service|handover/i`

### Sequences (before, then after)

- possession then trackLaying
- earthworks then trackbed
- trackbed then trackLaying
- bridge then trackLaying
- trackLaying then points
- points then tamping
- tamping then oleWiring
- tamping then trackReady
- oleMast then oleWiring
- oleWiring then oleEnergisation
- sigDesign then sigEquipment
- sigCables then sigEquipment
- points then sigEquipment
- sigEquipment then sigTest
- sigTest then cutover
- cutover then testing
- trackReady then testing
- oleEnergisation then testing
- testing then authorisation
- authorisation then handover

### Milestones (zero duration)

ntp, trackReady, handover

### Resources

- Track possession (window), exclusive: one place at a time
- Tamping machine (equipment), exclusive: one place at a time

### Planner shorthand

- `/\bblockade\b/i` means possession: a blockade is a long, continuous possession
- `/\bhandback\b/i` means handover: handing the line back to the operator after a possession or on completion
- `/\bEIS\b|entry into service/i` means handover: EIS is the date the railway carries passengers
- `/\bT&C\b|testing and commissioning/i` means testing: dynamic testing and trial running before authorisation
- `/\bOLE\b/i` means oleWiring: OLE is the overhead line equipment

## DCMA profile

- highFloatDays: 60
- note: pack heuristic, adjusted from DCMA default: off-path civil works such as the underbridge refurbishment can carry months of float before they threaten the possession sequence; critical density on a possession programme is read against the 0.5 default

## KPIs

- SPI
- possession utilisation
- track geometry quality on handback
