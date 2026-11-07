# Handoff: P6 Mode (PM)

Roadmap: [../roadmap/p6-mode.md](../roadmap/p6-mode.md). PRD: [../requirements/p6-mode.prd.md](../requirements/p6-mode.prd.md). Evidence: PrimaveraP6 workspace `docs/p6-menubar/` (read-only).
Updated 2026-11-07 by p6mode-m1.

## Status

| Step | State | Evidence |
|---|---|---|
| PRD (21 rows, decisions M1-M10) | done | this commit |
| Roadmap | done | this commit |
| M0 Canvas | done | 13 boards, lint 13/13, renders ok; e4f6faf3e + 0331fc50b; https://claude.ai/artifact/TiE8aeESqGjw9rgpjdcV3u |
| Mode tab (the frame every mode plugs into) | done | merged to main; `logic/modes.js`, Mode tab after Home, PlanLab parity to Analyse |
| M1 Frame | done | P6 menubar with 213 live rows, AWPRNX enable pure function, icons in gutter (PM-025, PM-026), 4 wired actions (Open Layout, F19, Help, What's New), greyed tooltips, Solvarium return menu, ARIA & Alt+key shortcuts; 613 unit checks, browser smoke on 33103 green |
| M2 to M6 | open | — |

## Inputs (both arrived)

- `menu-dialogs.md` + `dialogs/<FORM>.outline.txt`: arrived 2026-11-07 (228 items, 66 forms; PM-030). Forwarded to the canvas worker.
- `solvarium-gap.md`: arrived 2026-11-07 (202 items: 51 Yes / 106 Partly / 45 No; clashes Ctrl+E, Ctrl+R, F7, Ctrl+F1, F10). Forwarded to the canvas worker; M1 folds its verdicts into `menu.js` (PM-031).

## Related

- Mode-tab session kickoff: `mode-tab.md` (the Mode switch grows to Spider Project and PlanLab there).
- Spider evidence for a later Spider Mode: `E:\dev\Spider Project\rea-spider-mode\REPORT.md`.

## Next step

Wave M2: wire File and Edit menu actions (`p6mode/actionsFile.js`, `actionsEdit.js`).
