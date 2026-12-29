# Continue prompt

Repo: `yravg/Solvarium` worktree `parity-simple-warp-e2e`, branch `yravg/parity-simple-warp-e2e`. Read `docs/qa/warp-ops-integrated-e2e-2026-12-29.md` first. Next: if CI fails, rerun `nvm use && node app/scripts/test-parity-warp-ops-e2e-ui.mjs` (Aside.app required). Do not edit frozen files (`app/package.json`, `AGENTS.md`, `docs/qa/cpm-correctness-matrix-2026-12-29.md`, Gantt Spider views). Checks that must pass: typecheck, ts-ratchet, design-tokens, rules, dead, build, warp-ops E2E 100% green.

# Warp OPS integrated E2E (Track 16)

| Item | Status | Evidence |
| --- | --- | --- |
| Aside E2E 1440×900 & 390×844 | done | `app/scripts/test-parity-warp-ops-e2e-ui.mjs` 71 passed, 0 failed |
| Human Gate on `humanGate` flag | done | `app/src/views/simple/workflowRunner.ts` |
| Mobile blueprint tree testids | done | `PlannerWorkflows.tsx` `wf-tree-<id>` |
| Live preview mobile paper | done | `live-report-preview.css` |
| QA report | done | `docs/qa/warp-ops-integrated-e2e-2026-12-29.md` |
| Mobile ScenarioMatrix with 0 rows | part open | Compare disabled until a scenario is saved |
| Site Progress xlsx file on disk | open | Aside download `saveAs` canceled |

## Exact next step

Merge the Track 16 PR after CI. Optional: headed Aside click-through of Site Progress import once download persistence is fixed in Aside.

## Open decisions

- Keep ScenarioMatrix Compare disabled with 0 rows (recommended) vs auto-creating a demo scenario on mobile.

## Known failures / not checked

- Not a live headed Aside.app session on the owner desk (Playwright launched the Aside executable headless).
- Track 12/13/Phase 27 files not touched. CommandPalette.tsx not touched.
