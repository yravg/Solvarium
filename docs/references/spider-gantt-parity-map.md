# Revise delta: Spider Gantt parity (SPG-01…33) mapped onto the main PRD

Source: `docs/plans/spider-gantt-parity.prd.md` (@spider-project-bot, draft 2026-09-30, read against `2c1411d`).
This delta **adds cards only** (F47–F53, new Phase 10, plus placeholder F54 admin portal) and repeats nothing already on the board or in `acumen-timecost.md` (F01–F46). Where an SPG story is already covered, it is folded into the existing card as a task instead of becoming a new card (§2).
Status: Enrico decided Q1–Q3 on 2026-09-30 (recorded in §5, PRD §8). Q4 (Phase 10 order) was left to the implementer on 2026-09-30 and is now closed: everything is built, and the CPM-dependent layers (F48 float/ALAP/FLEX, F49 driving links and longest path) read the one CPM the Validation tab scores and name their source in the panel and caption ("CPM: day grid" until the P6-parity minute CPM passes, then "CPM: P6-parity minutes"). They switch to P6-matching figures on their own once F02 passes; nothing needs rebuilding.
Implementation: SPG-01…33 and F54 phase 2 are built (`app/src/analysis/gantt/`, `state/ganttLayouts.js`, `state/ganttView.js`, `views/GanttTab.jsx`). Still gated on other cards, by design: EVA % and the cost panels say "cost not set up (F42)" until cost exists; the admin role is the existing project owner role until the admin portal (rest of F54) defines roles; layouts are stored in the browser per user and project (server storage arrives with the portal). Tests: `test:gantt-parity`, `test:gantt-layers`, `test:e2e-gantt`.

---

## 1. Map: SPG story → main PRD card

| SPG | P | New card | Also touches (existing) | Depends on |
|---|---|---|---|---|
| 01 Zoom presets + fit | P0 | F47 | Hub F2 Timeline (zoom chips) | — |
| 02 Range / alignment | P1 | F47 | — | — |
| 03 Tier formats, project week Wn | P1 | F47 | — | — |
| 04 Non-work shading from calendar | P0 | F47 | F01 (`WorkCalendar`, timeCpm.js:27) | F01 calendars |
| 05 Data-date line | P0 | F47 | F23 playback line (same component), Hub F3 T-03-01 | Hub T-03-01 data date |
| 06 ALAP ghost bar | P0 | F48 | — | **F01/F02** (see §3.1) |
| 07 Float display TF/FF/finish TF | P0 | F48 | F06 float checks | **F01/F02**; §3.2 |
| 08 FLEX line | P1 | F48 | — | F48 FF calc |
| 09 Compared schedule (any revision) | P0 | F48 | Hub F3 T-03-03 baseline store, F12 diff, `useRevisions.js` | T-03-03 |
| 10 Progress fill / two-tone | P0 | F48 | Hub F3 T-03-02 actuals, F23 task 2 | T-03-02; §3.4 (physical % default, decided) |
| 11 Milestones + NET/NLT markers | P1 | F48 | Hub Ph1 "XER date constraints" (timeCpm `t.cstr`) | — |
| 12 Split/idle gaps | P2 | F48 | — | — |
| 13 Type-aware link routing | P0 | F49 | — (Spider style default, P6 style option, decided) | F53 layout field `linkStyle` |
| 14 Driving links bold | P0 | F49 | F14 windows `drivingPreds`, timeCpm `drv[]` | **F02**; §3.3 |
| 15 Links across collapsed groups | P1 | F49 | — | F51 collapse |
| 16 Resource-dependency arrows | P2 | F49 | AIRL (read-only) | delay-cause record outside `engine.js` |
| 17 Colour by field / signals | P0 | F50 | **F28 criticality colouring becomes a preset of this rule engine** | — |
| 18 Collapsed-group insight | P1 | F50 | — | F51 |
| 19 Phase-row tint | P2 | F50 | — | — |
| 20 Bar label template | P0 | F50 | — | — |
| 21 Tooltip template | P1 | F50 | — | F48 (LS/LF/FF fields) |
| 22 Expand to level N | P0 | F51 | Hub F2 T-02-05 WBS tree | T-02-05 |
| 23 Hide levels | P1 | F51 | — | — |
| 24 Open-ends filters | P0 | F51 | **F06 DCMA Logic** (`openEndInfo`, dcma.js:144), **F05** dangling | §3.5 |
| 25 Alternative structures | P2 | F51 | XER activity codes | code import |
| 26 Resource Gantt roll-up | P0 | F52 | Hub F2 T-02-04 histogram strip | — |
| 27 Histogram units / res-hours / availability | P0 | F52 | Hub F2 T-02-04 | — |
| 28 Diagram strip (cost, S-curve, EVA) | P1 | F52 | **F23 S-curve strip**, F43 EV metrics | **F42 cost setup** (XERs carry zero cost) |
| 29 Trend strip | P2 | F52 | F17 trend (reuse data) | F17 |
| 30 Named layouts | P0 | F53 | — | all layer toggles; **phase 2 → F54 admin portal** |
| 31 SVG export of Gantt | P0 | F53 | **F37 task 5** (chart export) — F53 owns the Gantt, F37 links to it | — |
| 32 Table export CSV/XLSX | P1 | F53 | F37 task 2, `xlsxGantt.js` | — |
| 33 Annotations | P2 | F53 | — | F53 layouts |

