# Spider Project JSON ↔ AIRL engine (`src/io/spider.js`)

Import/export for Spider Project's *ProjTabJSONExport* files. Test: `npm run test:spider`
(reads read-only fixtures outside the repo; missing files are skipped).

## What the real files look like (verified on 12 exports, Jun–Aug 2025)
- Plain UTF-8, **no BOM** on any fixture (parser strips one if present). Every value is a **string**.
- Full exports have ~148 top-level tables; trimmed exports (`*-2.json`, `*-6/-7.json`) have only
  `project, activities, links, resources` (no `calendars/weeks/days`, no `DPH`, no `Alap`).
- `project {Code, Version, Name, Notes, CurTime (unix s), dataChanged?}`.
- `activities[]`: `Code, Name, Calen, DPH ('Duration'|'Productivity'|'Milestone'|'Hammock'), Alap ('ASAP'),
  Start/Fin (`MM/DD/YY  HH:MM:SS`, two spaces), DurPlan (h, float), DurPlanD (d), VolPlan, Unit, CostTotal,
  Reserv/ReservD, AsapStart/Fin, AlapStart/Fin, EarlyStart/Fin, f_DRAGH/f_DRAGD (withCPD only), StartDir`
  (imposed not-earlier-than date — 29 rows in Meu_Predio). Milestones have no DurPlan. Switch/Trigger not seen.
- `links[]`: `PredCode, SuccCode, TypeSF ('Finish-Start'|'Start-Start'|'Finish-Finish'), LagType ('Time'|'Volume'),
  Lag (absent when 0), LagUnit ('Hour'|'Day'|'% of volume'|'Unit of volume'), Calen, f_UseInSched ('Yes'|'No')`.
  Start-Finish never seen. RSC_advance exports carry extra `f_UseInSched:'No'` resource-dependency links.
- `calendars[]`: `Code, Name, MeanWorkDay, WorkDays, WorkHours, Main ('Main'), WeekCode, Mon..Sun (hours; absent = off)`.
  `weeks[]` duplicates the day hours; `days[]` gives shifts (DayNumber 1=Sun..7=Sat, Start/Fin "8:00").
  `excepts[] {Code, Start, Fin (00:00 = exclusive), WeekCode '0', f_ExPeriod, f_ExPeriodUnit ('Year')}` +
  `calendarsExcepts[] {Except, Calen}` — holidays exist in Meu_Predio and Thesis_BRIDGE.
- `resources[] {Code, Name, Calen, Number, NumPlan}`; `resourcesCosts[] {ResCode, CostCode, Hour, Plan, Total}` (Hour = rate/h,
  several cost components per resource); `assigns[] {OperCode, ResCode, Number, NumPlan, Load, Prod, Start, Fin, DurPlan}`.
- WBS: `wbs[0].Code` = struct code; `wbsCont[] {StructCode, Code, Name, Level}` in tree order (no ParentCode —
  parent inferred from Level); `wbsObjects[] {StructCode, ObjCode, ParentCode}` maps activity → WBS node.

## Mapping (import)
| Spider | Engine |
|---|---|
| activity `Code` / `Name` | `id` / `name` |
| `DurPlan` h ÷ calendar `MeanWorkDay` (fallback WorkHours/WorkDays, else DurPlan/DurPlanD ratio) | `dur` (rounded int wd, min 1 if >0) |
| `DPH='Milestone'` | `dur=0` · `Hammock/Switch/Trigger` → skipped (+warning, links dropped) |
| `TypeSF` | `FS/SS/FF/SF` |
| Time lag `Hour`/`Day` | `lag` = h ÷ link-calendar h/day, rounded |
| `% of volume` | pred DurPlan (SS/FS) or succ DurPlan (FF/SF) × % |
| `Unit of volume` | lag ÷ (VolPlan/DurPlan) of pred (SS/FS) / succ (FF/SF) |
| `f_UseInSched='No'` | link skipped (warning) |
| `StartDir` | FS lag from synthetic milestone `__day0` (calendar days → wd on default cal); `opts.startDir='ignore'` |
| calendars `Mon..Sun` hours>0 + `excepts` | `makeCalendarWithExceptions()` — same shape as `makeCalendar` minus holidays |
| resource `Number` (or NumPlan) / Σ `resourcesCosts.Hour` × h/day | `cap` / `rate` (per day) |
| `assigns.Number` | `req[ResCode]` |
| `wbsCont` names along the Level path | `wbs` = "A / B / C" |
| min `Start` over activities | day 0 (`meta.day0`, ISO); weekday sets `makeCalendar` day0 |
| `ASAP/ALAP`, Start/Fin, Asap*/Alap*, ReservD, f_DRAGH | `meta.spiderDates[code]` only |

Export (`projectToSpiderJSON`) writes the same field names: DurPlan = dur × hoursPerDay (default 8, `opts.hoursPerDay`),
`LagType 'Time'`, `LagUnit 'Hour'`, dates from schedule S/F at `startHour` (08:00), WBS rebuilt from `wbs` paths
(`W001…`), assigns from `req`, BOM prepended (`opts.bom=false` to drop). `projectToSpiderTabText` emits the SPSC
OPER (`Code\tName\tDurPlan…`) and LINK (`PredCode\tSuccCode\tTypeSF\tLagType\tLag\tLagUnit`) blocks.

## Measured (test:spider, 50/50 pass)
- All 12 fixtures parse; activity count = rows − skipped; all links resolve (dropped links warned).
- CPM start within ±1 d of Spider Start: 1km_road 16/17 (94 %), Thesis_BRIDGE 35/36 (97 %), Meu_Predio 53/98 (54 %).
  Elapsed makespan vs Spider span: 1km_road 32 vs 34 d; Thesis_BRIDGE 173 vs 174 d; Meu_Predio 341 vs 343 d.
- Drag (withCPD, Spider d vs ours wd): 1km_road drl 4.76/5, brr 2.02/1; Thesis 8.1.1 32.5/31, 4.1.2 20/20, 4.2.2 20/20;
  Meu_Predio GAR 28.1/28, P4C_I_D10 15/15, P4C_A_D10 12/12, IND_CLS 11.4/10 — top-5 sets agree.
- roundTrip(1km_road_CPM.json): 0 mismatches, CPM 32 → 32. buildConstruction → export → import: identical, 129 → 129; j30 38 → 38.

## Assumptions / open issues
- Whole-day grid: Spider works in hours (e.g. 4.76 d → 5 d, 0.12 d → 1 d), so fractional durations and volume lags round.
- Meu_Predio: Spider dates IND_PL (80 h) 04/01→04/18 11:00 = 10 wd + 3 h (Good Friday not in `excepts`; probably a
  holiday from Spider's local DB or resource productivity) — shifts one chain by 5 d; not reproducible from the file.
- Spider's `Start` is the ES timestamp and can fall on a non-working day (pred finish); we compare on ES or snapped S.
- Trimmed exports without `calendars` get an inferred calendar (h/day from DurPlan/DurPlanD, weekdays from dated rows).
- ALAP, Split, Prior, cost/material tables, multiple WBS structures and resource calendars are not modelled.
