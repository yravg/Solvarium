# PRD: Vessel profiles and production-rate curves (Solvarium Field, Profiles group)

Owner request 2026-10-20: "I want the DSV / HLV / PLV profile with production-rate curves, like the close-out productivity
statistics. For Package 3, extract from the Excel / PDF reports. This should be main features as well." Parent PRDs:
`docs/plans/excel-gantt-studio.prd.md` and `docs/plans/xlg-field.prd.md` (the DPR standard of row 12 is where the rates are
read from). Design canvas: https://claude.ai/artifact/TwihwkRJ1rZkiTetts3tDo, row 15, boards 71-76 (version 21,
`1792590628-e3a2`). The cards below are copied from the boards one for one; a card changes on the board and here in the same
session.

All names are synthetic: Package 1 (field PFBB, the close-out reference), Package 3 (field PFCC, platforms PC-01..PC-35),
vessels PLB Kestrel, PLB Heron, HLV Albatross, HLV Condor, DSV Petrel, DSV Shearwater, tender T-07. The owner's close-out
reports, daily tracking books and DPRs stay in their own folders; real vessel, field and company names never enter the repo.
Personal data in DPRs and POB lists (names, passport or ID numbers, birth dates) is never read into a profile.

## Why

Durations of offshore activities (pipelay, risers, hook-up, tie-ins, diving) are planned from rates nobody keeps in one place.
The rates exist: daily reports, tracking books and close-out reports carry every joint, spool, lift and dive. A vessel profile
turns them into rate curves with their basis, and those curves feed the schedules (P6, Spider, AIRL), the risk model and the
forecast to each contract completion date (row 13).

## Goals

1. Vessel profile library: one profile per vessel (type, spread, capability, joint length, calendar, downtime profile, sources)
   with rate curves, versions frozen per tender, the activity taxonomy with free-text mapping, source trace and a
   personal-data filter (board 71).
2. Rates from field reports: template detection per DPR layout, PDF text with an OCR queue for image-only pages, Word
   close-out tables, the one-report-per-day rule, data checks with severity, minutes not hours, remarks, joint-length check (board 72).
3. Production-rate curves (the close-out dashboard look): daily series, P10 / P50 / P90 and cv, learning factor, S-curve in
   count and hours with the plan, rate vs normaliser, productive vs downtime by cause, start-up / laydown / partial-day flags,
   repair rate, event-duration histogram, activity x location matrix, direct vs support Pareto (board 73).
4. Rates into schedules and risk: quantity / rate = duration on the working calendar; P6 duration, user field and XER;
   Spider volume-driven productivity; AIRL vessel resource with learning on the first units; 3-point or fitted distributions
   with correlation by vessel; weather downtime as a risk event on the vessel calendar; template activity expansion (board 74).
5. Earned rate and forecast to CD: earned vs planned daily and cumulative, forecast from the rolling 7-day rate and from the
   profile P50, P10 / P90 finish band, alarm under P10, weekly rate report, DPR actuals to the schedule (board 75).
6. Benchmark and tender: weather-adjusted rate by month, Package 1 vs Package 3 benchmark with incompatible pairs blocked,
   tender estimator scope -> P10 / P50 / P90 durations and spread cost, lessons tagged to rates, agent answers from the library (board 76).

## Rate basis rule (binding)

Every rate carries its basis: direct h, window, production h or calendar day, plus its unit and normalisers (OD, wall, water
depth band, spool type, piles, line length). Two rates with different bases are never compared or averaged without the
conversion factor shown (utilisation u = production h / 24). P10 / P50 / P90 use full days only; partial days are flagged and excluded.

## Records

- Vessel profile: id, stand-in name, type (PLV, PLB, HLV, DSV, support), spread (support vessels with role), capability
  (crane t, max pipe OD, tensioner t, sat system size, ROV count, DP class, water depth), joint length m, calendar, rate curves,
  downtime profile (month x cause, % of window), sources (file, sheet, row, import date), version and frozen-for.
- Rate curve: activity type, basis, unit, normalisers, n, P10, P50, P90, mean, cv, learning (first N, rate first N, steady rate,
  factor, fit a, b), downtime split (weather, equipment, client, spread, other), daily series (date, quantity, productive h,
  downtime h by cause, flags), project, campaign, vessel.
- Curve standard: learning over the first 3 days (pipelay) or first 8 units (tie-ins); bins water depth 0-30, 30-60, 60-90,
  > 90 m; OD <= 12, 14-18, 20-24, > 24 in; event duration <= 0.5, 0.5-1, 1-2, 2-4, 4-8, > 8 h; weather-adjusted rate =
  production rate per h x expected productive h per day for the month.

