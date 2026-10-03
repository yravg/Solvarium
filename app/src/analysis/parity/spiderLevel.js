// Spider RSC (Advance) levelling of the open project, for the app (Level menu, levelled Gantt, Spider parity of the levelled plan).
//
//   runSpiderLevel(project, { field, direction, variant, unit })   -> run | { ok: false, error }
//   levelledForApp(project, run, { day0 })                          -> the day-grid shape of a levelled plan (S, F, usage, overloads ...)
//   LEVEL_FIELDS, LEVEL_DIRECTIONS, normalizeLevelOptions(o)
//
// project.spiderSource (io/spider.js, carried by every version and kept live by io/spiderEdit.js) is the only input: the minute net
// (networkFromSpider), the resource model (readSpiderResourceModel) and solveSpiderRsc (analysis/parity/spiderRsc.js) do the work, so the
// levelled dates are the ones the Spider golden gate scores. variant 'best' = SchedMate's own "Best of variants" (bestOfDispatchVariants):
// the shortest result of every priority field x direction, a deterministic stand-in for Spider's Optimization, labelled as ours.
//
// A run carries what the screens show: per activity code the levelled start / finish (UTC wall-clock ms), the delay reason (the resource that
// held the activity and the activity that held it, or the logic link that fixed the start), the generated finish-to-start resource dependencies
// and the resource-constrained float (RC FLT: the total float of the logic network PLUS the generated dependencies). Pure and deterministic:
// the same source and options give the same run.
import { networkFromSpider } from './network.js';
import { solveTimeCpm } from './timeCpm.js';
import { readSpiderResourceModel, solveSpiderRsc, bestOfDispatchVariants, PRIORITY_FIELDS, rscDrag } from './spiderRsc.js';
import { wdBefore } from '../../engine/engine.js';

export const LEVEL_FIELDS = PRIORITY_FIELDS.filter(f => !/^exported/.test(f));
export const LEVEL_DIRECTIONS = ['asc', 'desc'];
const DAY = 86400000;

/** { field, direction, variant } forced into the allowed values (the saved record is untrusted). */
export function normalizeLevelOptions(o = {}) {
  return {
    field: LEVEL_FIELDS.includes(o.field) ? o.field : 'start',
    direction: LEVEL_DIRECTIONS.includes(o.direction) ? o.direction : 'asc',
    variant: o.variant === 'best' ? 'best' : 'advance',
  };
}

export function runSpiderLevel(project, o = {}) {
  const src = project && project.spiderSource;
  if (!src) return { ok: false, error: 'no Spider source on this project' };
  const options = normalizeLevelOptions(o);
  const unit = o.unit || 1000;
  try {
    const net = networkFromSpider(src, { unit });
    const model = readSpiderResourceModel(src);
    let res, variants = null, picked = null;
    if (options.variant === 'best') {
      const b = bestOfDispatchVariants(net, model, {});
      if (!b.ok) return { ok: false, error: 'no priority variant could be levelled' };
      res = b.best.res; variants = b.variants; picked = { field: b.best.field, direction: b.best.direction };
    } else res = solveSpiderRsc(net, model, { field: options.field, direction: options.direction });
    if (!res.ok) return { ok: false, error: res.error };
    const { tasks } = net, U = 3600000 / unit;
    // resource-constrained float: the logic network plus the dependencies this run generated (finish-to-start, no lag)
    const gen = res.links.map(l => ({ from: l.from, to: l.to, type: 'FS', lag: 0, cal: net.options.projCal }));
    const aug = solveTimeCpm({ ...net, _prep: undefined, links: [...net.links, ...gen] }, { floats: false });
    const rows = new Map();
    tasks.forEach((t, i) => {
      if (res.S[i] == null) return;
      const tf = aug.ok && aug.TF[i] != null ? aug.TF[i] / U : null;
      rows.set(t.code, {
        i, code: t.code, name: t.name, hammock: t.type === 'hammock', S: res.S[i], F: res.F[i], dur: t.dur / U,
        delay: res.delay[i] ? { ...res.delay[i], driver: res.delay[i].driver || null } : null,
        cpmES: res.cpm.ES[i], cpmEF: res.cpm.EF[i], cpmTfH: res.cpm.TF[i] == null ? null : res.cpm.TF[i] / U,
        rcTfH: tf, rcCritical: tf != null && tf <= 0.01 && t.type !== 'hammock',
      });
    });
    const links = res.links.map(l => ({ from: l.from, to: l.to, pred: l.pred, succ: l.succ, resource: l.resource, delayH: l.delayMs / 3600000 }));
    const pc = net.cals[net.options.projCal];
    return {
      ok: true, options, picked, variants, net, model, res, rows, links, unit,
      start: res.start, finish: res.finish, cpmFinish: res.cpm.finish,
      workingH: (pc.idx(res.finish) - pc.idx(res.start)) / U, // project duration in working hours of the project calendar
      resourceCritical: [...rows.values()].filter(r => r.rcCritical).map(r => r.code),
    };
  } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
}

