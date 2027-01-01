import { finishDayOf } from '../../util/finishDay.js'; // F207 Pipeline (option E): the schedule's inputs, engine runs, checks and views as cards flowing into one report. Pure (no React, no DOM; node-tested by scripts/test-ws-pipeline.mjs): facts and charts from the project and its CPM (engine.js is trusted math, called only), the graph, the run model (bypass > failed > todo > changed > stale > skip > done; pattern of Transformlite 0.1.0, Apache 2.0, no code copied), canvas geometry, undo, filters, search, tabs, what is kept, the report.
import { csvCell } from '../../util/csv.ts';
import { moneyAbbrev } from '../../util/money.ts';

export const STAGES = ['sources', 'rules', 'runs', 'checks', 'views', 'report'];
export const RUN_STATES = ['done', 'changed', 'stale', 'todo', 'failed', 'skip', 'bypass', 'warn'];
export const WARN_FLAGS = ['warn', 'late'];
export const FILTERS = ['all', 'att', 'edit', 'charts'];
export const CARD_W = 176, CARD_H = 76, CHART_H = 140, COL_W = 220, GRID = 20, Z_MIN = 0.3, Z_MAX = 2, UNDO_CAP = 50;
export const colX = (i?: any) => 40 + i * COL_W;

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = (n?: any) => String(n).padStart(2, '0');
export function isoAdd(iso?: any, days?: any) {
  const d = new Date((/^\d{4}-\d\d-\d\d$/.test(iso || '') ? iso : '2024-07-15') + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + Math.round(days || 0));
  return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate());
}
export const fmtDay = (iso?: any) => (iso ? iso.slice(8, 10) + '-' + MON[+iso.slice(5, 7) - 1] + '-' + iso.slice(2, 4) : '');
// MONEY-01: the one on-screen money notation (util/money.ts): code labelled with a space, sign first, m/k tiers.
export const fmtMoney = (v?: any, cur?: any) => moneyAbbrev(v == null ? NaN : +v, cur || '');

const isDone = (a?: any) => a.status === 'Complete'; // facts from the schedule
export function factsOf(project?: any, cpm?: any, opts: any = {}) { // opts: { startISO, health (agent/dcma.js runHealth findings), sample }
  const acts = (project && project.activities) || [], res = (project && project.resources) || [];
  const start = /^\d{4}-\d\d-\d\d/.test(opts.startISO || '') ? String(opts.startISO).slice(0, 10) : '2024-07-15';
  const ok = !!(cpm && cpm.ok);
  const cap = Object.fromEntries(res.map((r?: any) => [r.id, r.cap]));
  const rate = Object.fromEntries(res.map((r?: any) => [r.id, r.rate || 0]));
  let links = 0, lags = 0, leads = 0, bac = 0;
  const unlevel: any[] = [];
  for (const a of acts) {
    for (const p of a.preds || []) { links++; if ((p.lag || 0) > 0) lags++; if ((p.lag || 0) < 0) leads++; }
    for (const [r, u] of (Object.entries(a.req || {}) as [string, any][])) {
      if (!u) continue;
      bac += u * (rate[r] || 0) * (a.dur || 0);
      if (!(r in cap) || u > cap[r]) unlevel.push(a.id);
    }
  }
  const dd = (project && project.dataDate) | 0;
  const TF = ok ? cpm.TF || {} : {}, S = ok ? cpm.S || cpm.ES || {} : {};
  const critical = ok ? acts.filter((a?: any) => a.dur > 0 && !isDone(a) && TF[a.id] <= 0).length : 0;
  const look = ok ? acts.filter((a?: any) => !isDone(a) && S[a.id] >= dd && S[a.id] < dd + 21).length : 0;
  const over = ok ? cpm.overloads || [] : [];
  const h = opts.health || [];
  const scored = h.filter((f?: any) => f.no != null && (f.status === 'pass' || f.status === 'warn' || f.status === 'fail'));
  const cals = Object.values((project && project.calendars) || {});
  return {
    sample: !!opts.sample, name: (project && project.name) || '', start, ok, error: ok ? '' : (cpm && cpm.error) || 'no CPM',
    acts: acts.length, links, lags, leads, resources: res.length, crewCap: res.reduce((s?: any, r?: any) => s + (r.cap || 0), 0),
    calendars: cals.map((c?: any) => c.name || c.id), exceptions: cals.reduce((s?: any, c?: any) => s + ((c.exceptions || []).length || 0), 0),
    dataDay: dd, dataISO: isoAdd(start, dd), progress: acts.filter((a?: any) => isDone(a) || a.status === 'Active' || (a.pct || 0) > 0).length,
    makespanWd: ok ? cpm.makespanWd : 0, finishDay: ok ? finishDayOf(cpm.makespan) : 0, finishISO: ok ? isoAdd(start, finishDayOf(cpm.makespan)) : '',
    critical, look, overloads: over.length, overRes: [...new Set(over.map((o?: any) => o.res))],
    unlevelable: [...new Set(unlevel)], bac, currency: (project && project.currency) || '',
    deadlineWd: project && project.deadlineWd != null ? project.deadlineWd : null,
    dcmaFail: scored.filter((f?: any) => f.status === 'fail').length, dcmaWarn: scored.filter((f?: any) => f.status === 'warn').length, dcmaChecks: scored.length,
  };
}

