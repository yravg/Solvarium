# Continue: Track 8 planner journeys

Paste this:

You are in `yravg/Solvarium` worktree `parity-planner-journeys`, branch `yravg/parity-planner-journeys`. Read `docs/qa/planner-journeys-2026-12-29.md` then `app/src/views/simple/predText.ts`. Do not touch `GanttTab*`, `app/src/views/gantt/*`, or `SimpleGanttTab*`. Next: re-run `cd app && nvm use 24 && npm run test:planner-journeys-e2e-ui` after Simple-mode edits. Still open: Gantt pred **display** (other chat) and F23 create on API-less vite preview.

## Status

| Item | State | Evidence |
|---|---|---|
| Pred type/lag parse (PJ-01) | done | `predText.ts`, 9/9 `test:pred-text` |
| Full Data add testid (PJ-02) | done | `DataTab.jsx` `data-add-act` |
| Skedy playbooks always visible (PJ-03) | done | `SimpleChatPane.tsx` + CSS min-height |
| 5 journeys × 2 viewports | done | Aside E2E checks=11, 0 page/console errors, 0 overlap, 0 overflow |
| Rust engine | not touched | — |

## Recommendation

Leave Gantt predecessor display to the Gantt Spider owner. F23 needs `projApi` (live desk / server), not the static preview used by this E2E.
