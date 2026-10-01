// F43 · Monthly report metrics (US-PMR01, forensic method MIP 3.3). Each period = one calendar month, measured on its
// month-end revision against the previous month-end revision. Fuse rules decoded from the PMR workbook
// (docs/references/acumen-timecost.md §8, PRD US-PMR01):
//   population  = activities present in the CURRENT file; LOE and WBS summaries are left out
//   period      = baseline data date → current data date, both inclusive
//   planned     = baseline start (actual start if the baseline file had one, else early start) / baseline finish in the
//                 period; starts leave out finish milestones, finishes leave out start milestones
//   started / finished = the same activities with an actual start / finish in the current file
//   critical    = 'Float Criticality' on the CURRENT total float rounded to whole days ≤ 30; a blank TF (completed
//                 activities) counts as 0 and so is critical
//   near-critical / average float / negative float = current TF rounded, LOE / WBS and completed work left out
//   SPI(t)      = Σ baseline duration ÷ Σ (actual + remaining duration), over normal activities in progress or complete
//                 whose baseline duration is above 0; durations in working days of each activity's own calendar.
//                 (Monthly PMR definition. The Trend screen's SPI(t) is the earned-schedule ES ÷ AT, a different measure.)
// TF is in working days on each activity's own calendar (hours per day of that calendar).
import { prep, dayIso, dataDateIso, startIso, finishIso, tfWd, wdDiff, isLOE, isDone, optionsOf, optionsEqual, finishActivity, mileKind, addDaysIso, daysBetweenIso, SPIT_PMR } from './rev.js';
import { scheduleOf } from '../quality/schedule.js';
import { buildScorecard } from '../quality/scorecard.js';

export const NEAR = 30;
export const MIP_MONTHLY = 'MIP 3.3';
export { SPIT_PMR };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthLabel = (ym) => MON[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4);
const prevYm = (ym) => { const y = +ym.slice(0, 4), m = +ym.slice(5, 7); return m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0'); };
const monthEnd = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).toISOString().slice(0, 10);

// Baseline status of a period (control log). The baseline of a period is the previous month-end update.
//   Confirmed = the baseline's data date IS the data date of the previous calendar month's measured update
//   Probable  = not that update, but close: its data date is within PROBABLE_DAYS of the previous month's last day
//               (Fuse 'BaselineStatusDate' 2023-12-29 for a December update), or the previous calendar month has no
//               update and the baseline is the latest earlier measured one
//   Unknown   = no baseline, a baseline inside the current month or later, or anything further away
// periods = [{ ym, dd }] measured updates, oldest first.
export const PROBABLE_DAYS = 7;
export function baselineStatus(baseDd, curYm, periods) {
  if (!baseDd || baseDd.slice(0, 7) >= curYm) return 'Unknown';
  const earlier = periods.filter(p => p.ym < curYm), prev = earlier.find(p => p.ym === prevYm(curYm));
  if (prev && prev.dd === baseDd) return 'Confirmed';
  if (Math.abs(daysBetweenIso(baseDd, monthEnd(prevYm(curYm)))) <= PROBABLE_DAYS) return 'Probable';
  if (!prev && earlier.length && earlier[earlier.length - 1].dd === baseDd) return 'Probable';
  return 'Unknown';
}