const weekly = (arr?: any, last?: any, step?: any) => { // charts (time and crews)
  const out: any[] = [];
  for (let w = 0; w * 7 * step <= last; w++) { let m = 0; for (let t = w * 7 * step; t < Math.min(last + 1, (w + 1) * 7 * step); t++) m = Math.max(m, arr[t] || 0); out.push(m); }
  return out;
};
export function crewChart(project?: any, cpm?: any) { // the resource that is over its limit on the most days (else the busiest one), its weekly peak demand against its limit
  const res = (project && project.resources) || [];
  if (!cpm || !cpm.ok || !res.length) return null;
  const last = cpm.makespan, weeks = Math.ceil((last + 1) / 7), step = Math.max(1, Math.ceil(weeks / 24));
  let best: any = null;
  for (const r of res) {
    const u = (cpm.usage && cpm.usage[r.id]) || [];
    let over = 0, peak = 0;
    for (let t = 0; t <= last; t++) { if (u[t] > r.cap) over++; peak = Math.max(peak, u[t] || 0); }
    const score = over * 1000 + peak / Math.max(1, r.cap);
    if (!best || score > best.score) best = { r, u, score, over };
  }
  const vals = weekly(best.u, last, step);
  return { t: 'hist', res: best.r.name || best.r.id, cats: vals.map((_?: any, i?: any) => 'W' + (i * step + 1)), vals, limit: best.r.cap, over: vals.filter((v?: any) => v > best.r.cap).length };
}
export const FLOAT_BUCKETS = [[0, 0, '0'], [1, 5, '1-5'], [6, 10, '6-10'], [11, 20, '11-20'], [21, Infinity, '21+']];
export function floatChart(project?: any, cpm?: any) {
  if (!cpm || !cpm.ok) return null;
  const vals = FLOAT_BUCKETS.map(() => 0);
  for (const a of project.activities || []) {
    if (isDone(a) || !(a.id in (cpm.TF || {}))) continue;
    const f = Math.max(0, Math.round(cpm.TF[a.id]));
    vals[FLOAT_BUCKETS.findIndex(([lo, hi]: any) => f >= lo && f <= hi)]++;
  }
  return { t: 'hist', cats: FLOAT_BUCKETS.map((b?: any) => b[2]), vals };
}
export function dcmaChart(health?: any, acts?: any) { // pass rate per scored DCMA check (1 - failing items / activities), against the 95 % target
  const rows = (health || []).filter((f?: any) => f.no != null && f.no <= 9 && f.status !== 'n/c' && f.status !== 'info');
  if (!rows.length) return null;
  const n = Math.max(1, acts);
  return { t: 'radar', axes: rows.map((f?: any) => f.title), vals: rows.map((f?: any) => Math.max(0, Math.round(100 * (1 - (f.ids || []).length / n)))), thr: 95 };
}
export function sCurveChart(project?: any, cpm?: any, facts?: any) { // planned cost by month from the CPM early dates (rate x units on each worked day); a project with no rates gives null
  if (!cpm || !cpm.ok || !(facts && facts.bac > 0)) return null;
  const rate = Object.fromEntries((project.resources || []).map((r?: any) => [r.id, r.rate || 0]));
  const byDay = new Array(cpm.makespan + 2).fill(0);
  for (const a of project.activities || []) {
    if (!(a.dur > 0)) continue;
    const perDay = Object.entries(a.req || {}).reduce((s: any, [r, u]: any) => s + (u || 0) * (rate[r] || 0), 0);
    if (!perDay) continue;
    const s = cpm.S[a.id], f = cpm.F[a.id], span = Math.max(1, f - s);
    for (let t = s; t < f; t++) byDay[t] += perDay * a.dur / span;
  }
  const months: any[] = [], vals: any[] = [];
  let cum = 0, key = '', mark: any = null;
  byDay.forEach((v?: any, t?: any) => {
    const iso = isoAdd(facts.start, t), k = iso.slice(0, 7);
    cum += v;
    if (k !== key) { months.push(MON[+iso.slice(5, 7) - 1]); vals.push(0); key = k; }
    vals[vals.length - 1] = Math.round(cum / 1000);
    if (t === facts.dataDay && t > 0) mark = months.length - 1;
  });
  return { t: 'line', ylab: (facts.currency || '') + 'k', cats: months, ser: [['planned', vals]], mark };
}
export function chartsOf(project?: any, cpm?: any, facts?: any, health?: any) {
  return { RH: crewChart(project, cpm), FD: floatChart(project, cpm), DR: dcmaChart(health, facts.acts), SC: sCurveChart(project, cpm, facts) };
}
export function mcChart(finishDays?: any, facts?: any) { // finishDays: one finish day per iteration (calendar days from the start). Bins of a week; marks at the plan, P50 and P80.
  const d = (finishDays || []).filter(Number.isFinite).slice().sort((a?: any, b?: any) => a - b);
  if (!d.length) return null;
  const q = (p?: any) => d[Math.min(d.length - 1, Math.max(0, Math.ceil(p * d.length) - 1))];
  const lo = Math.min(d[0], facts.finishDay), hi = Math.max(d[d.length - 1], facts.finishDay);
  const bin = Math.max(1, Math.ceil((hi - lo + 1) / 8)), cats: any[] = [], vals: any[] = [];
  for (let b = lo; b <= hi; b += bin) { cats.push(fmtDay(isoAdd(facts.start, b)).slice(0, 6)); vals.push(d.filter((x?: any) => x >= b && x < b + bin).length); }
  const at = (x?: any) => (x - lo) / bin;
  const p50 = q(0.5), p80 = q(0.8);
  const onPlan = d.filter((x?: any) => x <= facts.finishDay).length / d.length;
  return { t: 'mc', cats, vals, n: d.length, marks: [[at(facts.finishDay), 'plan'], [at(p50), 'P50'], [at(p80), 'P80']],
    p50ISO: isoAdd(facts.start, p50), p80ISO: isoAdd(facts.start, p80), onPlan: Math.round(onPlan * 100) };
}

