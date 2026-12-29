// XLG-40..49 the DSV book Dashboard (board 31) and S-curve (board 32), computed from the Gantt cut-offs, the Spools register and the
// Logbook instead of typed copies. Pure; moments are integer minutes (dsvTime.js), percentages 0..100, weights in planned work days.
import { MIN_DAY, fmtMin } from './dsvTime.ts';
import { punchSummary } from './dsvRegisters.ts';
import { engineApi } from '../../engine/engineApi.js';
import {
  wasmDsvActualCurve,
  wasmDsvForecastCurve,
  wasmDsvPlannedCurve,
  wasmDsvSpoolCurve,
} from '../../engine/analysisWasmBridge.ts';

type AnyRecord = Record<string, any>;

export interface DsvDashStep {
  sealine: string;
  code: string;
  desc: string;
  spool?: string;
  weight: number;
  prog10: number;
  prog14: number;
  shutdown?: string;
  pStart?: number | null;
  pFinish?: number | null;
  aStart?: number | null;
  aFinish?: number | null;
  fStart?: number | null;
  fFinish?: number | null;
}

export interface DsvDashStepRow extends DsvDashStep {
  start: number | null | undefined;
  startFc: boolean;
  complete: number | null | undefined;
  completeFc: boolean;
  days: number | null;
  prev: number;
  today: number;
  cum: number;
  overall: number;
}

export interface DsvStepTableResult {
  blocks: Array<{
    sealine: string;
    name: string;
    shutdown?: string;
    weight: number;
    pct: number;
    prevPct: number;
    overall: number;
    steps: DsvDashStepRow[];
  }>;
  total: { weight: number; pct: number; prevPct: number };
}

export interface DsvDashboardCell {
  ref: string;
  v: string | number;
  topic: string;
  kind: 'text' | 'number' | 'date';
}

export interface DsvPeriodEnd {
  at: number;
  label: string;
  kind: 'month' | 'data' | 'forecast';
}

const dayOf = (t: number): number => Math.floor(t / MIN_DAY) * MIN_DAY;
const frac = (t: number, a: number, b: number): number => (t <= a ? 0 : t >= b || b <= a ? 1 : (t - a) / (b - a));
const r1 = (x: number): number => Math.round(x * 10) / 10;

export function weighted<T extends { weight: number }>(items: T[], pct: (item: T) => number): number {
  const w = items.reduce((a, s) => a + s.weight, 0);
  return w ? items.reduce((a, s) => a + s.weight * pct(s), 0) / w : 0;
}

export function stepTable(steps: DsvDashStep[], sealines: Array<{ id: string; name: string; shutdown?: string }>): DsvStepTableResult {
  const W = steps.reduce((a, s) => a + s.weight, 0);
  const row = (s: DsvDashStep): DsvDashStepRow => ({
    ...s, start: s.aStart ?? s.fStart, startFc: s.aStart == null, complete: s.aFinish ?? s.fFinish, completeFc: s.aFinish == null,
    days: s.aStart != null && s.aFinish != null ? (s.aFinish - s.aStart) / MIN_DAY : null, prev: s.prog10, today: s.prog14 - s.prog10, cum: s.prog14,
    overall: (s.weight * s.prog14) / W,
  });
  const blocks = sealines.map((sl) => {
    const own = steps.filter((s) => s.sealine === sl.id), weight = own.reduce((a, s) => a + s.weight, 0), pct = weighted(own, (s) => s.prog14);
    return { sealine: sl.id, name: sl.name, shutdown: sl.shutdown, weight, pct, prevPct: weighted(own, (s) => s.prog10), overall: (weight * pct) / W, steps: own.map(row) };
  });
  return { blocks, total: { weight: W, pct: weighted(steps, (s) => s.prog14), prevPct: weighted(steps, (s) => s.prog10) } };
}

export const dprNo = (dataDate: number, firstDay: number): number => Math.floor((dataDate - dayOf(firstDay)) / MIN_DAY) + 1;

const byCat = (derived: Array<{ start: number; end: number; type: string }>, catOf: (t: string) => string, from = -Infinity, to = Infinity): Map<string, number> => {
  const m = new Map<string, number>();
  for (const r of derived) {
    const a = Math.max(r.start, from), b = Math.min(r.end, to);
    if (b > a) m.set(catOf(r.type), (m.get(catOf(r.type)) || 0) + b - a);
  }
  return m;
};

