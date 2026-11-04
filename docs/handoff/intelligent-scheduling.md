# Handoff: Intelligent Scheduling (generator)

Roadmap: [docs/roadmap/intelligent-scheduling.md](../roadmap/intelligent-scheduling.md). Source PRD: rev B on the owner's Drive (PRD-Solvarium-Intelligent-Scheduling-revB.pdf). Clean-room: no BEXEL code, assets or text in the repo.

## Status

| Stage | State | Evidence |
|---|---|---|
| S1 generator core | done, on origin/main e973d982e (roadmap reuse split fc940c310; clean gate 275/275 + build) | app/src/analysis/gen/generate.js + units.js, test:gen (PRD acceptance 1-4, 8, duplicates, cycles, 5,000 leaves in 215 ms) |
| S2 BoQ scope and zone sets | done, stopped for review | logic d7294df05 (gen/boq.js, test:gen S2), board 0c9a93f6f (docs/design/is-canvas, https://claude.ai/artifact/Y5KMJDHjCc7iRV22QBVKZK), window F186 1fc464b3f (test-f186-ui light + dark, 1024 px) |
| S3 wizard window | open | - |
| S4 regeneration | open | - |
| S5 views and export codes | open | - |
| S6 IFC and period map | open | - |

## Open questions

The twelve owner questions are in the roadmap. None blocks S1.

## Known failures

None in the suites. Open, not failures:
- What's new entry SOLIS-S2 and the docs/registry/features.json record for F186 are not written: both files are on claude-dashboard's claim; the entry text was sent to the holder.
- The workspace harness does not apply the app theme; dark was checked by injecting a11y.themeCss('dark').
- Not yet generated (warned): links between level-1 groups, zone links that are not copy-to-children; Spider minutes output (units.toMinutes exists, no writer).

## Next step

Owner review of S2 (board IS02 and window F186). Then S3: the wizard window (methodology and zone editors as tables, template rules, preview counts) reads api.ext('F186') and writes a new version through the importer path. Draw its board first (is-canvas build.mjs), reuse ALICE autoParam and rateDur after generation.
