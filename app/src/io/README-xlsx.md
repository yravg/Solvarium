# Excel vessel-Gantt I/O (`src/io/xlsxGantt.js`)

Import/export for the ClientA-style **daily-grid vessel Gantt** workbooks (`.xlsm`, one day per column,
one merged+filled cell block per activity). Test: `npm run test:xlsx` (fixtures are confidential
OneDrive files; every check SKIPs when the file is missing and only counts / first-3 labels print).

## Approach (why fflate, not SheetJS)
The activity *is* the merged range + its solid fill; community SheetJS drops fills, so the module
unzips with `fflate` and regex-parses `workbook.xml`, `sharedStrings.xml`, `styles.xml` (fills →
cellXfs), `theme1.xml` (theme+tint → RGB, Office HSL tint rule) and the sheet XML. Works in Node
(path or Buffer) and the browser (ArrayBuffer). `xlsx` is not a dependency; writing is hand-built
OOXML (inline strings, one fill/xf per colour).

## Layout contract (readGanttWorkbook)
- Sheet: `opts.sheet`, else first visible sheet whose name starts with `REV`.
- **Date header**: the first row (≤12) with a ≥30-column run of consecutive Excel date serials
  (REV 08B: row 2, C = 2027-01-01 … 2028-07-30). Column ↔ date is `dateHeader.colOfDate`.
- **Body** starts after the day-of-month row (≥28 numeric 1..31 cells; row 6 → body from row 7).
- Row kinds from col B: numeric → `counter`; label matching *Completion Date / HO Date / RFLO at /
  handover* → `milestone`; *CUEL / RFLO / ROS / supplier* → `supplier`; label + spans → `vessel`;
  everything else → `other` (e.g. `SHIPMENT n` / `RESEQUENCE SCENARIO` annotation rows).
- **Span** = single-row merged range (label at top-left) **or** an unmerged text cell; an unmerged
  text cell extends right over empty cells with the *same* fill (single-cell `WOW`/`Field move`
  stay 1 d). Empty merges with no fill are layout-only and ignored. Span = `{label,start,end,days,
  colorRgb,colorTheme?,col,colEnd,merged}`.
- **Counter** rows attach to the closest vessel row above (≤3 rows) whose active-day count best
  matches the total — so `88` under `Post Lay Survey` correctly belongs to `PLB (TBA)`.
- `meta.platforms` comes from sheet `NTP` (header row containing *Wellhead Platform*; date-ish
  columns converted to ISO). `meta.title` = B1, `meta.revision` = A6.

## Colour handling
`fgColor rgb="FFxxxxxx"` → `xxxxxx`; `theme=n tint=t` → theme slot (lt1,dk1,lt2,dk2,accent1..6)
tinted with the Office HLS rule; both kept (`colorRgb` resolved, `colorTheme` raw). Plain white /
theme 0 without tint counts as background. Export always writes explicit RGB fills.

## ganttToProject
Each vessel row → resource (slug id, cap 1); each span → activity `<SLUG>-nn` (dur = calendar days
on the continuous `all7` calendar, `req {slug:1}`, `wbs` = vessel label). Spans on one row are linked
FS in date order with lag = idle days (overlaps clamp to 0 + warning); the first span hangs off a
`START` milestone with lag = offset from `day0` (earliest span start) so plain `solveCPM` reproduces
the as-planned dates exactly (`meta.asPlanned[id] = {start,end,offset,color,vessel}`). Cross-vessel
handoffs sharing a platform token (NTP codes or repeated `[A-Z]{4,}` tokens) go to
`meta.suggestedLinks` only — never into `preds`.

## projectToGanttWorkbook / roundTrip
Fresh workbook: row 1 title, row 2 date serials (dd-mmm-yy, rotated), row 5 month labels (merged),
row 6 day numbers, then per vessel: spacer / label+merged filled spans / counter row (col B = active
days, 1..n across active cells). With `template`, only the schedule sheet's rows ≥ body start are
replaced inside the original package (NTP, calendars, VBA, other sheets kept; header rows verbatim;
stale `calcChain.xml`, conditional formats and data validations dropped). Dates use `res.S/F`
(engine days from `opts.day0`), falling back to `meta.asPlanned`. `roundTrip(buf)` diffs
rows/spans/labels/dates/colors/counters.

## Measured (REV 08B_NEW ONE, 2026-09)
Parse 80–130 ms · 14 sheets · 219 merged ranges · header 2027-01-01→2028-07-30 · 13 vessel rows ·
254 spans (188 merged + 66 single/fill-run; 239 with a fill) · HLV 48 spans, first `Remove TS (FUWR)`
2027-04-30→05-02 (3 d, 00FFCC) · counters CB#1 166 / HLV 145 / DSV 205 / PLB 88 · CPM ok, 255
activities, makespan 267 d from day0 2027-03-01 · roundTrip 0 mismatches · 11 NTP platforms.
Counter vs coloured days: HLV 146 vs 145 (trailing 1-day WOW not charged); DSV 195 vs 205, Transport
Barge #1 157 vs 179 — the counter is the planner's *chargeable* days, not the coloured envelope.
REV 08A reads identically; REV 00 (older layout) reads 18 vessel rows / 234 spans, no counter rows.

## Open issues
Milestone/supplier/annotation rows are not written back (template output keeps only vessel+counter
rows below the header); theme colours export as resolved RGB; multi-row merges are ignored; original
row heights/fonts are not reproduced on rewritten rows.
