<!-- Generated from app/src/agent/industry by build-skedy-plugin.mjs; do not edit -->

# Buildings (residential, commercial, high-rise) (building)

A planner schedules substructure, the repeating frame cycle, the envelope, services and finishes by zone, then testing and handover. The critical path usually runs through the foundations and frame cycle, then the long-lead envelope, lifts and commissioning.

## Calendar and cadence

- Calendar: 5 days a week, 8 h a day. Building sites in many regions work five days; check the contract and local rules, many sites add Saturdays.
- Update cadence: monthly
- Detected by: `/\b(building|tower|apartments?|office block|high-rise|storeys?|storey|floors?|facade|façade|curtain wall|fit-?out|basement|residential|mixed-use)\b/i`

## Contracts

- jct-sbc-2016: JCT Standard Building Contract 2016
- nec4-ecc-a: NEC4 Engineering and Construction Contract, Option A (priced contract with activity schedule)
- fidic-yellow-2017: FIDIC Yellow Book 2017 (plant and design-build, contractor designs)
- aia-a201-2017: AIA A201-2017 (US general conditions)
- fidic-red-2017: FIDIC Red Book 2017 (construction, employer designs)

## Standards

- CSI MasterFormat - Work results classification (divisions): Group building activities by work result and division so the schedule lines up with specifications and the schedule of values.
- Uniformat II (ASTM E1557) - Elements classification: Group early-stage activities by building element (substructure, shell, interiors, services).
- ISO 19650 - Information management using building information modelling: Align the schedule with the information delivery plan and the model, so 4D links stay valid.
- AACE RP 37R-06 - Schedule Levels of Detail As Applied in Engineering, Procurement and Construction: Pick the schedule level (summary to detailed) that matches who reads the schedule and what it is for.
- AACE RP 27R-03 - Schedule Classification System: Classify the schedule by maturity and purpose (estimate to as-built) so reviewers know what to expect from it.
- AACE RP 29R-03 - Forensic Schedule Analysis: Choose and name the delay-analysis method (as-planned vs as-built, windows, time impact) and keep the update files that method needs.
- DCMA 14-Point Assessment - Schedule quality assessment: Run the 14 checks (missing logic, leads, lags, relationship types, hard constraints, high float, negative float, high duration, invalid dates, resources, missed tasks, critical path test, CPLI, BEI) on every update.
- GAO-16-89G - Schedule Assessment Guide: Check the schedule against the guide's best practices (logic, resources, critical path, risk, control).
- SCL Delay and Disruption Protocol (2nd edition, 2017) - Delay and Disruption Protocol: Keep the records and the programme versions the protocol asks for, so delay can be shown later.

## Scopes

- new-build: New build. WBS: Preliminaries, Substructure, Superstructure, Envelope, Services and finishes, External works, Commissioning and completion. Milestones: Start on site, Topping out, Building watertight, Practical completion
- refurbishment: Refurbishment and fit-out. WBS: Strip-out, Structural alterations, Services, Finishes, Commissioning and completion. Milestones: Possession, Strip-out complete, Practical completion
- tenant-fit-out: Tenant fit-out (shell and core handed over). WBS: Design and approvals, Partitions and ceilings, Services, Finishes, Handover. Milestones: Access to floor, Fit-out complete, Handover

## What a planner expects

### Concepts (activity names the review looks for)

- start: `/start on site/i`
- piling: `/^(?!.*(cap|raft)).*piling/i`
- excavation: `/excavation/i`
- pileCaps: `/pile caps|raft slab/i`
- frame: `/\bframe\b|\bpav(imento)?s?\.?\s*\d+/i`
- toppedOut: `/topping out/i`
- curtainWall: `/^(?!.*procurement).*curtain wall/i`
- roofWaterproofing: `/roof waterproofing/i`
- watertight: `/watertight/i`
- liftInstall: `/lift installation/i`
- mepFirstFix: `/mep first fix/i`
- partitions: `/partitions/i`
- secondFix: `/second fix/i`
- floorFinish: `/floor finishes/i`
- mepTesting: `/mep testing/i`
- fireTest: `/fire and life-safety/i`
- snagging: `/snagging/i`
- occupancy: `/occupancy certificate/i`
- handover: `/practical completion|handover/i`

### Sequences (before, then after)

- piling then excavation
- excavation then pileCaps
- pileCaps then frame
- frame then roofWaterproofing
- frame then liftInstall
- curtainWall then watertight
- curtainWall then secondFix
- mepFirstFix then partitions
- partitions then secondFix
- secondFix then floorFinish
- mepTesting then fireTest
- fireTest then snagging
- snagging then occupancy

### Milestones (zero duration)

start, toppedOut, watertight, handover

### Resources

- Tower crane (equipment), exclusive: one place at a time
- Formwork crew (labour)
- Curtain wall installers (labour)

### Planner shorthand

- `/\bwatertight\b|\bweathertight\b/i` means watertight: envelope closed so ceilings and wet trades can start
- `/\btopped out\b|\btop out\b/i` means toppedOut: structure complete to the roof slab
- `/\bcore and shell\b|\bshell\b/i` means frame: structure and envelope without fit-out
- `/\bfirst fix\b/i` means mepFirstFix: concealed services installed before the walls and ceilings close
- `/\bsecond fix\b/i` means secondFix: visible fittings after closing
- `/\bpav(imento)?s?\.?\s*\d+|\blaje\b/i` means frame: Portuguese-origin floor words: pavimento (Pav 3 = level 3) and laje (slab)
- `/\balvenaria\b/i` means partitions: masonry walling
- `/\bestacas?\b/i` means piling: piles
- `/\bsnagging\b|\bpunch list\b/i` means snagging: defects list worked off before handover
- `/\bpc\b|\bpractical completion\b/i` means handover: the contract date the owner takes the building
- `/\bcof?o\b|\boccupancy\b/i` means occupancy: authority certificate to occupy

## DCMA profile

- longDurationDays: 150
- note: Long-duration limit adjusted from 44 wd to 150 wd. Procurement and approval packages (curtain wall, lifts) run 100 days or more by nature; judge the 44 day rule on site activities only.

## KPIs

- SPI
- floors per month
- frame cycle days per floor
- shop drawing approvals outstanding
