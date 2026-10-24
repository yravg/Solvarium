# Handoff: Solvarium for Excel, the add-in host (live state)

Roadmap: `docs/plans/xlg-addin-host.prd.md`. Canvas: https://claude.ai/artifact/TwihwkRJ1rZkiTetts3tDo. Other PRDs:
`docs/plans/excel-gantt-studio.prd.md`, `xlg-field.prd.md`, `xlg-contract.prd.md`, `xlg-rates.prd.md`.

Coordinator: the Claude Code session of 2026-10-24 (owner request "build what is on the canvas"). It owns this file;
builders report to it and it updates the table.

| Step | Card | Builder / worktree | State | Evidence |
|---|---|---|---|---|
| Host F144, ribbon registry | XLG-231 | coordinator, main | done | a36449ad, e3be307d; test:xlhost 33/33, test-xlhost-ui.mjs all 96 commands open (71 built) |
| F114-F117 by command | XLG-232 | sync / vessels / reports builders | open | |
| Sync + Workbook panes F145-F151 | XLG-233 | `xlg-sync`, `E:/devSchedule/wt-xlg-sync` | open | |
| Scenario + vessel panes F152-F158, Rust | XLG-234 | `xlg-vessels`, `E:/devSchedule/wt-xlg-vessels` | done | 7b9fce41 (RS-XLG.25), 4fda6b91, 60c7ca0b; test-xlg-vessels 50, vessels-ui + host walk ok |
| Report panes F116 cmd, F159-F160 | XLG-235 | `xlg-reports`, `E:/devSchedule/wt-xlg-reports` | done | 2471ca36, 75483a1e; test:xlg-reportpanes 42, reportpanes-ui 17, host walk ok |
| Row 14 F137-F139 | XLG-236 | `xlg-r14`, `E:/devSchedule/wt-xlg-r14` | done | 16567749, 5a91e17c (RS-XLG.23), 927103ce, f71fc23d; rules 53 + apply 59, engine-rs green |
| Field cards left open | XLG-237 | `xlg-field`, `E:/devSchedule/wt-xlg-field` | open | |
| Demo projects + gates | XLG-238 | `xlg-demos`, `E:/devSchedule/wt-xlg-demos` | open | |

Open questions: none yet. Known failures: none yet.

Known gap: `test-xlhost-ui.mjs` runs on the harness default project (no workbook linked); the per-demo walk is XLG-238.

Next step: wait for builder reports, tick their rows, then run `test-xlhost-ui.mjs` (expect 96 built) and the full gate.
