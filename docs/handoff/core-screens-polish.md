# Handoff: Core Planner Screens Polish (Spec-to-Canvas Owner Review)

## Continue Prompt

```text
Repo: yravg/Solvarium | Branch: yravg/core-screens-polish (Draft PR, docs-only — DO NOT merge or edit app code until owner picks options)
Read first:
  1. docs/handoff/core-screens-polish.md
  2. docs/ux/core-screens-audit-2026-12-18.md
  3. docs/design/simplify-2026-12-18/core-screens/SPEC.md
  4. docs/design/simplify-2026-12-18/core-screens/canvas-states.json
Open boards locally: open docs/design/simplify-2026-12-18/core-screens/index.html
Next step (after owner approves chosen option per board S01–S05):
  Implement the approved option(s) in GanttTab, DataTab, InspectorBody/InspectorPanel, Reports, and Ribbon (coordinating S05 Ribbon labels with simplify-nav), keeping 0 features hidden behind "More", then pass npm run test:design-tokens, npm run test:core, npm run build, and Playwright 1440×900 + 390×844 geometry verification.
```

---

## Status Summary (2026-12-18)

| Deliverable | Status | Path / Evidence |
|---|---|---|
| Live UX Audit (impeccable / tastestack / WCAG AA) | **Done** | `docs/ux/core-screens-audit-2026-12-18.md` (Before composite `5.4/10` → Target `8.9/10`; `0` slop errors; all palette pairs pass WCAG AA `>= 4.5:1`) |
| Short Spec + Screen/Feature Matrix (`S01`–`S05`, `CSP01`–`CSP17`) | **Done** | `docs/design/simplify-2026-12-18/core-screens/SPEC.md` |
| Interactive `/spec-to-canvas` HTML Boards (real chrome, Before + 2–3 options, zero "More" hiding) | **Done** | `docs/design/simplify-2026-12-18/core-screens/index.html` → `project/{Main,S01..S05}.dc.html` + `build.mjs` + `canvas.json` |
| State Manifest (`canvas-states.json`) | **Done** | `docs/design/simplify-2026-12-18/core-screens/canvas-states.json` (`5/5` boards pass `lint_boards.mjs`, `16` states) |
| Aside Usability Findings `S2`, `S5`, `S6` | **Done (on boards)** | `S01` Track zone (`CSP15`: Baseline/Update Progress/Look-Ahead visible on Gantt), `S05` Report fold (`CSP16`: Recent Exports at `y=180`) & Ribbon alignment + SolvaHealth definition (`CSP17`) |
| Playwright Render & Toggle Verification | **Done** | `6/6` HTML files (`Main` + `S01`–`S05`), all `16` states clicked: `0` broken images, `0` horizontal overflow, `0` console/page errors |
| App Code Implementation | **Pending owner decision** | Zero app code modified per owner's 12:56 directive |

---

## Recommended Options (One-Line Reasons for Owner Decision)

- **S01 (Gantt View + Aside S2):** **Option A — Grouped Labelled Zones + Visible Track Zone** — Keeps every Gantt tool plus `Baseline`, `Update Progress`, and `Look-Ahead` visible in 5 scannable 28 px zones with zero "More" menu.
- **S02 (Data Tab):** **Option A — Single-Row Toolbar + Role Column Presets** — Reclaims 65+ px of vertical table space and raises row height from 25 px to 32 px while keeping `PERT & Crash` 1 click visible.
- **S03 (Activity Inspector):** **Option A — 5 Named Sections + Counted Advanced** — Replaces 10 fragmented/duplicate cards with `Overview / Dates / Relationships / Resources / Progress` plus a counted `Advanced (Codes · UDFs · P6)` header.
- **S04 (Status Bar & Mobile 390×844):** **Option A — 3-Metric Persistent Status Strip** — Shows `Data Date` (clickable → `F218`), `Project Finish`, and `Critical Count` (clickable → critical filter) identically on Gantt and Data tabs with `0` overflow on 390×844.
- **S05 (Report Fold S5 & Ribbon S6):** **Option A — 2-Column Report + Aligned Plain Labels** — Brings `Recent Exports` above the fold (`y=180` vs `y=1161`) and aligns Plan/Schedule/Analyse/Assist labels with real destinations + defines SolvaHealth inline.

## What Was Not Checked / Open Risks
- No app code was modified or deployed (strictly docs-only draft PR pending owner sign-off).
- `S05` Ribbon label changes (`CSP17`) overlap `simplify-nav`'s top-shell scope; coordinate before implementing after owner approval.
