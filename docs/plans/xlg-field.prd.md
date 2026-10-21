# PRD: Solvarium Field (vessel books and field reports in Excel Gantt Studio)

Owner request 2026-10-20. Parent PRD: `docs/plans/excel-gantt-studio.prd.md` (cards XLG-1..12). Design canvas:
https://claude.ai/artifact/TwihwkRJ1rZkiTetts3tDo, rows 6-12, boards 26-60 (version 14, `1792461361-54b7`). The cards
below are copied from the boards one for one (generator in the session scratchpad, `prdgen.mjs`); a card changes on the
board and here in the same session.

All names are synthetic: Package 1 (field PFBB, platforms PB-01..06, sealines SL-01..05), Package 3 (field PFCC), DSV
Petrel, DSV Shearwater (saturation diving), HLV Aurora, HLV Condor, PLB Kestrel, PLB Heron (anchored S-lay barge), CSV
Meridian, AHT Tern, Operator B (client), Contractor A (us), Surveyor D (marine warranty), Diving Contractor C. The
owner's real books and reports stay in their own folders and never enter the repo.

## Why

The owner runs each vessel campaign from an Excel book and receives a daily progress report (DPR), minutes of meeting
(MOM) and persons-on-board list (POB) from every vessel, in several formats per vessel type. The DSV tie-in book is the
house standard; HLV and PLV books have none; no PLV has a daily schedule. Planners retype DPR actuals into the book.

## Goals

1. DSV book (row 6-7): every feature of the owner's DSV tie-in log and dashboard, built from the add-in: hourly Gantt on
   a 06:00 report day, cut-offs read from the sheet name, revision diff, 24 h logbook with charter classes, computed
   dashboard and S-curve, spool register, punch list and repair sub-schedule, workbook health check.
2. HLV book (row 8) and PLV book (row 9): a new standard for each, on the same sheets and rules as the DSV book (6 h
   columns and a 2-week look-ahead for HLV; KP Gantt, lay log, pipe tally, crossings, A&R for PLV).
3. Field reports in (row 10): an inbox for DPR / MOM / POB / memo / certificate files, extraction by PDFcraft (PDF),
   GridCraft (Excel templates) and WordCraft (MOM), a review queue where every value shows its source cell or anchor.
4. Daily monitoring (row 11): DPR actuals to the schedule at the cut-off, downtime by cause across vessels, POB monitor
   without identity data, action register carried across MOMs, gates (marine warranty, RFI, passage plans, handover).
5. One report standard per vessel type (row 12): DPR core plus a profile block per type (DSV air / SAT, HLV, PLV), MOM
   and POB standard, and a template builder. Full text: `docs/references/vessel-report-standard.md`.

## Non-goals

- No OCR in v1 for image-only scans (they are counted and listed for manual entry).
- No extraction of personal identity data: names, passport, birth date and ID numbers are never read or stored.
- No change to the scheduling engines; the books feed the existing CPM through the parent PRD's cores.

## Anti-goals (a failure even if it works)

- A value in the schedule that cannot be traced to its report cell, page anchor or typed entry.
- A signed report edited, or a file of the owner overwritten.
- A real vessel, client or contractor name in a tracked file, golden file or commit message.

## Cards

### 6. DSV tie-in book: the standard

**Board 26 DSV hourly Gantt** (`DsvHourlyGantt.dc.html`). Must show:
- The DSV-Sch. 14-FEB sheet as built: 4 h columns, days 06:00 to 06:00, 7 / 24, weekday header tints, day and hour bands, frozen task columns
- Bar colour by status from Progress (complete green, in progress amber, planned blue); hidden codes 1e-05 / 2e-05 / 3e-05 decoded to a category with progress 0
- FLOAT / BUFFER rows hatched; the PB-05 shutdown window as a shaded band with its name across every row
- Task pane: every inferred link with its source formula (FS, SS, lag in hours, MAX = several predecessors) and the count per source
- Data-date line from the sheet name, checked against start + scroll offset, with ±1 d / ±7 d scroll; TODAY() is a separate line
- Summary row: the sheet AVERAGE beside the duration-weighted % complete

| Card | What | Done when |
|---|---|---|
| XLG-20 | Hourly timescale and view (F-SCH-01..08, F-SCH-23) | the sheet opens at 4 h columns 06:00 to 06:00, the data-date line sits at 14-Feb 06:00, ±1 d / ±7 d move the view 6 / 42 columns and the PDF repeats the header and task columns on A3 (built 0feac148, cfb71bac) |
| XLG-21 | Activity columns, hours and summaries (F-SCH-09, 10, 12, 13, 21, 22, 24, 25; standard 6.2) | "19h", "3h20m" and "0.79d" give the same duration, rows with actual dates never move, the 3-level WBS colours by level and summary % shows AVERAGE and duration-weighted (built 0feac148, cfb71bac) |
| XLG-22 | Status, categories, buffers and windows (F-SCH-14..20) | none of the 12 coded rows keeps its code as progress, buffer rows are out of the weights, location colours per platform and the PB-05 window shows as a band with SNET / FNLT (built 0feac148, cfb71bac) |
| XLG-23 | Links from cell formulas (F-SCH-11) | all 205 tasks have a link source (168 formula, 31 older sheet, 6 open start) and each of the 211 links names the formula it came from (built 0feac148, cfb71bac) |

**Board 27 Cut-offs from sheet names** (`DsvCutoffs.dc.html`). Must show:
- One revision per DSV-Sch. sheet found anywhere in the folder, ordered by the data date read from the sheet name, never by the "(NN)" file suffix
- The year of each cut-off inferred from the campaign start, with the scroll-offset check beside it and a mark when they differ
- For every cut-off: the files where it is the active sheet, the copy kept, tasks, tasks complete and the forecast finish
- The in-place warning on 06-FEB with its three states and the choice to keep the latest or keep all as drafts
- The finish trend over the 12 cut-offs (22-Feb to the 06-Mar peak to 28-Feb 10:00) with tasks complete per cut-off
- Fragments and what-ifs (Mech. Connector, Post-PSD) listed apart from the revisions

| Card | What | Done when |
|---|---|---|
| XLG-24 | Folder import and sheet-name revisions (F-REV-01, 02, 10; §4.4 step 1; standard 6.1) | the 23-file folder gives exactly 12 cut-offs in date order, the visible active sheet is the current revision and Mech. Connector / Post-PSD land as fragments (partly built 7bef9ffc, cfb71bac: the window reads the sample folder; importing a folder of books is open) |
| XLG-25 | Data date and year (F-REV-03; §4.4 step 2) | Dec reads 2025 and Jan / Feb 2026 from the 12-Oct-25 start, a bare "DSV-Sch." takes the file-name date, an hhmm in the file name sets the time and a scroll offset more than 1 d off is marked (built 7bef9ffc, 4223a706, cfb71bac) |
| XLG-26 | Duplicates and edited-in-place cut-offs (F-REV-09; §4.4 step 7) | each cut-off names its kept file, 06-FEB shows the warning with its 3 states, and a revision exports as a new sheet named DSV-Sch. 2026-02-14 (built 7bef9ffc, cfb71bac) |
| XLG-27 | Finish trend (F-REV-06) | the chart plots the 12 forecast finishes with the 06-Mar 19:00 peak at 03-Jan and 28-Feb 10:00 now, and the bars show tasks complete 9 to 188 (built 7bef9ffc, cfb71bac) |

**Board 28 Revision diff and activity match** (`DsvRevDiff.dc.html`). Must show:
- Any two of the 12 cut-offs side by side: each activity's task text and finish on both sides, Δ to the previous and Δ to the baseline in hours, coloured by slip
- Groups for moved, renamed, added and removed rows with their counts, which add up to both row totals (176 and 205)
- Stable activity IDs issued at the first import (05-DEC) shown on every row, new IDs for added rows
- The confirm list: pairs below 0.85 with their text score and neighbour match, Same activity or Added + removed
- The repeated "Move to PB-04" case: the ID pair kept, the text-only pair struck through with its false −412 h
- Baseline picker: oldest cut-off by default, another cut-off, or a new named baseline

| Card | What | Done when |
|---|---|---|
| XLG-28 | Side-by-side cut-offs with slip in hours (F-REV-05; §4.4 steps 5-6) | any two cut-offs list every activity's finish on both sides with Δ prev and Δ base in hours, amber up to 24 h and red beyond (built 7bef9ffc, cfb71bac) |
| XLG-29 | Added / removed / renamed / moved / progress (F-REV-07) | 31-JAN → 14-FEB counts 43 added, 14 removed, 9 renamed, 61 moved and 41 progress changed, and 153 + 9 + 14 = 176, 153 + 9 + 43 = 205 (built 7bef9ffc, cfb71bac) |
| XLG-30 | Stable IDs and the fuzzy confirm list (F-REV-08; §4.4 step 4) | IDs from 05-DEC survive every later cut-off, pairs below 0.85 wait for a click, and the repeated "Move to PB-04" never shows the −412 h shift (built 7bef9ffc, cfb71bac) |
| XLG-31 | Baseline choice (F-REV-04; standard 6.2 revision rule) | the baseline defaults to 05-DEC, another cut-off or a named baseline can be picked, and no later import moves it (built 7bef9ffc, cfb71bac) |

