# Main pages UI (handoff)

Roadmap: `docs/roadmap/main-pages-ui.md`. Design: https://claude.ai/artifact/AmXz7g3yiR7yF9LxJw2L6k, page "Main pages".

Updated: 2026-11-01.

| Step | State | Evidence |
|---|---|---|
| 1 Triage | done | table below |
| 2 Mockups | done | 19 artboards, owner approved the build on 2026-11-01 |
| 3 Shared pieces | done | `app/src/design/ui`, usage in DESIGN.md "Shared pieces", guard `test:design-ui` (raw selects in src/views: 97) |
| 4 Pages | in progress | Agent: see below |
| 5 Release | open | |

Pages landed:
- SolvaDrag: top bar, rail (starts folded below 1440 px, stored state wins), library table, what-if column.
- Time and cost: KPI band, pill row, curve and step log, tabs for Manual cut and Scenario comparison (both stay mounted), Candidates with right column tabs, Network and Playback flat.
- Simulate: three columns on one surface, light bottom bar; histogram untouched. The app gives it about 600 px high, so 21 of the 30 priority rows show and the list scrolls inside.
- How it works: numbered step list, table beside the drawing on steps 1 and 4, ruled tiles on step 5. The unreachable justify and consistency blocks stay in place, undrawn.
- Gantt bars and tabs: hairlines in the toolbar, one 28 px foot (legend, status, finish, info, materials pill, Open Materials), playback and settings on the library, light selection bar. Canvas untouched. On a short pane settings and layout share one scroll.
- F2 Project Window: 17 foldable groups in logic (`PW_GROUPS`), coloured tree icons (the board draws the Spider sprite, not shipped).
- Forensics: Compare, EoT register, Windows, Half-step, TIA and Trend flat on the shared pieces, dates read and type DD/MM/YYYY (`DateInput.jsx`), Compare exports in a menu. EoT keeps the Name column the board drops.
- Assurance: Parity, Quality, Scorecard, Metrics, Ribbon, Cleanse and Benchmark flat on `.anq`, split by flex-wrap; Fuse untouched. Rails use Tabs with every panel mounted. The analysis strip caption shrinks with an ellipsis so tabs and tags stay on one row at 1600 px.
- Data: the sheet, Apply on the top row; Project and Resources stay in the rail beside it, so no second tab as on the board. Projects home held for a rebuild from the uiux Files screen.
- Projects home: pilot of the code-reuse method, the uiux Files screen B1 on real data. Source copied to `app/vendor/yravg-b1` (README: commit, re-sync, how to use the pieces), page in `projects/ProjectsHome.jsx` (lazy), app alignment only in `projects/projects-home.css`. Map of catalogue items onto every page: `docs/handoff/main-pages/catalogue-map.md`.
- Validation: one health table, accordion rail on native details (`RailRow.jsx`), closed bodies stay mounted; Benchmark and self-tests are closed rows, Logic integrity and the two parity rows open.
- Data colours review (branch `ui/colours`): safe float bands on ok tokens, Volatility bars neutral with the selected red, actual cells on `--ok-ink`. Validation audit unchanged: any overload fails `auditSchedule`, so it was orange before the wave, never green.
- Projects home: moved from Files B1 to Files A1 at the owner's request. Source copied to `app/vendor/yravg-a1` (README: commit, re-sync, how to use the pieces), page in `projects/ProjectsHome.jsx` (lazy), app alignment only in `projects/projects-home.css`. List is the default view; projects, templates shelf, demos and launchers share one table or card grid. `app/vendor/yravg-b1` stays for the other pages. Map of catalogue items onto every page: `docs/handoff/main-pages/catalogue-map.md`.
- Project folders: `projects/FolderLibrary.jsx` on the same A1 pieces (tabs, breadcrumb from `folder.tsx`, folder tiles and table from `files.tsx`), replacing the three-pane panel. Shared small pieces are in `projects/a1.jsx`. It is a shelf of its own beside All, not part of All or Portfolios and documents, and also window F181 (`windows/F181Window.jsx`).
- Dashboard: one ruled surface, schedule tiles over indicator tiles, flat page tabs. The page still scrolls with the bottom pane open (owner's call, not folded).

Triage, priority order. Rubric by the mockup sessions; Jev reads their evidence as text, not the pictures. Score = need + value - half the rebuild risk, a first guess.

| # | Page | Verdict | Need | Value | Risk | Score |
|---|---|---|---|---|---|---|
| 1 | F2 Project Window | redesign | 0.98 | 0.90 | 0.49 | 1.63 |
| 2 | Forensics | light pass; Compare and EoT register redesign | 0.96 | 0.83 | 0.52 | 1.53 |
| 3 | Dashboard | redesign | 0.94 | 0.87 | 0.60 | 1.51 |
| 4 | Data | redesign | 0.98 | 0.90 | 0.77 | 1.49 |
| 5 | Risk | redesign | 0.97 | 0.85 | 0.72 | 1.46 |
| 6 | Agent | redesign | 0.98 | 0.81 | 0.73 | 1.43 |
| 7 | SolvaDrag | redesign | 0.95 | 0.90 | 0.87 | 1.42 |
| 8 | Time and cost | redesign | 0.96 | 0.88 | 0.84 | 1.42 |
| 9 | Projects home | redesign | 0.92 | 0.81 | 0.67 | 1.40 |
| 10 | PlanLab | light pass | 0.90 | 0.71 | 0.45 | 1.38 |
| 11 | Simulate | light pass | 0.85 | 0.75 | 0.47 | 1.37 |
| 12 | Assurance | redesign; Fuse stays | 0.93 | 0.79 | 0.72 | 1.36 |
| 13 | Validation | redesign | 0.88 | 0.81 | 0.70 | 1.34 |
| 14 | Reports | redesign | 0.95 | 0.79 | 0.82 | 1.33 |
| 15 | Models | redesign | 0.95 | 0.70 | 0.63 | 1.33 |
| 16 | How it works | light pass | 0.88 | 0.73 | 0.81 | 1.20 |
| 17 | Gantt bars and tabs | light pass | 0.68 | 0.70 | 0.43 | 1.16 |
| 18 | Team | light pass | 0.30 | 0.47 | 0.45 | 0.55 |
| 19 | Mobile | leave, no mockup | 0.08 | 0.34 | 0.46 | 0.19 |

Jev agrees least with the level of work on Simulate (0.54) and Forensics (0.58): both may need more than a light pass.

Bugs found on the way: fixed on 2026-11-01 (guard `scripts/test-main-bugs-ui.mjs`). Agent composer wraps; Compare change types scroll; the what-if's 106 wd was right and now reads as levelled beside the 93 wd CPM; 78.0 is a fixed demo figure, now tagged Demo data; on the opened demo the header and Scorecard now match Validation (70). Open: Agent tab at 1024 leaves the centre about 50 px (Agent rebuild); Quality board rows still count volume links on Spider projects; the sticky toolbar tooltip needs Ribbon.jsx (ribbon list). Admin Plans opens, and a crash stays inside its screen. A first run below 1280 px starts with the side panels closed; six sub-screens still overflow at 973 px, list in `main-pages/jev-screens.md`.

Owner rules from the canvas (2026-11-01):
- No control is removed for a look. SolvaDrag keeps `rail-drag-left`.
- Simulate: the manhours histogram stays as it is unless something is added.
- Risk Results and Time and cost charts: already good, build them as the mockup draws them.
- Project Window: coloured icons and groups like the left panel (reading of a canvas comment, confirm on review).
- Every rebuilt board has a Before and After button.
- Global standard for each page: 1024 px width, longer strings (German-length text), keyboard, no project open, stored layout kept.

Specs per page: `docs/handoff/main-pages/` (scores with evidence, source files, library pieces, test ids that must stay).

Risk landed: ten subs on the shared pieces, new piece `Fold`; `Re-run` stays in the run bar beside Export, where the board drew only Export. PlanLab landed: table with bands, backlog rail. Reports landed: three columns on one surface, native radios for the pack, Cover open, Footer stamp and Recent exports folded, Chart to SVG behind the more menu.

Next step: pages in the table's order, one commit each. A page that moves to `Select` lowers `MAX_RAW_SELECTS` in `scripts/test-design-ui.mjs`.

Pages landed:
- Agent: one surface, three panes on shared Tabs, Select, Table. Reply steps stay open by default (the old behaviour), a button folds them; the mock starts folded. Proposal table opens by default as the mock draws it. Under 760 px of page width the panes fold and open over the thread, stored state untouched. The ... menu holds Copy prompt, Save .md, New, Clear.
- Models: left pane for who answers, tabs Connections, Agents, Accuracy benchmark, Solvers. All provider forms stay mounted (unsaved text survives a pick or a tab), Add connection is a list group, not a select. New string: the benchmark's "Not run yet" row (spec's open item).
- Team: light pass, two ruled sections, shared tables, seat meter next to the count, role and kind as neutral tags, skeleton while loading. Nothing moved.

Atom layer, branch `ui/atoms` (2026-11-01), not landed: the inside of `design/ui` on real B1 code, nine steps, review 2 R1 to R7 applied. Generator `scripts/gen-b1-atoms.mjs`, output `vendor/yravg-b1/atoms.css`, guard `test:b1-atoms`. No byte limit on the single file (owner); speed is the gate. Next after landing: the 14 fits in catalogue-map order. Rules that moved: DESIGN.md "Shared pieces". Land note, paired n=25 production builds: Risk first switch +2 to +7 ms (a recorded cost, under one frame), Dash first -16 to -40 ms, repeat switches and first load flat. CSS +3.5 KB gzip.
