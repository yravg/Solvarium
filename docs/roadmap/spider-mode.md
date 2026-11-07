# Roadmap: Spider Mode (SM)

PRD: [../requirements/spider-mode.prd.md](../requirements/spider-mode.prd.md). Live state: [../handoff/spider-mode.md](../handoff/spider-mode.md). Twin of [p6-mode.md](p6-mode.md).
Written 2026-11-07 by solvarium-manager. Changes only when the scope changes.

## Goal

A Spider Project user switches Solvarium to Spider Mode and finds Spider's menus: the bar of the active window, with the same menus, order, separators, shortcuts and run-time messages. Every item works, opens the matching screen, or says it is not in Solvarium yet. Solvarium mode does not change.

## Waves

Each wave: one worker, its own worktree, failing test first; the manager gates, merges and pushes.

| Wave | Rows | Observable acceptance | Depends on |
|---|---|---|---|
| S0 Canvas | all | Boards: the Mode switch with Spider, the Gantt bar over the real app, one board per window bar, shortcuts and clash table, run-time messages. Owner reviews. | PRD |
| S1 Data + switch | SM-001, 002, 008 | Generated `spidermode/menu.js` with its generator; Spider entry in the Mode switch; the bar component shared with P6 Mode (PM M1) | P6 Mode M1 |
| S2 Per-view bar + wiring | SM-003, 004, 006 | Bar follows the view; the Yes / Partly rows wired | S1 |
| S3 Shortcuts + messages | SM-005, 007 | Clash rules; Spider prompts | S2 |
| S4 Layout menu + .scnf | SM-010, P6BP-237 | .scnf read / write from the grammar; Gantt > Layout items | S1 |
| S5 Pop-ups | SM-009 | Pop-up menus | S2 |

Order: S0, then S1 once the P6 Mode menu bar component exists (PM M1); S4 can start now (P6BP-237 needs only the grammar).

## Workers

OpenCode Go first, then Cursor, then Sonnet 5.5 (owner, 2026-11-07). The manager publishes canvases.

## Open questions (owner)

1. Should Spider Mode and P6 Mode share one "Mode" switch built by the Mode-tab session, or should P6 Mode M1 build it now and the Mode-tab session take it over? Default: P6 Mode M1 builds it.
2. Show Demo-only items (portfolio windows) or hide them until a licence covers them? Default: show them (S8).
