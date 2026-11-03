# Design: the five community add-ins (CPA), in depth

Date: 2026-11-03. Status: owner answers taken in chat on 2026-11-03; canvas rebuilt from this doc.
PRD: `docs/plans/community-plugins-agent.prd.md` (section 5). Canvas: https://claude.ai/artifact/MwiSUzXzD3s1X4jEcpxZb3
(source `docs/design/cpa-canvas/build.mjs`). Roadmap / handoff: `docs/roadmap/cpa.md`, `docs/handoff/cpa.md`.

## 1. Intent

The owner found the five community plugins shallow (one happy-path window each) and asked how a "community plugin"
differs from an add-in. This doc settles the naming and gives each of the five a real job, the way zzTakeOff's store
plugins do it: a suite of parts, a spreadsheet round trip with a review step, starter content, help inside, and
refusals that say why.

## 2. Decisions taken with the owner (2026-11-03)

| # | Decision | Owner words / reason |
|---|---|---|
| D1 | One word: **Add-in**. "Community" is a source, not a kind. Store gets a Source filter (By Solvarium / By Community / By your company) and a source badge on every row. | "Yes, I agree with your proposal." Same `.solx`, install and runtime. |
| D2 | Every add-in window is **HTML** in a sandboxed frame, in its own top tab, built from uiux A2 parts. | "we can use in html just like zztakeoff did it" |
| D3 | Every table in an add-in window is a **GridCraft grid** (the F182 mount). No new table widget. | "We already have GridCraft right, so we can use that one as well" |
| D4 | **Excel is a door, not the home**: Export to `.xlsx`, edit in Excel, Import, review the diff, Apply. | Owner does these jobs "most probably in excel" today. |
| D5 | **Live preview switch** per window. On: preview reruns 300 ms after the last edit. Off: press Preview. Preview button always shown. | "either directly update the preview or once we press preview" |
| D6 | Follow zzTakeOff's plugin depth (section 3). | "we can follow how zztakeoff do it ... add-ins now still too shallow"; "check how other zztakeoff plugins ... works" |
| D7 | Schedule writes only through Propose / Apply, one named undo step, verified after write. | Existing rule; also links F182 workbooks to the schedule. |

| D8 | Manager, under the owner's 1-hour mandate (2026-11-03): preview first, nothing writes before the person confirms; Excel in and out through GridCraft F182. Fragnet v1: Excel out (impact sheet) only, no Excel in. Progress: match by activity id only; Excel in through an F182 template. Weather v1: a 12-month lost-days table per work type in, calendar exceptions out (hourly metocean later). Monthly: status date + baseline in; narrative + xlsx tables out. | `.checkpoints/manager-mandate.md` |

My calls (owner may change): D5 default on; on projects over 2,000 activities it starts off and says why.

## 3. What zzTakeOff's plugins have that ours lacked (read 2026-11-03, clean room)

Source: `E:\devReference\zzTakeOff\zztakeoff-plugins-part1of1.zip` (16 store plugins, build guide, store pages, placement
shots). Patterns only; no code or text copied.

1. **A plugin is a suite.** Several components (a top tab, a toolbar popover, a right-click full-screen tool, a Help
   component) plus content assets (template library, lists, custom properties, reports). The store page counts them:
   "1 Template Library · 4 Components · 16 Custom Properties".
2. **Store page:** tags (units, categories, Customizable), install count, screenshot carousel, Overview / Discussion,
   Included, Release notes with version, date and Current marker.
3. **Spreadsheet round trip with review** (Price Sync): export with hidden key columns, edit one column in Excel, import,
   a diff screen (Now, New, records it writes) with pills (mixed, changed since export, not found, formula left alone),
   then Apply under one named undo point, then a verify count. A fresh export imported unedited reports no changes.
4. **Refusals say why**, in a table of messages and what to do (wrong file type, key columns deleted, older layout).
5. **Starter content included** (11 starter reports; template-only plugins with rates such as Crew Production Rate and
   Number in Crew).
6. **Admins design, everyone runs** (Report Creator): Designer locked by PIN, standard notes library, export / import of
   designs between workspaces.
