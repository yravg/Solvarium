// F43 · Monthly report metrics. Each period = one calendar month, measured on its month-end revision
// against the previous month-end revision (Fuse rules, docs/references/acumen-timecost.md §8):
//   period      = baseline data date → current data date, both inclusive
//   planned     = activities whose baseline (previous month-end) start / finish falls in the period
//   started/finished = the same activities with an actual start / finish in the current file
//   critical    = current TF rounded to whole days ≤ 30, blank TF counts as 0; LOE and WBS summaries left out
//   SPI(t)      = Σ baseline duration ÷ Σ (actual + remaining duration), over normal activities in progress or complete
//                 whose baseline duration is above 0; durations in working days of each activity's own calendar
// TF is in working days on each activity's own calendar (hours per day of that calendar).
import { prep, dayIso, dataDateIso, startIso, finishIso, tfWd, wdDiff, isLOE, isDone, optionsOf, finishActivity } from './rev.js';
import { scheduleOf } from '../quality/schedule.js';
import { buildScorecard } from '../quality/scorecard.js';

export const NEAR = 30;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthLabel = (ym) => MON[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4);

// one row per revision; the last revision of each calendar month is that month's measured revision
export function controlLog(revs0) {
  const revs = revs0.map(prep);
  let prevBl = null, prevOpt;
  return revs.map((r, i) => {
    const dd = dataDateIso(r), ym = dd.slice(0, 7), next = revs[i + 1];
    const o = optionsOf(r), same = i === 0 ? null : o == null || prevOpt == null ? 'not recorded' : JSON.stringify(o) === JSON.stringify(prevOpt);
    const bl = JSON.stringify(r.project.activities.map(a => [a.id, a.blStart, a.blFinish]).filter(x => x[1] != null || x[2] != null));
    const baseline = bl === '[]' ? 'no baseline dates' : i === 0 || prevBl === '[]' ? 'BL set' : bl === prevBl ? 'BL unchanged' : 'BL changed';
    prevBl = bl; prevOpt = o;
    return { i, ym, period: MON[+ym.slice(5, 7) - 1], rev: r.label, file: r.file || r.label, dd, acts: r.project.activities.length, same, baseline, measured: !next || dataDateIso(next).slice(0, 7) !== ym };
  });
}

// month-end revisions, oldest first: [{ ym, label, idx }]
export const periodsOf = (log) => log.filter(x => x.measured).map(x => ({ ym: x.ym, label: monthLabel(x.ym), idx: x.i }));

// actual + remaining working days of a started activity on its own calendar: from its actual start to its actual
// finish (complete) or to the data date (in progress), plus the remaining duration
const span = (r, a) => {
  const dd = r.project.dataDate | 0, done = isDone(a), from = a.actStart | 0, to = done ? a.actFinish : dd;
  const ad = to == null ? 0 : Math.max(0, wdDiff(r, dayIso(r, from), dayIso(r, Math.max(from, to)), a.cal));
  return ad + (done ? 0 : Math.max(0, a.remain || 0));
};
const underway = (a) => a.status === 'Active' || a.status === 'Complete';

