<!-- Generated from app/src/agent/industry by build-skedy-plugin.mjs; do not edit -->

# Bridges (piling, piers, abutments, deck, stressing, bearings, load test) (bridge)

A planner schedules a river crossing by support (piling, cap, shaft), the deck in parallel with the substructure, then the deck cycle and finishes. The critical path usually runs through the long precast girder cycle or the foundations, then the deck slab, curing and waterproofing.

## Calendar and cadence

- Calendar: 6 days a week, 10 h a day. Bridge sites usually work six days; river works also follow the low-water season, which no calendar shows. Concrete curing and strength gain are activities, not calendar days.
- Update cadence: monthly
- Detected by: `/\b(bridges?|viaducts?|piers?|abutments?|girders?|bearings?|pile caps?|segmental|deck|spans?|stressing|post-tensioning)\b/i`

## Contracts

- fidic-red-2017: FIDIC Red Book 2017 (construction, employer designs)
- fidic-yellow-2017: FIDIC Yellow Book 2017 (plant and design-build, contractor designs)
- nec4-ecc-a: NEC4 Engineering and Construction Contract, Option A (priced contract with activity schedule)
- unit-rate: Unit rate / bill of quantities

## Standards

- EN 1992 (Eurocode 2) - Design of concrete structures: General reference for concrete design; concrete strength gain before stressing or loading drives the sequence.
- EN 1993 (Eurocode 3) - Design of steel structures: General reference for steel design; erection sequence and temporary works follow the design assumptions.
- AASHTO LRFD Bridge Design Specifications - Bridge design (load and resistance factor design): General reference for bridge design in the AASHTO system; construction stages must match the design assumptions.
- AACE RP 52R-06 - Time Impact Analysis, As Applied in Construction: Insert a delay event into the accepted programme and measure the effect on completion before it is claimed.
- AACE RP 57R-09 - Integrated Cost and Schedule Risk Analysis using Monte Carlo Simulation of a CPM Model: Run a Monte Carlo on the logic-driven schedule with cost, to give confidence levels for date and cost.
- DCMA 14-Point Assessment - Schedule quality assessment: Run the 14 checks (logic, leads, lags, constraints, float, duration, resources, missed tasks, critical path test, CPLI, BEI) on every update.
- SCL Delay and Disruption Protocol (2nd edition, 2017) - Delay and Disruption Protocol: Keep the records and the programme versions the protocol asks for, so delay can be shown later.

## Scopes

- girder-bridge: Beam bridge with precast girders and in-situ deck. WBS: Preliminaries, Substructure, Superstructure, Finishes and completion. Milestones: Start of works, Substructure complete, Girders erected, Bridge handover
- segmental: Segmental box girder (balanced cantilever or span-by-span). WBS: Preliminaries, Substructure, Pier tables, Segment casting, Erection and stressing, Finishes and completion. Milestones: Pier tables complete, Segments cast, Superstructure continuous, Bridge handover
- launched: Incrementally launched or steel girder bridge. WBS: Preliminaries, Substructure, Launching yard, Launching, Finishes and completion. Milestones: Launching yard ready, Launching complete, Bridge handover

## What a planner expects

### Concepts (activity names the review looks for)

- start: `/start of works/i`
- tempWorks: `/temporary river works/i`
- piling: `/bored piling/i`
- pileCap: `/pile cap/i`
- supportStem: `/pier shaft|abutment wall/i`
- bearings: `/bearing installation/i`
- girderCasting: `/girder casting/i`
- stressing: `/post-tensioning/i`
- girderErection: `/girder erection/i`
- diaphragms: `/diaphragms/i`
- deckSlab: `/deck slab/i`
- deckConcrete: `/deck slab concreting/i`
- waterproofing: `/waterproofing/i`
- joints: `/expansion joint/i`
- surfacing: `/deck surfacing/i`
- approach: `/approach slab/i`
- loadTest: `/load test/i`
- handover: `/handover/i`

### Sequences (before, then after)

- tempWorks then piling
- piling then pileCap
- pileCap then supportStem
- supportStem then bearings
- bearings then girderErection
- girderCasting then stressing
- stressing then girderErection
- girderErection then diaphragms
- diaphragms then deckConcrete
- deckConcrete then waterproofing
- waterproofing then surfacing
- joints then surfacing
- surfacing then loadTest
- loadTest then handover

### Milestones (zero duration)

start, handover

### Resources

- Piling rig (equipment), exclusive: one place at a time
- Crawler crane (equipment), exclusive: one place at a time
- Girder launching gantry (equipment), exclusive: one place at a time

### Planner shorthand

- `/\bpt\b|\bstressing\b|\bpost-?tension/i` means stressing: prestressing the concrete once it reaches the transfer strength
- `/\bpier head\b|\bpier cap\b/i` means supportStem: the top of the pier that carries the bearings
- `/\bcast-?in-?situ\b|\bin-?situ deck\b/i` means deckSlab: the deck slab cast on the erected girders
- `/\bexpansion joint\b|\bjoints?\b/i` means joints: movement joint at the deck ends
- `/\bload test\b|\bproof load\b/i` means loadTest: static load test before opening
- `/\bcofferdam\b|\bworking platform\b/i` means tempWorks: temporary works for work in the river

## DCMA profile

- longDurationDays: 90
- note: Girder casting and bearing procurement are single long activities by nature; the sub-44 day rule fits the substructure cycle, not the precast yard.

## KPIs

- SPI
- girders cast
- piles complete
- concrete cubes passed
