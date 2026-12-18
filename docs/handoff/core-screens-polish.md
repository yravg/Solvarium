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
| Short Spec + Screen/Feature Matrix (`S01`–`S06`, `CSP01`–`CSP21`) | **Done** | `docs/design/simplify-2026-12-18/core-screens/SPEC.md` |
| Round-2 Self-Contained `/spec-to-canvas` HTML Boards (base64 inlined, true 1:1 scale, classic full menubar + toolbar + 01..07 workflow bar + Old/New UI toggle) | **Done** | `docs/design/simplify-2026-12-18/core-screens/project/{Main,S06,S01..S05}.dc.html` + `index.html` + `build.mjs` + `canvas.json` (`0` external image refs) |
| State Manifest (`canvas-states.json`) | **Done** | `docs/design/simplify-2026-12-18/core-screens/canvas-states.json` (`6/6` boards pass `lint_boards.mjs`, `20` states) |
| Aside Usability Findings `S2`, `S5`, `S6` | **Done (on boards)** | `S01` Track zone (`CSP15`), `S05` Report fold (`CSP16`) & Classic Menubar / SolvaHealth definition (`CSP17`), `S06` 7-stage Workflow Bar (`CSP18`–`CSP21`) |
| Playwright Render & Toggle Verification | **Done** | `7/7` self-contained HTML files (`Main` + `S01`–`S06`), all `20` states clicked: `0` broken images, `0` horizontal overflow, `0` console/page errors |
| App Code Implementation | **Pending owner decision** | Zero app code modified; docs-only draft PR `#132` |

---

## Recommended Options (One-Line Reasons for Owner Decision)

- **S06 (Planner Workflow Bar + Old/New UI Toggle):** **Option A — Full-Width Numbered Stages (`ol.sp-stl`)** — Gives planners a 01→07 end-to-end roadmap with live schedule status at true 1:1 scale directly below the classic full menubar + labelled toolbar + persistent `Old UI / New UI` toggle.
- **S01 (Gantt View + Aside S2):** **Option A — Grouped Labelled Zones + Visible Track Zone** — Keeps every Gantt tool plus `Baseline`, `Update Progress`, and `Look-Ahead` visible in scannable labelled zones under the full classic menubar + workflow bar.
- **S02 (Data Tab):** **Option A — Single-Row Toolbar + Role Column Presets** — Reclaims 65+ px of vertical table space and raises row height from 25 px to 32 px while keeping `PERT & Crash` 1 click visible.
- **S03 (Activity Inspector):** **Option A — 5 Named Sections + Counted Advanced** — Replaces 10 fragmented/duplicate cards with `Overview / Dates / Relationships / Resources / Progress` plus a counted `Advanced (Codes · UDFs · P6)` header.
- **S04 (Status Bar & Mobile 390×844):** **Option A — 3-Metric Persistent Status Strip** — Shows `Data Date` (clickable → `F218`), `Project Finish`, and `Critical Count` (clickable → critical filter) identically on Gantt and Data tabs with `0` overflow on 390×844.
- **S05 (Report Fold S5 & Ribbon S6):** **Option A — 2-Column Report + Aligned Plain Labels** — Brings `Recent Exports` above the fold (`y=180` vs `y=1161`) and aligns Plan/Schedule/Analyse/Assist labels with real destinations + defines SolvaHealth inline.

## What Was Not Checked / Open Risks
- No app code was modified or deployed (strictly docs-only draft PR pending owner sign-off).
- `S05` Ribbon label changes (`CSP17`) overlap `simplify-nav`'s top-shell scope; coordinate before implementing after owner approval.
