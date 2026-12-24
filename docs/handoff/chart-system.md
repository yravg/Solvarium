# Shared chart presentation | 24 December 2026

The browser and server pin `yravg-extensions` at `70580ba`. The package exports `@yravg/extensions/charts` and `@yravg/extensions/charts.css`. See its `docs/standards/charts.md` for the theme and legend contracts. No change to project data, stored formats or chart IDs. Other products can adopt the package separately.

## Dashboard contract

- Dashboard > Executive project summary > Style. `styles.js` maps shared colours to local variables and retains page, tile, skin and density settings. Classic now uses 11 px or larger labels and preserves the 60 px grid pitch. `board.css` imports the scoped CSS. `forms/kit.jsx` uses measured box width to wrap keys.
- F11 / F12: `Inspection.jsx` maps pointer coordinates and arrow keys to the time or category index. Home/End jump, Page Up/Down scroll, Escape dismisses. Enter or Space forwards the original mark and modifier keys. Tooltips show missing values separately from zero. `forms/time.jsx` uses the plotted signs, stacked endpoints and 0-100 probability units. `forms/dist.jsx` reserves space for percentile labels and draws guides to the cumulative line.
- F13: the sparkline table switches to stacked rows under 340 px. Printing draws all selected series, not just those that fit on screen. Progress at zero has no coloured bar.
- Dashboard > Export > PDF. `print.css` measures the hidden grid before printing; named A3 landscape pages repeat the sheet count. Print follows the light or as-displayed setting. Use synthetic inputs only in visual evidence.

## Checks (Node 24, app/)

Run `node scripts/test-chart-inspect-ui.mjs`, `node scripts/test-chart-system-ui.mjs`, `node scripts/test-chart-distribution-ui.mjs`, `node scripts/test-dense-detail-ui.mjs` and `node scripts/test-dashboard-print.mjs`. Run the UI fixtures serially to avoid a shared Vite cache race. The print regression checks one and four sheets, labels, all six spark rows, 12 plots, page counts and searchable text. `npm run test:dash-forms-ui` checks the 32 × 13 × 2 matrix. Use an isolated offline Vite server and `UI_URL` for the gallery, style and format scripts. Keep the general Bombadil property suite separate from the dashboard checks.

## Verification boundary

The chart matrix, 206 dashboard workflow assertions, inspection and print fixtures, typecheck, design tokens, rules, engine, CPM and production build passed. The broader randomized UI gate is not green: a grid Undo sequence also failed on unchanged 75752cf1e, and two dialog-focus findings outside Dashboard diverged on replay. The focus trace was handed to the agent already covering that area. No application focus or Undo guards were relaxed here.
