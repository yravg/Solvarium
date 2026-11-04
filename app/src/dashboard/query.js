// DSH-010: evaluate a widget query to series. Pure, deterministic. Never re-derives a calculation: every source calls the builder the Gantt
// panes, playback, the custom dashboard page or the risk screens already use, then this file only cuts the result into periods
// (day / week / month / project) and adds it up (cumulative).
//
//   evaluateQuery(project, schedule, query, ctx) -> { series: [{ name, color?, pts: [{ t, v, label? }], dash?, point? }], unit, note? }
//   schedule = the CPM / levelled result on screen (S, F, TF, makespan, usage). ctx (all optional):
//     priced     the cost plan { actId: { td, fixed } } = app.gtCostPlan(project, schedule) (state/ganttViewHelpers.js); null = no costs
//     startIso   day 0 as YYYY-MM-DD (default 2024-07-15); day0 the same in UTC ms
//     baseline   a schedule for query.baseline (overlay, milestone slip); alap: an ALAP schedule { S, F } (default: the engine's ALAP solve)
//     usage, win the workload arrays and window of the Gantt (default schedule.usage, ceil(makespan)); uf: user field values (computeTable)
//     revisions  [{ label, finishDay }] for the trend; findings: DCMA findings (default runHealth); tornado: [{ name, value }]
//     dash       the custom-page element context (dashboardCompose.js elementData) for the 'activities' counts
// Values are unrounded: options.decimals is applied by the renderer. Rows that cannot be evaluated yet return { series: [], note }.
import { solveCPM } from '../engine/engine.js';
import { costPanel, workloadPanel, trendPanel, dailySeries, sumSeries, bucketize } from '../analysis/gantt/resource.js';
import { sCurve } from '../analysis/timecost/playback.js';
import { evaPane, actualCostSeries, materialPanel, userFieldPanel, cashFlowPanel, scenarioTrendPanel, probTrendPanel, mcTrendPanel } from '../workspace/logic/ganttPanes.js';
import { materialSeries, normalizeMaterials } from '../workspace/logic/materials.js';
import { makeCtx } from '../workspace/logic/ctx.js';
import { computeTable } from '../workspace/logic/userFields.js';
import { runHealth, dcmaSummary, floatHistogram } from '../agent/dcma.js';
import { lastMcRun } from '../workspace/logic/resultsStats.js';
import { progressPct } from '../analysis/gantt/progress.js';
import { elementData } from '../workspace/logic/dashboardCompose.js';
import { evaColor } from '../util/userPrefs.js';
import { normalizeQuery } from './describe.js';

const NOTE = {
  'cost not set up (F42)': 'No costs entered (F42)', 'no resources': 'No resources in this project', 'no materials': 'No materials entered (F59)',
  'no funding': 'No financing entered (F64)', 'no monte carlo': 'Run a Monte Carlo first', 'no success probability': 'No success-probability trend stored (F63)',
  'no scenarios': 'No optimistic or pessimistic scenario entered (F60)', 'needs at least two stored revisions': 'Needs at least two stored revisions',
  'no numeric user field': 'No numeric user field (F49)',
};
const NOT_YET = {
  component: 'Cost components are not in this model yet; the total is shown',
  gantt: 'Draws as a material Gantt strip (DSH step 3)', compare: 'Draws as a Gantt strip comparing two runs (DSH step 3)',
  location: 'Draws in the Time x Location chart (F72)', lookahead: 'The look-ahead table comes with the board (DSH step 2)',
  delay: 'Delay analysis needs a delay builder (not built yet)',
  indices: 'The SPI / CPI trend needs stored EVA history (not kept yet)',
  samples: 'Needs the per-iteration Monte Carlo samples; stored runs keep only P-values',
  structure: 'Structure charts draw the network, WBS, OBS or hierarchy, not a time series (DSH step 3)',
};
const OWNER_OK = new Set(['cost', 'eva', 'userfield', 'milestones', 'float', 'activities']); // sources whose builders read project.activities
const out = (series, unit = '', note) => (note ? { series, unit, note } : { series, unit });
const noteOf = (r) => NOTE[r.note] || r.note || 'Nothing to show';
const tag = (r, agg) => ({ ...r, series: r.series.map(s => ({ ...s, agg: s.agg || agg })) });
const indexed = (series, unit = '') => ({ series, unit, indexed: true });

