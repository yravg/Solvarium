// Intelligent Scheduling S6 (docs/roadmap/intelligent-scheduling.md; PRD rev B SOLIS-003 scope from IFC, 064 task report, 065 period map; board IS18).
// Pure. IFC: the existing reader (workspace/logic/ifcBind.js readIfc) and ALICE ifcModel.ifcElements give one element per IFC product with its box
// Volume and Level (rank of its base height); each mapped element becomes a scope item, so the same generator, zone sets and regeneration apply.
//   ifcClasses(read) -> [{ cls, n }]                       the IFC classes with geometry, for the class -> cost item mapping
//   scopeFromIfc(read, map, { file }) -> { scope, costItems, zoneSets, unmapped, skipped, boq }   map = { IfcClass: cost item code }
//        scope item: { id, code, desc: element id, qty: Volume, unit: 'm3', tags: { level: 'L<n>', ifc: class } }; one zone set "Level" in height order
//   periods(t0, t1, { by: 'week' | 'month', startISO }) -> [{ key, label, from, to }]   day indices, `to` exclusive
//   periodMap(project, cpm, zoneSet, cols, { base }) -> { rows: [{ id, name, cells: [status] }], counts }
//        status at the end of each period: 'done' (every task of the zone finished), 'progress' (one started), 'not', or '' (no task in the zone);
//        with base (a second CPM, e.g. the baseline) each cell also says 'late' when the plan is behind the base at that period
//   taskReport(project, cpm, ids, { by, startISO }) -> [{ key, label, cost, labour, qty }]   per period: cost and qty pro-rated by working days,
//        labour = resource units x working days (the req of each task)
// ASSUMED: the IFC length unit is metres (Volume in m3); a status uses the dates the screens show (S, F); 'late' compares done / progress ranks.
import { ifcElements } from '../alice/ifcModel.ts';
import { wdBefore } from '../../engine/engine.js';
import type { ScopeItem, ZoneSetDef } from './scopeSets.ts';
import { wasmGenPeriodMap, wasmGenPeriodTaskReport } from '../../engine/analysisWasmBridge.ts';

export interface IfcReadModel {
  boxes?: Array<{ k: string | number; [k: string]: unknown }>;
  groups: Array<{ key: string | number; cls: string; [k: string]: unknown }>;
}

export interface IfcClassCount {
  cls: string;
  n: number;
}

export interface ScopeFromIfcResult {
  scope: ScopeItem[];
  costItems: Record<string, never>;
  zoneSets: Array<ZoneSetDef & { links: unknown[] }>;
  unmapped: string[];
  skipped: number;
  boq: { file: string; sheet: string; rows: number };
}

export interface PeriodColumn {
  key: string;
  label: string;
  from: number;
  to: number;
}

export interface PeriodCpm {
  S?: Record<string, number>;
  F?: Record<string, number>;
  ES?: Record<string, number>;
  EF?: Record<string, number>;
}

export interface PeriodActivity {
  id?: string;
  dur?: number;
  cal?: string;
  volume?: number | string;
  req?: Record<string, number | string>;
  gen?: { path?: string[]; cost?: number | string; qty?: number | string };
}

export interface PeriodProject {
  defaultCal?: string;
  calendars?: Record<string, unknown>;
  activities?: PeriodActivity[];
}

export interface PeriodMapRow {
  id: string;
  name: string;
  cells: string[];
}

export interface PeriodMapResult {
  rows: PeriodMapRow[];
  counts: { done: number; progress: number; not: number; late: number };
}

export interface TaskReportRow {
  key: string;
  label: string;
  cost: number;
  labour: number;
  qty: number;
}

const DAY = 86400000;
const isoOf = (startISO: string, t: number): string => new Date(Date.parse(startISO + 'T00:00:00Z') + t * DAY).toISOString().slice(0, 10);
const S = (cpm: PeriodCpm, id: string): number | undefined => (cpm.S && cpm.S[id] != null ? cpm.S[id] : cpm.ES && cpm.ES[id]);
const F = (cpm: PeriodCpm, id: string): number | undefined => (cpm.F && cpm.F[id] != null ? cpm.F[id] : cpm.EF && cpm.EF[id]);

export function ifcClasses(read: IfcReadModel): IfcClassCount[] {
  const n = new Map<string, number>();
  for (const b of read.boxes || []) { const g = read.groups.find((x) => x.key === b.k); if (g) n.set(g.cls, (n.get(g.cls) || 0) + 1); }
  return [...n.entries()].map(([cls, k]) => ({ cls, n: k })).sort((a, b) => (a.cls < b.cls ? -1 : 1));
}

