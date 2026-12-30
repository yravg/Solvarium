// F18 / F10 / F19 Level command with the RCS options (calcOptions.js normalizeRcsOptions): picks the engine for the method on the active profile,
// applies the resources-to-level choice (Spider), runs it (instantly, or in slices with progress, time budget and Cancel that keeps the best) and records
// the run. Uses only what the app exposes (spiderLevelRun, runLevel, runOptimize, completeSearch, setTweak) and the engines' own functions.
//
//   startLevel(api, rcs, { onProgress, onDone }, { log, defer, interval })  -> { mode, cancel() }
//     onProgress({ pct, done, total, label })   onDone(run)   run = the recorded run ({ status, method, ms, seed, picked, cancelled, timedOut ... })
import { evaluate, runCommand, peaksOf, costsOf, planOnScreen, engineLabel } from './calcCommands.ts';
import { normalizeRcsOptions, normalizeCalcOptions, rcsMethod, rcsLevelExtras, setResourceLevelling, levelledResources } from './calcOptions.ts';
import { screenPrevious, resolvePrevious } from './prevVersion.ts';
import { withEngineOptions } from './engineOptions.ts';
import { limitsForEngine } from './limitUse.ts';
import { phaseValues, relativeValues } from './priorityModel.ts';
import { teamsForEngine } from './crews.ts';
import { startVariantSearch, searchOptions } from './rscSearch.ts';
import { storeBaseline, updateBaselineOn } from './calcBaseline.ts';

