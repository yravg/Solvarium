# Dashboard Format pane, chart styles and uiux charts (DFS)

Status: DRAFT 2026-11-04, owner asked for "PRD first". Builds on the Dashboard (DSH, [dashboard.prd.md](dashboard.prd.md)), which is complete on main.
Plan: [../roadmap/dashboard-format-styles.md](../roadmap/dashboard-format-styles.md). Live state: [../handoff/dashboard-format-styles.md](../handoff/dashboard-format-styles.md).

## 1. Problem

A planner can choose a chart's data and its form, but not how the chart looks. Colours, fonts, spacing and gridlines are fixed in code. The only choices are title, units, decimals and thresholds. Tools like Power BI let the reader shape every visual: series colours, axes, labels, legend, conditional colours, sort and top N, and filtering by clicking a bar. Without that, dashboards made in Solvarium all look the same and are hard to fit to a client report.

Two further gaps:
- The charts have one look. The uiux library (uiux.yraveragehub.io, source `E:\dev\yravgUIUX`) has 12 styles (A1-A6, B1-B6), and the dashboard cannot use them.
- Our schedule charts (banana curve, histogram, S-curve, milestone stepper, DCMA bars) are missing from that library, so other yraverage products cannot reuse them.

## 2. Evidence (code facts, 2026-11-04)

- Description options today: `followFilters`, `units`, `decimals`, `colors`, `thresholds`, `height` (`app/src/dashboard/describe.js:55-71`).
  - `colors` and `height` are stored, but no editor field sets them.
  - Nothing reads `height`.
- WidgetEditor tabs: Data, Form (8 forms), Options (title, units, decimals, thresholds, follow filters, show on Gantt) (`app/src/dashboard/WidgetEditor.jsx`).
- Chart colours are hard-coded (`Chart.jsx:10-11`). Pie slices ignore `colors`. SVG font sizes are fixed at 8.5-17 px. Board density is fixed: 52 px rows, 8 px gap, 30 px tile header (`board.css`). There is no dark mode, and PNG/SVG export assumes white.
- 25 forms are in `FORM_KEYS` (`describe.js:10-11`). About 10 are drawn by their own code. `scurve`, `flow`, `availability`, `probtrend`, `distribution`, `scatter`, `trigger`, `timeloc`, `network` and `ganttstrip` fall back to lines. `waterfall` falls back to stacked columns. `tornado`, `progress` and `chips` share one bar look.
- uiux styles (from `E:\dev\yravgUIUX`):
  - A1 = our own (`<name>.tsx`); B1 = the affectUI port (`<name>.t1.tsx`).
  - A2-A5 = t2-t5 and B2-B5 = t6-t9, in four directions: Ledger (dense, 13 px, tabular figures, 1 px lines), Editorial (serif, big numerals, hairlines), Console (mono, status glyphs), Tactile (round, soft shadow, pills). A6 = t10 and B6 = t11: Poster (heavy weight, hero number, 2 px ink frame).
  - The site already carries kpi-chart, breakdown-chart, kpi-board and metrics-dashboard in all 12 styles.
  - Items are found by folder scan (`src/affect/build.mjs`, `src/part_affect.py`).
  - Shared tokens and 4 skins (buds, tide, neutral, blu) with light and dark: `assets/brand.css`.
- Owner request (2026-11-04): "add more ways to edit the charts to the user liking just like how PowerBI do that", "more dense and different kind of style of charts", "A1-A6 and B1-B6 styles ... same like uiux.yraveragehub.io", "put our made charts to uiux.yraveragehub.io as well on E:\dev\yravgUIUX".

## 3. Users

- **Primary:** a project planner or controls lead who builds a dashboard for a client or a management meeting, and wants it to match the company look.
- **Secondary:** the reader of a shared board, who wants to filter by clicking and change the view without editing it; and other yraverage products, which reuse the charts from the uiux library.
- **Not for:** report designers who need pixel-exact print layouts (PDF export stays as today), and Power BI file import (`.pbix`).

## 4. Approaches

- **A. One description, a style layer and a Format block (recommended).**
  - Format choices go into the widget description as a new `format` block, so templates, Skedy, the doors and Showcase share all carry them.
  - Styles are token sets. The existing Chart.jsx reads them from CSS variables, instead of fixed hex and pixel values.
  - The uiux library gets standalone ports of our charts, built from the same token names.
  - Trade-off: two code copies of a chart (app and uiux), kept equal by a shared fixture test.
