// XLG-40..49 the DSV book Dashboard (board 31) and S-curve (board 32), computed from the Gantt cut-offs, the Spools register and the
// Logbook instead of typed copies. Pure; moments are integer minutes (dsvTime.js), percentages 0..100, weights in planned work days.
//
// steps: the spool steps of the current cut-off (dsvRegisters.js shape): { sealine, code, desc, spool, weight, prog10 (previous cut-off %),
//   prog14 (current %), shutdown, pStart, pFinish (baseline window), aStart, aFinish, fStart, fFinish }.
//
// weighted(items, pct) -> sum(weight x pct) / sum(weight); the one weighting of block, overall and curve values.
// stepTable(steps, sealines) -> { blocks: [{ sealine, name, shutdown, weight, pct, prevPct, overall, steps: [row] }], total: { weight, pct, prevPct } }
//   row: { ...step, start, startFc, complete, completeFc, days, prev, today (= cum - prev), cum, overall (weight x cum / total weight) }
// dprNo(dataDate, firstDay) -> report number: whole days since the first log day + 1.
// dashKpis({ table, cutoff, prevCutoff, derived, catOf, logEnd }) -> { complete, rows: [done, tasks], deltaPts, finish, finishDeltaD,
//   firstDay, campaignDays (first log day to the forecast finish, both counted), loggedDays, totalMin, operational, weather, standby }
// dprBlock({ derived, catOf, table, punch, dataDate, dueBy }) -> { past: { byCat, mover (open step with the largest weighted move) }, next,
//   lookahead, concerns } and dprText(block).
// dashboardCells({ table, register, kpis, dpr, dataDate }) -> [{ ref, v, topic, kind }] the computed values of the Dashboard ranges.
// staleCheck(sheet, cells, { tolMin = 60 }) sheet: Map(ref -> { v, f? }) -> { findings: [{ topic, cells: [{ ref, typed, computed }] }], fills }
//   a typed value that differs (a date by more than tolMin, a number by more than 0.05, any text) or a volatile formula is stale; an empty
//   cell is a fill.
// writePlan(sheet, cells, { decisions }) -> ops [{ op: 'set', ref, v, note? } | { op: 'note', ref, note }]: fills set, a stale finding set
//   with the typed value kept as a note ('use', the default) or only noted ('keep'). Values only: never rows, CF, columns or charts.
// periodEnds({ firstDay, dataDate, finish }) -> [{ at, label, kind month | data | forecast }] month ends up to the data date (a first stub
//   under 15 days joins the next month), the data date, then the month end that holds the forecast finish.
// plannedCurve(steps, ends) -> [cum %] from the baseline windows, or null when there is no baseline (never invented).
// actualCurve(points, ends, dataDate) -> [cum % | null] linear between the cut-off snapshots [{ at, pct }] (first log day = 0).
// forecastCurve(steps, ends, dataDate) -> [cum % | null] from the data date: the open work spread over its forecast windows.
// spoolCurve(rows, ends, dataDate) -> { done: [n], forecast, cum: [n] } installed + recovered spools per period, the rest as forecast.
// logCharts(derived, catOf, { transitType }) -> { opDays: [[platform, days]], byCategory: [[category, min]] } read live, no pivot cache.
// scurveSheet({ ends, planned, actual, forecast, spools, baseLabel, dataLabel }) -> 10 x 6 values for S-Curve!A1:F10.
// scurveWrite(sheetNames, values) -> ops: the old S-Curve kept as hidden 'S-Curve (typed)', the table and a native chart over A2:F10.
import { MIN_DAY, fmtMin } from './dsvTime.js';
import { punchSummary } from './dsvRegisters.js';

const dayOf = (t) => Math.floor(t / MIN_DAY) * MIN_DAY;
const frac = (t, a, b) => (t <= a ? 0 : t >= b || b <= a ? 1 : (t - a) / (b - a));
const r1 = (x) => Math.round(x * 10) / 10;

export function weighted(items, pct) {
  const w = items.reduce((a, s) => a + s.weight, 0);
  return w ? items.reduce((a, s) => a + s.weight * pct(s), 0) / w : 0;
}

