# Mock spec: group plan (projects, U01, dash, data)

Measured at 1600 x 900 on :33044, Riverside Depot loaded. Scores 0 to 5, 5 is good. `audit.json` only saw `home-tabs` on Projects and one tile area on Dashboard and one row on Data, so font sizes, selects and inputs below are re-measured on the whole page root (`pages/plan/probe2.json`).
All four artboards rendered through the local dc-runtime: no console error, no clipped text without a title, nothing wider than 1288, at most 4 font sizes. Target type scale: 22 (one main figure), 16 (page title, tile value), 12 (body), 11 (meta, headers).
Reading taken on U01: "has no changes" means the revamp never reached it, so it is mocked (the roadmap also says both are mocked). If the owner meant "leave it", drop `ProjectWindow.dc.html`; nothing else depends on it.

## Projects home

- Tab id: `projects`. Verdict: **redesign**.
- Artboard: `canvas/project/Projects.dc.html`. Shelf tabs switch (All, My projects, Templates, Demos, Portfolios and documents).

| Criterion | Score | Evidence |
|---|---|---|
| Hierarchy | 2 | Three stacked boxes before the shelf: header, "Get started", "Open now". Three teal primaries (+ New project, Import XER, Open Gantt). Shelf starts at y 500 of 900; only the tops of Blank project and Tutorial show. |
| Density | 2 | 22 entries take 2662 px; 4 cards a row with an 84 px preview band. |
| Library match | 3 | Shelf tabs with counts follow the Files screen. Native `select` for Sort and Demo project; own `.dc-btn`, `.project-card`, dashed box for the empty state. |
| Ribbon duplication | 2 | Import, New, Open demo each appear twice on the page itself; Blank project repeats + New project. Ribbon Plan already has Projects, Open, Storage. |
| State coverage | 3 | Empty My projects, `pv.error`, demo loading exist. Folder library renders nothing while `served === null`: no skeleton. |
| Type discipline | 2 | 7 sizes: 20, 13, 12.5, 12, 11.5, 11, 10.5. |

Change: one 56 px header, then Open now and Get started side by side on one ruled strip (each one line of text plus buttons), then the shelf row with tabs, search, Sort on one line. Cards become a 5-column ruled grid, 158 px high, preview 44 px. One primary on the page: Open Gantt while a project is open; Import XER takes it when none is open (Open now is absent then). The demo feature becomes a ruled row above the demo grid. Empty My projects is one line. Project folders stays three panes, on rules.

Kept, all of it: F2 hint on Project Window; UploadLocal (`upload-local`, organisation only, sits before Import, not drawn on the artboard because the demo has no organisation); saved card with Share (organisation only), Duplicate, Delete, code chip, version line (drawn on the My projects tab); AI built and demo badges; tutorial card accent.

- Source files: `app/src/projects/ProjectsTab.jsx` (`ProjectsHome`, `SavedCard`, `CatalogCard`, `LauncherCard`, `DemoFeature`, `StartWizard`, `FolderLibrary`, `Thumb` height), `app/src/projects/projects.css`, `app/src/design/b1-screens.css`.
- Library: Files screen, project-card, pill-tabs (as flat tabs), select-menu, text-input, button, status-pill (chips), skeleton (folder library loading).
- Must stay: `projects-pw-open`, `projects-nav-open`, `upload-local`, `projects-start`, `projects-start-import|demo|blank`, `projects-open-now`, `projects-open-save`, `projects-open-gantt`, `home-shelf-*`, `home-search`, `home-sort`, `projects-demo-jump`, `project-card-<code>`, `project-share-<code>`, `catalog-card-<code>`, `demo-feature`, `demo-open`, `demo-benchmark`, `demo-tutorial`, `demo-choice`, `demo-badge`, `ai-built-<code>`, `home-group-*`, `home-launch-*`, `folder-library`, `folder-library-pick`, `lib-pick`, `lib-pick-input`, `lib-add-folder`, `lib-add-file`, `lib-add-msg`, `lib-pick-note`, `lib-cat-*`, `lib-file-*`. Dialogs (Navigator, New project, Delete, Version properties, Tour, Parent prompt) are not touched.
- Risks: `home-sort` and `demo-choice` are native selects read by tests; the library select must keep the value API or the tests move with it. Get started text is shortened on the artboard with the full sentence in `title`: the i18n string `projects.start_lead` stays and the strip must fit it, or wrap to two lines. The DESIGN.md rule "cards with a schematic preview" is kept, only smaller. **Client data:** the live folder panel lists client file names and a local path. The artboard shows only the public sample `j12051_2.sm` and "Example folder"; the counts are the real ones. No file name from the live panel is in an artboard or in this spec. Scratch files `pages/plan/probe.json`, `projects-docs.png` and `projects-tall.png` do hold them: do not publish those.

## F2 Project Window

- Id: `U01`, window. Verdict: **redesign**.
- Artboard: `canvas/project/ProjectWindow.dc.html` (static, all 170 entries in the scroll).