- **B. Move every chart into yravgUIUX and import it in the app.** One source, but the app would depend on a sibling repo, and uiux allows only `react` plus `_shared` with its own CSS rules. Rejected: it breaks both repos' rules and the app's single-file build.
- **C. Use a chart library (e.g. ECharts) for styling and editing.** Many options at once, but it means a new dependency, a second look that the uiux styles cannot reach, and day-grid values we would have to map again. Rejected (ladder: installed code first).

## 5. Hypothesis and metrics

We believe a Format pane, 12 page styles and real drawings for every catalogue form will let planners make client-ready dashboards without leaving Solvarium. We will know we are right when:
- a planner restyles a template to a client's colours and density in under 2 minutes (timed UI walk);
- every catalogue form has its own drawing (renderer test: 25 of 25);
- the same chart shows in the app and on uiux.yraveragehub.io in every style, with the same values (fixture test).

## 6. Requirements

### 6.1 Format pane (Power BI-like)

| ID | Requirement | Acceptance |
|---|---|---|
| DFS-001 | The widget editor gets a **Format** tab, next to Data, Form and Options. Every change shows in the live preview and saves in `description.format` as one undo step. | Edit, then undo, restores the tile; `normalizeDescription` keeps `format` and drops unknown keys |
| DFS-002 | **Series:** colour per series (picker plus the style palette), line or column per series (combo chart), line width, markers on or off, data labels on or off with their position. | A banana tile with a red late curve and labels on renders that way and survives save, export and template |
| DFS-003 | **Axes:** min, max and step (auto by default), gridlines on or off, number format (thousands, millions, %), axis title, date format on time axes, a second y axis for one series. | A values tile with min 0 and max 500 clamps the axis; a second axis draws on the right |
| DFS-004 | **Legend and title:** legend top, bottom, right or hidden; title, subtitle and footnote; title alignment. | Each position renders; hidden leaves the plot full width |
| DFS-005 | **Conditional colours:** colour bars or KPI cells by rules (value above / below / between, or a 3-colour scale). This extends today's `thresholds`. | A float histogram colours bars under 5 days red |
| DFS-006 | **Sort and top N:** sort by value or name, ascending or descending; top or bottom N with an "Other" group. | A ranked tile with top 5 shows 5 bars plus Other |
| DFS-007 | **Tile look:** background, border, shadow, corner radius, padding density (compact, normal, roomy) and height (wires up today's unused `options.height`). | The roomy setting adds space only inside that tile |
| DFS-008 | **Interaction:** clicking a mark filters the other tiles on the page (cross-filter, with a per-tile off switch); a tile-level filter on top of the page filters; "Switch chart" keeps the data and changes the form; tooltips show every series at the hovered point. | Click a WBS bar, and the other tiles show that WBS; Esc clears it; the viewer gets the same, read only |
| DFS-009 | **Format painter:** copy one tile's format to other tiles or the whole page. | Painted tiles match the source format, and their data is unchanged |
| DFS-010 | Skedy can set format ("make the late curve red", "hide the legend", "top 5 only") through the existing proposal card. The doors get the same `format` arguments. | Agent eval cases pass; nothing changes before Accept |

### 6.2 Chart styles (uiux A1-A6, B1-B6)

| ID | Requirement | Acceptance |
|---|---|---|
| DFS-020 | A **page style** picker with the 12 uiux styles, plus a per-tile override. The style sets font family and sizes, density (row height, gaps, tile padding), radius, line weights, shadow, palette and motion. | Switching the page from A1 to A2 (Ledger) makes the tiles dense, 13 px and tabular, with no shadow |
| DFS-021 | Styles come from one token table that uses the uiux token names (`--font`, `--mono`, `--line`, `--line-strong`, `--acc`, ...) and the uiux skins (buds, tide, neutral, blu). Chart.jsx and board.css read variables; no hex or px literal remains in the chart drawing code. | A check script fails on a hex colour or fixed font size in `app/src/dashboard/Chart.jsx` |
| DFS-022 | Light and dark for every style. The PNG, SVG and PDF exports draw the chosen style and mode. | A dark Console page exports a dark PNG |
| DFS-023 | **Dense mode** (the Ledger direction) fits at least 1.5x more tiles on one 1528 px screen than today's default, and stays readable (text at 11 px or more, contrast 4.5:1). | Measured on the Executive summary template |
| DFS-024 | A style is part of the page and of templates; a template keeps its style; Showcase share carries the style name. | Save as template, then apply on another project, and the style is the same |

### 6.3 More kinds of charts

| ID | Requirement | Acceptance |
|---|---|---|
| DFS-030 | Each form in `FORM_KEYS` gets its own drawing. That includes S-curve with the planned / actual / forecast set, flow above and below zero, availability vs demand, probability trend, distribution (histogram plus cumulative %), scatter (finish vs cost), trigger, time-location, network, Gantt strip, waterfall and tornado. | A renderer test draws every form from its catalogue fixture, and no form falls back |
| DFS-031 | New dense forms: heatmap (WBS x period), small multiples (one mini chart per WBS / crew), sparkline table (one row per item with a sparkline and KPIs), bullet chart (actual vs target vs band), and a KPI card with a trend sparkline. | Each is in the catalogue with a query and a fixture value check |
| DFS-032 | Every form honours the Format pane and the styles from 6.1 and 6.2. | The renderer test runs each form in all 12 styles without overflow |

### 6.4 Charts on uiux.yraveragehub.io

| ID | Requirement | Acceptance |
|---|---|---|
| DFS-040 | Our charts go into `E:\dev\yravgUIUX` as uiux items, in all 12 styles. Each item follows that repo's rules: `<name>.tsx`, `.t1`-`.t11` files with their `.json` sidecars, tokens only, `react` plus `../_shared` only, `Demo` export, accessibility. First set: schedule-chart (banana, S-curve, histogram, flow), milestone-stepper, dcma-bars, sparkline-table, heatmap, and a schedule-dashboard block. | `node src/affect/build.mjs <section>/<name>` passes for each item, and the site lists them |
| DFS-041 | The uiux items and the app charts draw the same values from one shared fixture (a synthetic schedule, no client data). | A fixture test compares the series of both |
| DFS-042 | The app's Dashboard uses the uiux style names directly (DFS-020), so a board looks the same as the library item. | Side-by-side screenshots for each style |

## 7. Scope

- **MVP:** DFS-001..008, DFS-020..023, DFS-030 for S-curve, scatter, distribution and waterfall, and DFS-040 for schedule-chart in all 12 styles.
- **Later:** DFS-009, DFS-010, DFS-024, DFS-031, DFS-041, DFS-042, and the rest of DFS-030.
- **Out of scope:**
  - `.pbix` import;
  - DAX-like measures (the query stays the DSH description);
  - custom visuals written by users (add-in code tiles cover that, DSH-041);
  - a pixel-exact print designer.

## 8. Milestones

| # | Milestone | Outcome | Status |
|---|---|---|---|
| 0 | Canvas (canvas-to-app-html, Before / After) | Format pane, style picker in 12 styles, new chart forms, uiux item pages | pending |
| 1 | Style tokens | Chart.jsx and board.css read tokens; 12 style sets plus skins and dark; exports follow the style | pending |
| 2 | Format pane | DFS-001..008 in the editor and the renderer | pending |
| 3 | Chart forms | DFS-030 for every form, then DFS-031 | pending |
| 4 | uiux items | DFS-040 in yravgUIUX (its own main branch and rules), DFS-041 fixture | pending |
| 5 | Agent and painter | DFS-009, DFS-010, DFS-024 | pending |

Order: 0, then 1, then 2 and 3 in parallel (editor files vs renderer files), then 4 (needs the tokens from 1), then 5.

## 9. Open questions

- [ ] Default page style for new and existing boards: A1 (our own, closest to today's look) or B1 (affectUI, the house look of other pages)? Proposed: A1, so existing boards look unchanged.
- [ ] Cross-filter on by default (as in Power BI), or off until a reader turns it on? Proposed: on.
- [ ] Are the uiux items a standalone port (repo rule: only `react` + `_shared`), with the shared fixture keeping them equal, or should the app import from uiux later? Proposed: port, with the fixture.
- [ ] Should the style picker also offer the 4 uiux skins (buds, tide, neutral, blu), or only the app's own colours? Proposed: offer the skins.

## 10. Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Two chart copies (app and uiux) drift | medium | wrong numbers in the library | DFS-041 fixture test in both repos |
| Dense styles become unreadable | medium | users turn them off | DFS-023 floors (11 px, 4.5:1); a11y check in the renderer test |
| Format options bloat descriptions and templates | low | big files | `normalizeDescription` keeps only known keys; the 256 KB template cap stays |
| Other sessions edit `Chart.jsx` / `board.css` at the same time | medium | merge conflicts | coord claims; milestone 1 lands first and alone |
| The yravgUIUX repo rules differ (auto push after an hour, main only) | low | surprise pushes | follow its CLAUDE.md; one item per commit |

---
*Status: DRAFT, requirements only. Implementation plan in the roadmap.*
