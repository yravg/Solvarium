# Roadmap: Simple Mode Real Scheduling Workbench (`SMW-01`..`SMW-36`)

- **Owner:** Enrico
- **Updated:** 2026-12-16
- **Plan:** [../plans/simple-mode-real-work.plan.md](../plans/simple-mode-real-work.plan.md)
- **PRD:** [../requirements/simple-mode-real-work.prd.md](../requirements/simple-mode-real-work.prd.md)
- **Design Canvas:** [../design/simple-mode-real-work-canvas/project/Main.dc.html](../design/simple-mode-real-work-canvas/project/Main.dc.html)
- **Handoff:** [../handoff/simple-mode-real-work.md](../handoff/simple-mode-real-work.md)

## Wave Summary

| Wave | Milestone | PRD Rows | Status | Branch / PR | Proof |
|---|---|---|---|---|---|
| **Stage 1 (Spekin 1–3)** | Honest Audit + Plan + Roadmap + PRD (`SMW-01`..`SMW-36`) + `/spec-to-canvas` Boards (`SMW-01`..`SMW-06`) | `SMW-01`..`SMW-36` (spec & canvas) | **in_progress** | `feat/simple-mode-real-work-canvas` | `lint_boards`, `render_boards`, `slop-scan`, `contrast`, `test:prd-record`, `test:rules`, `test:design-tokens`, `test:fast` |
| **Wave 1** | Project Lifecycle, EPCI/T&I Demo, Drag-Drop Import, Baseline, Undo/Redo, Live Health Strip & Native Tab Host | `SMW-01`..`SMW-06`, `SMW-25`, `SMW-30`, `SMW-36` | planned | TBD (`/canvas-to-app`) | Unit tests + Playwright E2E import/demo/baseline/undo + state gate |
| **Wave 2** | Workable Simple Gantt (Authoring, Inline Edit, Link/Unlink, Quick Filters, `F9` WASM Schedule, Classic/Modern + 5 Themes) | `SMW-07`..`SMW-12` | planned | TBD (`/canvas-to-app`) | Playwright E2E authoring/F9/filter/theme + `test:design-tokens` |
| **Wave 3** | Interactive Resources Tab (Histogram, Inline Capacity/Assign) + Inline `Now ↔ Levelled` Diff Tab | `SMW-13`..`SMW-18` | planned | TBD (`/canvas-to-app`) | Playwright E2E overload → level → inline diff → Apply → Undo |
| **Wave 4** | Client/Boss-Ready Reports & Export Studio (Executive Brief PDF, 2W/3W/4W Lookahead, S-Curve/Variance `.xlsx`, `.xer`/`.xml`/`.csv`) | `SMW-19`..`SMW-24` | planned | TBD (`/canvas-to-app`) | Export integrity tests + Playwright download checks |
| **Wave 5** | Live `+` Tabs (DCMA-14 Checks click-to-focus, KPI Dashboard, Timeline, Data Grid) | `SMW-26`..`SMW-29` | planned | TBD (`/canvas-to-app`) | Live math assertions (0 stub data) + Playwright navigation |
| **Wave 6** | Actionable Skedy Copilot (6 Daily Playbooks, Proposal/Diff Cards, Deterministic Offline Fallback, Resizable/Collapsible Pane) | `SMW-31`..`SMW-35` | planned | TBD (`/canvas-to-app`) | Offline playbook unit suite + Playwright resize/collapse/Apply/Undo |
| **Wave 7 (Deploy)** | Combined Main Gate + Tailscale Desk & Production Deploy | All 36 rows | planned | `main` | Full `npm test`, `npm run build`, live Tailscale smoke check |

## Delivery Sequence & Dependencies

```text
Stage 1 (Docs + PRD + /spec-to-canvas)
   └──► Wave 1 (Project Lifecycle + Native Tab Shell)
           ├──► Wave 2 (Simple Gantt Workbench)
           ├──► Wave 3 (Resources + Inline Now <-> Levelled)
           ├──► Wave 4 (Reports & Export Studio)
           ├──► Wave 5 (Checks, Dashboard, Timeline, Data)
           └──► Wave 6 (Skedy Playbooks + Offline Fallback + Resizable Chat)
                   └──► Wave 7 (Combined Gate & Live Deploy)
```

Waves 2, 3, 4, 5, and 6 are designed to run in parallel after Wave 1 lands the native Simple Mode tab host (`SimpleWorkbench.jsx`), each owning isolated view files so parallel `/canvas-to-app` workers do not collide.
