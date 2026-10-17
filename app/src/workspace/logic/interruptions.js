// F69 Interruptible activities and work interruption stages. Pure.
//
// Day-grid fields: a.intr = { split, minChunk, minChunkUnit: 'Hour' | 'Day', continuous, stages: [{ pct, lag }] | null, workDur }.
// Spider source: Split, f_InterruptNotLong (Yes / No), f_InterruptNotLongDur, f_InterruptNotLongUnit, f_ContinuousWork on the activity row; the stages in a table of their own
// (workInterruptions: OperCode, Stage, Volume (%), Lag, LagUnit 'Day'; the PRD names no Spider table); the scheduling option in
// schedmate.interruptions ({ mode: 'off' | 'allow' | 'restrict', restrictH }).
// What schedules what:
//   * the minute CPM keeps a continuous activity inside one working interval (timeCpm.js fitContinuous) and the Spider RSC interrupts a Split
//     activity on a resource shortage when the option allows it, with its minimum chunk and the restrict limit (spiderRsc.js placeSplit);
//   * stages: the activity's duration includes the lags between stages (Spider: "the duration includes the lags"), so the CPM of both engines
//     schedules work + lags; the split bar shows the stages and their gaps;
//   * the day grid (engine.js, AIRL) places a Split activity in pieces when the option above is 'allow' | 'restrict' (P1: pauses on a day a resource
//     is short, minimum chunk and restrict limit in days at the calendar's mean day, res.pieces); option off = one piece. A continuous activity
//     takes working days in a row there, never around a weekend or a holiday (ENG-016, engine.js noSplit).
import { cloneSrc, actRowOf, hpdOf } from './c02common.js';
import { hpdFor, satelliteMain } from './activityTypes.js';

const n = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const r6 = (x) => String(+(+x).toFixed(6));
export const intrOf = (a) => a.intr || {};
export const optionsOf = (project) => ((project.ext && project.ext.F69 && project.ext.F69.options) || (project.spiderSource && project.spiderSource.schedmate && project.spiderSource.schedmate.interruptions) || { mode: 'off' });
const mapAct = (project, id, fn) => { let hit = false; const activities = project.activities.map(a => { if (a.id !== id) return a; hit = true; return fn({ ...a }); }); return hit ? { ...project, activities } : null; };

export function setInterruptible(project, id, patch) {
  if (patch.minChunk != null && !(n(patch.minChunk) >= 0)) return { error: 'the minimum continuous performance is a number >= 0' };
  const p = mapAct(project, id, a => ({ ...a, intr: { ...intrOf(a), ...patch, ...(patch.minChunk != null ? { minChunk: n(patch.minChunk) } : {}) } }));
  if (!p) return { error: 'no activity ' + id };
  return { project: mirror(project, p, id) };
}
// stages: [{ pct, lag }] (% of the volume, lag before the next stage in working days); null removes them
export function setStages(project, id, stages) {
  const a0 = project.activities.find(a => a.id === id);
  if (!a0) return { error: 'no activity ' + id };
  if (stages && stages.length) {
    const sum = stages.reduce((s, x) => s + n(x.pct), 0);
    if (Math.abs(sum - 100) > 1e-6) return { error: 'the stage volumes add up to ' + +sum.toFixed(3) + ' %, not 100 %' };
    if (stages.some(x => !(n(x.pct) > 0) || n(x.lag) < 0)) return { error: 'a stage has a volume > 0 and a lag >= 0' };
  }
  const work = intrOf(a0).stages && intrOf(a0).workDur != null ? intrOf(a0).workDur : a0.dur;
  const lags = stages && stages.length ? stages.slice(0, -1).reduce((s, x) => s + Math.round(n(x.lag)), 0) : 0; // the day grid counts whole working days: a 1.5 d lag is 2 here (the table and the Spider source keep 1.5)
  const p = mapAct(project, id, a => {
    const intr = { ...intrOf(a) };
    if (stages && stages.length) { intr.stages = stages.map(x => ({ pct: n(x.pct), lag: n(x.lag) })); intr.workDur = work; }
    else { delete intr.stages; delete intr.workDur; }
    return { ...a, intr, dur: work + lags };
  });
  return { project: mirror(project, p, id) };
}
export function setOptions(project, opt) {
  // minChunk / minChunkUnit: the project-wide "continuous performance not less than" (Spider WORKMIN); the larger of it and the activity's applies
  const v = { mode: ['off', 'allow', 'restrict'].includes(opt.mode) ? opt.mode : 'off', restrictH: n(opt.restrictH), ...(n(opt.minChunk) > 0 ? { minChunk: n(opt.minChunk), minChunkUnit: opt.minChunkUnit === 'Day' ? 'Day' : 'Hour' } : {}) };
  const p = { ...project, ext: { ...(project.ext || {}), F69: { ...((project.ext || {}).F69 || {}), options: v } } };
  if (!p.spiderSource) return { project: p };
  const src = cloneSrc(p.spiderSource);
  src.schedmate = { ...(src.schedmate || {}), interruptions: v };
  return { project: { ...p, spiderSource: src } };
}
function mirror(before, p, id) {
  if (!p.spiderSource) return p;
  const src = cloneSrc(p.spiderSource), a = p.activities.find(x => x.id === id), row = actRowOf(src, id);
  if (!row || !a) return p;
  const it = intrOf(a);
  row.Split = it.split ? 'Yes' : 'No';
  if (it.continuous) row.f_ContinuousWork = 'Yes'; else delete row.f_ContinuousWork;
  if (it.minChunk > 0) { row.f_InterruptNotLong = 'Yes'; row.f_InterruptNotLongDur = r6(it.minChunk); row.f_InterruptNotLongUnit = it.minChunkUnit === 'Day' ? 'Day' : 'Hour'; } else { row.f_InterruptNotLong = 'No'; delete row.f_InterruptNotLongDur; delete row.f_InterruptNotLongUnit; }
  src.workInterruptions = (src.workInterruptions || []).filter(r => String(r.OperCode) !== id);
  const was = before.activities.find(x => x.id === id);
  if (it.stages && it.stages.length) {
    it.stages.forEach((s, k) => src.workInterruptions.push({ OperCode: id, Stage: String(k + 1), Volume: r6(s.pct), VolUnit: '%', Lag: r6(s.lag), LagUnit: 'Day' }));
  }
  if (!was || was.dur !== a.dur || (it.stages && it.stages.length)) {
    // work + lags in hours of the activity's calendar: the CPM of the minute engine schedules the same span as the day grid
    const hpd = hpdOf(src, a.cal || row.Calen);
    const exact = it.stages && it.stages.length ? (it.workDur != null ? it.workDur : a.dur) + it.stages.slice(0, -1).reduce((t, x) => t + n(x.lag), 0) : a.dur; // the Spider minute CPM gets the exact lags
    if (a.dur > 0) { row.DurPlan = r6(exact * hpd); row.DurPlanD = String(a.dur); }
  }
  return { ...p, spiderSource: src };
}