/** the activities an owner object keeps; null = all (project, or no id). shortcut: OBS has no field on the day grid yet, so it keeps all with a note. */
function scoped(project, owner) {
  if (!owner || owner.type === 'project' || !owner.id) return { project };
  if (owner.type === 'obs') return { project, note: 'The OBS owner filter is not available yet; the whole project is shown' };
  const id = owner.id, keep = owner.type === 'activity' ? (a) => a.id === id : (a) => a.wbs === id || String(a.wbs || '').startsWith(id + ' / ');
  return { project: { ...project, activities: project.activities.filter(keep) } };
}

// ---------------------------------------------------------------- sources: each returns { series (with agg), unit, indexed? } or { note }
// agg: 'sum' a per-day amount, 'max' a per-day peak (workload units, as bucketize), 'last' a level (stock), 'cum' a cumulative curve
function cost(p, s, q, env) {
  const priced = env.priced, n = Math.ceil(s.makespan);
  if (q.alap) { // banana: the early curve of the cost pane and the same cost spread (playback sCurve) over the engine's ALAP placement
    const early = costPanel(p, s, priced, true); if (!early.series) return early;
    const alap = env.alap || solveCPM(env.full, { asap: 'alap' }).placed; // ALAP: res.placed = every not-started activity at its late start (engine.js SCH-002)
    const series = [{ ...early.series[0], name: 'Early (ASAP) cumulative', agg: 'cum' }, { name: 'Late (ALAP) cumulative', color: '#B4793A', pts: sCurve(p, alap, priced, 0, n), agg: 'cum' }];
    return withFact(p, { series, unit: early.unit }, q, env);
  }
  const r = costPanel(p, s, priced, true); if (!r.series) return r;
  const name = q.cumulative ? 'Cumulative cost' : 'Cost per ' + q.period;
  if (q.split === 'costCentre') {
    const rows = ((p.spiderSource || {}).fileRows) || {}, ac = rows.activitiesCenters || [];
    if (!(rows.costCenters || []).length || !ac.length) return { ...withFact(p, { series: [{ ...r.series[0], name, agg: 'cum' }], unit: r.unit }, q, env), note: 'The INDIRECT / DIRECT split needs cost centres; this model has none, so the total is shown' };
    const ids = q.ids || [], series = rows.costCenters.filter(c => !ids.length || ids.includes(String(c.Code))).map(c => { // ids = the centres a pane shows (a Spider Mode pane names one)
      const per = {}; for (const x of ac) if (x.CentCode === c.Code) per[x.OperCode] = { td: (per[x.OperCode] ? per[x.OperCode].td : 0) + (parseFloat(x.Total) || 0) };
      return { name: String(c.Name || c.Code), pts: sCurve(p, s, per, 0, n).map(q2 => ({ t: q2.t, v: q2.v || 0 })), agg: 'cum' }; // a centre spread as the cost pane spreads cost
    });
    // a centre that is the sum of the others every day (Spider's TOTAL) is a dashed line, so a stacked tile does not count it twice (D05)
    const tot = series.length > 2 ? series.findIndex((x, k) => series.filter((o, m) => m !== k && o.pts.some(q2 => q2.v)).length > 1 && x.pts.every((q2, t) => Math.abs(q2.v - series.reduce((a, o, m) => a + (m === k ? 0 : o.pts[t].v), 0)) <= 1e-6 * Math.max(1, Math.abs(q2.v)))) : -1;
    if (tot >= 0) series[tot] = { ...series[tot], dash: '4 3' };
    return { series, unit: r.unit };
  }
  const res = withFact(p, { series: [{ ...r.series[0], name, agg: 'cum' }], unit: r.unit }, q, env);
  return q.split === 'component' ? { ...res, note: NOT_YET.component } : res;
}
function withFact(p, r, q, env) {
  const ac = q.withFact && actualCostSeries(p, env.startIso);
  return ac ? { ...r, series: [...r.series, { name: 'Actual cost', color: evaColor('acwp', '#1A56C8'), pts: ac, agg: 'cum' }] } : r;
}
function resource(p, s, q, env) {
  const mode = q.measure === 'hours' ? 'hours' : 'units', agg = mode === 'hours' ? 'sum' : 'max';
  const usage = env.usage || s.usage, win = env.win || Math.max(1, Math.ceil(s.makespan));
  const ids = q.ids || [], rs = ids.length ? p.resources.filter(r => ids.includes(r.id)) : p.resources;
  if (!rs.length) return { note: 'no resources' };
  let series, cap;
  if (q.split === 'member') {
    series = rs.map(r => ({ ...workloadPanel(p, usage, win, r.id, mode, false).series[0], cap: (r.cap || 0) * (mode === 'hours' ? 8 : 1) })); // cap: each crew's own line (DFS-031 small multiples)
    cap = rs.reduce((a, r) => a + (r.cap || 0), 0) * (mode === 'hours' ? 8 : 1);
  } else if (ids.length > 1) { // a hand-picked group: the pane's own helpers, summed (workloadPanel takes one resource or all)
    series = [{ name: 'Group workload', color: '#3E7CB1', pts: sumSeries(rs.map(r => dailySeries(p, r, usage, win, mode))).map((v, t) => ({ t, v })) }];
    cap = rs.reduce((a, r) => a + (r.cap || 0), 0) * (mode === 'hours' ? 8 : 1);
  } else { const w = workloadPanel(p, usage, win, ids[0] || '', mode, !ids.length); series = w.series; cap = w.cap; }
  if (q.measure === 'over') { // overload = the demand above the capacity, per day
    const sum = sumSeries(series.map(x => x.pts.map(pt => pt.v)));
    return { series: [{ name: 'Overload', color: '#C2410C', pts: sum.map((v, t) => ({ t, v: Math.max(0, v - cap) })), agg }], unit: mode === 'hours' ? 'h' : '' };
  }
  const n = series[0].pts.length;
  return { series: [...series.map(x => ({ ...x, agg })), { name: 'Capacity', color: '#C2410C', dash: '4 3', pts: Array.from({ length: n }, (_, t) => ({ t, v: cap })), agg }], unit: mode === 'hours' ? 'h' : '' };
}
function material(p, s, q, env) {
  if (q.measure === 'gantt') return { note: NOT_YET.gantt };
  const model = normalizeMaterials(p.ext && p.ext.F59); if (!model.materials.length) return { note: 'no materials' };
  const span = Math.max(1, Math.ceil(s.makespan)), ctx = makeCtx(p, s, env.startIso), ids = q.ids || [];
  const mats = q.split === 'member' ? model.materials.filter(m => !ids.length || ids.includes(m.id)) : [model.materials.find(m => m.id === ids[0]) || null];
  const series = mats.flatMap(m => {
    if (!q.measure || q.measure === 'balance') return [{ ...materialPanel(p, ctx, m ? m.id : '', span).series[0], agg: 'last' }];
    const ms = materialSeries(model, ctx, m ? m.id : null, span), nm = m ? m.name + ' · ' : '', pts = (a) => a.map((v, t) => ({ t, v }));
    return [...(q.measure !== 'out' ? [{ name: nm + 'IN', color: '#2F6B4F', pts: pts(ms.sup), agg: 'sum' }] : []), ...(q.measure !== 'in' ? [{ name: nm + 'OUT', color: '#C2410C', pts: pts(ms.cons), agg: 'sum' }] : [])];
  });
  return { series, unit: mats.length === 1 && mats[0] ? mats[0].unit : '' };
}
function cash(p, s, q, env) {
  const r = cashFlowPanel(p, s, env.priced, env.startIso); if (!r.series) return r;
  const want = { income: 'Funding', expense: 'Expense', balance: 'Balance' }[q.spend];
  return { series: r.series.filter(x => !want || x.name === want).map(x => ({ ...x, agg: 'cum' })), unit: '' };
}
// the EVA pane exactly as the Gantt composes it (ganttPanes.js evaPane, shared with state/ganttView.js)
function eva(p, s, q, env) {
  if (q.measure === 'indices') return { note: NOT_YET.indices };
  const r = evaPane(p, s, env.priced, { startIso: env.startIso, day0: env.day0 });
  return r.series ? tag(r, 'cum') : r;
}
function risk(p, s, q, env) {
  const m = q.measure || 'mc';
  if (m === 'tornado') { const t = env.tornado || (env.dash && env.dash.tornado); return t && t.length ? indexed([{ name: 'Impact', pts: t.map((x, i) => ({ t: i, v: x.value, label: x.name })) }]) : { note: 'no monte carlo' }; }
  if (m === 'distribution') {
    const run = lastMcRun(p); if (!run || !run.p) return { note: 'no monte carlo' };
    const line = (name, o) => ({ name, pts: Object.keys(o).map(Number).sort((a, b) => a - b).map(k => ({ t: k, v: o[k], label: 'P' + k })) });
    return indexed([line('Finish (working days)', run.p), ...(run.cost ? [line('Cost', run.cost)] : [])], 'd');
  }
  if (m === 'scatter' || m === 'd_dur' || m === 'd_res') return { note: NOT_YET.samples };
  const r = m === 'prob' ? probTrendPanel(p) : m === 'scenarios' ? scenarioTrendPanel(p) : mcTrendPanel(p);
  return r.series ? indexed(r.series, r.unit) : r;
}
function trend(p, s, q, env) { const r = trendPanel(env.revisions || []); return r.series ? indexed(r.series, r.unit) : r; }
function dcma(p, s, q, env) {
  const c = dcmaSummary(env.findings || runHealth(p, s)), all = c.pass + c.warn + c.fail, one = (name, v) => ({ name, pts: [{ t: 0, v }] });
  return indexed([one('Pass share', all ? (100 * c.pass) / all : 0), one('Pass', c.pass), one('Warn', c.warn), one('Fail', c.fail)], '%');
}
function milestones(p, s, q, env) {
  const ms = p.activities.filter(a => a.dur === 0 && s.S[a.id] !== undefined).sort((a, b) => s.S[a.id] - s.S[b.id] || (a.id < b.id ? -1 : 1));
  const line = (name, f) => ({ name, pts: ms.map((a, i) => ({ t: i, v: f(a), label: a.name })) });
  const series = [line('Forecast', a => s.S[a.id])];
  if (ms.some(a => a.actFinish != null)) series.push({ name: 'Actual', pts: ms.map((a, i) => (a.actFinish != null ? { t: i, v: a.actFinish, label: a.name } : null)).filter(Boolean) });
  if (q.baseline == null) return indexed(series, 'd');
  if (!env.baseline) return { ...indexed(series, 'd'), note: 'No baseline schedule given' };
  const b = env.baseline.S;
  return indexed([...series, line('Baseline', a => b[a.id]), line('Slip (days)', a => (b[a.id] == null ? 0 : s.S[a.id] - b[a.id]))], 'd');
}
// DFS-031: per WBS, one series per day of the lowest total float of its activities at work that day (agg 'min'; no activity at work = no value)
const byWbs = (p, s, f) => [...new Set(p.activities.map(a => a.wbs || '—'))].map(name => {
  const pts = [{ t: 0, v: null }]; for (const a of p.activities) if ((a.wbs || '—') === name && a.dur > 0 && s.S[a.id] !== undefined) for (let t = Math.floor(s.S[a.id]); t < Math.ceil(s.F[a.id]); t++) pts.push({ t, v: f(a) });
  return { name, pts };
}).filter(x => x.pts.length > 1);
function float(p, s, q) {
  if (q.measure === 'wbs') return { series: byWbs(p, s, a => s.TF[a.id] ?? 0).map(x => ({ ...x, agg: 'min' })), unit: 'd' };
  return indexed([{ name: 'Activities', pts: floatHistogram(p, s).map((b, i) => ({ t: i, v: b.count, label: b.label })) }]); }