/** What a levelling run switches on afterwards: [{ do: 'gantt', key, value } | { do: 'open', id, props }]. Fill reason of delay (F19) = the F53 reason column of the Gantt. */
export function levelFollowUps(rcs?: any, calc: any = {}) {
  const out: any[] = [];
  if (calc.fillDelay) out.push({ do: 'gantt', key: 'whyCol', value: true });
  if (rcs.output && rcs.output.detailed) out.push({ do: 'open', id: 'F53', props: { tab: 'detail' } });
  if (rcs.output && rcs.output.compare) out.push({ do: 'gantt', key: 'showCompared', value: true }, { do: 'gantt', key: 'compareKey', value: 'baseline' });
  return out;
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function startLevel(api?: any, rcs0?: any, hooks: any = {}, o: any = {}) {
  const app = api.app, rcs = normalizeRcsOptions(rcs0);
  const profile = app.calcProfile ? app.calcProfile() : 'day';
  // Previous version: a chosen version of the project is read from the store (or the file picked) first (async), then this runs again with it as o.previous; none chosen = the plan on screen
  if (rcs.method === 'previous' && (rcs.previousVersion || rcs.previousFile !== null) && !o.previous) {
    let off = false, inner: any = null;
    const stop = (extra?: any) => { off = true; if (hooks.onDone) hooks.onDone({ status: 'aborted', method: rcs.method, ...extra }); }; // the run ends once, as in the other modes
    resolvePrevious(app, rcs, profile).then((p?: any) => { if (off) return; try { inner = startLevel(api, rcs, hooks, { ...o, previous: p }); } catch (e: any) { stop({ error: String((e && e.message) || e) }); } });
    return { mode: 'pending', cancel() { if (inner) inner.cancel(); else if (!off) stop({ cancelled: true }); } };
  }
  const prev = rcs.method === 'previous' ? o.previous || screenPrevious(app, profile) : null;
  const m = rcsMethod(rcs.method, profile, { previous: !!prev && !prev.error });
  const calc = normalizeCalcOptions(api.ext ? api.ext('F19') : null);
  const done = (run?: any) => {
    if (run && run.status === 'ok' && updateBaselineOn(app.project)) storeBaseline(app, planOnScreen(app, 'level').plan, { cmd: 'level', engine: engineLabel(app, 'level') }); // L-07: the Optimization paths do not go through commandSteps (a repeat of the same dates writes nothing)
    if (run && run.status === 'ok') for (const f of levelFollowUps(rcs, calc)) { try { if (f.do === 'gantt' && app.gtSet) app.gtSet(f.key, f.value); else if (f.do === 'open' && api.open) api.open(f.id, f.props); } catch { /* a follow-up never fails the run */ } }
    if (hooks.onDone) hooks.onDone(run);
    return run;
  };
  const record = (extra?: any) => {
    const k = extra.status === 'ok' ? 'level' : undefined, ev = evaluate(app, { kind: k });
    const lw = extra.status === 'ok' && app.spiderRunOf ? (app.spiderRunOf(app.leveled) || {}).limitWarnings : null; // starts a stock or funding limit could not hold back (RCS-004, MAT-003)
    const r = { ...ev.snap, cmd: 'level', method: rcs.method, ...extra, ...(lw && lw.length ? { limitWarnings: lw } : {}), ...(calc.chainPeaks ? { peaks: peaksOf(app, k) } : {}), ...(calc.chainCosts && extra.status === 'ok' ? { costs: costsOf(app, k) } : {}) };
    return o.log ? o.log.push(r) : r;
  };
  const pre = evaluate(app);
  if (pre.aborts.length) { done(record({ status: 'aborted', ms: null, abortItems: pre.aborts.map((a?: any) => ({ rule: a.rule, ids: a.ids, vals: a.vals })) })); return { mode: 'none', cancel() {} }; }
  if (prev && prev.error) { done(record({ status: 'aborted', ms: null, abortItems: [{ rule: prev.error, ids: [], vals: {} }] })); return { mode: 'none', cancel() {} }; } // Spider aborts when the version is missing
  if (!m.run) { done({ status: 'unsupported', method: rcs.method, note: m.note }); return { mode: 'none', cancel() {} }; }
  // Spider: the resources to level are Spider's own flag on the source (f_UseInSched), changed through the one commit path
  if (profile === 'spider' && app.project.spiderSource) {
    const cur = levelledResources(app.project) || {}, want: Record<string, any> = {};
    for (const k of Object.keys(cur)) want[k] = (rcs.levelRes as Record<string, any>)[k] !== false;
    if (Object.keys(cur).some((k?: any) => cur[k] !== want[k])) {
      const r = api.commit(setResourceLevelling(app.project, rcs.levelRes), 'Resources to level');
      if (!r.ok) { done({ status: 'aborted', method: rcs.method, error: r.error }); return { mode: 'none', cancel() {} }; }
    }
  }
  const seed = (app.tw ? app.tw().seed : null) ?? 12;
  const extras = profile === 'spider' ? rcsLevelExtras(rcs, limitsForEngine(rcs.limits, api, rcs), { phase: rcs.phasePriority ? phaseValues(app.project) : null, relative: relativeValues(app.project), teams: rcs.teams ? teamsForEngine(app.project) : null } as any) : {};
  const from = prev && prev.spider ? { previous: prev.spider } : {};
  // day grid: the order of the version is the F18b engine option on this run's project only (never committed)
  const dayProject = prev && prev.record ? withEngineOptions(app.project, { runMode: 'previous', previousVersion: { on: true, record: prev.record } }) : app.project;
  const t0 = now();
  const big = app.project.activities.length >= 2000;
  if (m.run === 'airl' || m.run === 'spider-advance' || (big && m.run === 'spider-variants')) {
    const best = m.run === 'spider-variants';
    const go = (plan?: any) => {
      const r = runCommand(api, 'level', { level: { variant: best ? 'best' : 'advance', field: rcs.field, direction: rcs.direction, ...extras, ...from } }, { plan });
      done(record({ status: r.status, ms: plan ? Math.round((now() - t0) * 10) / 10 : r.ms, seed, engineRun: m.run, ...(best && plan.picked ? { picked: plan.picked.field + (plan.picked.direction === 'desc' ? '-' : '') } : {}) }));
    };
    // NFR-003: from 2,000 activities (the bound of state/schedule.js levelAsync) the plan is made in a worker (the AIRL plan in the engine
    // worker, the Spider RSC run in the Spider one) and the run is recorded when it arrives. ponytail: Cancel drops the answer; the worker still
    // finishes its one job, and the best of variants is one job there (ten levellings, no progress and no time budget; the slices below under 2,000).
    if (big) {
      const p = app.project, order = app.order;
      let off = false;
      const end = (run?: any) => { if (!off) { off = true; done({ status: 'aborted', method: rcs.method, ...run }); } };
      (m.run === 'airl' ? import('./engineJob.ts').then((M?: any) => M.engineAsync({ op: 'level', project: dayProject, order }))
        : app.spiderRunAsync({ variant: best ? 'best' : 'advance', field: rcs.field, direction: rcs.direction, ...extras, ...from })).then(
        (plan?: any) => { if (off) return; if (app.project !== p || app.order !== order) return end({ cancelled: true }); off = true; go(plan); },
        (e?: any) => end({ error: String((e && e.message) || e) }));
      return { mode: 'worker', cancel: () => end({ cancelled: true }) };
    }
    go(dayProject !== app.project ? app.safeLevel(app.order, dayProject) : undefined);
    return { mode: 'instant', cancel() {} };
  }
  if (m.run === 'spider-variants') {
    let finished = false;
    const h = startVariantSearch(app.project, {
      budgetMs: rcs.budgetMs, defer: o.defer, extra: extras,
      onProgress: (p?: any) => hooks.onProgress && hooks.onProgress({ pct: Math.round((p.done / p.total) * 100), done: p.done, total: p.total, label: p.best ? p.best.name : '' }),
      onDone: (out?: any) => {
        if (finished) return; finished = true;
        if (!out.best) { done(record({ status: 'aborted', ms: now() - t0, error: out.error || 'no variant could be levelled' })); return; }
        // run to the end: the app's own "best of variants" (same result, labelled as such); stopped early: the best variant found so far
        if (!out.cancelled && !out.timedOut) app.spiderLevelRun({ variant: 'best', ...extras });
        else app.spiderLevelRun(searchOptions(out.best, extras));
        done(record({ status: 'ok', ms: Math.round((now() - t0) * 10) / 10, seed, engineRun: m.run, picked: out.best.name, variantsDone: out.done, variantsTotal: out.total, cancelled: out.cancelled, timedOut: out.timedOut }));
      },
    });
    return { mode: 'slices', cancel: () => h.cancel() };
  }
  // airl-search: the app's own Optimize (memetic ordering search, seeded, warm-started); the budget and Cancel call completeSearch, which keeps the best
  if (rcs.method === 'optimizationPlus' && app.setTweak) app.setTweak({ searchEffort: 'deep' });
  app.runOptimize();
  let stopped = false;
  const tickMs = o.interval || 120;
  const finish = (why?: any) => {
    if (stopped) return; stopped = true; clearInterval(h);
    if (app._opt && app.state.anim.phase === 'searching') app.completeSearch();
    // NFR-003: a search in the engine worker hands its best plan over a moment after it is told to stop; the run is recorded once that plan is on screen
    const rec = () => (app._opt && app._opt.remote && app.state.anim.phase === 'searching' ? setTimeout(rec, 30)
      : done(record({ status: app.leveled ? 'ok' : 'aborted', ms: Math.round((now() - t0) * 10) / 10, seed, engineRun: m.run, cancelled: why === 'cancel', timedOut: why === 'budget', iterations: app._opt ? app._opt.iter : null })));
    rec();
  };
  const h = setInterval(() => {
    const opt = app._opt;
    if (!opt || app.state.anim.phase !== 'searching') { finish('end'); return; }
    if (hooks.onProgress) hooks.onProgress({ pct: Math.round((opt.iter / Math.max(1, app._optTarget)) * 100), done: opt.iter, total: app._optTarget, label: app._optBestSpan == null ? '' : app._optBestSpan + ' d' });
    if (rcs.budgetMs > 0 && now() - t0 >= rcs.budgetMs) finish('budget');
  }, tickMs);
  return { mode: 'search', cancel: () => finish('cancel') };
}
