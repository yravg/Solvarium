# Continue: Track 8 planner journeys

Paste this:

You are in `yravg/Solvarium` worktree `parity-planner-journeys`, branch `yravg/parity-planner-journeys`, PR #211. HEAD after merge of `origin/main` (`647e273d0`) is merge-ready, not merged. Read `docs/qa/planner-journeys-2026-12-29.md` then `app/src/views/simple/predText.ts`. Do not touch `GanttTab*`, `app/src/views/gantt/*`, or `SimpleGanttTab*` (ladyfish `spider-print` claim). Overlay `git apply --check $HOME/.local/share/solvarium/bin/simple-private.patch` fails on `SimpleChatPane.tsx` and `SimpleWorkbench.tsx`. Still open: overlay retarget (~1–2 h, overlay owner), Gantt pred display, F23 on API-less preview, `test:fast` 14 failures identical on `origin/main` (`projects.js`→`store.js` missing, ganttLayouts `.js` imports, solver speed flake, dashboard port, v150 wasm staging).

## Status

| Item | State | Evidence |
|---|---|---|
| Pred type/lag parse (PJ-01) | done | `predText.ts`, 9/9 `test:pred-text` |
| Full Data add testid (PJ-02) | done | `DataTab.tsx` `data-add-act` (Old + New UI after main TS migrate) |
| Skedy playbooks always visible (PJ-03) | done | `SimpleChatPane.tsx` + CSS min-height |
| 5 journeys × 2 viewports | done | Aside E2E checks=11, 0 page/console errors, 0 overlap, 0 overflow (re-run after main merge) |
| Merge `origin/main` | done | `49cd17e13` + `b5dea9eab` ci-suites key cleanup; PR 214 already on main |
| Private overlay | part open | does not apply on SimpleChatPane/SimpleWorkbench |
| Rust engine | not authored | wasm built locally for model-dates only |

## Recommendation

Leave Gantt predecessor display to the Gantt Spider owner. F23 needs `projApi` (live desk / server), not the static preview used by this E2E.