function activities(p, s, q, env) {
  const m = q.measure || 'status', dash = { TF: s.TF, usage: null, tornado: null, ...(env.dash || {}), project: p };
  if (NOT_YET[m]) return { note: NOT_YET[m] };
  if (m === 'wbsload') return { series: byWbs(p, s, () => 1).map(x => ({ ...x, agg: 'sum' })), unit: 'activity-days' }; // DFS-031: activities at work per WBS and day
  if (m === 'progress') { // C41 / C47: per WBS the duration-weighted physical % (analysis/gantt/progress.js) and the % planned by the data date
    const dd = p.dataDate | 0, wbs = [...new Set(p.activities.map(a => a.wbs || '—'))], acts = (w) => p.activities.filter(a => (a.wbs || '—') === w && a.dur > 0 && s.S[a.id] !== undefined);
    const wavg = (w, f) => { const xs = acts(w), d = xs.reduce((t, a) => t + a.dur, 0); return d ? xs.reduce((t, a) => t + a.dur * f(a), 0) / d : 0; };
    const line = (name, f) => ({ name, pts: wbs.map((w, i) => ({ t: i, v: wavg(w, f), label: w })) });
    return indexed([line('Actual %', a => progressPct(a) ?? (a.actFinish != null ? 100 : 0)), line('Planned %', a => 100 * Math.max(0, Math.min(1, (dd - s.S[a.id]) / a.dur)))], '%');
  }
  if (m === 'text') return { series: [], unit: '', text: elementData({ type: 'text', text: String(((q.raw || {}).dash || {}).text || ''), decimals: 0 }, dash).text };
  if (m === 'picture') return { series: [], unit: '', note: 'A picture tile has no values' };
  const type = m === 'duration' || m === 'float' ? 'histogram' : 'diagram', d = elementData({ type, source: m, decimals: 9 }, dash); // decimals 9: unrounded, the renderer rounds
  return d.rows ? indexed([{ name: m, pts: d.rows.map((x, i) => ({ t: i, v: x.value, label: x.label })) }]) : { note: m === 'resources' ? 'No resource usage given' : 'Nothing to show' };
}
function userfield(p, s, q, env) {
  const r = userFieldPanel(p, s, env.uf || computeTable(p, { cpm: s, day0: env.day0 }).values, q.measure || '');
  return r.series ? tag(r, 'sum') : r;
}
function scenario(p) { const r = scenarioTrendPanel(p); return r.series ? indexed(r.series, r.unit) : r; }
const SOURCES = { cost, resource, material, cash, eva, risk, trend, dcma, milestones, float, activities, userfield, scenario, structure: () => ({ note: NOT_YET.structure }) };

