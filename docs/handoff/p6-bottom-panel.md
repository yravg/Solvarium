# Handoff: P6 Activity Details bottom panel (live state)

Roadmap: [../roadmap/p6-bottom-panel.md](../roadmap/p6-bottom-panel.md). PRD: [../requirements/p6-bottom-panel.prd.md](../requirements/p6-bottom-panel.prd.md). Canvas: [../design/p6bp-canvas/](../design/p6bp-canvas/).
P6 evidence (read-only, outside the repo): PrimaveraP6 workspace `docs/p6-bottom-panel/` (live notes, static evidence, checklist, gap audit, 26 shots, column catalogue when it arrives).
Driver: solvarium-manager under the owner mandate until 2026-11-07 06:20 +08:00; ledger `.checkpoints/manager.md`.

| Step | State | Evidence |
|---|---|---|
| PRD | done 2026-11-07 | 115 rows: done 2, partial 50, missing 63 (P0 45, P1 49, P2 21) |
| Roadmap and handoff | done 2026-11-07 | this file and the roadmap |
| Canvas | done 2026-11-07, waits owner review | 5291f187a; https://claude.ai/artifact/QdzZ7F6qpcVhcFP8N7t67r (private); boards PB01-PB21 Before (real captures of main 29cc0c9b3) / After / states + P6 reference strip; 102 PRD rows on boards, P6BP-150..173 (layouts, W7) out; lint 21/21 |
| W1 Frame | in progress | Orca cursor worker p6bp-w1 |
| W2 General and Status | in progress | Orca cursor worker p6bp-w2 |
| W3 Grids | in progress | Orca cursor worker p6bp-w3; P6 column catalogue received 2026-11-07 |
| W4 Codes, Notebook, Steps, UDF, Summary | open | — |
| W5 Discussion, Feedback, Expenses, Risks, WPs & Docs | open | — |
| W6 Status bar and P6 XML | open | — |
| W7 Layouts | open | — |

## Decisions taken for the owner

D1 to D8 in the PRD ("Decided for owner"). Each lists how to undo it.

## Open questions

See the roadmap. Who answers: the owner. Added from the canvas:

- Two tabs named Resources: the P6 assignments tab and the project histogram tab. W1 keeps the histogram under an internal id `histogram` with an alias; its caption needs a name (proposed: "Resource histogram").
- No P6 shot of the Summary tab exists (the file named bottom-summary.png shows WPs & Docs); board PB17 is drawn from the live notes.
- P6 reference shots are published only on the private canvas, not committed (gitignored `project/ref/`).

## Known failures

None yet.

## Next step

Verify and merge W1 to local main, then tell W2 / W3 to merge main and wire their tabs; start W4 and W5.