export function scopeFromIfc(read: IfcReadModel, map: Record<string, string | number>, { file = 'model.ifc' }: { file?: string } = {}): ScopeFromIfcResult {
  const r = ifcElements(read as Parameters<typeof ifcElements>[0], map);
  const round = (v: number): number => Math.round(v * 1000) / 1000;
  const scope: ScopeItem[] = r.elements.map((e) => ({ id: e.id, code: String(e.recipe), desc: e.id, qty: round(e.props.Volume), unit: 'm3', tags: { level: 'L' + e.props.Level, ifc: Object.keys(map).find((k) => map[k] === e.recipe) || '' } }));
  const levels = [...new Set(r.elements.map((e) => e.props.Level))].sort((a, b) => a - b).map((n) => 'L' + n);
  const zoneSets = levels.length ? [{ id: 'level', name: 'Level', items: levels.map((v) => ({ id: 'level:' + v, name: v, match: { level: v } })), links: [] }] : [];
  return { scope, costItems: {}, zoneSets, unmapped: r.unmapped, skipped: r.skipped, boq: { file, sheet: 'IFC', rows: scope.length } };
}

export function periods(t0: number, t1: number, { by = 'month', startISO = '2024-07-15' }: { by?: 'week' | 'month' | string; startISO?: string } = {}): PeriodColumn[] {
  const out: PeriodColumn[] = [];
  if (by === 'week') { for (let t = t0, i = 1; t < t1; t += 7, i++) out.push({ key: 'W' + i, label: 'W' + i + ' ' + isoOf(startISO, t).slice(5), from: t, to: t + 7 }); return out; }
  let t = t0, i = 1;
  while (t < t1) {
    const d = new Date(Date.parse(isoOf(startISO, t) + 'T00:00:00Z')), next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
    const to = Math.round((next - Date.parse(startISO + 'T00:00:00Z')) / DAY);
    out.push({ key: 'M' + i, label: 'M' + i + ' ' + isoOf(startISO, t).slice(0, 7), from: t, to }); t = to; i++;
  }
  return out;
}

type CellStatus = '' | 'not' | 'progress' | 'done';
const statusAt = (acts: PeriodActivity[], cpm: PeriodCpm, end: number): CellStatus =>
  (!acts.length ? '' : acts.every((a) => (a.id != null ? F(cpm, a.id) ?? Infinity : Infinity) <= end) ? 'done' : acts.some((a) => (a.id != null ? S(cpm, a.id) ?? Infinity : Infinity) < end) ? 'progress' : 'not');
const RANK: Record<CellStatus, number> = { not: 0, progress: 1, done: 2, '': -1 };

export interface PeriodZoneSet {
  id: string;
  name?: string;
  items: Array<{ id: string; name?: string }>;
}

export interface PeriodMapColumn {
  key: string;
  label?: string;
  from?: number;
  to?: number;
}

export function periodMap(
  project: PeriodProject,
  cpm: PeriodCpm,
  zoneSet: PeriodZoneSet,
  cols: PeriodMapColumn[],
  { base = null }: { base?: PeriodCpm | null } = {},
): PeriodMapResult {
  const by = new Map<string, PeriodActivity[]>(zoneSet.items.map((z) => [z.id, []]));
  for (const a of project.activities || []) if (a.id != null && a.gen && a.gen.path && S(cpm, a.id) != null) for (const z of a.gen.path) if (by.has(z)) by.get(z)!.push(a);
  const nz = zoneSet.items.length, nc = cols.length;
  if (nz > 0 && nc > 0) {
    const zOff = new Uint32Array(nz + 1);
    const aS: number[] = [], aF: number[] = [], bS: number[] = [], bF: number[] = [];
    for (let zi = 0; zi < nz; zi++) {
      zOff[zi] = aS.length;
      for (const a of by.get(zoneSet.items[zi].id)!) {
        const id = a.id!;
        aS.push(S(cpm, id) ?? Number.NaN);
        aF.push(F(cpm, id) ?? Number.NaN);
        bS.push(base ? (S(base, id) ?? Number.NaN) : Number.NaN);
        bF.push(base ? (F(base, id) ?? Number.NaN) : Number.NaN);
      }
    }
    zOff[nz] = aS.length;
    const colTo = Float64Array.from(cols, (c) => c.to ?? 0);
    const w = wasmGenPeriodMap(zOff, Float64Array.from(aS), Float64Array.from(aF), Float64Array.from(bS), Float64Array.from(bF), colTo, base ? 1 : 0);
    if (w) {
      const NAMES = ['', 'not', 'progress', 'done'];
      const rows: PeriodMapRow[] = zoneSet.items.map((z, zi) => ({
        id: z.id,
        name: z.name || z.id,
        cells: cols.map((_, ci) => {
          const code = w[4 + zi * nc + ci];
          return code >= 4 ? NAMES[code - 4] + ' late' : NAMES[code];
        }),
      }));
      return { rows, counts: { done: w[0], progress: w[1], not: w[2], late: w[3] } };
    }
  }
  const counts = { done: 0, progress: 0, not: 0, late: 0 };
  const rows: PeriodMapRow[] = zoneSet.items.map((z) => ({
    id: z.id, name: z.name || z.id, cells: cols.map((c) => {
      const st = statusAt(by.get(z.id)!, cpm, c.to ?? 0);
      if (st) counts[st]++;
      if (base && st) { const b = statusAt(by.get(z.id)!.filter((a) => a.id != null && S(base, a.id) != null), base, c.to ?? 0); if (b && RANK[st] < RANK[b]) { counts.late++; return st + ' late'; } }
      return st;
    }),
  }));
  return { rows, counts };
}