// the 18 metrics of `cur` measured against `base` (both prepped revisions)
export function periodMetrics(cur0, base0) {
  const cur = prep(cur0), base = prep(base0);
  const from = dataDateIso(base), to = dataDateIso(cur);
  const inP = (iso) => iso != null && iso >= from && iso <= to;
  const B = base.project.activities.filter(a => !isLOE(a));
  const started = (id) => { const a = cur.byId.get(id); return !!a && a.status && a.status !== 'NotStart'; };
  const finished = (id) => { const a = cur.byId.get(id); return !!a && isDone(a); };
  const ps = B.filter(a => inP(startIso(base, a.id))).map(a => a.id);
  const pf = B.filter(a => inP(finishIso(base, a.id))).map(a => a.id);
  const as = ps.filter(started), af = pf.filter(finished);
  // SPI(t): normal activities in progress or complete in the current file that had a baseline duration above 0
  const pop = cur.project.activities.filter(a => !isLOE(a) && underway(a) && (base.byId.get(a.id) || {}).dur > 0).map(a => a.id);
  const blDur = pop.reduce((s, id) => s + base.byId.get(id).dur, 0), curDur = pop.reduce((s, id) => s + span(cur, cur.byId.get(id)), 0);
  // float population: incomplete non-LOE work in the current file
  const F = cur.project.activities.filter(a => !isLOE(a) && !isDone(a)).map(a => ({ id: a.id, tf: Math.round(tfWd(cur, a.id) ?? 0) }));
  const tf = new Map(F.map(x => [x.id, x.tf]));
  const near = F.filter(x => x.tf <= NEAR), neg = F.filter(x => x.tf < 0), crit0 = F.filter(x => x.tf <= 0);
  const isNear = (id) => tf.has(id) && tf.get(id) <= NEAR;
  const avg = (xs) => (xs.length ? xs.reduce((s, x) => s + x.tf, 0) / xs.length : null);
  const fid = finishActivity(cur), fin = finishIso(cur, fid), finB = base.byId.has(fid) ? finishIso(base, fid) : null;
  let q = null;
  try {
    const s = scheduleOf(cur.project, cur.cpm), sc = buildScorecard(s, { startDate: cur.startDate }), hf = sc.res.rows.find(x => x.no === 6);
    q = { score: sc.score, level: sc.maturity && sc.maturity.code, hf: hf && hf.den ? hf.num / hf.den : null, hfResult: hf && hf.result, hfIds: hf ? hf.ids : [], hard: s.acts.filter(a => a.incomplete && !a.loe && a.hard).map(a => a.id) };
  } catch { q = null; }
  const n = (key, group, label, ids, good) => ({ key, group, label, kind: 'n', v: ids.length, ids, good });
  const ratio = (key, label, num, den) => ({ key, group: 1, label, kind: 'ratio', v: den.length ? num.length / den.length : null, num: num.length, den: den.length, ids: den.filter(id => !num.includes(id)), good: 1 });
  const pct = (key, group, label, ids, of, good) => ({ key, group, label, kind: 'pct', v: of ? ids.length / of : null, ids, good });
  return {
    from, to, cur: cur.label, base: base.label, finishId: fid, spit: { bl: blDur, cur: curDur },
    metrics: [
      n('ps', 1, 'Planned Starts', ps, 0), n('pf', 1, 'Planned Finishes', pf, 0),
      ratio('as', 'Actual Starts vs planned', as, ps), ratio('af', 'Actual Finishes vs planned', af, pf),
      { key: 'spit', group: 1, label: 'SPI(t)', kind: 'x2', v: curDur ? blDur / curDur : null, ids: pop, good: 1 },
      { key: 'avgf', group: 2, label: 'Average Float', kind: 'float', v: avg(F), ids: [], good: 1 },
      { key: 'avgn', group: 2, label: 'Avg Near-Critical Float', kind: 'float', v: avg(near), ids: near.map(x => x.id), good: 1 },
      n('near', 2, `Near-Critical Count (TF ≤ ${NEAR} d)`, near.map(x => x.id), -1),
      pct('pnear', 2, '% Near-Critical', near.map(x => x.id), F.length, -1),
      n('neg', 2, 'Negative Float Count', neg.map(x => x.id), -1),
      pct('pneg', 2, '% Negative Float', neg.map(x => x.id), F.length, -1),
      n('cps', 3, 'Critical Planned Starts', ps.filter(isNear), 0), n('cpf', 3, 'Critical Planned Finishes', pf.filter(isNear), 0),
      n('crit', 3, 'Critical Activities', crit0.map(x => x.id), -1),
      { key: 'fin', group: 3, label: fid + ' forecast finish', kind: 'date', v: fin, dv: finB ? wdDiff(cur, finB, fin) : null, ids: [fid], good: -1 },
      { key: 'score', group: 4, label: 'Score', kind: 'score', v: q ? q.score : null, level: q && q.level, ids: [], good: 1, preview: !q || q.score == null },
      { key: 'hf', group: 4, label: 'High Float % (>44 wd)', kind: 'pct', v: q ? q.hf : null, result: q && q.hfResult, ids: q ? q.hfIds : [], good: -1, preview: !q || q.hf == null },
      { key: 'hard', group: 4, label: 'Hard constraints', kind: 'n', v: q ? q.hard.length : null, ids: q ? q.hard : [], good: -1, preview: !q },
    ],
  };
}

