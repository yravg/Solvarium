# Roadmap: Mode tab (PM-001)

PRD: [../requirements/p6-mode.prd.md](../requirements/p6-mode.prd.md) (decision M1, row PM-001; PM-002 is the P6 bar), [../requirements/spider-mode.prd.md](../requirements/spider-mode.prd.md) (S1, SM-001..003).
Live state: [../handoff/mode-tab.md](../handoff/mode-tab.md).

## Goal

One header tab, Mode, chooses the app type a user works in: Solvarium, Primavera P6, Spider Project or PlanLab, remembered per user. Each mode does only what exists today; later waves plug their menu bars into the same tab.

## Shape (owner-approved 2026-11-07)

- `app/src/workspace/logic/modes.js` is the one pure list `MODES` (id, label key, icon, description key, actions, `note`, `menuBar`, `layoutGroup`).
- The Mode ribbon body renders only from `modeOptions()`; there are no per-mode branches in Ribbon.jsx. A fifth mode needs no Ribbon change.
- `menuBar` (null now) is where PM-002 and SM-003 put their bars; `layoutGroup` (`solvarium` / `p6` / `spider`) is what Open Layout later filters on.
- Memory: `header.mode` in the shell panel store (`getPanels()`), default `solvarium`; `currentMode()` and `setMode(id)` in `modes.js`; the store registers itself with `bindModeStore`.
- A chip beside the Mode tab names the mode when it is not Solvarium.

## Steps

| Step | State | Acceptance |
|---|---|---|
| 1. Mode group after Home, body from MODES, keyboard radiogroup, chip | done | `test:mode-tab`; browser check on port 33102 |
| 2. Per-user memory, Solvarium default, validated storage | done | `test:mode-tab` round trip + corrupt value |
| 3. P6 / Spider notes + Open Layout + Scheduling options (F19) | done | `test:mode-tab` actions; browser check opens the Open Layout dialog |
| 4. PlanLab parity + Gantt timeline actions | done | `test:mode-tab`; browser check |
| 5. PlanLab parity in Analyse (done on main, `30934f34b`) | done | `test-ws-planlab`, `test-ws-w2`, `test-planlab-tab-ui` |
| 6. P6 menu bar in the Mode tab (PM-002) | open | PRD M2-M8 |
| 7. Spider menu bar in the Mode tab (SM-003) | open | PRD S2-S7 |
| 8. Open Layout filters by `layoutGroup` | open | P6BP-232 worker (`OpenLayout.jsx`) |

## Open questions

- What else each mode changes (layout, engine, bottom panel, shortcuts, help) is PM-002 / SM-003 scope; PM-001 only switches and gives each mode its own actions.
- File tab revamp (owner): not started, own PRD.