export function stepTable(steps, sealines) {
  const W = steps.reduce((a, s) => a + s.weight, 0);
  const row = (s) => ({ ...s, start: s.aStart ?? s.fStart, startFc: s.aStart == null, complete: s.aFinish ?? s.fFinish, completeFc: s.aFinish == null,
    days: s.aStart != null && s.aFinish != null ? (s.aFinish - s.aStart) / MIN_DAY : null, prev: s.prog10, today: s.prog14 - s.prog10, cum: s.prog14,
    overall: (s.weight * s.prog14) / W });
  const blocks = sealines.map((sl) => {
    const own = steps.filter((s) => s.sealine === sl.id), weight = own.reduce((a, s) => a + s.weight, 0), pct = weighted(own, (s) => s.prog14);
    return { sealine: sl.id, name: sl.name, shutdown: sl.shutdown, weight, pct, prevPct: weighted(own, (s) => s.prog10), overall: (weight * pct) / W, steps: own.map(row) };
  });
  return { blocks, total: { weight: W, pct: weighted(steps, (s) => s.prog14), prevPct: weighted(steps, (s) => s.prog10) } };
}

export const dprNo = (dataDate, firstDay) => Math.floor((dataDate - dayOf(firstDay)) / MIN_DAY) + 1;

const byCat = (derived, catOf, from = -Infinity, to = Infinity) => {
  const m = new Map();
  for (const r of derived) {
    const a = Math.max(r.start, from), b = Math.min(r.end, to);
    if (b > a) m.set(catOf(r.type), (m.get(catOf(r.type)) || 0) + b - a);
  }
  return m;
};

export function dashKpis({ table, cutoff, prevCutoff, derived, catOf, logEnd }) {
  const cats = byCat(derived, catOf), totalMin = [...cats.values()].reduce((a, b) => a + b, 0), firstDay = dayOf(derived[0].start);
  const share = (c) => ({ min: cats.get(c) || 0, pct: totalMin ? ((cats.get(c) || 0) / totalMin) * 100 : 0 });
  return {
    complete: table.total.pct, rows: [cutoff.done, cutoff.tasks], deltaPts: table.total.pct - table.total.prevPct,
    finish: cutoff.finish, finishDeltaD: prevCutoff ? Math.round((cutoff.finish - prevCutoff.finish) / MIN_DAY) : null,
    firstDay, campaignDays: (dayOf(cutoff.finish) - firstDay) / MIN_DAY + 1, loggedDays: (dayOf(logEnd - 1) - firstDay) / MIN_DAY + 1, totalMin,
    operational: share('Operational'), weather: { ...share('Weather'), days: (cats.get('Weather') || 0) / MIN_DAY },
    standby: [cats.get('Standby (Operator)') || 0, cats.get('Standby (Contractor)') || 0],
  };
}

export function dprBlock({ derived, catOf, table, punch, dataDate, dueBy }) {
  const rows = table.blocks.flatMap((b) => b.steps);
  const moved = rows.filter((s) => s.today > 0 && s.cum < 100).sort((a, b) => b.weight * b.today - a.weight * a.today);
  const open = rows.filter((s) => s.cum < 100 && s.fFinish != null);
  return {
    past: { byCat: byCat(derived, catOf, dataDate - MIN_DAY, dataDate), mover: moved[0] || null },
    next: open.filter((s) => s.fStart < dataDate + MIN_DAY && s.fFinish > dataDate),
    lookahead: open.filter((s) => s.fStart >= dataDate + MIN_DAY && s.fStart <= dataDate + 3 * MIN_DAY),
    concerns: punchSummary(punch, { dueBy }),
  };
}
const hrs = (m) => r1(m / 60);
export function dprText(b) {
  const p = b.past, m = p.mover;
  return [
    `Logbook: Operational ${hrs(p.byCat.get('Operational') || 0)} h, Weather ${hrs(p.byCat.get('Weather') || 0)} h` + (m ? `; ${m.code} ${m.prev} to ${m.cum}%` : ''),
    'Gantt: ' + (b.next.map((s) => `${s.sealine} ${s.code} ${s.desc}`).join('; ') || 'no step due'),
    'Lookahead 3 d: ' + (b.lookahead.map((s) => `${s.sealine} ${s.code} ${s.desc}`).join('; ') || 'no step starts'),
    `Punch list: ${b.concerns.open} open, ${b.concerns.dueBy.length} due by ${b.concerns.dueBy.join(', ') || '-'}`,
  ];
}