// ---------------------------------------------------------------- what a bar looks like
// day-grid stage pieces: [{ s, f }] in day indices (f exclusive) from the activity's start, on its calendar
export function stagePiecesDays(project, a, startDay, E) {
  const st = intrOf(a).stages, cal = project.calendars[a.cal || project.defaultCal];
  if (!st || !st.length || !cal) return null;
  const work = intrOf(a).workDur != null ? intrOf(a).workDur : a.dur;
  const out = [];
  let t = startDay, used = 0;
  st.forEach((s, k) => {
    const d = k === st.length - 1 ? work - used : Math.round(work * s.pct / 100);
    used += d;
    const f = E.addWork(cal, t, d);
    out.push({ s: E.snapStart(cal, t, d), f });
    t = E.advanceWork(cal, f, Math.round(n(s.lag))); // whole days: advanceWork indexes the working-day list (a fraction gave NaN dates and hung the page)
  });
  return out;
}
// SCH-011: a link that joins an interruptible activity and the activity that interrupts it (in the levelled run) is refused
export function interrupterLinkError(project, candidate, run) {
  if (!run) return null;
  const was = new Set(linkedInterrupters(project, run).map(x => x.activity + '|' + x.by));
  const bad = linkedInterrupters(candidate, run).find(x => !was.has(x.activity + '|' + x.by));
  return bad ? 'SCH-011: link refused. ' + bad.by + ' interrupts ' + bad.activity + '; an interruptible activity must not be linked to the activity that interrupts it.' : null;
}
// the pauses between the pieces, in day indices [{ x0, x1 }]: what the Gantt cuts out of the bar (SP-06-25)
export function stageGapsDays(project, a, startDay, E) {
  const pc = stagePiecesDays(project, a, startDay, E);
  return pc ? pc.slice(1).map((q, k) => ({ x0: pc[k].f, x1: q.s })).filter(g => g.x1 > g.x0) : [];
}
// the pauses of an interruptible activity the levelling split (res.pieces of a levelled plan: the day grid or the Spider minute leveller), in day indices [{ x0, x1 }]
export function pieceGapsDays(res, id) {
  const pc = res && res.pieces && res.pieces[id];
  return pc ? pc.slice(1).map((q, k) => ({ x0: pc[k][1], x1: q[0] })) : [];
}
// the pauses the Gantt cuts out of the bar of `a` (dd = the Gantt's day-grid run: S, F, kind, res): its own planned stages and levelled pieces; a satellite hammock
// (ACT-005) takes those of its main activity, clipped to its own bar
export function pauseGapsDays(project, a, dd, E) {
  const m = satelliteMain(project, a), s = m || a;
  const gaps = [...(s.intr && s.intr.stages && dd.S[s.id] != null ? stageGapsDays(project, s, dd.S[s.id], E) : []), ...(dd.kind === 'airl' ? pieceGapsDays(dd.res, s.id) : [])];
  return m ? gaps.filter(g => g.x1 > dd.S[a.id] && g.x0 < dd.F[a.id]).map(g => ({ x0: Math.max(g.x0, dd.S[a.id]), x1: Math.min(g.x1, dd.F[a.id]) })) : gaps;
}
// hours of a stage (volume share x the work hours) and its lag, for the stage table
export function stageRows(project, a) {
  const st = intrOf(a).stages || [], hpd = hpdFor(project, a.cal);
  const work = intrOf(a).workDur != null ? intrOf(a).workDur : a.dur;
  return st.map((s, k) => ({ stage: k + 1, pct: s.pct, workD: work * s.pct / 100, workH: work * hpd * s.pct / 100, lag: k === st.length - 1 ? 0 : s.lag }));
}
// SP-06-24 rule: an interruptible activity must not be linked to the activity that interrupts it
export function linkedInterrupters(project, run) {
  const out = [];
  if (!run || !run.res || !run.res.interruptions) return out;
  const net = run.net, linked = (x, y) => project.activities.some(a => (a.id === x && (a.preds || []).some(p => p.id === y)) || (a.id === y && (a.preds || []).some(p => p.id === x)));
  run.res.interruptions.forEach((list, i) => {
    if (!list) return;
    const code = net.tasks[i].code;
    for (const p of list) for (const by of p.by || []) if (linked(code, by)) out.push({ activity: code, by });
  });
  return out;
}
