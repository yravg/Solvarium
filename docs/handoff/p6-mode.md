# Handoff: P6 Mode (PM)

Roadmap: [../roadmap/p6-mode.md](../roadmap/p6-mode.md). PRD: [../requirements/p6-mode.prd.md](../requirements/p6-mode.prd.md). Evidence: PrimaveraP6 workspace `docs/p6-menubar/` (read-only).
Updated 2026-11-07 by p6mode-m2.

## Status

| Step | State | Evidence |
|---|---|---|
| PRD (21 rows, decisions M1-M10) | done | this commit |
| Roadmap | done | this commit |
| M0 Canvas | done | 13 boards, lint 13/13, renders ok; e4f6faf3e + 0331fc50b; https://claude.ai/artifact/TiE8aeESqGjw9rgpjdcV3u |
| Mode tab (the frame every mode plugs into) | done | 9649e8b68, merged dc0fdb8d3: `logic/modes.js` MODES with `menuBar` / `layoutGroup` hooks, Mode tab after Home, test:mode-tab 48 |
| M1 Frame (+ menu icons PM-025, Menus dropdown icons PM-026) | done | 425e7bb14 (Antigravity); P6 menubar with 213 live rows, AWPRNX enable pure function, icons in gutter (PM-025, PM-026), 4 wired actions (Open Layout, F19, Help, What's New), greyed tooltips, Solvarium return menu, ARIA & Alt+key shortcuts; 613 unit checks, browser smoke on 33103 green |
| Action registry | done | f62966194: one `p6mode/actions<Menu>.js` per P6 menu, merged by `actions.js` |
| M2 File + Edit + Help + shortcuts | done | File 13 wired / 2 grey, Edit 20 wired / 3 grey, Help 4 wired. PM-020 partly: those menus' keys only, five clashes won by P6, shadowed commands on the Solvarium menu. Redo is not a P6 row. |
| M3 View + mechanics | in progress | OpenCode Go, wt p6bp-w2, branch yravg/p6mode-m3, port 33102 |
| M4 Project + Enterprise | in progress | OpenCode Go, wt p6bp-w4, branch yravg/p6mode-m4, port 33104 |
| M5 Tools + Admin + prompts | in progress | OpenCode Go, wt p6bp-w5, branch yravg/p6mode-m5, port 33105 |
| M6 Dialog parity | open | after M2-M5 |

## Inputs (both arrived)

- `menu-dialogs.md` + `dialogs/<FORM>.outline.txt`: arrived 2026-11-07 (228 items, 66 forms; PM-030). Forwarded to the canvas worker.
- `solvarium-gap.md`: arrived 2026-11-07 (202 items: 51 Yes / 106 Partly / 45 No; clashes Ctrl+E, Ctrl+R, F7, Ctrl+F1, F10). Forwarded to the canvas worker; M1 folds its verdicts into `menu.js` (PM-031).

## Related

- Mode-tab session kickoff: `mode-tab.md` (the Mode switch grows to Spider Project and PlanLab there).
- Spider evidence for a later Spider Mode: `E:\dev\Spider Project\rea-spider-mode\REPORT.md`.

## Workers

Owner (2026-11-07, this session): Antigravity Gemini 3.8 Flash (medium or high) is allowed, and a task may move to Antigravity or Cursor when OpenCode Go is slow. M1 runs on Antigravity because OpenCode Go returned prefill_cap_refused on the canvas and stalled on p6bp-232. M2+: OpenCode Go first, then Antigravity or Cursor.

## Next step

Gate and merge M2-M5 as each sends worker_done (briefs `.checkpoints/briefs/p6mode-m2..m5.md` + `p6mode-waves.md`); the manager writes their CHANGELOG and What's new lines at merge. Then M6. PM-020's remaining keys (Alt+F1, F9, Shift+F9, Shift+F12) land with View and Tools. Canvas with icons republished (version 5).