// ---------------------------------------------------------------- periods and cumulative
/** one series cut into [t0, t1) buckets (bucketize's day / week / calendar-month edges, or the whole span) and added up */
export function bucketSeries(s, period, cumulative, day0) {
  if (s.point || !s.pts.length) return s;
  const T = (t) => Math.max(0, Math.floor(t)); // a point before day 0 (a Spider file that starts earlier) counts on day 0
  let lo = Infinity, len = 0; for (const q of s.pts) { lo = Math.min(lo, T(q.t)); len = Math.max(len, T(q.t) + 1); }
  const dense = new Array(len).fill(s.agg === 'sum' || s.agg === 'max' ? 0 : null), lowest = (x, y) => (y == null ? x : x == null ? y : Math.min(x, y));
  if (s.agg === 'sum') for (const q of s.pts) dense[T(q.t)] += q.v;
  else if (s.agg === 'max') for (const q of s.pts) dense[T(q.t)] = Math.max(dense[T(q.t)], q.v);
  else if (s.agg === 'min') for (const q of s.pts) dense[T(q.t)] = lowest(dense[T(q.t)], q.v); // a lowest level (float): an empty day stays empty
  else { for (const q of s.pts) dense[T(q.t)] = q.v; for (let t = 1; t < len; t++) if (dense[t] == null) dense[t] = dense[t - 1]; } // a level / curve holds its last value
  const edges = period === 'project' ? [{ t0: lo, t1: len }] : bucketize(dense.map(() => 0), 0, period, day0, 'hours').filter(b => b.t1 > lo);
  let run = 0, prev = 0;
  const pts = edges.map(({ t0, t1 }) => {
    const a = Math.max(t0, lo), part = dense.slice(a, t1);
    let v = s.agg === 'min' ? part.reduce(lowest, null) : s.agg === 'sum' ? part.reduce((x, y) => x + y, 0) : s.agg === 'max' ? part.reduce((x, y) => Math.max(x, y), 0) : part[part.length - 1] ?? 0;
    if (s.agg === 'sum' && cumulative) v = run += v;
    else if (s.agg === 'cum' && !cumulative) { const end = v; v = end - prev; prev = end; }
    return { t: a, v };
  });
  return { ...s, pts };
}

