import {calendarWeeks,savedStepEnd} from '../analysis/gantt/spiderAxis.ts';
import { materialProfile } from './spiderProfiles.ts';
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
//     versions   [{ label, report, S }] stored versions on this day grid (AD-63 MTA); none = a note, no invented history
//     dash       the custom-page element context (dashboardCompose.js elementData) for the 'activities' counts
//     shown      the plan on screen when it is not the CPM (levelled): C12 Possible x Feasible draws the CPM against it
// Values are unrounded: options.decimals is applied by the renderer. Rows that cannot be evaluated yet return { series: [], note }.
import { solveCPM } from '../engine/engine.js';
import { costPanel, workloadPanel, trendPanel, dailySeries, sumSeries, bucketize } from '../analysis/gantt/resource.ts';
import { sCurve } from '../analysis/timecost/playback.ts';
import { spiderCosts } from './spiderCosts.ts';
import { spiderLoads, savedComparison, savedComparisonSource, sourceSeries } from './spiderLoads.ts';
import { evaPane, actualCostSeries, materialPanel, userFieldPanel, cashFlowPanel, scenarioTrendPanel, probTrendPanel, mcTrendPanel } from '../workspace/logic/ganttPanes.js';
import { materialSeries, normalizeMaterials } from '../workspace/logic/materials.js';
import { makeCtx } from '../workspace/logic/ctx.js';
import { computeTable } from '../workspace/logic/userFields.js';
import { runHealth, dcmaCounts, dcmaCoreFindings, floatHistogram } from '../agent/dcma.js';
import { lastMcRun } from '../workspace/logic/resultsStats.js';
import { progressPct } from '../analysis/gantt/progress.ts';
import { elementData } from '../workspace/logic/dashboardCompose.js';
import { evaColor } from '../util/userPrefs.ts';
import { normalizeQuery } from './describe.js';