| Criterion | Score | Evidence |
|---|---|---|
| Hierarchy | 3 | Search is clear, but ten categories have equal cards and nothing to jump with. |
| Density | 1 | Two-line entries, 39 px each; the grid is 2220 px high in a window about 620 px high. Only 4 of 10 categories start on screen; Resources, Cost and materials, Risk, Exchange, Workspace and Help need scrolling. 37 of 170 names are cut ("Headless CLI, automation API & run ..."). |
| Library match | 2 | Boxed cards; black chips "not saved as a version" and "Planner" break "Black is not a state". |
| Ribbon duplication | 5 | None. |
| State coverage | 4 | No matches, preview note, gated reason, planned state, empty favourites and recent all exist. |
| Type discipline | 2 | 8 sizes including 9 and 9.5 px for F-ids. |

Also seen: the star falls outside its card on SolvaHealth, SolvaReport and the whole Automation column, because the name button does not shrink.

Change: left column 196 px holds Favourites, Recent and the ten categories with counts (click scrolls to the category; the hint stays as `title`). Right side is one continuous 3-column list with one-line 24 px rows: dot, name, hotkey key, F-id, star. Category heads are rules, not cards. About 30 rows per column are visible against 11 now; names keep their `title`. Health strip, search, Show, Preview as and the foot stay in place; black chips become neutral tags.

- Source files: `app/src/workspace/windows/U01Window.jsx`, `app/src/workspace/windows/w1win.css`. `logic/projectWindow.js` does not change.
- Library: side-nav, segmented-control, text-input, status-pill, chip, button, data-table row rules.
- Must stay: `pw`, `pw-health`, `pw-version`, `pw-stamp`, `pw-dirty`, `pw-warnings`, `pw-role`, `pw-search`, `pw-count`, `pw-show-*`, `pw-role-*`, `pw-preview-note`, `pw-favs`, `pw-recent`, `pw-chip-*`, `pw-none`, `pw-grid`, `pw-cat-*`, `pw-entry-*`, `pw-star-*`, `pw-foot`, `pw-customise`. Enter opens first hit, Esc clears, Space stars, drag entry to the rail, Ctrl/Shift open modes (`P.openMode`), `mark` highlight in search hits, `tagnew`, `why` reason text on a gated entry: all stay. A gated reason needs room on a one-line row: put it in the row after the name, with the row growing to two lines only for that entry.
- Risks: the category rail is a small addition of behaviour (scroll to section) and is the only new interaction in this group; it replaces the need to scroll past 2220 px. A category split over two columns has its head only in the first. Window is 1180 wide by default, artboard 1288: at 1180 the list stays 3 columns (about 325 px each), a few more names cut. Favourites and Recent chips in a 196 px column stack one per line; 8 recent need about 200 px.

## Dashboard

- Tab id: `dash`. Verdict: **redesign**.
- Artboard: `canvas/project/Dashboard.dc.html`. Overview and P1 tabs switch; P1 shows a custom page with one element and its Properties form open. Numbers are after Run checks (the state with most content).

| Criterion | Score | Evidence |
|---|---|---|
| Hierarchy | 2 | 10 tiles of equal weight in two rows (Critical, Health score, Over capacity, Scenarios, then Finish date, BAC, SPI, CPI, Success probability, Buffer used). Finish date wraps to two lines ("20-Nov-" / "24"). |
| Density | 2 | 967 px of content in a 479 px viewport at 1600 x 900; panels start at y 620. Row 2 and 3 have fixed heights with half-empty cards. Health shows 9 of 18 rows. |
| Library match | 1 | Boxes in boxes: card > tile > left-colour stripe. Native Load layout select. Black active Overview page button. Hand drawn PASS pills with glyphs. |
| Ribbon duplication | 3 | Recalculate repeats CPM on the ribbon; Gantt and Agent are in context, fine. |
| State coverage | 4 | Good reasons on empty tiles ("run a Monte Carlo (Risk tab)"), empty text in every panel. No loading state on the lazy tiles. |
| Type discipline | 0 | 10 sizes: 22, 17, 13, 12, 11.5, 11, 10.5, 10, 9.5, 9. Letterspaced caps at 9 and 10 px. |

Change: one ruled surface, no cards. Page bar uses flat tabs. KPI band of 10 cells on rules: Finish date is the one 22 px figure, BAC under it, the two signals sit on the label line, the four schedule tiles over the four status tiles. Below, the same three columns, 22 px rows; all 18 health rows and all 15 critical rows fit at 900 high. Colour stripes go; signal stays as a dot and text. Reasons on empty tiles stay in full, plus "not available".