const K = (t?: any, k?: any, v?: any) => t('ws.pl.' + k, v); // the graph
export function buildGraph(facts?: any, t?: any, added = { n: [], e: [], t: [] }, charts: any = {}) { // The cards of the pipeline. `added` = { n: [], e: [], t: [] } the cards, wires and notes the user added (charts, templates).
  const f = facts, cur = f.currency;
  const n = (id?: any, st?: any, k?: any, sub?: any, why?: any, extra: any = {}) => ({ id, st, k, l: K(t, 'n_' + id.toLowerCase()), s: sub, why, ...extra });
  const late = f.deadlineWd != null && f.ok && f.makespanWd > f.deadlineWd;
  const nodes = [
    n('SRC', 0, 'source', K(t, 's_src', { n: f.acts, links: f.links }), K(t, 'w_src')),
    n('UPD', 0, 'source', K(t, 's_upd', { date: fmtDay(f.dataISO), n: f.progress }), K(t, 'w_upd')),
    n('RES', 0, 'source', K(t, 's_res', { n: f.resources, cap: f.crewCap }), K(t, 'w_res')),
    n('CAL', 1, 'rule', f.calendars.slice(0, 2).join(', ') + (f.calendars.length > 2 ? ' +' + (f.calendars.length - 2) : ''), K(t, 'w_cal', { n: f.exceptions })),
    n('LOGIC', 1, 'rule', K(t, 's_logic', { links: f.links, lags: f.lags }), K(t, 'w_logic', { leads: f.leads })),
    ...(f.deadlineWd != null ? [n('MS', 1, 'rule', K(t, 's_ms', { wd: f.deadlineWd }), K(t, 'w_ms'), late ? { f: 'late' } : {})] : []),
    n('CPM', 2, 'run', f.ok ? K(t, 's_cpm', { wd: f.makespanWd, date: fmtDay(f.finishISO) }) : f.error, K(t, 'w_cpm')),
    n('LEV', 2, 'run', K(t, 's_lev', { n: f.overloads }), f.overloads ? K(t, 'w_lev_over', { n: f.overloads, res: f.overRes.join(', ') }) : K(t, 'w_lev'), f.overloads ? { f: 'warn' } : {}),
    n('COST', 2, 'run', f.bac ? K(t, 's_cost', { bac: fmtMoney(f.bac, cur) }) : K(t, 's_cost_none'), K(t, 'w_cost')),
    n('DCMA', 3, 'check', K(t, 's_dcma', { n: f.dcmaFail + f.dcmaWarn, of: f.dcmaChecks }), K(t, 'w_dcma'), { f: f.dcmaFail + f.dcmaWarn ? 'warn' : 'done' }),
    n('GANTT', 4, 'view', K(t, 's_gantt', { n: f.critical }), K(t, 'w_gantt')),
    n('SC', 4, 'view', K(t, 's_sc'), K(t, 'w_sc'), charts.SC ? { ch: charts.SC } : {}),
    n('LA', 4, 'view', K(t, 's_la', { n: f.look }), K(t, 'w_la')),
    n('SNAP', 4, 'snap', K(t, 's_snap', { date: fmtDay(f.dataISO) }), K(t, 'w_snap')),
    ...(charts.RH ? [n('RH', 5, 'chart', K(t, 's_rh', { res: charts.RH.res, cap: charts.RH.limit }), K(t, 'w_rh', { n: charts.RH.over }), { ch: charts.RH })] : []),
    ...(charts.FD ? [n('FD', 5, 'chart', K(t, 's_fd', { n: f.acts }), K(t, 'w_fd', { n: charts.FD.vals[0] }), { ch: charts.FD })] : []),
    ...(charts.DR ? [n('DR', 5, 'chart', K(t, 's_dr'), K(t, 'w_dr'), { ch: charts.DR })] : []),
    n('MC', 5, 'chart', K(t, 's_mc'), K(t, 'w_mc'), { ch: charts.MC || null }),
    n('REP', 5, 'report', K(t, 's_rep'), K(t, 'w_rep')),
  ];
  const has = new Set(nodes.map((x?: any) => x.id));
  const e = (a?: any, b?: any, k?: any, kind?: any) => (has.has(a) && has.has(b) ? [[a, b, k ? K(t, 'e_' + k) : '', kind || '']] : []);
  const edges = [
    ...e('SRC', 'LOGIC', 'rel'), ...e('SRC', 'CAL', 'cal'), ...e('UPD', 'CPM', 'actuals'), ...e('RES', 'LEV', 'limits'), ...e('RES', 'COST', 'rates'),
    ...e('CAL', 'CPM', 'workdays'), ...e('LOGIC', 'CPM', 'network'), ...e('MS', 'CPM', 'target', late ? 'gap' : ''), ...e('CPM', 'LEV', 'early'),
    ...e('CPM', 'COST', 'dates'), ...e('CPM', 'DCMA', 'network'), ...e('CPM', 'GANTT', 'dates'), ...e('LEV', 'GANTT', 'levelled'), ...e('COST', 'SC', 'cost'),
    ...e('UPD', 'SC', 'earned'), ...e('CPM', 'LA', 'next3'), ...e('CPM', 'SNAP', 'reported'), ...e('UPD', 'SNAP', 'actuals'),
    ...e('GANTT', 'REP'), ...e('SC', 'REP'), ...e('LA', 'REP'), ...e('DCMA', 'REP', 'checks'), ...e('SNAP', 'REP', 'checksum'),
    ...e('CPM', 'RH', 'demand'), ...e('RES', 'RH', 'limit'), ...e('RH', 'REP', 'ressec'), ...e('CPM', 'FD', 'float'), ...e('FD', 'REP', 'checks'),
    ...e('DCMA', 'DR', 'results'), ...e('DR', 'REP', 'checks'), ...e('CPM', 'MC', 'network'), ...e('CAL', 'MC', 'workdays'), ...e('MC', 'REP', 'risk'),
  ];
  const fail: Record<string, any> = {};
  if (f.unlevelable.length) fail.LEV = K(t, 'fail_lev', { n: f.unlevelable.length });
  return {
    stages: STAGES.map((s?: any) => K(t, 'stage_' + s)), nodes: [...nodes, ...(added.n || [])], edges: [...edges, ...(added.e || [])], notes: added.t || [],
    fail, todo: ['LEV', 'MC', 'SNAP'].filter((id?: any) => has.has(id)), cpmFailed: !f.ok,
  };
}

export const newRunState = (g?: any) => ({ changed: [], stale: [], failed: g && g.cpmFailed ? ['CPM'] : [], bypass: [], done: [], rec: {}, runId: 1, runs: [] }); // run model
const edgeIndex = (g?: any) => {
  const up = new Map<any, any>(), dn = new Map<any, any>();
  for (const [a, b] of g.edges) { (up.get(b) || up.set(b, []).get(b)).push(a); (dn.get(a) || dn.set(a, []).get(a)).push(b); }
  return { up, dn };
};
const walk = (map?: any, id?: any) => { const s = new Set<any>(), st = [id]; while (st.length) for (const x of map.get(st.pop()) || []) if (!s.has(x)) { s.add(x); st.push(x); } return s; };
export const ups = (g?: any, id?: any) => walk(edgeIndex(g).up, id);
export const dns = (g?: any, id?: any) => walk(edgeIndex(g).dn, id);
export function chain(g?: any, id?: any) { const s = new Set([id, ...ups(g, id), ...dns(g, id)]); return s; }