const NOTE = {
  'cost not set up (F42)': 'No costs entered (F42)', 'no resources': 'No resources in this project', 'no materials': 'No materials entered (F59)',
  'no funding': 'No financing entered (F64)', 'no monte carlo': 'Run a Monte Carlo first', 'no success probability': 'No success-probability trend stored (F63)',
  'no scenarios': 'No optimistic or pessimistic scenario entered (F60)', 'needs at least two stored revisions': 'Needs at least two stored revisions',
  'no numeric user field': 'No numeric user field (F49)',
};
const NOT_YET = {
  component: 'Cost components are not in this model yet; the total is shown',
  lookahead: 'The look-ahead table comes with the board (DSH step 2)',
  delay: 'Delay analysis needs a delay builder (not built yet)',
  indices: 'The SPI / CPI trend needs stored EVA history (not kept yet)',
  structure: 'The 2D model draws in the Time x Location chart (F72), not on a tile',
};
const OWNER_OK = new Set(['cost', 'eva', 'userfield', 'milestones', 'float', 'activities', 'structure', 'bridge']); // sources whose builders read project.activities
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
  const saved = spiderCosts(p, s, q); if (saved) return saved;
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
  const recorded = spiderLoads(p,q,env.day0);
  if (recorded) return recorded;
  if (q.raw?.resourceSelection && Array.isArray(p.ext?.SPMODES?.loads)) return { series: [], unit: q.measure==='hours'?'h':'' };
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
  const model = normalizeMaterials(p.ext && p.ext.F59); if (!model.materials.length) return { note: 'no materials' };
  const span = Math.max(1, Math.ceil(s.makespan)), ctx = makeCtx(p, s, env.startIso), ids = q.ids || [];
  if (q.measure === 'gantt') { // C11 materials schedule / arrival: per material the days it is used (the plan) against the days it arrives
    const rows = model.materials.filter(m => !ids.length || ids.includes(m.id)).map(m => ({ m, ms: materialSeries(model, ctx, m.id, span) }));
    const win = (a, label) => { const k0 = a.findIndex(v => v > 0); if (k0 < 0) return null; let k1 = a.length - 1; while (a[k1] <= 0) k1--; return { t: k0, v: k1 + 1, label }; };
    const need = rows.map(r => win(r.ms.cons, r.m.name)).filter(Boolean), got = rows.map(r => win(r.ms.sup, r.m.name)).filter(Boolean);
    return need.length || got.length ? indexed([{ name: 'Needed', dash: '4 3', pts: need }, { name: 'Arrival', pts: got }].filter(x => x.pts.length), 'd') : { note: 'no materials' };
  }
  const mats = q.split === 'member' ? model.materials.filter(m => !ids.length || ids.includes(m.id)) : [model.materials.find(m => m.id === ids[0]) || null];
  const series = mats.flatMap(m => {
    const planned = m && sourceSeries(q).length===1 && materialProfile(p,s,q,env.day0,m.code);
    if(planned)return [{name:m.name,agg:'sum',pts:planned}];
    if (!q.measure && !q.cumulative && sourceSeries(q).length === 1 && m) {
      const ms = materialSeries(model,ctx,m.id,span);
      const signed = Number(q.raw.diag?.Style) & 1024;
      return [{name:m.name,agg:'sum',pts:ms.cons.map((v,t)=>({t,v:signed ? ms.sup[t]-v : v-ms.sup[t]}))}];
    }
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
  if (m === 'scatter') return scatter(p, s, env);
  if (m === 'd_dur' || m === 'd_res') return spread(p, m);
  const r = m === 'prob' ? probTrendPanel(p) : m === 'scenarios' ? scenarioTrendPanel(p) : mcTrendPanel(p);
  return r.series ? indexed(r.series, r.unit) : r;
}
function trend(p, s, q, env) { const r = trendPanel(env.revisions || []); return r.series ? indexed(r.series, r.unit) : r; }
function dcma(p, s, q, env) {
  const c = dcmaCounts(dcmaCoreFindings(env.findings || runHealth(p, s))), all = c.pass + c.warn + c.fail, one = (name, v) => ({ name, pts: [{ t: 0, v }] });
  if (q.measure === 'fail') return indexed([one('Fail', c.fail)], 'checks'); // AUTO-DASH D0 KPI: failing checks against the guidance of 0
  return indexed([one('Pass share', all ? (100 * c.pass) / all : 0), one('Pass', c.pass), one('Warn', c.warn), one('Fail', c.fail)], '%');
}
function milestones(p, s, q, env) {
  if (q.measure === 'trend') return mta(p, s, env);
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
  if (q.measure === 'negative') return indexed([{ name: 'Negative float', pts: [{ t: 0, v: p.activities.filter(a => (s.TF[a.id] ?? 0) < 0).length }] }], 'activities'); // AUTO-DASH D0 KPI, vs 0
  return indexed([{ name: 'Activities', pts: floatHistogram(p, s).map((b, i) => ({ t: i, v: b.count, label: b.label })) }]); }
function activities(p, s, q, env) {
  const m = q.measure || 'status', dash = { TF: s.TF, usage: null, tornado: null, ...(env.dash || {}), project: p };
  if (NOT_YET[m]) return { note: NOT_YET[m] };
  if (m === 'location') return timeloc(p, s);
  if (m === 'strip') return strips(p, s);
  if (m === 'gantt') return strip(p, s, q, env);
  if (m === 'compare') { // C12 Possible x Feasible: the CPM (unlimited resources) against the levelled plan on screen, per WBS or chosen activity
    const shown = env.shown && env.shown !== s && env.shown.S ? env.shown : null, rows = stripRows(p, s, q.ids), lv = shown ? stripRows(p, shown, q.ids) : rows;
    if (!rows.length) return { note: 'Nothing to show' };
    const r = indexed([{ name: 'Possible (CPM)', dash: '4 3', pts: rows }, { name: 'Feasible (levelled)', pts: lv }], 'd');
    return shown ? r : { ...r, note: 'No levelled plan on screen; possible and feasible are the same CPM' };
  }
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
// ---------------------------------------------------------------- DFS: the structure forms and the risk scatter / spreads on the open project
const placed = (p, s) => p.activities.filter(a => s.S[a.id] !== undefined && s.F[a.id] !== undefined);
const byStart = (s) => (a, b) => s.S[a.id] - s.S[b.id] || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
/** Gantt strip rows { t: start, v: finish, label }: the chosen activities, else one summary bar per WBS (earliest start to latest finish) */
function stripRows(p, s, ids) {
  const acts = placed(p, s).sort(byStart(s));
  if (ids && ids.length) return acts.filter(a => ids.includes(a.id)).map(a => ({ t: s.S[a.id], v: s.F[a.id], label: a.id + ' ' + (a.name || '') }));
  const m = new Map();
  for (const a of acts) { const k = a.wbs || '—', r = m.get(k); if (r) { r.t = Math.min(r.t, s.S[a.id]); r.v = Math.max(r.v, s.F[a.id]); } else m.set(k, { t: s.S[a.id], v: s.F[a.id], label: k }); }
  return [...m.values()];
}
/** F17 / C34: the current bars, with the baseline bars above them when the query asks for a baseline and one is given */
function strip(p, s, q, env) {
  const rows = stripRows(p, s, q.ids); if (!rows.length) return { note: 'Nothing to show' };
  const cur = { name: 'Current', pts: rows }, b = env.baseline && env.baseline.S && env.baseline.F ? env.baseline : null;
  if (q.baseline == null) return indexed([cur], 'd');
  if (!b) return { ...indexed([cur], 'd'), note: 'No baseline schedule given' };
  return indexed([{ name: 'Baseline', dash: '4 3', pts: stripRows(p, b, q.ids) }, cur], 'd');
}
const LOC = /loc|zone|area|level|floor|block|sector|section|chainage/i;
/** F15 / C18 time x location: y = the activity's location code (a P6 code type named like a location, ext.F16) or else its WBS, locations in
 *  the order work reaches them; one line per crew (the resource the activity books most, 'Activities' without one) through its start and finish */
function timeloc(p, s) {
  const codes = (p.ext && p.ext.F16 && p.ext.F16.codes) || {}, names = new Map((p.resources || []).map(r => [r.id, r.name || r.id]));
  const locOf = (a) => { const c = codes[a.id] || {}, k = Object.keys(c).find(n => LOC.test(n) && c[n] != null && c[n] !== ''); return k ? { loc: String(c[k]), code: true } : { loc: a.wbs || '—', code: false }; };
  const acts = placed(p, s).filter(a => a.dur > 0 && a.kind !== 'LOE').sort(byStart(s));
  if (!acts.length) return { note: 'Nothing to show' };
  const L = acts.map(a => ({ a, ...locOf(a) })), order = [...new Set(L.map(x => x.loc))], crews = new Map();
  for (const { a, loc } of L) {
    const top = Object.entries(a.req || {}).filter(([, u]) => u > 0).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))[0], crew = top ? names.get(top[0]) || top[0] : 'Activities';
    if (!crews.has(crew)) crews.set(crew, []);
    const v = order.indexOf(loc); crews.get(crew).push({ t: s.S[a.id], v, label: loc }, { t: s.F[a.id], v, label: loc });
  }
  const r = indexed([...crews].map(([name, pts]) => ({ name, pts })), 'd');
  return L.some(x => x.code) ? r : { ...r, note: 'No location code in this schedule; the WBS is the location' };
}
/** F16 / C33 network: every placed activity and its logic links, laid out in levels (level = the longest chain of predecessors before it),
 *  rows in start order within a level; critical = total float 0 or less on the schedule given */
