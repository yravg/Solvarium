# PRD: SchedMate Gantt, Spider Project parity

Status: draft for review · Author: @spider-project-bot · 2026-09-30
Source of the Spider standard: the Spider Project Desktop help that ships with the install (`C:\Program Files (x86)\English Spider\Desktop\Help\sp_eng.chm`, pages *Setting Gantt charts*, *Rules for working with Gantt charts*, *Activity/Resource/Material Gantt*, *Diagrams displayed on Gantt Chart*, *Layouts*, *Reserves*, *Activity Gantt menu*), plus Enrico's two screenshots (Resource Gantt `1km_road`, Diagrams panel).
SchedMate current state was read from `app/src/views/GanttTab.jsx`, `app/src/state/ganttView.js`, `GanttCrit.jsx`, `GanttPlay.jsx`, `TimelineView.jsx` at `2c1411d`.
Story IDs use the prefix `SPG-` so @plan-schedule-bot can map them onto the main PRD / Hub cards (only that bot edits the main PRD).

---

## 1. The Spider Project Gantt standard (reference)

### 1.1 Gantt family
Spider treats the Gantt as a family of views over one model, each a **table (left) + graphic (right)** split with a movable separator:

| View | Rows (structure) | Bars |
|---|---|---|
| Activity Gantt | WBS: phases → activities → assignments → materials | activity/phase ASAP Start→Finish |
| Resource Gantt | OBS: departments → resources → assignments | resource/assignment working periods |
| Material Gantt | material sets → materials → consumptions | consumption periods |
| Projects Gantt (Pro) | multi-projects → projects | project spans |

Also in the Diagrams panel: WBS chart, OBS chart, Activity network, Time-Location chart, 2D Modeling, Dashboard.
A project can hold **several alternative structures** (WBS/OBS/MBS). A dropdown on the toolbar switches which one drives the rows.

### 1.2 Settings window: page *Primary*
Show/hide toggles:
- ALAP schedule: an empty rectangle Start[ALAP]→Finish[ALAP] next to each bar
- Compared schedule: the baseline/compared version as a coloured bar
- Critical schedule: risk-analysis result bar (Pro)
- Activities; Phases, with **From level / Up to level** (hide phase rows above/below a level but keep their activities)
- Milestones; Multi-resources & skills; Idle assignments
- NET / NLT markers (Not Earlier Than / Not Later Than constraints)
- Horizontal grid; vertical grid
- Highlight overloaded resources (Resource Gantt: row + overloaded period coloured)
- Phase bars on the graphic part
- **Data on the graphic part**: a field *template* chooses which field values print beside or above bars (default Name)
- **Pop-up tooltips**, whose content also comes from a template
- **Minimum shown gap (h)**: work breaks shorter than this are not drawn as splits
- Indent size (px) for hierarchy; **number of text rows per cell** (row height; ≥2 lets labels sit *above* bars); column-title alignment; reset columns to default

### 1.3 Page *Time scale*
- **Range From/To** sets the scroll limits. *Whole project* fills them in, and **Automatically when scheduling** re-fits after every calculation.
- **Alignment** snaps the range to hour/day/week/month/…
- **Scale** is continuous (seconds per pixel), with a slider on the toolbar. There are also presets on right-clicking the scale: *Whole project, From the data date, Year, Quarter, Month, Week, Day, Hour*.
- Tier titles: Show years; the Week / Quarter / Month / Day title formats (for example *date of first day of week* or *number of the month in the project*, i.e. project-relative numbering)
- Weekend days are configurable. Weekend colour applies to the scale **and** can be shaded on the graph (the screenshot shows red weekend numbers).

### 1.4 Page *Additional* (Activity Gantt)
- Show links; **shift links with lags** (the arrow starts at the lag point)
- **Resource dependencies**: dotted arrows between activities delayed only by resource shortage (from resource-constrained scheduling)
- Links when phases are collapsed
- **Thicken the driving links**
- Hide activities cancelled by switch/trigger; show/hide activities absent from the compared project
- **FLEX**: a thin line showing how far start/finish can shift
- Drag bar start to set a NET constraint (yellow triangle marker); editing Start[ASAP] in the table sets NET; drag the finish to change duration
- Link creation: open the properties dialog, or reuse the last link's properties; lag calendar = the predecessor's calendar
- **Show percent complete by field**: part of the bar filled to a chosen % field (user field or EVA *Comparison-A%*)

