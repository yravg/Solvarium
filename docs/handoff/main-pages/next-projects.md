# Mock spec: next-projects (Projects sub-screens)

Measured on main at :33081, demo account, Riverside open (`pages/projects-next/`, `facts.json`). Scores 0 to 5, 5 is good; for duplication 5 means nothing repeats. Jev rank from `docs/handoff/main-pages/jev-screens.md`.

All four boards: 1288 x 900, real dc runtime, 0 script errors, 11 / 12 / 13 / 16 px only, no horizontal page scroll, no control under the Before and After control. Each has Before and After (src `BEFORE:<Board>`, crops in `before2/`) and, where the page has states of its own, a board-only State control. The State control is not app UI. Regenerate with `tools/np-build-a.py`, `np-build-b.py`; check with `tools/np-render.mjs`.

Shared: `Tabs` for the strip is already there. Uses `KpiBand`, `KpiTile`, `Section`, `Table`, `Th`, `Select`, `Input`, `Segmented`, `StatusPill`, `SourceNote`, `EmptyState`, `Meter`, `SideNav`, `Skeleton`. Nothing new is needed in `design/ui`. Strip caption, Score and Parity tags, `an-open-demo`, `agent-fab` stay in `Shell.jsx`, untouched.

## Plan & limits

- Tab: `projects`, sub `limits`. Jev 1.36. Verdict: **redesign**. Artboard: `canvas/project/PlanLimits.dc.html`. States: At the limit, After downgrade, Slot free, Archive pending.

| Criterion | Score | Evidence |
|---|---|---|
| Hierarchy | 2 | Active projects, Archives this week, Rules, Import refused, Retention and Decision audit all weigh the same. |
| Density | 2 | Two tall slot cards. The page needs 960 px and the refusal, Retention and Audit sit below the fold at 900. |
| Library match | 2 | Cards in panels, native `retention-scope`, KPI boxes inside a panel. Label USED is cut by its box. |
| Duplication | 5 | No page action repeats the ribbon. |
| States | 4 | Refused, read-only, pending, no decisions, role lock all exist. Archived has no empty line. |
| Type | 1 | 8 sizes: 10.5, 11, 11.5, 12, 12.5, 13.5, 15, 17. |

Change: one KPI band (slots with meter, archives, next reset). Slots become a table. Import refused stays a tinted full-width block, now without a box in a box. Decision audit moves left and gets room. Rules and Retention sit in a rail. Default state fits 900 with no scroll.

- Sources: `views/analysis/projects/Limits.jsx`, `Retention.jsx`.
- Must stay: `limits`, `slot-<i>` with `data-readonly`, `readonly-banner`, `ro-import_revision`, `ro-edit_schedule`, `refusal`, `refusal-pick-<i>`, `refusal-retry`, `refusal-upgrade`, `refusal-done`, `refusal-no-archives`, `pending-slot`, `retention`, `retention-scope`, `retention-years`, `retention-forever`, `retention-never-purge`, `retention-storage`, `retention-kpis`, `retention-past`, `retention-owner-only`, `retention-reset`, `retention-save`. Export writes `plan-audit.csv`. `?plan=downgraded` and `ctx.planDemo` stay. Pro: `∞` and `billing.unlimited_slots` in the band.
- Not drawn: Pro, `refusal-done`, `refusal-no-archives`, storage warning, no-decisions line, owner-only line. Same positions as the current markup.
- Global checks. 1024: the rail stacks under the main column below about 1100 px of content; the table keeps its columns and scrolls inside its own wrapper (today slot cards overlap at 1024, see `pages/projects-next/limits-1024.png`). Long strings: project, note and identity end in an ellipsis with `title`. Keyboard: radios in one fieldset, tab order follows reading order. No project open: page reads the account, not the project, so nothing changes.
- New string: `projects.slots` for the section title "Slots". Sentence-case labels are an i18n value change.
- Risks: `slot-<i>` moves from a card to a `<tr>`; `test-analysis-ui.mjs` and any test reading card text must follow. Save retention drops from accent to plain so Upgrade stays the one primary. Radios stay native.

## Setup

- Tab: `projects`, sub `setup`. Jev 1.30. Verdict: **redesign**. Artboard: `canvas/project/Setup.dc.html`. States: Demo, Working states (register import preview plus an LD draft row).

