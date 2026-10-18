// Audit v2 F5: the Benchmark table. Per activity, the values the file stored (Spider export, or P6 dates of an XER) next to this app's values for
// start, finish, total float and cost, the difference and pass / fail. No new calculation: Spider rows come from spiderParity (the live minute CPM
// against the export) and spiderCosts; P6 rows from p6Of (the P6 dates kept on the project) against the engine dates the Gantt shows.
//   benchmarkTable(project, { engineOf }) -> null (nothing stored to compare) | { source: 'spider' | 'p6', mode ('cpm' | 'rsc', Spider), state, rows, pass, fail, tol }
//   row: { code, name, cells: { start, finish, tf, cost } }, cell: { stored, app, diff, ok } | { why } (nothing to compare: why = not_stored | complete | no_rcf | no_cost | p6)
// run (Spider): the levelling on screen (state/spider.js spiderRunOf); judged instead of a fresh trial of up to twelve levellings when it is of this source.
// engineOf(id) (P6 only): the engine dates of the screen, state/p6Dates.js p6EngineOf. A day-grid date is compared by day (the grid has no time).
import { spiderParity, spiderParityRsc } from './spiderParity.js';
import { spiderAnalysis } from './api.js';
import { spiderCosts } from '../../workspace/logic/spiderFields/cost.js';
import { spiderFromSource } from '../../io/spiderCarry.js';
import { hasP6Dates, p6Of, p6Delta } from '../p6dates/p6dates.js';

export const BENCH_TOL = { dateMs: 60000, floatH: 0.01, cost: 0.01 };
const NS = { why: 'not_stored' }, P6 = { why: 'p6' };
const num = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : null; };

function fromSpider(project, run) {
  // the plan the parity card judges (spiderParityState): the CPM, or the levelled plan for a file Spider calculated with resource levelling
  const cpm = spiderParity(project), rsc = cpm && (cpm.state === 'failed' || (run && cpm.state !== 'passed')) ? spiderParityRsc(project, { run }) : null;
  const par = rsc && rsc.state === 'passed' ? rsc : cpm;
  if (!par || !par.rows.length) return null;
  const a = spiderAnalysis(project);
  const stored = new Map(((spiderFromSource(project.spiderSource, (project.ext || {}).F13j) || {}).activities || []).map(r => [String(r.Code), num(r.CostTotal)]));
  const costs = spiderCosts(project, (x) => { const r = a && a.byCode.get(String(x.id)); return r && r.durH != null ? r.durH : 0; });
  const done = new Set(a && a.ok ? a.net.tasks.filter(t => t.status === 'Complete').map(t => t.code) : []); // Spider leaves a completed activity's float blank (api.js completeRow)
  const rows = par.rows.map(r => {
    const c = Object.fromEntries(r.checks.map(k => [k.f, k]));
    const date = (k) => (k ? { stored: k.exp, app: k.live, diff: k.live == null ? null : k.live - k.exp, ok: k.live != null && Math.abs(k.live - k.exp) <= BENCH_TOL.dateMs } : NS);
    const fl = (stored, app) => (stored == null ? NS : app == null ? { why: 'no_rcf' } : { stored, app, diff: app - stored, ok: Math.abs(app - stored) <= BENCH_TOL.floatH });
    const sc = stored.get(r.code), lc = costs && costs.get(r.code) ? costs.get(r.code).total : null;
    return { code: r.code, name: r.name, cells: {
      start: date(c.ES), finish: date(c.EF),
      tf: done.has(r.code) ? { why: 'complete' } : par.mode === 'rsc' ? fl(r.tfH, r.rcTfH == null ? null : Math.max(0, r.rcTfH)) : c.TF ? fl(c.TF.exp, c.TF.live) : NS, // levelled: Spider's Reserv against the run's resource-constrained float (as scripts/probe-parity.mjs)
      cost: sc == null ? NS : lc == null ? { why: 'no_cost' } : { stored: sc, app: lc, diff: lc - sc, ok: Math.abs(lc - sc) <= BENCH_TOL.cost },
    } };
  });
  return { source: 'spider', mode: par.mode || 'cpm', state: par.state, rows };
}

function fromP6(project, engineOf) {
  const rows = [];
  for (const act of project.activities || []) {
    const r = p6Of(project, act.id); if (!r) continue;
    const eng = engineOf ? engineOf(act.id) : null;
    // the Start / Finish P6 shows (actual, else early, else remaining), as in p6View
    const cell = (stored, k) => {
      const e = eng && eng[k], d = p6Delta(stored, e, { finish: k === 'f' && !!eng.finishDay });
      if (d.v == null) return null;
      return { stored, app: e.ms, diff: d.v, unit: e.minute ? 'ms' : 'd', ok: e.minute ? Math.abs(d.v) <= BENCH_TOL.dateMs : d.v === 0 };
    };
    rows.push({ code: String(act.id), name: act.name, cells: { start: cell(r.AS ?? r.ES ?? r.RS, 's'), finish: cell(r.AF ?? r.EF ?? r.RF, 'f'), tf: P6, cost: P6 } }); // the XER total float and cost are not kept on the project
  }
  return rows.length ? { source: 'p6', state: 'compared', rows } : null;
}

export function benchmarkTable(project, { engineOf, run } = {}) {
  if (!project) return null;
  const t = project.spiderSource ? fromSpider(project, run) : hasP6Dates(project) ? fromP6(project, engineOf) : null;
  if (!t) return null;
  let pass = 0, fail = 0;
  for (const r of t.rows) {
    const cs = Object.values(r.cells).filter(c => c && !c.why);
    r.ok = cs.length ? cs.every(c => c.ok) : null;
    if (r.ok === true) pass++; else if (r.ok === false) fail++;
  }
  return { ...t, pass, fail, tol: BENCH_TOL };
}