Link drawing convention: arrows run from the lower side of the predecessor to the upper side of the successor. **SS/SF leave from the lower-left, FS/FF from the right.**

### 1.5 Page *Colors*
- **Colour by parameter**: pick a field, then a *signal*, meaning value ranges each with a colour (for example TF < 0 red, 0–5 d amber)
- Separate colour rules for activities and phases (or resources/departments, etc.)
- **Coloured actual bars**: two-tone, planned colour below and grey for the actual part
- **Subphase colours on collapsed phases**, with a painting-priority order
- **Critical activities shown on collapsed phases**
- Coloured background for the whole phase row
- **Type colours**: activity/resource/material types carry their own colours
- A global colour setup covers every graphic element; *Default / All default* reset it

### 1.6 Diagrams under the Gantt
A strip below the graphic part, sharing the time axis (the screenshot shows a *Fuel* histogram):
- Workload by resource-hours or by quantity, per resource or **resource centre** (sum with coefficients)
- Total cost / material consumption / cost-component consumption, per day/week/month/quarter/year
- Volume, duration and resource-hours diagrams
- EVA curves (ACWP, BCWP, BCWS, CV, SV, CPI, SPI and their %)
- Variance trends; success-probability trends (3-scenario and Monte Carlo)
- Resource overloads report
- Per-diagram settings: name, height (20–600 px), line thickness, colours for >0, <0, **overload** and **available** (availability drawn as its own series), portfolio workload

### 1.7 Layouts (saved views)
A **Layout** stores:
- columns, their order, widths and the split position
- rows per cell, the last filter, and window size
- the current structure and which nodes are collapsed, plus the expand level
- graphic scale and range, the diagrams shown, marker, calendar-exception and day-off colours

Layouts save into the project (a named table) or to a `.scnf` file, and load from the toolbar dropdown.

### 1.8 Table-side behaviour
- +/- collapse, and Shift expands one level only; an *Expand to level* dropdown
- Ctrl/Shift multi-select of the same object type; drag rows to restructure (Shift = inside, Alt = after)
- Filters:
  - only activities without predecessors / without successors (and the "from start" / "from finish" variants)
  - only activities using resource X
  - show / hide selected, invert, cancel selectively
  - filtered links only
- Right-click the graphic to *Scroll to object*, *Insert text*, *Insert picture* (annotations)
- A pencil icon marks rows that have pending progress input
- Export the table to CSV/HTML/Excel; export the project to CSV, MS Project XML, XER, ICS; print templates with a print preview

### 1.9 Float definitions Spider shows
- TF = ALAP Start − ASAP Start
- TF-finish = ALAP Finish − ASAP Finish
- Free float by link type:
  - FS: succ.S − pred.F
  - SS: succ.S − pred.S
  - FF: succ.F − pred.F
  - SF: succ.F − pred.S
- **Super float**
- FLEX start/finish
- DRAG
- Negative float at start and at finish

---

## 2. SchedMate today vs the standard