// the Dashboard ranges (board 31): SL-04 step rows 8-18, the spool counts on rows 23-28, the header cells and the DPR block (AD12:AD15)
const SL04_FIRST = 8, COUNT_FIRST = 23;
export function dashboardCells({ table, register, kpis, dpr, dataDate }) {
  const c = [], add = (ref, v, topic, kind = typeof v === 'string' ? 'text' : 'number') => c.push({ ref, v, topic, kind });
  add('M2', dayOf(dataDate), 'today', 'date');
  add('AB2', dprNo(dataDate, kpis.firstDay), 'today');
  const dmy = (t) => fmtMin(t, { time: false }) + '-' + new Date(t * 60000).getUTCFullYear();
  add('AB4', `${dmy(kpis.firstDay)} to ${dmy(kpis.finish)} (${kpis.campaignDays} Days)`, 'span');
  const b4 = table.blocks.find((b) => b.sealine === 'SL-04');
  b4.steps.forEach((s, k) => {
    const r = SL04_FIRST + k;
    if (!s.startFc) add('M' + r, s.start, 'dates', 'date');
    if (!s.completeFc) add('N' + r, s.complete, 'dates', 'date');
    add('R' + r, s.prev, 'snapshot'); add('S' + r, s.today, 'snapshot');
  });
  add('R21', b4.pct, 'average');
  const lines = [...register.byLine.entries()], cnt = (x) => `${x[0]} / ${x[1]}`;
  [...lines, ['Total', register.total]].forEach(([sl, b], k) => {
    const r = COUNT_FIRST + k;
    add('I' + r, `${b.scope} · ${b.done} · ${b.remaining}`, 'counts'); add('M' + r, cnt(b.export), 'counts');
    add('N' + r, cnt(b.receiving), 'counts'); add('Q' + r, cnt(b.removals), 'counts');
    if (sl === 'SL-04') add('AF8', `Receiving Done ${cnt(b.receiving)}`, 'counts');
  });
  dprText(dpr).forEach((t, k) => add('AD' + (12 + k), t, 'dpr'));
  return c;
}

const differs = (typed, cell, tolMin) => (cell.kind === 'date' ? Math.abs(typed - cell.v) > tolMin
  : cell.kind === 'number' ? !(Math.abs(+typed - cell.v) <= 0.05) : String(typed).trim() !== cell.v);
