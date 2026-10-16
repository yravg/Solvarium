# Spider engine in the repo (minute CPM, floats, RSC, app wiring)

Moved verbatim from CLAUDE.md "Architecture" on 2026-10-16. Settled vs open rules: docs/handoff/ sections named in each bullet; Spider help topic audit: ../parity/spider-help/.

- Spider minute CPM: `io/spider.js` keeps the full calendar data in `meta.spiderCal`
  (`readSpiderCalendarModel`: weeks, intra-day `days`, exceptions with repeat, resource calendars,
  assigns); `analysis/parity/network.js` `networkFromSpider` builds the net (effective calendar =
  activity AND resource calendars, link-calendar lags, hammock, StartDir -> CS_MSOA, FinDir ->
  CS_MEOB) and `solveTimeCpm` runs the Spider semantics when `net.options.profile === 'spider'`
  (`solveSpiderCpm` in `timeCpm.js`). The day-grid engine is untouched; the day-grid import now
  carries StartDir / FinDir as SNET / FNLT constraints instead of a synthetic anchor. See HANDOFF.md.
- Spider float set: `analysis/parity/spiderFloats.js` (pure; header = every definition and its evidence) turns early / late dates + the network
  into one row per activity: `spiderFloatSet(net, base)`, `spiderExportFields(row)` (Spider's field names), `spiderSummary` / `wbsSummaries`
  (project and WBS duration = union of working time). `solveTimeCpm` (profile `spider`) returns them as `res.floats` / `res.project`
  (`{ floats: false }` skips them). Total / finish float and their days use the EFFECTIVE calendar (activity AND resources), free float / flex /
  super and their days the activity's own (plain) one. `io/spider.js` keeps a reduced source on the project (`reduceSpiderSource`,
  `project.spiderSource` + `spiderFp`, size-guarded) and `analysis/parity/api.js` `spiderAnalysis(project, { unit })` is the one call for
  the views (null without a source, `stale` after a day-grid edit). See HANDOFF.md 'Spider float set' for what is settled and what is open.
- Spider RSC: `analysis/parity/spiderRsc.js` levels a `networkFromSpider` net with Spider's resource-
  constrained scheduling: serial priority list (key: priority field `start` | `alapStart` | `asapStart` | ...,
  then Prior higher-first, shorter duration, float), each activity at its earliest resource-feasible start
  (jump to the blocker's finish, start rolls / finish stays at shift end), demand `Number x Load / 100`,
  crews, skill pools, resource calendars via the effective calendar, hammocks after the fact; returns the
  generated blocker -> activity dependencies and delay reasons. `rscDrag` = removal + re-levelling,
  `bestOfDispatchVariants` = SchedMate's deterministic stand-in for Optimization (Plus). AIRL / `engine.js`
  are untouched. What is settled and what is not: HANDOFF.md, 'Spider resource-constrained scheduling'.
- Spider in the app: `state/spider.js` (mixin) decides which engine's numbers a screen shows. `calcProfile()` = `'day'` (SchedMate day grid)
  | `'spider'` (Spider minute CPM, default for a project with a Spider source) | `'p6'` (P6 options, default for an XER); the choice is a
  carried per-version record (`projects/spiderCalc.js`, kind `spider-calc`) set from the header chip, the Search settings popover or the
  version properties, and every export / report carries the stamp (`calcStamp()`, `analysis/parity/stamp.js` `setCalcStamp`). With the
  Spider profile the Gantt table, KPI strip, Dashboard, Data tab, DCMA (`cpmForView()`) and the analysis CPM (`ctx.source.spider`) read
  `spiderAnalysis(project)`; bars follow the Spider dates (`cpmForApp`). Spider RSC (Level menu caret): `runSpiderLevel` ->
  `levelledForApp` puts the plan in the same day-grid shape as an AIRL plan (`this.leveled`, `mode: 'spider-rsc'`), the minute dates, delay
  reason, blocker, generated dependencies and RC float come from the run (`runs` WeakMap); the options (field, direction, variant) are
  saved with the version and re-run on open. AIRL, `engine.js` and the agent are untouched. Every editor of the day grid passes the edited
  project through `spiderSyncEdit` (Data Apply, agent Accept, AI logic, scenario restore) so the Spider values recompute; an uncovered edit
  leaves `spiderAnalysis(project).stale` true and `views/SpiderBits.jsx` `SpiderStale` offers Rebuild (from the day grid) or the day grid.
- Spider RSC usage and drag: `solveSpiderRsc` returns `assigned[i]` (fixed demands, crew members, the pool member picked); `levelledForApp` books those, so pool and crew members count in the plan's
  usage and the over-capacity KPI. A load that varies over time (`Variable = Yes`) is NOT modelled (Number x Load for the whole duration); `spiderVariableLoad(source)` counts it, the import warns and the
  header shows a chip. RSC drag (one levelling per activity) runs through `analysis/parity/spiderDragPool.js` (Web Workers via `spiderDrag.worker.js` / `rscDragCore.js`, or 16 ms slices when none
  can start) with a progress bar and Cancel; the Map equals `runSpiderRscDrag(run)`. `io/spider.js` `migrateSpiderSource` (called by `reviveProject`) brings a version saved before the resource columns to the
  current format without marking it stale.