Counts: 33 SPG stories → 7 new cards (+ F54 placeholder for layout phase 2); 16 stories touch an existing card; 6 are gated on unfinished cards (F01/F02 ×3, F42, T-03-02, T-03-03).

---

## 2. Tasks folded into existing cards (no new card)

- **Hub F2 T-02-04 Resource histogram strip** — scope becomes SPG-27: units vs resource-hours switch, availability as its own series. F52 builds on it, does not duplicate it.
- **F23 Time-lapse Gantt** — the playback date line and the SPG-05 data-date line are one component with two sources (playback date / project data date).
- **F28 Criticality** — task 1 ("colour bars by criticality index") is delivered as an F50 colour preset *Criticality index*; F28 only supplies the field.
- **F37 Report pack** — task 5 ("export any chart as SVG") calls the F53 Gantt SVG exporter for the Gantt.
- **F05 Logic guards** — add task 7: "Dangling-start (no FS/SS predecessor) and dangling-finish (no FS/SF successor) lists, exposed to the Gantt filter bar" (serves SPG-24 variants).

---

## 3. Domain corrections to the SPG acceptance criteria (apply before building)

### 3.1 One CPM, not two (SPG-06/07/08/14/21/24)
`HANDOFF.md:214` still says the analysis CPM does not drive the Gantt. Owner answer 1 in `acumen-timecost.md` §7 says the minute-resolution CPM drives Gantt and KPIs **once parity passes (F02)**. So:
- Every float/late-date/driving layer reads the **same cpm object the Validation tab scores** (`runHealth(this.project, this.baseline, scheme)`, `state/scenarios.js:112`). The Gantt never recomputes CPM.
- Until F02 passes, layers run on the current whole-day CPM and the settings panel shows the source ("CPM: day grid" / "CPM: P6-parity minutes"). No second calculation.
- AC added: *for every activity, Gantt TF = Validation-tab TF = Dashboard float-histogram bucket.*

### 3.2 Float definition follows the schedule's own option (SPG-07)
Spider §1.9 defines TF = ALAP Start − ASAP Start (start float). P6 imports use `SCHEDOPTIONS` float type — the parity CPM already implements it (`timeCpm.js:338`: finish float by default, start float, or the smaller of the two; in-progress activities always finish float). Replace the SPG-07 AC with:
- TF is the value the CPM stores under the project's float option; the column header shows which (TF-finish / TF-start / TF-min). Spider's start-float definition applies only to Spider-native projects.
- Free float per link type (§1.9 formulas) is measured **in working time of the successor's calendar**, minimum over successors; for the last activity FF = TF.
- Negative TF drawn left of the bar in red — kept.