// a whole run: metrics for period k (against the month before, or `baseIdx` override) and for the period before
export function runPeriod(revs0, k, baseIdx) {
  const revs = revs0.map(prep), log = controlLog(revs), P = periodsOf(log);
  if (!P.length) return null;
  const at = k == null || k >= P.length ? P.length - 1 : k;
  const curI = P[at].idx, baseI = baseIdx != null ? baseIdx : at > 0 ? P[at - 1].idx : Math.max(0, curI - 1);
  const thisP = periodMetrics(revs[curI], revs[baseI]);
  const lastP = at > 0 ? periodMetrics(revs[P[at - 1].idx], revs[at > 1 ? P[at - 2].idx : Math.max(0, P[at - 1].idx - 1)]) : null;
  const trends = P.slice(-12).map((p) => {
    const j = P.indexOf(p), m = j === at ? thisP : j === at - 1 && lastP ? lastP : periodMetrics(revs[p.idx], revs[j > 0 ? P[j - 1].idx : Math.max(0, p.idx - 1)]);
    const vals = Object.fromEntries(m.metrics.map(x => [x.key, x.kind === 'date' ? x.dv : x.v]));
    return { ym: p.ym, label: p.label, rev: revs[p.idx].label, spit: vals.spit, neg: vals.neg, score: vals.score, vals };
  });
  return { log, periods: P, at, cur: revs[curI], base: revs[baseI], baseIdx: baseI, this: thisP, last: lastP, trends };
}

// drill-down rows for a metric's ids in the current revision
export const drillRows = (r0, ids) => { const r = prep(r0); return ids.filter(id => r.byId.has(id)).map(id => ({ id, name: r.byId.get(id).name || id, tf: tfWd(r, id), finish: finishIso(r, id) })); };

/** T-38-02 · The dashboard's nine charts (metric key, chart kind), drawn over the most recent 12 periods. */
export const DASHBOARD_CHARTS = [['spit', 'line'], ['neg', 'bar'], ['score', 'line'], ['near', 'bar'], ['avgf', 'line'], ['pnear', 'bar'], ['crit', 'line'], ['ps', 'bar'], ['pf', 'line']];

// workbook sheets (Control_Log, Ribbon_Input, Tables, Dashboard) for writeXlsx
export function workbookSheets(run, fmt) {
  const f = fmt || ((m) => (m.v == null ? '' : m.v));
  const last = new Map((run.last ? run.last.metrics : []).map(m => [m.key, m]));
  const label = new Map(run.this.metrics.map(m => [m.key, m.label]));
  return [
    { name: 'Control_Log', rows: [['Period', 'Revision', 'Schedule file', 'Data date', 'Activities', 'Scheduling options identical', 'Baseline', 'Measured'], ...run.log.map(x => [monthLabel(x.ym), x.rev, x.file, x.dd, x.acts, x.same == null ? 'reference run' : x.same === true ? 'yes' : x.same === false ? 'no' : x.same, x.baseline, x.measured ? 'yes' : ''])] },
    { name: 'Ribbon_Input', rows: [['Group', 'Metric', 'This period', 'Last period', 'Preview'], ...run.this.metrics.map(m => [m.group, m.label, f(m), last.has(m.key) ? f(last.get(m.key)) : '', m.preview ? 'preview' : ''])] },
    { name: 'Tables', rows: [['Metric', 'Activity'], ...run.this.metrics.flatMap(m => m.ids.map(id => [m.label, id]))] },
    // one column per dashboard chart, one row per period (at most 12): the source range of each of the nine charts
    { name: 'Dashboard', rows: [['Period', 'Revision', ...DASHBOARD_CHARTS.map(([k]) => label.get(k) || k)],
      ...run.trends.slice(-12).map(t => [t.label, t.rev, ...DASHBOARD_CHARTS.map(([k]) => (t.vals && t.vals[k] != null ? t.vals[k] : ''))])] },
  ];
}

