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
- .scnf grammar: the Mode `Source` grammar `io/spiderModes.js` already reads from .sprj `layouts` (`<Version>`, `<ConfName>`, `<Project><GantAct>…`). ASSUMED that a .scnf is one such Source; written as UTF-8 without BOM. Check both against `scnf-grammar.md` and the two samples: `AIRL_SPMENU_DIR=<folder> npm run test:spidermode-scnf` reads `samples/*.scnf` and asserts read + unchanged write-back.

`scripts/gen-spmenu.mjs` writes `spidermode/menu.js` from that seed (`SOURCE = 'repo-seed'`). Where `AIRL_SPMENU_DIR` is reachable it reads `menu-live.json` instead and refuses rows of other runs (client data policy); its reader states the row shape it expects and stops when the file differs. `test:spidermode` runs the count gate only against the evidence and SKIPs here.

## Status

| Step | State | Evidence |
|---|---|---|
| REA evidence | done (outside the repo) | Spider Project session, Orca task task_98f5c7b91dea: 17 window bars, 302 commands (Yes 178 / Partly 90 / No 34), 15 shortcut clashes, .scnf grammar + 2 samples |
| PRD (10 rows, decisions S1-S9) | approved 2026-11-09 | owner "I approve all" |
| S0 Canvas | skipped | owner "build them all" (2026-11-09) |
| S1 Data + switch | done | `spidermode/menu.js` + `scripts/gen-spmenu.mjs`; Spider entry `menuBar: 'spider'`; `spidermode/Bar.jsx` registers itself (imported once by `main.jsx`: `views/Header.jsx` was claimed by another agent; the lead may move the import next to the P6 bar line); test:spidermode 49, test-spidermode-ui green on 33162 |
| S2 Per-view bar + wiring | done | `spidermode/bar.js` windowOf (S3 map: Gantt act / tl / res / mat, Home and Projects -> Main window, Dashboard, tables -> Table; a focused F09 / F34 / F55 / F72 / F75 window wins; any other screen -> Activity Gantt), middle menus from menu.js, Window menu headed by the active view with the one check (SM-006). Coverage over the 15 bars (with S4's Layout items): 1539 items, 393 run, 983 open a screen, 163 greyed with a reason, 0 bare. The 178 Yes / 90 Partly rows of `solvarium-gap.md` are not on this machine: rows are wired through the shell menus and help-audit items; regenerate with the gap table to reach the row-level count. test:spidermode 96, smoke flips Gantt / resource / Table / Home |
| S4 Layout menu + .scnf | done (grammar assumed) | `io/scnf.js` decode (UTF-8 / UTF-16 LE / BE, BOM or not) + read + write; `spidermode/layout.js` + `layoutRun.js`: Gantt > Layout (Load from file, Save to file, Save to project as current / new / existing) on the three Gantt bars, writes through `api.setExt('SPMODES')` so Open Layout's Spider group lists the result and undo works. A Mode read from a file keeps its text (`mode.source`): Save to file of an unchanged layout writes the same bytes, panes included; a changed or Solvarium layout writes the Gantt part (columns, scale) and no panes (a pane description does not map back to Spider's Diag bits). "Save as existing" asks for the code in a prompt (the bar's popup nests one level). test:spidermode-scnf 61 (samples gate SKIPs here), smoke: save as new, save to file, load from file. P6BP-237 in `p6-bottom-panel.prd.md` left for the lead to mark (grammar assumed until the samples run) |
| S3 Shortcuts + messages | done for the keys the repo knows | `spidermode/keys.js`: in Spider Mode only, the bar's one capture listener runs Alt+I = Invert filter, F2 = edit the cell, Alt+R = Formulas, Ctrl+D = Duplicate (Spider wins, sheet rows 47 / 51 / 37 / 18), Alt+X = Close project, Shift+Alt+1..9 = level N of the selected phase, through the registry (`runAct cmd`: a command that cannot run says why, S5); never while a text field has the focus; `quick/QuickCore.jsx` asks `spiderOwnsEvent`. The shadowed Solvarium commands sit on the Solvarium menu with their Solvarium keys (Context inspector Alt+I, Project Window F2, User fields and formulas Alt+R, Fill down Ctrl+D). Browser-reserved F5 / Ctrl+W / Ctrl+Shift+W / Ctrl+N / Ctrl+F5 are not taken and every Spider menu shows the sheet's alternate (Alt+Shift+Enter, Alt+W, Alt+Shift+W, Shift+F3, Shift+F5); Ctrl+Shift+I has no known Spider command here. Ctrl+Alt+I stays Solvarium's Invert filter. 12 of the 15 clash keys are covered; the other 3 are only in `solvarium-gap.md`. SM-007: Alt+F with a filter in force asks Spider's "Cancel previous filter?" (Yes cancels, both open Filter); "Not found!" is the Layout pick refusal. The other prompts of `spider-menubar-notes.md` section 3 wait for the notes. The prompt is `spidermode/Ask.jsx` on `p6bp/dlg.js` with the Confirm look: `p6bp/Confirm.jsx` and `prompts.js` were claimed by p6m (P6 Mode M5); fold the row in there once free. test:spidermode-keys 59, smoke: Alt+I in both modes, the prompt |
| S5 Pop-ups | blocked | SM-009 needs the captured pop-ups (Activity Gantt 174 items, in order): they are only in `menu-tree.json` / `menu-live.json`, not on this machine; and `quick/ContextMenu.jsx`, where S9 puts them, is claimed by p6m. Nothing was invented: Spider Mode keeps Solvarium's row menus, which already carry most Spider pop-up commands (help topics 187-188, 234-235, 272-273, 298 DONE). |

## Known unknowns (from the evidence)

Keyboard entry to the bar; meaning of the VisObjStyle / Style / Columns2 bits; layout block names for Table / Dashboard / 2D; the `.stc` grammar; Desktop document / portfolio windows not opened.

## Client data

Client project B (the 530 version) evidence stays in `E:\dev\Spider Project` (`live-clientB/`, `samples/client-project-B-*`). Generators read only the Desktop and Demo runs.

## Next step

1. Make the REA folder reachable (copy `docs/spider-menubar` from `E:\dev\Spider Project` to a path outside the repo on this machine, never into it) and set `AIRL_SPMENU_DIR`.
2. `node scripts/gen-spmenu.mjs`: adapt `fromEvidence()` to the real `menu-live.json` row shape if it stops, fold `solvarium-gap.md` verdicts per row (178 Yes / 90 Partly / 34 No) as `gen-p6menu.mjs` does, then `npm run test:spidermode` (17 bars, counts per window).
3. `npm run test:spidermode-scnf` reads the two samples: confirms or corrects the assumed .scnf grammar and encoding; then mark P6BP-237.
4. S3 rest: the 3 clash keys and the prompts of `spider-menubar-notes.md` section 3; move `spidermode/Ask.jsx`'s row into `p6bp/prompts.js` once p6m releases it.
5. S5 pop-ups from the evidence on `quick/ContextMenu.jsx` (after p6m).
6. Lead: the bar registers from `main.jsx` because `views/Header.jsx` was claimed; moving the import next to the P6 bar line is optional.

## Run it

From `app/`: `npm run test:spidermode`, `test:spidermode-keys`, `test:spidermode-scnf` (all in FAST and CI). Browser: `SOLV_API_URL=http://127.0.0.1:9 npx vite --host 127.0.0.1 --port 33162`, then `UI_URL=http://127.0.0.1:33162 node scripts/test-spidermode-ui.mjs` (27 checks).
