# PRD: Spider Mode (Spider Project menus in Solvarium)

Owner: Enrico. Written 2026-11-07 by solvarium-manager. Roadmap: [../roadmap/spider-mode.md](../roadmap/spider-mode.md). Live state: [../handoff/spider-mode.md](../handoff/spider-mode.md). Twin of [p6-mode.prd.md](p6-mode.prd.md).

Owner words (2026-11-07): "when we have new Mode tab in Solvarium, we can have and maintain all Spider Project menu on that bar so that everyone using Solvarium coming from Spider Project will have the same behavior and menus layout etc for them to not burden the familiarity and learning of Spider Project". Licence: "use it as standard for now because I only have that license. For features that is not covered under Professional, then go with the demo."

Related:
- Mode tab kickoff `docs/handoff/mode-tab.md`: one Mode switch with Solvarium, Primavera P6, Spider Project and PlanLab.
- P6 Mode PRD `p6-mode.prd.md` (PM). The Mode switch, the menu bar component and the "Not in Solvarium yet" rule are shared.
- Layouts: P6BP-232 (copy Spider layouts) and P6BP-237 (.scnf files) in `p6-bottom-panel.prd.md`.

## Evidence (read-only, outside the repo)

`E:\dev\Spider Project\docs\spider-menubar\`, REA pass 2026-11-07. Standard: Spider Project Desktop [English] (licensed). Comparison: Professional Demo, used for items marked *Demo only*.

- `menu-tree.md` / `.json`: every window's bar, each item in order, with separators, submenus, shortcut, command id and help text. The binaries have no menu resource: captions come from the `.rdata` Russian-to-English dictionary.
- `spider-menubar-live.md` / `menu-live.json`: the bars as the running program shows them, per window. Screenshots are in `live/` (Desktop) and `live-demo/`.
- `spider-menubar-notes.md`: mechanics, prompts, windows vs dialogs, unknowns.
- `solvarium-gap.md`: 302 unique commands mapped to Solvarium at 772c6d397 (Yes 178 / Partly 90 / No 34; 39 Demo only), file:line on Yes / Partly rows, and a shortcut-clash table (15 keys).
- `scnf-grammar.md` + `samples/sample-layout.scnf`, `sample-layout-desktop.scnf`: the layout file grammar (input for P6BP-237).
- `live-clientB/` and `samples/client-project-B-*` hold client data. They never enter the repo, tests or generated files.

## Facts that shape the design (observed)

1. **Each Spider window has its own bar.** There are 17 bar shapes: Main window; Activity / Resource / Material Gantt; WBS / OBS chart; Activity network; Time-Location; 2D Modeling; Dashboard; Table; Performance input; Document; and the Demo-only Projects Gantt and PBS chart.
   - Opening a diagram replaces the window, so the bar follows the active view.
2. **Solvarium already has a Spider-shaped bar.** `workspace/logic/menuBar.js:16` has the 11 Activity Gantt groups. `commands.js:108` carries Spider's hotkey sheet. Missing: the per-window switch, the Main window bar, other windows' middle menus (Diagram, Table, Dashboard, Performance input, Portfolio, Document) and the pop-up menus.
3. **Nothing is ever greyed in Spider.** Spider checks when a command runs and shows a message.
4. **No access keys on the bar.** Alt+letter keys are commands (Alt+F Filter > Apply, Alt+I Invert filter, Alt+X Exit). The bar opens by mouse.
5. **Only the Window menu shows check marks:** the active window.
6. **Command ids are stable** across windows and builds (Save 4022, Layout > Save to file 4272, View 4700-4783, reports 5601-5654).

## Decisions (each with its reason; the owner reviews)

| # | Question | Decision | Why |
|---|---|---|---|
| S1 | Switch | The Mode tab (ribbon tab after Home: Solvarium / Primavera P6 / Spider Project / PlanLab, per user; built 2026-11-07, branch yravg/mode-tab) holds the Spider Project choice. | One control; owner: "the Mode tab means we can switch between selected App type". |
| S2 | What Spider Mode replaces | Like P6 Mode (M2): the Spider bar takes the ribbon tab row's place. A "Solvarium" menu at the end returns to every Solvarium screen. Leaving the mode restores the ribbon exactly. Nothing is removed. | Additive rule. |
| S3 | Bar per view | The bar follows the active Solvarium view: Gantt (activity / resource / material mode) -> Gantt bar; Network -> Network bar; WBS / OBS -> chart bar; tables -> Table bar; Dashboard -> Dashboard bar; Time-Location, 2D, Performance input -> their bars; Home / Projects -> Main window bar. | Spider's own behaviour (fact 1). |
| S4 | Data | The menu is data: `app/src/workspace/spidermode/menu.js`, generated from `menu-tree.json` + `menu-live.json` (Desktop + Demo runs only, never client project B) by a script reading `AIRL_SPMENU_DIR`. Rows keyed by Spider command id carry caption, window, order, separators, submenus, shortcut, *Demo only*, and an action id or null. | Same pattern as PM-003 and D10. |
| S5 | Greying | Spider greys nothing, so Spider Mode greys only items with no Solvarium equivalent ("Not in Solvarium yet", en / id). A command that cannot run now (no project, no results) shows a message when run, as Spider does. | Matches Spider and keeps the PM-004 rule. |
| S6 | Shortcuts | Spider keys are active in Spider Mode only; Solvarium mode is unchanged. Where a Spider key is browser-reserved (F5, Ctrl+W, Ctrl+Shift+W, Ctrl+N, Ctrl+F5, Ctrl+Shift+I), Spider Mode keeps Solvarium's existing alternate and shows it in the menu. Where it clashes with a Solvarium command (Alt+I, Ctrl+Alt+I, Ctrl+D, F2, Alt+R), Spider wins in Spider Mode, and the Solvarium command keeps its key in the "Solvarium" menu. Alt+X = Close project. | A browser cannot take its reserved keys; the gap table gives the alternates. |
| S7 | Keyboard and ARIA | `role="menubar"` etc. as PM-024. Spider has no mnemonics, so Spider Mode adds none. F10 stays "run favourite script". The bar is reachable by Tab and arrows for accessibility. | Spider behaviour plus accessibility. |
| S8 | Demo-only items | Owner answer (2026-11-07): "I want all what is in the demo of SP also there in our app as default". Every Demo item (39 commands; Projects Gantt, PBS chart and Document windows) is in Spider Mode by default, shown like any other item, with no marking. The data keeps a `demoOnly` flag only for evidence. | Owner decision. |
| S9 | Pop-up menus | The Activity Gantt pop-up (174 items) and the other captured pop-ups follow in a later wave, on the existing context menu. | Bar first; pop-ups are large. |

## Requirements

| ID | P | Requirement | Status | Acceptance |
|---|---|---|---|---|
| SM-001 | P0 | "Spider Project" entry in the Mode switch, remembered per user (S1). | done | Switching and reloading keeps Spider Mode; leaving restores the ribbon (`test:ws-w2` green). |
| SM-002 | P0 | Generated menu data for the 17 bars, keyed by command id, with Demo-only flags (S4). | partly (repo seed; evidence gate pending) | Test: counts per window equal `menu-live.json` (Desktop + Demo); order and separators match; no client-B data in the file. |
| SM-003 | P0 | Bar follows the active view (S3). | done | Test over the view-to-bar map; the browser check flips Gantt, Network, Table and Home. |
| SM-004 | P0 | Every item runs a Solvarium action, opens a screen, or is greyed "Not in Solvarium yet" (S5); the 178 Yes and 90 Partly rows wired from `solvarium-gap.md`. | partly (shell menus + help-audit items; gap-table rows pending) | Test: no row without one of the three; coverage counts printed. |
| SM-005 | P0 | Spider shortcuts scoped to Spider Mode, with the clash rules (S6). | partly (12 of 15 clash keys) | Test: each of the 15 clash keys behaves as S6; Solvarium mode unchanged. |
| SM-006 | P1 | Window menu: the open-view list with the check on the active one. | done | The check follows the active view. |
| SM-007 | P1 | Run-time messages in place of greying, with Spider's texts ("Cancel previous filter?", "Not found!") through `p6bp/Confirm.jsx`. | partly (Cancel previous filter?, Not found!) | The prompts from `spider-menubar-notes.md` section 3 match. |
| SM-008 | P1 | Keyboard and ARIA (S7); i18n en + id for tooltips and reasons. | done | `test:jsx-literals` green; Tab / arrows / Enter / Esc work. |
| SM-009 | P2 | Pop-up menus (S9). | blocked (pop-up evidence not on the build machine) | The Activity Gantt pop-up has its 174 items in order. |
| SM-010 | P1 | Layout menu items (Gantt > Layout: Load from file, Save to file, Save to project as current / new / existing) wired to Spider Modes and the .scnf reader / writer (P6BP-237). | partly (grammar assumed; samples gate pending) | Save to file writes a .scnf that Spider's grammar accepts; load reads both samples. |

Rows: 10. By status (2026-11-09, branch wave/spm): done 4, partly 5, blocked 1. Detail: [../handoff/spider-mode.md](../handoff/spider-mode.md).

## Out of scope

- A Spider look for the panels: B1 Neutral stays.
- `.stc` files (grammar unknown; no sample).
- Client project B data in any repo file.
