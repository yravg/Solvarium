<!-- Generated from app/src/agent/industry by build-skedy-plugin.mjs; do not edit -->

# Offshore oil and gas (EPCI, hook-up and commissioning, decommissioning and reuse) (offshore-oil-gas)

A planner schedules fabrication yards, a marine spread (heavy lift vessel, barges, dive support, pipelay) and offshore hook-up. The critical path usually runs through topside fabrication, the weather-restricted installation window and commissioning.

## Calendar and cadence

- Calendar: 7 days a week, 12 h a day. The marine spread works every day on 12 h shifts; yard and engineering calendars differ, a known gap since the engine holds one calendar per project.
- Update cadence: weekly
- Detected by: `/\b(offshore|jacket|topsides?|platform|heavy lift|hlv|dsv|pipelay|epci|fpso|subsea|first oil|hook-?up|wellhead)\b/gi`

## Contracts

- epci-lstk: EPCI lump sum for offshore (engineering, procurement, construction, installation)
- marine-charter: Marine time charter (for example BIMCO SUPPLYTIME for support vessels)
- fidic-silver-2017: FIDIC Silver Book 2017 (EPC / turnkey)
- reimbursable: Cost reimbursable
- nec4-ecc-c: NEC4 Engineering and Construction Contract, Option C (target contract with activity schedule)

## Standards

- DNV-ST-N001 - Marine operations and marine warranty: Plan weather-restricted operations: an operation reference period, a forecast limit lowered by an alpha factor, and the marine warranty surveyor's approval of procedures before the operation.
- ISO 19901-6 - Marine operations: Reference for the design basis of offshore marine operations such as load-out, transport and installation.
- ISO 19902 - Fixed steel offshore structures: Reference for the jacket and pile design and for the installation loads that drive the sequence.
- API RP 2A-WSD - Fixed offshore platforms (working stress design): Reference for planning, designing and constructing fixed offshore platforms.
- ISO 19008 - Standard cost coding system for oil and gas: Code activities and costs so the schedule maps to the cost breakdown.
- NORSOK Z-014 - Standard cost coding system (SCCS): Code activities and costs to the standard breakdown for estimating and reporting.
- AACE RP 29R-03 - Forensic Schedule Analysis: Choose and name the delay-analysis method (as-planned vs as-built, windows, time impact) and keep the update files that method needs.
- AACE RP 52R-06 - Time Impact Analysis, As Applied in Construction: Insert a delay event into the accepted programme and measure the effect on completion before it is claimed.
- DCMA 14-Point Assessment - Schedule quality assessment: Run the 14 checks (logic, leads, lags, constraints, float, duration, resources, missed tasks, critical path test, CPLI, BEI) on every update.

## Scopes

- epci-new: New platform (EPCI). WBS: Engineering, Procurement and fabrication, Marine spread, Transportation, Installation, Pipeline and tie-in, Hook-up and commissioning, Project milestones. Milestones: Notice to proceed, Topside installed, Ready for start-up, Mechanical completion and handover
- hookup-commissioning: Hook-up and commissioning. WBS: Hook-up, Pre-commissioning, Commissioning, Start-up. Milestones: Mechanical completion, Ready for start-up, First oil
- decommissioning: Decommissioning and platform reuse. WBS: Engineering and approvals, Well plug and abandonment, Topside removal, Jacket removal, Transport and disposal or reuse. Milestones: Cessation of production, Topside removed, Jacket removed, Site clearance verified

## What a planner expects

### Concepts (activity names the review looks for)

- ntp: `/notice to proceed|\bntp\b/i`
- tiEngineering: `/transportation and installation engineering/i`
- mws: `/marine warranty|\bmws\b/i`
- jacketFab: `/^(?!.*(topside|spool|coating)).*fabrication/i`
- topsideFab: `/topside.*fabrication/i`
- jacketTow: `/^(?!.*mobili[sz]).*\btow\b.*jacket/i`
- topsideTow: `/^(?!.*mobili[sz]).*\btow\b.*topside/i`
- jacketInstall: `/jacket.*(upend|set-?down)/i`
- piling: `/pile installation|piling/i`
- topsideInstall: `/topside.*(lift|set-?down)/i`
- pipelay: `/^(?!.*mobili[sz]).*(pipeline lay|pipelay)/i`
- tieIn: `/^(?!.*fabricat).*tie-?in/i`
- hydrotest: `/hydrotest/i`
- hookUp: `/hook-?up/i`
- commissioning: `/commissioning/i`
- topsideInstalled: `/topside installed/i`
- rfsu: `/ready for start-?up|\brfsu\b/i`
- handover: `/handover|mechanical completion/i`

### Sequences (before, then after)

- tiEngineering then mws
- mws then jacketInstall
- jacketFab then jacketTow
- jacketTow then jacketInstall
- jacketInstall then piling
- piling then topsideInstall
- topsideFab then topsideTow
- topsideTow then topsideInstall
- pipelay then tieIn
- tieIn then hydrotest
- topsideInstall then hookUp
- hookUp then commissioning
- hydrotest then rfsu

### Milestones (zero duration)

ntp, topsideInstalled, rfsu, handover

### Resources

- HLV (equipment), exclusive: one place at a time
- Pipelay barge (equipment), exclusive: one place at a time
- DSV (equipment), exclusive: one place at a time
- Cargo barge (equipment)

### Planner shorthand

- `/\bhlv\b/i` means jacketInstall: heavy lift vessel, the crane vessel for jacket and topside lifts
- `/\bdsv\b/i` means tieIn: dive support vessel, used for tie-in, hydrotest and survey
- `/\bwow\b/i` means topsideInstall: waiting on weather, a standby allowance on a weather-restricted marine operation
- `/\bmob\b|\bdemob\b/i` means jacketTow: mobilise / demobilise a vessel; each campaign needs both
- `/\bsail-?away\b/i` means jacketTow: the departure of a structure from the yard on a barge or under tow
- `/\bmc\b/i` means handover: mechanical completion
- `/\brfsu\b/i` means rfsu: ready for start-up
- `/\bfirst oil\b/i` means rfsu: first production follows ready for start-up by the start-up duration

## DCMA profile

- longDurationDays: 90
- note: Fabrication, procurement and commissioning packages are single long activities by nature; vessel work stays short. Judge long-duration findings by the yard activities only.

## KPIs

- SPI
- fabrication percent complete
- weather standby days
- vessel days against plan