export function taskReport(
  project: PeriodProject,
  cpm: PeriodCpm,
  ids: string[],
  { by = 'month', startISO = '2024-07-15' }: { by?: 'week' | 'month' | string; startISO?: string } = {},
): TaskReportRow[] {
  const acts = (project.activities || []).filter((a): a is PeriodActivity & { id: string } => a.id != null && ids.includes(a.id) && S(cpm, a.id) != null && (a.dur ?? 0) > 0);
  if (!acts.length) return [];
  const t0 = Math.min(...acts.map((a) => S(cpm, a.id)!)), t1 = Math.max(...acts.map((a) => F(cpm, a.id)!));
  const cols = periods(t0, t1, { by, startISO });
  if (cols.length > 0) {
    const calsMap = project.calendars || {};
    const calKeys: string[] = [], calToIdx = new Map<string, number>();
    const actCal = new Uint32Array(acts.length);
    for (let i = 0; i < acts.length; i++) {
      const ck = acts[i].cal || project.defaultCal || '';
      if (!calToIdx.has(ck)) { calToIdx.set(ck, calKeys.length); calKeys.push(ck); }
      actCal[i] = calToIdx.get(ck)!;
    }
    const calOff = new Uint32Array(calKeys.length + 1);
    const idxAll: number[] = [];
    let calsOk = true;
    for (let ci = 0; ci < calKeys.length; ci++) {
      calOff[ci] = idxAll.length;
      const cal = calsMap[calKeys[ci]] as { idxBefore?: ArrayLike<number> } | undefined;
      if (cal && cal.idxBefore && cal.idxBefore.length > 0) {
        for (let k = 0; k < cal.idxBefore.length; k++) idxAll.push(cal.idxBefore[k]);
      } else { calsOk = false; break; }
    }
    calOff[calKeys.length] = idxAll.length;
    if (calsOk) {
      const colFrom = Int32Array.from(cols, (c) => c.from), colTo = Int32Array.from(cols, (c) => c.to);
      const actS = Int32Array.from(acts, (a) => S(cpm, a.id)!), actF = Int32Array.from(acts, (a) => F(cpm, a.id)!);
      const actCost = Float64Array.from(acts, (a) => (a.gen && +(a.gen.cost ?? 0)) || 0);
      const actQty = Float64Array.from(acts, (a) => (a.gen ? +(a.gen.qty ?? 0) : +(a.volume ?? 0)) || 0);
      const actLab = Float64Array.from(acts, (a) => Object.values(a.req || {}).reduce<number>((t, u) => t + (+u || 0), 0));
      const w = wasmGenPeriodTaskReport(colFrom, colTo, actS, actF, actCost, actQty, actLab, actCal, calOff, Int32Array.from(idxAll));
      if (w) return cols.map((c, i) => ({ key: c.key, label: c.label, cost: w[i * 3], labour: w[i * 3 + 1], qty: w[i * 3 + 2] }));
    }
  }
  return cols.map((c) => {
    let cost = 0, labour = 0, qty = 0;
    for (const a of acts) {
      const cal = (project.calendars || {})[a.cal || project.defaultCal || ''], wd = (t: number): number => wdBefore(cal, t) as number, s = S(cpm, a.id)!, f = F(cpm, a.id)!;
      const days = wd(Math.min(f, c.to)) - wd(Math.max(s, c.from)), dur = wd(f) - wd(s);
      if (!(days > 0) || !(dur > 0)) continue;
      cost += ((a.gen && +(a.gen.cost ?? 0)) || 0) * days / dur;
      qty += ((a.gen ? +(a.gen.qty ?? 0) : +(a.volume ?? 0)) || 0) * days / dur;
      labour += Object.values(a.req || {}).reduce<number>((t, u) => t + (+u || 0), 0) * days;
    }
    return { key: c.key, label: c.label, cost, labour, qty };
  });
}
