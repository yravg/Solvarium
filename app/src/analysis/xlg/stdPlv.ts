// XLG-153..156 PLV profile of the report standard (board 59): section 5 of a pipelay vessel's DPR. Pure; lengths as integer metres or
// decimetres (joint length 12.2 m = 122 dm, stored once per line), rates half up, so JS and Rust agree.
import { atMoment, isoOf } from './fieldUtil.js';
import { classRollup, DOWNTIME_CLASSES, CLASSES, opMinutes, parseCode, rowMin } from './stdCore.js';

export interface PlvProductionShift {
  shift: '06-18' | '18-06' | string;
  joints: number;
  fjc: number;
  ndt: number;
  accepted: number;
  repairs: number;
}

export interface PlvLineVersion {
  line: string;
  size: string;
  joints: number;
  note?: string;
}

export interface PlvLaidRecord {
  joints: number;
  repairs: number;
  layMin: number;
}

export interface PlvSpecialOpInput {
  type: string;
  id: string;
  kp?: number;
  line?: string;
  status?: string;
  abandon?: string | null;
  recover?: string | null;
  detail?: string;
  [key: string]: unknown;
}

export interface PlvLogEntry {
  code: string;
  line?: string;
  party?: string;
  from?: string;
  [key: string]: unknown;
}

const rdiv = (a: number, b: number): number => Math.floor((2 * a + b) / (2 * b));
const m10 = (dm: number): number => rdiv(dm, 10);
const SHIFTS: Record<string, [number, number]> = { '06-18': [0, 720], '18-06': [720, 1440] };

export function production({ line, laidBefore, shifts, log = [] }: { line: string; laidBefore: number; shifts: PlvProductionShift[]; log?: PlvLogEntry[] }, { jointDm = 122 }: { jointDm?: number } = {}) {
  let laid = laidBefore;
  const rows = shifts.map((s) => {
    const [a, b] = SHIFTS[s.shift] || [0, 1440];
    const min = opMinutes(log.filter((r) => !r.line || r.line === line), 'OP.LAY', { fromMin: a, toMin: b }) as number;
    const from = m10(laid * jointDm); laid += s.joints;
    return {
      line, shift: s.shift, joints: s.joints, metres: s.joints * jointDm / 10, kpFrom: from / 1000, kpTo: m10(laid * jointDm) / 1000,
      prodH: Math.round(min / 6) / 10, jph: min ? rdiv(s.joints * 600, min) / 10 : 0, fjc: s.fjc, ndt: s.ndt, accepted: s.accepted, repairs: s.repairs,
    };
  });
  const sum = (k: 'joints' | 'fjc' | 'ndt' | 'accepted' | 'repairs'): number => rows.reduce((x, r) => x + r[k], 0);
  const joints = sum('joints'), min = rows.reduce((x, r) => x + Math.round(r.prodH * 60), 0);
  return {
    rows,
    day: {
      joints, metres: joints * jointDm / 10, kpFrom: rows.length ? rows[0].kpFrom : null, kpTo: rows.length ? rows[rows.length - 1].kpTo : null,
      prodH: Math.round(min / 6) / 10, jph: min ? rdiv(joints * 600, min) / 10 : 0, fjc: sum('fjc'), ndt: sum('ndt'), accepted: sum('accepted'), repairs: sum('repairs'),
    },
  };
}

export const repairRate = (repairs: number, welded: number): number => (welded ? rdiv(repairs * 1000, welded) / 10 : 0);

export function lineQuantity(versions: PlvLineVersion[], laid: Record<string, PlvLaidRecord> = {}, { jointDm = 122 }: { jointDm?: number } = {}) {
  const latest = new Map<string, PlvLineVersion>(), history = new Map<string, number[]>();
  for (const v of versions) { latest.set(v.line, v); history.set(v.line, [...(history.get(v.line) || []), v.joints]); }
  const rows = [...latest.values()].map((v) => {
    const l = laid[v.line] || { joints: 0, repairs: 0, layMin: 0 };
    return {
      line: v.line, size: v.size, joints: v.joints, versions: history.get(v.line)!, note: v.note || '', km: m10(v.joints * jointDm) / 1000,
      laid: l.joints, laidKm: m10(l.joints * jointDm) / 1000, balance: v.joints - l.joints, repairs: l.repairs, rate: l.joints ? repairRate(l.repairs, l.joints) : null,
      layDays: Math.round(l.layMin / 144) / 10, perDay: l.layMin ? rdiv(l.joints * 1440, l.layMin) : null,
    };
  });
  const s = (k: 'joints' | 'laid' | 'balance' | 'repairs'): number => rows.reduce((x, r) => x + r[k], 0);
  const joints = s('joints'), laidJ = s('laid');
  return {
    rows,
    total: {
      joints, km: m10(joints * jointDm) / 1000, laid: laidJ, laidKm: m10(laidJ * jointDm) / 1000, balance: s('balance'), repairs: s('repairs'),
      rate: repairRate(s('repairs'), laidJ), laidPct: joints ? rdiv(laidJ * 100, joints) : 0,
    },
  };
}

