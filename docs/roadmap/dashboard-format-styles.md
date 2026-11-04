# Roadmap: Dashboard Format pane, chart styles and uiux charts (DFS)

PRD: [../requirements/dashboard-format-styles.prd.md](../requirements/dashboard-format-styles.prd.md). Live state: [../handoff/dashboard-format-styles.md](../handoff/dashboard-format-styles.md).

## Goal

Planners shape every chart like in Power BI. Boards use the 12 uiux styles (A1-A6, B1-B6), including dense ones. Our schedule charts are published on uiux.yraveragehub.io.

## Gap list (2026-11-04)

- No Format tab. `options.colors` and `options.height` are stored but never set or read.
- Hex colours and px font sizes are fixed in `Chart.jsx`. Density is fixed in `board.css`. No dark mode.
- 11 of 25 forms fall back to lines or stacked columns.
- No schedule chart exists in `E:\dev\yravgUIUX`.

## Steps

| # | Step | Acceptance (observable) |
|---|---|---|
| 0 | Canvas: Format pane, style picker, new forms, uiux item pages (canvas-to-app-html) | Boards lint and render; owner review |
| 1 | Style tokens: token table for the 12 styles x skins x light/dark; Chart.jsx and board.css read variables; exports follow the style | Check script finds no hex or fixed font size in Chart.jsx; A1 looks the same as today (screenshot diff) |
| 2 | Format block in the description: `normalizeDescription` validates `format` (series, axes, legend, title, conditional colours, sort / top N, tile look) | Unit tests: known keys kept, unknown dropped, bounds enforced |
| 3 | Format tab in WidgetEditor with live preview and one undo step per change | UI test: change, undo, save as template, reapply |
| 4 | Renderer reads `format`: series colour / type, labels, axes, legend, top N, conditional colours | Renderer test per option |
| 5 | Cross-filter, tile filters, Switch chart, rich tooltips | UI test: click a bar, other tiles filter, Esc clears |
| 6 | Real drawings for every FORM_KEYS form (DFS-030) | Renderer test: 25 of 25, none fall back |
| 7 | New dense forms (DFS-031): heatmap, small multiples, sparkline table, bullet, KPI with sparkline | Catalogue fixture value checks |
| 8 | uiux items in yravgUIUX (DFS-040), one item per commit on that repo's main | `node src/affect/build.mjs <section>/<name>` green per item |
| 9 | Shared fixture test app vs uiux (DFS-041) | Same series in both |
| 10 | Format painter, Skedy / door `format` args, style in templates and Showcase (DFS-009, 010, 024) | Agent eval cases; template round trip |

## Order

0, then 1 alone (it touches the shared chart files), then 2 to 5 (editor) in parallel with 6 and 7 (renderer files), then 8 and 9, then 10.

## Open questions

See PRD section 9 (default style, cross-filter default, port vs import, skins).
