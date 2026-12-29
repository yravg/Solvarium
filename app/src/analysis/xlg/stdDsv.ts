// XLG-145..148 DSV profile of the report standard (board 57): section 5 of a diving vessel's DPR. Pure; clock times 'hh:mm' on the report
// day that starts at the cut-off (06:00), minutes as integers, weights in work days to 0.1.
import { clock, dayNo } from './fieldUtil.ts';
import { classRollup } from './stdCore.ts';
import {
  wasmStdDsvDiveLog,
  wasmStdDsvSimopsConflicts,
  wasmStdDsvSpoolProgress,
} from '../../engine/analysisWasmBridge.ts';

export interface DiveLogInput {
  no: number | string;
  diver: string;
  standby: string;
  ls: string;
  rb: string;
  lb: string;
  rs: string;
  depth: number;
  table: 'in-water' | 'SurD-O2' | string;
  task?: string;
}

export interface DiveLogRow {
  no: number | string;
  diver: string;
  standby: string;
  depth: number;
  table: string;
  task: string;
  ls: number;
  rs: number;
  bottom: number;
  inWater: number;
  surd: number;
}

export interface SatBellRun {
  date: string;
  lockOff: string;
  lockOn: string;
}

export interface SatTeam {
  team: string;
  storedOn: string;
  size: number;
  decompFrom?: string | null;
  decompDays?: number;
}

export interface SpoolProgressLine {
  sl: string;
  new: number;
  installed: number;
  removal: number;
  removed: number;
  cls: string;
  gasket: string;
  weight: number;
  pct: number;
  punch?: number;
  today?: string;
}

const off = (t: string, d0: number): number => { const c = clock(t) as number | null; return c == null ? NaN : (c - d0 + 1440) % 1440; };
export const GASKET: Record<string, string> = { '900#': 'R70', '1500#': 'R71' };

export function diveLog(dives: DiveLogInput[], { dayStart = '06:00', surdMin = 62, minIntervalMin = 600 }: { dayStart?: string; surdMin?: number; minIntervalMin?: number } = {}) {
  const d0 = clock(dayStart) as number;
  if (dives.length > 0) {
    const n = dives.length;
    const lsArr = new Float64Array(n);
    const rbArr = new Float64Array(n);
    const lbArr = new Float64Array(n);
    const rsArr = new Float64Array(n);
    const depArr = new Float64Array(n);
    const surdArr = new Uint8Array(n);
    const diverNames = new Set<string>();
    for (const d of dives) {
      const ls = off(d.ls, d0), rb = off(d.rb, d0), lb = off(d.lb, d0), rs = off(d.rs, d0);
      if (!Number.isNaN(ls) && !Number.isNaN(rb) && !Number.isNaN(lb) && !Number.isNaN(rs) && ls <= rb && rb <= lb && lb <= rs) {
        diverNames.add(d.diver);
        diverNames.add(d.standby);
      }
    }
    const sortedDivers = [...diverNames].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const diverMap = new Map<string, number>(sortedDivers.map((name, idx) => [name, idx]));
    const dIds = new Uint32Array(n);
    const sIds = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      const d = dives[i];
      lsArr[i] = off(d.ls, d0);
      rbArr[i] = off(d.rb, d0);
      lbArr[i] = off(d.lb, d0);
      rsArr[i] = off(d.rs, d0);
      depArr[i] = d.depth;
      surdArr[i] = d.table === 'SurD-O2' ? 1 : 0;
      dIds[i] = diverMap.get(d.diver) ?? sortedDivers.length;
      sIds[i] = diverMap.get(d.standby) ?? sortedDivers.length;
    }
    const w = wasmStdDsvDiveLog(lsArr, rbArr, lbArr, rsArr, depArr, surdArr, dIds, sIds, sortedDivers.length, surdMin, minIntervalMin);
    if (w) {
      const errors: Array<number | string> = [];
      const rows: DiveLogRow[] = [];
      for (let i = 0; i < n; i++) {
        const b = i * 4;
        if (w[b] === 0) { errors.push(dives[i].no); continue; }
        const d = dives[i];
        rows.push({
          no: d.no, diver: d.diver, standby: d.standby, depth: d.depth, table: d.table, task: d.task || '',
          ls: lsArr[i], rs: rsArr[i], bottom: w[b + 1], inWater: w[b + 2], surd: w[b + 3],
        });
      }
      const dBase = n * 4;
      const perDiver = sortedDivers.map((diver, idx) => {
        const b = dBase + idx * 6;
        return {
          diver, dives: w[b], inWater: w[b + 1], surd: w[b + 2], standby: w[b + 3],
          interval: Number.isNaN(w[b + 4]) ? null : w[b + 4], intervalOk: w[b + 5] !== 0,
        };
      });
      const tBase = dBase + sortedDivers.length * 6;
      return {
        dives: rows, perDiver, errors,
        totals: {
          dives: w[tBase], maxDepth: w[tBase + 1], bottom: w[tBase + 2], inWater: w[tBase + 3],
          inWaterH: w[tBase + 4], surdRuns: w[tBase + 5], surd: w[tBase + 6],
        },
      };
    }
  }
  const errors: Array<number | string> = [], rows: DiveLogRow[] = [];
  for (const d of dives) {
    const [ls, rb, lb, rs] = [d.ls, d.rb, d.lb, d.rs].map((t) => off(t, d0));
    if ([ls, rb, lb, rs].some(Number.isNaN) || !(ls <= rb && rb <= lb && lb <= rs)) { errors.push(d.no); continue; }
    rows.push({
      no: d.no, diver: d.diver, standby: d.standby, depth: d.depth, table: d.table, task: d.task || '', ls, rs,
      bottom: lb - rb, inWater: rs - ls, surd: d.table === 'SurD-O2' ? surdMin : 0,
    });
  }
  const per = new Map<string, { diver: string; dives: number; inWater: number; surd: number; standby: number; interval: number | null; last: number | null }>();
  const get = (k: string) => { if (!per.has(k)) per.set(k, { diver: k, dives: 0, inWater: 0, surd: 0, standby: 0, interval: null, last: null }); return per.get(k)!; };
  for (const r of [...rows].sort((a, b) => a.ls - b.ls)) {
    const p = get(r.diver);
    if (p.last != null) p.interval = p.interval == null ? r.ls - p.last : Math.min(p.interval, r.ls - p.last);
    p.dives++; p.inWater += r.inWater; p.surd += r.surd; p.last = r.rs;
    get(r.standby).standby++;
  }
  const perDiver = [...per.values()].sort((a, b) => (a.diver < b.diver ? -1 : 1))
    .map(({ last: _last, ...p }) => ({ ...p, intervalOk: p.interval == null || p.interval >= minIntervalMin }));
  const sum = (k: 'bottom' | 'inWater' | 'surd'): number => rows.reduce((a, r) => a + r[k], 0);
  return {
    dives: rows, perDiver, errors,
    totals: {
      dives: rows.length, maxDepth: rows.reduce((a, r) => Math.max(a, r.depth), 0), bottom: sum('bottom'),
      inWater: sum('inWater'), inWaterH: Math.round(sum('inWater') / 6) / 10, surdRuns: rows.filter((r) => r.surd).length, surd: sum('surd'),
    },
  };
}

