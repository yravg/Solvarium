# Continue: Track 8 planner journeys

For the current PR #211 status after merging main `030c808f4`, start with [Planner journeys and Spider landing](planner-journeys-landing.md). The checkpoint below records the earlier Track 8 work.

Paste this:

You are in `yravg/Solvarium` worktree `parity-planner-journeys`, branch `yravg/parity-planner-journeys`, PR #211. F23 Create waits for `whenStorageReady` so a signed-in click before `dataset.store=remote` still lands on organisation storage. Read `docs/qa/planner-journeys-2026-12-29.md`. Do not touch `GanttTab*`, `app/src/views/gantt/*`, or `SimpleGanttTab*` (ladyfish `spider-print` / Spider predecessor claim). Overlay is Flounder (`git apply --check $HOME/.local/share/solvarium/bin/simple-private.patch` fails on `SimpleChatPane.tsx` and `SimpleWorkbench.tsx`). `test:fast` 14 inherited failures sent to bowhead. Do not merge or deploy.

## Status

| Item | State | Evidence |
|---|---|---|
| Pred type/lag parse (PJ-01) | done | `predText.ts`, 9/9 `test:pred-text` |
| Full Data add testid (PJ-02) | done | `DataTab.tsx` `data-add-act` |
| Skedy playbooks always visible (PJ-03) | done | `SimpleChatPane.tsx` + CSS min-height |
| 5 journeys × 2 viewports | done | Aside E2E `checks=17`, 0 page/console errors, 0 overlap, 0 overflow |
| F23 API-less `/demo?r=23` | done | localStorage store; create+reload keeps code (`JRNY1`/`APIDEMO` and 390 variants) |
| F23 signed-in local API `/?r=23` | done | earliest enabled Create without waiting `dataset.store`; delayed `/api/auth/me`; code durable; 0 local copy; 1 remote index row (`APIJ1`/`API390`) |
| Merge `origin/main` | done | `49cd17e13` + `b5dea9eab`; not merged to main |
| Private overlay | part open | Flounder; does not apply on SimpleChatPane/SimpleWorkbench |
| Gantt pred display | open | Spider / ladyfish |
| `test:fast` 14 inherited | open | bowhead (same set as origin/main) |

## Recommendation

Do not merge. Overlay, Gantt pred display, and inherited `test:fast` stay with their owners.