export function status(g?: any, rs?: any, id?: any) { // bypass > failed > todo > changed > stale (an upstream card changed) > skip (an upstream card failed) > done
  if (rs.bypass.includes(id)) return 'bypass';
  if (rs.failed.includes(id)) return 'failed';
  if (g.todo.includes(id) && !rs.done.includes(id)) return 'todo';
  if (rs.changed.includes(id)) return 'changed';
  if (rs.stale.includes(id)) return 'stale';
  const u = ups(g, id);
  for (const x of u) if (rs.changed.includes(x)) return 'stale';
  for (const x of u) if (rs.failed.includes(x)) return 'skip';
  return 'done';
}
export const badge = (g?: any, rs?: any, n?: any) => { const st = status(g, rs, n.id); return st === 'done' && WARN_FLAGS.includes(n.f) ? 'warn' : st; };
export const inAtt = (g?: any, rs?: any, n?: any) => badge(g, rs, n) !== 'done';
export function rerunSet(g?: any, rs?: any) {
  return g.nodes.filter((n?: any) => { const st = status(g, rs, n.id); return st === 'changed' || st === 'stale' || st === 'skip' || st === 'failed' || st === 'todo'; });
}
const stOrder = (g?: any) => [...g.nodes].sort((x?: any, y?: any) => x.st - y.st || g.nodes.indexOf(x) - g.nodes.indexOf(y));
const without = (arr?: any, id?: any) => arr.filter((x?: any) => x !== id);
export function runNodes(g?: any, rs0?: any, list?: any, exec = () => ({ ok: true }), clock = () => 0) { // Runs `list` in stage order. exec(node) -> { ok, sum, ch?, error? }; clock() -> ms. A card below a failed one is skipped, not run.
  const rs = { ...rs0, changed: rs0.changed.slice(), stale: rs0.stale.slice(), failed: rs0.failed.slice(), done: rs0.done.slice(), rec: { ...rs0.rec } };
  const ids = new Set(list.map((n?: any) => n.id)), out = { ran: [], skipped: [], failed: [] };
  for (const id of rs.bypass) if (rs.changed.includes(id)) { rs.changed = without(rs.changed, id); rs.rec[id] = { ms: 0, cached: false, sum: 'bypass', run: rs.runId }; }
  for (const n of stOrder(g)) {
    if (!ids.has(n.id) || rs.bypass.includes(n.id)) continue;
    if ([...ups(g, n.id)].some((u?: any) => rs.failed.includes(u))) {
      rs.changed = without(rs.changed, n.id); rs.stale = without(rs.stale, n.id);
      rs.rec[n.id] = { ms: 0, cached: false, sum: 'skip', run: rs.runId }; (out as any).skipped.push(n.id); continue;
    }
    const t0 = clock();
    let r: any;
    try { r = g.fail[n.id] ? { ok: false, error: g.fail[n.id] } : (exec as any)(n) || { ok: true }; } catch (e: any) { r = { ok: false, error: (e && e.message) || String(e) }; }
    const ms = Math.max(0, Math.round(clock() - t0));
    rs.changed = without(rs.changed, n.id); rs.stale = without(rs.stale, n.id);
    if (!rs.done.includes(n.id)) rs.done.push(n.id);
    if (r.ok) { rs.failed = without(rs.failed, n.id); rs.rec[n.id] = { ms, cached: false, sum: r.sum || n.s || '', run: rs.runId, ...(r.ch ? { ch: r.ch } : {}) }; (out as any).ran.push(n.id); }
    else { if (!rs.failed.includes(n.id)) rs.failed.push(n.id); rs.rec[n.id] = { ms, cached: false, sum: r.error || '', error: true, run: rs.runId }; (out as any).failed.push(n.id); }
  }
  return { rs, out };
}
export function doRun(g?: any, rs0?: any, exec?: any, clock?: any, at = '') { // Run what changed: changed, stale, skipped, failed and not-built cards; the rest come from cache.
  const list = rerunSet(g, rs0);
  const { rs, out } = runNodes(g, rs0, list, exec, clock);
  const id = 'R-' + String(rs0.runId).padStart(4, '0');
  const sum = { id, n: out.ran.length, f: out.failed.length, s: out.skipped.length, cached: g.nodes.length - list.length, at, ran: out.ran, failed: out.failed, skipped: out.skipped };
  return { rs: { ...rs, runId: rs0.runId + 1, runs: [sum, ...rs0.runs].slice(0, 30) }, sum };
}
export function runAll(g?: any, rs0?: any, exec?: any, clock?: any, at = '') { // Run everything: every card re-runs, nothing from cache.
  const { rs, out } = runNodes(g, rs0, g.nodes, exec, clock);
  const id = 'R-' + String(rs0.runId).padStart(4, '0');
  const sum = { id, n: out.ran.length, f: out.failed.length, s: out.skipped.length, cached: 0, at, ran: out.ran, failed: out.failed, skipped: out.skipped, all: true };
  return { rs: { ...rs, runId: rs0.runId + 1, runs: [sum, ...rs0.runs].slice(0, 30) }, sum };
}
export function runBranch(g?: any, rs0?: any, id?: any, exec?: any, clock?: any, at = '') { // Run up to here: only this card and its upstream; what the branch's changes reach outside it turns stale.
  const br = ups(g, id); br.add(id);
  const list = rerunSet(g, rs0).filter((n?: any) => br.has(n.id));
  const stale = rs0.stale.slice();
  for (const c of rs0.changed) if (br.has(c)) for (const d of dns(g, c)) if (!br.has(d) && !stale.includes(d)) stale.push(d);
  const { rs, out } = runNodes(g, { ...rs0, stale }, list, exec, clock);
  const rid = 'R-' + String(rs0.runId).padStart(4, '0');
  const sum = { id: rid, n: out.ran.length, f: out.failed.length, s: out.skipped.length, cached: g.nodes.length - list.length, at, ran: out.ran, failed: out.failed, skipped: out.skipped, upTo: id };
  return list.length ? { rs: { ...rs, runId: rs0.runId + 1, runs: [sum, ...rs0.runs].slice(0, 30) }, sum } : { rs: rs0, sum };
}
export function toggleBypass(rs?: any, id?: any) { // Bypass passes the card's inputs straight through; the card counts as edited so its downstream re-runs.
  const on = rs.bypass.includes(id);
  return { ...rs, bypass: on ? without(rs.bypass, id) : [...rs.bypass, id], failed: on ? rs.failed : without(rs.failed, id), changed: rs.changed.includes(id) ? rs.changed : [...rs.changed, id] };
}
export const markChanged = (rs?: any, ids?: any) => ({ ...rs, changed: [...new Set([...rs.changed, ...ids])] });

const hash = (s?: any) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }; // change detection (what was edited since the last run)
export function fpParts(project?: any) { // one fingerprint per source card, so an edit in the schedule marks the card it belongs to as edited
  const acts = (project && project.activities) || [];
  return {
    SRC: hash(acts.map((a?: any) => a.id + ':' + a.dur + ':' + (a.name || '')).join('|')),
    LOGIC: hash(acts.map((a?: any) => a.id + '<' + (a.preds || []).map((p?: any) => p.id + (p.type || 'FS') + (p.lag || 0)).join(',')).join('|')),
    CAL: hash(JSON.stringify(Object.values((project && project.calendars) || {}).map((c?: any) => [c.id, c.week, c.exceptions || [], c.workExceptions || []]))),
    RES: hash(JSON.stringify(((project && project.resources) || []).map((r?: any) => [r.id, r.cap, r.rate])) + acts.map((a?: any) => JSON.stringify(a.req || {})).join('')),
    UPD: hash(String((project && project.dataDate) | 0) + acts.map((a?: any) => (a.status || '') + (a.pct || 0) + (a.remain ?? '')).join('')),
  };
}
export const changedParts = (prev?: any, cur?: any) => (prev && typeof prev === 'object' ? Object.keys(cur).filter((k?: any) => prev[k] && prev[k] !== cur[k]) : []);

