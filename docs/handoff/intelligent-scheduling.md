# Handoff: Intelligent Scheduling (generator)

Roadmap: [docs/roadmap/intelligent-scheduling.md](../roadmap/intelligent-scheduling.md). Source PRD: rev B on the owner's Drive (PRD-Solvarium-Intelligent-Scheduling-revB.pdf). Clean-room: no BEXEL code, assets or text in the repo.

## Status

| Stage | State | Evidence |
|---|---|---|
| S1 generator core | done, on origin/main e973d982e (roadmap reuse split fc940c310; clean gate 275/275 + build) | app/src/analysis/gen/generate.js + units.js, test:gen (PRD acceptance 1-4, 8, duplicates, cycles, 5,000 leaves in 215 ms) |
| S2 BoQ scope and zone sets | done, stopped for review | logic d7294df05 (gen/boq.js, test:gen S2), board 0c9a93f6f (docs/design/is-canvas, https://claude.ai/artifact/Y5KMJDHjCc7iRV22QBVKZK), window F186 1fc464b3f (test-f186-ui light + dark, 1024 px) |
| Full-scope research and canvas (owner, 4 Nov) | done, waiting for the owner's go | coverage matrix docs/requirements/intelligent-scheduling.coverage.md: 170 rows (37 built, 78 partial, 55 missing) + 12 questions; canvas version 2 (same link), 20 boards, lint 20/20, rendered |
| S3 wizard window | open, blocked on the owner's go | boards IS01, IS03 to IS08, IS20 |
| S4 regeneration | open | board IS09 |
| S5 views and export codes | open | boards IS11, IS12, IS14, IS19 |
| S6 IFC and period map | open | board IS18 |
| S7 (proposed): cost versions, activities, range levelling, library, scope update | open, owner to confirm the stage | boards IS10, IS13, IS15, IS16, IS17 |

## Open questions

The twelve owner questions are in the roadmap. None blocks S1.

## Known failures

None in the suites. Open, not failures:
- What's new entry SOLIS-S2 and the docs/registry/features.json record for F186 are not written: both files are on claude-dashboard's claim; the entry text was sent to the holder.
- The workspace harness does not apply the app theme; dark was checked by injecting a11y.themeCss('dark').
- Not yet generated (warned): links between level-1 groups, zone links that are not copy-to-children; Spider minutes output (units.toMinutes exists, no writer).

## Next step

Owner review of the full canvas (20 boards, https://claude.ai/artifact/Y5KMJDHjCc7iRV22QBVKZK) and the coverage matrix. No code before the owner's go. Open owner questions: Q3 (cost versions behind BAC), Q5 (where libraries live), Q12 (ALICE recipe as a methodology item), and whether S7 is a stage. After the go: build S3 to boards IS01, IS03 to IS08 and IS20 (tests first), reuse ALICE autoParam and rateDur after generation, and keep the matrix status column current with each commit.