**Board 29 Logbook: 24 h time log** (`DsvLogbook.dc.html`). Must show:
- The Logbook sheet as typed: Date and Start only; End, Dur and the charter category shown as calculated (End = next Start, +1 day across midnight)
- Zebra by day and a date filter that defaults to the last 7 days, with All 114 days one click away
- The 24 h day check: 17 flagged days with their cause (no 00:00 split, End formula two rows down) and one Fix that adds the splits
- A working activity-type drop-down with the contract's 38 types and their category, structured sealine / platform / spool picked from the registers
- Log rows linked to a Gantt activity: actual start, actual finish and hours logged against planned, Mob/Demob hours
- Live hours by category over the whole log (2,736 h), never the stale pivot

| Card | What | Done when |
|---|---|---|
| XLG-32 | Start-only log grid (F-LOG-01, 06, 08; standard 6.3) | typing a Start fills the row above's End and Dur, midnight adds a day, rows zebra by day and the view opens on the last 7 days (built 85a05fb5, cfb71bac) |
| XLG-33 | 24 h day check and the 00:00 split (F-LOG-02, 09) | the 17 days list their cause, Fix adds 8 splits and repairs 1 End formula, every day reads 24.0 h, and a breakdown row closes only at an Operational row on the same location (partly built 85a05fb5, cfb71bac: the 00:00 splits and End fixes are listed, not written into the book) |
| XLG-34 | Activity type picker and structured fields (F-LOG-03, 04, 07) | the type drop-down offers the 38 contract types (no #REF), sealine / platform / spool pick from the registers and each row colours by its charter category (built 85a05fb5, cfb71bac) |
| XLG-35 | Log rows to schedule actuals, live stats (F-LOG-05, 10) | a row takes an activity ID, activity 170 shows 02:00 / 20:00 / 16.0 h, Mob/Demob reads 136 h and the hours panel equals the log total 2,736 h (built 85a05fb5, cfb71bac) |

**Board 30 Charter classification** (`DsvCharter.dc.html`). Must show:
- The Charter lookup: 38 activity types in 6 categories, each with its account (Operator B or Contractor A) and paid share, 0 unmapped
- Grey-area rows counted in Standby (Operator) only with a note; the 2 rows without one listed, and the claim blocked until they are noted
- Hours and day-rate cost per category and month, paid share per category, month totals that add up to the 2,736 h log
- A per-day stacked chart for the month in hand, every day 24 h
- Allowance gauges (breakdown 24 h per 30 d, Operator standby estimate) and the charter period with 0 log hours outside it
- The standby claim to Operator B by month, in hours and USD, written as a values-only sheet

| Card | What | Done when |
|---|---|---|
| XLG-36 | Type to category lookup, account and the Grey-area note (F-PAY-01, 02, 03) | all 38 types map to a category and an account, and a Grey-area row without a note blocks the claim (built 85a05fb5, cfb71bac) |
| XLG-37 | Hours and day-rate cost per category per day and month (F-PAY-04) | the month columns add up to 2,736 h and USD 5,142,800 at USD 48,000 a day with the paid share per category (built 85a05fb5, cfb71bac) |
| XLG-38 | Allowances and the charter period (F-PAY-05, 06) | breakdown shows 64 of 91.2 h, Operator standby 236 of 288 h, and no log hour falls outside on hire 25-Oct-25 00:00 to off hire (built 85a05fb5, cfb71bac) |
| XLG-39 | Standby claim summary sheet | Write charter sheet rewrites the Charter summary in place with values only: claim 548 h, USD 962,800, by month, and the Logbook is unchanged (partly built 85a05fb5, cfb71bac: the sheet downloads as .xlsx; rewriting it in place in the book is open) |

### 7. DSV dashboard, registers and checks

**Board 31 DSV dashboard computed** (`DsvDashboard.dc.html`). Must show:
- The Dashboard sheet in its own layout: a block per sealine, a row per spool step (start, complete, days, shutdown, previous, today, cumulative, weight, overall)
- Weight = planned work days, 92.5 d in total; block and overall % from one weighted function
- Previous and today % from the 10 Feb and 14 Feb cut-off sheets
- KPIs: 91.2 % complete, finish 28 Feb 10:00, span 127 d, operational 69.1 %, weather 312 h, standby 236 + 98 h
- Typed cells that drifted (TODAY()-1, dates, span text, counts, nested AVERAGE) flagged
- The DPR block (past / next 24 h, lookahead, concerns) fed by Logbook, Gantt and Punch List

| Card | What | Done when |
|---|---|---|
| XLG-40 | Computed spool step table: steps from Gantt + Spools, spool-type styles, shutdown tag, weighted block and overall % (F-DASH-02, -04, -05, -06, -10) | T20 = 91.2 % over 92.5 d and no step date is typed (built 1fde7761, cfb71bac) |
| XLG-41 | Snapshots per cut-off: previous + today = cumulative from two revisions; report date and DPR No. from the data date (F-DASH-01, -03) | Step-8 shows 50 + 30 = 80 % and DPR 113 (built 1fde7761, cfb71bac) |
| XLG-42 | KPI cards and live spool counts per sealine from Logbook and Spools (F-DASH-07, -08) | the cards add to the 2,736 log hours and counts equal the register (built 1fde7761, cfb71bac) |
| XLG-43 | Stale-value check: typed cells vs the Gantt, dates over 1 h flagged, Use computed / Keep typed + note (F-QA-07) | 5 findings list and Use computed rewrites only them (built 1fde7761, cfb71bac) |
| XLG-44 | DPR block fed by the book + write-back in the same layout (F-DASH-11, F-IO-02) | Write changes 64 cells, keeps CF and columns, block shows 5 open punch items (partly built 1fde7761, cfb71bac: the writes are listed; writing them into the book is open) |

**Board 32 S-curve planned vs actual** (`DsvSCurve.dc.html`). Must show:
- Weights in planned work days (92.5 d), the same weights the Dashboard uses
- Planned curve from the baseline cut-off (05 Dec, finish 22 Feb), actual from the 12 cut-off snapshots, forecast from the 14 Feb cut-off (28 Feb 10:00)
- Monthly bars plus cumulative lines; the last period ends at the data date (01-14 Feb)
- Variance at the data date: 97.1 % planned, 91.2 % actual, -5.9 pts, finish +6 d
- Spools completed per period (4 / 12 / 11 / 3) and cumulative (30 of 36) beside the % curve
- Operational days per platform and log time by category, read live from the Logbook

| Card | What | Done when |
|---|---|---|
| XLG-45 | Step weights and planned curve from a chosen baseline cut-off, period ends that follow the data date (F-SC-01, F-SC-03) | the planned line reads 18.0 / 58.5 / 92.0 / 97.1 / 100 from DSV-Sch. 05-DEC (built 1fde7761, cfb71bac) |
| XLG-46 | Actual curve from cut-off snapshots and the forecast from the current cut-off (F-SC-01) | actual = 91.2 % at 14 Feb and the forecast reaches 100 % on 28 Feb 10:00 (built 1fde7761, cfb71bac) |
| XLG-47 | Spools-completed count curve beside the % curve (F-SC-02) | the counts are 4 / 16 / 27 / 30 and equal the installed + recovered spools in the register (built 1fde7761, cfb71bac) |
| XLG-48 | Log charts, live: operational days per platform and time by charter category, no pivot cache (F-SC-04, F-QA-05) | the bars add to 78.75 d and the split to 2,736 h (built 1fde7761, cfb71bac) |
| XLG-49 | Write the S-Curve sheet: data table + native chart in the book, the typed sheet kept hidden (F-IO-02) | the chart is a native Excel chart over A2:F10 and S-Curve (typed) still exists (partly built 1fde7761, cfb71bac: the data table downloads as .xlsx; the native chart in the book is open) |

**Board 33 Spool register** (`SpoolRegister.dc.html`). Must show:
- The Spools sheet as a register: one row per spool (30 new + 6 removals), segment, flow from / to, flanges, gaskets, dry weight, fabrication type
- Status of each spool read from the Gantt row linked by spool ID: installed, in progress, planned, recovered, wet stored
- Gaskets derived from the flange class: 900# R70, 1500# R71, anything else CHECK as an error
- Tie-in counts computed: 44 points, 37 new, 7 existing, R70 35, R71 9, 5 risers, 9 PLEM ends
- Name variants of one spool across sheets merged to the register ID, with the sealine column deciding ambiguous rows
- The chain per sealine drawn from flow from / to, removal events, and the heaviest lift against the crane

| Card | What | Done when |
|---|---|---|
| XLG-50 | Spool register linked to the Gantt by spool ID, status live, removal / closing / GN / existing styles, Registers dropdown (F-SPL-01, F-DASH-07, -10) | SP-04-07 shows 80 % from the Gantt and 26 / 30 new installed (built 1fde7761, dd124e15, cfb71bac) |
| XLG-51 | Flange class to gasket rule table and computed tie-in counts that replace the typed ones (F-SPL-02, F-SPL-03) | the rule gives 35 R70 + 9 R71, 0 CHECK, and the counts match 44 / 37 / 7 / 5 / 9 (built 1fde7761, cfb71bac) |
| XLG-52 | Removal spools with optional weight, recovery status and an event log per spool (F-SPL-04, F-DASH-09) | R-04-2 lists wet stored 05 Jan and the planned recovery, weight TBC flagged (built 1fde7761, cfb71bac) |
| XLG-53 | Spool name-variant merge to the register ID, sealine-aware (F-QA-04) | 51 rows merge to SP-04-02 and the 18 SL-02 rows go to SP-02-02 (built 1fde7761, cfb71bac) |
| XLG-54 | Pipeline property sheet, chain diagram per sealine, lift weight vs vessel crane (F-SPL-05, -06, -07) | the SL-04 chain draws 8 spools from flow from / to and the 21.4 t lift shows 43 % of 50 t (built 1fde7761, cfb71bac) |

**Board 34 Punch list and repair sub-schedule** (`PunchRepair.dc.html`). Must show:
- The Punch List sheet with its own columns (No., topic, related to, description, action, recorded by, date, status) plus Owner and Due
- Each item linked to a sealine, platform or spool, and to the Gantt activity that closes it; 5 open, 2 due before 22 Feb
- Items close with the handover certificate of their sealine; open items carried onto the certificate are listed
- The Mech. Connector repair: 14 steps, 70 h (28 Dec 00:00 - 30 Dec 22:00), the vendor mobilisation chain driving, prep steps with 5 h float
- The repair as a fragnet: one summary bar on the main Gantt with FS links in and out
- The leftover Final Deliverables sheet offered as a deliverables list or archived

| Card | What | Done when |
|---|---|---|
| XLG-55 | Punch list linked to location / spool / activity, owner, due, open / closed counts for the Dashboard, close with the sealine handover (F-PUN-01) | P-03 opens Gantt row 171 and the Dashboard shows 5 open, 2 due before 22 Feb (built 1fde7761, cfb71bac) |
| XLG-56 | Repair sub-schedule as a fragnet: 14 chained steps read from the hidden sheet, own 4 h zoom, summary bar and FS links in the main Gantt (F-MECH-01) | the summary reads 70 h and moving its predecessor moves all 14 steps (built 1fde7761, cfb71bac) |
| XLG-57 | Deliverables register from the leftover sheet: item, format, due and received per scope, or archive (F-DEL-01) | Use as deliverables list shows the 64 rows with 1 received and Archive hides the sheet without deleting it (partly built 1fde7761, cfb71bac: the archive steps are listed, not applied to the book) |

**Board 35 Workbook health check** (`BookHealth.dc.html`). Must show:
- One dialog over the open book listing every problem the reader found, worst first, with a count and where it is
- Each finding says what the add-in would write, with Fix / Ignore (Ignore needs a reason, kept in the report)
- The 12 findings of the DSV book: 418 #REF names, 15 dead links, a broken drop-down, 17 log days not 24 h, End two rows down, 6 spool name variants, stale pivots, broken CF, typed dates, progress vs actuals, leftovers, row numbering
- The selected finding in detail (the 17 days and their gaps)
- The template reader: each table found by its anchor text and its row count
- An import report sheet with every finding and decision

| Card | What | Done when |
|---|---|---|
| XLG-58 | Workbook health check with Fix / Ignore per finding and what is written (F-QA-01, -02, -03, -05, -06, -08, -09) | the DSV book lists 12 findings with these counts and Fix selected changes only the 5 ticked findings (partly built c9e3877c, cfb71bac: the fixes are listed as writes, not applied to the book) |
| XLG-59 | Template reader + import report: tables found by anchors, logbook to the Last Row sentinel, type lookup, report sheet (F-IO-01, F-IO-03; extraction map 6.4) | the anchors read 205 / 1,880 / 38 / 36 / 5 rows and Solvarium Report lists every finding (built c9e3877c, f82d42d1, cfb71bac) |

### 8. HLV book: the new standard

**Board 36 HLV hourly Gantt and 2-week look-ahead** (`HlvGantt.dc.html`). Must show:
- 6 h columns on a 06:00-06:00 report day, midnight a thin line, red cut-off line at 01 Feb 06:00
- One row, three layers: baseline grey, actual green with WOW hatched, forecast blue / red critical
- Legacy row pairs merged on import; actual-only rows to the Logbook; doubtful pairs to confirm
- DPR-110 closed, DPR-111 ready to close; closed time hatched; old completed rows collapsed
- EN + local text column, DSV interface rows dashed, 16-day A3 print preset

| Card | What | Done when |
|---|---|---|
| XLG-60 | Standard hourly sheet: 6 h columns on minute data, 06:00 report day, cut-off line, 24/7 (F-GNT-01, 04-06, F-CAL-01, F-HUC-08) | a midnight legacy file opens on a 06:00 cut-off with its 00:00-06:00 gap filled or flagged (built 84a06cb8, 39b66513) |
| XLG-61 | One row, three layers; import pairs Plan / Actual / Forecast rows, rebuilds links from Q formulas, reads h/24 durations, fills and day / shift headers (F-GNT-07..12, F-IMP-01, 02, F-LOG-03) | the 260201 book gives 370 activities and every unpaired row is listed (built 84a06cb8, 39b66513) |
| XLG-62 | Close period replaces the freeze macro; closed rows collapse (F-GNT-13, 18, 20, F-LOG-01, 02) | closing DPR-111 pastes no values and an upstream edit cannot move a closed date (built 84a06cb8, 39b66513) |
| XLG-63 | Bilingual text, narrative to notes, parties, interface rows, transit nm / kn (F-GNT-15..17, 21, 22) | EN / Local / Both switches the column and 1,620 nm at 9 kn shows 180 h (built 84a06cb8, 39b66513, ab167d72) |
| XLG-64 | 2WLA window and print preset, filters, % bar (F-GNT-02, 03, 14, 19) | Print preview gives 3 A3 pages of 64 columns with header rows and sign-off (built 84a06cb8, 39b66513) |
| XLG-165 | Timescale bands and calendar shading: midnight separators, month / day-name / day / hour bands, non-working shading from calendar exceptions, HLV default calendar 24/7 | a 6 h scale shows 4 cells per day and a holiday shades only on a 5-day calendar (book F-GNT-05, 06) (built 84a06cb8, 39b66513) |

**Board 37 Lift and pile registers** (`LiftRegister.dc.html`). Must show:
- Lift Register: item, dry and rigging weight, DAF, contingency, hook load, hook, radius, capacity, utilisation %, limits, MWS CoA, status, done time
- Hook load and utilisation computed; over 90 % flagged with the sign-off reference
- Each lift tied to its Gantt bar: done time = the bar actual finish
- Pile Log: target and achieved penetration, blow count, last 0.25 m, refusal, re-strike
- Registers button: Lifts, Piles, Barges, Hook-up, SIMOPS, one sheet each

| Card | What | Done when |
|---|---|---|
| XLG-65 | Lift Register with computed hook load and utilisation check (F-HLV-09, HLV 6.1.3) | changing DAF on a row recomputes hook load and the 90 % flag (built 84a06cb8, 39b66513) |
| XLG-66 | Pile Log per platform: leg, pile, penetration, blows, refusal, re-strike, grout; pile steps from a template (F-HLV-01..03, F-DPR-17, HLV 6.1.4) | a refusal row needs a sign-off reference before it closes (built 84a06cb8, 39b66513) |
| XLG-67 | Lift to Gantt bar link and MWS CoA gate (F-HLV-10, F-GATE-01) | a lift without CoA keeps its bar out of Ready and the done time follows the bar actual finish (built 84a06cb8, 39b66513) |
| XLG-68 | Register counts feed the KPIs: lifts and tonnes per day, piles driven, h per pile, plan vs actual per operation (F-KPI-05, F-LOG-04) | DPR-111 shows 3 lifts, 10.4 t on the dashboard (built 84a06cb8, 39b66513) |

**Board 38 Hook-up tracker** (`HookupTracker.dc.html`). Must show:
- One row per item, a tick and a date per step: Fit-up, Weld, Visual, NDT, Paint, Others; blank = not applicable
- All platforms in one table; finished platforms collapsed, PB-04 frozen at Rev.0
- Painting detail: B/P, 2nd, Top, Touch-up, Washdown per surface
- Delay computed at the cut-off, with the steps it holds up
- Generated day plan (Day 01..06) and the percent rolled up to each Gantt bar

| Card | What | Done when |
|---|---|---|
| XLG-69 | Tracker grid: items x steps, tick + date, green when done, EN + local text, every platform with its own Rev (F-HUC-01, 03, 06, F-HLV-06, HLV 6.1 sheet 10) | a tick writes the cut-off date and the platform count moves (built 84a06cb8, 39b66513) |
| XLG-70 | Painting detail block with the coat order (F-HUC-02) | a coat cannot be ticked before the coat before it (built 84a06cb8, 39b66513) |
| XLG-71 | Computed delay, step links with lags, generated step plan (F-HUC-04, 05, 07) | an open step past target turns red, lists what it holds up and comes first in the plan (built 84a06cb8, 39b66513) |
| XLG-72 | Roll-up to the Gantt bars and import of the legacy remaining-works sheets (F-HUC-01, 08) | the 260201 Rev.1 sheet gives 20 items, 6 coat rows and P5-HUC at 61 % (built 84a06cb8, 39b66513) |

**Board 39 SIMOPS shifts and sea-fastening** (`HlvSimops.dc.html`). Must show:
- Diving matrix: leg x depth plus the horizontal groutline cut, each cell a shift
- Shift definitions: a-part diving 7 h (LARS 1.5 + bottom 4 + 1.5), b-part lifting 5 h; totals computed
- Task sheets with condition (before / during / after grouting) and SIMOPS class
- Main lift never during a dive: overlaps flagged and moved
- Barge log: cargo, sea-fastening cut, release, transit nm / kn, the 3 → 2 barges what-if

| Card | What | Done when |
|---|---|---|
| XLG-73 | Shift matrix, shift calendar and computed SIMOPS hours (F-SIM-01..03) | moving a cut to another shift updates the cut counts and the 28 h diving total (built 84a06cb8, 39b66513) |
| XLG-74 | Task-sheet register with condition and SIMOPS class, Main = no diving rule (F-SIM-04) | a Main task placed in a diving part is flagged and offered the next b-part (built 84a06cb8, 39b66513) |
| XLG-75 | Barge and sea-fastening log, transit from nm / kn, barge scenario (HLV 6.1.5, F-CMP-01, 03, F-GNT-22) | a barge with welded points cannot be released and the 3 → 2 scenario shows its barge-days (built 84a06cb8, 39b66513) |
| XLG-166 | Shared vessel pool and bunkering: a portfolio view of vessels booked on several projects with overlap warnings, and a fuel model (t / day by transit / DP / anchored) that raises a bunkering activity | HLV Aurora on Package 1 and Package 3 in the same week shows one clash and the fuel model asks for bunkering at 20 % (hlv F-CMP-02, 04) (built 84a06cb8, 39b66513) |

**Board 40 HLV dashboard and change log** (`HlvDashboard.dc.html`). Must show:
- KPI tiles: structures, overall % and SPI, finish variance, hook-up, lifts and piles, punch and deliverables
- Sign-off line: Prepared, Checked, Acknowledged, with role and time
- Weighted progress per platform and step; hook-up weight scaled by the tracker; S-curve plan vs actual
- Vessel time breakdown to date and last 24 h, utilisation %
- Change log per issue; an identical reissue flagged; file name and cut-off checks

| Card | What | Done when |
|---|---|---|
| XLG-76 | HLV dashboard tiles and vessel time breakdown (HLV 6.1.6, 6.1.8, r-hlv-rep 6.2, F-KPI-04) | every tile opens the register or Logbook rows behind it and none can be typed (built 84a06cb8, 39b66513) |
| XLG-77 | Weighted WBS from the jacket and topside templates, S-curve weights (HLV 6.1.7, F-HLV-04, 05) | weights sum to 1.000 and a tracker tick moves the overall % (built 84a06cb8, 39b66513) |
| XLG-78 | Change log written on every issue; a reissue with no change is refused (F-REV-02, HLV 6.0) | 260201 R1 with an equal content hash offers only Keep R0 (built 84a06cb8, 39b66513) |
| XLG-79 | File name from cut-off and Rev, cut-off mismatch checks on import (F-REV-01, 03, HLV 4.2) | the 260129 file is flagged for its 30 Jan cut-off cell (built 84a06cb8, 39b66513) |

### 9. PLV book: the new standard

**Board 41 PLV KP Gantt** (`PlvKpGantt.dc.html`). Must show:
- Rows by Sealine > Phase with KP from, KP to, km and joints; bar labels generated from those fields
- Start-up head, crossings and lay-down head as milestones; A&R shown as a red tick inside the lay bar
- One row, three layers: baseline thin, actual solid, forecast hatched; the cut-off line is the data date
- Forecast respects pipe on deck: a no-pipe hold splits the L2 bar until SH-04 arrives
- Pane: KP reached per line against baseline KP, lay rate scenario and end of lay, gates before the next start-up
- Why rows, not a KP axis: four routes of different length, a shared KP axis lines up unrelated places; the per-line KP strip sits in the pane

| Card | What | Done when |
|---|---|---|
| XLG-80 | PLV standard book: 13 sheets, Settings, KES-Sch. DD-MMM, file name with cut-off and R<n>, Change Log | New book > PLV writes the 13 sheets and a reissue with no change is refused (hlv-book 6.0, 6.2 sheets 1, 2, 13) (built 581f7707, 39b66513) |
| XLG-81 | KP Gantt rows Sealine > Phase with KP, km, joints and a generated label | editing KP to relabels the bar (F-PLB-03, F-PL-06) (built 581f7707, 39b66513) |
| XLG-82 | Lay duration = km / joint length / rate, scenarios plan 60, target 80, rolling 7-day | the scenario moves the end of lay to 27 Dec / 31 Dec / 25 Dec (F-PLB-01, plv F-DPR-14) (built 581f7707, 39b66513) |
| XLG-83 | Heads, crossings, A&R ticks; baseline / actual / forecast on one row, plan dates never retyped; CoA and RFI gate each start-up | L3 start-up shows its open CoA and RFI (plv F-DPR-19, F-GATE-01, F-GATE-02, F-KPI-06) (built 581f7707, 39b66513) |
| XLG-84 | KP strip per sealine: actual KP against baseline KP at the cut-off | L2 reads 10.394 of 13.054 with the baseline mark at 13.054 (hlv-book 6.2 KP strip, plv F-DPR-03) (built 581f7707, 39b66513) |

**Board 42 Lay log per shift** (`LayLog.dc.html`). Must show:
- Per line and shift: KP from / to, joints welded and laid, length = joints x the line's joint length, FJC, anchor moves
- Per-line block on top: joints and metres to lay, laid, balance, lay days, joints per lay day, repairs and repair rate (31.74 km, 2,602 jts, 1.8 %)
- Weld repairs with the joint number, NDT shots, a repair rate above the threshold in red (L1 2.8 %)
- Daily lay rate against plan 60 and target 80 joints per day
- Pane: the selected shift with tension, depth, touchdown check, and what the time log gives: production hours, joints per hour, joint cycle

| Card | What | Done when |
|---|---|---|
| XLG-85 | Lay log per line per shift, b/f and to date derived, length from the joint length of the line | L2 reads 852 jts and KP 10.394 at 27 Nov 24:00 without a typed b/f (plv F-DPR-13, hlv F-PL-01..03, F-PL-07, hlv-book 6.2 sheet 6, plv 6.1 section 5) (built 581f7707, 39b66513) |
| XLG-86 | Weld repair list and NDT: joint no, cause, shots, cut-outs, repair rate per line with a threshold | the total reads 47 / 2,602 = 1.8 % and L1 at 2.8 % turns red (plv F-DPR-16, F-KPI-03, hlv F-PL-05) (built 581f7707, 39b66513) |
| XLG-87 | Lay rate against 60 / 80 j/d, production hours from O > PL time-log rows, joints per production hour, joint cycle from per-joint rows | 27 Nov shows 78 j/d, 22.4 h, 3.48 j/h, 18 min (plv F-DPR-12, F-DPR-15, F-KPI-01, F-KPI-02, hlv F-PL-04, F-PL-09, F-ACT-10) (built 581f7707, 39b66513) |
| XLG-88 | PLV mode of the Logbook: Code > WPK > SubCode list, standby W / CS / CTS / MDT, anchor moves and DMA anchor record, PLB downtime causes, versioned line quantity | a 0-joint shift needs a standby code before it posts (hlv F-ACT-01..05, F-ACT-13, F-DPR-05, F-PL-08, plv F-DPR-04, F-DPR-11, F-DPR-14) (built 581f7707, 39b66513) |

**Board 43 Pipe tally and cargo** (`PipeTally.dc.html`). Must show:
- One row per joint: pipe ID, heat, measured length, cumulative length, shipment, bay, status, weld number, KP, DPR
- Heat search: every pipe of a heat, laid, on deck or rejected, with the weld repairs on it
- Each shipment balances: shipped = laid + rejected + returned + on deck; laid of shipped per barge, utilisation to date and planned
- Pipe on board against the lay rate: stock-out time and joint, the next arrival, the gap, who owns it
- MOM material summary: welds to date and remaining

| Card | What | Done when |
|---|---|---|
| XLG-89 | Per-joint pipe tally with heat search and measured against nominal joint length | joint 852 shows SH03-0264, its heat, cum tally and KP 10.394, and heat H-41825 lists 10 laid + 1 rejected (hlv-book 6.2 sheet 7, hlv F-PL-02, plv F-DPR-13) (built 581f7707, 39b66513) |
| XLG-90 | Cargo and shipments per barge: shipped, rejected, laid, returned, on deck, x of y bar, ETA changes | SH-01 balances 520 and utilisation reads 92.9 % to date, 95.8 % planned (F-PLB-02, hlv-book 6.2 sheet 8) (built 581f7707, 39b66513) |
| XLG-91 | Pipe-on-board constraint and shortfall warning with owner and code, MOM material and weld summary | the warning gives 29 Nov 12:00, joint 926, KP 11.297, 28 h gap to SH-04, and MOM reads 1,347 / 1,255 (F-PLB-02, hlv F-PL-10, F-PL-11) (built 581f7707, 39b66513) |

**Board 44 Crossings, A&R and risers** (`CrossingsAR.dc.html`). Must show:
- Crossings: ID, KP design and as-laid, crossed asset, protection, separation design and as-laid, date, DPR, status
- A&R log: KP, joint, reason, abandon / recover times, hours, standby code, party agreed or own
- Heads: offset along and across against the target box, MWS CoA, riser and spool interface
- Final deliverables issued and due; punch list open A / open B / closed; handover with open punch

| Card | What | Done when |
|---|---|---|
| XLG-92 | Crossing register, design against as-laid KP and separation, SubCode SLEEPER | CX-02 at 296 of 300 mm opens NCR-07 and its KP comes from the Lay Log (hlv-book 6.2 sheet 9, plv 6.1 section 6) (built 581f7707, 39b66513) |
| XLG-93 | A&R log with reason, abandon / recover, head, hours, code, party and agreed / critical flags | 4 events total 81.6 h and AR-03 books to Operator B, agreed (hlv-book 6.2 sheet 10, plv F-DPR-20, F-DPR-21, hlv F-ACT-05) (built 581f7707, 39b66513) |
| XLG-94 | Heads against the target box, MWS CoA per head, riser and spool links (WPK Post_Installed_Riser) | L3 end +12 m reads out and sends S-03B metrology as a proposal (plv 6.1 section 6, F-GATE-01) (built 581f7707, 39b66513, b4011735) |
| XLG-95 | Final deliverables and punch list with handover certificate | deliverables read 6 issued / 3 due and the handover, effective 06 Jan, carries the 3 open items (hlv-book 6.2 sheets 11-12, plv F-GATE-05, F-GATE-06) (built 581f7707, 39b66513) |

**Board 45 PLV dashboard** (`PlvDashboard.dc.html`). Must show:
- KPI tiles: km and joints laid, joints per lay day and per production hour, km per lay day, repair rate, downtime and weather %
- S-curve planned against actual with the weights on the sheet (km share, then start-up / lay / crossings / lay-down / survey)
- Forecast end of lay from the rolling rate, each cut-off kept, against baseline and actual
- Vessel time breakdown and downtime by cause and party
- Sign-off: preparer, OCM, client CSR with signature method and time

| Card | What | Done when |
|---|---|---|
| XLG-96 | PLV KPI tiles computed from the Lay Log and Logbook | the tiles read 31.74 km, 43 j/d, 1.79 j/h, 0.53 km/d, 1.8 %, 18.2 % / 1.6 % (hlv-book 6.2 PLV KPIs, plv 6.5, F-KPI-01..04) (built 581f7707, 39b66513) |
| XLG-97 | S-curve by km with weights on the sheet | line weights read 19.0 / 41.1 / 13.1 / 26.8 % and actual and baseline both reach 100 % (hlv-book 6.2 sheet 4) (built 581f7707, 39b66513) |
| XLG-98 | Forecast end of lay from the rolling rate plus history and scenarios | 27 Nov reads 31 Dec, plan 27 Dec, target 25 Dec, against baseline 03 Dec and actual 06 Jan (plv F-KPI-06, hlv-book 6.2) (built 581f7707, 39b66513) |
| XLG-99 | Vessel time breakdown, downtime by cause and party, sign-off | vessel time sums 2,424 h, downtime 441 h by party, and DPR-101 shows 3 PAdES signatures (hlv F-ACT-09, F-PL-08, plv F-DPR-20, F-DPR-29, hlv-book 6.0 sign-off) (built 581f7707, 39b66513) |

### 10. Field reports into Solvarium: PDFcraft, GridCraft, WordCraft

**Board 46 Field report inbox** (`ReportInbox.dc.html`). Must show:
- Watched folders per vessel and package: files, report days, scans; read where they lie, never copied
- Every file classified: DPR, MOM, POB, site memo, RFI, MWS CoA, handover, passage plan, punch list, video, subcontractor input; unknown ones listed for a person
- Lifecycle per report: draft R0..Rn, superseded, final, signed (digital, wet scan, typed), e-mailed, with time and UTC offset
- Duplicates and twins joined into one record: xlsx + pdf of the same report, the same PDF in three folders, two DPRs for the same day
- Image-only scans per vessel with native twin or OCR need; missing days and broken numbering per vessel

| Card | What | Done when |
|---|---|---|
| XLG-100 | Watched folders per vessel, read in place (dsv F-QA-01, hlv F-LC-06, sources 1.x of all three reports) | adding the 6 vessel folders lists every file with no copy made (built 258ed0d2, 11bc4d16) |
| XLG-101 | File classifier by name pattern, folder and anchors incl. subcon DPRs, forecasts, video metadata (dsv F-DPR-31, F-SAT-03, hlv F-LC-07, file-name variants dsv 5, hlv 5.10, plv 5) | 9,018 of 9,032 files get a type and a report day (built 258ed0d2, 11bc4d16) |
| XLG-102 | Lifecycle state per report: R0..Rn, superseded, final, signed, e-mailed (hlv F-LC-01..05, dsv 4, plv 4, dsv F-DPR-28, plv F-DPR-29) | Kestrel DPR-073 shows Signed without the suffix (built 258ed0d2, 11bc4d16) |
| XLG-103 | Duplicates and twins as one record, native file first (dsv 4.6, hlv 5.2) | DPR-052 xlsx + pdf show as one record and Heron 12 Jun as one day (built 258ed0d2, 11bc4d16) |
| XLG-104 | Image-only count and missing-day gaps per vessel (dsv 6.5, hlv 5.6, plv 1.4, 4, 5) | the scan table reads Heron 290, Condor 124, Kestrel 26 and Petrel January MOMs show as 31 days missing (built 258ed0d2, 11bc4d16) |

**Board 47 PDFcraft: extract a DPR PDF** (`PdfCraftDpr.dc.html`). Must show:
- The DPR page as printed, with every anchor the profile uses outlined (section titles, header labels, column header words) and each extracted value tinted by confidence
- Extracted fields with value, anchor, confidence A / B / C, and the source (native xlsx twin or this PDF) with the cross-check count
- PAdES signature panel: three signature fields, signer role and company, signing time with its UTC offset, valid / invalid, unchanged since the last signature
- OCR mode for image-only scans: zone map from the template, every value flagged needs confirmation beside the page image, blank duplex pages dropped, wet signatures detected but not read
- Status bar: page n / N, signature state, text layer, anchors found

| Card | What | Done when |
|---|---|---|
| XLG-105 | Anchor map on text PDFs: positional words, section titles, column x from header words, time log by regex (dsv 6.5, hlv 6.6 PDFcraft, plv 6.6) | DPR-052 page 1 shows 46 anchors and the 4 weather columns read by x (built 258ed0d2, 11bc4d16) |
| XLG-106 | Field confidence A / B / C and value source, xlsx twin first, PDF cross-check (plv 6.6 rule, dsv 6.5 legend) | DPR-052 lists 12 fields, 2 amber, and 412 of 414 values equal to the workbook (built 258ed0d2, 11bc4d16) |
| XLG-107 | Signature panel and client comments: Signature1..3 with time and offset sets Signed; _Comment annotations become review comments (plv F-DPR-29, F-DPR-30, hlv F-LC-02, F-LC-03, dsv F-DPR-28) | DPR-073 without a suffix shows 3 valid signatures and DPR-001_Comment shows 6 comments (built 258ed0d2, 2e69c52a, 11bc4d16) |
| XLG-108 | OCR mode for image-only scans: native twin first, else zone-map OCR with needs-confirmation, blank pages dropped, signatures detected only, CoA number from the file name (dsv 6.5 image-only, hlv 5.6, plv 1.4, plv F-GATE-01 source) | KES-SM-004 sends 7 flagged values and C2974 1 value to Review |

**Board 48 GridCraft: map an Excel DPR template** (`GridCraftDpr.dc.html`). Must show:
- The DPR workbook as the planner has it, with column B labels outlined as anchors and the cells read at their offsets tinted
- The template map: field, anchor text, offset rule, reliability; row numbers shown drifting between files so fixed rows are never used
- Template profiles per vessel layout (PLV Kestrel, HLV Aurora, DSV Petrel with its first-day variant) and named tables for the Heron coded DPR
- Typed totals against their formulas and the day records: Previous and Accumulated recomputed, mismatches listed with the cell
- The hidden personal-data sheet shown as excluded in the sheet tabs and the pane

| Card | What | Done when |
|---|---|---|
| XLG-109 | Template map by column B anchors + offsets, cached values and formulas both, warn on a missing cache (dsv 6.5 GridCraft, hlv 6.6, plv 6.6) | DPR-012 and DPR-052 extract the same fields although 03.1 moved from row 171 to 208 (built 258ed0d2, 11bc4d16) |
| XLG-110 | Template profile per vessel: 3 layouts + first-day variant, file-name schemes, xlsx to xlsm switch (dsv 5 layouts, hlv 5.1, plv 5) | all 100 Kestrel, 104 Aurora and 113 + 1 Petrel workbooks map with no unmatched anchor (built 258ed0d2, 11bc4d16) |
| XLG-111 | Named tables on the coded DPR read by table name and header (hlv F-ACT-01..04, 6.6 coded column) | Heron C-0002 day 060 reads Table1, Table2 and Table3 with no cell address (built 258ed0d2, 11bc4d16) |
| XLG-112 | Running totals recomputed and typed-vs-formula mismatches listed (hlv 5.7, 6.5 accumulative rule, plv 5 typed previous, dsv 5 totals) | DPR-052 lists G344, F344, H344 and a change to day 52 updates days 53 to 101 (built 258ed0d2, 11bc4d16) |
| XLG-113 | Personal data excluded: hidden embarkation sheet never read, POB names skipped, units and formats normalised on the way in (plv 6.6 skip, dsv 6.5 personal data, dsv 5 and hlv 5.5 units) | no export of any Kestrel DPR contains a value from KES-10.02 (built 258ed0d2, 7e70917e, 11bc4d16) |

**Board 49 WordCraft: extract a MOM** (`WordCraftMom.dc.html`). Must show:
- The MOM page as the writer made it, with header labels, item headings and table header words outlined as anchors
- Header and attendees: document number, revision, date, start and end time, venue; attendees by party with role and company, names never kept
- The 9 standard items with the heading this MOM used for each, missing items shown as missing; tables inside an item read by header row
- Actions with number, owner, due date (text dates as proposals a person confirms), status, and carried-forward or closed actions from earlier MOMs
- Revisions: R0 to R2 tracked changes as a diff with the reason, R2 replacing R0 for the day

| Card | What | Done when |
|---|---|---|
| XLG-114 | MOM header and two-party attendee list by role and company (dsv F-MOM-01, hlv F-MOM-01, plv F-MOM-01, hlv 6.6 WordCraft) | MOM-052 R2 gives number, R2, 11 Dec 2025, 09:00 to 09:40 and 8 attendees with no name (built 258ed0d2, 11bc4d16) |
| XLG-115 | Variant headings mapped to the 9 standard items, nested tables by header row (dsv F-MOM-02, hlv F-MOM-02, plv F-MOM-02, dsv 6.5 WordCraft) | Aurora, Petrel and Kestrel MOMs fill the same 9 items and Marine shows missing on MOM-052 (built 258ed0d2, 11bc4d16) |
| XLG-116 | Actions to the action register: owner, due parsed from text needs confirmation, status, carried forward (hlv F-MOM-03, plv F-MOM-03) | 052-01 proposes 12 Dec 2025, 052-02 goes to Review and 051-02 stays one action across MOM-051 and 052 (built 258ed0d2, 11bc4d16) |
| XLG-117 | Revision diff from tracked changes or R0 to R2 compare, with the reason (hlv F-MOM-14, plv 6.6 WordCraft) | MOM-052 shows POB 262 to 261, previous 263 to 262, out 0 to 1, bunks 38 to 39 and the reason "As per Operator B comment" (built 258ed0d2, 11bc4d16) |

**Board 50 Extraction review queue** (`ExtractReview.dc.html`). Must show:
- Queues by reason with counts: low confidence, Excel vs PDF mismatch, draft vs final, two DPRs for one day, duplicate report number, typo dates, OCR values
- Items in a queue sorted by impact, each with report, day, field and the two values; identical twins closed on their own and logged
- The selected item with both sources side by side and the differing rows marked
- What the decision changes downstream (logbook, charter, schedule) before it is made
- Accept A, accept B, correct or reject, with a required reason; the audit trail of the item; the list of what always needs a person

| Card | What | Done when |
|---|---|---|
| XLG-118 | Review queues by reason with counts, sorted by impact, identical twins and revisions auto-closed with a log line (dsv 6.5 review rules, hlv 6.6 review queue, plv 6.6, hlv 5.2 twins, dsv 4.6 duplicates, plv 4 two DPRs a day) | the queue shows 138 open in 7 queues and Aurora DPR-051 R3 vs Final closes with no person (built 258ed0d2, 11bc4d16) |
| XLG-119 | Decision with required reason and audit trail, downstream preview, source files never edited, "always needs a person" list enforced (dsv 6.5 person rules, hlv 5.7, hlv F-LC-05) | deciding R-0412 as B sets 12 Jun weather down-time to 7.0 h, keeps both values and writes 5 audit lines (built 258ed0d2, 11bc4d16) |

### 11. Daily monitoring: actuals, downtime, POB, actions, gates

**Board 51 DPR to schedule: actuals at cut-off** (`DprToSchedule.dc.html`). Must show:
- The cut-off window (10 Feb 06:00 to 14 Feb 06:00) and the confirmed DPRs inside it; a DPR not yet confirmed in Review is never posted
- DPR-112 time log as proposed Logbook rows: start, activity type, spool / location, hours, Gantt activity; the day closes at 24.00 h; meanwhile streams named and left out
- Gantt actuals on the hourly sheet: actual start, actual finish, progress 1 / 0..1 / 0, remaining hours; the cut-off line at 06:00
- Forecast re-run: old and new finish, the DPR lines that moved it, how many open rows shift
- Write-back summary in the status bar and the pane; changed cells highlighted before saving

| Card | What | Done when |
|---|---|---|
| XLG-120 | Time log to Logbook rows: parse each DPR stream, merge to one stream by priority, propose activity type, spool, location and payment lookup, person confirms (dsv F-DPR-14, 15, F-LOG-01, 02; hlv F-DPR-15, 16, F-ACT-01..04; plv F-DPR-11) | DPR-112 gives 9 rows that sum to 24.00 h and the 2 unsure types wait for confirmation (built e7538b53, 11bc4d16) |
| XLG-121 | Actuals onto the Gantt: actual start / finish = first start / last end of the activity's log rows, progress and remaining from hours, status enum (dsv F-DPR-20; hlv F-DPR-20, 23; plv F-DPR-19; book F-LOG-05) | A-170..172 read 1 and A-173 reads 0.75 with 1.5 h left |
| XLG-122 | Forecast re-run at cut-off with "what moved": drivers per DPR line, buffer absorbed, rows shifted, weighted completion (dsv F-DPR-19, 21; hlv F-DPR-19, 21, 22; plv F-DPR-18, F-KPI-06) | the finish moves 27 Feb 14:00 to 28 Feb 10:00 and the 5 driver lines add up to +20 h |
| XLG-123 | Write back to the vessel book: 36 Logbook rows appended, progress and actual cells set, forecast bars redrawn, formulas left intact, stable-ID matching (dsv 6.6 DPR to Logbook) | the book shows 188 / 205 complete and 0 formula cells were overwritten |

**Board 52 Downtime by cause across vessels** (`DowntimeBoard.dc.html`). Must show:
- One event table for every vessel: vessel, date, from, to, hours, cause as reported, group, account, critical, weather agreed / not agreed, platform, source DPR
- Campaigns side by side: Condor 1,150 h with weather 870 h (75.7 %), Kestrel 18.2 % of calendar hours, Petrel 710 h
- Hours per vessel per day, critical and non-critical apart
- Claimable standby per vessel and the hours that still block a claim (not agreed, no flag)
- Checks: cause spellings merged, causes missing from the list, sum of causes equals the grand total

| Card | What | Done when |
|---|---|---|
| XLG-124 | Downtime event table: one row per event, hours from from / to across midnight, cause, responsible party, spread vessel, critical and weather agreed flags (dsv F-DPR-22; hlv F-DPR-17, 24, 25, 26, F-ACT-05, F-PL-08; plv F-DPR-20, 21, 22) | Condor 2025 reads as 334 events summing to 1,150 h (built e7538b53, 11bc4d16, 767c761f) |
| XLG-125 | Compare vessels and days: campaign table, stacked hours by account, per vessel per day critical / non-critical, pivot refreshed by the add-in (hlv F-DPR-27, 40, F-ACT-09; plv F-KPI-04) | Condor 75.7 %, Kestrel 18.2 % and Petrel 26.0 % show from the same table (built e7538b53, 11bc4d16) |
| XLG-126 | Claimable standby: agreed weather + Operator standby at the standby rate, not agreed and unflagged hours listed to resolve, Operator response kept per event (hlv F-DPR-18; plv F-DPR-21) | Condor shows 806 h claimable and 128 h not agreed (built e7538b53, 11bc4d16) |
| XLG-127 | Downtime checks: cause alias map (trailing spaces, client name for Operator), causes used but not in the list, duplicate summary sheets read once, totals equal the sum of causes (hlv F-DPR-27; plv 2.4 cause list) | the 4 spellings merge and 3 / 3 vessels balance (built e7538b53, 11bc4d16) |

**Board 53 POB monitor** (`PobMonitor.dc.html`). Must show:
- One roster per day: ID, role, company, vessel, arrived, days on board, bed, certificate expiry, status
- POB against beds per vessel and company group: Aurora 268 / 300, Petrel 84 / 96, Meridian 62 / 80, Tern 18 / 24
- Movements per day (in, out, by helicopter or boat) and the crew change forecast that crosses the bed limit
- Checks: expired certificate on board, expiry within 30 days, the same ID twice, free beds
- Personal identity data (name, passport, birth date, ID expiry) shown as excluded, never read

| Card | What | Done when |
|---|---|---|
| XLG-128 | POB roster per day: one row per person per vessel from the POB list, crew sheet and manifest, company groups, bed, days on board (dsv F-DPR-07, 08, F-POB-01, 02; hlv F-DPR-08, 09, F-POB-01, 02; plv F-DPR-07, F-POB-01, 02) | 29 Jan reads as 432 people on 4 vessels (built e7538b53, 11bc4d16) |
| XLG-129 | POB against beds and movements: per vessel and company, in and out per day, crew change forecast, manhours from POB (dsv F-DPR-24, 25, F-POB-03; hlv F-DPR-10, 31, 32, F-POB-03, 04, F-ACT-07, 08; plv F-DPR-25, 26, F-POB-03, 04) | 03 Feb shows Aurora 304 over 300 beds |
| XLG-130 | Certificates and duplicates: BOSIET and medical expiry, expired on board, the same ID twice or on two vessels (dsv F-DPR-26, 29, 30; hlv F-DPR-33, 34, 35, F-POB-05, F-ACT-12; plv F-POB-05, 06) | the 7 expiries, 1 expired and 2 duplicates list (built e7538b53, 11bc4d16) |
| XLG-131 | Identity data excluded: name, passport, birth date and ID expiry are dropped at import, hidden embarkation sheets never opened, attendee lists by role only (dsv F-MOM-01, 07; hlv F-DPR-41, F-MOM-12) | no excluded column reaches the workbook Solvarium writes (built e7538b53, 7e70917e, 11bc4d16) |

**Board 54 Action register from MOMs** (`MomActions.dc.html`). Must show:
- One register of every action from every MOM: ID, MOM, raised, owner, action, due as written and as read, status, Gantt link
- Status counts per vessel: Petrel 146 actions, 121 closed, 19 open, 4 overdue, 6 info; fleet 312 from 247 MOMs
- Due dates read from free text (next Mon, w/e, before tie-in, end of Feb) with the ones to confirm marked
- The history of one action across the MOMs that name it
- Open actions carried into the next MOM, overdue first, linked ones with their activity

| Card | What | Done when |
|---|---|---|
| XLG-132 | Action register from MOMs: one row per action with a stable ID, owner company, raised and closed MOM, info items apart, fleet totals per vessel (dsv F-MOM-02, 08, F-DPR-27; hlv F-MOM-03, 08; plv F-MOM-03, 05) | Petrel reads as 146 actions from 108 MOMs and the fleet as 312 from 247 (built e7538b53, 11bc4d16) |
| XLG-133 | Due dates from text: day / month by the book format, weekday and week-ending words, event words tied to a linked activity, the rest to confirm or set (dsv F-MOM-09; hlv F-MOM-09; plv F-MOM-06) | "end of Feb" shows 28 Feb to confirm and "ASAP" asks for a date (built e7538b53, 11bc4d16) |
| XLG-134 | Action history and carry-over: every MOM that names an action in date order, open actions carried into the next MOM with overdue first (dsv F-MOM-12, 13; hlv F-MOM-10, F-DPR-36; plv F-MOM-07) | ACT-P-131 shows 5 MOMs and MOM-109 opens with 4 overdue (built e7538b53, 11bc4d16) |
| XLG-135 | Actions on the Gantt: an open action linked to the activity it holds, shown on that row and red once the due passes the start (dsv F-DPR-27; plv F-DPR-28) | 11 of 19 open Petrel actions sit on their activities |

**Board 55 Gates: MWS, RFI, passage plans, handover** (`GatesCerts.dc.html`). Must show:
- Every gate on the look-ahead row it holds: MWS CoA, RFI, passage plan, handover
- The MWS chain per platform: CoA, RFI, install; PB-06 has no CoA and its lift on 05 Feb is held
- Passage plans with their approval steps: PP-021 at 2 / 3 gates the 04 Feb transit; register 24 routes, 21 approved
- Handover PB-04 effective 30 Jan with 4 punch items carried as Meridian rows, memo lag shown
- Warnings for missing certificates and for certificates read from a scan

| Card | What | Done when |
|---|---|---|
| XLG-136 | MWS chain: certificate of approval, RFI and install per platform, the install held until the CoA is in the register (plv F-GATE-01, 02; hlv F-HLV-10) | PB-04 and PB-05 show complete chains and the PB-06 lift is held (built e7538b53, 11bc4d16, 767c761f) |
| XLG-137 | Passage plans: register of routes, approval steps per plan with who and when, the transit bar gated by the last step (plv F-GATE-03, 04; hlv F-HLV-11) | PP-021 shows 2 / 3 on the 04 Feb transit and the register counts 21 / 24 |
| XLG-138 | Platform handover: effective date, punch items carried to the follow-up vessel as rows, site and QC memo dates with their lag (plv F-GATE-05, F-DPR-27, F-MOM-09; dsv F-MEMO-01) | PB-04 gives 4 Meridian rows and a 7 day memo lag |
| XLG-139 | Gate warnings: missing certificate or RFI for a planned operation, certificate known only from a scan file name, to confirm (plv F-GATE-06; hlv F-HLV-12) | the 3 missing items and 1 scan list (built e7538b53, 11bc4d16) |

### 12. One report standard per vessel type

**Board 56 Standard DPR core** (`StdDprCore.dc.html`). Must show:
- The generated template sheet "DPR core": 14 sections (0-13), each field with type, unit, rule, source and extraction class A / B / C
- Cut-off 06:00 LT: DPR-0113 of DSV Petrel covers 13 Feb 06:00 - 14 Feb 06:00, POB / ROB / gas snapshots at the cut-off
- File naming <PRJ>-<VSL>_<DOC>_<YYMMDD>_R<n> with 3 examples and the refused suffixes
- Revision R0 / R1.. with reason, locked signed revision, 3 sign-off roles with method
- One activity code tree for all vessels: 6 classes = the charter categories, then operation, then sub-code
- Which fields Solvarium extracts and how reliably; previous / to-date never typed; personal data never read

| Card | What | Done when |
|---|---|---|
| XLG-140 | DPR core sections 0-13 with typed fields and a profile slot, with HSE (14 counters, LTI-free days, inductions, SORC ratio, drills, PTW, man-hours in / out 500 m), weather at 06 / 12 / 18 / 24 with sea-state limits per operation, and the MGO / FW ledger with ROB and endurance | every core field is listed once, a DPR of each vessel type maps to it, and opening + in - out = ROB holds (dsv F-DPR-01, 03..12, 23; hlv F-DPR-01, 03, 04, 06..14, 18, 28, 29; plv F-DPR-01..03, 05..10, 23, 24) (built 931d5a45, e5856ecf) |
| XLG-141 | Cut-off and file naming: 06:00 LT report day, snapshots at the cut-off, <PRJ>-<VSL>_<DOC>_<YYMMDD>_R<n> | a file named "(23)" or "_signed" is refused and DPR-0113 shows 13 Feb 06:00 - 14 Feb 06:00 (r-hlv-book 6.0, r-hlv-rep 6.5, r-dsv-book 6.2) (built 931d5a45, e5856ecf) |
| XLG-142 | Revision and sign-off rules: reason per reissue, no-change reissue blocked, signed revision locked, re-total of later days, 3 roles + method | R1 without a reason cannot be issued and a signed R0 is read-only (r-hlv-rep 6.5, F-LC-01..05) (built 931d5a45, e5856ecf) |
| XLG-143 | Coded time log: one tree CLASS.OP.SUB for DSV, HLV and PLV, classes = charter categories | the 2,736 h of the DSV Petrel log roll up to the 6 classes and an HLV and a PLV log use the same classes (F-ACT-01..05, r-hlv-book 6.1.2, 6.1.9, r-dsv-book 6.3) (built 931d5a45, e5856ecf) |
| XLG-144 | Extraction class per field (A read, B confirm, C typed), native file before PDF before OCR, personal data excluded | every core field carries a class and no identity field exists in the template (r-dsv-rep 6.5, r-hlv-rep 6.6, r-plv-rep 6.6) (built 931d5a45, e5856ecf) |

**Board 57 DSV profile: air and SAT diving** (`StdDsvDpr.dc.html`). Must show:
- Section 5 of the DPR for a DSV, rendered for DSV Petrel DPR-0113: dive log with L/S, R/B, L/B, R/S, max depth, bottom time, table and SurD decompression
- Diver hours per diver (dives, in-water minutes, SurD minutes, standby, surface interval) computed from the log
- Tie-in and spool progress per sealine: 30 new and 6 removal spools, flange class and gasket (900# R70, 1500# R71), weights in planned work days, 90.8 % weighted
- Diving SIMOPS: zone x shift with the other unit and the rule that keeps divers safe
- Air / SAT switch: the SAT variant (DSV Shearwater) swaps in bell runs, the saturation roster and the heliox gas ledger
- Diving gas ledger per mix (5E): O2 for SurD in air, heliox mixes in SAT; remaining and days of cover at the cut-off

| Card | What | Done when |
|---|---|---|
| XLG-145 | Air diving block: dive log with role IDs, times, max depth, bottom time, table, SurD / in-water decompression, chamber, gas; diver hours derived | 8 dives give 226 bottom min and 5.1 diver in-water h with nothing typed (r-dsv-rep 6.1 sec 5, 6A) (built 931d5a45, e5856ecf) |
| XLG-146 | SAT variant: bell-run record, saturation roster (storage depth, days in sat, decompression), heliox gas ledger, ROV dives; switch per vessel | DSV Shearwater shows 2 / 61 bell runs, team A 19 days with a warning at 28 and 9.4 d of heliox cover; gas ledger 5E per mix (O2, heliox 2 / 5 / 13 / 20 %): opening + received - used = remaining, cover days, so O2 shows 1,628 m3 and 7.7 d (r-dsv-rep 6.1 sec 5-7, F-SAT-01..03, dsv F-DPR-16..18) (built 931d5a45, e5856ecf) |
| XLG-147 | Tie-in / spool progress and diving SIMOPS blocks: spools new / removal per sealine, flange class and gasket, punch, weights in work days; zone x shift exclusions | the 5 sealines total 27 / 30 installed, 6 / 6 removed and 84.0 of 92.5 d earned (r-dsv-book 6.1-6.2, r-dsv-rep 6.6) (built 931d5a45, e5856ecf) |
| XLG-148 | DSV KPIs on the DPR: dives, diver hours, spools, weighted %, forecast finish, class hours, punch | the KPI card of DPR-0113 equals the dashboard numbers of the same cut-off (r-dsv-book 6.2 KPIs) (built 931d5a45, e5856ecf) |
| XLG-164 | DPR number and spread equipment: file name file number <PRJ>-<VSL>-DPR-NNN from the project code and day numberlt;PRJfile number <PRJ>-<VSL>-DPR-NNN from the project code and day numbergt;-file number <PRJ>-<VSL>-DPR-NNN from the project code and day numberlt;VSLfile number <PRJ>-<VSL>-DPR-NNN from the project code and day numbergt;_DPR-NNNN_file number <PRJ>-<VSL>-DPR-NNN from the project code and day numberlt;YYMMDDfile number <PRJ>-<VSL>-DPR-NNN from the project code and day numbergt;_Rfile number <PRJ>-<VSL>-DPR-NNN from the project code and day numberlt;nfile number <PRJ>-<VSL>-DPR-NNN from the project code and day numbergt; with the campaign day as number, gaps and duplicates rejected; equipment-on-board register with arrive / depart dates, the DPR lists the set on board that day | DPR-0115 is refused while DPR-0114 is missing and 14 Feb lists the ROV spread but not the demobilised saturation chamber (dsv F-DPR-02, 13) |

**Board 58 HLV profile** (`StdHlvDpr.dc.html`). Must show:
- Section 5 of the DPR for a heavy lift vessel, rendered for HLV Aurora DPR-0042 (31 Jan 06:00 - 01 Feb 06:00)
- Lift register block: dry and rigging weight, DAF, contingency, hook load, hook, radius, capacity at radius, utilisation, status and MWS certificate; the PB-06 topside at 90.2 % is flagged and blocked until its CoA
- Pile register block for PB-06: 8 piles x upend / stab / drive / re-strike / grip / grout with C / P / L, target and true penetration, blows, refusal
- Topside and hook-up checklist counts for PB-04 and PB-05, sea state and crane limits per operation against the forecast window
- Weighted WBS (platform 0.25 = jacket 0.194 + topside 0.056) giving 81.2 %, Condor 2026 downtime flags, HLV KPIs

| Card | What | Done when |
|---|---|---|
| XLG-149 | Lift register block with computed hook load and utilisation, crane / hook, radius, capacity, MWS CoA link and status | L-PB06-TS shows 3,247 t, 90.2 % flagged and cannot turn "ready" without SD-COA (r-hlv-rep 6.1 HLV block, r-hlv-book 6.1.3, F-HLV-09, F-HLV-10) (built 931d5a45, e5856ecf) |
| XLG-150 | Pile register and topside / hook-up checklist blocks: step status C / P / L, target and true penetration, blow count, refusal; items x fit-up / weld / visual / NDT / paint / others | PB-06 counts 4 / 8 driven and PB-04 87.9 % of steps done (F-HLV-01..03, 06, 08, r-hlv-book 6.1.4, 6.1.6) (built 931d5a45, e5856ecf) |
| XLG-151 | Weighted WBS templates and sea state / crane limits: jacket and topside step weights, platform 0.25, limits per operation against the forecast | the 4 platforms give 81.2 % and the topside lift shows go only inside 03 Feb 18:00 - 05 Feb 06:00 (F-HLV-04, 05, 07, r-hlv-book 6.1.7, r-hlv-rep 6.1) (built 931d5a45, e5856ecf) |
| XLG-152 | HLV KPIs and the Condor 2026 additions: lifts and tonnes per day, piles per day and to date, h per pile, hook-up open, critical / non-critical and weather agreed / not agreed downtime, vessel movement | Condor 2025 re-totals to 1,150 h with 870 h weather (75.7 %) (r-hlv-rep 6.2, r-plv-rep 6.2, F-HLV-11, 12) (built 931d5a45, e5856ecf) |
| XLG-160 | Report number, issue and sign-off: number per vessel per campaign with gaps flagged, fixed issue timestamp per revision (never a live NOW()), changed-since-yesterday highlight from a diff, prepared / OIM / CSR sign-off with digital approval, the signed PDF recorded as the final | the set flags DPR-0038 without a final and a reprint keeps the issue time (hlv F-DPR-02, 37..39, 42) |
| XLG-161 | Spread and asset register: vessel and helicopter movement (name, role, on / off-hire, status, ETA) and an asset table that maps the PLANT tag prefix to its field by lookup, not nested IF | AHT Tern shows on-hire 02 Feb with ETA 06:00 and tag PB-04-xx resolves to PFBB (hlv F-DPR-30, F-ACT-06) |

**Board 59 PLV profile** (`StdPlvDpr.dc.html`). Must show:
- Section 5 of the DPR for a pipelay vessel, rendered for PLB Kestrel DPR-0057 (27 Nov 06:00 - 28 Nov 06:00), the 78-joint peak day on L2
- Production per line and shift: joints, metres (x 12.2 m), KP from / to, productive hours, joints per hour, FJC, NDT shots, accepted, repairs
- Versioned line quantities for L1-L4 (2,602 joints, 31.7 km) with laid, balance, repair rate, joints per lay day
- NDT / repair log, special operations (start-up, A&R, crossings, lay-down, riser interface) and the anchor pattern
- PLV KPIs at the day and at campaign close; PLB downtime sub-codes; Heron one-record-two-prints rule

| Card | What | Done when |
|---|---|---|
| XLG-153 | Production per line and shift and the versioned line quantity: joints, metres from joint length, KP, productive hours from OP.LAY rows, balance, lay days | L2 shows 78 joints, 951.6 m, KP 7.466 and 445 joints to go, with nothing typed but joints (F-PL-01..04, 06, 07, r-plv-rep 6.1 sec 5, F-DPR-13..15) (built 931d5a45, e5856ecf) |
| XLG-154 | NDT / repair, FJC and special operations blocks: repair log, crossings, start-up, A&R, lay-down, riser / spool interface | the repair rate re-totals 22 / 1,096 = 2.0 % at this cut-off and 47 / 2,602 = 1.8 % at close (F-PL-05, 09, 11, r-plv-rep 6.1 sec 5-6, r-hlv-book 6.2) (built 931d5a45, e5856ecf) |
| XLG-155 | Anchor pattern and PLB downtime sub-codes: 8-point mooring with runs from the time log, BD.* sub-codes under the common class | A3 and A4 runs by AHT Tern appear without typing and PLB breakdowns total under BD (F-PL-08, F-DPR-05 hlv-rep, r-hlv-rep 6.1.1) (built 931d5a45, e5856ecf) |
| XLG-156 | PLV KPIs and the Heron rule: joints / lay day per line, peak, km per day, repair rate, balance days, downtime and weather %; one record printed as Operator layout and coded table | Kestrel close shows 30 / 47 / 44 / 52 j/d, 18.2 % and 1.6 % (F-KPI-01..04, 06, r-plv-rep 6.5, r-hlv-rep 6.2, F-ACT-10) (built 931d5a45, e5856ecf) |

**Board 60 Standard MOM and POB, template builder** (`StdMomPob.dc.html`). Must show:
- The standard MOM: 9 fixed items filled from the DPR record of the same cut-off, MOM no = DPR no
- An action table on every item: action, owner as a role, due date, open / closed, the MOM it came from; open actions carry forward
- The POB roster columns of the standard, and the identity columns that never exist (struck through)
- Snapshot checks at 06:00: duplicate ref, expired cert, POB above capacity, departure without arrival
- New book: one project, its vessels and profiles, the 12 files it writes with the naming rule, and the open owner questions

| Card | What | Done when |
|---|---|---|
| XLG-157 | Standard MOM with 9 items and an action table: owner, due date, status, carried from MOM no. | MOM-0113 shows A-0109-03 carried open and A-0111-02 closed, and no action without an owner role can be saved (F-MOM-01..04, r-dsv-rep 6.3, r-dsv-book 6.4, F-ACT-11..13) (built 931d5a45, e5856ecf) |
| XLG-158 | POB roster without identity data: person ref, role, company, group, country code, cabin, shift, movement, days on board, cert status; 4 snapshot checks | no template has a name, DOB, passport, client ID or medical column and the hidden embarkation sheet of an old DPR is skipped (F-POB-01..05, r-plv-rep 6.6, r-dsv-rep 6.5) (built 931d5a45, e5856ecf) |
| XLG-159 | Template builder, New book: project, time zone, cut-off, first cut-off, vessels with profiles, writes DPR, MOM, POB and book per vessel | P2 writes exactly 12 files named P2-<VSL>_<DOC>_270301_R0 and lane-only vessels get none (r-hlv-book 6.0, F-GATE, F-LC-06, 07, r-plv-rep 6.6) (built 931d5a45, e5856ecf) |
| XLG-162 | MOM HSE, health and weather blocks: HSE stats, PTW, SORC and man-hours from the previous day's DPR with the man-hours per SORC ratio against target, health matters (drug and alcohol tests, medical, hygiene, water sampling), weather from the forecast import, prepared / reviewed / acknowledged sign table | the ratio reads 1:304 against the 1:300 target (hlv F-MOM-05..07, 13) |
| XLG-163 | MOM spread, cargo, permits and subcontractors: spread vessels with MGO / FW / food endurance days from the consumables ledger, cargo moved yesterday / today, permit counters carried forward as remaining = open + new - closed - handback, subcontractor bullets and AOB, consumable stock Stock / Today / Prev / Cum / Remaining | permits carry 12 + 4 - 5 - 2 = 9 into the next MOM (dsv F-MOM-05, 06, 10, 11; plv F-MOM-08) |

## Test gates

Each card lands with a hand-computed synthetic test (`scripts/test-xlg-<area>.mjs`) in `scripts/ci-suites.mjs` and
`test.yml` in the same commit. An optional real-file gate reads the owner's books and reports through
`scripts/fixtures.mjs` keys (`xlsx-client-*`, `dpr-client-*`), prints counts only and skips without them.
`test:no-client-codes` must stay green.

## Traceability

The `F-<area>-nn` ids in the cards are the feature ids of the owner-side source survey (five reports: DSV book, DSV
reports, HLV book, HLV reports, PLV reports; 354 features). The survey stays outside the repo because it quotes the
client files. Coverage check on 2026-10-20: every survey feature is cited by at least one card (zero gaps).

## Open owner questions

See section 13 of `docs/references/vessel-report-standard.md` (10 questions: cut-off hour per vessel type, project time
zone, HLV platform weights, PLV repair-rate threshold, lift register contents, maximum saturation days, a man-hour
factor, signed PDF form, the look-ahead name, man-day hours).