export const nodeH = (n?: any) => (n && (n.k === 'chart' || n.ch) ? CHART_H : CARD_H); // layout
export function tidy(g?: any, old: any = {}) { // every card back into its stage column; notes keep their place
  const p: Record<string, any> = {}, cnt: Record<string, any> = {};
  for (const n of g.nodes) { const y = cnt[n.st] ?? 56; p[n.id] = { x: colX(n.st), y }; cnt[n.st] = y + nodeH(n) + 28; }
  for (const t of g.notes || []) p[t.id] = old[t.id] || { x: t.x, y: t.y };
  return p;
}
export function worldBox(pos?: any) {
  let w = 0, h = 0;
  for (const k in pos) { w = Math.max(w, pos[k].x + CARD_W + 20); h = Math.max(h, pos[k].y + CHART_H + 10); }
  return { w, h };
}
export function fitView(pos?: any, cw?: any, ch?: any) {
  const { w, h } = worldBox(pos);
  const z = Math.max(Z_MIN, Math.min(1, (cw - 20) / Math.max(1, w + 20), (ch - 20) / Math.max(1, h + 20)));
  return { z, x: Math.max(10, (cw - w * z) / 2), y: 10 };
}
export function zoomAt(v?: any, k?: any, cx?: any, cy?: any) {
  const z = Math.max(Z_MIN, Math.min(Z_MAX, v.z * k));
  return { z, x: cx - (cx - v.x) * z / v.z, y: cy - (cy - v.y) * z / v.z };
}
export const snapTo = (v?: any, on?: any) => (on ? Math.round(v / GRID) * GRID : v);
export function freeSpot(pos?: any, x?: any, y?: any, self?: any) { // the first spot at (x, y) or below it that no other card covers
  for (let i = 0; i < 60; i++) {
    const hit = Object.keys(pos).some((k?: any) => k !== self && Math.abs(pos[k].x - x) < CARD_W + 8 && Math.abs(pos[k].y - y) < CHART_H - 28);
    if (!hit) break;
    y += 120;
  }
  return { x, y };
}
export function nudge(pos?: any, ids?: any, d?: any, snap?: any) {
  const st = snap ? GRID : 4, out = { ...pos };
  for (const id of ids) if (out[id]) out[id] = { x: out[id].x + d[0] * st, y: out[id].y + d[1] * st };
  return out;
}
export function align(pos?: any, ids0?: any, kind?: any) { // kind 'left' | 'top' | 'dist' (space evenly along the longer spread)
  const ids = ids0.filter((id?: any) => pos[id]), out = { ...pos };
  if (ids.length < 2) return out;
  if (kind === 'left') { const m = Math.min(...ids.map((i?: any) => pos[i].x)); ids.forEach((i?: any) => { out[i] = { ...pos[i], x: m }; }); return out; }
  if (kind === 'top') { const m = Math.min(...ids.map((i?: any) => pos[i].y)); ids.forEach((i?: any) => { out[i] = { ...pos[i], y: m }; }); return out; }
  const sy = ids.slice().sort((a?: any, b?: any) => pos[a].y - pos[b].y), y0 = pos[sy[0]].y, y1 = pos[sy[sy.length - 1]].y;
  if (y1 - y0 >= 40) { const gap = (y1 - y0) / (sy.length - 1); sy.forEach((i?: any, j?: any) => { out[i] = { ...pos[i], y: Math.round(y0 + gap * j) }; }); return out; }
  const sx = ids.slice().sort((a?: any, b?: any) => pos[a].x - pos[b].x), x0 = pos[sx[0]].x, x1 = Math.max(pos[sx[sx.length - 1]].x, x0 + (CARD_W + 24) * (sx.length - 1)), gap = (x1 - x0) / (sx.length - 1);
  sx.forEach((i?: any, j?: any) => { out[i] = { ...pos[i], x: Math.round(x0 + gap * j) }; });
  return out;
}
export function edgePath(p?: any, q?: any) { // the wire between two card boxes { x, y, w, h }: right side to left side, or a loop on the left when they share a column
  let x1 = p.x + p.w, y1 = p.y + p.h / 2, x2 = q.x, y2 = q.y + q.h / 2;
  if (q.x < p.x + p.w - 2 && q.x + q.w > p.x + 2) { x1 = p.x; return `M${x1},${y1} C${x1 - 22},${y1} ${x2 - 22},${y2} ${x2},${y2}`; }
  if (x2 < x1) { x1 = p.x; x2 = q.x + q.w; }
  const dx = Math.max(24, Math.abs(x2 - x1) / 2) * (x2 >= x1 ? 1 : -1);
  return `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
}
export const MM_W = 150, MM_H = 96;
export const mmScale = (pos?: any) => { const { w, h } = worldBox(pos); return Math.min(MM_W / Math.max(w, 1), MM_H / Math.max(h, 1)); };
export function mmRect(pos?: any, v?: any, cw?: any, ch?: any) {
  const s = mmScale(pos), x = Math.max(0, -v.x / v.z * s), y = Math.max(0, -v.y / v.z * s);
  return { x, y, w: Math.max(6, Math.min(MM_W - x, cw / v.z * s)), h: Math.max(6, Math.min(MM_H - y, ch / v.z * s)) };
}
export function mmJump(pos?: any, v?: any, cw?: any, ch?: any, mx?: any, my?: any) { const s = mmScale(pos); return { ...v, x: cw / 2 - (mx / s) * v.z, y: ch / 2 - (my / s) * v.z }; } // a click at (mx, my) inside the minimap centres the view there
export function centreOn(pos?: any, v?: any, cw?: any, ch?: any, id?: any) { // centre one card in the view, at least 80 % zoom
  const p = pos[id]; if (!p) return v;
  const z = Math.max(v.z, 0.8);
  return { z, x: cw / 2 - (p.x + CARD_W / 2) * z, y: ch / 2 - (p.y + CARD_H / 2) * z };
}

export const newHist = () => ({ u: [], r: [] }); // undo / redo (moves, tidy, add, remove), 50 steps
export const pushUndo = (h?: any, snap?: any) => ({ u: [...h.u, snap].slice(-UNDO_CAP), r: [] });
export function undo(h?: any, cur?: any) { if (!h.u.length) return null; return { h: { u: h.u.slice(0, -1), r: [...h.r, cur] }, snap: h.u[h.u.length - 1] }; }
export function redo(h?: any, cur?: any) { if (!h.r.length) return null; return { h: { u: [...h.u, cur], r: h.r.slice(0, -1) }, snap: h.r[h.r.length - 1] }; }

export const removable = (added?: any, id?: any) => !!id && (added.n || []).some((x?: any) => x.id === id); // added cards: charts and templates
const nextId = (added?: any, pre?: any) => { let i = 1; const ids = new Set([...(added.n || []).map((x?: any) => x.id), ...(added.t || []).map((x?: any) => x.id)]); while (ids.has(pre + i)) i++; return pre + i; };
export function addChart(added?: any, src?: any, type?: any, ch?: any, pos?: any, label?: any, why?: any) { // a chart of `type` that reads the selected card; it stays faded ("re-run") until the next run builds it
  const id = nextId(added, 'X');
  const n = { id, st: 5, k: 'chart', l: label, s: '', why, ch, chartType: type, user: true };
  const p = pos[src.id] || { x: colX(src.st), y: 56 };
  const spot = freeSpot(pos, Math.max(p.x + COL_W, colX(5)), p.y + 40, id);
  return { added: { n: [...(added.n || []), n], e: [...(added.e || []), [src.id, id, '', '']], t: added.t || [] }, id, pos: { ...pos, [id]: spot } };
}
export const TEMPLATE_STAGE = { source: 0, rule: 1, run: 2, check: 3, view: 4, link: 4, chart: 5, report: 5, snap: 4 };
export function addTemplate(added?: any, tpl?: any, pos?: any, chartFor?: any, note?: any) { // tpl: { id, steps: [[kind, label, chartType?]] }; chartFor(type) -> spec. Adds the chain below the canvas with a note on top.
  let y0 = 0;
  for (const k in pos) y0 = Math.max(y0, pos[k].y);
  y0 += 170;
  const g = nextId(added, 'T').slice(1), cnt: Record<string, any> = {}, ids: any[] = [], n: any[] = [], e: any[] = [];
  const P = { ...pos };
  tpl.steps.forEach((s?: any, i?: any) => {
    const id = 'T' + g + '_' + i, st = (TEMPLATE_STAGE as Record<string, any>)[s[0]] ?? Math.min(i, 5), ch = s[2] ? chartFor(s[2]) : undefined;
    const y = cnt[st] ?? (y0 + 70);
    cnt[st] = y + (s[2] ? CHART_H : CARD_H) + 28;
    n.push({ id, st, k: s[2] ? 'chart' : s[0], l: s[1], s: '', why: note.why(i + 1), ...(s[2] ? { ch, chartType: s[2] } : {}), user: true, tpl: tpl.id });
    P[id] = { x: colX(st), y };
    if (i) e.push([ids[i - 1], id, '', '']);
    ids.push(id);
  });
  const nid = 'N' + g;
  P[nid] = { x: 40, y: y0 };
  return { added: { n: [...(added.n || []), ...n], e: [...(added.e || []), ...e], t: [...(added.t || []), { id: nid, x: 40, y: y0, h: note.head, t: note.text }] }, ids, pos: P };
}
export function removeCard(added?: any, id?: any) {
  return { n: (added.n || []).filter((x?: any) => x.id !== id), e: (added.e || []).filter((e?: any) => e[0] !== id && e[1] !== id), t: added.t || [] };
}

export function vfOk(g?: any, rs?: any, n?: any, vf?: any) { // filters, search, tabs
  if (vf === 'att') return inAtt(g, rs, n);
  if (vf === 'edit') { const s = status(g, rs, n.id); return s === 'changed' || s === 'stale' || s === 'todo'; }
  if (vf === 'charts') return n.k === 'chart';
  return true;
}
export function findCards(g?: any, q?: any, kindName = (k?: any) => k) {
  const s = String(q || '').trim().toLowerCase();
  return g.nodes.filter((n?: any) => !s || (n.l + ' ' + (n.s || '') + ' ' + kindName(n.k) + ' ' + n.id).toLowerCase().includes(s)).slice(0, 8);
}
export const newNav = (cur = 'pipe') => ({ b: [], f: [], cur });
export function navPush(h?: any, tab?: any) { if (tab === h.cur) return h; return { b: [...h.b, h.cur].slice(-30), f: [], cur: tab }; }
export function navGo(h?: any, dir?: any, valid?: any) { // dir -1 back, +1 forward; valid(tab) skips closed tabs. Returns null when there is nowhere to go.
  const from = (dir < 0 ? h.b : h.f).slice(), to = (dir < 0 ? h.f : h.b).slice();
  while (from.length) { const tab = from.pop(); if (valid(tab) && tab !== h.cur) { to.push(h.cur); return dir < 0 ? { b: from, f: to, cur: tab } : { b: to, f: from, cur: tab }; } }
  return null;
}
export const truncate = (s?: any, n = 22) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));
export function tracePath(g?: any, id?: any) {
  const n = g.nodes.find((x?: any) => x.id === id);
  if (!n) return [];
  return [n, ...[...ups(g, id)].map((u?: any) => g.nodes.find((x?: any) => x.id === u)).filter(Boolean).sort((a?: any, b?: any) => b.st - a.st)];
}

const finite = (v?: any) => typeof v === 'number' && Number.isFinite(v); // what the screen keeps for the next visit
export function cleanSaved(s?: any, ids?: any) { // validates a saved state against the cards that exist now: a layout that misses a card is dropped (it re-tidies)
  const out: Record<string, any> = {};
  if (!s || typeof s !== 'object') return out;
  const p = s.pos;
  if (p && typeof p === 'object' && ids.every((i?: any) => p[i] && finite(p[i].x) && finite(p[i].y))) {
    out.pos = Object.fromEntries(Object.entries(p).filter(([k, v]: any) => v && finite(v.x) && finite(v.y)).map(([k, v]: any) => [k, { x: v.x, y: v.y }]));
    if (s.view && finite(s.view.x) && finite(s.view.y) && finite(s.view.z)) out.view = { x: s.view.x, y: s.view.y, z: Math.max(Z_MIN, Math.min(Z_MAX, s.view.z)) };
  }
  if (s.mode === 'free' || s.mode === 'lanes') out.mode = s.mode;
  if (typeof s.snap === 'boolean') out.snap = s.snap;
  if (Array.isArray(s.revd)) out.revd = s.revd.filter((i?: any) => typeof i === 'string');
  if (s.cmt && typeof s.cmt === 'object') {
    out.cmt = {};
    for (const [k, v] of Object.entries(s.cmt)) if (Array.isArray(v)) { const l = v.filter((c?: any) => c && typeof c.text === 'string' && c.text.trim()).slice(-20).map((c?: any) => ({ text: c.text.slice(0, 500), at: String(c.at || '').slice(0, 25) })); if (l.length) out.cmt[k] = l; }
  }
  if (s.added && Array.isArray(s.added.n) && Array.isArray(s.added.e)) out.added = { n: s.added.n.filter((x?: any) => x && typeof x.id === 'string' && x.user), e: s.added.e.filter(Array.isArray), t: Array.isArray(s.added.t) ? s.added.t.filter((x?: any) => x && typeof x.id === 'string') : [] };
  return out;
}

export function reportOf(g?: any, rs?: any, facts?: any, t?: any, last?: any) { // the report · sections, each with the cards it is built from; notes the failed, skipped and bypassed steps of this run
  const N = (id?: any) => g.nodes.find((n?: any) => n.id === id);
  const has = (id?: any) => !!N(id);
  const st = has('REP') ? status(g, rs, 'REP') : 'done';
  const secs = [
    [K(t, 'r_status'), facts.ok ? K(t, 'r_status_t', { wd: facts.makespanWd, date: fmtDay(facts.finishISO), dd: fmtDay(facts.dataISO) }) : facts.error, ['CPM', 'UPD', 'SNAP']],
    [K(t, 'r_crit'), K(t, 'r_crit_t', { n: facts.critical }), ['GANTT', 'CPM']],
    [K(t, 'r_res'), facts.overloads ? K(t, 'r_res_t', { n: facts.overloads, res: facts.overRes.join(', ') }) : K(t, 'r_res_ok'), ['RH', 'LEV', 'RES']],
    [K(t, 'r_cost'), facts.bac ? K(t, 'r_cost_t', { bac: fmtMoney(facts.bac, facts.currency) }) : K(t, 's_cost_none'), ['SC', 'COST']],
    [K(t, 'r_look'), K(t, 'r_look_t', { n: facts.look }), ['LA']],
    [K(t, 'r_checks'), K(t, 'r_checks_t', { n: facts.dcmaFail + facts.dcmaWarn, of: facts.dcmaChecks }), ['DCMA', 'DR', 'FD']],
  ].map(([a, b, ids]: any) => [a, b, ids.filter(has)]);
  const mc = rs.rec.MC && rs.rec.MC.ch;
  if (mc) secs.push([K(t, 'r_risk'), K(t, 'r_risk_t', { p50: fmtDay(mc.p50ISO), p80: fmtDay(mc.p80ISO), pct: mc.onPlan, n: mc.n }), ['MC']]);
  const failed = rs.failed.map(N).filter(Boolean), skipped = g.nodes.filter((n?: any) => status(g, rs, n.id) === 'skip'), byp = rs.bypass.map(N).filter(Boolean);
  return {
    title: K(t, 'r_title', { name: facts.name || K(t, 'sample_name') }), sample: facts.sample,
    run: last ? K(t, 'r_run', { id: last.id, n: last.n, of: g.nodes.length }) : K(t, 'r_norun'),
    gap: st === 'skip' || st === 'failed' ? K(t, 'r_gap', { failed: failed.map((n?: any) => n.l).join(', '), skipped: skipped.map((n?: any) => n.l).join(', ') }) : '',
    bypassed: byp.length ? K(t, 'r_byp', { list: byp.map((n?: any) => n.l).join(', ') }) : '',
    secs,
  };
}
const esc = (s?: any) => String(s).replace(/[&<>"]/g, (c?: any) => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, any>)[c]));
export function reportHtml(rep?: any, g?: any, label?: any) { // the report as one self-contained HTML file (opens offline)
  const N = (id?: any) => (g.nodes.find((n?: any) => n.id === id) || {}).l || id;
  const body = rep.secs.map(([h, txt, ids]: any) => `<section><h2>${esc(h)}</h2><p>${esc(txt)}</p><p class="src">${ids.map((i?: any) => esc(N(i))).join(' · ')}</p></section>`).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(rep.title)}</title><style>body{font:14px/1.45 system-ui,sans-serif;max-width:760px;margin:24px auto;padding:0 16px}h1{font-size:20px}h2{font-size:15px;margin:16px 0 4px}.src{color:#667;font-size:12px}.note{background:#fff4e5;border:1px solid #f1d6a8;padding:8px 10px;border-radius:6px}</style></head><body><h1>${esc(rep.title)}</h1><p>${esc(rep.run)}${rep.sample ? ' · ' + esc(label) : ''}</p>${rep.gap ? `<p class="note">${esc(rep.gap)}</p>` : ''}${rep.bypassed ? `<p class="note">${esc(rep.bypassed)}</p>` : ''}${body}</body></html>`;
}
export function traceCsv(g?: any, rs?: any, head?: any) { // every card with its stage, state, what it comes from and what it feeds
  const rows = g.nodes.map((n?: any) => [n.id, g.stages[n.st], n.l, n.s || '', badge(g, rs, n), g.edges.filter((e?: any) => e[1] === n.id).map((e?: any) => e[0]).join(' '), g.edges.filter((e?: any) => e[0] === n.id).map((e?: any) => e[1]).join(' ')]);
  return [head, ...rows].map((r?: any) => r.map(csvCell).join(',')).join('\n') + '\n';
}