7. **Settings tiers:** this browser, my login, the company workspace; a company profile (letterhead, logo).
8. **Dry run** (compute everything, create nothing) and precondition text ("Reading the project..." until one is open).
9. **Placements beyond the tab:** toolbar popover, right-click full screen, reports toolbar, sidebar.

### 3b. From three zzTakeOff videos (watched 2026-11-03; notes in the session notes folder, `zztakeoff-videos.md`)

Only video 1 shows zzTakeOff plugins; videos 2 and 3 are a third party's local HTML demos.
- A plugin is a top tab, a custom screen over one shared data set: custom properties on items plus free lists (V1 1:20-6:40).
- Custom Properties page groups fields made by a plugin apart from fields made by the user (V1 4:50).
- Progress tracker: KPI tiles, % done and % checked bars per activity group, status set by right-click
  (Not started, Installed, QA complete), and a "build programme" step (V1 0:00-2:40). Used on CP05 Tracker.
- MCP: one server URL, setup tabs per agent, and a per-tab consent pop-up before an agent reads a tab (V1 7:25-8:25).
- Store cards: name, version, one-line pitch, install count, Install (V1 13:58).
- Activity card (V3): quantity x rate per resource line; net quantities and natural rates stay the source, grouping
  and wastage are separate adjustments. Productivity keeps Efficiency % as that separate adjustment (V3 10:40-12:00).
- Not shown in any video: settings tiers, admin rights, a CSV round trip, undo, error states. Those come from the
  captured plugin store pages (section 3), not the videos.

## 4. What a community add-in is

An add-in = a `.solx` pack (manifest, scopes, placements) installed from the Add-ins tab. A **community** add-in is one
the Solvarium Community wrote: open source (MIT), its own Community channel, Customizable (fork to a company copy, By your
company), and it ships **starter content** as GridCraft sheets (rate library, weather limits, report templates, delay log,
field sheet mappings).

## 5. Shared anatomy of every add-in

- **Parts:** main top tab; a toolbar popover or Gantt right-click entry; a Help part; starter content; an agent tool.
- **Main tab:** header strip (source badge, version, Live preview switch, Export .xlsx, Import .xlsx, Ask for help);
  left GridCraft grid (inputs, validation colours); right preview (bars or chart + the text every door returns);
  bottom Proposal card (Apply / Discard) and Community box (Share sheet, Customize, channel).
- **Round trip review:** Now → New per row, records it writes, pills, Apply = one named undo step, then "verified n of n".
- **States:** no project open, empty, needs input, refused rows, read-only (no propose scope), large project (live off).
- **Settings:** company profile (letterhead for exports), per-project settings, tier shown on save.

## 6. The five add-ins

### 6.1 Fragnet and EOT kit (`cpa.fragnet`), MVP, core built
- **Parts:** Fragnet tab · Gantt right-click "Fragnet from this activity" (popover) · EOT notice report · Help · tool.
- **Grid, delay event log:** Event · Cause (Employer / Contractor / Neutral) · Notified · Working days · Holds up · Tie
  (before / after) · Status (Draft / Notified / Agreed / Rejected) · Finish shift (computed) · Float used (computed).
- **Rules:** missing days or activity is named, never assumed; before and after together refused; concurrent events
  flagged, not netted; method prospective TIA (MIP 3.6/3.7). Preview all = log order, cumulative, on one copy.
- **Outputs:** proposal "insert F1 between A3 and A4"; Save as delay event (Forensics · TIA); EOT notice (Export .docx,
  company letterhead); impact sheet Export .xlsx (F182). No Excel in for v1 (D8).
- **Starter content:** delay log template; 3 neutral notice layouts. Contract wording stays the user's.
- **Agent:** `solv.cpa.fragnet` (built).

### 6.2 Field progress capture (`cpa.progress`), MVP, core built
- **Parts:** Field progress tab · Import menu entry and drop on Home · Help · tool.
- **Grid, field sheet:** Row id · Activity (matched) · % complete · Actual start · Actual finish · Remaining wd ·
  Comment · Result.
- **Column mapping** on first import (which sheet column is which), saved as a mapping sheet, shareable.
- **Review:** Now → New per activity; pills: unknown activity, duplicate row, finish before start, % over 100, date
  after status date, changed in Solvarium since export.
