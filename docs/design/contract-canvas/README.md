# Contract tab design canvas (CT-02)

Interactive HTML canvas of every Contract tab screen on the real app chrome. After only: the app has no Contract tab, so there is no Before. All data is a synthetic sample. PRD `docs/requirements/contract-tab.prd.md`, roadmap `docs/roadmap/contract-tab.md`. No app code until the owner approves.

| Path | What |
|---|---|
| `build.mjs` | Writes `index.html` (one generator, one file). Run `node docs/design/contract-canvas/build.mjs` |
| `index.html` | The canvas: cover, coverage matrix, 13 boards, light / dark toggle, state buttons per board |
| `render.mjs` | Renders at 1440, 1024, 390 (light) and 1440 dark to `renders/` (gitignored); reports overflow, broken images, errors. Needs `npm ci` in `app/` (playwright) |
| `assets/` | Real chrome slices (title + tab row, rail, status bar) copied from `home-tab-canvas/project/img/` |

Chrome is a screenshot of today's app, so the Contract tab, the Contract rail icon and the ribbon are drawn on it and marked NEW (marker T on the tab row). The app has no dark theme: CT13 uses proposed dark tokens and inverts the chrome images as an approximation.

## Boards

CT01 overview and sub-nav (+ export menu) · CT02 Agreement · CT03 Milestones + LD · CT04 LD terms panel · CT05 Exhibit A · CT06 Exhibit C and checklist · CT07 Exposure (normal, cap reached) · CT08 Notices + EoT · CT09 Empty state (+ sample) · CT10 Loading, save error, draft LD, no calendar · CT11 Narrow 390 px · CT12 Where F130 to F133 plug in · CT13 Dark and long content at 1024 px.

## Story coverage (story to board)

| Story | Boards |
|---|---|
| CT-S1 Agreement | CT02, CT09, CT11 |
| CT-S2 Milestones and LD rate with refs | CT03, CT10, CT11, CT13 |
| CT-S3 LD terms | CT04 |
| CT-S4 Exhibit A | CT05 |
| CT-S5 Exhibit C | CT06 |
| CT-S6 Exposure | CT01, CT07, CT10, CT13 |
| CT-S7 Notices | CT08 |
| CT-S8 EoT and TIA hooks | CT08 |
| CT-S9 Scenario link | CT01, CT09 |
| CT-S10 Export | CT01 |
| CT-S11 Library corrections | CT02 (verify tags only; the data work has no screen) |
| D4 Host F130 to F133 | CT12 |

Open owner decisions shown on the boards: tab group (Analyse or Plan), F number and Go key, dark theme.