### 3.3 "Driving" is not "zero free float" (SPG-14)
Zero relationship float is not a safe test: with constraints (SNET/MSO), mixed calendars or hour lags a link can show 0 float and not drive, or drive without being 0 on the predecessor's calendar. Use what the engines already record:
- Parity CPM: `drv[i]` — predecessors whose derived date equals the date taken, excluding constraint-driven starts (`timeCpm.js:190`).
- Day-grid fallback: `drivingPreds()` (`analysis/forensics/windows.js:24`, same rule on remaining work; completed/LOE never drive).
- Add a separate toggle **Longest path** = the `CT_DrivPath` trace (`timeCpm.js:340`, `longestPath()` windows.js:39), distinct from TF ≤ 0 critical colouring. The two differ on constrained offshore XERs, and the forensic windows (F14) use the longest path.
- AC: *the set of bold links on the longest path equals the chip list shown in the F14 window view for the same revision.*

### 3.4 Progress fill (SPG-10), decided by Enrico on 2026-09-30
**Physical % is the default fill.** Duration % and EVA % can be picked per layout. The per-activity "own % type" idea (the earlier recommendation) is dropped.
Guards that still apply:
- Physical % is read from the XER `TASK.phys_complete_pct` as stored. It is never rebuilt from dates or durations.
- Duration % = (orig dur − remain dur) / orig dur, taken from the XER `target_drtn_hr_cnt` and `remain_drtn_hr_cnt`. It is clamped to 0–100, and a milestone shows 0 or 100.
- If the XER activity's `complete_pct_type` is not Physical, the tooltip shows a small badge "P6 type: Duration/Units". This is because the client's P6 bar for that activity follows its own type, so the two views can differ.
- EVA % stays gated on cost (F42). With zero BAC the option is greyed out and says "cost not set up (F42)".

### 3.5 Open-ends counts must use the DCMA exclusions (SPG-24)
`openEndInfo()` (`agent/dcma.js:144`) removes **one** project start (lowest-ID activity with no predecessor) and **one** project sink (latest EF with no successor) before counting. A naive filter shows N+2 against the Validation tab's N.
- AC (replace): *"No predecessor" count = `openStarts.length`, "No successor" count = `openEnds.length` from `openEndInfo` for the same cpm; the project start and finish are listed but badged, not counted.*
- The "from start / from finish" (dangling) variants are **not** DCMA Logic metric 1; they come from F05 task 7 and are labelled "Dangling", never compared with the DCMA figure.

---

## 4. New cards (Phase 10: Gantt parity with Spider Project)

P0 items in F47–F53 are to be scheduled after Hub F2 closes and alongside Phase 4 (F01/F02); SPG P1/P2 stay in the backlog order below.

#### F47 Gantt time scale and data date
**Status:** extend `GanttTab.jsx`, `state/ganttView.js`. Covers SPG-01…05.
**Tasks:**
1. Mock the time-scale settings tab and right-click scale menu (UI first).
2. Zoom presets Hour…Year, Whole project, From data date, continuous slider (0.2–200 px/day) in `ganttView.js`.
3. Range From/To with auto-fit after calculation and day/week/month alignment.
4. Header tiers Year/Quarter/Month/Week/Day with date or project-relative numbering.
5. Non-work shading from the activity calendar when one calendar is in view, else the project calendar.
6. Data-date line shared with F23 playback line.
**Acceptance criteria:**
- *Whole project* fits the later of makespan and compared-schedule finish into the visible width.
- Project week number shown equals floor((date − project start)/7)+1.
- On an imported XER with a 7-day offshore calendar no weekend shading appears; on a 5-day calendar Sat/Sun are shaded at Day and Week zoom.
- The data-date line sits on the XER `last_recalc_date` at every zoom.