- **Outputs:** Apply "Progress as of 22/07/2024" (one undo step, verified); Download refused rows (.xlsx).
- **Starter content:** mappings for a P6 export and a common site form; a blank field sheet with the key column.
- **Agent:** `solv.cpa.progress` (built).

### 6.3 Productivity duration model (`cpa.productivity`), milestone 4
- **Parts:** Productivity tab · Inspector section "Duration from rate" · rate library (data) · Help · tool.
- **Grid:** Activity · Quantity · Unit · Rate per crew day · Crews · Efficiency % · Proposed wd = ceil(Q ÷ (rate ×
  crews × eff)) · Today wd · Change · Rate source.
- **Rate library sheet:** Trade · Unit · Rate · Licence · Source · Country. Pick a row to fill the rate.
- **Rules:** integer working days; unit mismatch or missing rate refuses the row; crews ≥ 1; efficiency 1-150 %.
- **Outputs:** proposal "durations from productivity"; engine rule `duration.model` stamped `cpa.productivity@version`.
- **Starter content:** synthetic rate libraries (earthworks, concrete, piling) with licence MIT.
- **Agent:** `solv.cpa.productivity` (to build).

### 6.4 Weather window planner (`cpa.weather`), milestone 4
- **Parts:** Weather tab · KPI card "workable days this month" · limits library · Help · tool.
- **Grid (v1, D8):** 12-month table: Work type · Jan … Dec lost days, in through the F182 template. Later: hourly metocean
  (Date-time · Hs · Wind) and limits per operation derive the same table.
- **Rules:** a window counts only if it lasts the minimum hours; data gaps shown, never filled; per-month workable %
  as P50 / P80 over the years given.
- **Outputs:** calendar proposal (T2 `calendars:write` after Apply); risk model input; Export .xlsx.
- **Starter content:** limits by vessel class; one synthetic metocean year.
- **Reuse:** XLG design board `project/WeatherWindows.dc.html` on https://claude.ai/artifact/TwihwkRJ1rZkiTetts3tDo (design only, no source). **Agent:** `solv.cpa.weather` (to build).

### 6.5 Monthly report and narrative (`cpa.monthly`), milestone 5
- **Parts:** Report tab with Run / Designer / Company · dashboard tile · starter reports · Help · tool.
- **Run:** pick a report and a period; preview live; Refresh data; Print / PDF, Export .docx, Export .xlsx, Copy table.
- **Designer (admins, PIN):** field grid (columns, format, Σ), group by (WBS, area, contractor), sections order,
  standard notes (scope, exclusions), page layout.
- **Grids:** period table (Planned % · Earned % · Actual % · Finish change wd · Critical joined / left · Milestones
  due / met) and variance (Activity · Baseline finish · Current finish · Variance wd · Reason typed).
- **Rules:** read only (T0); needs a baseline, else says so; narrative is a draft from the numbers only, every number
  linked to its cell.
- **Starter content:** 4 reports (monthly progress, variance, critical path change, look-ahead).
- **Reuse:** XLG design board `project/ReportBuilder.dc.html` on the same canvas (design only, no source). **Agent:** `solv.cpa.monthly` (to build), `agent:ask` "summarise this month".

## 7. Approaches considered

| Approach | Trade-off | Verdict |
|---|---|---|
| A. HTML window + GridCraft grid + Excel round trip with review | One grid; Excel stays a door; works in XLG too | **Picked** (D2-D4, D6) |
| B. Excel workbook only (XLG) | Familiar; no in-app preview, no web / desktop host | No |
| C. New in-app table widget per add-in | Fast to draw; duplicates GridCraft | No (nothing built twice) |

## 8. Non-goals and anti-goals

- No add-in writes the schedule without Apply. No internet. No `engine.js` change.
- No client file in the repo or the canvas; samples are synthetic.
- Anti-goal: a grid that looks like Excel but cannot import the owner's sheet (the mapping step is required).

## 9. Left to the builder

- GridCraft as an embeddable part inside a sandboxed frame (F182 is a window today).
- PLG-002 schema rows for structural (fragnet) and progress proposals.
- Hub card code still open. Story ids on the canvas: CPA-013 to CPA-058.
