# Handoff: Intelligent Scheduling (generator)

Roadmap: [docs/roadmap/intelligent-scheduling.md](../roadmap/intelligent-scheduling.md). Source PRD: rev B on the owner's Drive (PRD-Solvarium-Intelligent-Scheduling-revB.pdf). Clean-room: no BEXEL code, assets or text in the repo.

## Status

| Stage | State | Evidence |
|---|---|---|
| S1 generator core | done, on origin/main e973d982e (roadmap reuse split fc940c310; clean gate 275/275 + build) | app/src/analysis/gen/generate.js + units.js, test:gen (PRD acceptance 1-4, 8, duplicates, cycles, 5,000 leaves in 215 ms) |
| S2 BoQ scope and zone sets | open | - |
| S3 wizard window | open | - |
| S4 regeneration | open | - |
| S5 views and export codes | open | - |
| S6 IFC and period map | open | - |

## Open questions

The twelve owner questions are in the roadmap. None blocks S1.

## Known failures

None. Not yet generated (warned): links between level-1 groups, zone links that are not copy-to-children; Spider minutes output (units.toMinutes exists, no writer).

## Next step

Stopped for review after S1 (monitoring condition 4). Then S2: scope items from a BoQ (xlsx/csv through the io readers, saved column mapping) and zone sets from a location column with "Create relations" (FS chain), producing the generate() input. Test-first in test:gen with a synthetic BoQ.