export function evaluateQuery(project, schedule, query, ctx = {}) {
  const nq = normalizeQuery(query);
  if (!nq.ok) return out([], '', nq.error);
  if (!project || !schedule || !schedule.S) return out([], '', 'No schedule calculated yet');
  const q = nq.value, startIso = ctx.startIso || '2024-07-15';
  const env = { ...ctx, startIso, day0: ctx.day0 ?? Date.UTC(+startIso.slice(0, 4), +startIso.slice(5, 7) - 1, +startIso.slice(8, 10)), priced: ctx.priced || null, full: project };
  const notes = [], sc = OWNER_OK.has(q.source) ? scoped(project, q.owner) : { project, note: q.owner && q.owner.id ? 'The owner filter is not applied to ' + q.source + ' yet' : null };
  if (sc.note) notes.push(sc.note);
  // project.ext is untrusted import data: a builder that throws on it gives the tile a visible note, not a broken board
  const run = (sched, qq) => { try { return SOURCES[qq.source](sc.project, sched, qq, env); } catch (e) { return { note: 'Could not evaluate ' + qq.source + ': ' + ((e && e.message) || e) }; } };
  const r = run(schedule, q);
  if (!r.series) return out([], '', [noteOf(r), ...notes].join(' · '));
  if (r.note) notes.unshift(r.note);
  let series = r.series;
  if (!r.indexed) {
    if (q.baseline != null && env.baseline) { // F06 baseline overlay: the same source on the baseline schedule
      const b = run(env.baseline, { ...q, baseline: null, alap: false, withFact: false });
      if (b.series) series = [...series, ...b.series.map(x => ({ ...x, name: 'Baseline · ' + x.name, dash: '4 3' }))];
    } else if (q.baseline != null) notes.push('No baseline schedule given');
    series = series.map(s => bucketSeries(s, q.period, q.cumulative, env.day0));
  }
  const clean = series.map(({ agg, ...s }) => s);
  const res = out(clean, r.unit || '', notes.join(' · ') || undefined);
  if (r.text != null) res.text = r.text;
  if (r.indexed) res.indexed = true; // not on the time axis: a Gantt pane spaces the points evenly
  return res;
}