## Non-goals

- No new report extractor: rows 10-12 (field report inbox, PDFcraft / GridCraft / WordCraft, the DPR standard) read the
  reports; this PRD consumes their records.
- No new risk engine: distributions go to `analysis/risk/` and to Acumen Risk / P6 exports as data.

## Anti-goals (a failure even if it works)

- A rate shown without its basis, or two bases mixed in one statistic.
- A frozen tender version that changes when new actuals arrive.
- A real vessel, field, company or person name in the repo, a golden file or a commit message.

## Reuse

`analysis/xlg/cdRules.js` + `timeToCd` (forecast to CD), the row 10-12 field cores (`analysis/xlg/field*.js`, `io/field*.js`),
`analysis/risk/*` (Monte Carlo), `projects/spiderCalc.js`, `io/xer.js` export, `analysis/xlg/reportModel.js` (weekly rate report).
Rust: every pure core is ported to `engine-rs/crates/solvarium-xlg` with golden files (BUILD brief of the XLG builders).

## Cards

### 15. Vessel profiles and production rates (Solvarium Field)

**Board 71 Vessel profile library** (`VesselProfiles.dc.html`). Must show:
- One library across projects: a profile per vessel (type, spread, capability, joint length, calendar, downtime profile, sources) with its version
- Every rate curve as a row with its basis chip (direct h, window, production h, calendar day), unit, normalisers, n, P10 / P50 / P90, cv and learning factor
- The source trace on every row: file, sheet and cell or row it came from
- Versions: v3 frozen for tender T-07; new actuals go to v4 and never change a frozen version
- The activity-type taxonomy per vessel type with the free-text mapping and a confirm list below 0.80
- Export with stand-in names, and the personal-data fields that the import never stored

| Card | What | Done when |
|---|---|---|
| XLG-207 | Vessel profile library and profile record E.1 with versions frozen per tender (F-RATE-01, 37) | the library lists 6 vessels / 41 curves, PLB Kestrel v3 reads frozen for T-07, and an import of new actuals writes v4 while T-07 still cites v3 (built 22e769fc, 5711ea39) |
| XLG-208 | Rate curve record E.2 with basis, unit, normalisers and source trace (F-RATE-02, 42) | R-K02 reads calendar day, jts/day, full days only, n 47, P10 24 / P50 46 / P90 70, ×1.9, and its trace opens the DPR rows it came from (built 22e769fc, 5711ea39) |
| XLG-209 | Activity-type taxonomy per vessel type with the free-text mapping (F-RATE-03) | 6,412 DPR lines map to the PLV types, 38 below confidence 0.80 sit in the confirm list, and a confirmed mapping is reused on the next import (built 22e769fc, 5711ea39) |
| XLG-210 | Synthetic export and the personal-data filter (F-RATE-41, 44) | the export replaces vessel, project, line and file names (PLV-01, PKG-A, LINE-1..4, SRC-nnn), and the library holds zero POB, diver or signature names (built 22e769fc, 5711ea39) |

**Board 72 Rates from field reports** (`RateImport.dc.html`). Must show:
- The report folder as read: per source the files, the template detected, the method (cell reads, PDF text, OCR, Word tables) and the rows made
- The one-per-day rule: newest revision wins, old/ ignored, every skipped copy listed
- Daily rows with durations in minutes, day flags (start-up, partial, WOW) and the source trace to the cell
- Data checks on every import with severity and action; high checks block the curves they touch
- The OCR queue for image-only PDFs, and Word close-out tables turned into rate rows
- Unit and joint-length check: km recomputed from joints × the vessel joint length

| Card | What | Done when |
|---|---|---|
| XLG-211 | Template detection per DPR layout and the one-per-day rule (F-RATE-04, 07) | the Package 3 folder detects T1, T2, T3 and T5, the 211 Heron C2 files give 157 report days, and the 54 skipped copies (31 old/, 23 duplicates) are listed (built 22e769fc, 5711ea39) |
| XLG-212 | PDF text with an OCR queue for image-only PDFs, and Word close-out tables (F-RATE-05, 06) | DSV Shearwater shows 1 text PDF read and 378 queued, OCR values arrive as confirm fields, and DOC-CO-01 tables 4.2 / 4.5 / 9.1 make 4 + 4 + 30 rows (built 22e769fc, 5711ea39) |
| XLG-213 | Data checks with severity and action, unit and joint-length check (F-RATE-08, 43) | the 9 checks list 2 high / 4 medium / 3 low, a high check blocks its curve until accepted, and L3-14 shows 5.103 km from 412 joints × 12.387 m beside the DPR 5.120 (built 22e769fc, 5711ea39) |
| XLG-214 | Minutes, not rounded hours, and cell remarks in the project store (F-RATE-09, 10) | an 11-minute pad change stays 11 min (not 1 h), DPR-153 keeps 325 production min, and its remark shows author and date to every user of the project (built 22e769fc, 5711ea39) |