#### F48 Schedule layers: late bar, float, compared, progress, constraints
**Status:** new layer set on the Gantt; reads the Validation cpm (§3.1). Covers SPG-06…12.
**Tasks:**
1. Mock the *Show* settings tab with layer toggles.
2. ALAP ghost bar from LS→LF.
3. Float tail selector TF / FF / TF-finish, negative float left in red (§3.2).
4. FLEX line from the same LS/LF data.
5. Compared schedule picker over stored revisions/baselines, with "only in compared" rows.
6. Progress fill by field: physical % (default), duration % or EVA %, chosen per layout, with optional two-tone actual bars (§3.4).
7. Milestone diamonds and NET ▲ / NLT ▼ markers from imported constraints.
8. Minimum split gap setting.
**Acceptance criteria:**
- For every activity Gantt TF equals the Validation-tab TF for the same revision.
- FF of an activity with an SS successor equals succ.ES − pred.ES in successor working time.
- Choosing a stored revision as comparison draws its bars under the current bars and lists activities absent from the current revision.
- An imported CS_MSO activity shows a start marker at its constraint date.
- On a fresh layout the fill is `phys_complete_pct`. An activity with physical 40 % and duration 70 % fills to 40 %, and switching the layout field to Duration fills it to 70 %.

#### F49 Link drawing and driving logic
**Status:** new. Covers SPG-13…16.
**Tasks:**
1. Mock the *Links* settings tab.
2. Type-aware routing. **Spider style is the default**: FS/FF leave from the predecessor's right edge, SS/SF leave from its lower-left, and the arrow lands on the successor's top edge. **P6 style is an option**: elbow arrows from pred end/start to succ start/end. The style is stored in the layout as `linkStyle: 'spider' | 'p6'` (§5 D1).
3. Lag-shifted arrow start.
4. Bold driving links from `drv[]` / `drivingPreds` (§3.3).
5. Longest-path toggle.
6. Links attach to summary bars when groups are collapsed.
7. Resource-dependency dotted arrows from a delay-cause record written beside AIRL (engine.js untouched).
**Acceptance criteria:**
- A new layout draws links in Spider style. In Spider style an SS link leaves from the predecessor's lower-left and lands on the successor's top edge.
- In P6 style an SS link leaves from the predecessor's start edge and an FF link lands on the successor's finish edge.
- Switching the style and then reloading the layout keeps the chosen style.
- Bold links on the longest path equal the F14 window chip list for the same revision.
- With 1,000 activities and links on, scrolling at Week zoom stays ≤16 ms per frame.

#### F50 Colour rules, bar labels and tooltips
**Status:** new; replaces the fixed palette. Covers SPG-17…21; hosts the F28 criticality-index preset.
**Tasks:**
1. Mock the *Colours* and *Labels* tabs.
2. Rule engine: field → numeric ranges or categorical values → colour, separate rules for activities and summaries.
3. Presets Criticality (TF), WBS, Main resource, Criticality index (F28).
4. Legend generated from the active rule.
5. Collapsed-group critical/sub-group painting with priority order.
6. Label template (≤3 fields, beside/above/inside) with rows per cell 1–3.
7. Tooltip template, default ID, Name, ES/EF, LS/LF, TF, FF, %, main resource.
**Acceptance criteria:**
- Preset *Criticality* paints TF<0 red, 0 crimson, ≤5 d amber, otherwise blue, and the legend lists exactly those four bands.
- A collapsed WBS row containing a critical activity shows a red segment over that activity's dates.
- Changing the label template to Name · Dur · TF updates every visible bar without reload.

#### F51 Hierarchy and filters
**Status:** extend the focus chip. Covers SPG-22…25; uses F05 task 7 and `openEndInfo`.
**Tasks:**
1. Mock the filter bar.
2. Expand-to-level dropdown and Shift-click one-level expand.
3. Hide group rows from level X / up to level Y.
4. Open-ends filters using `openEndInfo` exclusions (§3.5) and Dangling filters from F05.
5. Uses-resource-X filter, invert, show/hide selected.
6. Row structure switch WBS / activity-code dimension / OBS.
**Acceptance criteria:**
- The "No predecessor" and "No successor" filter counts equal the Validation tab's DCMA Logic counts for the same revision.
- Dangling filters are labelled "Dangling" and are not shown next to the DCMA figure.
- Expand to level 2 shows every level-1 and level-2 row and no deeper row.