const NET_CAP = 200; // AD-70 size cap: a tile cannot show thousands of nodes
function network(p, s, q) {
  const ids = q.ids && q.ids.length ? new Set(q.ids) : null, TF = s.TF || {}, crit = (a) => TF[a.id] != null && TF[a.id] <= 0;
  let acts = placed(p, s).filter(a => !ids || ids.has(a.id)).sort(byStart(s)), capNote;
  if (!acts.length) return { note: 'Nothing to show' };
  if (acts.length > NET_CAP) { // the critical path, then its direct predecessors / successors in start order, up to the cap
    const keep = new Set(acts.filter(crit).map(a => a.id)), near = new Set();
    for (const a of acts) for (const x of a.preds || []) { if (keep.has(a.id)) near.add(x.id); if (keep.has(x.id)) near.add(a.id); }
    capNote = acts.length + ' activities: showing the critical path and its neighbours only';
    acts = [...acts.filter(a => keep.has(a.id)), ...acts.filter(a => !keep.has(a.id) && near.has(a.id))].slice(0, NET_CAP).sort(byStart(s));
  }
  const by = new Map(acts.map(a => [a.id, a])), lvl = new Map(), succ = new Map(acts.map(a => [a.id, []]));
  for (const a of acts) for (const x of a.preds || []) if (by.has(x.id) && x.id !== a.id) succ.get(x.id).push(a.id);
  const level = (id, seen) => { // memoised longest path; a loop (refused by the CPM, but data can hold one) stops at the repeated node
    if (lvl.has(id)) return lvl.get(id); if (seen.has(id)) return 0; seen.add(id);
    let v = 0; for (const x of by.get(id).preds || []) if (by.has(x.id) && x.id !== id) v = Math.max(v, level(x.id, seen) + 1);
    seen.delete(id); lvl.set(id, v); return v;
  };
  const row = new Map();
  const pts = acts.map(a => { const t = level(a.id, new Set()), v = row.get(t) || 0; row.set(t, v + 1); return { t, v, label: a.id, to: succ.get(a.id), crit: crit(a) }; });
  const r = indexed([{ name: 'Activities', pts }]);
  return capNote ? { ...r, note: capNote } : r;
}
function structure(p, s, q, env) {
  const m = q.measure || 'network';
  if (m === 'network') return network(p, s, q);
  if (m === 'hierarchy' || m === 'wbs') return strip(p, s, q, env);
  return { note: NOT_YET.structure };
}
/** a working-day count of the default calendar -> the day grid (the end of that working day); no calendar = the count itself */
const dayOfWd = (p, wd) => { const c = p.calendars && p.calendars[p.defaultCal], w = c && c.workList; if (!w || !w.length) return wd; const k = Math.max(1, Math.ceil(wd)); return (k <= w.length ? w[k - 1] : w[w.length - 1] + (k - w.length)) + 1; };
/** F11 / C31: finish against cost, one dot per stored Monte Carlo run (P50s, F66) and per F60 version when the project has them, else one
 *  dot per activity (its finish day against its planned cost) */
