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
import { prep, dayIso, dataDateIso, startIso, finishIso, tfWd, wdDiff, isLOE, isDone, optionsOf, optionsEqual, finishActivity, mileKind, addDaysIso, daysBetweenIso, SPIT_PMR } from './rev.ts';
import { scheduleOf } from '../quality/schedule.ts';
import { buildScorecard } from '../quality/scorecard.ts';
import { wasmForensicsMonthlyMetrics } from '../../engine/analysisWasmBridge.ts';

export const NEAR: any = 30;
export const MIP_MONTHLY: any = 'MIP 3.3';
export { SPIT_PMR };
const MON: any = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthLabel: any = (ym: any = undefined) => MON[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4);
const prevYm: any = (ym: any = undefined) => { const y: any = +ym.slice(0, 4), m = +ym.slice(5, 7); return m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0'); };
const monthEnd: any = (ym: any = undefined) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).toISOString().slice(0, 10);

// Baseline status of a period (control log). The baseline of a period is the previous month-end update.
//   Confirmed = the baseline's data date IS the data date of the previous calendar month's measured update
//   Probable  = not that update, but close: its data date is within PROBABLE_DAYS of the previous month's last day
//               (Fuse 'BaselineStatusDate' 2023-12-29 for a December update), or the previous calendar month has no
//               update and the baseline is the latest earlier measured one
//   Unknown   = no baseline, a baseline inside the current month or later, or anything further away
// periods = [{ ym, dd }] measured updates, oldest first.
export const PROBABLE_DAYS: any = 7;
export function baselineStatus(baseDd: any = undefined, curYm: any = undefined, periods: any = undefined) {
  if (!baseDd || baseDd.slice(0, 7) >= curYm) return 'Unknown';
  const earlier: any = periods.filter((p: any) => p.ym < curYm), prev = earlier.find((p: any) => p.ym === prevYm(curYm));
  if (prev && prev.dd === baseDd) return 'Confirmed';
  if (Math.abs(daysBetweenIso(baseDd, monthEnd(prevYm(curYm)))) <= PROBABLE_DAYS) return 'Probable';
  if (!prev && earlier.length && earlier[earlier.length - 1].dd === baseDd) return 'Probable';
  return 'Unknown';
}

// one row per revision; the last revision of each calendar month is that month's measured revision.
// Each row also names its baseline file + data date (the previous month-end update) and the baseline status.
export function controlLog(revs0: any = undefined) {
  const revs: any = revs0.map(prep);
  const dds: any = revs.map(dataDateIso), yms = dds.map((d: any) => d.slice(0, 7));
  const meas: any = revs.map((_: any = undefined, i: any = undefined) => !revs[i + 1] || yms[i + 1] !== yms[i]);
  const periods: any = revs.map((_: any = undefined, i: any = undefined) => i).filter((i: any) => meas[i]).map((i: any) => ({ ym: yms[i], dd: dds[i], idx: i }));
  let prevBl: any = null;
  return revs.map((r: any = undefined, i: any = undefined) => {
    const dd: any = dds[i], ym = yms[i];
    const earlier: any = periods.filter((p: any) => p.ym < ym), bIdx = earlier.length ? (earlier.find((p: any) => p.ym === prevYm(ym)) || earlier[earlier.length - 1]).idx : null;
    const b: any = bIdx == null ? null : revs[bIdx], ref = b || (i > 0 ? revs[i - 1] : null);
    const o: any = optionsOf(r), oRef = ref && optionsOf(ref);
    const same: any = ref == null ? null : o == null || oRef == null ? 'not recorded' : optionsEqual(o, oRef);
    const bl: any = JSON.stringify(r.project.activities.map((a: any) => [a.id, a.blStart, a.blFinish]).filter((x: any) => x[1] != null || x[2] != null));
    const baseline: any = bl === '[]' ? 'no baseline dates' : i === 0 || prevBl === '[]' ? 'BL set' : bl === prevBl ? 'BL unchanged' : 'BL changed';
    prevBl = bl;
    return { i, ym, period: MON[+ym.slice(5, 7) - 1], rev: r.label, file: r.file || r.label, dd, acts: r.project.activities.length, same, baseline,
      blRev: b ? b.label : null, blFile: b ? b.file || b.label : null, blDd: b ? dds[bIdx] : null, blStatus: baselineStatus(b ? dds[bIdx] : null, ym, periods), measured: meas[i] };
  });
}

