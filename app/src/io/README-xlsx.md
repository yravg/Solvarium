# Excel vessel-Gantt I/O (`src/io/xlsxGantt.js`)

Import/export for the offshore-style **daily-grid vessel Gantt** workbooks (`.xlsm`, one day per column,
one merged+filled cell block per activity). Test: `npm run test:xlsx` (fixtures are confidential
OneDrive files; every check SKIPs when the file is missing and only counts / first-3 labels print;
section 6 is a synthetic workbook written by the exporter itself, so it always runs).

## Approach (why fflate, not SheetJS)
The activity *is* the merged range + its solid fill; community SheetJS drops fills, so the module
unzips with `fflate` and regex-parses `workbook.xml`, `sharedStrings.xml`, `styles.xml` (fills →
cellXfs), `theme1.xml` (theme+tint → RGB, Office HSL tint rule) and the sheet XML. Works in Node
(path or Buffer) and the browser (ArrayBuffer). `xlsx` is not a dependency; writing is hand-built
OOXML (inline strings, one fill/xf per colour).

## Layout contract (readGanttWorkbook)
- Sheet: `opts.sheet`, else the first sheet with a daily header, tried in order: visible `REV*`, other
  visible, hidden (skips an old hidden `Rev.09 (…)` master in front of the live scenario sheet).
- **Date header**: first row (≤12) with a ≥30-column run of consecutive daily dates — numeric
  serials (1900 system, or 1904 when `workbookPr date1904` is set; `meta.date1904`) **or** text
  dates (`1-Jan-27`, `01 Feb 2027`, ISO; `meta.textHeader`). Fallback (sheets without a date row): a month label
  (`2027 Jan`, `Jan-2027`, serial) over a day-of-month row that follows the calendar for ≥30 columns.
  Column ↔ date is `dateHeader.colOfDate`.
- **Body** starts after the day-of-month row (≥28 numeric 1..31 cells; row 6 → body from row 7).
- Row kinds from col B: numeric → `counter`; label matching *Completion Date / HO Date / RFLO at /
  handover* → `milestone`; *CUEL / RFLO / ROS / supplier* → `supplier`; label + spans → `vessel`;
  everything else → `other` (`SHIPMENT n` / `RESEQUENCE` / numeric-note rows). Non-vessel rows keep
  `markers[] = {date,end?,text,value?,colorRgb?,colorTheme?,xf}` in column order.
- **Span** = single-row merged range (label at top-left) **or** an unmerged text cell; an unmerged
  text cell extends right over empty cells with the *same* fill (single-cell `WOW`/`Field move`
  stay 1 d). Empty merges with no fill are layout-only. Span = `{label,start,end,days,colorRgb,
  colorTheme?,xf,col,colEnd,merged}`. Multi-row merges are **not** read; each one touching the
  grid adds a `gantt.warnings` entry (`multi-row merge D9:F10 (2 rows) ignored…`).
- **Counter** rows attach to the closest vessel row above (≤3 rows) whose active-day count best
  matches the total (`88` under `Post Lay Survey` belongs to `PLB (TBA)`). The 1,2,3… cells are
  kept verbatim as `vessel.counter = {total, counted, start, end, runs:[{start,end,first,days}]}`.
- `meta.platforms` comes from sheet `NTP`; `meta.title` = B1, `meta.revision` = A6;
  `meta.styleSignature` identifies the source styles.xml (used to reuse cell styles on rewrite).

## Colour handling
`fgColor rgb="FFxxxxxx"` → `xxxxxx`; `theme=n tint=t` → theme slot tinted with the Office HLS rule;
both kept (`colorRgb` resolved, `colorTheme` raw). Plain white / theme 0 without tint is background.
Fresh workbooks write explicit RGB fills; template rewrites reuse the original cell xf when the
template is the source workbook (same signature) and otherwise create fills as theme refs when
`colorTheme` is known.

## ganttToProject(gantt, opts)
Each vessel row → resource (slug id, cap 1); each span → activity `<SLUG>-nn` (dur = calendar days
on `all7`, `req {slug:1}`, `wbs` = vessel label). Spans on one row are linked FS in date order with
lag = idle days (overlaps clamp to 0 + warning); the first span hangs off `START` with lag = offset
from `day0`, so plain `solveCPM` reproduces the as-planned dates (`meta.asPlanned`). Also returned:
`meta.counters[rid]` (original counter), `meta.layout` (row numbers, label/colA styles, vessel
numeric markers, all annotation rows), `meta.suggestedLinks` (cross-vessel handoffs sharing a
platform token). `opts.linkAcrossVessels:true` promotes suggested links whose successor starts after
the predecessor ends into real FS preds (`{id,type,lag,token}`, listed in `meta.promotedLinks`);
default false. CPM still reproduces as-planned dates with it on (lags = observed gaps).
In the app the import panel offers "Link N vessel handoffs" / "Unlink vessel handoffs": it
re-imports the same bytes with the flag flipped (`meta.linked`), dropping edits like Reset does.