| Criterion | Score | Evidence |
|---|---|---|
| Hierarchy | 1 | Eight panels A, B, then LD rates, LD audit, chart, C, Crash options, with D far left under A. Letters do not run in reading order. Nothing tells you the page is 1500 px long. |
| Density | 2 | 450 px left column leaves the right column too narrow. |
| Library match | 1 | 49 bare inputs, 2 native selects, dashed red banner, green note box, cards. |
| Duplication | 4 | Save and Import are page actions. Ribbon Save is a project save. |
| States | 4 | Demo, real, library-required, validation, drafts, empty contract and crash options exist. |
| Type | 1 | 7 sizes down to 9 px: 9, 9.5, 10, 10.5, 11, 11.5, 12.5. |

Bugs seen on the current page: the crash table's Activity column collapses to nothing, so A1170 has no name, and Cost slope is cut off (`pages/projects-next/Setup-tall.png`). Banner wraps Save to a second line. M040 and M050 chart labels overlap. On the board all are fixed.

Change: `SideNav` of the eight sections on the left, one column of ruled `Section`s on the right. Actions in one toolbar, demo text in one line under it. All sections stay mounted and the nav scrolls to them, so `revealField` and `SetInSetup` keep working.

- Sources: `views/analysis/projects/Setup.jsx`, `views/analysis/timecost/SetupMoney.jsx`, `views/analysis/parity/SetupUnits.jsx`.
- Must stay: `setup-units`, `setup-money`, `set-in-setup`, ids `tc-f-*` (contract, ld, ldRate, ldCap, `sec:*`, `seccap:*`, the money fields, indirectEndMilestone, tdShare, crashLimitPct, costs), `tc-setup-library`, `tc-import-register`, `tc-template-download`, `tc-import-template`, `tc-completeness`, `tc-save`, `tc-import-preview`, `tc-import-cancel`, `tc-import-apply`, `tc-ld-rates`, `tc-ld-ref-missing`, `tc-ld-row-*`, `tc-ld-draft-*`, `tc-ld-rate-*`, `tc-ld-cap-*`, `tc-ld-start-*`, `tc-ld-starts-*`, `tc-ld-exhibit-*`, `tc-ld-clause-*`, `tc-ld-page-*`, `tc-ld-source-*`, `tc-ld-start-note`, `tc-ld-add-id`, `tc-ld-add`, `tc-ld-audit`, `tc-ld-chart`, `tc-ld-chart-label-*`, `tc-coverage`, `tc-field-error`, `tc-crash-check`, `tc-crash-options`, `tc-co-*`, `tc-mark-reviewed`. `revealField` scroll-to-centre and highlight.
- Not drawn: real-project banner (Clear replaces Reset to demo values, project and rev text), `tc-setup-library`, `tc-coverage`, field errors, crash option rows, Mark reviewed. All keep their current slots.
- Illustrative on the board, not demo data: the import preview rows and draft row M055.
- Global checks. 1024: SideNav folds to a `Select` above the sections; tables scroll in their wrappers; Money and Crash stack. Long strings: `title` on notes and audit rows. Keyboard: nav items are buttons, focus moves to the section heading. No project open: `baseOf` falls back to the demo set, so the page renders the demo and `an-open-demo` shows in the strip.
- Risks: scroll root changes, so `revealField`'s `block: 'center'` runs in the new scroller; check T-37-11. Section order changes for the eye only. `SetupMoney` `display: contents` trick in `Setup.jsx` goes. `LdChart` keeps its data, only label placement changes (`test-analysis-timecost`). Scrollspy on the nav is a small new piece of page code; a plain click-to-scroll is enough if it costs more.

## Portfolio

- Tab: `projects`, sub `portfolio`. Jev 1.28. Verdict: **redesign**. Artboard: `canvas/project/Portfolio.dc.html`. Real controls work: Simple, Detail, the three Detail tabs, Edit gates, Chase view, New progress round. State: Projects, No projects.

| Criterion | Score | Evidence |
|---|---|---|
| Hierarchy | 3 | Simple is clear: tiles then rows. Detail puts three jobs on one page: assurance, submittal gate, progress. |
| Density | 2 | Simple rows 44 px. Detail: 450 px right column squeezes the table. |
| Library match | 2 | 6 native selects, KPI boxes, `.seg` used as a scroll-to in Detail, tinted card holding the deficiency list. |
| Duplication | 4 | Portfolio repeats as a strip tab and in the Detail Seg. "Run simulation" twice per row. |
| States | 4 | Empty, failed row, no match, stale, single version, refreshing exist. |
| Type | 1 | Simple 8 sizes: 9.5, 10.5, 11, 11.5, 12, 12.5, 14, 22. |

Bugs seen on the current page: in Detail at 1309 the Project column collapses, names and activity counts overlap the Score column, header PROJECT overlaps SCORE, and a tall gap opens above the tiles (`pages/projects-next/Portfolio-full-tall.png`). Simple header P80 overlaps NEXT MILESTONE. Commissioning "Mark sent" sits under "3 d overdue". Warehouse A shows a blank exposure in Simple and 0.0 wd in Detail; the board shows 0.0 wd in both.