- Source files: `app/src/views/DashboardTab.jsx`, `DashCompose.jsx`, `IndicatorTiles.jsx` (shared with the F52 window: `columns` prop and tile look must suit both), `app/src/design/b1-screens.css`.
- Library: kpi-tiles, data-table rows, status-pill, pill-tabs (as flat tabs), select-menu, text-input, button, meter (float, resources), feed-list (updates), skeleton (lazy tiles).
- Must stay: `dashboard`, `dash-overview`, `dash-spider-line`, `dash-card-<key>`, `dash-indicators`, `ind-<key>`, `ind-value-<key>`, `ind-note-<key>` plus `data-state` and `data-signal`, `dash-health`, `dash-parity`, `dash-critical`, `dash-milestones`, `dash-float`, `dash-near-crit`, `dash-resources`, `dash-scenarios`, `dash-updates`, `dash-compose-bar`, `dash-page-overview`, `dash-page-<id>`, `dash-add-page`, `dash-add-element`, `dash-del-page`, `dash-recalc`, `dash-zoom`, `dash-zoom-in`, `dash-zoom-out`, `dash-layout-load`, `dash-layout-name`, `dash-layout-save`, `dash-page`, `dash-page-empty`, `dash-el-*` (props, form, name, dec, src, text, del). Clicks on a KPI tile, critical row, milestone row, scenario row stay. Add element options: Diagram, Histogram, Pie, Tornado, Text, Picture.
- Risks: at 1600 x 900 the real viewport is 479 px high with the bottom pane open, so the page still scrolls unless the bottom pane folds as on analysis screens (`.an-body` rule); that fold is not in this spec and is the owner's call. The Spider profile adds `dash-spider-line` to the title row. `zoom` on the content must keep working on the ruled layout. The histogram on P1 uses the real float counts (0, 15, 9, 6, 0) from the live Float distribution; a live P1 starts empty ("This page has no elements yet. Use Add element.").

## Data

- Tab id: `data`. Verdict: **redesign**.
- Artboard: `canvas/project/Data.dc.html`. Activities and Project and resources tabs switch.

| Criterion | Score | Evidence |
|---|---|---|
| Hierarchy | 2 | The 330 px Project rail takes a third of the 1007 px centre. Apply & re-solve, the main action, sits under Resources and is cut at the fold. |
| Density | 2 | 8 rows of 30 on screen with the bottom pane open. Only ID to Start date show; Finish date, Cal, Contract, Crash, Predecessors and six crew columns need sideways scroll. |
| Library match | 1 | 497 boxed inputs and 33 native selects; a select in every row; native date field shows `mm/dd/yyyy` next to `dd-Mon-yy` dates. Selector bar cut at LAYOUT, LEVEL off screen. |
| Ribbon duplication | 3 | Filters, Sort and + Add activity repeat the ribbon but are in context; kept. |
| State coverage | 3 | Error box, bad cell ring, read-only table, viewer fieldset, `unc-empty` exist. Errors appear far from the cell, under Resources. |
| Type discipline | 2 | 8 sizes: 12.5, 12, 11.5, 11, 10.5, 10, 9.5, 9. Column heads cut: "Excavato", "Piling r". |

Change: two flat tabs, Activities and Project and resources; Revert and Apply & re-solve sit top right on both, so the main action never scrolls away. Activities is a sheet: cells read as text with rules, a hover outline, a 2 px accent focus ring; Cal is a text with chevron that opens the library select; the contract date field shows only once ticked. At 1288 all 20 columns and all 30 rows fit with no sideways scroll. Selector bar, Filters, Sort, counter, deterministic filter and + Add activity share one row. Caption moves to a foot line. Project and resources holds the fields, the note and Cap and Rate/d on rules.

- Source files: `app/src/views/DataTab.jsx`, `DataUncertainty.jsx`, the `dHeadGrid` and row `grid` in `app/src/App.jsx` (column template), `app/src/workspace/components/WsEmbed.jsx` usage for selector and filters, `app/src/design/b1-screens.css`. `Rail` usage goes away on this page only.
- Library: data-table (sheet), select-menu, pill-tabs (as flat tabs), segmented-control (Level), status-pill (Ranged, Deterministic), button, text-input.
- Must stay: `data-fieldset`, `data-apply`, `data-scroll`, `dur-<id>`, `pred-<id>`, `contract-<id>`, `crash-cut-<id>`, `crash-cost-<id>`, `req-<id>-<rid>`, `unc-o|ml|p-<id>`, `unc-badge-<id>`, `unc-counter`, `unc-det-only`, `unc-empty`, aria labels on every cell, `data-bad` on bad cells, blur-to-commit, read-only rows (`dReadonly`, `dReadonlyNote`), error list (`dErrors`), `Rail id="data-left"` state or a note in the surface map if it goes, shared filter and sort state through the view bus.
- Risks: the rail has a stored state and is a control: removing it goes through `test:surface` and `surface.json` on purpose. With the navigator and right dock open the centre is 1007 px, not 1288, so ID and Name need sticky columns and a sideways scroll there; the artboard shows the no-panes width only. Cells that look like text can hide that they are editable: the hover outline carries that, and keyboard users get the focus ring. Errors need a home: one line under the tab row plus the cell ring (not drawn, real messages come from `draftErrors` and none fires on the demo). 30 x 20 cells is fine; a P6 import with thousands of rows keeps the current render path, this spec changes looks only. Native `input type=date` stays inside the cell editor, or the format mismatch stays; the library has a date-range-picker, no single date field.