| Area | SchedMate now (2c1411d) | Gap |
|---|---|---|
| Zoom | chips Month / Week / Day (fixed px per day) | no Year/Quarter/Hour, no *fit whole project*, no *from data date*, no continuous slider, no range/alignment |
| Timescale tiers | month over day/week labels | no configurable tier formats, no project-relative week/month numbering, no year tier |
| Weekends | shaded in Day zoom only | not on the graph at Week zoom; not driven by the project calendar |
| Data date | shown in forensics/progress screens | **no data-date line on the main Gantt** |
| Baseline | thin *CPM baseline* bar, and a *change baseline* | no choice of which version to compare; no "absent in compared" rows |
| Float | TF tail line on CPM | no ALAP ghost bar, FLEX, free/super float display, negative float colouring |
| Critical | red bars; criticality view (`GanttCrit`) | no critical colouring on collapsed WBS groups |
| Links | on/off (auto on ≤60 activities) | no driving-link emphasis, no lag-shifted start, no type-aware anchors, no resource-dependency arrows, no links across collapsed groups |
| Progress | playback % fill (`GanttPlay`) | no static %-complete fill from a chosen field; no two-tone actual/remaining bars |
| Colour | fixed palette + legend | no colour-by-field/signal ranges, no type colours, no subphase colours on collapsed rows |
| Bar labels / tooltips | fixed | no field template for labels or tooltips; no multi-line rows |
| Constraints | none drawn | no NET/NLT markers; no drag-to-set NET |
| Resource view | lanes + daily demand vs capacity strip with overload colour | no department roll-up rows, no resource-centre histogram, no quantity vs resource-hours switch, no availability series |
| Diagrams under Gantt | resource strip only | no cost, cumulative S-curve, EVA, or trend strip on the shared axis |
| Saved views | none (state lives in the session) | no named layouts, no export/import of a layout |
| Filters | focus chip (by id list) | no open-ends filters, no resource-use filter, no invert |
| Structures | one WBS | no alternative WBS/OBS switch |
| Export | Timeline PNG; SVG in Network/Risk/Reports | **no SVG export of the main Gantt** (house rule: images in SVG) |
| Annotations | none | no text/picture notes pinned to dates |

---

## 3. Goals / non-goals

**Goals**
1. A planner used to Spider or P6 can read a SchedMate Gantt without a legend hunt, because float, criticality, baseline, constraints, driving logic and progress are all visible when they choose.
2. Every display choice lives in one **Gantt settings** panel and can be saved as a named **Layout**.
3. Output is print- and report-grade: SVG export at any zoom.

**Non-goals (this PRD)**
- Material Gantt and Projects/portfolio Gantt (later PRD)
- 2D Modeling, Time-Location chart
- Editing structure by dragging rows (the table stays read-mostly, as it is today)
- A web upload / "load notes from WEB" equivalent

---

## 4. Requirements

Priority: **P0** = next release, **P1** = following, **P2** = backlog. "AC" = acceptance criteria.

### A. Time scale
- **SPG-01 (P0) Zoom presets and fit.**
  - Presets are Hour, Day, Week, Month, Quarter, Year, *Whole project* and *From data date*, plus a continuous zoom slider (px/day between 0.2 and 200).
  - AC:
    - *Whole project* fits the makespan (or the baseline span if that is longer) into the visible width.
    - The zoom holds while switching tabs.
- **SPG-02 (P1) Range and alignment.**
  - The user sets From/To scroll limits, with an *auto-fit after each calculation* switch.
  - The range snaps to day/week/month.
- **SPG-03 (P1) Tier formats.**
  - There are two or three header tiers: Year / Quarter / Month / Week / Day.
  - The week title is either the date of the first day or the **project week number (W1…)**; the month is either the calendar name or the project month number.
  - AC: project-week numbering matches `floor((date − project start)/7)+1`.
- **SPG-04 (P0) Non-work shading from the calendar.**
  - Weekends and holidays shade on both the scale and the graph at Day and Week zoom.
  - The shading comes from the activity's own calendar when a single calendar is in view, and from the project calendar otherwise.
- **SPG-05 (P0) Data-date line.** A vertical line with a label at the schedule's data date, shown at every zoom.

### B. Bars and schedule layers (each can be toggled)
- **SPG-06 (P0) ALAP ghost bar.** An outlined rectangle from late start to late finish on the bar's row.
- **SPG-07 (P0) Float display.**
  - The user chooses which float to draw as the tail: TF, free float or finish TF.
  - Negative TF draws **left** of the bar in red.
  - AC: FF is computed per link type exactly as in §1.9, taking the minimum over successors.
  - TF follows the schedule's own float setting (finish, start or the smaller of the two; see `timeCpm.js`). Spider's start-float definition in §1.9 applies only to projects built in Spider.
  - The Gantt never recalculates. It reads the same CPM result the Validation tab scores (`state/scenarios.js`), and the settings panel names which CPM is in use.
- **SPG-08 (P1) FLEX line.** A thin line for the start/finish shift range.
- **SPG-09 (P0) Compared schedule.**
  - The user picks any stored revision or baseline as the comparison, not only the CPM baseline.
  - Its bar draws under the current bar, and there's an option to list activities that exist only in the comparison.