const days = (a: string, b: string): number => (dayNo(b) as number) - (dayNo(a) as number);
export function satStatus({ date, bellRuns = [], teams = [], rov = 0, maxDays = 28 }: { date: string; bellRuns?: SatBellRun[]; teams?: SatTeam[]; rov?: number; maxDays?: number }) {
  const today = bellRuns.filter((b) => b.date === date), toDate = bellRuns.filter((b) => b.date <= date);
  const runMin = (b: SatBellRun): number => ((clock(b.lockOn) as number) - (clock(b.lockOff) as number) + 1440) % 1440;
  return {
    bellToday: today.length, bellToDate: toDate.length, bellMinToday: today.reduce((a, b) => a + runMin(b), 0), rov, maxDays,
    teams: teams.map((t) => {
      const inSat = t.decompFrom ? days(t.storedOn, t.decompFrom) : days(t.storedOn, date);
      return {
        team: t.team, size: t.size, days: inSat, warn: inSat >= maxDays,
        decomp: t.decompFrom ? { day: days(t.decompFrom, date) + 1, of: t.decompDays } : null,
      };
    }),
  };
}

export function spoolProgress(lines: SpoolProgressLine[]) {
  if (lines.length > 0) {
    const w = wasmStdDsvSpoolProgress(
      Float64Array.from(lines, (l) => l.new),
      Float64Array.from(lines, (l) => l.installed),
      Float64Array.from(lines, (l) => l.removal),
      Float64Array.from(lines, (l) => l.removed),
      Float64Array.from(lines, (l) => l.weight),
      Float64Array.from(lines, (l) => l.pct),
      Float64Array.from(lines, (l) => l.punch || 0),
    );
    if (w) {
      const n = lines.length;
      const rows = lines.map((l, i) => ({
        sl: l.sl, new: l.new, installed: l.installed, removal: l.removal, removed: l.removed, cls: l.cls, gasket: l.gasket,
        gasketOk: GASKET[l.cls] === l.gasket, weight: w[i * 2], pct: l.pct, earned: w[i * 2 + 1], punch: l.punch || 0, today: l.today || '',
      }));
      const t = n * 2;
      return {
        rows,
        total: {
          new: w[t], installed: w[t + 1], removal: w[t + 2], removed: w[t + 3],
          weight: w[t + 4], earned: w[t + 5], pct: w[t + 6], punch: w[t + 7],
        },
      };
    }
  }
  const rows = lines.map((l) => {
    const w = Math.round(l.weight * 10), earned = Math.floor((w * l.pct + 50) / 100);
    return {
      sl: l.sl, new: l.new, installed: l.installed, removal: l.removal, removed: l.removed, cls: l.cls, gasket: l.gasket,
      gasketOk: GASKET[l.cls] === l.gasket, weight: w / 10, pct: l.pct, earned: earned / 10, punch: l.punch || 0, today: l.today || '',
    };
  });
  const s = (k: 'new' | 'installed' | 'removal' | 'removed' | 'weight' | 'earned' | 'punch'): number => rows.reduce((a, r) => a + r[k], 0);
  const w = Math.round(s('weight') * 10), e = Math.round(s('earned') * 10);
  return {
    rows,
    total: {
      new: s('new'), installed: s('installed'), removal: s('removal'), removed: s('removed'), weight: w / 10, earned: e / 10,
      pct: w ? Math.floor((e * 1000 * 2 + w) / (2 * w)) / 10 : 0, punch: s('punch'),
    },
  };
}