// month-end revisions, oldest first: [{ ym, label, idx }]
export const periodsOf: any = (log: any = undefined) => log.filter((x: any) => x.measured).map((x: any) => ({ ym: x.ym, label: monthLabel(x.ym), idx: x.i }));

// actual + remaining working days of a started activity on its own calendar: from its actual start to its actual
// finish (complete) or to the data date (in progress), plus the remaining duration
const span: any = (r: any = undefined, a: any = undefined) => {
  const dd: any = r.project.dataDate | 0, done = isDone(a), from = a.actStart | 0, to = done ? a.actFinish : dd;
  const ad: any = to == null ? 0 : Math.max(0, wdDiff(r, dayIso(r, from), dayIso(r, Math.max(from, to as number)), a.cal) ?? 0);
  return ad + (done ? 0 : Math.max(0, a.remain || 0));
};
const underway: any = (a: any = undefined) => a.status === 'Active' || a.status === 'Complete';

// The ribbon of `cur` measured against `base` (both prepped revisions): 18 primary metrics in the PMR script's order,
// the two secondary ones (% near-critical, % negative float) and four context tiles the screen and agent also read.
// Each metric: { key, group, tier: 'primary' | 'secondary' | 'context', label, kind, v, ids, good }.
export const PRIMARY_KEYS: any = ['ps', 'pss', 'psn', 'pf', 'pff', 'pfn', 'spit', 'avgf', 'cps', 'cpss', 'cpsn', 'cpf', 'cpff', 'cpfn', 'avgn', 'near', 'neg', 'score'];
export function periodMetrics(cur0: any = undefined, base0: any = undefined) {
  const cur: any = prep(cur0), base = prep(base0);
  const from: any = dataDateIso(base), to = dataDateIso(cur);
  const inP: any = (iso: any = undefined) => iso != null && iso >= from && iso <= to;
  const started: any = (a: any = undefined) => a.actStart != null || (!!a.status && a.status !== 'NotStart');
  // baseline start: the actual start when the baseline file had one, else its early start; baseline finish: its finish
  const blStart: any = (id: any = undefined) => { const b: any = base.byId.get(id); return b.actStart != null ? dayIso(base, b.actStart) : startIso(base, id); };
  const pop: any = cur.project.activities.filter((a: any) => !isLOE(a) && base.byId.has(a.id));
  const ps: any = pop.filter((a: any) => mileKind(a) !== 'finish' && inP(blStart(a.id)));
  const pf: any = pop.filter((a: any) => mileKind(a) !== 'start' && inP(finishIso(base, a.id)));
  // critical subset: current TF rounded to whole days; a blank TF (completed work) is 0 and so counts as critical
  const critTf: any = (a: any = undefined) => { const t: any = tfWd(cur, a.id); return t == null ? 0 : Math.round(t); };
  const isCrit: any = (a: any = undefined) => critTf(a) <= NEAR;
  const split: any = (xs: any = undefined, done: any = undefined) => [xs.filter(done), xs.filter((a: any) => !done(a))];
  const [pss, psn] = split(ps, started), [pff, pfn] = split(pf, isDone);
  const cps: any = ps.filter(isCrit), cpf = pf.filter(isCrit);
  const [cpss, cpsn] = split(cps, started), [cpff, cpfn] = split(cpf, isDone);
  // SPI(t): normal activities in progress or complete in the current file that had a baseline duration above 0
  const under: any = cur.project.activities.filter((a: any) => !isLOE(a) && underway(a) && (base.byId.get(a.id) || {}).dur > 0).map((a: any) => a.id);
  const blDur: any = under.reduce((sum: any = undefined, id: any = undefined) => sum + base.byId.get(id).dur, 0), curDur = under.reduce((sum: any = undefined, id: any = undefined) => sum + span(cur, cur.byId.get(id)), 0);
  // float population: incomplete non-LOE work in the current file
  const F: any = cur.project.activities.filter((a: any) => !isLOE(a) && !isDone(a)).map((a: any) => ({ id: a.id, tf: Math.round(tfWd(cur, a.id) ?? 0) }));
  const near: any = F.filter((x: any) => x.tf <= NEAR), neg = F.filter((x: any) => x.tf < 0), crit0 = F.filter((x: any) => x.tf <= 0);
  let avgFVal: number | null = F.length ? F.reduce((sum: any, x: any) => sum + x.tf, 0) / F.length : null;
  let avgNVal: number | null = near.length ? near.reduce((sum: any, x: any) => sum + x.tf, 0) / near.length : null;
  let spitVal: number | null = curDur ? blDur / curDur : null;
  if (cur.project.activities.length > 0) {
    const acts = cur.project.activities;
    const nActs = acts.length;
    const isLoeA = new Uint8Array(nActs);
    const inBaseA = new Uint8Array(nActs);
    const mkA = new Uint8Array(nActs);
    const stA = new Uint8Array(nActs);
    const dnA = new Uint8Array(nActs);
    const uwA = new Uint8Array(nActs);
    const blSA = new Int32Array(nActs);
    const blFA = new Int32Array(nActs);
    const tfA = new Float64Array(nActs);
    const bDurA = new Float64Array(nActs);
    const cSpanA = new Float64Array(nActs);
    const parseD = (iso: string | null | undefined) => (iso ? Math.round(Date.parse(iso + 'T00:00:00Z') / 86400000) : -2147483648);
    for (let i = 0; i < nActs; i++) {
      const a = acts[i];
      const loe = isLOE(a);
      isLoeA[i] = loe ? 1 : 0;
      const hasB = base.byId.has(a.id);
      inBaseA[i] = hasB ? 1 : 0;
      const mk = mileKind(a);
      mkA[i] = mk === 'start' ? 1 : mk === 'finish' ? 2 : 0;
      stA[i] = started(a) ? 1 : 0;
      dnA[i] = isDone(a) ? 1 : 0;
      uwA[i] = underway(a) ? 1 : 0;
      blSA[i] = hasB && !loe ? parseD(blStart(a.id)) : -2147483648;
      blFA[i] = hasB && !loe ? parseD(finishIso(base, a.id)) : -2147483648;
      const t = tfWd(cur, a.id);
      tfA[i] = t == null ? NaN : t;
      const bd = hasB ? (base.byId.get(a.id).dur || 0) : 0;
      bDurA[i] = bd;
      cSpanA[i] = !loe && underway(a) && bd > 0 ? span(cur, a) : 0;
    }
    const raw = wasmForensicsMonthlyMetrics(
      isLoeA, inBaseA, mkA, stA, dnA, uwA, blSA, blFA, tfA, bDurA, cSpanA,
      parseD(from), parseD(to), NEAR,
    );
    if (raw) {
      spitVal = Number.isNaN(raw[8]) ? null : raw[8];
      avgFVal = Number.isNaN(raw[9]) ? null : raw[9];
      avgNVal = Number.isNaN(raw[16]) ? null : raw[16];
    }
  }
  const fid: any = finishActivity(cur), fin = finishIso(cur, fid), finB = base.byId.has(fid) ? finishIso(base, fid) : null;
  let q: any = null;
  try {
    const s: any = scheduleOf(cur.project, cur.cpm), sc = buildScorecard(s, { startDate: cur.startDate }), hf = sc.res.rows.find((x: any) => x.no === 6);
    q = { score: sc.score, level: sc.maturity && sc.maturity.code, hf: hf && hf.den ? hf.num / hf.den : null, hfResult: hf && hf.result, hfIds: hf ? hf.ids : [] as any[], hard: s.acts.filter((a: any) => a.incomplete && !a.loe && a.hard).map((a: any) => a.id) };
  } catch { q = null; }
  const id: any = (xs: any = undefined) => xs.map((x: any) => x.id);
  const n: any = (key: any = undefined, group: any = undefined, label: any = undefined, ids: any = undefined, good: any = undefined, tier: any = 'primary') => ({ key, group, tier, label, kind: 'n', v: ids.length, ids, good });
  const pct: any = (key: any = undefined, group: any = undefined, label: any = undefined, ids: any = undefined, of: any = undefined, good: any = undefined, tier: any = 'secondary') => ({ key, group, tier, label, kind: 'pct', v: of ? ids.length / of : null, ids, good });
  const metrics: any = [
    n('ps', 1, 'Planned Starts', id(ps), 0), n('pss', 1, 'Planned Starts · started', id(pss), 1), n('psn', 1, 'Planned Starts · not started', id(psn), -1),
    n('pf', 1, 'Planned Finishes', id(pf), 0), n('pff', 1, 'Planned Finishes · finished', id(pff), 1), n('pfn', 1, 'Planned Finishes · not finished', id(pfn), -1),
    { key: 'spit', group: 1, tier: 'primary', label: 'SPI(t)', def: SPIT_PMR, kind: 'x2', v: spitVal, ids: under, good: 1 },
    { key: 'avgf', group: 2, tier: 'primary', label: 'Average Float', kind: 'float', v: avgFVal, ids: [] as any[], good: 1 },
    n('cps', 3, 'Critical Planned Starts', id(cps), 0), n('cpss', 3, 'Critical Planned Starts · started', id(cpss), 1), n('cpsn', 3, 'Critical Planned Starts · not started', id(cpsn), -1),
    n('cpf', 3, 'Critical Planned Finishes', id(cpf), 0), n('cpff', 3, 'Critical Planned Finishes · finished', id(cpff), 1), n('cpfn', 3, 'Critical Planned Finishes · not finished', id(cpfn), -1),
    { key: 'avgn', group: 2, tier: 'primary', label: 'Average Near-Critical Float', kind: 'float', v: avgNVal, ids: id(near), good: 1 },
    n('near', 2, `Near-Critical Count (TF ≤ ${NEAR} d)`, id(near), -1), n('neg', 2, 'Negative Float Count', id(neg), -1),
    { key: 'score', group: 4, tier: 'primary', label: 'Score', kind: 'score', v: q ? q.score : null, level: q && q.level, ids: [] as any[], good: 1, preview: !q || q.score == null },
    pct('pnear', 2, '% Near-Critical', id(near), F.length, -1), pct('pneg', 2, '% Negative Float', id(neg), F.length, -1),
    n('crit', 3, 'Critical Activities', id(crit0), -1, 'context'),
    { key: 'fin', group: 3, tier: 'context', label: fid + ' forecast finish', kind: 'date', v: fin, dv: finB ? wdDiff(cur, finB, fin) : null, ids: [fid], good: -1 },
    { key: 'hf', group: 4, tier: 'context', label: 'High Float % (>44 wd)', kind: 'pct', v: q ? q.hf : null, result: q && q.hfResult, ids: q ? q.hfIds : [] as any[], good: -1, preview: !q || q.hf == null },
    n('hard', 4, 'Hard constraints', q ? q.hard : [] as any[], -1, 'context'),
  ];
  if (!q) metrics[metrics.length - 1] = { ...metrics[metrics.length - 1], v: null, preview: true };
  return { from, to, cur: cur.label, base: base.label, mip: MIP_MONTHLY, finishId: fid, spit: { bl: blDur, cur: curDur }, metrics };
}

