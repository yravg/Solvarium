# FEAT-04: P6-exact dates for imported P6 projects (plan)

Review finding FEAT-04 (P1, effort L), card T-01-06. ENG-013, ENG-010, IMP-003.

## Problem
The day-grid engine rounds every duration and lag to whole days on its calendar. On 24 h and 12 h x 2 offshore calendars P6 schedules to the
hour, so about 15 % of early starts differ from P6 by 1-3 days (README-xer "Residual mechanism"). Planners cannot hand back an XER whose dates
match P6.

## Shipped in this slice (safe, no date changes)
- The import counts what the grid rounds: `meta.subDay = { durations, lags }` (durations / lags that are not whole days on their calendar)
  and warns "rounded to the day grid, dates can differ from P6". The planner sees the risk on import instead of finding it in P6.
- QA-12: the in-progress parity gap is gated as a ceiling (12 field mismatches on the clean fixtures, `test:analysis-parity`), and the
  SS-to-started-successor rule of the backward pass is pinned in `test:engine`, so the minute CPM can become a gate without silent drift.

## Next slices (each its own commit, each behind its own test)
1. Date source switch (M). For an imported P6 project whose `runParity` state is `passed`, show the minute CPM dates (timeCpm.js) as the
   date columns of Gantt, KPI strip and exports; keep the day grid for AIRL levelling, Optimize and what-ifs. One helper decides the source
   (like `util/finishDay.js` for UX-04), so no screen picks its own. Badge "P6-exact dates" when the two agree on the finish.
2. Active scoring (M). Close the SS-from-started-activity rule in the minute CPM (lag partly run, P6 "lagOut"), then turn `scoreActive`
   on in the fixtures loop and lower the ceiling to 0 for the clean fixtures. Fixtures 17-19 (P6 TF 0 on chains we give float) stay
   reported until their cause is known.
3. Export (S). `writeBackXER` already keeps the source hour values when the day value is unchanged; with the minute dates as the source
   for early / late dates, write those stamps instead of shift-start / shift-end of the day.

## Not in scope
A sub-day grid inside AIRL (levelling per hour). Cost: every resource profile x 24; no client asked for hour-level levelling.

## Owner question
None blocking. Slice 1 changes the dates every P6 user sees: confirm "P6-exact dates by default for P6 imports" before it ships.