**Board 73 Production-rate curves** (`RateCurves.dc.html`). Must show:
- The close-out dashboard look: eyebrow, title, basis box, vessel tabs, KPI cards, then charts; every panel carries its basis chip
- Daily rate series with P10 / P50 / P90 and the plan line; start-up, laydown and partial days flagged and kept out of the full-day P50
- Learning curve with its factor, S-curve by count and by hours with the plan overlaid
- Rate against a normaliser with the fit, productive vs downtime by cause per window, repair rate per line
- Event-duration histogram on the E.3 bins, direct vs support Pareto, activity × location matrix with fastest / slowest and spread

| Card | What | Done when |
|---|---|---|
| XLG-215 | Daily rate series with P10 / P50 / P90, mean, cv and day flags (F-RATE-11, 12, 18) | PLB Kestrel shows 69 report days, all-day P50 42 / P90 68.3 / cv 0.64, and the full-days filter gives P10 24 / P50 46 with the 22 flagged days out (built 22e769fc, 5711ea39) |
| XLG-216 | Learning curve with factor and S-curve by count and hours with the plan (F-RATE-13, 14) | the first 3 days read 24.6 against 46.3 (×1.9), the fit across lines is y = 1.61 · n^0.33, and the plan at 80 jts/day finishes on day 33 against day 69 (built 22e769fc, 5711ea39) |
| XLG-217 | Rate vs normaliser, productive vs downtime by cause, repair rate (F-RATE-15, 16, 19) | the scatter reports r with line length and with campaign order, the four windows split 433 h into 5 causes (weather 36 h), and PL-18 reads 2.8 % repairs, PL-16 1.1 % (built 22e769fc, 5711ea39) |
| XLG-218 | Event-duration histogram and direct vs support Pareto (F-RATE-20, 36) | DSV Petrel bins read 531 / 313 / 355 / 207 / 57 / 12 and the Pareto sorts 7 support categories to 1,451.6 h with the cumulative line (built 22e769fc, 5711ea39) |
| XLG-219 | Activity × location matrix with fastest / slowest flags and spread, any vessel (F-RATE-35) | HLV Albatross totals 214 / 142 / 238 / 429 h = 1,023 h, painting spread 161 h, ties flag both, and the held D-02 cells carry their check (built 22e769fc, 5711ea39) |

**Board 74 Rates into the schedule and the risk model** (`RateFeeds.dc.html`). Must show:
- Rate to duration step by step: quantity, rate with its basis, conversion factor, result with its unit and source
- The basis rule in the sheet: production h × u = calendar time; a rate with no basis is shown but never fed
- P10 / P50 / P90 durations from the profile beside the duration the schedule holds today
- Template expansion of one plain-words line into activities, logic and codes
- Previews per target (P6, Spider, AIRL, Acumen Risk); nothing written until Send, P6 only into a draft copy

| Card | What | Done when |
|---|---|---|
| XLG-220 | Rate to duration with basis conversion, and template expansion (F-RATE-21, 27) | L3-14 reads 1,179 joints ÷ 2.2 = 536 production h ÷ u 0.89 = 602 h = 25.1 d, the cross-check 1,179 ÷ 47 agrees, and "Lay L3-14 14.6 km 18 in" expands to 5 activities, 27.7 d (built 22e769fc, 5711ea39) |
| XLG-221 | Feed to P6 and to Spider (F-RATE-22, 23) | the P6 preview writes 25.1 d and the rate, basis and source UDFs into an R15 draft copy (R14 untouched), and Spider gets 1.96 jts / h on volume 1,179 = 601.5 h (built 22e769fc, 5711ea39) |
| XLG-222 | Feed to AIRL as a vessel resource with learning (F-RATE-24) | PLB Heron is one vessel unit on 24 h × u 0.89 and the ×1.7 ramp gives 3 days at 29.1 then 49.4 jts / day with the 25.1 d total unchanged (built 22e769fc, 5711ea39) |
| XLG-223 | Acumen Risk 3-point, correlation and a weather risk event (F-RATE-25, 26) | the 3-point reads 19.3 / 25.1 / 38.0 d from the P90 / P50 / P10 rates, ρ 0.6 ties every Heron lay activity, and turning the Hs event on switches to u 0.94 (ML 23.8 d) so weather is not counted twice (built 22e769fc, 5711ea39) |