function scatter(p, s, env) {
  const runs = ((p.ext && p.ext.F66 && p.ext.F66.runs) || []).filter(r => r && r.p && r.p[50] != null && r.cost && r.cost[50] != null), series = [];
  if (runs.length) series.push({ name: 'Monte Carlo runs (P50)', point: true, pts: runs.map(r => ({ t: dayOfWd(p, r.p[50]), v: r.cost[50], label: 'seed ' + r.seed })) });
  const sc = scenarioPoints(p);
  if (sc) series.push({ name: 'Scenarios', point: true, pts: sc.map(x => ({ t: dayOfWd(p, x.wd), v: x.cost, label: x.name })) });
  if (series.length) return { series, unit: '' };
  if (!env.priced) return { note: 'cost not set up (F42)' };
  const pts = placed(p, s).sort(byStart(s)).map(a => { const c = env.priced[a.id]; return c ? { t: s.F[a.id], v: (c.td || 0) + (c.fixed || 0), label: a.id } : null; }).filter(x => x && x.v > 0);
  return pts.length ? { series: [{ name: 'Activities', point: true, pts }], unit: '' } : { note: 'cost not set up (F42)' };
}
/** C30: activities by duration (the custom page's duration histogram, 5-day bins) or by the resource units they book */
function spread(p, m) {
  if (m === 'd_dur') { const d = elementData({ type: 'histogram', source: 'duration', decimals: 9 }, { project: p }); return d.rows && p.activities.length ? indexed([{ name: 'Activities by duration (d)', pts: d.rows.map((x, i) => ({ t: i, v: x.value, label: x.label })) }]) : { note: 'Nothing to show' }; }
  const u = p.activities.map(a => Object.values(a.req || {}).reduce((t, x) => t + (+x > 0 ? +x : 0), 0)).filter(x => x > 0);
  if (!u.length) return { note: 'no resources' };
  const hi = Math.ceil(Math.max(...u)), n = Array.from({ length: hi }, () => 0); for (const x of u) n[Math.max(0, Math.ceil(x) - 1)]++;
  return indexed([{ name: 'Activities by resource units booked', pts: n.map((v, i) => ({ t: i, v, label: String(i + 1) })) }]);
}
/** the three F60 versions through the engine, as the SP-trend pane computes them (its raw values), or null without optimistic / pessimistic data */
function scenarioPoints(p) {
  const r = scenarioTrendPanel(p); if (!r.series) return null;
  return r.series[0].pts.map((x, i) => ({ name: x.label, wd: x.raw, cost: r.series[1].pts[i].raw }));
}
/** C42 scenario comparison: the finish (working days) and the cost of each F60 version, as ranked bars */
function scenario(p) {
  const v = scenarioPoints(p); if (!v) return { note: 'no scenarios' };
  return indexed([{ name: 'Finish (working days)', pts: v.map((x, i) => ({ t: i, v: x.wd, label: x.name })) }, { name: 'Cost', pts: v.map((x, i) => ({ t: i, v: x.cost, label: x.name })) }], 'wd');
}
// ---------------------------------------------------------------- AUTO-DASH AD-60..63: bridges, register stages, status strip, MTA
const at = (pts, t) => { let v = null; for (const x of pts || []) if (x.t <= t) v = x.v; return v; };
const step = (label, v) => ({ label, v }), total = (label, v) => ({ label, v, total: true });
const bridgeOut = (rows, unit) => indexed([{ name: 'Bridge', pts: rows.map((r, t) => ({ t, ...r })) }], unit);
/** AD-60 waterfall steps. finish: baseline finish (0) -> the change of each WBS's critical activities -> forecast, in days from the baseline
 *  finish (a residual "Logic and other" step keeps the sum exact); cost: BAC -> AC - EV at the data date -> EAC = BAC + AC - EV; cash: funding, expense, balance */