export const TEMPLATES = [ // the templates gallery (Solvarium's: time and crews) · steps: [kind, label key, chartType?]; labels and descriptions are ws.pl.ts_* / tp_* / td_* strings
  { id: 'mpr', cat: 'progress', featured: true, steps: [['source', 'ts_update'], ['run', 'ts_cpm'], ['view', 'ts_gantt'], ['chart', 'ts_scurve', 'line'], ['report', 'ts_report']] },
  { id: 'dcma', cat: 'health', featured: true, steps: [['source', 'ts_update'], ['check', 'ts_dcma'], ['chart', 'ts_radar', 'radar'], ['report', 'ts_note']] },
  { id: 'mc', cat: 'risk', featured: true, steps: [['source', 'ts_ranges'], ['rule', 'ts_cal'], ['run', 'ts_sim'], ['chart', 'ts_risk', 'mc'], ['report', 'ts_risknote']] },
  { id: 'look', cat: 'progress', steps: [['source', 'ts_update'], ['run', 'ts_cpm'], ['view', 'ts_look'], ['report', 'ts_sheet']] },
  { id: 'lev', cat: 'res', steps: [['source', 'ts_pool'], ['run', 'ts_level'], ['chart', 'ts_crew', 'hist'], ['view', 'ts_lgantt']] },
  { id: 'float', cat: 'health', steps: [['run', 'ts_cpm'], ['chart', 'ts_float', 'float'], ['report', 'ts_trend']] },
];
export const TEMPLATE_CATS = ['progress', 'health', 'risk', 'res'];
export const tplSteps = (tpl?: any, t?: any) => ({ id: tpl.id, steps: tpl.steps.map(([k, l, c]: any) => (c ? [k, t('ws.pl.' + l), c] : [k, t('ws.pl.' + l)])) }); // a template with its labels in the current language, ready for addTemplate
export const FIXES = [ // The 26 review fixes for "What changed in this version": [n, where Show me goes].
  [1, 'bar'], [2, 'mode'], [3, 'chip'], [4, 'run'], [5, 'bar'], [6, 'back'], [7, 'search'], [8, 'focus'], [9, 'export'], [10, 'issue'],
  [11, 'reviewed'], [12, 'comment'], [13, 'runsum'], [14, 'history'], [15, 'controls'], [16, 'minimap'], [17, 'undo'], [18, 'remove'],
  [19, 'addchart'], [20, 'multi'], [21, 'arrows'], [22, 'filter'], [23, 'faded'], [24, 'legend'], [25, 'kept'], [26, 'tabs'],
];
export const flagged = (g?: any, rs?: any) => g.nodes.filter((n?: any) => WARN_FLAGS.includes(n.f) || ['failed', 'skip'].includes(status(g, rs, n.id))); // the cards that count for Issue: the flagged ones (a warning or late flag, or a failed / skipped step)
export function issueGate(g?: any, rs?: any, revd?: any) {
  const f = flagged(g, rs), left = f.filter((n?: any) => !revd.includes(n.id));
  return { flagged: f.length, left: left.length, ok: !left.length, ids: left.map((n?: any) => n.id) };
}