// a whole run: metrics for period k (against the month before, or `baseIdx` override) and for the period before
export function runPeriod(revs0: any = undefined, k: any = undefined, baseIdx: any = undefined) {
  const revs: any = revs0.map(prep), log = controlLog(revs), P = periodsOf(log);
  if (!P.length) return null;
  const at: any = k == null || k >= P.length ? P.length - 1 : k;
  const curI: any = P[at].idx, baseI = baseIdx != null ? baseIdx : at > 0 ? P[at - 1].idx : Math.max(0, curI - 1);
  const thisP: any = periodMetrics(revs[curI], revs[baseI]);
  // control log facts about the baseline actually used (an override can differ from the default previous month-end)
  const mp: any = P.map((p: any) => ({ ym: p.ym, dd: log[p.idx].dd }));
  thisP.blStatus = baselineStatus(log[baseI].dd, P[at].ym, mp);
  thisP.blDd = log[baseI].dd; thisP.blFile = revs[baseI].file || revs[baseI].label;
  thisP.optionsIdentical = log[curI].same;
  const lastP: any = at > 0 ? periodMetrics(revs[P[at - 1].idx], revs[at > 1 ? P[at - 2].idx : Math.max(0, P[at - 1].idx - 1)]) : null;
  const trends: any = P.slice(-12).map((p: any = undefined) => {
    const j: any = P.indexOf(p), m = j === at ? thisP : j === at - 1 && lastP ? lastP : periodMetrics(revs[p.idx], revs[j > 0 ? P[j - 1].idx : Math.max(0, p.idx - 1)]);
    const vals: any = Object.fromEntries(m.metrics.map((x: any) => [x.key, x.kind === 'date' ? x.dv : x.v]));
    return { ym: p.ym, label: p.label, rev: revs[p.idx].label, spit: vals.spit, neg: vals.neg, score: vals.score, vals };
  });
  return { mip: MIP_MONTHLY, log, periods: P, at, cur: revs[curI], base: revs[baseI], baseIdx: baseI, this: thisP, last: lastP, trends };
}