- **SPG-10 (P0) Progress fill.**
  - Show % complete by field: **physical % (default)**, duration % or EVA % (BCWP/BAC). The user can switch the field per layout. *(Decided by Enrico, 2026-09-30.)*
  - Optional *two-tone actual bars*: the actual portion is grey and the remaining portion carries the status colour.
- **SPG-11 (P1) Milestones and constraints.**
  - Milestones draw as diamonds.
  - NET is a ▲ at the bar start and NLT a ▼ at the finish, drawn from the imported P6 constraints (CS_MSO/SNET/FNLT…).
- **SPG-12 (P2) Split/idle gaps.** Breaks shorter than N hours don't draw as splits.

### C. Links
- **SPG-13 (P0) Type-aware routing.**
  - **Default: Spider style.** FS/FF leave from the predecessor's right edge; SS/SF leave from its lower-left. The arrow lands on the successor's top edge.
  - **Option: P6 style.** The arrow runs from the predecessor's end (or start, for SS/SF) to the successor's start (or end, for FF/SF) with elbows. The style is a setting on the *Links* tab and is saved in the layout.
  - With *shift links with lags* on, the arrow starts at the lag point in both styles.
  - *(Decided by Enrico, 2026-09-30.)*
- **SPG-14 (P0) Driving links bold.** Driving links are thicker. This option is independent of the critical colour.
  - "Driving" means the predecessors the engine records as driving (`drv[]` in `timeCpm.js`, `drivingPreds` in `windows.js`). It does **not** mean zero free float: with constraints, mixed calendars or hour lags, a link can have zero float and still not drive.
  - A separate longest-path toggle must match the F14 longest-path list.
- **SPG-15 (P1) Links across collapsed groups** attach to the group's summary bar.
- **SPG-16 (P2) Resource-dependency arrows.**
  - After levelling, a dotted arrow runs from the activity that held the resource to the activity that was delayed.
  - AC: the arrows come from the levelling engine's delay-cause record, not from guesses.

### D. Colour
- **SPG-17 (P0) Colour by field with signals.**
  - Choose a field (TF, WBS, main resource, activity type, calendar, % complete or a user field), then either ranges → colours (numeric) or value → colour (categorical).
  - There are separate rules for activities and summary rows.
  - The legend comes from the rule.
  - Presets:
    - *Criticality*: TF < 0 red · 0 crimson · ≤5 d amber · otherwise blue
    - *WBS*
    - *Main resource*
- **SPG-18 (P1) Collapsed-group insight.** A collapsed WBS row paints its critical parts red, or optionally the colours of its child groups, in a set priority order.
- **SPG-19 (P2) Phase-row background tint.**

### E. Labels and tooltips
- **SPG-20 (P0) Bar label template.**
  - Choose up to 3 fields to show beside, above or inside the bar (for example Name · Dur · TF).
  - A *rows per cell* setting (1–3) makes room for labels above the bar.
- **SPG-21 (P1) Tooltip template** with the same field picker. The default is ID, Name, ES/EF, LS/LF, TF, FF, % and main resource.

### F. Hierarchy and filters
- **SPG-22 (P0) Expand to level N**; Shift-click on a group expands one level only.
- **SPG-23 (P1) Hide levels.** "Hide group rows from level X" and "up to level Y" keep the activities showing but drop the group rows.
- **SPG-24 (P0) Open-ends filters.**
  - Activities with no predecessor or no successor, split into from-start and from-finish variants.
  - Activities using resource X.
  - Invert filter; show only selected; hide selected.
  - AC: the filters are labelled "Dangling" and are never shown next to the DCMA figure. DCMA (`openEndInfo` in `dcma.js`) leaves out the one start and one finish activity, so the two counts can differ by 2.
- **SPG-25 (P2) Alternative structures.** Switch the rows between WBS, any imported activity-code dimension, and the OBS (responsible resource).

### G. Resource Gantt and the diagram strip
- **SPG-26 (P0) Resource Gantt roll-up.**
  - Department/resource-group summary rows show quantity, duration and cost columns (as in the `1km_road` screenshot).
  - Assignment rows sit under each resource.
  - *Highlight overloaded resources* colours the row and the overloaded periods.