export function balanceDays(balance: number, avg7: number, cutoff: string): { days: number | null; forecast: string | null } {
  if (!(avg7 > 0)) return { days: null, forecast: null };
  const t = (atMoment(cutoff) as number) + Math.round(balance / avg7 * 1440);
  return { days: Math.round(balance / avg7 * 10) / 10, forecast: isoOf(Math.floor(t / 1440)) as string };
}

export const SPECIAL_TYPES = ['start-up', 'A&R', 'crossing', 'lay-down', 'riser'] as const;
export function specialOps<T extends PlvSpecialOpInput>(ops: T[]) {
  return ops.map((o) => {
    const a = atMoment(o.abandon) as number | null, r = atMoment(o.recover) as number | null;
    return { ...o, known: (SPECIAL_TYPES as readonly string[]).includes(o.type), hours: o.type === 'A&R' && a != null && r != null ? Math.round((r - a) / 6) / 10 : null };
  });
}

export function anchorPattern<T extends { id: string }>(anchors: T[], log: PlvLogEntry[]) {
  const runs = log.map((r) => ({ r, p: parseCode(r.code) as { cls: string; op: string; sub: string } | null }))
    .filter((x): x is { r: PlvLogEntry; p: { cls: string; op: string; sub: string } } => Boolean(x.p && x.p.cls === 'OP' && x.p.op === 'ANCH'))
    .map(({ r, p }) => ({ anchor: p.sub, by: r.party || '', at: r.from, min: rowMin(r) as number }));
  return anchors.map((a) => { const run = runs.filter((x) => x.anchor === a.id); return { ...a, runs: run, status: run.length ? 're-run' : 'deployed' }; });
}

export const BD_SUBCODES: Record<string, string> = { ANCH: 'anchor winch', TENS: 'tensioner', AR: 'A&R winch', CONV: 'conveyor', WELD: 'welding', NDT: 'crawler', FJC: 'coating', REP: 'weld repair' };
export function bdTotals(log: PlvLogEntry[]) {
  const min: Record<string, number> = {}, unknown: string[] = [];
  let total = 0;
  for (const r of log) {
    const p = parseCode(r.code) as { cls: string; op: string } | null;
    if (!p || p.cls !== 'BD') continue;
    const m = rowMin(r) as number;
    total += m;
    if (!BD_SUBCODES[p.op]) unknown.push(r.code);
    min[p.op] = (min[p.op] || 0) + m;
  }
  const h = (m: number): number => Math.round(m / 60 * 100) / 100;
  return { bySub: Object.fromEntries(Object.entries(min).map(([k, v]) => [k, h(v)])), total: h(total), unknown };
}

export function plvKpis({ versions, laid, log, calendarH, dayJoints = [] }: {
  versions: PlvLineVersion[];
  laid: Record<string, PlvLaidRecord>;
  log: PlvLogEntry[];
  calendarH: number;
  dayJoints?: number[];
}) {
  const q = lineQuantity(versions, laid), cl = (classRollup(log) as { hours: Record<string, number> }).hours;
  const down = (DOWNTIME_CLASSES as string[]).reduce((a, c) => a + Math.round(cl[c] * 60), 0);
  const layMin = Object.values(laid).reduce((a, l) => a + l.layMin, 0), cal = calendarH * 60;
  return {
    perDay: q.rows.map((r) => r.perDay), peak: dayJoints.length ? Math.max(...dayJoints) : null,
    kmPerLayDay: layMin ? Math.round(q.total.laidKm * 1440 / layMin * 1000) / 1000 : null,
    rate: q.total.rate, downtimePct: rdiv(down * 1000, cal) / 10, weatherPct: rdiv(Math.round(cl.WX * 60) * 1000, cal) / 10,
    joints: q.total.laid, km: q.total.laidKm,
  };
}

export function heronPrints(log: PlvLogEntry[]) {
  const coded = new Map<string, { code: string; wpk: string; sub: string; min: number }>();
  const classes = CLASSES as Array<{ code: string; name: string }>;
  const names = Object.fromEntries(classes.map((c) => [c.code, c.name]));
  const op = new Map<string, number>();
  for (const r of log) {
    const p = parseCode(r.code) as { cls: string; op: string; sub: string } | null;
    if (!p) continue;
    const k = r.code, m = rowMin(r) as number;
    coded.set(k, { code: p.cls, wpk: p.op, sub: p.sub, min: ((coded.get(k) || { min: 0 }).min || 0) + m });
    op.set(p.cls, (op.get(p.cls) || 0) + m);
  }
  const h = (m: number): number => Math.round(m / 60 * 100) / 100, sum = (it: Iterable<number>): number => [...it].reduce((a, b) => a + b, 0);
  return {
    operator: classes.filter((c) => op.has(c.code)).map((c) => ({ cls: names[c.code], hours: h(op.get(c.code)!) })),
    coded: [...coded.values()].sort((a, b) => (a.code + a.wpk + a.sub < b.code + b.wpk + b.sub ? -1 : 1)).map(({ min, ...c }) => ({ ...c, hours: h(min) })),
    same: sum(op.values()) === sum([...coded.values()].map((c) => c.min)), total: h(sum(op.values())),
  };
}