export function dashKpis({ table, cutoff, prevCutoff, derived, catOf, logEnd }: {
  table: DsvStepTableResult;
  cutoff: { done: number; tasks: number; finish: number };
  prevCutoff?: { finish: number } | null;
  derived: Array<{ start: number; end: number; type: string }>;
  catOf: (t: string) => string;
  logEnd: number;
}) {
  const cats = byCat(derived, catOf), totalMin = [...cats.values()].reduce((a, b) => a + b, 0), firstDay = dayOf(derived[0].start);
  const share = (c: string): { min: number; pct: number } => ({ min: cats.get(c) || 0, pct: totalMin ? ((cats.get(c) || 0) / totalMin) * 100 : 0 });
  return {
    complete: table.total.pct, rows: [cutoff.done, cutoff.tasks], deltaPts: table.total.pct - table.total.prevPct,
    finish: cutoff.finish, finishDeltaD: prevCutoff ? Math.round((cutoff.finish - prevCutoff.finish) / MIN_DAY) : null,
    firstDay, campaignDays: (dayOf(cutoff.finish) - firstDay) / MIN_DAY + 1, loggedDays: (dayOf(logEnd - 1) - firstDay) / MIN_DAY + 1, totalMin,
    operational: share('Operational'), weather: { ...share('Weather'), days: (cats.get('Weather') || 0) / MIN_DAY },
    standby: [cats.get('Standby (Operator)') || 0, cats.get('Standby (Contractor)') || 0],
  };
}

export function dprBlock({ derived, catOf, table, punch, dataDate, dueBy }: {
  derived: Array<{ start: number; end: number; type: string }>;
  catOf: (t: string) => string;
  table: DsvStepTableResult;
  punch: AnyRecord[];
  dataDate: number;
  dueBy: number;
}) {
  const rows = table.blocks.flatMap((b) => b.steps);
  const moved = rows.filter((s) => s.today > 0 && s.cum < 100).sort((a, b) => b.weight * b.today - a.weight * a.today);
  const open = rows.filter((s) => s.cum < 100 && s.fFinish != null);
  return {
    past: { byCat: byCat(derived, catOf, dataDate - MIN_DAY, dataDate), mover: moved[0] || null },
    next: open.filter((s) => s.fStart! < dataDate + MIN_DAY && s.fFinish! > dataDate),
    lookahead: open.filter((s) => s.fStart! >= dataDate + MIN_DAY && s.fStart! <= dataDate + 3 * MIN_DAY),
    concerns: punchSummary(punch as any, { dueBy }),
  };
}

const hrs = (m: number): number => r1(m / 60);
export function dprText(b: ReturnType<typeof dprBlock>): string[] {
  const p = b.past, m = p.mover;
  return [
    `Logbook: Operational ${hrs(p.byCat.get('Operational') || 0)} h, Weather ${hrs(p.byCat.get('Weather') || 0)} h` + (m ? `; ${m.code} ${m.prev} to ${m.cum}%` : ''),
    'Gantt: ' + (b.next.map((s) => `${s.sealine} ${s.code} ${s.desc}`).join('; ') || 'no step due'),
    'Lookahead 3 d: ' + (b.lookahead.map((s) => `${s.sealine} ${s.code} ${s.desc}`).join('; ') || 'no step starts'),
    `Punch list: ${b.concerns.open} open, ${b.concerns.dueBy.length} due by ${b.concerns.dueBy.join(', ') || '-'}`,
  ];
}