export function simopsConflicts(
  dives: Array<{ no: number | string; zone: string; from: number; to: number }>,
  others: Array<{ unit: string; zone: string; from: number; to: number }>,
  rules: Array<{ zone: string; excludes: string[]; rule: string }>,
): Array<{ dive: number | string; unit: string; zone: string; rule: string }> {
  if (dives.length > 0 && others.length > 0 && rules.length > 0) {
    const zoneMap = new Map<string, number>();
    const zId = (z: string): number => {
      let id = zoneMap.get(z);
      if (id === undefined) { id = zoneMap.size; zoneMap.set(z, id); }
      return id;
    };
    const unitMap = new Map<string, number>();
    const uId = (u: string): number => {
      let id = unitMap.get(u);
      if (id === undefined) { id = unitMap.size; unitMap.set(u, id); }
      return id;
    };
    const dZ = Uint32Array.from(dives, (d) => zId(d.zone));
    const dF = Float64Array.from(dives, (d) => d.from);
    const dT = Float64Array.from(dives, (d) => d.to);
    const oZ = Uint32Array.from(others, (o) => zId(o.zone));
    const oU = Uint32Array.from(others, (o) => uId(o.unit));
    const oF = Float64Array.from(others, (o) => o.from);
    const oT = Float64Array.from(others, (o) => o.to);
    const rZ = Uint32Array.from(rules, (r) => zId(r.zone));
    const exOff = new Uint32Array(rules.length + 1);
    const exUnits: number[] = [];
    for (let i = 0; i < rules.length; i++) {
      for (const u of rules[i].excludes) exUnits.push(uId(u));
      exOff[i + 1] = exUnits.length;
    }
    const w = wasmStdDsvSimopsConflicts(dZ, dF, dT, oZ, oU, oF, oT, rZ, exOff, Uint32Array.from(exUnits));
    if (w) {
      const out: Array<{ dive: number | string; unit: string; zone: string; rule: string }> = [];
      for (let i = 0; i < w.length; i += 3) {
        const di = w[i], oi = w[i + 1], ri = w[i + 2];
        out.push({ dive: dives[di].no, unit: others[oi].unit, zone: dives[di].zone, rule: rules[ri].rule });
      }
      return out;
    }
  }
  const out: Array<{ dive: number | string; unit: string; zone: string; rule: string }> = [];
  for (const d of dives) {
    const rule = rules.find((r) => r.zone === d.zone);
    if (!rule) continue;
    for (const o of others) if (o.zone === d.zone && rule.excludes.includes(o.unit) && o.from < d.to && d.from < o.to) out.push({ dive: d.no, unit: o.unit, zone: d.zone, rule: rule.rule });
  }
  return out;
}

export function dsvKpis({ log, dives, divesBefore = 0, spools, forecast = null }: {
  log: unknown[];
  dives: DiveLogInput[];
  divesBefore?: number;
  spools: SpoolProgressLine[];
  forecast?: string | null;
}) {
  const dl = diveLog(dives), sp = spoolProgress(spools).total, cl = (classRollup(log) as { hours: Record<string, number> }).hours;
  return {
    divesToday: dl.totals.dives, divesToDate: divesBefore + dl.totals.dives, inWaterH: dl.totals.inWaterH, maxDepth: dl.totals.maxDepth,
    installed: sp.installed, new: sp.new, removed: sp.removed, removal: sp.removal, pct: sp.pct, forecast, op: cl.OP, wx: cl.WX, punch: sp.punch,
  };
}