function bridge(p, s, q, env) {
  const m = q.measure || 'finish';
  if (m === 'finish') {
    const b = env.baseline; if (!b || !b.F) return { note: 'No baseline schedule given' };
    const end = (F) => Math.max(0, ...Object.values(F).filter(Number.isFinite)), moved = s.makespan - end(b.F), by = new Map();
    for (const a of placed(p, s)) if ((s.TF || {})[a.id] <= 0) {
      const d = (s.F[a.id] - s.S[a.id]) - (b.F[a.id] != null && b.S[a.id] != null ? b.F[a.id] - b.S[a.id] : 0), k = a.wbs || '—';
      if (d) by.set(k, (by.get(k) || 0) + d);
    }
    const rows = [...by].map(([k, v]) => step(k, v)), rest = moved - rows.reduce((t, r) => t + r.v, 0);
    if (Math.abs(rest) > 1e-9) rows.push(step('Logic and other', rest));
    return bridgeOut([total('Baseline finish', 0), ...rows, total('Forecast finish', moved)], 'd');
  }
  if (m === 'cost') {
    const r = evaPane(p, s, env.priced, { startIso: env.startIso, day0: env.day0 }); if (!r.series) return r;
    const dd = p.dataDate | 0, of = (n) => at((r.series.find(x => x.name === n) || {}).pts, dd), ac = of('AC'), ev = of('EV') || 0;
    if (ac == null) return { note: 'No actual cost entered (F34)' };
    const bac = Object.values(env.priced).reduce((t, c) => t + (c.td || 0) + (c.fixed || 0), 0);
    return bridgeOut([total('Budget (BAC)', bac), step('Overrun to date (AC − EV)', ac - ev), total('Forecast (EAC)', bac + ac - ev)], '');
  }
  const r = cashFlowPanel(p, s, env.priced, env.startIso); if (!r.series) return r;
  const last = (n) => { const x = r.series.find(y => y.name === n); return x && x.pts.length ? x.pts[x.pts.length - 1].v : 0; };
  return bridgeOut([step('Funding', last('Funding')), step('Expense', -Math.abs(last('Expense'))), total('Balance', last('Funding') - Math.abs(last('Expense')))], '');
}
const AGE = 14; // AD-61: the age the stage bar counts as late, in days at the data date
/** AD-61 the register (project.ext.REG = { stages?, items: [{ kind, stage, opened }] }, untrusted import data): items per stage, and how many
 *  of them are older than AGE days at the data date. measure = one kind (RFI, Submittal, Permit, NCR). */