#### F52 Resource Gantt and diagram strip
**Status:** extends Hub F2 T-02-04 and F23. Covers SPG-26…29. Cost panels gated on F42.
**Tasks:**
1. Mock the Resource Gantt with department roll-ups and the *Diagrams* tab.
2. Department/group summary rows with quantity, duration, cost columns; assignment rows beneath.
3. Overload highlight on rows and periods.
4. Histogram units vs resource-hours, day/week/month buckets, availability series, resource-centre sum.
5. Stackable panels on the shared axis: cost per period, cumulative S-curve, EVA (PV/EV/AC, SPI/CPI), 20–600 px height.
6. Trend panel from F17 data.
**Acceptance criteria:**
- A resource with demand above availability on a day shows that day in the overload colour on both the row and the histogram.
- Summing the resource-hours histogram over the project equals total assignment hours in the XER.
- With no priced activities the cost panel says "cost not set up (F42)" instead of drawing zero.

#### F53 Layouts and output
**Status:** new; F37 task 5 links here for the Gantt. Covers SPG-30…33. Layout **phase 1 = per user** (this card). **Phase 2 = shared team layouts, depends on F54** (§5 D2).
**Tasks:**
1. Mock the layout dropdown and Save/Save as/Reset footer.
2. Layout object: columns, widths, split, rows per cell, filter, collapsed nodes, zoom, range, layers, colour rules, label template, panels.
3. Phase 1 storage is per user, keyed by (user, project). Every layout carries `owner` and `scope: 'user' | 'project'` from day one, with only `user` written in phase 1. Users hand a layout to a colleague by exporting and importing it as JSON.
4. Built-in layouts Planner (CPM), Critical path, Progress update, Resource loading, Baseline comparison.
5. SVG export of the full range with table, scale, legend, data-date line and strip; A3/A1 pagination.
6. Table export CSV/XLSX in layout columns via `xlsxGantt.js`.
7. Date-pinned text annotations saved in the layout and drawn in the SVG.
**Acceptance criteria:**
- Reloading a saved layout reproduces the view pixel-for-pixel against a fixture snapshot.
- The exported SVG opens in a browser and Inkscape with selectable text and covers the whole project range, not just the viewport.
- A layout exported as JSON and imported into another project restores every setting that project's data supports and names any it cannot.
- A layout saved by user A is not listed for user B until B imports A's JSON. Every stored layout has `owner` and `scope` set.

---

#### F54 Admin portal: shared layouts (placeholder)
**Status:** placeholder. No admin-portal card exists on the board yet. This card holds only the layout part, and its wider scope (users, roles, other admin settings) is to be set by Enrico. It is gated on F53 phase 1.
**Tasks:**
1. Mock the admin layout list: publish, rename, retire.
2. Shared layouts are stored with the project (`scope: 'project'`), the same way Spider keeps a named layout table in the project or a `.scnf` file.
3. Users copy a shared layout into their own layouts (a new `owner`, `scope: 'user'`) and edit the copy. A shared layout can't be edited in place by a non-admin.
4. Role check: only admins can write layouts with `scope: 'project'`.
**Acceptance criteria:**
- Once an admin publishes a layout, every user on that project sees it in the dropdown under "Shared".
- A retired layout disappears from the dropdown, but users' copies of it remain.
- Phase-1 layouts load with no data migration.

---

## 5. Decisions and open question

Enrico's decisions on 2026-09-30 overrule my earlier recommendations. They are also recorded in PRD §8.

- **D1 Link style (SPG-13 → F49 task 2):** Spider style is the default and P6 style is an option, saved per layout.
- **D2 Layouts (SPG-30 → F53 task 3, F54):** per user for now, with JSON export/import. Sharing across the team comes later through the admin portal, following the Spider standard (F54). The `owner`/`scope` fields are present from phase 1.
- **D3 Progress fill (SPG-10 → F48 task 6, §3.4):** both physical % and duration % are available; physical % is the default.

**Open, @user to answer:**
4. **Phase 10 order.** Should the P0 items come before or after Phase 4 (F01/F02 parity)? If they come before, the F48 float layers and F49 driving links show day-grid numbers until F02 passes, and the settings panel labels the CPM source (§3.1). My recommendation is to build F47, F50, F51 and F53 now (they don't depend on the CPM) and hold F48 and F49 until F02 passes.