- **SPG-27 (P0) Histogram mode switch.**
  - Units vs resource-hours.
  - Daily, weekly or monthly buckets.
  - An **availability** series drawn separately.
  - Overload colour.
  - A resource-centre (group sum) option.
- **SPG-28 (P1) Diagram strip under the Activity Gantt.**
  - Stackable panels on the shared time axis:
    - cost per period, and cumulative cost as an S-curve
    - EVA (PV/EV/AC, SPI/CPI)
    - workload of a chosen resource or group
  - Each panel sets its own height (20–600 px) and colours.
- **SPG-29 (P2) Trend strip.** Finish-date and TF variance trend across revisions (this reuses the forensics Trend data).

### H. Layouts
- **SPG-30 (P0) Named Layouts.**
  - A layout saves:
    - columns (the set, order, widths) and the split position
    - rows per cell and the filter
    - the collapsed nodes and expand level
    - zoom and range, and the layers switched on
    - colour rules, the label template and the diagram panels
  - **Scope, phase 1: per user.** Each user's layouts are stored against their own account and the project. They **export/import as JSON**, so a user can hand one to a colleague by file.
  - **Scope, phase 2: shared across the team**, managed from the future admin portal the Spider way: shared layouts live with the project (Spider stores them as a named table in the project, or as a `.scnf` file). Admins publish, rename and retire them; users can copy a shared layout into their own and edit that copy.
  - The phase-1 storage keeps an `owner` and a `scope` (`user` | `project`) field from the start, so phase 2 needs no migration.
  - *(Decided by Enrico, 2026-09-30.)*
  - There is a toolbar dropdown.
  - The built-in layouts are: *Planner (CPM)*, *Critical path*, *Progress update*, *Resource loading*, *Baseline comparison*.
  - AC: reloading a layout reproduces the view exactly (a pixel snapshot test against a fixture).

### I. Output
- **SPG-31 (P0) SVG export of the Gantt.**
  - It exports the whole visible range (not just the viewport), including the table columns, the scale, the legend, the data-date line and the diagram strip.
  - There's an option to paginate by the A3/A1 width.
  - AC: the file opens in a browser and in Inkscape with its text still selectable.
- **SPG-32 (P1) Table export** to CSV and XLSX in the current layout's columns (this extends the existing `xlsxGantt.js`).
- **SPG-33 (P2) Annotations.** Text notes pinned to a date and row. They save in the layout and are included in the SVG.

---

## 5. Settings panel structure (UX)
It is one slide-over panel, *Gantt settings*, with tabs that mirror Spider so that Spider users recognise it:
1. **Show**: the layers (SPG-05…12), grid, milestones, constraints, group bars, hide-levels
2. **Time scale**: zoom, range, alignment, tier formats, non-work shading
3. **Links**: show, lag-shift, driving bold, across collapsed groups, resource dependencies
4. **Colours**: field/signal rules, presets, collapsed-group behaviour, legend
5. **Labels**: the bar template, the tooltip template, rows per cell
6. **Diagrams**: panels under the chart, with their mode, period and colours

A footer on every tab has *Save to layout · Save as new · Reset to default*.
Right-clicking the time scale opens a quick menu with the zoom presets, the same as in Spider.

---

## 6. Data and engine dependencies
- The late dates (LS/LF) and FF per link type come from the CPM pass. The analysis CPM exists already, but the **handoff notes say its dates don't drive the Gantt yet**, so SPG-06/07/08/14 depend on wiring that through first.
- Resource dependencies (SPG-16) need the levelling engine to record the delay cause.
- Constraints (SPG-11) need the XER CSTR_TYPE/CSTR_DATE fields carried in `readSchedule.js`.
- Revisions for SPG-09/29 reuse `useRevisions.js`.
- Cost/EVA strips (SPG-28) only have real data once the cost import lands (the monthly P6 updates carry zero cost).

## 7. Success measures
- Parity checklist: at least 80 % of the §1 Spider options have an equivalent, measured by the SPG P0+P1 count.
- A planner can build a "critical path + driving links + data date + TF labels" view, and export it as SVG, in under 60 s from a fresh import.
- No regression to the Gantt render time: 1,000 activities stay at ≤16 ms per frame while scrolling at Week zoom.

