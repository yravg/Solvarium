# PRD: Excel Gantt Studio (vessel-Gantt workbooks, two-way)

Status: approved by the owner in chat, 2026-10-19 ("create PRD for this new features and implement directly, strict to
Rust development workflow"). Design canvas: https://claude.ai/artifact/TwihwkRJ1rZkiTetts3tDo (5 boards, Solvarium look).
Cards: `XLG-n` (product), `RS-XLG.n` (Rust port, engine-rs/CHANGELOG.md). Commit footer `PRD: XLG-n` or `PRD: RS-XLG.n`.

## Why

Offshore planners keep the installation plan in a macro workbook (`.xlsm`): one column per day, one row per vessel, every
activity a merged + filled cell block. A second sheet (the platform milestone table, "NTP") reads each bar's dates through
Name Manager entries (one name per bar, pointing at the bar's top-left cell) and a VBA function:
`=INDIRECT(ADDRESS(2,GetFirstColumnOfMerge(<NAME>),,,sheet_name))` (row 2 holds the day dates, `sheet_name` is a name for
the Gantt sheet's A6, which holds the sheet's own name). Today every change is made by hand in Excel: moving a bar means
re-merging cells, re-filling, re-pointing the name, then forcing a recalculation.

Solvarium already reads this layout and can rewrite the Gantt sheet inside the original package (`app/src/io/xlsxGantt.js`,
README-xlsx.md, 39 workbooks swept, 0 mismatches). What it does not do: keep the Name Manager in step (a moved bar leaves its
name on the old cell, so NTP reads a wrong date or `#REF!` with no warning), tell Excel to recalculate on open, show the
workbook (with NTP) inside Solvarium, check the standard installation sequence, or show where the vessels are.

## Goals

1. **Two-way sync (XLG-1..4).** Push a bar in Solvarium; later bars on the same vessel move with it (the import already
   chains a vessel row FS with the idle gaps as lags), and bars on other vessels move too when the vessel hand-offs are
   linked. Nothing moves left by itself; the planner remaps or resequences by hand. The workbook written back keeps
   macros, styles, row heights and every other sheet; each Name Manager entry follows its bar; NTP values are computed by
   Solvarium and stored as the cells' cached values; Excel recalculates on open.
2. **Sequence check (XLG-2).** After any change, list every platform where the standard order is broken (default:
   removal before jacket, jacket before topside, topside before hookup, hookup before painting, pipelay before hydrotest
   and before tie-in). A warning, never a block.
3. **Workbook viewer (XLG-5..6).** A Solvarium window that shows the linked workbook: sheet tabs, formula bar, the NTP
   table with Solvarium's computed values, cells changed since the original shaded, scenarios as extra tabs. An optional
   "Open in GridCraft" mounts the upstream GridCraft app (MIT OR Apache-2.0, built from source by a script, not
   committed) with the patched bytes.
4. **Scenarios from chat (XLG-7).** "Make three scenarios: HLV 5 days late; swap PF-02 and PF-03; second DSV" builds the
   scenarios (existing generative what-ifs + F80 scenario book), each one a copy of the Gantt sheet in one workbook, each
   with its own NTP values, viewable in the viewer and downloadable.
5. **Vessel movement (XLG-8..9).** Platform coordinates from the workbook (hidden sheet with UTM easting / northing per
   platform), each bar's platform from its label, so each vessel's position per day: a field map (working at a platform,
   in transit between two) with a day slider, and a time-location (linear) chart with a SIMOPS mark where two vessels are
   at one platform on one day. Transit time = straight-line distance / speed (knots, editable); sea-route routing is out.
6. **Reports (XLG-10..12).** Word (.docx), PDF (print) and PowerPoint (.pptx) from the open schedule: schedule health
   (PlanLab style: health score, DCMA checks, critical path, float spread), DCMA 14 point (Fuse style: metric table,
   thresholds, pass / fail), vessel campaign (per vessel: days, transits, platform visits, NTP vs CD date) and scenario
   comparison. Same numbers as the screens (no second calculation).

## Non-goals

- Editing cells in the viewer (v1 is read-only; dates change through the Gantt).
- Running the workbook's VBA. Only `GetFirstColumnOfMerge` / `GetLastColumnOfMerge` are emulated, by name.
- A general Excel formula engine. The NTP evaluator covers the functions this workbook family uses (below); any other
  formula keeps its cached value and is counted as "not recomputed".
- Sea-route routing, AIS feeds, GIS servers (ArcGIS / QGIS). A later card may add them.
- Committing the GridCraft build output (about 19 MB of wasm) or any client workbook.

## Anti-goals (a failure even if it works)

- A written workbook that Excel repairs or refuses, or that loses macros, names or other sheets.
- A silent wrong date in NTP: every name that cannot follow its bar is reported by name.
- Client codes, names or files in the repo, golden files or commit messages (`test:no-client-codes`).

## Contracts (pure cores, ported to Rust)

All cores are pure JS modules with a header (input JSON, output JSON with key order, units, refusals), hand-computed tests
first, then golden files from JS and the Rust port (rust-mixed / rust-mixed-port skills). JS stays the oracle and the
fallback (`engineApi`).

- **XLG-2 / RS-XLG.1 sequence check** `app/src/analysis/xlg/sequence.js` `sequenceCheck({ acts, platforms, rules })`:
  `acts = [{ id, label, start, end }]` (engine days, end exclusive), `platforms = [{ code, donor }]` (a removal names the donor
  platform, so it counts for the platform the donor feeds), `rules = [{ before, after }]` over phase keys; phase and platform
  come from the label (`phaseOf`, `platformOf`). Per platform and rule the last-ending `before` against the first-starting `after`. Output
  `{ violations: [{ platform, before: { id, phase, end }, after: { id, phase, start }, overlap }], checked }`, sorted by
  platform then rule order. A label with no platform or no phase is skipped (counted in `checked.skipped`).
- **XLG-3 / RS-XLG.2 names follow bars** `app/src/io/xlsxNames.js` `remapNames({ names, sheet, oldSpans, newSpans })`:
  a name whose formula is one cell of the Gantt sheet inside an old span's merge moves to the same span's new top-left;
  output `{ names: [{ name, ref }], moved, kept, orphans: [{ name, ref, reason }] }`. `patchWorkbookXml` applies it to
  `xl/workbook.xml` and sets `<calcPr fullCalcOnLoad="1"/>`.
- **XLG-4 / RS-XLG.3 NTP evaluator** `app/src/io/xlsxNtp.js` `evalNtp({ sheet, cells, names, gantt: { sheet, cells, merges } })`
  (`gantt.cells` = the Gantt sheet's values above the body: the date row and the sheet-name cell; shared formulas are expanded
  by the JS glue `ntpSheetCells` before the call):
  numbers, strings, `+ - * /`, same-sheet refs and ranges, `MAX` / `MIN` / `IF` / `IFNA` / `IFERROR`, `INDIRECT(ADDRESS(r, c, , , sheet_name))`
  and `GetFirstColumnOfMerge(name)` / `GetLastColumnOfMerge(name)` over the new merges. Output per formula cell
  `{ ref, value, cached, changed, how }` plus `{ recomputed, kept }`. Values are stored as the cells' cached `<v>`.
  Evidence (the owner's vessel workbook, not committed): 227 of 227 formulas on two sheets recomputed equal to Excel's cached values; push of the
  a mid-campaign jacket bar on the HLV row by 5 days moved 15 names, changed 37 NTP cells, 0 orphans, and raised 4 hookup-before-paint notes.
- **XLG-8 / RS-XLG.4 vessel tracks** `app/src/analysis/xlg/tracks.js`: `utmToLatLon({ e, n, zone, south })` (WGS84,
  Krüger series), `vesselTracks({ acts, vessels, coords, day0, speedKn })` -> per vessel per day
  `{ day, state: 'work'|'transit'|'idle', at|from|to, lat, lon }`, transits with distance (nmi, haversine) and hours,
  `simops: [{ day, platform, kind, vessels, standby }]`.
  Decisions (owner, 2026-10-19): before its first bar and after its last a vessel stands by (`idle`) at that platform, and the window
  says so ("standing by at <platform>", legend note). SIMOPS = a platform-day with a working vessel and at least one more vessel working
  or standing by there; `kind` `work` (two or more work, as before) or `standby` (one works, the others stand by; lighter dashed mark).
  An activity booked on several vessels puts each of them at its platform. The platform coordinates ride on the project
  (`project.fieldCoords`), so a saved version keeps the map.

## UI (design canvas boards)

1. Excel sync window (board 1): vessel rows, push field (days) on a picked bar, ripple preview (moved bars in orange),
   sequence panel with Link-after / Keep-with-note actions, write-back summary (merges moved, names followed, NTP rows
   recomputed), Save `<name>-solvarium.xlsm`, Open in viewer.
2. Workbook viewer (board 2): name box, formula bar ("computed by Solvarium" on emulated cells), sheet tabs incl. scenario
   sheets, NTP grid with changed cells shaded and negative float red, "Show changes vs original".
3. Scenarios (board 3): chat builds scenarios; comparison table (finish, delta, platforms behind CD, sequence notes, vessel
   days); Open in viewer, Download, Apply.
4. Vessel movement (board 4): field map with day slider and vessel marker; time-location chart with SIMOPS circles.
5. Reports (board 5): report type, Word / PDF / PowerPoint, A4 preview.
6. Solvarium Field (boards 26-60, cards XLG-20..166): vessel books (DSV, HLV, PLV), field report extraction, daily
   monitoring and the report standard per vessel type. PRD `docs/plans/xlg-field.prd.md`.
7. Solvarium Contract (boards 61-70, cards XLG-167..206): contract completion dates, Exhibit C checks and add-in standards
   as Rules. PRD `docs/plans/xlg-contract.prd.md`.
8. Profiles (boards 71-76, cards XLG-207..230): vessel profiles and production-rate curves read from field reports, fed into
   schedules, risk and the forecast to CD. PRD `docs/plans/xlg-rates.prd.md`.

## Cards

| Card | What | Done when |
|---|---|---|
| XLG-1 | Push a bar by n days from the Excel sync window (incoming-lag edit, CPM ripple, undo) | push +5 on a synthetic vessel book moves the rest of the row by 5, undo restores |
| XLG-2 | Sequence check core + panel | hand-computed cases pass; panel lists violations after a push |
| XLG-3 | Names follow bars on write-back, fullCalcOnLoad | synthetic book: moved names point at new top-left; orphans reported |
| XLG-4 | NTP evaluator, cached values written | synthetic NTP rows equal hand-computed dates after a push |
| XLG-5 | Workbook viewer window | sheet tabs, formula bar, changed-cell shading on the synthetic book |
| XLG-6 | Open in GridCraft (optional build) | closed 2026-10-19, superseded by F115 Workbook viewer + Save workbook (opens in Excel) |
| XLG-7 | Scenario book carries names / NTP per copy; scenarios as viewer tabs | chat "three scenarios" -> book with 3 copies, each NTP computed |
| XLG-8 | Vessel tracks core (UTM, positions, transits, SIMOPS) | hand-computed UTM points and a 3-platform synthetic campaign |
| XLG-9 | Vessel movement window (map + linear chart) | day slider moves the marker; SIMOPS circle on the synthetic overlap |
| XLG-10 | Report model (health, DCMA 14, vessel campaign, scenario comparison) from existing views | numbers equal the screens |
| XLG-11 | Word + PDF writers for the four reports | docx opens (zip + document.xml valid), PDF print page renders |
| XLG-12 | PowerPoint writer (.pptx, hand-built OOXML with fflate) | pptx parts valid; one slide per section |
| RS-XLG.1..5 | Rust ports of the four cores in crate `solvarium-xlg` (.1 sequence, .2 names, .3 NTP, .4 tracks), .5 wasm door with JS fallback | golden files from JS, Rust equal, gate green |

Status 2026-10-19: XLG-1..5, 7..12 and RS-XLG.1..6 done (F114 Excel sync, F115 Workbook viewer, F116 Reports, F117 Vessel movement).
XLG-6 closed (owner decision 2026-10-19): superseded by the F115 Workbook viewer (in-app view of the written workbook) and Save
workbook (opens in Excel); no GridCraft build.

## Test gates

`npm run test:xlg` (cores, hand-computed + synthetic workbook, always runs), `test:xlg-golden` (Rust = JS golden, part of the
engine-rs gate), optional real-file gate on the owner's workbooks through `scripts/fixtures.mjs` keys `xlsx-client-*`
(skips without them; prints counts only). Every new `test:*` goes into `scripts/ci-suites.mjs` and `test.yml` in the same commit.

## Calls made by the builder (owner may overrule)

- Default sequence rules (listed in goal 2), editable per project later.
- Default UTM zone 47 N for the coordinate sheet, editable in the window.
- Transit speed default 8 knots, straight line.
- Viewer v1 read-only; no GridCraft (XLG-6 closed, see Status).