// drill-down rows for a metric's ids in the current revision
export const drillRows: any = (r0: any = undefined, ids: any = undefined) => { const r: any = prep(r0); return ids.filter((id: any) => r.byId.has(id)).map((id: any) => ({ id, name: r.byId.get(id).name || id, tf: tfWd(r, id), finish: finishIso(r, id) })); };

/** T-38-02 · The dashboard's nine charts (metric key, chart kind), drawn over the most recent 12 periods. */
export const DASHBOARD_CHARTS: any = [['spit', 'line'], ['neg', 'bar'], ['score', 'line'], ['near', 'bar'], ['avgf', 'line'], ['pnear', 'bar'], ['crit', 'line'], ['ps', 'bar'], ['pf', 'line']];

// workbook sheets (Control_Log, Ribbon_Input, Fuse_Tables, Dashboard) for writeXlsx, the layout of the PMR slide-metrics
// workbook. Control_Log: one row per update with its baseline file and data date, the baseline status
// (Confirmed / Probable / Unknown, see baselineStatus) and whether the scheduling options match the baseline's.
export function workbookSheets(run: any = undefined, fmt: any = undefined) {
  const f: any = fmt || ((m: any) => (m.v == null ? '' : m.v));
  const last: any = new Map((run.last ? run.last.metrics : [] as any[]).map((m: any) => [m.key, m]));
  const label: any = new Map(run.this.metrics.map((m: any) => [m.key, m.label]));
  const same: any = (x: any = undefined) => (x.same == null ? 'reference run' : x.same === true ? 'yes' : x.same === false ? 'no' : x.same);
  return [
    { name: 'Control_Log', rows: [['Period', 'Revision', 'Schedule file', 'Data date', 'Baseline file', 'Baseline data date', 'Baseline status', 'Activities', 'Scheduling options identical', 'Baseline dates', 'Measured'],
      ...run.log.map((x: any) => [monthLabel(x.ym), x.rev, x.file, x.dd, x.blFile || '', x.blDd || '', x.blStatus || 'Unknown', x.acts, same(x), x.baseline, x.measured ? 'yes' : ''])] },
    { name: 'Ribbon_Input', rows: [['Group', 'Metric', 'This period', 'Last period', 'Tier', 'Preview', 'Method'], ...run.this.metrics.map((m: any) => [m.group, m.label, f(m), last.has(m.key) ? f(last.get(m.key)) : '', m.tier || '', m.preview ? 'preview' : '', MIP_MONTHLY])] },
    { name: 'Fuse_Tables', rows: [['Metric', 'Activity'], ...run.this.metrics.flatMap((m: any) => m.ids.map((id: any) => [m.label, id]))] },
    // one column per dashboard chart, one row per period (at most 12): the source range of each of the nine charts
    { name: 'Dashboard', rows: [['Period', 'Revision', ...DASHBOARD_CHARTS.map(([k]: any = undefined) => label.get(k) || k)],
      ...run.trends.slice(-12).map((t: any) => [t.label, t.rev, ...DASHBOARD_CHARTS.map(([k]: any = undefined) => (t.vals && t.vals[k] != null ? t.vals[k] : ''))])] },
  ];
}