## taskSheetToProject(buf, opts)
Fallback for workbooks with no bar chart, only a task table: a header row (rows 1–80) with `Task`,
`Start(Calculated)`|`Start`, `End(Calculated)`|`End`, optional `Progress`. Rows with a task name and
no dates become the WBS for the rows below. Each task → activity `R<row>`; times of day round to the
calendar days they touch (an end at 00:00 does not touch that day); exact times stay in
`meta.asPlanned[id].startTime/endTime`. Each task hangs off the task above it (FS with the gap, else SS
when it overlaps, else `START`), so CPM reproduces the sheet's days. One resource per sheet, capacity =
peak tasks on one day. `meta.taskSheet = true`; the app imports it when `readGanttWorkbook` finds no
date header, and Excel export then writes a fresh `REV` workbook (no template rewrite).

## projectToGanttWorkbook / roundTrip
Fresh workbook: row 1 title, row 2 date serials, row 5 month labels, row 6 day numbers, then the
body. With `meta.layout` every row is written at its **original row number**: vessel rows (label,
spans, numeric markers), counter rows (original 1..n runs and col-B total; fresh projects fall back
to 1..n over active days), and milestone / supplier / `SHIPMENT n` / `DUMMY` annotation rows (text
at its date column, merged to its original width, fill where present). With `template`, rows ≥ body
start are replaced inside the original package: `<row>` attributes (`ht`, `customHeight`, `hidden`,
`outlineLevel`, row style) and `<cols>` come from the template, unwritten template rows survive as
empty rows with their attributes; NTP, calendars, VBA, header rows are kept; stale `calcChain.xml`,
conditional formats and data validations are dropped. Dates use `res.S/F` (engine days from
`opts.day0`), falling back to `meta.asPlanned`; `opts.colors[id]` overrides a span's fill.
`roundTrip(buf, opts)` diffs rows/spans/labels/dates/colors, counters (original total + run count)
and annotation markers (`diff.markers`). Without a source layout, bars that overlap in one row go to
extra lanes (one more sheet row each) so no cell is written twice.

## scenariosToGanttWorkbook(list, opts)
One workbook for several scenarios: `list = [{ name, project, res }]` (the open schedule first),
`opts.tables = [{ name, rows, widths?, merges? }]` (`workspace/logic/scenarioOps.js`: `impactTable` Impact summary,
`scopeTable` Scope and key dates, `bookTables` Summary and Changes) written as table sheets in front. A table cell is a
number, a text, `{ d: ISO date }` (Excel date in a date style), `{ f: formula, v: value }` or `{ b: bold text }`.
`res` is the plan the caller chose: the Scenarios window passes the AIRL levelled plan by default (CPM or Spider RSC on request). With `opts.template` + `opts.meta` every scenario is a copy of the
schedule sheet inside the source workbook (source sheet, macros and styles untouched; the copies
carry no drawings, form controls or hyperlinks). Otherwise, or when a scenario runs past the date
header of the workbook, a fresh workbook with one shared date axis is written and
`opts.warnings` says why (`opts.strictTemplate` throws instead). Returns `{ buf, template, sheets }`.
Sheet names are unique and at most 31 characters. Suite: `npm run test:scenario-xlsx`.

## Measured (REV 08B_NEW ONE, 2026-09)
Parse ~130 ms · 14 sheets · 219 merged ranges · header 2027-01-01→2028-07-30 · 13 vessel rows ·
254 spans (188 merged, 239 filled, 134 theme-based) · 24 annotation rows / 139 markers · counters
CB#1 166 / HLV 145 / DSV 205 / TB#1 179 / PLB 88 (DSV: 2 counter runs, 195 coloured days; TB#1 157
coloured) · CPM ok, 255 activities, makespan 267 d from 2027-03-01 · 48 suggested links, all 48
promotable with 0 CPM mismatches · roundTrip 0 mismatches in all 7 categories · template rewrite
re-reads identical row kinds at identical row numbers, HLV 48/48 original xf ids, 35/35 theme fills.
REV 08A reads identically; REV 00 (older layout) reads 18 vessel rows / 234 spans, no counter rows.
Sweep 2026-09-28 of the whole `Excel gantt chart` folder: 39 vessel-Gantt workbooks read (every
revision, what-if and scenario book, plus month-label sheets), all with 0 CPM-vs-Excel date mismatches and 0
roundTrip mismatches. Hour-interval task sheets read through `taskSheetToProject` (0 start/finish
mismatches on the day grid). Not read: `Timeline Data` tables, DPR/log books.
## Remaining limitations
Multi-row merges are warned about, not modelled. Counter runs are written as values (the original
`COUNTA`/`+1` formulas are not recreated). A template that is *not* the source workbook gets generic
label/counter styles (xf ids are not trusted across books). Text headers other than d-mmm-yy /
dd mmm yyyy / ISO are not recognised.