function register(p, s, q) {
  const reg = (p.ext && p.ext.REG) || {}, txt = (x) => (typeof x === 'string' && x.trim() ? x.trim().slice(0, 64) : null);
  const items = (Array.isArray(reg.items) ? reg.items : []).filter(x => x && txt(x.stage) && Number.isFinite(x.opened) && (!q.measure || txt(x.kind) === q.measure));
  if (!items.length) return { note: 'No register with stages (RFIs, submittals, permits) in this project' };
  const stages = [...new Set([...(Array.isArray(reg.stages) ? reg.stages.map(txt).filter(Boolean) : []), ...items.map(x => txt(x.stage))])], dd = p.dataDate | 0;
  return indexed([{ name: 'Items', pts: stages.map((label, t) => { const xs = items.filter(x => txt(x.stage) === label); return { t, v: xs.length, label, over: xs.filter(x => dd - x.opened > AGE).length }; }) }]);
}
/** AD-62: per WBS the share (%) of activities done / in progress / not started */
function strips(p, s) {
  const acts = placed(p, s).filter(a => a.kind !== 'LOE'); if (!acts.length) return { note: 'Nothing to show' };
  const of = (a) => (a.status === 'Complete' || a.actFinish != null ? 0 : a.status === 'Active' || a.actStart != null || (progressPct(a) || 0) > 0 ? 1 : 2);
  const wbs = [...new Set(acts.sort(byStart(s)).map(a => a.wbs || '—'))], n = wbs.map(w => [0, 0, 0]);
  for (const a of acts) n[wbs.indexOf(a.wbs || '—')][of(a)]++;
  return indexed(['Done', 'In progress', 'Not started'].map((name, k) => ({ name, pts: wbs.map((label, i) => ({ t: i, v: (100 * n[i][k]) / (n[i][0] + n[i][1] + n[i][2]), label })) })), '%');
}
const MTA_CAP = 8; // a tile reads up to 8 milestone lines: the ones that moved most
/** AD-63: per milestone its forecast in each stored version (env.versions [{ label, report, S }], days on this grid), the current plan last */
function mta(p, s, env) {
  const vs = (env.versions || []).filter(v => v && v.S); if (vs.length < 2) return { note: 'needs at least two stored revisions' };
  const ms = placed(p, s).filter(a => a.dur === 0).sort(byStart(s)), now = { label: 'Now', report: p.dataDate | 0, S: s.S };
  const lines = ms.map(a => ({ name: a.name || a.id, pts: [...vs, now].filter(v => v.S[a.id] != null).map(v => ({ t: v.report, v: v.S[a.id], label: v.label })) })).filter(x => x.pts.length > 1);
  if (!lines.length) return { note: 'No milestone in two stored versions' };
  const span = (x) => Math.max(...x.pts.map(q => q.v)) - Math.min(...x.pts.map(q => q.v)), keep = new Set(lines.slice().sort((x, y) => span(y) - span(x)).slice(0, MTA_CAP));
  return indexed(lines.filter(x => keep.has(x)), 'd');
}
const SOURCES = { cost, resource, material, cash, eva, risk, trend, dcma, milestones, float, activities, userfield, scenario, structure, bridge, register };

