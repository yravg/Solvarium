# Roadmap: P6 Mode (PM)

PRD: [../requirements/p6-mode.prd.md](../requirements/p6-mode.prd.md). Live state: [../handoff/p6-mode.md](../handoff/p6-mode.md). Canvas: `docs/design/p6mode-canvas/`.
Written 2026-11-07 by solvarium-manager (mandate extension 2). Changes only when the scope changes.

## Goal

A P6 user switches Solvarium to P6 Mode and finds P6's main menu bar: the same menus, order, separators, shortcuts, enable rules and prompts. Every item works, opens the matching screen, or says it is not in Solvarium yet. Nothing in Solvarium mode changes.

## Waves

Each wave is built by one worker in its own worktree, failing test first. The manager gates it (area suites, `test:engine` 43 / 227, build, single-file size, CHANGELOG, What's new), merges it to main, and pushes it (owner push rule).

| Wave | Rows | Observable acceptance | Depends on |
|---|---|---|---|
| M0 Canvas | all | Boards: Mode switch, the P6 bar over the real app, each of the 8 menus (all items, greyed ones marked), mechanics (toggle, one-of, split, numbered, short menu), shortcut clash table, prompts. Owner reviews. | PRD |
| M1 Frame | PM-001..004, PM-024 | Mode switch per user; menu bar component with keyboard / ARIA; generated `p6mode/menu.js` (213 rows) and its generator; every row greyed "Not in Solvarium yet" by default; `test:p6mode` | canvas |
| M2 File + Edit + Help | PM-010, 011, 017, PM-020 (their keys) | File / Edit / Help actions wired to Solvarium commands; P6 shortcuts scoped to P6 Mode | M1, solvarium-gap.md |
| M3 View | PM-012, PM-023 | Layout (Open Layout), Show on Top / Bottom, toggles, Bars / Columns / Time Scale greying | M1 |
| M4 Project + Enterprise | PM-013, 014, PM-021 | Window items open Solvarium screens; enable rules per active view | M1 |
| M5 Tools + Admin | PM-015, 016, PM-022 | Schedule / Level / Update Progress / Check Schedule wired; prompts | M1 |
| M6 Dialog parity | PM-030, PM-031 | Dialog controls per `menu-dialogs.md`; gap verdicts on every row | inputs |

Order: M0, then M1, then M2 to M5 in parallel where files do not overlap (each menu's actions live in its own file `p6mode/actions<Menu>.js`), then M6.

## Workers

opencode with the OpenCode Go model (mandate extension 2; launch: start the agent in its terminal, answer "Access external directory" with Allow always). Fallback Cursor, then Antigravity. Canvas: an agent with the Artifact tool.

## Open questions (owner)

1. Should the ribbon body (the commands under the tab row) stay visible in P6 Mode, or should P6 Mode show the P6 toolbars (`docs/p6-toolbar/commands.json`) instead? Default: the ribbon body stays.
2. Ctrl+Shift+M for the Mode switch: keep it, or no shortcut?
