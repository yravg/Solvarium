# Handoff: Solvarium for Excel, the add-in host (live state)

Roadmap: `docs/plans/xlg-addin-host.prd.md`. Canvas: https://claude.ai/artifact/TwihwkRJ1rZkiTetts3tDo. Other PRDs:
`docs/plans/excel-gantt-studio.prd.md`, `xlg-field.prd.md`, `xlg-contract.prd.md`, `xlg-rates.prd.md`.

Coordinator: the Claude Code session of 2026-10-24 (owner request "build what is on the canvas"). It owns this file;
builders report to it and it updates the table.

| Step | Card | Builder / worktree | State | Evidence |
|---|---|---|---|---|
| Host F144, ribbon registry | XLG-231 | coordinator, main | in progress | |
| F114-F117 by command | XLG-232 | sync / vessels / reports builders | open | |
| Sync + Workbook panes F145-F151 | XLG-233 | `xlg-sync`, `E:/devSchedule/wt-xlg-sync` | open | |
| Scenario + vessel panes F152-F158, Rust | XLG-234 | `xlg-vessels`, `E:/devSchedule/wt-xlg-vessels` | open | |
| Report panes F116 cmd, F159-F160 | XLG-235 | `xlg-reports`, `E:/devSchedule/wt-xlg-reports` | open | |
| Row 14 F137-F139 | XLG-236 | `xlg-r14`, `E:/devSchedule/wt-xlg-r14` | in progress (uncommitted work found) | |
| Field cards left open | XLG-237 | `xlg-field`, `E:/devSchedule/wt-xlg-field` | open | |
| Demo projects + gates | XLG-238 | `xlg-demos`, `E:/devSchedule/wt-xlg-demos` | open | |

Open questions: none yet. Known failures: none yet.

Next step: build F144 and `workspace/xlhost/ribbon.js` on main; builders run in parallel.