// ---------------------------------------------------------------- periods and cumulative
/** one series cut into [t0, t1) buckets (bucketize's day / week / calendar-month edges, or the whole span) and added up */
export function bucketSeries(s, period, cumulative, day0, saved = false) {
  if (s.point || !s.pts.length) return s;
  const T = (t) => Math.max(0, Math.floor(t)); // a point before day 0 (a Spider file that starts earlier) counts on day 0
  let lo = Infinity, len = 0; for (const q of s.pts) { lo = Math.min(lo, T(q.t)); len = Math.max(len, T(q.t) + 1); }
  const dense = new Array(len).fill(s.agg === 'sum' || s.agg === 'max' ? 0 : null), lowest = (x, y) => (y == null ? x : x == null ? y : Math.min(x, y));
  if (s.agg === 'sum') for (const q of s.pts) dense[T(q.t)] += q.v;
  else if (s.agg === 'max') for (const q of s.pts) dense[T(q.t)] = Math.max(dense[T(q.t)], q.v);
  else if (s.agg === 'min') for (const q of s.pts) dense[T(q.t)] = lowest(dense[T(q.t)], q.v); // a lowest level (float): an empty day stays empty
  else { for (const q of s.pts) dense[T(q.t)] = q.v; for (let t = 1; t < len; t++) if (dense[t] == null) dense[t] = dense[t - 1]; } // a level / curve holds its last value
  const edges = period === 'project' ? [{ t0: lo, t1: len }] : (saved && period==='week' ? calendarWeeks(day0,len) : bucketize(dense.map(() => 0), 0, period, day0, 'hours')).filter(b => b.t1 > lo);
  let run = 0, prev = 0;
  const pts = edges.map(({ t0, t1 }) => {
    const a = Math.max(t0, lo), part = dense.slice(a, t1);
    let v = s.agg === 'min' ? part.reduce(lowest, null) : s.agg === 'sum' ? part.reduce((x, y) => x + y, 0) : s.agg === 'max' ? part.reduce((x, y) => Math.max(x, y), 0) : part[part.length - 1] ?? 0;
    if (s.agg === 'sum' && cumulative) v = run += v;
    else if (s.agg === 'cum' && !cumulative) { const end = v; v = end - prev; prev = end; }
    return { t: s.alignPeriods ? t0 : a, v };
  });
  return { ...s, pts };
}