// T-38-07 · SchedMate's own default monthly workbook template (owner decision 30 Sep 2026: there is no owner
// workbook template, so SchedMate defines the layout). The filler writes the four sheets and places the nine
// Dashboard charts, three per row, under the 12-period table; each chart reads one Dashboard column.
export const MONTHLY_SHEETS: any = ['Control_Log', 'Ribbon_Input', 'Fuse_Tables', 'Dashboard'];
export const MONTHLY_TEMPLATE: Record<string, any> = { id: 'schedmate-monthly', v: 1, sheets: MONTHLY_SHEETS, charts: DASHBOARD_CHARTS, grid: { cols: 3, w: 6, h: 15 } };

// → sheets for writeXlsx; throws an Error with code 'template-missing' (and .missing = sheet names) when the
// template is absent or lacks a sheet, so Export workbook can stop with a message instead of a partial file.
export function fillMonthlyTemplate(tpl: any = undefined, run: any = undefined, fmt: any = undefined) {
  const missing: any = !tpl ? MONTHLY_SHEETS : MONTHLY_SHEETS.filter((n: any) => !(tpl.sheets || []).includes(n));
  if (missing.length) throw Object.assign(new Error('monthly workbook template missing: ' + missing.join(', ')), { code: 'template-missing', missing });
  const sheets: any = workbookSheets(run, fmt), dash = sheets[3], last = dash.rows.length, keys = DASHBOARD_CHARTS.map((c: any) => c[0]);
  const { cols, w, h } = tpl.grid || MONTHLY_TEMPLATE.grid;
  dash.charts = (tpl.charts || DASHBOARD_CHARTS).filter(([k]: any = undefined) => keys.includes(k)).map(([k, kind]: any = undefined, i: any = undefined) => {
    const c: any = String.fromCharCode(67 + keys.indexOf(k)), x = (i % cols) * w, y = last + 1 + Math.floor(i / cols) * h;
    return { title: dash.rows[0][2 + keys.indexOf(k)], kind, name: `Dashboard!$${c}$1`, cat: `Dashboard!$A$2:$A$${last}`, val: `Dashboard!$${c}$2:$${c}$${last}`, at: [x, y, x + w, y + h - 1] };
  });
  return sheets;
}

