# Handoff: Simple Mode Real Scheduling Workbench (`SMW-01`..`SMW-36`)

Updated: 2026-12-16 · Stage 1 (Audit + Spekin Plan + Roadmap + PRD + `/spec-to-canvas`) complete on branch `feat/simple-mode-real-work-canvas`.

## Continue Prompt

```
Repo: yravg/yravgSolvarium
Base branch: main (after PR for feat/simple-mode-real-work-canvas merges)
Read first:
  1. docs/plans/simple-mode-real-work.plan.md (honest audit matrix + architecture + 6 waves)
  2. docs/requirements/simple-mode-real-work.prd.md (SMW-01..SMW-36)
  3. docs/roadmap/simple-mode-real-work.md (wave sequencing)
  4. docs/design/simple-mode-real-work-canvas/canvas-states.json (24 buildable states)
  5. docs/design/simple-mode-real-work-canvas/project/Main.dc.html (6 boards SMW-01..SMW-06)
Next step: Run /canvas-to-app Wave 1 (SMW-01..SMW-06, SMW-25, SMW-30, SMW-36): native SimpleWorkbench tab host, in-place Project Switcher, curated EPCI/T&I demo (demoEpciTi.js), drag-drop import, Baseline/Snapshot, persistent Undo/Redo + live Schedule Health strip with WASM badge. Then fan out Waves 2–6 in parallel.
Checks (Node v24.24.0, from app/):
  npm run test:prd-record ; npm run test:rules ; npm run test:design-tokens ; npm run test:fast ; npm run build
  + Playwright E2E proving every state in canvas-states.json with 0 page errors & 0 overflow.
```

## Status Table

| Item | State | Evidence |
|---|---|---|
| Honest Simple Mode Audit (`3f2209ee1`) | done | `docs/plans/simple-mode-real-work.plan.md` + 5 Before screenshots (`1600×900`) in `docs/design/simple-mode-real-work-canvas/project/img/` |
| Stage 1 Plan & Roadmap | done | `docs/plans/simple-mode-real-work.plan.md`, `docs/roadmap/simple-mode-real-work.md` |
| Stage 2 PRD (`SMW-01`..`SMW-36`) & Registry | done | `docs/requirements/simple-mode-real-work.prd.md`, `prd-record.json`, `PRD-RECORD.md`; `npm run test:prd-record` passes |
| Stage 3 `/spec-to-canvas` Boards (`SMW-01`..`SMW-06`) | done | `docs/design/simple-mode-real-work-canvas/` (`Main`, `Index`, 6 boards, 36 stories, 24 states); `lint_boards` 6/6, `render_boards` 8/8 (`0` overflow, `0` broken images, `0` console errors), `slop-scan` score 93 (A) / 0 errors, WCAG AA/AAA `5.59:1`..`17.93:1` |
| Waves 1–6 Implementation (`/canvas-to-app`) | open | Not started (strictly isolated out of Stage 1 PR) |

## Canvas

- **Generator (single source of truth):** `docs/design/simple-mode-real-work-canvas/build.mjs` (`boards-p1.mjs`, `boards-p2.mjs`, `kit.mjs`, `sample-epci-ti.js`)
- **Built boards:** `docs/design/simple-mode-real-work-canvas/project/Main.dc.html`, `Index.dc.html`, `SMW-01`..`SMW-06`
- **State manifest:** `docs/design/simple-mode-real-work-canvas/canvas-states.json` (6 boards, 24 buildable states)
- **Rebuild locally:** `node docs/design/simple-mode-real-work-canvas/build.mjs`

## Scope Isolation

Zero files in `app/src/**` or `engine-rs/**` were edited in this Stage 1 PR so it merges cleanly alongside parallel UI/engine PRs.