export const riskInputs = (project?: any) => Object.fromEntries(((project && project.activities) || []).filter((a?: any) => a.dur > 0 && a.status !== 'Complete') // what each card does when it runs (engine.js and mc.js passed in: trusted math) · three-point ranges for the schedule risk run: 90 % / 100 % / 130 % of each planned duration
  .map((a?: any) => [a.id, { o: Math.max(0, Math.round(a.dur * 0.9)), ml: a.dur, p: Math.max(a.dur, Math.round(a.dur * 1.3)) }]));
export const RISK_SEED = 20240715;
export const riskIterations = (project?: any) => (((project && project.activities) || []).length > 3000 ? 200 : 1000);
export function makeExec(project?: any, cpm?: any, facts?: any, t?: any, deps?: any) { // deps: { E (engine module), simulate (analysis/risk/mc.js), charts, chartFor(type) }; returns exec(node) -> { ok, sum, ch?, error? }
  const { E, simulate, charts = {} } = deps;
  return (n?: any) => {
    if (n.id === 'CPM') { const c = E.solveCPM(project); return c && c.ok ? { ok: true, sum: K(t, 's_cpm', { wd: c.makespanWd, date: fmtDay(isoAdd(facts.start, finishDayOf(c.makespan))) }) } : { ok: false, error: (c && c.error) || 'CPM' }; }
    if (n.id === 'LEV') {
      const lv = E.airl(project, E.makeOrder(project, 'LST', 1, cpm));
      if (!lv || !lv.ok) return { ok: false, error: (lv && lv.error) || K(t, 'fail_lev', { n: facts.unlevelable.length }) };
      return { ok: true, sum: K(t, 'lev_done', { wd: lv.makespanWd, date: fmtDay(isoAdd(facts.start, finishDayOf(lv.makespan))), n: (lv.overloads || []).length }) };
    }
    if (n.id === 'MC' || (n.chartType === 'mc' && simulate)) {
      const r = simulate(project, { inputs: riskInputs(project), iterations: riskIterations(project), seed: RISK_SEED }, {});
      const days = r && r.ok && r.finish ? (r.finish[0] && typeof r.finish[0] === 'object' ? r.finish[0] : r.finish) : null;
      const ch = days ? mcChart(Array.from(days), facts) : null;
      return ch ? { ok: true, ch, sum: K(t, 'mc_done', { n: ch.n, p50: fmtDay(ch.p50ISO), p80: fmtDay(ch.p80ISO) }) } : { ok: false, error: (r && r.error) || 'Monte Carlo' };
    }
    if (n.id === 'SNAP') {
      const sum = hash(JSON.stringify([(cpm && cpm.S) || {}, (cpm && cpm.F) || {}])).slice(0, 6).toUpperCase();
      return { ok: true, sum: K(t, 'snap_done', { date: fmtDay(facts.dataISO), sum }) };
    }
    if (n.chartKey) return charts[n.chartKey] ? { ok: true, ch: charts[n.chartKey], sum: n.l } : { ok: false, error: K(t, 'ct_none') };
    if (charts[n.id]) return { ok: true, ch: charts[n.id], sum: n.s };
    if (n.ch) return { ok: true, ch: n.ch, sum: n.s || n.l };
    return { ok: true, sum: n.s || n.l };
  };
}
export const CHART_MENU = [['hist', 'RH', 'ct_hist'], ['float', 'FD', 'ct_float'], ['line', 'SC', 'ct_line'], ['radar', 'DR', 'ct_radar'], ['mc', null, 'ct_mc']]; // the "+ Chart" menu and the template charts: [type, the card's chart key in chartsOf (null: drawn by the run), its name]
export const TYPE_KEY = { hist: 'RH', line: 'SC', radar: 'DR', mc: null, float: 'FD' };
export const chartOf = (rs?: any, n?: any) => (rs.rec[n.id] && rs.rec[n.id].ch) || n.ch || null; // the chart a card shows now: the last run's for cards a run draws (Monte Carlo), else its own