export function evaluateQuery(project, schedule, query, ctx = {}) {
  const nq = normalizeQuery(query);
  if (!nq.ok) return out([], '', nq.error);
  if (!project || !schedule || !schedule.S) return out([], '', 'No schedule calculated yet');
  const q = nq.value, startIso = ctx.startIso || '2024-07-15';
  const env = { ...ctx, startIso, day0: ctx.day0 ?? Date.UTC(+startIso.slice(0, 4), +startIso.slice(5, 7) - 1, +startIso.slice(8, 10)), priced: ctx.priced || null, full: project };
  const rebucketComparison=()=>{
    const comparisonSource=savedComparisonSource(project,q);
    if(!comparisonSource)return undefined;
    const {series,day0,offset}=comparisonSource;
    const bucketed=bucketSeries(series,q.period,q.cumulative,day0,true);
    return {name:bucketed.name,color:bucketed.color,pts:bucketed.pts.map(pt=>({...pt,t:pt.t+offset}))};
  };
  const comparison = savedComparison(project,q) || rebucketComparison();
  const comparisonCurve = () => {
    const style=sourceSeries(q,true)[0];
    return { ...comparison, name:style?.name || 'Baseline · ' + comparison.name, color:style?.color || comparison.color, dash:style ? undefined : '4 3' };
  };
  if(q.raw?.comparisonOnly===true && !comparison)return out([], '', 'No baseline schedule given');
  const nativeScope = q.raw?.series && (q.source === 'material' || (q.source === 'resource' && project.ext?.SPMODES?.loads));
  const notes = [], sc = OWNER_OK.has(q.source) || nativeScope ? scoped(project, q.owner) : { project, note: q.owner && q.owner.id ? 'The owner filter is not applied to ' + q.source + ' yet' : null };
  if(q.owner?.type==='phase' && Array.isArray(q.raw?.members)) {
    const members = new Set(q.raw.members);
    sc.project = {...project,activities:project.activities.filter(a=>members.has(a.id))};
  }
  if(q.source==='resource' && q.owner?.type==='obs' && Array.isArray(q.raw?.resourceMembers) && Array.isArray(project.ext?.SPMODES?.loads)){
    const ids=new Set(q.raw.resourceMembers);
    const loads=project.ext.SPMODES.loads.filter(row=>ids.has(row.ResCode));
    sc.project={...project,resources:(project.resources||[]).filter(r=>ids.has(r.id)||ids.has(r.code)),ext:{...project.ext,SPMODES:{...project.ext.SPMODES,loads}}};
    sc.note=null;
  }
  if (sc.note) notes.push(sc.note);
  // project.ext is untrusted import data: a builder that throws on it gives the tile a visible note, not a broken board
  const run = (sched, qq) => { try { return SOURCES[qq.source](sc.project, sched, qq, env); } catch (e) { return { note: 'Could not evaluate ' + qq.source + ': ' + ((e && e.message) || e) }; } };
  const r = q.raw?.comparisonOnly===true
    ? {series:[comparisonCurve()],unit:q.measure==='hours'?'h':''}
    : run(schedule, q);
  if (!r.series) return out([], '', [noteOf(r), ...notes].join(' · '));
  if (r.note) notes.unshift(r.note);
  let series = r.series;
  const saved = sourceSeries(q);
  if (!q.raw?.comparisonOnly && saved.length && saved.length === series.length && ['material','cost'].includes(q.source)) {
    series = series.map((s,i)=>({...s,name:saved[i].name || s.name,color:saved[i].color || s.color}));
  }
  if (!r.indexed && !q.raw?.comparisonOnly) ctx.capturePeriodSource?.(series[0],env.day0);
  if (!r.indexed && !q.raw?.comparisonOnly) {
    if (q.baseline != null && env.baseline) { // F06 baseline overlay: the same source on the baseline schedule
      const b = run(env.baseline, { ...q, baseline: null, alap: false, withFact: false });
      if (b.series) series = [...series, ...b.series.map(x => ({ ...x, name: 'Baseline · ' + x.name, dash: '4 3' }))];
    } else if (q.baseline != null && !comparison) notes.push('No baseline schedule given');
    series = series.map(s => bucketSeries(s, q.period, q.cumulative, env.day0, !!q.raw?.diag));
    if (q.baseline && !env.baseline && comparison) {
      series.push(comparisonCurve());
    }
  }
  const clean = series.map(({ agg, alignPeriods, ...s }) => s);
  if (q.raw?.stepped === true) for (const s of clean) {
    const last=s.pts.at(-1);
    s.pts = s.pts.flatMap((pt,i,pts)=>i ? [{t:pt.t,v:pts[i-1].v},pt] : [pt]);
    if(q.raw.diag && last && !s.point){
      const end=savedStepEnd(env.day0,last.t,q.period);
      if(end>last.t)s.pts.push({t:end,v:last.v});
    }
  }
  const res = out(clean, r.unit || '', notes.join(' · ') || undefined);
  if (ctx.includePeriodSeries && q.raw?.stepped === true) res.periodSeries=series.map(({agg,alignPeriods,...s})=>s);
  if (r.text != null) res.text = r.text;
  if (r.explicitAccrual) res.explicitAccrual = true;
  if (r.indexed) res.indexed = true; // not on the time axis: a Gantt pane spaces the points evenly
  return res;
}