/** RSC drag of one run (removal + full re-levelling, rscDrag): hours per activity code. Heavy: O(activities) levellings. */
export function runSpiderRscDrag(run, { only } = {}) {
  if (!run || !run.ok) return null;
  const o = run.picked ? { field: run.picked.field, direction: run.picked.direction } : { field: run.options.field, direction: run.options.direction };
  const idx = only ? only.map(c => run.net.tasks.findIndex(t => t.code === c)).filter(i => i >= 0) : undefined;
  const d = rscDrag(run.net, run.model, { ...o, ...(idx ? { only: idx } : {}) });
  if (!d.ok) return null;
  const out = new Map();
  run.net.tasks.forEach((t, i) => { if (d.hours[i] != null) out.set(t.code, d.hours[i]); });
  return out;
}

/**
 * The day-grid shape of a levelled plan, so every screen that shows an AIRL plan (Gantt bars, resources view, KPI strip, histograms) shows the
 * Spider one: S / F in days from `day0` (UTC midnight of day 0, ms; the finish is exclusive), usage per resource and day, overloads, the placement
 * order as events. The minute dates themselves stay in `run.rows` (the table columns read them).
 */
export function levelledForApp(project, run, { day0 }) {
  const acts = project.activities, H = project.horizon;
  const S = {}, F = {}, events = [];
  const dayOf = (ms) => Math.floor((ms - day0) / DAY);
  const order = run.res.order.map(i => run.net.tasks[i].code);
  const posOf = new Map(order.map((c, k) => [c, k]));
  for (const a of acts) {
    const r = run.rows.get(a.id); if (!r) continue;
    const s = Math.max(0, dayOf(r.S));
    const f = a.dur > 0 || r.F > r.S ? Math.max(s + 1, dayOf(r.F - 1) + 1) : s;
    S[a.id] = s; F[a.id] = f;
    const d = r.delay && r.delay.kind === 'resource' ? Math.max(0, Math.round((r.S - r.delay.from) / DAY)) : 0;
    events.push({ id: a.id, orderIdx: posOf.get(a.id) ?? 0, precStart: Math.max(0, s - d), start: s, finish: f, delayed: d });
  }
  events.sort((x, y) => x.orderIdx - y.orderIdx);
  const usage = {};
  for (const r of project.resources) usage[r.id] = new Int16Array(H + 2);
  for (const a of acts) {
    if (!(a.dur > 0) || S[a.id] == null || !a.req) continue;
    const cal = project.calendars[a.cal || project.defaultCal] || project.calendars[project.defaultCal];
    for (const [rid, u] of Object.entries(a.req)) {
      if (!u || !usage[rid]) continue;
      for (let t = S[a.id]; t < F[a.id] && t <= H; t++) if (cal.isWork[t]) usage[rid][t] += u;
    }
  }
  const makespan = Math.max(0, ...acts.map(a => F[a.id] ?? 0));
  const overloads = [];
  for (const r of project.resources) {
    const u = usage[r.id]; let runStart = -1, peak = 0;
    for (let t = 0; t <= makespan + 1; t++) {
      const over = u[t] > r.cap;
      if (over && runStart < 0) { runStart = t; peak = u[t]; }
      if (over) peak = Math.max(peak, u[t]);
      if (!over && runStart >= 0) { overloads.push({ res: r.id, from: runStart, to: t, peak }); runStart = -1; }
    }
  }
  const dc = project.calendars[project.defaultCal];
  return { ok: true, mode: 'spider-rsc', S, F, makespan, makespanWd: dc ? wdBefore(dc, makespan) : makespan, usage, overloads, events, order };
}