// T-38-06 · Period and control-log storage beside the Projects store: one 'monthly-period' record per month
// (id = 'YYYY-MM', upserted), kept on the version the report runs on and carried into each new version, so the
// newest version holds the whole period history. Record: { id, v: 1, ym, label, at, mip, rev, base, from, to,
//   log: control-log row of the measured revision (with baseline file, data date and status), values: { metricKey: value } (date metrics: the wd change) }.
export const PERIOD_KIND: any = 'monthly-period';
export function periodRecord(run: any = undefined, { at = new Date().toISOString() } = {}) {
  const p: any = run.periods[run.at], row = run.log[p.idx];
  const values: any = Object.fromEntries(run.this.metrics.map((m: any) => [m.key, m.kind === 'date' ? m.dv : m.v]));
  // the log row names the baseline this run actually used (an override can differ from the default previous month-end)
  const T: any = run.this;
  return { id: p.ym, v: 1, ym: p.ym, label: p.label, at, mip: MIP_MONTHLY, rev: T.cur, base: T.base, from: T.from, to: T.to,
    log: { ...row, blFile: T.blFile ?? row.blFile, blDd: T.blDd ?? row.blDd, blStatus: T.blStatus ?? row.blStatus }, values };
}
// store = Projects store (sync record calls) → the stored row; throws on a read-only version or full storage
export const savePeriod: any = (store: any = undefined, cid: any = undefined, rec: any = undefined) => store.saveRecord(cid, PERIOD_KIND, rec, { carry: true });
export const loadPeriods: any = (store: any = undefined, cid: any = undefined) => store.loadRecords(cid, PERIOD_KIND).sort((a: any = undefined, b: any = undefined) => a.ym.localeCompare(b.ym)); // oldest first
export const getPeriod: any = (store: any = undefined, cid: any = undefined, ym: any = undefined) => store.loadRecords(cid, PERIOD_KIND).find((r: any) => r.id === ym) || null;
export const deletePeriod: any = (store: any = undefined, cid: any = undefined, ym: any = undefined) => store.deleteRecord(cid, PERIOD_KIND, ym);
// the stored control log: one row per saved period, oldest first
export const loadControlLog: any = (store: any = undefined, cid: any = undefined) => loadPeriods(store, cid).map((r: any) => ({ ...r.log, ym: r.ym }));
// T-38-09 · the Monthly screen stores each run it shows: → { n: stored periods } or { err: message }
export function storeRun(store: any = undefined, cid: any = undefined, run: any = undefined, opts: any = undefined) {
  try { savePeriod(store, cid, periodRecord(run, opts)); return { n: loadPeriods(store, cid).length }; } catch (e: any) { return { err: e.message }; }
}