// T-38-07 · SchedMate's own default monthly workbook template (owner decision 30 Sep 2026: there is no owner
// workbook template, so SchedMate defines the layout). The filler writes the four sheets and places the nine
// Dashboard charts, three per row, under the 12-period table; each chart reads one Dashboard column.
export const MONTHLY_SHEETS = ['Control_Log', 'Ribbon_Input', 'Tables', 'Dashboard'];
export const MONTHLY_TEMPLATE = { id: 'schedmate-monthly', v: 1, sheets: MONTHLY_SHEETS, charts: DASHBOARD_CHARTS, grid: { cols: 3, w: 6, h: 15 } };

// → sheets for writeXlsx; throws an Error with code 'template-missing' (and .missing = sheet names) when the
// template is absent or lacks a sheet, so Export workbook can stop with a message instead of a partial file.
export function fillMonthlyTemplate(tpl, run, fmt) {
  const missing = !tpl ? MONTHLY_SHEETS : MONTHLY_SHEETS.filter(n => !(tpl.sheets || []).includes(n));
  if (missing.length) throw Object.assign(new Error('monthly workbook template missing: ' + missing.join(', ')), { code: 'template-missing', missing });
  const sheets = workbookSheets(run, fmt), dash = sheets[3], last = dash.rows.length, keys = DASHBOARD_CHARTS.map(c => c[0]);
  const { cols, w, h } = tpl.grid || MONTHLY_TEMPLATE.grid;
  dash.charts = (tpl.charts || DASHBOARD_CHARTS).filter(([k]) => keys.includes(k)).map(([k, kind], i) => {
    const c = String.fromCharCode(67 + keys.indexOf(k)), x = (i % cols) * w, y = last + 1 + Math.floor(i / cols) * h;
    return { title: dash.rows[0][2 + keys.indexOf(k)], kind, name: `Dashboard!$${c}$1`, cat: `Dashboard!$A$2:$A$${last}`, val: `Dashboard!$${c}$2:$${c}$${last}`, at: [x, y, x + w, y + h - 1] };
  });
  return sheets;
}

// T-38-06 · Period and control-log storage beside the Projects store: one 'monthly-period' record per month
// (id = 'YYYY-MM', upserted), kept on the version the report runs on and carried into each new version, so the
// newest version holds the whole period history. Record: { id, v: 1, ym, label, at, rev, base, from, to,
//   log: control-log row of the measured revision, values: { metricKey: value } (date metrics: the wd change) }.
export const PERIOD_KIND = 'monthly-period';
export function periodRecord(run, { at = new Date().toISOString() } = {}) {
  const p = run.periods[run.at], row = run.log[p.idx];
  const values = Object.fromEntries(run.this.metrics.map(m => [m.key, m.kind === 'date' ? m.dv : m.v]));
  return { id: p.ym, v: 1, ym: p.ym, label: p.label, at, rev: run.this.cur, base: run.this.base, from: run.this.from, to: run.this.to, log: { ...row }, values };
}
// store = Projects store (sync record calls) → the stored row; throws on a read-only version or full storage
export const savePeriod = (store, cid, rec) => store.saveRecord(cid, PERIOD_KIND, rec, { carry: true });
export const loadPeriods = (store, cid) => store.loadRecords(cid, PERIOD_KIND).sort((a, b) => a.ym.localeCompare(b.ym)); // oldest first
export const getPeriod = (store, cid, ym) => store.loadRecords(cid, PERIOD_KIND).find(r => r.id === ym) || null;
export const deletePeriod = (store, cid, ym) => store.deleteRecord(cid, PERIOD_KIND, ym);
// the stored control log: one row per saved period, oldest first
export const loadControlLog = (store, cid) => loadPeriods(store, cid).map(r => ({ ...r.log, ym: r.ym }));
// T-38-09 · the Monthly screen stores each run it shows: → { n: stored periods } or { err: message }
export function storeRun(store, cid, run, opts) {
  try { savePeriod(store, cid, periodRecord(run, opts)); return { n: loadPeriods(store, cid).length }; } catch (e) { return { err: e.message }; }
}