const SL04_FIRST = 8, COUNT_FIRST = 23;
export function dashboardCells({ table, register, kpis, dpr, dataDate }: {
  table: DsvStepTableResult;
  register: { byLine: Map<string, AnyRecord>; total: AnyRecord };
  kpis: ReturnType<typeof dashKpis>;
  dpr: ReturnType<typeof dprBlock>;
  dataDate: number;
}): DsvDashboardCell[] {
  const c: DsvDashboardCell[] = [];
  const add = (ref: string, v: string | number, topic: string, kind: 'text' | 'number' | 'date' = typeof v === 'string' ? 'text' : 'number'): void => { c.push({ ref, v, topic, kind }); };
  add('M2', dayOf(dataDate), 'today', 'date');
  add('AB2', dprNo(dataDate, kpis.firstDay), 'today');
  const dmy = (t: number): string => fmtMin(t, { time: false }) + '-' + new Date(t * 60000).getUTCFullYear();
  add('AB4', `${dmy(kpis.firstDay)} to ${dmy(kpis.finish)} (${kpis.campaignDays} Days)`, 'span');
  const b4 = table.blocks.find((b) => b.sealine === 'SL-04')!;
  b4.steps.forEach((s, k) => {
    const r = SL04_FIRST + k;
    if (!s.startFc && s.start != null) add('M' + r, s.start, 'dates', 'date');
    if (!s.completeFc && s.complete != null) add('N' + r, s.complete, 'dates', 'date');
    add('R' + r, s.prev, 'snapshot'); add('S' + r, s.today, 'snapshot');
  });
  add('R21', b4.pct, 'average');
  const lines = [...register.byLine.entries()], cnt = (x: [number, number]): string => `${x[0]} / ${x[1]}`;
  ([...lines, ['Total', register.total]] as Array<[string, AnyRecord]>).forEach(([sl, b], k) => {
    const r = COUNT_FIRST + k;
    add('I' + r, `${b.scope} · ${b.done} · ${b.remaining}`, 'counts'); add('M' + r, cnt(b.export), 'counts');
    add('N' + r, cnt(b.receiving), 'counts'); add('Q' + r, cnt(b.removals), 'counts');
    if (sl === 'SL-04') add('AF8', `Receiving Done ${cnt(b.receiving)}`, 'counts');
  });
  dprText(dpr).forEach((t, k) => add('AD' + (12 + k), t, 'dpr'));
  return c;
}

const differs = (typed: unknown, cell: DsvDashboardCell, tolMin: number): boolean => (cell.kind === 'date' ? Math.abs(+(typed as number) - (cell.v as number)) > tolMin
  : cell.kind === 'number' ? !(Math.abs(+(typed as number) - (cell.v as number)) <= 0.05) : String(typed).trim() !== cell.v);

