# Handoff: Intelligent Scheduling (generator)

Roadmap: [docs/roadmap/intelligent-scheduling.md](../roadmap/intelligent-scheduling.md). Source PRD: rev B on the owner's Drive (PRD-Solvarium-Intelligent-Scheduling-revB.pdf). Clean-room: no BEXEL code, assets or text in the repo.

## Status

| Stage | State | Evidence |
|---|---|---|
| S1 generator core | in progress | - |
| S2 BoQ scope and zone sets | open | - |
| S3 wizard window | open | - |
| S4 regeneration | open | - |
| S5 views and export codes | open | - |
| S6 IFC and period map | open | - |

## Open questions

The twelve owner questions are in the roadmap. None blocks S1.

## Known failures

None yet.

## Next step

S1: write `app/scripts/test-gen.mjs` with PRD acceptance tests 1-4 and 8 (failing), then `app/src/analysis/gen/` until it passes, register `test:gen` (package.json, scripts/ci-suites.mjs, .github/workflows/test.yml).