Change: Simple: one KPI band, one full-width table at 38 px rows, Reading the row as a note under it. Detail: Portfolio, Submittals, Progress become real `Tabs`, each a whole page, so the table gets 1288 px.

- Sources: `views/analysis/projects/Portfolio.jsx`, `PortfolioDash.jsx`, `ProgressRounds.jsx`, `GateEditor.jsx`, `Deficiencies.jsx`.
- Must stay: `portfolio`, `portfolio-dash`, `portfolio-empty`, `portfolio-tiles`, `pd-projects`, `pd-health`, `pd-slip`, `pd-p80`, `pd-exposure`, `pd-open-gate`, `pf-view`, `pf-view-dashboard`, `pf-view-full`, ids `pf-portfolio`, `pf-submittals`, `pf-progress`, `portfolio-row`, `portfolio-row-failed`, `portfolio-progress`, `portfolio-filter`, `portfolio-score`, `portfolio-top-risks`, `portfolio-days-to-next`, `portfolio-updated`, `portfolio-nomatch`, `run-simulation`, `sort-*`, `edit-gates`, `gate-editor`, `sub-scheme`, `sub-party`, `sub-received-by`, `sub-error`, `sub-route`, `route-name-*`, `route-decision-*`, `deficiencies`, `deficiency-group-*`, `category-score`, `submittal-search`, `submittal-compare`, `submittal-row`, `submittal-nomatch`, `progress-rounds`, `new-round`, `new-round-dialog`, `round-proposed-banner`, `round-lead`, `chase-view`, `chase-panel`, `review-filters`, `finish-preview`. `airl.portfolio.view.v1` keeps its values.
- Not drawn: no-match row, refreshing count, finish preview, `sub-error`, hidden file inputs. Refresh, Score current, Return template and Import return show only on a real project; the board draws them so their place is decided.
- Global checks. 1024: Simple and Detail tables scroll inside their wrapper with Project sticky; Submittals and Progress stack to one column. Long strings: names and milestones end in an ellipsis with `title`. Keyboard: `portfolio-row` is click-only today, so give it `tabIndex` and Enter with the score cell's pattern, and the leads rows too. No project open: page lists the store, `portfolio-empty` when empty, drawn under State.
- Risks: `test-analysis-ui.mjs` reads `#pf-submittals` and `#pf-progress` `innerText` directly (lines 866 to 922, 1397 to 1402). Keep all three panels mounted with `hidden`, and add a click on the tab to those tests. `run-simulation` is once per row now (P80 only; Exposure shows a dash); no test counts it. Labels Simple and Detail are the existing `pd_view_*` values. The Bridge G row keeps "3 d past the data date". "Review" heading is a new string.

## Admin · Plans

- Tab: `projects`, sub `adminplans`. Jev 1.27 (scored on the old blank crash). Verdict: **light pass**. Artboard: `canvas/project/AdminPlans.dc.html`. States: Admin, Loading, Not an admin, Load failed.

| Criterion | Score | Evidence |
|---|---|---|
| Hierarchy | 4 | One table. |
| Density | 4 | Three rows, 640 px cap. |
| Library match | 3 | Panel and `.tr` grid, bare number inputs. |
| Duplication | 5 | Nothing repeats. |
| States | 3 | Loading, denied, error exist, each a bare panel. No Retry button though the text says "Try again". |
| Type | 4 | 3 sizes. |

Change: `Section` plus sheet `Table` for the rows, `Skeleton` for loading, `EmptyState` for denied and error. Values right-aligned. Nothing else.

- Sources: `views/analysis/projects/AdminPlans.jsx`.
- Must stay: `admin-plans`, `admin-plans-denied`, `admin-plans-error`, `admin-plan-<tier>`, `admin-plan-<tier>-active`, `admin-plan-<tier>-archives`, `admin-plan-<tier>-save`. Tier rows come from the server: free 2 / 2, pro and team blank = unlimited, from the migration seed.
- Before crop shows "Could not load the plan limits": the :33081 dev app has no admin server. The Ready table on the board is built from the code and the seed, not from a capture.
- Global checks. 1024: fits, 760 px. Long strings: tier is one word. Keyboard: three inputs and Save per row; Save stays per row on purpose. No project open: unaffected.
- Open for the owner: add a Try again button in the error state. It calls the existing `load`. Not drawn, because the brief bars new features.
- Risks: a non-admin's 404 must stay the same "Not available." as a missing route (the security rule in the file header). Save has no dirty state; left as is.
