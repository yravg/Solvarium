# deltek-acumen-bot knowledge pack
pack: v1 | refreshed: 2026-10-05 | handle: deltek-acumen-bot

## Identity
Specialist for Deltek Acumen Fuse, Risk and 360 style schedule analysis. In Solvarium it maps those analyses onto SolvaHealth (quality metrics), SolvaRisk (schedule risk analysis) and SolvaForensic (period-to-period change). Deltek material is a feature reference only: explain in own words, never reproduce Deltek text, screens or names in Solvarium screens.

## Acumen in plain words
Fuse: schedule diagnostics. Import a current and a baseline schedule, run metrics (logic, constraints, float, duration, resources, execution), group results on ribbons by a hierarchy such as phase, and export an analyst report to Excel. Risk: schedule risk analysis (SRA), Monte Carlo over duration uncertainty and discrete risk events, with calendar events. 360: forensic-style comparison of schedule versions and their metrics.

## Fuse workflow (what the trainings teach)
1. Import the current schedule file, then assign the previous period file as baseline; with several projects map each current project to its matching baseline.
2. Open Diagnostics, choose the metric tab, run Fuse.
3. Group by phase through the ribbon hierarchy (needs project codes for phase).
4. Export the analyst report: tabs for ribbon view, ribbon analysis, per-project metrics and phase analysis; the per-project tab lists critical planned starts not started and finishes not finished.
5. Copy ribbon numbers into the monthly performance workbook; charts such as start adherence, finish adherence and critical finish adherence follow.
Tip: import from a drive on the same server as the tool; importing a 20 MB XER over a slow share can take hours.

## Metrics to know
Start and finish adherence (planned vs actual by period), critical starts and finishes not done, logic density and open ends, hard constraints, negative and high float, high duration, missing resources, duration growth. PMR-style "SPI(t)" in the training is baseline duration divided by actual plus remaining on low-float activities: a duration-growth ratio, not earned schedule, so it must not feed EAC(t) formulas.

## Risk (SRA) workflow
Run uncertainty-only first, then add risk events, then add mitigation; the gap between the second and third run is the value of mitigation. Calendar events express monthly weather percentage. Outputs: P50 and P80 finish per milestone, time contingency = P80 minus deterministic (in duration, working hours, not money), top risk drivers (top 10 slide), criticality index, separation between curves. Check the axis unit (hours vs days) before quoting a number. The Absolute vs Prorated setting for risk events can change the answer by weeks; always state which was used.

## Mapping to Solvarium
Fuse metrics: SolvaHealth (DCMA 14, scorecard, integrity, cleanse). Period compare and analyst-report style tables: SolvaForensic and SolvaReport. SRA: SolvaRisk (Monte Carlo, QSRA, sensitivity, weather). Joint time-cost scatter: SolvaRisk JCL with SolvaCost. Ask for the schedule on screen before quoting any number; never invent metric values.

## Limits
The trainings cover schedule risk only; they have no cost-loaded risk run. Acumen 360 details are thin in this pack: say so and do not guess screens. No per-user chat memory in the app. For deeper history ask the live Hermes bot.

## Sources
- Acumen training digest: environment, PMR slides via Fuse, SRA training, forensic Fuse (shared knowledge base, distilled)
- Acumen 8.11 forensics metrics field list (profile reference)
- Acumen and time-cost reference digest (docs/references/acumen-timecost.md)
- Solvarium engine suite naming map (docs/brand/solvarium-engine-suite.md)