**Board 75 Forecast from the rate** (`RateForecast.dc.html`). Must show:
- Earned against planned per report day, from the DPRs, with the day flags
- Forecast to complete by method (plan rate, rolling 7, profile P50, P10 and P90 rate) and the band they make
- The forecast carried to the handover milestone with its required date
- Rate alarm on a stated rule with when it was raised and cleared
- Weekly rate report with the basis on every row; DPR actuals sent to the schedule as a draft

| Card | What | Done when |
|---|---|---|
| XLG-224 | Earned vs planned from the DPRs (F-RATE-28) | L3-14 reads 412 earned against 560 planned (74 %) on 13 Sep, every day shows its DPR, production minutes and flag, and 34.9 % of 1,179 joints is complete (built 22e769fc, 5711ea39) |
| XLG-225 | Forecast to completion by rolling 7 and by profile P50, with the P10 / P90 band (F-RATE-29, 30) | 767 remaining joints give 19 d (03 Oct) at 41 and 17 d (01 Oct) at 47, the band runs 27 Sep to 09 Oct, and HO-PC33 moves to 31 / 29 Mar 2027 against 22 Mar required (built 22e769fc, 5711ea39) |
| XLG-226 | Rate alarm KPI strip (F-RATE-31) | the 3-day average under the P10 31 raises the alarm on 10 Sep (21.3), clears it on 12 Sep (39.0), and the strip shows 3-day 61.7, rolling 7 41, earned 74 %, HO-PC33 −7 d (built 22e769fc, 5711ea39) |
| XLG-227 | Weekly rate report and DPR actuals to the schedule (F-RATE-32, 33) | week 37 reports 287 joints, 41.0 per calendar day and 2.61 per production hour with their bases, and Send actuals writes actual start 04 Sep, 34.9 % and 17 d remaining into an R15 draft only (built 22e769fc, 5711ea39) |

**Board 76 Benchmark and tender from the profile** (`RateBenchmark.dc.html`). Must show:
- Weather-adjusted rate by month: rate per production hour × production hours per day of the month
- Cross-project benchmark that compares only on the same basis, converts with a stored factor, and blocks the rest
- Tender estimator from a frozen profile: line list to joints, month rate, learning, total days and spread cost, with a range
- Lessons tagged to the rates they touch, with evidence and whether the tender uses them
- Agent answers on the profile that state the basis and the source row

| Card | What | Done when |
|---|---|---|
| XLG-228 | Weather-adjusted rate by month and cross-project benchmark with blocked pairs (F-RATE-17, 34) | Mar reads 22.1 × 2.10 = 46.4 jts / day, Kestrel 42 against Heron 47 runs on calendar day, Petrel direct against window shows ×1.4 inferred, and Albatross hook-up against Condor install stays blocked (built 22e769fc, 5711ea39) |
| XLG-229 | Tender estimator from the frozen profile (F-RATE-38) | T-07 on PLB Kestrel v3 turns 26.1 km into 2,139 joints at 12.2 m, prices 3 lines at 77.1 d and USD 12.7 M at 165k / day, and shows the range 53.5 to 96.5 d from the line averages (built 22e769fc, 5711ea39) |
| XLG-230 | Lessons tagged to rates and agent questions on the profile (F-RATE-39, 40) | LL-04 / 07 / 12 / 15 each name the rate they touch and the evidence, only LL-04 changes T-07, and the agent answers the metrology spool (25.8 h window) and L3-14 (03 Oct 2026, HO-PC33 31 Mar 2027) with basis and source (built 22e769fc, 5711ea39) |

## Test gates

`npm run test:xlg-rates` (pure cores, hand-computed synthetic vectors = the "Done when" numbers), the UI smoke of windows
F140-F143 on synthetic data, the Rust golden gate (`node app/scripts/test-engine-rs.mjs`), `npm test`, `test-no-client-codes`.

## Open points for the owner

- PLB Heron numbers on the boards are derived (P50 47 jts/day, 2.2 jts/h, u 0.89, learning x1.7) and marked derived.
- PLB Kestrel joints: row 15 (boards 71, 73) shows 2,635 joints as laid (tracking book); the row 9 PLV boards use 2,602 (close-out table). The owner confirms which count is the reference.