// one row per revision; the last revision of each calendar month is that month's measured revision.
// Each row also names its baseline file + data date (the previous month-end update) and the baseline status.
export function controlLog(revs0) {
  const revs = revs0.map(prep);
  const dds = revs.map(dataDateIso), yms = dds.map(d => d.slice(0, 7));
  const meas = revs.map((_, i) => !revs[i + 1] || yms[i + 1] !== yms[i]);
  const periods = revs.map((_, i) => i).filter(i => meas[i]).map(i => ({ ym: yms[i], dd: dds[i], idx: i }));
  let prevBl = null;
  return revs.map((r, i) => {
    const dd = dds[i], ym = yms[i];
    const earlier = periods.filter(p => p.ym < ym), bIdx = earlier.length ? (earlier.find(p => p.ym === prevYm(ym)) || earlier[earlier.length - 1]).idx : null;
    const b = bIdx == null ? null : revs[bIdx], ref = b || (i > 0 ? revs[i - 1] : null);
    const o = optionsOf(r), oRef = ref && optionsOf(ref);
    const same = ref == null ? null : o == null || oRef == null ? 'not recorded' : optionsEqual(o, oRef);
    const bl = JSON.stringify(r.project.activities.map(a => [a.id, a.blStart, a.blFinish]).filter(x => x[1] != null || x[2] != null));
    const baseline = bl === '[]' ? 'no baseline dates' : i === 0 || prevBl === '[]' ? 'BL set' : bl === prevBl ? 'BL unchanged' : 'BL changed';
    prevBl = bl;
    return { i, ym, period: MON[+ym.slice(5, 7) - 1], rev: r.label, file: r.file || r.label, dd, acts: r.project.activities.length, same, baseline,
      blRev: b ? b.label : null, blFile: b ? b.file || b.label : null, blDd: b ? dds[bIdx] : null, blStatus: baselineStatus(b ? dds[bIdx] : null, ym, periods), measured: meas[i] };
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

// The ribbon of `cur` measured against `base` (both prepped revisions): 18 primary metrics in the PMR script's order,
// the two secondary ones (% near-critical, % negative float) and four context tiles the screen and agent also read.
// Each metric: { key, group, tier: 'primary' | 'secondary' | 'context', label, kind, v, ids, good }.
export const PRIMARY_KEYS = ['ps', 'pss', 'psn', 'pf', 'pff', 'pfn', 'spit', 'avgf', 'cps', 'cpss', 'cpsn', 'cpf', 'cpff', 'cpfn', 'avgn', 'near', 'neg', 'score'];
export function periodMetrics(cur0, base0) {
  const cur = prep(cur0), base = prep(base0);
  const from = dataDateIso(base), to = dataDateIso(cur);
  const inP = (iso) => iso != null && iso >= from && iso <= to;
  const started = (a) => a.actStart != null || (!!a.status && a.status !== 'NotStart');
  // baseline start: the actual start when the baseline file had one, else its early start; baseline finish: its finish
  const blStart = (id) => { const b = base.byId.get(id); return b.actStart != null ? dayIso(base, b.actStart) : startIso(base, id); };
  const pop = cur.project.activities.filter(a => !isLOE(a) && base.byId.has(a.id));
  const ps = pop.filter(a => mileKind(a) !== 'finish' && inP(blStart(a.id)));
  const pf = pop.filter(a => mileKind(a) !== 'start' && inP(finishIso(base, a.id)));
  // critical subset: current TF rounded to whole days; a blank TF (completed work) is 0 and so counts as critical
  const critTf = (a) => { const t = tfWd(cur, a.id); return t == null ? 0 : Math.round(t); };
  const isCrit = (a) => critTf(a) <= NEAR;
  const split = (xs, done) => [xs.filter(done), xs.filter(a => !done(a))];
  const [pss, psn] = split(ps, started), [pff, pfn] = split(pf, isDone);
  const cps = ps.filter(isCrit), cpf = pf.filter(isCrit);
  const [cpss, cpsn] = split(cps, started), [cpff, cpfn] = split(cpf, isDone);
  // SPI(t): normal activities in progress or complete in the current file that had a baseline duration above 0
  const under = cur.project.activities.filter(a => !isLOE(a) && underway(a) && (base.byId.get(a.id) || {}).dur > 0).map(a => a.id);
  const blDur = under.reduce((sum, id) => sum + base.byId.get(id).dur, 0), curDur = under.reduce((sum, id) => sum + span(cur, cur.byId.get(id)), 0);
  // float population: incomplete non-LOE work in the current file
  const F = cur.project.activities.filter(a => !isLOE(a) && !isDone(a)).map(a => ({ id: a.id, tf: Math.round(tfWd(cur, a.id) ?? 0) }));
  const near = F.filter(x => x.tf <= NEAR), neg = F.filter(x => x.tf < 0), crit0 = F.filter(x => x.tf <= 0);
  const avg = (xs) => (xs.length ? xs.reduce((sum, x) => sum + x.tf, 0) / xs.length : null);
  const fid = finishActivity(cur), fin = finishIso(cur, fid), finB = base.byId.has(fid) ? finishIso(base, fid) : null;
  let q = null;
  try {
    const s = scheduleOf(cur.project, cur.cpm), sc = buildScorecard(s, { startDate: cur.startDate }), hf = sc.res.rows.find(x => x.no === 6);
    q = { score: sc.score, level: sc.maturity && sc.maturity.code, hf: hf && hf.den ? hf.num / hf.den : null, hfResult: hf && hf.result, hfIds: hf ? hf.ids : [], hard: s.acts.filter(a => a.incomplete && !a.loe && a.hard).map(a => a.id) };
  } catch { q = null; }
  const id = (xs) => xs.map(x => x.id);
  const n = (key, group, label, ids, good, tier = 'primary') => ({ key, group, tier, label, kind: 'n', v: ids.length, ids, good });
  const pct = (key, group, label, ids, of, good, tier = 'secondary') => ({ key, group, tier, label, kind: 'pct', v: of ? ids.length / of : null, ids, good });
  const metrics = [
    n('ps', 1, 'Planned Starts', id(ps), 0), n('pss', 1, 'Planned Starts · started', id(pss), 1), n('psn', 1, 'Planned Starts · not started', id(psn), -1),
    n('pf', 1, 'Planned Finishes', id(pf), 0), n('pff', 1, 'Planned Finishes · finished', id(pff), 1), n('pfn', 1, 'Planned Finishes · not finished', id(pfn), -1),
    { key: 'spit', group: 1, tier: 'primary', label: 'SPI(t)', def: SPIT_PMR, kind: 'x2', v: curDur ? blDur / curDur : null, ids: under, good: 1 },
    { key: 'avgf', group: 2, tier: 'primary', label: 'Average Float', kind: 'float', v: avg(F), ids: [], good: 1 },
    n('cps', 3, 'Critical Planned Starts', id(cps), 0), n('cpss', 3, 'Critical Planned Starts · started', id(cpss), 1), n('cpsn', 3, 'Critical Planned Starts · not started', id(cpsn), -1),
    n('cpf', 3, 'Critical Planned Finishes', id(cpf), 0), n('cpff', 3, 'Critical Planned Finishes · finished', id(cpff), 1), n('cpfn', 3, 'Critical Planned Finishes · not finished', id(cpfn), -1),
    { key: 'avgn', group: 2, tier: 'primary', label: 'Average Near-Critical Float', kind: 'float', v: avg(near), ids: id(near), good: 1 },
    n('near', 2, `Near-Critical Count (TF ≤ ${NEAR} d)`, id(near), -1), n('neg', 2, 'Negative Float Count', id(neg), -1),
    { key: 'score', group: 4, tier: 'primary', label: 'Score', kind: 'score', v: q ? q.score : null, level: q && q.level, ids: [], good: 1, preview: !q || q.score == null },
    pct('pnear', 2, '% Near-Critical', id(near), F.length, -1), pct('pneg', 2, '% Negative Float', id(neg), F.length, -1),
    n('crit', 3, 'Critical Activities', id(crit0), -1, 'context'),
    { key: 'fin', group: 3, tier: 'context', label: fid + ' forecast finish', kind: 'date', v: fin, dv: finB ? wdDiff(cur, finB, fin) : null, ids: [fid], good: -1 },
    { key: 'hf', group: 4, tier: 'context', label: 'High Float % (>44 wd)', kind: 'pct', v: q ? q.hf : null, result: q && q.hfResult, ids: q ? q.hfIds : [], good: -1, preview: !q || q.hf == null },
    n('hard', 4, 'Hard constraints', q ? q.hard : [], -1, 'context'),
  ];
  if (!q) metrics[metrics.length - 1] = { ...metrics[metrics.length - 1], v: null, preview: true };
  return { from, to, cur: cur.label, base: base.label, mip: MIP_MONTHLY, finishId: fid, spit: { bl: blDur, cur: curDur }, metrics };
}

// a whole run: metrics for period k (against the month before, or `baseIdx` override) and for the period before
export function runPeriod(revs0, k, baseIdx) {
  const revs = revs0.map(prep), log = controlLog(revs), P = periodsOf(log);
  if (!P.length) return null;
  const at = k == null || k >= P.length ? P.length - 1 : k;
  const curI = P[at].idx, baseI = baseIdx != null ? baseIdx : at > 0 ? P[at - 1].idx : Math.max(0, curI - 1);
  const thisP = periodMetrics(revs[curI], revs[baseI]);
  // control log facts about the baseline actually used (an override can differ from the default previous month-end)
  const mp = P.map(p => ({ ym: p.ym, dd: log[p.idx].dd }));
  thisP.blStatus = baselineStatus(log[baseI].dd, P[at].ym, mp);
  thisP.blDd = log[baseI].dd; thisP.blFile = revs[baseI].file || revs[baseI].label;
  thisP.optionsIdentical = log[curI].same;
  const lastP = at > 0 ? periodMetrics(revs[P[at - 1].idx], revs[at > 1 ? P[at - 2].idx : Math.max(0, P[at - 1].idx - 1)]) : null;
  const trends = P.slice(-12).map((p) => {
    const j = P.indexOf(p), m = j === at ? thisP : j === at - 1 && lastP ? lastP : periodMetrics(revs[p.idx], revs[j > 0 ? P[j - 1].idx : Math.max(0, p.idx - 1)]);
    const vals = Object.fromEntries(m.metrics.map(x => [x.key, x.kind === 'date' ? x.dv : x.v]));
    return { ym: p.ym, label: p.label, rev: revs[p.idx].label, spit: vals.spit, neg: vals.neg, score: vals.score, vals };
  });
  return { mip: MIP_MONTHLY, log, periods: P, at, cur: revs[curI], base: revs[baseI], baseIdx: baseI, this: thisP, last: lastP, trends };
}

// drill-down rows for a metric's ids in the current revision
export const drillRows = (r0, ids) => { const r = prep(r0); return ids.filter(id => r.byId.has(id)).map(id => ({ id, name: r.byId.get(id).name || id, tf: tfWd(r, id), finish: finishIso(r, id) })); };

/** T-38-02 · The dashboard's nine charts (metric key, chart kind), drawn over the most recent 12 periods. */
export const DASHBOARD_CHARTS = [['spit', 'line'], ['neg', 'bar'], ['score', 'line'], ['near', 'bar'], ['avgf', 'line'], ['pnear', 'bar'], ['crit', 'line'], ['ps', 'bar'], ['pf', 'line']];

// workbook sheets (Control_Log, Ribbon_Input, Fuse_Tables, Dashboard) for writeXlsx, the layout of the PMR slide-metrics
// workbook. Control_Log: one row per update with its baseline file and data date, the baseline status
// (Confirmed / Probable / Unknown, see baselineStatus) and whether the scheduling options match the baseline's.
export function workbookSheets(run, fmt) {
  const f = fmt || ((m) => (m.v == null ? '' : m.v));
  const last = new Map((run.last ? run.last.metrics : []).map(m => [m.key, m]));
  const label = new Map(run.this.metrics.map(m => [m.key, m.label]));
  const same = (x) => (x.same == null ? 'reference run' : x.same === true ? 'yes' : x.same === false ? 'no' : x.same);
  return [
    { name: 'Control_Log', rows: [['Period', 'Revision', 'Schedule file', 'Data date', 'Baseline file', 'Baseline data date', 'Baseline status', 'Activities', 'Scheduling options identical', 'Baseline dates', 'Measured'],
      ...run.log.map(x => [monthLabel(x.ym), x.rev, x.file, x.dd, x.blFile || '', x.blDd || '', x.blStatus || 'Unknown', x.acts, same(x), x.baseline, x.measured ? 'yes' : ''])] },
    { name: 'Ribbon_Input', rows: [['Group', 'Metric', 'This period', 'Last period', 'Tier', 'Preview', 'Method'], ...run.this.metrics.map(m => [m.group, m.label, f(m), last.has(m.key) ? f(last.get(m.key)) : '', m.tier || '', m.preview ? 'preview' : '', MIP_MONTHLY])] },
    { name: 'Fuse_Tables', rows: [['Metric', 'Activity'], ...run.this.metrics.flatMap(m => m.ids.map(id => [m.label, id]))] },
    // one column per dashboard chart, one row per period (at most 12): the source range of each of the nine charts
    { name: 'Dashboard', rows: [['Period', 'Revision', ...DASHBOARD_CHARTS.map(([k]) => label.get(k) || k)],
      ...run.trends.slice(-12).map(t => [t.label, t.rev, ...DASHBOARD_CHARTS.map(([k]) => (t.vals && t.vals[k] != null ? t.vals[k] : ''))])] },
  ];
}

// T-38-07 · SchedMate's own default monthly workbook template (owner decision 30 Sep 2026: there is no owner
// workbook template, so SchedMate defines the layout). The filler writes the four sheets and places the nine
// Dashboard charts, three per row, under the 12-period table; each chart reads one Dashboard column.
export const MONTHLY_SHEETS = ['Control_Log', 'Ribbon_Input', 'Fuse_Tables', 'Dashboard'];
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
// newest version holds the whole period history. Record: { id, v: 1, ym, label, at, mip, rev, base, from, to,
//   log: control-log row of the measured revision (with baseline file, data date and status), values: { metricKey: value } (date metrics: the wd change) }.
export const PERIOD_KIND = 'monthly-period';
export function periodRecord(run, { at = new Date().toISOString() } = {}) {
  const p = run.periods[run.at], row = run.log[p.idx];
  const values = Object.fromEntries(run.this.metrics.map(m => [m.key, m.kind === 'date' ? m.dv : m.v]));
  // the log row names the baseline this run actually used (an override can differ from the default previous month-end)
  const T = run.this;
  return { id: p.ym, v: 1, ym: p.ym, label: p.label, at, mip: MIP_MONTHLY, rev: T.cur, base: T.base, from: T.from, to: T.to,
    log: { ...row, blFile: T.blFile ?? row.blFile, blDd: T.blDd ?? row.blDd, blStatus: T.blStatus ?? row.blStatus }, values };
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
