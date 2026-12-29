// PLV book, KP Gantt (canvas row 9, board 41, cards XLG-80..84). Pure; moments in minutes (fieldTime.js), KP in km, joint length in m.
import { DAY, round } from './fieldTime.js';
import { fileName, sheetName } from './fieldIssue.ts';

export interface PlvKpLine {
  line: string;
  sealine?: string;
  from?: string;
  to?: string;
  size?: string;
  kpFrom: number;
  kpTo: number;
  joints: number;
  jointLen: number;
}

export interface PlvKpRowInput {
  id: string;
  line?: string;
  kind: string;
  text?: string;
  kpFrom?: number;
  kpTo?: number;
  [key: string]: unknown;
}

export interface PlvShiftEntry {
  day: number;
  line?: string;
  joints: number;
}

export interface PlvLayForecastInput {
  cutoff: number;
  remaining: number;
  rate: number;
  onDeck: number;
  lineLeft: number;
  nextArrival?: number | null;
  fixedH: number;
}

export const PLV_SHEETS: Array<string | null> = ['Settings', null, 'KES Dashboard', 'S-Curve', 'Logbook', 'Lay Log', 'Pipe Tally', 'Cargo & Shipments', 'Crossings', 'A&R Log', 'Punch List', 'Final Deliverables', 'Change Log'];

export function plvBook({ project = 'P1', vessel = 'Kestrel', code = 'KES', cutoff, rev = 0 }: {
  project?: string;
  vessel?: string;
  code?: string;
  cutoff: number;
  rev?: number;
}): { name: string; sheets: string[] } {
  return { name: fileName({ project, type: 'PLB', vessel, kind: 'Pipelay', cutoff, rev }), sheets: PLV_SHEETS.map((s) => s ?? sheetName(code, cutoff)) };
}

const kp3 = (x: number): string => x.toFixed(3);
export const jointsOf = (km: number, jointLen: number): number => Math.round(km * 1000 / jointLen);
export function labelOf(r: PlvKpRowInput): string {
  if (r.kind === 'lay') return `Lay KP ${kp3(r.kpFrom!)} to ${kp3(r.kpTo!)}`;
  if (r.kind === 'crossing') return `Crossing ${r.id} at KP ${kp3(r.kpFrom!)}`;
  return r.text || r.id;
}

export function kpRows(rows: PlvKpRowInput[], lines: PlvKpLine[]) {
  const out: Array<Record<string, unknown>> = [], byLine = new Map(lines.map((l) => [l.line, l]));
  let last: string | undefined | null = null;
  for (const r of rows) {
    const L = r.line ? byLine.get(r.line) : undefined;
    if (r.line !== last && L) out.push({ id: null, line: L.line, kind: 'line', label: `${L.line} ${L.sealine} ${L.from}-${L.to} ${L.size}`, kpFrom: L.kpFrom, kpTo: L.kpTo, km: round(L.kpTo - L.kpFrom, 3), joints: L.joints });
    last = r.line;
    const km = r.kind === 'lay' ? round(r.kpTo! - r.kpFrom!, 3) : null;
    out.push({ ...r, km, joints: km == null || !L ? null : jointsOf(km, L.jointLen), label: labelOf(r) });
  }
  return out;
}

export function setKp<T extends PlvKpRowInput>(rows: T[], id: string, { kpFrom, kpTo }: { kpFrom?: number; kpTo?: number }): T[] {
  return rows.map((r) => (r.id !== id ? r : { ...r, kpFrom: kpFrom ?? r.kpFrom, kpTo: kpTo ?? r.kpTo }));
}

export const layDays = (km: number, jointLen: number, rate: number): number => km * 1000 / jointLen / rate;

export function rollingRate(shifts: PlvShiftEntry[], cutoff: number, n = 7): { joints: number; days: number; rate: number } {
  const d1 = cutoff / DAY, sum = shifts.filter((s) => s.day >= d1 - n && s.day < d1).reduce((a, s) => a + s.joints, 0);
  return { joints: sum, days: n, rate: sum / n };
}

export function layForecast({ cutoff, remaining, rate, onDeck, lineLeft, nextArrival, fixedH }: PlvLayForecastInput): { end: number; hold: number; stockOut: number } {
  if (!(rate > 0)) throw new Error('plvKp: lay rate must be above 0 joints per day');
  const stockOut = cutoff + onDeck / rate * DAY;
  const hold = lineLeft > onDeck && nextArrival != null ? Math.max(0, nextArrival - stockOut) : 0;
  return { end: cutoff + remaining / rate * DAY + hold + fixedH * 60, hold, stockOut };
}

export function scenarios({ plan, target, allowance, rolling, ...f }: Omit<PlvLayForecastInput, 'rate'> & { plan: number; target: number; allowance: number; rolling: number }) {
  return ([['plan', plan], ['rolling', rolling], ['target', round(target * (1 - allowance), 1)]] as Array<[string, number]>).map(([id, rate]) => ({ id, rate, ...layForecast({ ...f, rate }) }));
}

export function startGates<T extends { line: string; state: string }>(gates: T[], line: string): { line: string; ready: boolean; open: T[] } {
  const open = gates.filter((g) => g.line === line && g.state !== 'closed');
  return { line, ready: open.length === 0, open };
}

export function arTicks(
  events: Array<{ id: string; line: string; joint: number; critical?: boolean }>,
  rows: PlvKpRowInput[],
  lines: Array<{ line: string; jointLen: number }>,
) {
  const len = new Map(lines.map((l) => [l.line, l.jointLen]));
  return events.map((e) => {
    const kp = round(e.joint * len.get(e.line)! / 1000, 3);
    const row = rows.find((r) => r.kind === 'lay' && r.line === e.line && kp >= r.kpFrom! && kp <= r.kpTo!);
    return { id: e.id, line: e.line, kp, row: row ? row.id : null, critical: e.critical };
  });
}

export function kpStrip({ lines, shifts, baseline, cutoff }: {
  lines: PlvKpLine[];
  shifts: PlvShiftEntry[];
  baseline: Array<{ line: string; kind: string; t0: number; t1: number; joints: number }>;
  cutoff: number;
}) {
  const part = (x: { t0: number; t1: number; joints: number }): number => x.joints * Math.min(1, Math.max(0, (cutoff - x.t0) / (x.t1 - x.t0)));
  return lines.map((L) => {
    const laid = shifts.filter((s) => s.line === L.line && s.day * DAY < cutoff).reduce((a, s) => a + s.joints, 0);
    const plan = baseline.filter((x) => x.line === L.line && x.kind === 'lay').reduce((a, x) => a + part(x), 0);
    const kp = (j: number): number => round(Math.min(L.kpTo, L.kpFrom + j * L.jointLen / 1000), 3);
    return { line: L.line, laid, kp: kp(laid), kpTo: L.kpTo, baselineKp: kp(plan) };
  });
}