export function staleCheck(
  sheet: Map<string, { v?: unknown; f?: string }>,
  cells: DsvDashboardCell[],
  { tolMin = 60 }: { tolMin?: number } = {},
): { findings: Array<{ topic: string; cells: Array<{ ref: string; typed: unknown; computed: string | number }> }>; fills: string[] } {
  const groups = new Map<string, Array<{ ref: string; typed: unknown; computed: string | number }>>(), fills: string[] = [];
  for (const cell of cells) {
    const t = sheet.get(cell.ref);
    if (!t || t.v == null || t.v === '') { fills.push(cell.ref); continue; }
    if (!(/TODAY\(|NOW\(/i.test(t.f || '') || differs(t.v, cell, tolMin))) continue;
    if (!groups.has(cell.topic)) groups.set(cell.topic, []);
    groups.get(cell.topic)!.push({ ref: cell.ref, typed: t.f || t.v, computed: cell.v });
  }
  return { findings: [...groups].map(([topic, c]) => ({ topic, cells: c })), fills };
}

export function writePlan(
  sheet: Map<string, { v?: unknown; f?: string }>,
  cells: DsvDashboardCell[],
  { decisions = {}, tolMin = 60 }: { decisions?: Record<string, string>; tolMin?: number } = {},
): Array<{ op: 'set'; ref: string; v: string | number | undefined; note?: string } | { op: 'note'; ref: string; note: string }> {
  const { findings, fills } = staleCheck(sheet, cells, { tolMin });
  const v = new Map(cells.map((c) => [c.ref, c.v]));
  const ops: Array<{ op: 'set'; ref: string; v: string | number | undefined; note?: string } | { op: 'note'; ref: string; note: string }> = fills.map((ref) => ({ op: 'set', ref, v: v.get(ref) }));
  for (const f of findings) for (const x of f.cells) {
    const note = `Solvarium: typed ${x.typed}; computed ${x.computed}`;
    ops.push((decisions[f.topic] || 'use') === 'keep' ? { op: 'note', ref: x.ref, note } : { op: 'set', ref: x.ref, v: x.computed, note });
  }
  return ops;
}

const monthEnd = (t: number): number => { const d = new Date(t * 60000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / 60000; };
export function periodEnds({ firstDay, dataDate, finish }: { firstDay: number; dataDate: number; finish: number }): DsvPeriodEnd[] {
  const out: DsvPeriodEnd[] = [];
  let t = monthEnd(firstDay);
  if (t - firstDay < 15 * MIN_DAY) t = monthEnd(t);
  for (; t < dataDate; t = monthEnd(t)) out.push({ at: t, label: fmtMin(t - 1, { time: false }), kind: 'month' });
  out.push({ at: dataDate, label: fmtMin(dataDate, { time: false }), kind: 'data' });
  const f = monthEnd(finish);
  if (finish > dataDate) out.push({ at: f, label: fmtMin(f - 1, { time: false }), kind: 'forecast' });
  return out;
}

export function plannedCurve(steps: DsvDashStep[] | null | undefined, ends: DsvPeriodEnd[]): number[] | null {
  if (!steps || !steps.length || steps.some((s) => s.pStart == null || s.pFinish == null)) return null;
  if (ends.length > 0 && engineApi.enabled()) {
    const n = steps.length;
    const weights = new Float64Array(n);
    const pStarts = new Float64Array(n);
    const pFinishes = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      weights[i] = steps[i].weight;
      pStarts[i] = steps[i].pStart!;
      pFinishes[i] = steps[i].pFinish!;
    }
    const endAts = new Float64Array(ends.length);
    for (let j = 0; j < ends.length; j++) endAts[j] = ends[j].at;
    const wRes = wasmDsvPlannedCurve(weights, pStarts, pFinishes, endAts);
    if (wRes) return Array.from(wRes);
  }
  return ends.map((e) => weighted(steps, (s) => 100 * frac(e.at, s.pStart!, s.pFinish!)));
}
export function actualCurve(points: Array<{ at: number; pct: number }>, ends: DsvPeriodEnd[], dataDate: number): Array<number | null> {
  if (points.length > 0 && ends.length > 0 && engineApi.enabled()) {
    const m = points.length;
    const ptAts = new Float64Array(m);
    const ptPcts = new Float64Array(m);
    for (let i = 0; i < m; i++) {
      ptAts[i] = points[i].at;
      ptPcts[i] = points[i].pct;
    }
    const endAts = new Float64Array(ends.length);
    for (let j = 0; j < ends.length; j++) endAts[j] = ends[j].at;
    const wRes = wasmDsvActualCurve(ptAts, ptPcts, endAts, dataDate);
    if (wRes) {
      const out: Array<number | null> = new Array(wRes.length);
      for (let j = 0; j < wRes.length; j++) out[j] = Number.isNaN(wRes[j]) ? null : wRes[j];
      return out;
    }
  }
  const pts = points.slice().sort((a, b) => a.at - b.at);
  return ends.map((e) => {
    if (e.at > dataDate) return null;
    let k = pts.findIndex((p) => p.at >= e.at);
    if (k < 0) k = pts.length - 1;
    const b = pts[k], a = pts[k - 1];
    return !a || b.at <= e.at ? b.pct : a.pct + (b.pct - a.pct) * frac(e.at, a.at, b.at);
  });
}
export function forecastCurve(steps: DsvDashStep[], ends: DsvPeriodEnd[], dataDate: number): Array<number | null> {
  if (steps.length > 0 && ends.length > 0 && engineApi.enabled()) {
    const n = steps.length;
    const weights = new Float64Array(n);
    const prog14 = new Float64Array(n);
    const fStarts = new Float64Array(n);
    const fFinishes = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      weights[i] = steps[i].weight;
      prog14[i] = steps[i].prog14;
      fStarts[i] = steps[i].fStart != null ? steps[i].fStart! : Number.NaN;
      fFinishes[i] = steps[i].fFinish != null ? steps[i].fFinish! : Number.NaN;
    }
    const endAts = new Float64Array(ends.length);
    for (let j = 0; j < ends.length; j++) endAts[j] = ends[j].at;
    const wRes = wasmDsvForecastCurve(weights, prog14, fStarts, fFinishes, endAts, dataDate);
    if (wRes) {
      const out: Array<number | null> = new Array(wRes.length);
      for (let j = 0; j < wRes.length; j++) out[j] = Number.isNaN(wRes[j]) ? null : wRes[j];
      return out;
    }
  }
  return ends.map((e) => (e.at < dataDate ? null : weighted(steps, (s) => s.prog14 + (100 - s.prog14) * (s.prog14 >= 100 ? 0 : frac(e.at, Math.max(s.fStart ?? dataDate, dataDate), s.fFinish ?? dataDate)))));
}
export function spoolCurve(rows: Array<{ status: string; date: number }>, ends: DsvPeriodEnd[], dataDate: number): { done: Array<number | null>; forecast: number; cum: number[] } {
  if (ends.length > 0 && engineApi.enabled()) {
    const n = rows.length;
    const statuses = new Uint8Array(n);
    const dates = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const st = rows[i].status;
      statuses[i] = st === 'installed' || st === 'recovered' ? 1 : 0;
      dates[i] = rows[i].date;
    }
    const endAts = new Float64Array(ends.length);
    for (let j = 0; j < ends.length; j++) endAts[j] = ends[j].at;
    const wRes = wasmDsvSpoolCurve(statuses, dates, endAts, dataDate);
    if (wRes) {
      const k = ends.length;
      const forecast = wRes[0];
      const done: Array<number | null> = new Array(k);
      const cum: number[] = new Array(k);
      for (let j = 0; j < k; j++) {
        done[j] = wRes[1 + j] < 0 ? null : wRes[1 + j];
        cum[j] = wRes[1 + k + j];
      }
      return { done, forecast, cum };
    }
  }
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

export function logCharts(
  derived: Array<{ type: string; platform: string; dur: number; start: number; end: number }>,
  catOf: (t: string) => string,
  { transitType = 'Intra-field transit' }: { transitType?: string } = {},
): { opDays: Array<[string, number]>; byCategory: Array<[string, number]> } {
  const op = new Map<string, number>();
  for (const r of derived) if (catOf(r.type) === 'Operational') { const k = r.type === transitType ? 'Transit' : r.platform; op.set(k, (op.get(k) || 0) + r.dur); }
  const opDays: Array<[string, number]> = [...op].sort((a, b) => Number(a[0] === 'Transit') - Number(b[0] === 'Transit') || String(a[0]).localeCompare(String(b[0]))).map(([k, m]) => [k, m / MIN_DAY]);
  return { opDays, byCategory: [...byCat(derived, catOf)] };
}

export function scurveSheet({ ends, planned, actual, forecast, spools, baseLabel, dataLabel }: {
  ends: DsvPeriodEnd[];
  planned: number[] | null;
  actual: Array<number | null>;
  forecast: Array<number | null>;
  spools: { done: Array<number | null>; forecast: number; cum: number[] };
  baseLabel: string;
  dataLabel: string;
}): Array<Array<string | number | null>> {
  const per = (cum: Array<number | null> | null): Array<number | null> | null =>
    cum && cum.map((v, k) => (v == null ? null : r1(v - (k ? cum[k - 1] ?? 0 : 0))));
  const rows = (vals: Array<number | null> | null): Array<number | null> =>
    (vals ? vals.map((v) => (v == null ? null : r1(v))) : ends.map(() => null));
  const pad = <T,>(a: T[]): Array<T | null> => [...a, ...Array(5 - a.length).fill(null)].slice(0, 5);
  return [
    ['S-Curve · weights = planned work days · written by Solvarium', null, null, null, null, null],
    ['Period end', ...pad(ends.map((e) => e.label + (e.kind === 'data' ? ' (data date)' : e.kind === 'forecast' ? ' (forecast)' : '')))],
    ['Planned period %', ...pad(rows(per(planned)))],
    [`Planned cum. % (${baseLabel})`, ...pad(rows(planned))],
    ['Actual period %', ...pad(rows(per(actual)))],
    ['Actual cum. %', ...pad(rows(actual))],
    [`Forecast cum. % (${dataLabel})`, ...pad(rows(forecast))],
    ['Actual - planned, pts', ...pad(planned ? ends.map((_e, k) => (actual[k] == null ? null : r1(r1(actual[k]!) - r1(planned[k])))) : ends.map(() => null))],
    ['Spools completed', ...pad(ends.map((e, k) => spools.done[k] ?? (e.kind === 'forecast' ? spools.forecast : null)))],
    ['Spools cumulative', ...pad(spools.cum)],
  ];
}

export function scurveWrite(sheetNames: string[], values: Array<Array<string | number | null>>): Array<Record<string, unknown>> {
  const ops: Array<Record<string, unknown>> = [];
  if (sheetNames.includes('S-Curve')) {
    if (sheetNames.includes('S-Curve (typed)')) throw new Error("the book already holds 'S-Curve (typed)'; rename it before writing");
    ops.push({ op: 'rename', from: 'S-Curve', to: 'S-Curve (typed)' }, { op: 'hide', sheet: 'S-Curve (typed)' });
  }
  ops.push({ op: 'sheet', name: 'S-Curve', range: 'A1:F10', values }, { op: 'chart', sheet: 'S-Curve', range: 'A2:F10', kind: 'bar+line', anchor: 'A12:F40' });
  return ops;
}
