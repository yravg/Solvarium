# Handoff: Spider Mode (SM)

Roadmap: [../roadmap/spider-mode.md](../roadmap/spider-mode.md). PRD: [../requirements/spider-mode.prd.md](../requirements/spider-mode.prd.md). Evidence: `E:\dev\Spider Project\docs\spider-menubar\` (read-only, outside the repo).
Updated 2026-11-09 by agent spm (branch wave/spm).

## Owner approvals (2026-11-09)

- "I approve all … Go build them all" and "don't make mistake": the PRD (SM-001..010, decisions S1-S9) and its two open questions are approved as proposed. Applied answers: the Mode tab holds the Spider Project choice (S1, built 2026-11-07); every Spider Demo item is in by default with no marking, `demoOnly` kept only as evidence (S8).
- S0 canvas skipped by the owner's "build them all": Spider Mode is built from the PRD and the in-repo evidence and wears the existing P6 Mode bar look (`p6mode.css`).

## Evidence on this machine (VPS)

The REA folder is not here (searched the whole disk 2026-11-09: no `menu-live.json`, `menu-tree.json`, `solvarium-gap.md`, `scnf-grammar.md` or `.scnf`). What was used instead, none of it invented:

- Window names and count: PRD facts 1-2 (15 of the 17 windows are named there; the other two come with the evidence).
- The 11 Activity Gantt menus and their items: `logic/menuBar.js` (board SP-04-02), already wired to Solvarium actions.
- Middle-menu items: Spider help topics in `docs/parity/spider-help/help-topic-audit-2026-10-15.md` (topic number kept on each item).
- Keys: the Spider 17.6 hotkey sheet `logic/commands.js` SPIDER_ROWS and PRD S6.
- .scnf grammar: the Mode `Source` grammar `io/spiderModes.js` already reads from .sprj `layouts` (`<Version>`, `<ConfName>`, `<Project><GantAct>…`).

`scripts/gen-spmenu.mjs` writes `spidermode/menu.js` from that seed (`SOURCE = 'repo-seed'`). Where `AIRL_SPMENU_DIR` is reachable it reads `menu-live.json` instead and refuses rows of other runs (client data policy); its reader states the row shape it expects and stops when the file differs. `test:spidermode` runs the count gate only against the evidence and SKIPs here.

## Status

| Step | State | Evidence |
|---|---|---|
| REA evidence | done (outside the repo) | Spider Project session, Orca task task_98f5c7b91dea: 17 window bars, 302 commands (Yes 178 / Partly 90 / No 34), 15 shortcut clashes, .scnf grammar + 2 samples |
| PRD (10 rows, decisions S1-S9) | approved 2026-11-09 | owner "I approve all" |
| S0 Canvas | skipped | owner "build them all" (2026-11-09) |
| S1 Data + switch | done | `spidermode/menu.js` + `scripts/gen-spmenu.mjs`; Spider entry `menuBar: 'spider'`; `spidermode/Bar.jsx` registers itself (imported once by `main.jsx`: `views/Header.jsx` was claimed by another agent; the lead may move the import next to the P6 bar line); test:spidermode 49, test-spidermode-ui green on 33162 |
| S2 Per-view bar + wiring | done | `spidermode/bar.js` windowOf (S3 map: Gantt act / tl / res / mat, Home and Projects -> Main window, Dashboard, tables -> Table; a focused F09 / F34 / F55 / F72 / F75 window wins; any other screen -> Activity Gantt), middle menus from menu.js, Window menu headed by the active view with the one check (SM-006). Coverage over the 15 bars: 1524 items, 378 run, 983 open a screen, 163 greyed with a reason, 0 bare. The 178 Yes / 90 Partly rows of `solvarium-gap.md` are not on this machine: rows are wired through the shell menus and help-audit items; regenerate with the gap table to reach the row-level count. test:spidermode 96, smoke flips Gantt / resource / Table / Home |
| S3 to S5 | open | |

## Known unknowns (from the evidence)

Keyboard entry to the bar; meaning of the VisObjStyle / Style / Columns2 bits; layout block names for Table / Dashboard / 2D; the `.stc` grammar; Desktop document / portfolio windows not opened.

## Client data

Client project B (the 530 version) evidence stays in `E:\dev\Spider Project` (`live-clientB/`, `samples/client-project-B-*`). Generators read only the Desktop and Demo runs.

## Next step

S2 per-view bar and wiring. When the evidence folder is reachable: run `node scripts/gen-spmenu.mjs` with `AIRL_SPMENU_DIR`, adapt `fromEvidence()` to the real row shape if it stops, then `npm run test:spidermode`.
