<!-- Generated from app/src/agent/industry by build-skedy-plugin.mjs; do not edit -->

# Offshore oil and gas (EPCI, hook-up and commissioning, decommissioning and reuse) (offshore-oil-gas)

A planner schedules fabrication yards, a marine spread (heavy lift vessel, barges, dive support, pipelay) and offshore hook-up. The critical path usually runs through topside fabrication, the weather-restricted installation window and commissioning.

## Calendar and cadence

- Calendar: 7 days a week, 24 h a day. The marine spread works every day, round the clock on two 12 h shifts; yard and engineering calendars differ, a known gap since the engine holds one calendar per project.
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
- DCMA 14-Point Assessment - Schedule quality assessment: Run the 14 checks (missing logic, leads, lags, relationship types, hard constraints, high float, negative float, high duration, invalid dates, resources, missed tasks, critical path test, CPLI, BEI) on every update.

## Scopes

- epci-new: New platform (EPCI). WBS: Engineering, Procurement and fabrication, Marine spread, Transportation, Installation, Pipeline and tie-in, Hook-up and commissioning, Project milestones. Milestones: Notice to proceed, Topside installed, Mechanical completion, Ready for start-up, Handover to operations
- hookup-commissioning: Hook-up and commissioning. WBS: Hook-up, Pre-commissioning, Commissioning, Start-up. Milestones: Mechanical completion, Ready for start-up, First oil
- decommissioning: Decommissioning and platform reuse. WBS: Engineering and approvals, Well plug and abandonment, Topside removal, Jacket removal, Transport and disposal or reuse. Milestones: Cessation of production, Topside removed, Jacket removed, Site clearance verified

## What a planner expects

### Concepts (activity names the review looks for)

- ntp: `/notice to proceed|\bntp\b|contract award|effective date/i`
- tiEngineering: `/^(?!.*(warranty|\bmws\b)).*(transportation|\bt&i\b|marine operations?|installation|load-?out|sea-?fasten\w*).*(engineering|procedures?)/i`
- mws: `/marine warranty|warranty surveyor|\bmws\b/i`
- jacketFab: `/^(?!.*(topside|spool|coating|pipe)).*(fabricat|prefab)/i`
- topsideFab: `/^(?!.*(load-?out|sea-?fasten|tow|transport|transit|mobili|install|hook)).*(topside|deck module|module).*(fabricat|prefab|integration)|^(?!.*(load-?out|sea-?fasten|tow|transport|transit|mobili|install)).*(fabricat|prefab).*topside/i`
- jacketTow: `/^(?!.*(mobili|install|upend|set-?down|engineering|topside)).*(jacket.*(\btow(ing)?\b|transport\w*|transit|sail-?away)|(\btow(ing)?\b|transport\w*|transit|sail-?away).*jacket)/i`
- topsideTow: `/^(?!.*(mobili|install|lift|set-?down|engineering|jacket)).*(topside.*(\btow(ing)?\b|transport\w*|transit|sail-?away)|(\btow(ing)?\b|transport\w*|transit|sail-?away).*topside)/i`
- jacketInstall: `/^(?!.*(tow|transport|transit|mobili|fabricat|prefab|engineering|pil(e|ing)|topside)).*jacket.*(upend|set-?down|install|launch)/i`
- piling: `/pile installation|piling|pile driving|grouting/i`
- topsideInstall: `/^(?!.*(installed|tow|transport|transit|mobili|engineering|hook|fabricat|load-?out)).*topside.*(lift|set-?down|install)/i`
- pipelay: `/^(?!.*(mobili|procure|coating)).*(pipeline lay|pipe ?lay|pipeline installation)/i`
- tieIn: `/^(?!.*(fabricat|prefab|procure)).*(tie-?in|metrology)/i`
- hydrotest: `/hydro-?test|flooding|pigging/i`
- hookUp: `/hook-?up/i`
- commissioning: `/commi?ss?ion|pre-?comm\b/i`
- topsideInstalled: `/(topside|platform|deck) installed|installation complete/i`
- rfsu: `/^(?!.*handover).*(ready for (start-?up|operations?|production)|\brfsu\b|\brfo\b|first (oil|gas))/i`
- mechanicalCompletion: `/mechanical completion/i`
- handover: `/hand-?over|mechanical completion|final acceptance|punch ?list|taking-over/i`
- procurement: `/procure|\bmto\b|material take-?off/i`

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
- hookUp then mechanicalCompletion
- hydrotest then mechanicalCompletion
- mechanicalCompletion then commissioning
- commissioning then rfsu
- hydrotest then rfsu

### Milestones (zero duration)

ntp, topsideInstalled, mechanicalCompletion, rfsu, handover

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
- `/\bmc\b/i` means mechanicalCompletion: mechanical completion
- `/\bmto\b|material take-?off/i` means procurement: material take-off, the quantity list procurement orders from
- `/\bwps\b|\bpqr\b|welding procedure/i` means jacketFab: welding procedure specification / qualification record, approved before structural welding
- `/\bboat landing\b|\bgangway\b/i` means jacketInstall: jacket appurtenances installed with or after the jacket
- `/\bsurvey\b/i` means jacketInstall: pre-installation and as-built surveys bracket the marine work
- `/\bprefab\b/i` means jacketFab: prefabrication in the yard
- `/\bload-?out\b|\bsea-?fasten\w*/i` means jacketTow: load-out and seafastening immediately precede the tow or transit
- `/\bpunch ?list\b/i` means handover: defects list worked off before mechanical completion or handover
- `/\brfsu\b/i` means rfsu: ready for start-up
- `/\bfirst oil\b/i` means rfsu: first production follows ready for start-up by the start-up duration

## DCMA profile

- criticalDensityMax: 0.6
- longDurationDays: 90
- note: Fabrication, procurement and commissioning packages are single long activities by nature; vessel work stays short. Judge long-duration findings by the yard activities only. Long-duration limit adjusted from 44 wd to 90 wd. A campaign on one vessel spread is a serial chain: up to 60% of the open work is critical.

## KPIs

- SPI
- fabrication percent complete
- weather standby days
- vessel days against plan