const ROW_CAP = 60; // the rows a card's tab lists: what the card holds, read from the project and its CPM (at most 60, then a count)
export function rowsOf(id?: any, project?: any, cpm?: any, facts?: any, health?: any, t?: any) {
  const acts = (project && project.activities) || [], res = (project && project.resources) || [], ok = !!(cpm && cpm.ok);
  const C = (k?: any) => K(t, 'col_' + k), day = (d?: any) => fmtDay(isoAdd(facts.start, finishDayOf(d)));
  const S = ok ? cpm.S || cpm.ES || {} : {}, F = ok ? cpm.F || cpm.EF || {} : {}, TF = ok ? cpm.TF || {} : {};
  const crit = () => acts.filter((a?: any) => a.dur > 0 && a.status !== 'Complete' && TF[a.id] <= 0).sort((a?: any, b?: any) => S[a.id] - S[b.id]);
  const actRows = (list?: any) => list.map((a?: any) => [a.id, a.name || '', day(S[a.id]), day(F[a.id]), Math.round(TF[a.id] || 0)]);
  const ACT = [C('id'), C('name'), C('start'), C('finish'), C('float')];
  let head: any[] = [], rows: any[] = [];
  if (id === 'SRC') { head = [C('id'), C('name'), C('dur')]; rows = acts.map((a?: any) => [a.id, a.name || '', a.dur]); }
  else if (id === 'UPD') { head = [C('id'), C('name'), C('status'), C('pct')]; rows = acts.filter((a?: any) => a.status === 'Complete' || a.status === 'Active' || (a.pct || 0) > 0).map((a?: any) => [a.id, a.name || '', a.status || '', a.pct || 0]); }
  else if (id === 'RES') { head = [C('id'), C('name'), C('limit'), C('rate')]; rows = res.map((r?: any) => [r.id, r.name || '', r.cap, r.rate || 0]); }
  else if (id === 'CAL') { head = [C('cal'), C('exc')]; rows = Object.values((project && project.calendars) || {}).map((c?: any) => [c.name || c.id, (c.exceptions || []).length]); }
  else if (id === 'LOGIC') { head = [C('from'), C('to'), C('type'), C('lag')]; rows = acts.flatMap((a?: any) => (a.preds || []).map((p?: any) => [p.id, a.id, p.type || 'FS', p.lag || 0])); }
  else if (id === 'MS') { head = [C('target'), C('cpm')]; rows = [[facts.deadlineWd, facts.makespanWd]]; }
  else if (id === 'CPM' || id === 'GANTT') { head = ACT; rows = actRows(crit()); }
  else if (id === 'LEV' || id === 'RH') { head = [C('res'), C('start'), C('finish'), C('demand'), C('limit')]; rows = (ok ? cpm.overloads || [] : []).map((o?: any) => [o.res, day(o.from), day(o.to), o.peak, (res.find((r?: any) => r.id === o.res) || {}).cap ?? '']); }
  else if (id === 'COST' || id === 'SC') {
    head = [C('res'), C('cost')];
    const by: Record<string, any> = {};
    for (const a of acts) for (const [r, u] of (Object.entries(a.req || {}) as [string, any][])) by[r] = (by[r] || 0) + (u || 0) * ((res.find((x?: any) => x.id === r) || {}).rate || 0) * (a.dur || 0);
    rows = Object.entries(by).filter(([, v]: any) => v > 0).sort((a?: any, b?: any) => b[1] - a[1]).map(([r, v]: any) => [r, fmtMoney(v, facts.currency)]);
  }
  else if (id === 'DCMA' || id === 'DR') { head = [C('check'), C('status'), C('metric')]; rows = (health || []).filter((f?: any) => f.no != null).map((f?: any) => [f.no + '. ' + f.title, f.status, f.metric != null ? String(f.metric) : '']); }
  else if (id === 'LA') { head = ACT; rows = actRows(acts.filter((a?: any) => a.status !== 'Complete' && S[a.id] >= facts.dataDay && S[a.id] < facts.dataDay + 21).sort((a?: any, b?: any) => S[a.id] - S[b.id])); }
  else if (id === 'SNAP') { head = ACT; rows = actRows(acts.filter((a?: any) => a.dur > 0)); }
  else if (id === 'FD') { const fc = floatChart(project, cpm) || { cats: [], vals: [] }; head = [C('float'), C('n')]; rows = fc.cats.map((c?: any, i?: any) => [c, fc.vals[i]]); }
  return { head, rows: rows.slice(0, ROW_CAP), total: rows.length };
}
