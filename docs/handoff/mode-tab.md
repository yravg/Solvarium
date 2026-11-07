# Handoff: Mode tab (PM-001)

Roadmap: [../roadmap/mode-tab.md](../roadmap/mode-tab.md). PRDs: [../requirements/p6-mode.prd.md](../requirements/p6-mode.prd.md) (M1, PM-001), [../requirements/spider-mode.prd.md](../requirements/spider-mode.prd.md) (S1, SM-001).
Updated 2026-11-07 by worker mode-tab (Orca task task_156af21ac6c1), branch `yravg/mode-tab`.

## Owner words (Enrico, 2026-11-07)

> Later, I want to revamp the File tab because it seems like no use. And also move [the PlanLab tab] somewhere inside other tab that is more relevant to it. It's a waste to have PlanLab if that only have 1 window only (PlanLab parity).
> Basically, I want to have new tab called "Mode" which basically we can switch on that new tab between Solvarium, Primavera P6, Spider Project, or PlanLab.
> We need new dedicated session to brainstorming and focus on that work.

Owner addendum (approved 2026-11-07): build the Mode tab once, and any mode plugs into it. The shape is the one below; no per-mode branches in Ribbon.jsx.

## Status

| Step | State | Evidence |
|---|---|---|
| Mode group after Home; four modes drawn from `MODES`; coloured icons, one-of radios with arrow keys; chip beside the tab when not Solvarium | done | `test:mode-tab` (48 checks); browser check on port 33102 |
| Per-user memory `header.mode` in the panel store, Solvarium default, validated | done | `test:mode-tab` round trip; reload check |
| P6 / Spider: note for PM-002 / SM-003, Open Layout, Scheduling options (F19) | done | browser check opened the Open Layout dialog from Mode > P6 |
| PlanLab: F90 parity and the PlanLab Gantt timeline | done | browser check (F90 opens; `gantt.style = planlab`) |
| PlanLab parity moved from its group into Analyse (same `planlab` tab id) | done on main | main `30934f34b`; `test-ws-planlab`, `test-ws-w2` |
| A fifth mode needs no Ribbon change | done | `test:mode-tab` renders `modeOptions()` with a fifth entry |
| P6 menu bar (PM-002) | open | lands in `MODES[].menuBar` |
| Spider menu bar (SM-003) | open | lands in `MODES[].menuBar` |
| Open Layout filters by `MODES[].layoutGroup` | open | worker p6bp-232 (`OpenLayout.jsx`, not touched here) |

## Shape (as built)

- `app/src/workspace/logic/modes.js`: the one pure list `MODES` (id, label key, icon, description key, actions, `note`, `menuBar`, `layoutGroup`), `modeOptions()`, `currentMode()`, `setMode()`; `bindModeStore` lets `panels.js` register `getPanels` so there is no import cycle.
- `headerNav.js` has the `mode` group second; `ribbon.js` returns no generic clusters for it.
- `Ribbon.jsx`: `ModeChip` and `ModeBar`, drawn only from `modeOptions()`.
- `barActions.js`: `gantt-style` (PlanLab timeline) and `layout-open` (clicks the layout menu's own Open Layout button; LayoutPresets.jsx stayed untouched).
- Strings `app/src/i18n/ws/modetab.js` (en + id), registered in `ws/first.js`.
- Tests: `app/scripts/test-mode-tab.mjs` is `test:mode-tab` (package.json, FAST, test.yml); `test-ws-w2`, `test-ws-w2-ui` know the 14th group.

## Known behaviour

- The Mode group, like Fuse and Model, draws its body on a screen with a ribbon. Home has its own menu bar, so open any screen before the Mode body shows; the stored mode still applies everywhere.

## Questions for the next wave

1. What does each mode change besides its bar: default layout, default engine in F19, bottom panel, shortcuts, help texts?
2. Does PlanLab mode also open F90 on switch, or only through its button? (Today: button only.)
3. File tab revamp (owner): backstage like Office / P6 File menu. Not started.

## Next step

PM-002 writes the P6 bar into `MODES[].menuBar`; SM-003 does the same for Spider. Open Layout reads `layoutGroup`. Nothing else in PM-001 is open.