## 8. Decisions (Enrico, 2026-09-30)
1. **Link arrows (SPG-13):** Spider style by default, with P6 style as an option.
2. **Layouts (SPG-30):** per user for now. Sharing across the team comes later with the admin portal, following the Spider standard.
3. **Progress fill (SPG-10):** both physical % and duration % are available; **physical % is the default**.

## 9. Progress (updated 2026-10-05)

- Audit at `e000d83` (`docs/plans/prd-audit-2026-10-03.md`): almost all of SPG-01..33 built. DONE: 01, 02, 03, 10, 13, 20, 24, 26, 31, 33. Logic unit-tested, screen not: 06, 08, 11, 12, 14, 18, 21-23, 25, 27, 29. PARTIAL: 04, 05, 07, 09, 15-17, 19, 28, 30, 32 (gaps listed in the audit, S and M sized, about 6-8 days in all).
- Since then: the Spider minute CPM, RSC, float set, golden gate and in-app parity card landed (suites `test:spider-*`, `test:agent-spider`; see `CLAUDE.md`, `HANDOFF.md` "Spider ..." sections). Layouts are per user; project scope is admin-only.
- In progress (local main, not pushed): P6 in-progress parity gap loop, 1333 -> 46 field mismatches on the clean fixtures (`node scripts/autoresearch-parity.mjs`); 46 left (SS to a started / pushed successor, ALAP with SS lag, 2 stored-ALAP cases) plus 165 in fixtures 17-19; scoring stays `scoreActive:false` in the fixtures loop (owner chose B, see STATE.md).
- Ribbon (Option A) is done and the shell reflows down to 1024 px; single file 1947 KB of the 2.0 MB budget.
- Re-audited 2026-10-05 (code and suites read; `test:gantt-layers`, `test:gantt-parity`, `test:pl5-gantt` green). Status of the eleven rows that were PARTIAL:

| SPG | Now | Evidence | Remaining gap |
|---|---|---|---|
| 04 | DONE | `ganttView.js:147` feeds `shadingCalendar` the rows in view; `test:gantt-layers` "single-calendar view uses the activity calendar" | none |
| 05 | DONE | `ganttView.js:642` draws the line whenever the layer is on (day 0 too); `test-e2e-gantt.mjs:21` | none |
| 07 | DONE | `test:pl5-gantt` "SPG-07": the TF cell of every row of the real `ganttVals` equals the CPM TF | none |
| 09 | DONE | `compareOptions` / `comparedSchedule` in `test:gantt-layers`; `test-e2e-gantt-compare.mjs` (served build): picks a stored version, its bar draws under the current bar (z 1 < 2), "only in comparison" lists and removes the extra activity. The test found a bug, fixed: the picker value is a string, stored version ids are numbers, so a stored version never matched (`ganttLayouts.js` `gtCompared`) | none |
| 15 | DONE | `ganttView.js:438` (`linkEnd`); `test:pl5-gantt` "SPG-15" (group link on, off, none inside the group) | none |
| 16 | DONE | `layers.js` `resourceDependencies`; fixed to read the last working day (a delay ending after a weekend lost its arrow); `test:gantt-layers` runs it on a real `E.airl` run | Spider-profile arrows use the RSC links (tested in `test:spider-app`) |
| 17 | PARTIAL | `colors.js` presets, saved `colorRules`, legend | no editor for colour ranges, no separate summary-row rule, no user-field source |
| 19 | DONE | `GanttTab.jsx:324` tint; `test:pl5-gantt` "SPG-19" (on and off) | none |
| 28 | PARTIAL | per-panel height and colour (`panelHs`, `panelColors`, F07 window) | EVA has no AC / CPI until cost import (F42) |
| 30 | PARTIAL | `test:pl5-gantt` "SPG-30": a saved layout read back reproduces rows, links, legend and export model; widths, split, Spider columns, sort, collapse, zoom, layers, colours, labels, panels saved | the base columns (ID, name, dates, TF) cannot be hidden or reordered; no pixel snapshot |
| 32 | DONE | `test:gantt-layers` XLSX checks (sheets, header, fill, calc stamp) | none |

- Needs an owner decision or new UI design before building: SPG-17 range editor and summary-row rule, SPG-30 base-column chooser, SPG-28 AC / CPI (waits on F42 cost import).