export function staleCheck(sheet, cells, { tolMin = 60 } = {}) {
  const groups = new Map(), fills = [];
  for (const cell of cells) {
    const t = sheet.get(cell.ref);
    if (!t || t.v == null || t.v === '') { fills.push(cell.ref); continue; }
    if (!(/TODAY\(|NOW\(/i.test(t.f || '') || differs(t.v, cell, tolMin))) continue;
    if (!groups.has(cell.topic)) groups.set(cell.topic, []);
    groups.get(cell.topic).push({ ref: cell.ref, typed: t.f || t.v, computed: cell.v });
  }
  return { findings: [...groups].map(([topic, c]) => ({ topic, cells: c })), fills };
}

export function writePlan(sheet, cells, { decisions = {}, tolMin = 60 } = {}) {
  const { findings, fills } = staleCheck(sheet, cells, { tolMin });
  const v = new Map(cells.map((c) => [c.ref, c.v])), ops = fills.map((ref) => ({ op: 'set', ref, v: v.get(ref) }));
  for (const f of findings) for (const x of f.cells) {
    const note = `Solvarium: typed ${x.typed}; computed ${x.computed}`;
    ops.push((decisions[f.topic] || 'use') === 'keep' ? { op: 'note', ref: x.ref, note } : { op: 'set', ref: x.ref, v: x.computed, note });
  }
  return ops;
}

const monthEnd = (t) => { const d = new Date(t * 60000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / 60000; };
export function periodEnds({ firstDay, dataDate, finish }) {
  const out = [];
  let t = monthEnd(firstDay);
  if (t - firstDay < 15 * MIN_DAY) t = monthEnd(t); // a first stub under 15 days joins the next month (25-Oct log start: first period ends 30-Nov)
  for (; t < dataDate; t = monthEnd(t)) out.push({ at: t, label: fmtMin(t - 1, { time: false }), kind: 'month' });
  out.push({ at: dataDate, label: fmtMin(dataDate, { time: false }), kind: 'data' });
  const f = monthEnd(finish);
  if (finish > dataDate) out.push({ at: f, label: fmtMin(f - 1, { time: false }), kind: 'forecast' });
  return out;
}

export function plannedCurve(steps, ends) {
  if (!steps || !steps.length || steps.some((s) => s.pStart == null || s.pFinish == null)) return null;
  return ends.map((e) => weighted(steps, (s) => 100 * frac(e.at, s.pStart, s.pFinish)));
}
export function actualCurve(points, ends, dataDate) {
  const pts = points.slice().sort((a, b) => a.at - b.at);
  return ends.map((e) => {
    if (e.at > dataDate) return null;
    let k = pts.findIndex((p) => p.at >= e.at);
    if (k < 0) k = pts.length - 1;
    const b = pts[k], a = pts[k - 1];
    return !a || b.at <= e.at ? b.pct : a.pct + (b.pct - a.pct) * frac(e.at, a.at, b.at);
  });
}
export function forecastCurve(steps, ends, dataDate) {
  return ends.map((e) => (e.at < dataDate ? null : weighted(steps, (s) => s.prog14 + (100 - s.prog14) * (s.prog14 >= 100 ? 0 : frac(e.at, Math.max(s.fStart ?? dataDate, dataDate), s.fFinish ?? dataDate)))));
}
export function spoolCurve(rows, ends, dataDate) {
  const done = ends.map(() => 0);
  let forecast = 0;
  for (const r of rows) {
    if (r.status !== 'installed' && r.status !== 'recovered') { forecast++; continue; }
    const k = ends.findIndex((e) => r.date <= e.at);
    done[k < 0 ? ends.length - 1 : k]++;
  }
  let c = 0;
  const cum = ends.map((e, k) => (e.at > dataDate ? (c += forecast) : (c += done[k])));
  return { done: ends.map((e, k) => (e.at > dataDate ? null : done[k])), forecast, cum };
}

export function logCharts(derived, catOf, { transitType = 'Intra-field transit' } = {}) {
  const op = new Map();
  for (const r of derived) if (catOf(r.type) === 'Operational') { const k = r.type === transitType ? 'Transit' : r.platform; op.set(k, (op.get(k) || 0) + r.dur); }
  const opDays = [...op].sort((a, b) => (a[0] === 'Transit') - (b[0] === 'Transit') || String(a[0]).localeCompare(String(b[0]))).map(([k, m]) => [k, m / MIN_DAY]);
  return { opDays, byCategory: [...byCat(derived, catOf)] };
}

export function scurveSheet({ ends, planned, actual, forecast, spools, baseLabel, dataLabel }) {
  const per = (cum) => cum && cum.map((v, k) => (v == null ? null : r1(v - (k ? cum[k - 1] ?? 0 : 0))));
  const rows = (vals) => (vals ? vals.map((v) => (v == null ? null : r1(v))) : ends.map(() => null));
  const pad = (a) => [...a, ...Array(5 - a.length).fill(null)].slice(0, 5);
  return [
    ['S-Curve · weights = planned work days · written by Solvarium', null, null, null, null, null],
    ['Period end', ...pad(ends.map((e) => e.label + (e.kind === 'data' ? ' (data date)' : e.kind === 'forecast' ? ' (forecast)' : '')))],
    ['Planned period %', ...pad(rows(per(planned)))],
    [`Planned cum. % (${baseLabel})`, ...pad(rows(planned))],
    ['Actual period %', ...pad(rows(per(actual)))],
    ['Actual cum. %', ...pad(rows(actual))],
    [`Forecast cum. % (${dataLabel})`, ...pad(rows(forecast))],
    ['Actual - planned, pts', ...pad(planned ? ends.map((e, k) => (actual[k] == null ? null : r1(r1(actual[k]) - r1(planned[k])))) : ends.map(() => null))],
    ['Spools completed', ...pad(ends.map((e, k) => spools.done[k] ?? (e.kind === 'forecast' ? spools.forecast : null)))],
    ['Spools cumulative', ...pad(spools.cum)],
  ];
}
export function scurveWrite(sheetNames, values) {
  const ops = [];
  if (sheetNames.includes('S-Curve')) {
    if (sheetNames.includes('S-Curve (typed)')) throw new Error("the book already holds 'S-Curve (typed)'; rename it before writing");
    ops.push({ op: 'rename', from: 'S-Curve', to: 'S-Curve (typed)' }, { op: 'hide', sheet: 'S-Curve (typed)' });
  }
  ops.push({ op: 'sheet', name: 'S-Curve', range: 'A1:F10', values }, { op: 'chart', sheet: 'S-Curve', range: 'A2:F10', kind: 'bar+line', anchor: 'A12:F40' });
  return ops;
}
