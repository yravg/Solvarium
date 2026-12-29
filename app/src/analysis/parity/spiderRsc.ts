// SDPM Layout resource-constrained scheduling (RSC "Advance") on the minute CPM.
import { parseSpiderJSON, spiderLoad, spiderVarMin, spiderVariableLoad } from '../../io/spider.js';
import { networkFromSpider } from './network.js';
import { solveTimeCpm, fitContinuous } from './timeCpm.js';
import { resourceRates, orderPoolMembers, directSkillAssigns } from './spiderPools.ts';
import { wasmSpiderRscTeamWeightsBatch } from '../../engine/analysisWasmBridge.ts';

type AnyRecord = Record<string, any>;

export interface ContentCodeItem {
  kind: string;
  code: string;
  units: number;
  load: number;
  prior?: number;
}

export interface VariableStep {
  s: number;
  f: number;
  u: number;
}

export interface SpiderAvailabilityPeriod {
  s: number;
  f: number;
  cap: number;
}

export interface SpiderResourceEntry {
  code: string;
  name: string;
  capacity: number;
  cal: string | null;
  use: boolean;
  avail?: SpiderAvailabilityPeriod[];
}

export interface SpiderSkillEntry {
  code: string;
  name: string;
  allowed: string[];
}

export interface SpiderFixedDemand {
  res: string;
  units: number;
  unitsMin?: number;
  min?: number;
  vmin?: number;
  ch?: number[];
  lag?: number;
  team?: string;
}

export interface SpiderPoolDemand {
  pool: string;
  allowed: string[];
  units: number;
  unitsMin?: number;
  min?: number;
  vmin?: number;
}

export interface SpiderActivityDemands {
  fixed: SpiderFixedDemand[];
  pools: SpiderPoolDemand[];
  variable: boolean;
}

export interface SpiderResourceModel {
  resources: Map<string, SpiderResourceEntry>;
  skills: Map<string, SpiderSkillEntry>;
  demands: Map<string, SpiderActivityDemands>;
  prior: Map<string, number>;
  alap: Map<string, boolean>;
  hamMin: Map<string, Map<string, { quantity: number | null; workload: number | null }>>;
}

export interface DispatchVariantSpec {
  field: string;
  direction: 'asc' | 'desc';
}

export interface RscDragContext {
  ok: boolean;
  error?: string;
  net?: AnyRecord;
  model?: SpiderResourceModel;
  o?: AnyRecord;
  base?: AnyRecord;
  pc?: AnyRecord;
  U?: number;
  todo?: number[];
}

const num = (v: unknown, d: number | null = 0): number => {
  const n = parseFloat(String(v));
  return Number.isFinite(n) ? n : (d as number);
};

export function parseContentCodes(value: unknown): ContentCodeItem[] {
  const items: ContentCodeItem[] = [];
  for (const raw of String(value || '').split('|')) {
    const p = raw.trim().split(/\s+/).filter(Boolean);
    if (!p.length) continue;
    if (p[0] === 'R') {
      if (p.length >= 2) {
        const q = raw.trim().split(' ');
        const pr = q.length >= 4 && q[2] !== '' ? num(q[2], null) : null;
        items.push({ kind: 'R', code: p[1], units: 1, load: q.length >= 4 ? num(q[3], 100) : p.length >= 3 ? num(p[2], 100) : 100, ...(pr != null ? { prior: pr } : {}) });
      }
      continue;
    }
    if (p.length >= 3) items.push({ kind: p[2], code: p[1], units: num(p[0], 1), load: p.length >= 4 ? num(p[3], 100) : 100 });
  }
  return items;
}

export const stepsWork = (steps: VariableStep[]): { hours: number; avg: number } => {
  let h = 0, w = 0;
  for (const x of steps) { h += (x.f - x.s) * x.u; w += x.f - x.s; }
  return { hours: h / 3600000, avg: w ? h / w : 0 };
};

export { spiderVariableLoad } from '../../io/spider.js';

const minUnits = (units: number, load: number, loadMin: number | null, variable: boolean): { unitsMin?: number } =>
  (variable && loadMin != null && loadMin > 0 && loadMin < load ? { unitsMin: units * loadMin / 100 } : {});

export function readSpiderResourceModel(input: unknown): SpiderResourceModel {
  const sp = parseSpiderJSON(input) as AnyRecord;
  const resources = new Map<string, SpiderResourceEntry>();
  for (const r of (sp.resources || []) as AnyRecord[]) {
    resources.set(String(r.Code), { code: String(r.Code), name: String(r.Name || r.Code), capacity: Math.max(num(r.Number, 1), 1), cal: r.Calen ? String(r.Calen) : null, use: String(r.f_UseInSched || 'Yes') !== 'No' });
  }
  const av: Record<string, SpiderAvailabilityPeriod[]> = (sp.schedmate && sp.schedmate.availability) || {};
  for (const [code, list] of Object.entries(av)) if (resources.has(code) && Array.isArray(list) && list.length) resources.get(code)!.avail = list;
  const skills = new Map<string, SpiderSkillEntry>(), rates = resourceRates(sp);
  for (const s of (sp.resourcesSkills || []) as AnyRecord[]) {
    const allowed = orderPoolMembers(parseContentCodes(s.ContentCodes).filter((i) => i.kind === 'R' && resources.has(i.code) && resources.get(i.code)!.use), rates);
    skills.set(String(s.Code), { code: String(s.Code), name: String(s.Name || s.Code), allowed });
  }
  const mults = new Map<string, ContentCodeItem[]>();
  for (const m of (sp.resourcesMults || []) as AnyRecord[]) mults.set(String(m.Code), parseContentCodes(m.ContentCodes));
  const multRows: Record<string, AnyRecord[]> = {}, assignRows: Record<string, AnyRecord[]> = {};
  for (const r of (sp.assignsResourcesMults || []) as AnyRecord[]) (multRows[String(r.OperCode)] = multRows[String(r.OperCode)] || []).push(r);
  for (const r of (sp.assigns || []) as AnyRecord[]) (assignRows[String(r.OperCode)] = assignRows[String(r.OperCode)] || []).push(r);
  const directSkills = directSkillAssigns(sp);
  const hamMin = new Map<string, Map<string, { quantity: number | null; workload: number | null }>>();
  const demands = new Map<string, SpiderActivityDemands>(), prior = new Map<string, number>(), alap = new Map<string, boolean>();
  const variable = new Set<string>(((spiderVariableLoad(sp) as AnyRecord).items || []).map((x: AnyRecord) => x.activity));
  for (const a of (sp.activities || []) as AnyRecord[]) {
    const code = String(a.Code);
    prior.set(code, num(a.Prior, 0));
    alap.set(code, String(a.Alap || 'ASAP').toUpperCase() === 'ALAP');
    const fixed: SpiderFixedDemand[] = [], pools: SpiderPoolDemand[] = [];
    const lmOf = (r: AnyRecord): number | null => (r.LoadMin !== undefined && r.LoadMin !== '' ? num(r.LoadMin, null) : null);
    const isVar = (r: AnyRecord): boolean => String(r.Variable || '').toLowerCase() === 'yes';
    const addFixed = (res: string, units: number, load = 100, min: number | null = null, loadMin: number | null = null, isVariable = false, vmin: number | null = null): void => {
      const r = resources.get(res); if (!r || !r.use || load <= 0) return;
      let u = units * load / 100; if (u <= 0) u = 1;
      fixed.push({ res, units: u, ...minUnits(units, load, loadMin, isVariable), ...(min != null && min < u ? { min } : {}), ...(vmin != null && vmin > 0 && vmin < u ? { vmin } : {}), ...(load < 100 && Number.isInteger(units) && units > 0 ? { ch: Array(units).fill(load / 100) } : {}) });
    };
    const addPool = (pool: string, units: number, load = 100, loadMin: number | null = null, isVariable = false, vmin: number | null = null): void => {
      const p = skills.get(pool); if (!p || !p.allowed.length) return;
      const preferred = (assignRows[code] || []).filter((r) => p.allowed.includes(String(r.ResCode)) && r.Number !== undefined && r.Number !== '').map((r) => String(r.ResCode));
      let u = units * load / 100; if (u <= 0) u = 1;
      pools.push({ pool, allowed: [...new Set([...preferred, ...p.allowed])], units: u, ...minUnits(units, load, loadMin, isVariable), ...(vmin != null && vmin > 0 && vmin < u ? { vmin } : {}) });
    };
    const crewRatio = (mr: AnyRecord): number | null => {
      const lo = lmOf(mr), l = mr.Load !== undefined && mr.Load !== '' ? num(mr.Load, 100) : 100;
      return isVar(mr) && lo != null && lo > 0 && l > 0 && lo < l ? lo / l : null;
    };
    for (const mr of multRows[code] || []) {
      const k = crewRatio(mr);
      for (const it of mults.get(String(mr.Code)) || []) {
        const vm = k ? it.units * it.load / 100 * k : null;
        if (it.kind === 'R') addFixed(it.code, it.units, it.load, null, null, false, vm);
        else if (it.kind === 'P') addPool(it.code, it.units, it.load, null, false, vm);
      }
    }
    const crewPools = new Set<string>();
    for (const mr of multRows[code] || []) for (const it of mults.get(String(mr.Code)) || []) if (it.kind === 'P') crewPools.add(it.code);
    const own = new Set<string>();
    for (const r of (directSkills.get(code) || []) as AnyRecord[]) {
      const l = spiderLoad(r) as number;
      if (!skills.has(String(r.Code)) || l <= 0 || crewPools.has(String(r.Code))) continue;
      addPool(String(r.Code), num(r.Number, 1), l, lmOf(r), isVar(r), spiderVarMin(r, a) as number | null);
      for (const m of skills.get(String(r.Code))!.allowed) own.add(m);
    }
    if (!(multRows[code] || []).length) {
      for (const r of assignRows[code] || []) {
        if (r.Number === undefined || r.Number === '' || (spiderLoad(r) as number) <= 0 || own.has(String(r.ResCode))) continue;
        addFixed(String(r.ResCode), num(r.Number, 1), spiderLoad(r) as number, spiderVarMin(r, a) as number | null, lmOf(r), isVar(r));
      }
    }
    demands.set(code, { fixed, pools, variable: variable.has(code) });
    if (String(a.DPH || '').toLowerCase() === 'hammock') {
      const ratio = (min: unknown, of: unknown): number | null => (String(min ?? '').trim() !== '' && num(of) > 0 ? Math.min(Math.max(num(min) / num(of), 0), 1) : null);
      hamMin.set(code, new Map((assignRows[code] || []).map((r) => [String(r.ResCode), { quantity: ratio(r.NumberMin, r.Number), workload: ratio(r.LoadMin, r.Load ?? 100) }])));
    }
  }
  return { resources, skills, demands, prior, alap, hamMin };
}

export function segmentsOf(c: AnyRecord, s: number, n: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  if (n <= 0) return out;
  const U: number = c.unit;
  let lo = 0, hi: number = c.starts.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (c.starts[m] <= s) lo = m + 1; else hi = m; }
  let i = Math.max(lo - 1, 0), t = Math.max(s, c.starts[i]), rem = n;
  while (rem > 0 && i < c.starts.length) {
    if (t >= c.ends[i]) { i++; if (i < c.starts.length) t = c.starts[i]; continue; }
    const use = Math.min(Math.floor((c.ends[i] - t) / U), rem);
    if (use > 0) { out.push([t, t + use * U]); rem -= use; }
    i++; if (i < c.starts.length) t = c.starts[i];
  }
  return out;
}

export const teamCalKey = (net: AnyRecord, i: number, codes: string[] | null | undefined): string =>
  (codes || []).reduce((k: string, c: string) => k && net.calWith(k, c), net.tasks[i].cal);
export const calOfRun = (net: AnyRecord, res: AnyRecord, i: number): AnyRecord =>
  net.cals[teamCalKey(net, i, res.teamCal && res.teamCal[i])];

export function teamDemandsOf(teams: Record<string, AnyRecord> | null | undefined, model: SpiderResourceModel, code: string): { fixed: SpiderFixedDemand[]; ordered: AnyRecord[]; volume: number } | null {
  const d = teams && teams[code]; if (!d || !d.teams || !d.teams.length) return null;
  const ordered = (d.teams as AnyRecord[]).map((x, k): [AnyRecord, number] => [x, k]).sort((a, b) => (b[0].priority || 0) - (a[0].priority || 0) || a[1] - b[1]).map((x) => x[0]).slice(0, d.maxTeams > 0 ? d.maxTeams : undefined);
  const fixed: SpiderFixedDemand[] = [];
  for (const tm of ordered) for (const m of (tm.members || []) as AnyRecord[]) { const r = model.resources.get(m.res); if (!r || !r.use) continue; fixed.push({ res: m.res, units: m.units > 0 ? m.units : 1, lag: tm.lag > 0 ? tm.lag : 0, team: tm.id }); }
  return { fixed, ordered, volume: d.volume };
}

export function teamWeights(ordered: AnyRecord[], dd: number): number[] {
  const n = ordered.length;
  if (n > 0) {
    const share = new Float64Array(n), lag = new Float64Array(n), prod = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const x = ordered[i];
      share[i] = typeof x.share === 'number' && Number.isFinite(x.share) ? x.share : Number.NaN;
      lag[i] = x.lag > 0 ? x.lag : 0;
      prod[i] = ((x.members || []) as AnyRecord[]).reduce((q, m) => q + (m.units > 0 ? m.units : 1) * (m.prod > 0 ? m.prod : 1), 0);
    }
    const w = wasmSpiderRscTeamWeightsBatch(share, lag, prod, dd);
    if (w) return Array.from(w);
  }
  const man = ordered.every((x) => x.share >= 0) && ordered.some((x) => x.share > 0);
  return ordered.map((x) => { const win = Math.max(dd - (x.lag > 0 ? x.lag : 0), 0); return win > 0 ? (man ? x.share : ((x.members || []) as AnyRecord[]).reduce((q, m) => q + (m.units > 0 ? m.units : 1) * (m.prod > 0 ? m.prod : 1), 0)) : 0; });
}

export const HAMMOCK_MODES = ['zero', 'quantity', 'workload'] as const;
export function hammockBooking(net: AnyRecord, model: SpiderResourceModel, res: AnyRecord, mode: string): Array<{ code: string; S: number; F: number; hours: number; use: Array<{ res: string; want: number; free: number; min: number; units: number; over: number }> }> | null {
  if (!(HAMMOCK_MODES as readonly string[]).includes(mode) || !res || !res.ok) return null;
  const { tasks, cals } = net, Uh = 3600000 / net.unit, occ = new Map<string, Array<{ segs: Array<[number, number]>; u: number }>>();
  const put = (rc: string, segs: Array<[number, number]>, u: number): void => { if (!occ.has(rc)) occ.set(rc, []); occ.get(rc)!.push({ segs, u }); };
  (tasks as AnyRecord[]).forEach((t, i) => {
    const booked: AnyRecord[] = res.assigned && res.assigned[i]; if (t.type === 'hammock' || res.S[i] == null || !booked || !booked.length) return;
    const c = calOfRun(net, res, i), dd = Math.max(0, res.options && res.options.dur && i in res.options.dur ? res.options.dur[i] : t.dur);
    const segs: Array<[number, number]> = res.pieces && res.pieces[i] ? res.pieces[i] : segmentsOf(c, c.startAt(c.idx(res.S[i])), dd);
    for (const b of booked) put(b.res, segs, b.units);
  });
  const freeOver = (segs: Array<[number, number]>, list: Array<{ segs: Array<[number, number]>; u: number }>, r: SpiderResourceEntry): number => {
    let free = Infinity;
    for (const [a, b] of segs) {
      const pts = new Set<number>([a, b]);
      for (const e of list) for (const [x, y] of e.segs) if (x < b && y > a) { pts.add(Math.max(a, x)); pts.add(Math.min(b, y)); }
      if (r.avail) for (const p of r.avail) { if (p.s > a && p.s < b) pts.add(p.s); if (p.f > a && p.f < b) pts.add(p.f); }
      const P = [...pts].sort((x, y) => x - y);
      for (let k = 0; k + 1 < P.length; k++) {
        const l = P[k]; let cap = r.capacity; if (r.avail) for (const p of r.avail) if (p.s <= l && l < p.f) cap = p.cap;
        free = Math.min(free, cap - list.reduce((s, e) => s + (e.segs.some(([x, y]) => x <= l && y >= P[k + 1]) ? e.u : 0), 0));
      }
    }
    return free === Infinity ? r.capacity : Math.max(0, free);
  };
  const out: Array<{ code: string; S: number; F: number; hours: number; use: Array<{ res: string; want: number; free: number; min: number; units: number; over: number }> }> = [];
  (tasks as AnyRecord[]).forEach((t, i) => {
    if (t.type !== 'hammock' || res.S[i] == null || res.F[i] == null) return;
    const c = cals[t.cal], ps: Array<[number, number]> | undefined = res.pieces && res.pieces[i], dem = model.demands.get(t.code);
    const n = ps ? ps.reduce((q, [a, b]) => q + (b - a) / c.unit, 0) : Math.max(0, c.idx(res.F[i]) - c.idx(res.S[i]));
    const segs = ps || segmentsOf(c, res.S[i], n);
    const use = ((dem && dem.fixed) || []).map((a) => {
      const r = model.resources.get(a.res)!;
      const hm = (model.hamMin && model.hamMin.get(t.code) || new Map()).get(a.res) as Record<string, number | null> | undefined;
      const ratio = mode === 'zero' ? 0 : ((hm || {})[mode] ?? 1);
      const free = freeOver(segs, occ.get(a.res) || [], r), min = a.units * ratio, units = Math.min(a.units, Math.max(min, free));
      if (units > 0) put(a.res, segs, units);
      return { res: a.res, want: a.units, free, min, units, over: Math.max(0, units - free) };
    });
    out.push({ code: t.code, S: res.S[i], F: res.F[i], hours: n / Uh, use });
  });
  return out;
}

const partOf = (segs: Array<[number, number]>, pct = 100): { segs: Array<[number, number]>; pct: number; s: number; f: number } =>
  ({ segs, pct, s: segs[0][0], f: segs[segs.length - 1][1] });

function stepsOf(segs: Array<[number, number]>, U: number, prof: Array<{ dur: number; pct: number }>): Array<{ segs: Array<[number, number]>; pct: number; s: number; f: number }> {
  const out = prof.map((p) => ({ segs: [] as Array<[number, number]>, pct: p.pct }));
  let k = 0, rem = prof[0].dur * U;
  for (let [a, b] of segs) while (a < b) {
    const last = k === prof.length - 1, take = last ? b - a : Math.min(b - a, rem);
    out[k].segs.push([a, a + take]); a += take; rem -= take;
    if (!last && rem <= 0) { k++; rem = prof[k].dur * U; }
  }
  return out.filter((x) => x.segs.length).map((x) => partOf(x.segs, x.pct));
}

export const capacityAt = (r: SpiderResourceEntry, t: number): number => {
  let c = r.capacity;
  if (r.avail) for (const p of r.avail) if (p.s <= t && t < p.f) c = p.cap;
  return c;
};

function stageSegs(c: AnyRecord, w: number, dd: number, stg: Array<{ lag: number; pct: number }>): { segs: Array<[number, number]>; gaps: Array<{ from: number; to: number; by: string[]; planned: boolean }> } {
  const work = dd - stg.reduce((q, x) => q + x.lag, 0), segs: Array<[number, number]> = [], gaps: Array<{ from: number; to: number; by: string[]; planned: boolean }> = [];
  let pos = w, left = work;
  stg.forEach((x, k) => {
    const len = k === stg.length - 1 ? left : Math.round(work * x.pct / 100);
    left -= len;
    const ss = len > 0 ? segmentsOf(c, c.startAt(pos), len) : [];
    if (ss.length && segs.length && k && stg[k - 1].lag > 0) gaps.push({ from: segs[segs.length - 1][1], to: ss[0][0], by: [], planned: true });
    for (const s of ss) { const p = segs[segs.length - 1]; if (p && p[1] === s[0]) p[1] = s[1]; else segs.push([s[0], s[1]]); }
    pos += len + x.lag;
  });
  return { segs, gaps };
}

const fits = (items: Array<{ u: number; ch?: number[] | null }>, req: number, reqCh: number[] | null | undefined, cap: number): boolean => {
  if (items.reduce((s, o) => s + o.u, 0) + req > cap + 1e-9) return false;
  if (!reqCh && !items.some((o) => o.ch)) return true;
  const shares: number[] = [];
  const add = (u: number, ch: number[] | null | undefined): void => {
    if (ch) { shares.push(...ch); return; }
    for (let k = 1; k <= u + 1e-9; k++) shares.push(1);
    const r = u - Math.floor(u + 1e-9); if (r > 1e-9) shares.push(r);
  };
  for (const o of items) add(o.u, o.ch);
  add(req, reqCh);
  const bins = Array.from({ length: Math.floor(cap + 1e-9) }, () => 1); if (cap - bins.length > 1e-9) bins.push(cap - bins.length);
  for (const sh of shares.sort((a, b) => b - a)) { const k = bins.findIndex((b) => b >= sh - 1e-9); if (k < 0) return false; bins[k] -= sh; }
  return true;
};

export function poolPicks<C extends { next: number }>(
  units: number,
  allowed: string[],
  capOf: (rc: string) => number,
  fitsFn: (rc: string, u: number) => C | null,
): { picks: Array<{ res: string; units: number }>; blk?: undefined } | { blk: C | null; picks?: undefined } {
  const total = allowed.reduce((s, rc) => s + capOf(rc), 0);
  let best: C | null = null;
  if (units <= 1 + 1e-9 || total < units - 1e-9) {
    for (const rc of allowed) { const cf = fitsFn(rc, units); if (!cf) return { picks: [{ res: rc, units }] }; if (!best || cf.next < best.next) best = cf; }
    return { blk: best };
  }
  let left = units; const picks: Array<{ res: string; units: number }> = [];
  for (const rc of allowed) {
    if (left <= 1e-9) break;
    const take = Math.min(left, capOf(rc)), cf = fitsFn(rc, take);
    if (!cf) { picks.push({ res: rc, units: take }); left -= take; } else if (!best || cf.next < best.next) best = cf;
  }
  return left > 1e-9 ? { blk: best } : { picks };
}

interface OccItem {
  s: number;
  f: number;
  u: number;
  ch?: number[] | null;
  code: string;
  segs: Array<[number, number]>;
  max?: number;
  dem?: AnyRecord;
}

function firstConflict(
  segs: Array<[number, number]>,
  occ: OccItem[],
  req: number,
  cap: number,
  spanOcc: boolean,
  av: SpiderAvailabilityPeriod[] | null = null,
  reqCh: number[] | null = null,
): { next: number; blocker: string | null; at: number } | null {
  const live = (o: OccItem, l: number, r: number): boolean => (spanOcc ? o.s < r && o.f > l : o.segs.some(([x, y]) => x < r && y > l));
  const capOf = (l: number): { c: number; end: number | null } => {
    let c = cap, end: number | null = null;
    if (av) for (const p of av) if (p.s <= l && l < p.f) { c = p.cap; end = p.f; }
    return { c, end };
  };
  for (const [a, b] of segs) {
    const ov = occ.filter((o) => o.s < b && o.f > a);
    if (!ov.length && !av) continue;
    const pts = new Set<number>([a, b]);
    for (const o of ov) { if (spanOcc) { pts.add(Math.max(a, o.s)); pts.add(Math.min(b, o.f)); } else for (const [x, y] of o.segs) { if (x < b && y > a) { pts.add(Math.max(a, x)); pts.add(Math.min(b, y)); } } }
    if (av) for (const p of av) { if (p.s > a && p.s < b) pts.add(p.s); if (p.f > a && p.f < b) pts.add(p.f); }
    const P = [...pts].sort((x, y) => x - y);
    for (let k = 0; k + 1 < P.length; k++) {
      const l = P[k], r = P[k + 1]; if (l >= r) continue;
      const act = ov.filter((o) => live(o, l, r)), cp = capOf(l);
      if (cp.end != null && req > cp.c + 1e-9) return { next: cp.end, blocker: null, at: l };
      if (!act.length) continue;
      if (!fits(act, req, reqCh, cp.c)) { let bl = act[0]; for (const o of act) if (o.f < bl.f) bl = o; return { next: bl.f, blocker: bl.code, at: l }; }
    }
  }
  return null;
}

export const LIMIT_OPEN = 8.64e15;
export const PRIORITY_FIELDS = ['start', 'alapStart', 'asapStart', 'alapFinish', 'asapFinish', 'exportedAlapStart', 'exportedAsapStart', 'durPlan'] as const;

export function solveSpiderRsc(net: AnyRecord, model: SpiderResourceModel, opts: AnyRecord = {}): AnyRecord {
  const o: AnyRecord = { field: 'start', direction: 'asc', resourceDependencies: true, occupancy: 'work', ...opts };
  if (!net.options || net.options.profile !== 'spider') return { ok: false, error: 'a Spider net (networkFromSpider) is required' };
  const { tasks, links, cals } = net, n: number = tasks.length;
  const back = o.backward === true, tgt = o.targetFinish ?? net.options.targetFinish;
  if (back && tgt == null) return { ok: false, error: 'backward levelling needs a target finish (opts.targetFinish or the project DirTime)' };
  if (back && ((o.limits && o.limits.length) || o.teams || (o.interruptions !== undefined ? o.interruptions : net.options.interruptions))) return { ok: false, error: 'backward levelling does not combine with limits, teams or interruptions' };
  const netC = back ? { ...net, _prep: undefined, options: { ...net.options, direction: 'backward', targetFinish: tgt } } : net;
  const durOf = (i: number): number => Math.max(0, o.dur && i in o.dur ? o.dur[i] : tasks[i].dur);
  const cpmOf = (ls: AnyRecord[]): AnyRecord => solveTimeCpm(ls === links ? netC : { ...netC, _prep: undefined, links: ls }, o.dur ? { dur: o.dur } : {}) as AnyRecord;
  const logic = cpmOf(links);
  if (!logic.ok) return { ok: false, error: logic.error };
  const rlSrc: AnyRecord[] | undefined = o.resourceLinks || net.resourceLinks;
  const rl = o.resourceDependencies && rlSrc && rlSrc.length ? rlSrc.map((l) => ({ from: l.from, to: l.to, type: 'FS', lag: 0, cal: net.options.projCal })) : [];
  const aug = rl.length ? cpmOf([...links, ...rl]) : logic;
  if (!aug.ok) return { ok: false, error: 'resource dependencies close a loop' };
  const isHam = (i: number): boolean => tasks[i].type === 'hammock';
  const pred: AnyRecord[][] = Array.from({ length: n }, () => []), succ: number[][] = Array.from({ length: n }, () => []);
  for (const l of links) if (!isHam(l.from) && !isHam(l.to) && tasks[l.to].status !== 'Complete' && !(tasks[l.to].status === 'Active' && (l.type === 'FS' || l.type === 'SS'))) { pred[l.to].push(l); succ[l.from].push(l.to); }
  const brokenIn: AnyRecord[][] = Array.from({ length: n }, () => []);
  if (o.parallel) for (const l of links) if (!isHam(l.from) && !isHam(l.to) && tasks[l.to].status === 'Active' && (l.type === 'FS' || l.type === 'SS')) brokenIn[l.to].push(l);
  const S: Array<number | null> = new Array(n).fill(null), F: Array<number | null> = new Array(n).fill(null);
  const startOf = (l: AnyRecord): number => (tasks[l.from].status === 'Active' && tasks[l.from].actStart != null && !l.fromRem ? tasks[l.from].actStart : S[l.from]!);
  const teamCal: Record<number, string[]> = {}, teamKey: Record<number, string> = {};
  const calOf = (i: number): AnyRecord => cals[teamKey[i] || tasks[i].cal];
  const demCache = new Map<string, SpiderActivityDemands>();
  const lm = <T extends { unitsMin?: number; units: number; min?: number; ch?: number[] }>(a: T): T => { if (a.unitsMin == null) return a; const { min: _m, ch: _c, ...r } = a; return { ...r, units: a.unitsMin } as T; };
  const vm = <T extends { vmin?: number; min?: number }>(a: T): T => (a.vmin != null && a.min == null ? { ...a, min: a.vmin } : a);
  const vOn = (o.varLoad === 'spider' || o.varLoad === 'extend') && !o.useLoadMin;
  const demOf = (code: string): SpiderActivityDemands => {
    const d = model.demands.get(code) || { fixed: [], pools: [], variable: false };
    if (!o.useLoadMin && !vOn) return d;
    if (!demCache.has(code)) demCache.set(code, o.useLoadMin ? { ...d, fixed: d.fixed.map(lm), pools: d.pools.map(lm) } : { ...d, fixed: d.fixed.map(vm), pools: d.pools.map(vm) });
    return demCache.get(code)!;
  };
  const lagCal = (l: AnyRecord): AnyRecord => (l.cal && cals[l.cal]) || cals[net.options.projCal] || calOf(l.from);
  const shift = (v: number, lag: number, c: AnyRecord): number => (lag ? c.add(v, lag, false) : v);
  const settle = (c: AnyRecord, v: number): number => { const w = c.idx(v), lo = c.finishAt(w), hi = c.startAt(w); return v <= lo || v >= hi ? v : hi; };

  const dir = o.direction === 'desc' ? -1 : 1;
  const own: number[] = (tasks as AnyRecord[]).map((t) => model.prior.get(t.code) || 0);
  const pm: AnyRecord | null = o.priorityModel || null;
  let eff: number[] | null = null;
  if (!(pm && pm.effective === false) || (pm && pm.first)) {
    eff = own.slice();
    const outs = succ.map((s) => s.length), stack: number[] = [];
    for (let i = 0; i < n; i++) if (!outs[i]) stack.push(i);
    while (stack.length) { const i = stack.pop()!; for (const l of pred[i]) { if (eff[i] > eff[l.from]) eff[l.from] = eff[i]; if (--outs[l.from] === 0) stack.push(l.from); } }
  }
  const lead = (m: Record<string, number> | undefined): number[] | null => (m ? (tasks as AnyRecord[]).map((t) => -(+m[t.code] || 0)) : null);
  const phaseV = pm && lead(pm.phase), relV = pm && lead(pm.relative);
  const pa = net.poolDur && !rl.length && !o.dur ? (solveTimeCpm({ ...net, _prep: undefined }, { dur: net.poolDur }) as AnyRecord) : aug;
  const fieldOf = (i: number): number | null => {
    const t = tasks[i];
    switch (o.field) {
      case 'alapStart': return pa.LS[i];
      case 'alapFinish': return pa.LF[i];
      case 'asapStart': return pa.ES[i];
      case 'asapFinish': return pa.EF[i];
      case 'durPlan': return durOf(i);
      case 'exportedAlapStart': return t.spider && t.spider.LS != null ? t.spider.LS : aug.LS[i];
      case 'exportedAsapStart': return t.spider && t.spider.ES != null ? t.spider.ES : aug.ES[i];
      default: return (model.alap.get(t.code) ? aug.LS : aug.ES)[i];
    }
  };
  if (o.limits && o.limits.length && !o.priorityValues && o.field === 'alapStart') {
    const b = solveSpiderRsc(net, model, { ...opts, limits: undefined });
    if (b.ok && b.LS) o.priorityValues = (b.LS as Array<number | null>).map((v, i) => dir * (v ?? aug.LS[i]));
  }
  const fv: number[] = o.priorityValues ? o.priorityValues.slice() : (tasks as AnyRecord[]).map((_, i) => dir * (fieldOf(i) ?? 0));
  if (o.previous && o.previous.starts && !o.priorityValues) (tasks as AnyRecord[]).forEach((t, i) => { const p = o.previous.starts[t.code], d = o.previous.dur && o.previous.dur[t.code]; if (p != null && (d == null || d === durOf(i))) fv[i] = dir * p; });
  const keyOf = (i: number): number[] => {
    const k = [fv[i], o.ignorePrior ? 0 : -(eff || own)[i], ...(eff && !o.ignorePrior ? [-own[i]] : []), durOf(i), logic.TF[i] ?? 0, i];
    if (pm && pm.first && !o.ignorePrior) k.unshift(-eff![i]);
    if (relV) k.unshift(relV[i]);
    if (phaseV) k.unshift(phaseV[i]);
    return k;
  };
  const cmp = (a: number[], b: number[]): number => { for (let k = 0; k < a.length; k++) { if (a[k] < b[k]) return -1; if (a[k] > b[k]) return 1; } return 0; };

  const occ = new Map<string, OccItem[]>(), done = new Uint8Array(n), order: number[] = [], delay: Array<AnyRecord | null> = new Array(n).fill(null), assigned: Array<AnyRecord[] | null> = new Array(n).fill(null);
  const intr: AnyRecord | null = o.interruptions !== undefined ? o.interruptions : (net.options.interruptions || null);
  const pieces: Array<Array<[number, number]> | null> = new Array(n).fill(null), interruptions: Array<AnyRecord[] | null> = new Array(n).fill(null);
  const placeSplit = (i: number, wStart: number) => {
    const c = calOf(i), dd = durOf(i), t = tasks[i], dem = demOf(t.code);
    const minChunk: number = t.minChunk || 0, restrict: number | null = intr!.restrict == null ? null : intr!.restrict;
    let w = wStart;
    for (let attempt = 0; attempt < 10000; attempt++) {
      let rem = dd, cur = w, lastEnd: number | null = null, restartAt: number | null = null, pendingBy: string[] = [];
      const got: Array<[number, number]> = [], interrupts: AnyRecord[] = [], blockers: AnyRecord[] = [];
      for (let guard = 0; rem > 0 && guard < 100000; guard++) {
        const s0 = c.startAt(cur), segs = segmentsOf(c, s0, rem);
        let at: number | null = null, next: number | null = null, who: { code: string | null; resource: string } | null = null;
        for (const a of dem.fixed) {
          const cf = firstConflict(segs, occ.get(a.res) || [], a.units, model.resources.get(a.res)!.capacity, o.occupancy === 'span', model.resources.get(a.res)!.avail || null, a.ch || null);
          if (cf && (at == null || cf.at < at)) { at = cf.at; next = cf.next; who = { code: cf.blocker, resource: a.res }; }
        }
        const run: number = at == null ? rem : Math.max(0, c.idx(at) - c.idx(s0));
        if (run > 0 && (run >= minChunk || run >= rem)) {
          const take = Math.min(run, rem), w0p: number = c.idx(s0);
          if (lastEnd != null && w0p > lastEnd) {
            if (restrict != null && w0p - lastEnd > restrict) { restartAt = w0p; break; }
            interrupts.push({ from: c.finishAt(lastEnd), to: s0, by: [...new Set(pendingBy)] });
          }
          got.push(...segmentsOf(c, s0, take)); rem -= take; lastEnd = w0p + take; pendingBy = [];
          if (rem <= 0) break;
        }
        if (at == null) break;
        blockers.push({ code: who!.code, resource: who!.resource, conflicts: [] });
        if (lastEnd != null && who!.code) pendingBy.push(who!.code);
        const nw: number = c.idx(next);
        cur = nw > cur ? nw : cur + Math.max(1, run);
      }
      if (restartAt != null) { w = restartAt; continue; }
      return { start: got[0][0], finish: got[got.length - 1][1], pieces: got, interrupts, blockers, chosen: dem.fixed.slice() };
    }
    return null;
  };

  const limIx = new Map<string, number>((tasks as AnyRecord[]).map((t, i) => [t.code, i]));
  const supplyAt = (x: AnyRecord): number => { const j = limIx.get(x.code); return j != null && S[j] != null ? S[j]! : x.time; };
  const flow = (L: AnyRecord): void => {
    const ev = (L.sup as AnyRecord[]).map((x) => ({ code: x.code, amount: x.amount, time: supplyAt(x) })).sort((p, q) => p.time - q.time);
    const periods: AnyRecord[] = []; let cum = 0, from = 0, by: string[] = [];
    for (let k = 0; k < ev.length;) {
      let m = k; while (m < ev.length && ev[m].time === ev[k].time) { cum += ev[m].amount; by = by.concat(ev[m].code); m++; }
      periods.push({ from, to: ev[k].time, cap: cum - ev.slice(k, m).reduce((q, x) => q + x.amount, 0), by: by.slice(0, by.length - (m - k)) });
      from = ev[k].time; k = m;
    }
    periods.push({ from, to: 8.64e15, cap: cum, by });
    let c0 = 0;
    L.periods = periods; L.ev = ev.map((x) => ({ code: x.code, time: x.time, from: c0, to: (c0 += x.amount) }));
  };
  const lims: AnyRecord[] = ((o.limits || []) as AnyRecord[]).map((L): AnyRecord | null => {
    if (!L || !L.use) return null;
    if (L.periods && L.periods.length) return L;
    const sup = (L.supplies || []).filter((x: AnyRecord) => x.amount > 0);
    if (!sup.length) return null;
    const M: AnyRecord = { ...L, cumulative: true, sup }; flow(M); return M;
  }).filter((x): x is AnyRecord => x !== null);
  const drawn: Array<Array<{ s: number; a: number; i?: number }>> = lims.map(() => []);
  const taken = lims.map(() => 0), limitWarnings: Array<{ act: string; limit: string }> = [], limLinks: AnyRecord[] = [], atSupply = new Map<number, AnyRecord>();
  const isFund = (L: AnyRecord): boolean => Boolean(L.strict || /^(Object|Cost component)/.test(L.label || ''));
  const fundingOn = lims.some(isFund);
  const leadOf = (L: AnyRecord, code: string): number => (L.lead && L.lead[code] > 0 ? Math.round(L.lead[code] / net.unit) : 0);
  const limitJump = (code: string, w: number, c: AnyRecord, skip: Set<number>) => {
    for (let k = 0; k < lims.length; k++) {
      const L = lims[k], a = +L.use[code] || 0; if (a <= 0 || skip.has(k)) continue;
      if (L.sup) flow(L);
      const ld = leadOf(L, code), st: number = c.startAt(w + ld);
      let next: number | null = null;
      for (const p of L.periods as AnyRecord[]) {
        if (L.cumulative ? p.to <= st : st < p.from || st >= p.to) continue;
        const sum = drawn[k].reduce((q, d) => (d.a < 0 ? d.s <= st : L.cumulative ? d.s < p.to : d.s >= p.from && d.s < p.to) ? q + d.a : q, 0);
        if (sum + a > p.cap + 1e-9) { const sup = drawn[k].reduce((m, d) => (d.a < 0 && d.s > st && d.s < m ? d.s : m), p.to as number); if (next == null || sup < next) next = sup; }
      }
      if (next != null) return { next, id: L.id, k, label: L.label, lead: ld, ...(isFund(L) ? { fund: true } : {}), ...(L.cumulative && L.strict && next >= Math.max(...(L.periods as AnyRecord[]).map((p) => p.to)) ? { short: true } : {}) };
    }
    return null;
  };

  const logicStart: Array<number | null> = new Array(n).fill(null);
  let left = 0; for (let i = 0; i < n; i++) if (!isHam(i)) left++;
  const floorOf = (i: number): number => { let v: number = net.dataDate; for (const k of tasks[i].cstr || []) if (k.type === 'CS_MSOA' && k.t != null) v = Math.max(v, k.t); return v; };
  const driver: Array<AnyRecord | null> = new Array(n).fill(null);
  const wLogic = (i: number): number => {
    const c = calOf(i), dd = durOf(i);
    let w: number = c.idx(floorOf(i)), drv: AnyRecord | null = null;
    for (const l of pred[i]) {
      const x: number = c.idx(shift(l.type === 'FS' || l.type === 'FF' ? F[l.from]! : startOf(l), l.lag, lagCal(l)));
      const v = l.type === 'FF' || l.type === 'SF' ? x - dd : x;
      if (v >= w) { w = v; drv = l; }
    }
    if (!drv && brokenIn[i].length) { let bx = -Infinity; for (const l of brokenIn[i]) { const x: number = c.idx(shift(l.type === 'FS' ? F[l.from]! : startOf(l), l.lag, lagCal(l))); if (Number.isFinite(x) && x > bx) { bx = x; drv = l; } } }
    driver[i] = drv;
    return w;
  };
  let floorS: number | null = null;
  const teamInfo: AnyRecord[][] = [];
  const teamsOf = (code: string) => teamDemandsOf(o.teams, model, code);
  for (let i = 0; o.teams && i < n; i++) {
    const tm = tasks[i].status !== 'Complete' && durOf(i) > 0 ? teamsOf(tasks[i].code) : null; if (!tm) continue;
    let key: string = tasks[i].cal; const codes: string[] = [];
    for (const x of tm.ordered) if (x.calendar) {
      const k: string | null = net.calWith(key, x.calendar);
      if (!k) return { ok: false, error: `activity ${tasks[i].code}: the calendar ${x.calendar} of team ${x.id} is not in the file or never works at the same time as ${key}, scheduling aborted` };
      key = k; codes.push(x.calendar);
    }
    if (codes.length) { teamCal[i] = codes; teamKey[i] = key; }
  }
  const feasDay = (i: number): number => {
    const c = calOf(i), dd = durOf(i), t = tasks[i], dem = demOf(t.code), span = o.occupancy === 'span';
    if (t.status === 'Complete') return -Infinity;
    let w = wLogic(i);
    if (dd > 0) for (let g = 0; g < 100000; g++) {
      const segs = segmentsOf(c, c.startAt(w), dd), chosen: Array<{ res: string; units: number; ch?: number[] }> = []; let blk: { next: number } | null = null;
      for (const a of dem.fixed) { const r = model.resources.get(a.res)!, cf = firstConflict(segs, occ.get(a.res) || [], a.units, r.capacity, span, r.avail || null, a.ch || null); if (cf) { blk = cf; break; } chosen.push(a); }
      if (!blk) for (const p of dem.pools) {
        const fitsFn = (rc: string, u: number) => { const mine: OccItem[] = chosen.filter((x) => x.res === rc).map((x) => ({ s: 0, f: 0, u: x.units, ch: x.ch, code: t.code, segs })); return firstConflict(segs, [...(occ.get(rc) || []), ...mine], u, model.resources.get(rc)!.capacity, span, model.resources.get(rc)!.avail || null); };
        const pk = p.min != null ? poolPicks(1, p.allowed, () => 1, (rc) => fitsFn(rc, p.units)) : poolPicks(p.units, p.allowed, (rc) => model.resources.get(rc)!.capacity, fitsFn);
        if (pk.blk) { blk = pk.blk; break; }
        for (const x of pk.picks!) chosen.push({ res: x.res, units: p.min != null ? p.units : x.units });
      }
      if (!blk) break;
      const nw: number = c.idx(blk.next); w = nw > w ? nw : w + 1;
    }
    return c.startAt(w);
  };
  const tiers = (phaseV ? 1 : 0) + (relV ? 1 : 0) + (pm && pm.first && !o.ignorePrior ? 1 : 0);
  while (left > 0) {
    let pick = -1, pk: number[] | null = null;
    for (let i = 0; i < n; i++) {
      if (isHam(i) || done[i] || !pred[i].every((l) => done[l.from])) continue;
      const k = keyOf(i);
      if (o.parallel) k.splice(tiers, 0, feasDay(i));
      if (pk == null || cmp(k, pk) < 0) { pick = i; pk = k; }
    }
    if (pick < 0) return { ok: false, error: 'RSC stalled' };
    for (const seen = new Set<number>([pick]); ;) {
      let nx = -1;
      for (const L of lims) if (L.sup && +L.use[tasks[pick].code] > 0) for (const x of L.sup as AnyRecord[]) { const j = limIx.get(x.code); if (nx < 0 && j != null && !seen.has(j) && !isHam(j) && !done[j] && pred[j].every((l) => done[l.from])) nx = j; }
      if (nx < 0) break;
      seen.add(nx); pick = nx;
    }
    const i = pick, c = calOf(i), dd = durOf(i), t = tasks[i], dem = demOf(t.code);
    if (t.status === 'Complete' && t.actEnd != null) {
      S[i] = t.actStart ?? t.actEnd; F[i] = t.actEnd; done[i] = 1; left--; order.push(i); assigned[i] = [];
      continue;
    }
    const w0 = wLogic(i);
    let w: number = o.minimizeParallel && dem.variable && dd > 0 && floorS != null ? Math.max(w0, c.idx(floorS)) : w0;
    let start = 0, finish = 0, chosen: AnyRecord[] = [], lastRes: string | null = null;
    const blockers: AnyRecord[] = [], openLim = new Set<number>();
    let partsOf = new Map<AnyRecord, Array<{ segs: Array<[number, number]>; pct: number; s: number; f: number }>>();
    const tm = dd > 0 ? teamsOf(t.code) : null, fixedD = tm ? tm.fixed : dem.fixed;
    const varOn = !tm && !o.minimizeParallel && o.occupancy === 'work';
    const need = (a: AnyRecord): number => (varOn && a.min != null ? a.min : a.units);
    const chOf = (a: AnyRecord): number[] | null => (need(a) === a.units ? (a.ch || null) : null);
    const prof: Array<{ dur: number; pct: number }> | null = !tm && o.loadProfile && o.loadProfile[t.code] && o.loadProfile[t.code].length ? o.loadProfile[t.code] : null;
    const stg: Array<{ lag: number; pct: number }> | null = dd > 0 && t.stages && dd === t.dur && !t.continuous && !dem.pools.length && !prof && !tm ? t.stages : null;
    const sp = dd > 0 && !stg && intr && t.split && !t.continuous && !dem.pools.length && !prof && !tm ? placeSplit(i, w) : null;
    if (dd <= 0) {
      let v = floorOf(i);
      for (const l of pred[i]) v = Math.max(v, shift(l.type === 'FS' || l.type === 'FF' ? F[l.from]! : startOf(l), l.lag, lagCal(l)));
      start = finish = settle(c, v); logicStart[i] = start;
    } else if (sp) {
      start = sp.start; finish = sp.finish; chosen = sp.chosen; blockers.push(...sp.blockers);
      pieces[i] = sp.pieces; interruptions[i] = sp.interrupts;
      logicStart[i] = c.startAt(w0);
      for (const a of chosen) { if (!occ.has(a.res)) occ.set(a.res, []); occ.get(a.res)!.push({ s: start, f: finish, u: a.units, ch: a.ch, code: t.code, segs: sp.pieces }); }
    } else {
      for (let guard = 0; guard < 100000; guard++) {
        if (t.continuous) w = fitContinuous(c, w, dd);
        start = c.startAt(w); finish = c.finishAt(w + dd);
        const segs = stg ? stageSegs(c, w, dd, stg).segs : segmentsOf(c, start, dd), steps = prof ? stepsOf(segs, c.unit, prof) : null;
        let blk: { next: number; blocker: string | null; at: number } | null = null; chosen = []; const fails: AnyRecord[] = [];
        partsOf = new Map();
        for (const a of fixedD) {
          const r = model.resources.get(a.res)!;
          let cf: { next: number; blocker: string | null; at: number } | null = null;
          const pts = a.lag != null ? (a.lag < dd ? [partOf(segmentsOf(c, c.startAt(w + a.lag), dd - a.lag))] : []) : steps;
          if (pts) partsOf.set(a, pts);
          if (pts) { for (const st of pts) if (a.units * st.pct > 0 && (cf = firstConflict(st.segs, occ.get(a.res) || [], a.units * st.pct / 100, r.capacity, o.occupancy === 'span', r.avail || null))) break; }
          else cf = firstConflict(segs, occ.get(a.res) || [], need(a), r.capacity, o.occupancy === 'span', r.avail || null, chOf(a));
          if (cf) { if (!blk) { blk = cf; lastRes = a.res; } fails.push({ resource: a.res, next: cf.next, blocker: cf.blocker }); continue; }
          chosen.push(a);
        }
        if (!blk) for (const p of dem.pools) {
          const fitsFn = (rc: string, u: number) => {
            const mine: OccItem[] = chosen.filter((x) => x.res === rc).map((x) => ({ s: start, f: finish, u: need(x), ch: chOf(x), code: t.code, segs }));
            return firstConflict(segs, [...(occ.get(rc) || []), ...mine], u, model.resources.get(rc)!.capacity, o.occupancy === 'span', model.resources.get(rc)!.avail || null);
          };
          const pkRes = p.min != null ? poolPicks(1, p.allowed, () => 1, (rc) => fitsFn(rc, need(p))) : poolPicks(p.units, p.allowed, (rc) => model.resources.get(rc)!.capacity, fitsFn);
          if (pkRes.blk) { blk = pkRes.blk; lastRes = p.pool; break; }
          for (const x of pkRes.picks!) chosen.push({ res: x.res, units: p.min != null ? p.units : x.units, pool: p.pool, ...(p.min != null ? { min: p.min } : {}) });
        }
        if (!blk) {
          const lj = lims.length ? limitJump(t.code, w, c, openLim) : null;
          if (!lj) break;
          if (lj.next >= LIMIT_OPEN) { limitWarnings.push({ act: t.code, limit: lj.id }); openLim.add(lj.k); continue; }
          blockers.push({ code: null, resource: lj.id, conflicts: [], limit: true, label: lj.label, ...(lj.fund ? { fund: true } : {}), ...(lj.short ? { short: true } : {}) });
          if (lj.short) break;
          const lw: number = c.idx(lj.next) - lj.lead; w = lw > w ? lw : w + 1;
          continue;
        }
        blockers.push({ code: blk.blocker, resource: lastRes, conflicts: fails });
        const nw: number = c.idx(blk.next);
        w = stg ? w + Math.max(1, nw - c.idx(blk.at)) : nw > w ? nw : w + 1;
      }
      logicStart[i] = c.startAt(w0);
      lims.forEach((L, k) => {
        const a = +L.use[t.code] || 0; if (a <= 0) return;
        const es: number = c.startAt(c.idx(start) + leadOf(L, t.code)); drawn[k].push({ s: es, a, i });
        if (L.ev) {
          const d0 = taken[k], fund = isFund(L); taken[k] += a;
          for (const e of L.ev as AnyRecord[]) {
            if ((fund ? e.from <= d0 && d0 < e.to : e.from < taken[k] && e.to > d0) && limIx.has(e.code) && limIx.get(e.code) !== i) {
              const supIdx = limIx.get(e.code)!;
              if (leadOf(L, t.code) && e.time >= start && durOf(supIdx) === 0 && !atSupply.has(i) && !fundingOn) atSupply.set(i, L);
              limLinks.push({ from: supIdx, to: i, type: durOf(supIdx) > 0 ? 'SS' : 'FS', lag: fund ? Math.max(-leadOf(L, t.code), Math.min(0, c.idx(start) - c.idx(e.time))) : Math.min(0, c.idx(start) - c.idx(e.time)), cal: net.options.projCal, limit: L.id });
            }
          }
        }
      });
      const sg = stg ? stageSegs(c, w, dd, stg) : null, segs = sg ? sg.segs : segmentsOf(c, start, dd);
      if (sg) { start = segs[0][0]; finish = segs[segs.length - 1][1]; pieces[i] = segs; interruptions[i] = sg.gaps; }
      for (const a of chosen) {
        if (!occ.has(a.res)) occ.set(a.res, []);
        if (partsOf.has(a)) for (const st of partsOf.get(a)!) occ.get(a.res)!.push({ s: st.s, f: st.f, u: a.units * st.pct / 100, code: t.code, segs: st.segs });
        else occ.get(a.res)!.push({ s: start, f: finish, u: need(a), ch: chOf(a), code: t.code, segs, ...(varOn && a.min != null ? { max: a.units, dem: a } : {}) });
      }
    }
    S[i] = start; F[i] = finish; done[i] = 1; left--; order.push(i);
    lims.forEach((L, k) => { const a = +L.use[t.code] || 0; if (a < 0 && L.cumulative) drawn[k].push({ s: finish, a }); });
    if (dd > 0) floorS = start;
    if (tm) {
      const w1 = teamWeights(tm.ordered, dd), tot = w1.reduce((q, v) => q + v, 0);
      teamInfo[i] = tm.ordered.map((x, k) => ({ id: x.id, lag: x.lag > 0 ? x.lag : 0, start: x.lag < dd ? c.startAt(w + (x.lag > 0 ? x.lag : 0)) : null, finish, members: ((x.members || []) as AnyRecord[]).map((m) => m.res), ...(tm.volume > 0 && tot > 0 ? { share: tm.volume * w1[k] / tot } : {}) }));
    }
    assigned[i] = dd > 0 ? chosen : [];
    if (blockers.length) {
      const same = blockers.filter((b) => !!b.limit === !!blockers[0].limit);
      const last = blockers[blockers.length - 1].fund ? blockers[blockers.length - 1] : same[same.length - 1];
      let named = last.conflicts.length ? last.conflicts[0] : { resource: last.resource, blocker: last.code };
      for (const cf of o.parallel ? [] : last.conflicts) if (model.resources.get(cf.resource)!.capacity < model.resources.get(named.resource)!.capacity) named = cf;
      delay[i] = { kind: last.limit ? 'limit' : 'resource', resource: named.resource, resourceName: (model.resources.get(named.resource) || model.skills.get(named.resource) || ({} as AnyRecord)).name || named.resource, blocker: named.blocker, blockers, from: logicStart[i], to: start, delayMs: start - logicStart[i]!, assignments: chosen, ...(blockers.some((b) => b.short) ? { limitShort: true } : {}), ...(last.limit ? { limit: { id: last.resource, label: last.label } } : {}) };
    } else if (atSupply.has(i) && start === logicStart[i] && !o.optim) {
      const L = atSupply.get(i)!; delay[i] = { kind: 'limit', resource: L.id, resourceName: L.id, blocker: null, blockers: [], from: logicStart[i], to: start, delayMs: 0, assignments: chosen, limit: { id: L.id, label: L.label } };
    } else if (dd > 0 || driver[i]) delay[i] = { kind: 'logic', driver: driver[i] ? { pred: tasks[driver[i]!.from].code, type: driver[i]!.type, lag: driver[i]!.lag } : null, assignments: chosen };
  }

  const topped = new Map<AnyRecord, VariableStep[]>();
  for (const [rc, list] of occ) {
    const vs = list.filter((e) => e.max != null); if (!vs.length) continue;
    const r = model.resources.get(rc)!, pts = new Set<number>();
    for (const e of list) for (const [a, b] of e.segs) { pts.add(a); pts.add(b); }
    const P = [...pts].sort((x, y) => x - y), got = new Map<OccItem, VariableStep[]>(vs.map((e) => [e, []]));
    for (let k = 0; k + 1 < P.length; k++) {
      const l = P[k], rr = P[k + 1], live = list.filter((e) => e.segs.some(([a, b]) => a <= l && b >= rr));
      if (!live.some((e) => e.max != null)) continue;
      let free = r.capacity; if (r.avail) for (const p of r.avail) if (p.s <= l && l < p.f) free = p.cap;
      for (const e of live) free -= e.u;
      for (const e of live) {
        if (e.max == null) continue;
        const add = Math.max(0, Math.min(free, e.max - e.u)); free -= add;
        const st = got.get(e)!, last = st[st.length - 1];
        if (last && last.f === l && Math.abs(last.u - (e.u + add)) < 1e-9) last.f = rr; else st.push({ s: l, f: rr, u: e.u + add });
      }
    }
    for (const [e, st] of got) topped.set(e.dem!, st);
  }
  if (topped.size) for (let i = 0; i < n; i++) if (assigned[i]) assigned[i] = assigned[i]!.map((a) => (topped.has(a) ? { ...a, steps: topped.get(a) } : a));

  const placeHammocks = (): void => {
    for (let i = 0; i < n; i++) {
      if (!isHam(i)) continue;
      const c = calOf(i); let s: number | null = null, f: number | null = null;
      for (const l of links) {
        if (l.to !== i || S[l.from] == null || isHam(l.from)) continue;
        const v = shift(l.type === 'FS' || l.type === 'FF' ? F[l.from]! : S[l.from]!, l.lag, lagCal(l));
        if (l.type === 'FS' || l.type === 'SS') s = s == null ? v : Math.min(s, v); else f = f == null ? v : Math.max(f, v);
      }
      S[i] = c.snapStart(s ?? net.dataDate);
      F[i] = f != null ? c.snapFinish(Math.max(f, S[i]!)) : durOf(i) > 0 ? c.add(S[i]!, durOf(i), false) : S[i]!;
      if (F[i]! < S[i]!) S[i] = F[i];
      const m: number | null = tasks[i].main, mp = m != null && pieces[m];
      if (mp) {
        pieces[i] = mp.map(([a, b]): [number, number] => [Math.max(a, S[i]!), Math.min(b, F[i]!)]).filter(([a, b]) => b > a);
        interruptions[i] = (interruptions[m!] || []).filter((g) => g.to > S[i]! && g.from < F[i]!);
      }
    }
  };
  placeHammocks();

  const code2i = new Map<string, number>((tasks as AnyRecord[]).map((t, i) => [t.code, i]));
  const fsPairs = new Set<string>((links as AnyRecord[]).filter((l) => l.type === 'FS').map((l) => l.from + '>' + l.to));
  const gen: AnyRecord[] = [], seen = new Set<string>();
  for (const i of back ? [] : order) {
    const d = delay[i]; if (!d || d.kind !== 'resource' || d.blocker == null) continue;
    const b = code2i.get(d.blocker)!, key = b + '>' + i;
    if (fsPairs.has(key) || seen.has(key)) continue;
    seen.add(key); gen.push({ from: b, to: i, pred: d.blocker, succ: tasks[i].code, resource: d.resource, delayMs: d.delayMs });
  }
  let finish = -Infinity, start0 = Infinity;
  const spanOf = (): void => { finish = -Infinity; start0 = Infinity; for (let i = 0; i < n; i++) if (!isHam(i) && F[i] != null && tasks[i].status !== 'Complete') { finish = Math.max(finish, F[i]!); start0 = Math.min(start0, S[i]!); } };
  spanOf();

  const fsSucc: AnyRecord[][] = Array.from({ length: n }, () => []);
  for (const l of links) if (!isHam(l.from) && !isHam(l.to) && tasks[l.to].status !== 'Complete') fsSucc[l.from].push(l);
  for (const l of gen) if (o.dur && !back && !isHam(l.from) && !isHam(l.to)) fsSucc[l.from].push({ from: l.from, to: l.to, type: 'FS', lag: 0, cal: net.options.projCal });

  const orderLinks: Array<{ from: number; to: number }> = [];
  if (o.resourceOrder === true) {
    const byRes = new Map<string, Array<{ i: number; u: number }>>();
    for (let i = 0; i < n; i++) if (!isHam(i) && S[i] != null && durOf(i) > 0 && assigned[i]) for (const a of assigned[i]!) { if (!byRes.has(a.res)) byRes.set(a.res, []); byRes.get(a.res)!.push({ i, u: a.units }); }
    for (const [r, list] of byRes) {
      const cap = (model.resources.get(r) || ({} as AnyRecord)).capacity;
      if (!(cap > 0)) continue;
      list.sort((p, q) => S[p.i]! - S[q.i]!);
      for (const x of list) {
        const chosenOrd: Array<{ i: number; u: number }> = [];
        for (const y of list) {
          if (x.i === y.i || F[x.i]! > S[y.i]! || x.u + y.u <= cap || tasks[y.i].status === 'Complete' || tasks[x.i].status === 'Complete') continue;
          if (chosenOrd.some((z) => F[z.i]! <= S[y.i]! && z.u + y.u > cap)) continue;
          chosenOrd.push(y);
          if (!fsSucc[x.i].some((l) => l.to === y.i)) { fsSucc[x.i].push({ from: x.i, to: y.i, type: 'FS', lag: 0, cal: net.options.projCal }); orderLinks.push({ from: x.i, to: y.i }); }
        }
      }
    }
  }
  for (const l of limLinks) if (!isHam(l.from) && !isHam(l.to)) fsSucc[l.from].push(l);
  const LS: Array<number | null> = new Array(n).fill(null), LF: Array<number | null> = new Array(n).fill(null), TF: Array<number | null> = new Array(n).fill(null);
  const fsPred: number[][] = Array.from({ length: n }, () => []), pend = new Array<number>(n).fill(0), ready: number[] = [];
  for (let i = 0; i < n; i++) for (const l of fsSucc[i]) { fsPred[l.to].push(i); pend[i]++; }
  for (let i = 0; i < n; i++) if (!isHam(i) && pend[i] === 0) ready.push(i);
  const projF: number = back ? tgt : finish === -Infinity ? net.dataDate : finish, Uh = 3600000 / net.unit;
  const feas = !o.dur || back;
  const lateOcc = new Map<string, Array<{ i: number; ls: number; lf: number; u: number; ch: number[] | null }>>();
  const lateU = (a: AnyRecord): number => (!o.minimizeParallel && o.occupancy === 'work' && a.min != null ? a.min : a.units);
  const lateOrder: number[] = [], moves: Array<{ i: number; res: string; by: number }> = [];
  while (ready.length) {
    let k = ready.length - 1;
    if (back) { let pk: number[] | null = null; ready.forEach((x, j) => { const kx = keyOf(x); if (pk == null || cmp(kx, pk) < 0) { k = j; pk = kx; } }); }
    else if (feas) for (let j = 0; j < ready.length; j++) { const a = ready[j], b = ready[k]; if (F[a]! > F[b]! || (F[a] === F[b] && S[a]! > S[b]!)) k = j; }
    const i = ready.splice(k, 1)[0], c = calOf(i), d = durOf(i), outs = fsSucc[i];
    if (tasks[i].status === 'Complete') continue;
    lateOrder.push(i);
    const anchors = outs.filter((l) => LS[l.to] != null);
    const ss = anchors.filter((l) => l.type === 'SS' || l.type === 'SF'), fa = anchors.filter((l) => l.type === 'FS' || l.type === 'FF');
    const bound = (l: AnyRecord): number => shift(l.type === 'FF' || l.type === 'SF' ? LF[l.to]! : LS[l.to]!, -l.lag, lagCal(l));
    let wLF: number = c.idx(projF);
    if (fa.length) { let m = Infinity; for (const l of fa) m = Math.min(m, c.idx(bound(l))); if (m < Infinity) wLF = m; }
    if (d <= 0) {
      const vs = anchors.map((l) => { const v = bound(l); return l.limit ? c.snapStart(l.lag < 0 ? Math.floor(v / 60000) * 60000 : v) : v; });
      LS[i] = LF[i] = vs.length ? Math.min(...vs) : projF;
    } else {
      LF[i] = c.finishAt(wLF);
      LS[i] = c.add(LF[i]!, -d, true);
      if (ss.length) { const cap = Math.min(...ss.map((l) => c.snapStart(bound(l)))); if (cap < LS[i]!) { LS[i] = cap; LF[i] = c.add(cap, d, false); } }
      if (feas && assigned[i] && assigned[i]!.length) {
        let lastJump: { res: string; by: number } | null = null;
        for (let guard = 0; guard < 10000; guard++) {
          let jump: number | null = null, jr: { res: string; by: number } | null = null;
          for (const a of assigned[i]!) {
            const cap = (model.resources.get(a.res) || ({} as AnyRecord)).capacity, ov = (lateOcc.get(a.res) || []).filter((b) => b.ls < LF[i]! && b.lf > LS[i]!);
            if (!(cap > 0) || !ov.length) continue;
            for (const t of [LS[i]!, ...ov.map((b) => b.ls).filter((x) => x > LS[i]!)].sort((x, y) => y - x)) {
              const act = ov.filter((b) => b.ls <= t && b.lf > t);
              if (!fits(act, lateU(a), lateU(a) === a.units ? (a.ch || null) : null, cap)) { const m = Math.max(...act.map((b) => b.ls)); if (jump == null || m < jump) { jump = m; jr = { res: a.res, by: act.find((b) => b.ls === m)!.i }; } break; }
            }
          }
          const nf: number | null = jump == null ? null : c.finishAt(c.idx(jump));
          if (nf == null || nf >= LF[i]!) break;
          LF[i] = nf; LS[i] = c.add(nf, -d, true); lastJump = jr;
        }
        if (back && lastJump) moves.push({ i, ...lastJump });
        for (const a of assigned[i]!) { if (!lateOcc.has(a.res)) lateOcc.set(a.res, []); lateOcc.get(a.res)!.push({ i, ls: LS[i]!, lf: LF[i]!, u: lateU(a), ch: lateU(a) === a.units ? (a.ch || null) : null }); }
      }
    }
    const rawH = S[i] == null ? 0 : (c.idx(LS[i]!) - c.idx(S[i]!)) / Uh;
    TF[i] = rawH < 0 ? 0 : rawH;
    for (const p of fsPred[i]) { pend[p]--; if (pend[p] === 0 && !isHam(p)) ready.push(p); }
  }
  if (back) {
    for (let i = 0; i < n; i++) {
      if (isHam(i) || LS[i] == null || tasks[i].status === 'Active') continue;
      S[i] = LS[i]; F[i] = LF[i]; TF[i] = 0; pieces[i] = interruptions[i] = null;
      if (assigned[i]) assigned[i] = assigned[i]!.map(({ steps: _s, ...a }) => a);
    }
    placeHammocks(); spanOf();
    order.length = 0; order.push(...lateOrder);
    delay.fill(null); gen.length = 0;
    const seenB = new Set<string>();
    for (const m of moves) {
      const key = m.i + '>' + m.by, ms = LS[m.by]! - LS[m.i]!, cur = delay[m.by];
      if (seenB.has(key)) continue;
      seenB.add(key); gen.push({ from: m.i, to: m.by, pred: tasks[m.i].code, succ: tasks[m.by].code, resource: m.res, delayMs: ms });
      if (!cur || ms > cur.delayMs) delay[m.by] = { kind: 'resource', resource: m.res, resourceName: (model.resources.get(m.res) || model.skills.get(m.res) || ({} as AnyRecord)).name || m.res, blocker: tasks[m.i].code, blockers: [], from: LS[m.i], to: LS[m.by], delayMs: ms, assignments: assigned[m.by] || [] };
    }
    for (let i = 0; i < n; i++) if (!isHam(i) && !delay[i] && durOf(i) > 0 && tasks[i].status !== 'Complete') { wLogic(i); delay[i] = { kind: 'logic', driver: driver[i] ? { pred: tasks[driver[i]!.from].code, type: driver[i]!.type, lag: driver[i]!.lag } : null, assignments: assigned[i] || [] }; }
  }
  const limitShort = order.filter((i) => delay[i] && delay[i]!.limitShort).map((i) => tasks[i].code);
  return { ok: true, S, F, LS, LF, TF, start: start0, finish, delay, ...(limitShort.length ? { limitShort } : {}), assigned, links: gen, orderLinks, limitLinks: limLinks, lateFeasible: feas, ...(back ? { backward: true } : {}), order, priority: { field: o.field, direction: o.direction, values: fv, own, ...(eff ? { eff } : {}) }, cpm: logic, augmented: aug, options: o, pieces, interruptions, ...(limitWarnings.length ? { limitWarnings } : {}), ...(teamInfo.length ? { teams: teamInfo } : {}), ...(Object.keys(teamCal).length ? { teamCal } : {}) };
}

export function levelSpider(input: unknown, opts: AnyRecord = {}): { net: AnyRecord; model: SpiderResourceModel; res: AnyRecord } {
  const { net: netOpts, ...rest } = opts;
  const sp = parseSpiderJSON(input);
  const net = networkFromSpider(sp, netOpts || {}) as AnyRecord;
  const model = readSpiderResourceModel(sp);
  return { net, model, res: solveSpiderRsc(net, model, rest) };
}

export function rscDragPrepare(net: AnyRecord, model: SpiderResourceModel, o: AnyRecord = {}): RscDragContext {
  const base = solveSpiderRsc(net, model, o);
  if (!base.ok) return { ok: false, error: base.error };
  const todo: number[] = [];
  (net.tasks as AnyRecord[]).forEach((t, i) => { if (t.type !== 'hammock' && t.dur > 0) todo.push(i); });
  return { ok: true, net, model, o, base, pc: net.cals[net.options.projCal], U: 3600000 / net.unit, todo };
}

export function rscDragOne(ctx: RscDragContext | null, i: number): number | null {
  if (!ctx) return null;
  const res = solveSpiderRsc(ctx.net!, ctx.model!, { ...(ctx.o || {}), dur: { ...((ctx.o && ctx.o.dur) || {}), [i]: 0 } });
  if (ctx.base!.backward) return res.ok ? Math.max(0, ctx.pc!.idx(res.start) - ctx.pc!.idx(ctx.net!.dataDate)) : null;
  return res.ok ? ctx.pc!.idx(ctx.base!.finish) - ctx.pc!.idx(res.finish) : null;
}

export function rscDrag(net: AnyRecord, model: SpiderResourceModel, opts: AnyRecord = {}): { ok: boolean; error?: string; base?: AnyRecord; hours?: Array<number | null>; units?: Array<number | null> } {
  const { only, ...o } = opts;
  const ctx = rscDragPrepare(net, model, o);
  if (!ctx.ok) return { ok: false, error: ctx.error };
  const hours: Array<number | null> = new Array(net.tasks.length).fill(null), units: Array<number | null> = new Array(net.tasks.length).fill(null);
  for (const i of ctx.todo!) {
    if (only && !only.includes(i)) continue;
    const u = rscDragOne(ctx, i);
    if (u == null) continue;
    units[i] = u; hours[i] = u / ctx.U!;
  }
  return { ok: true, base: ctx.base, hours, units };
}

export const DISPATCH_VARIANTS: DispatchVariantSpec[] = ['start', 'alapStart', 'asapStart', 'alapFinish', 'asapFinish'].flatMap((field) => (['asc', 'desc'] as const).map((direction) => ({ field, direction })));

export function bestDispatchScore(net: AnyRecord, res: AnyRecord, field: string): { realFinish: number; workingUnits: number; key: [number, number, number] } {
  const { tasks } = net, pc = net.cals[net.options.projCal];
  let rf = -Infinity;
  for (let i = 0; i < tasks.length; i++) { const t = tasks[i]; if (t.type === 'hammock' || t.dur <= 0 || t.status === 'Complete' || res.F[i] == null) continue; if (res.F[i] > rf) rf = res.F[i]; }
  const realFinish = rf === -Infinity ? res.finish : rf;
  let resourceDays = 0;
  for (let i = 0; i < tasks.length; i++) { const t = tasks[i]; if (t.type === 'hammock' || res.S[i] == null || res.F[i] == null || !res.assigned || !res.assigned[i]) continue; const u = (res.assigned[i] as AnyRecord[]).reduce((s, a) => s + (a.units || 0), 0); resourceDays += u * (pc.idx(res.F[i]) - pc.idx(res.S[i])); }
  const workingUnits = pc.idx(realFinish) - pc.idx(res.start);
  return { realFinish, workingUnits, key: [workingUnits, field === 'alapFinish' ? 0 : 1, resourceDays] };
}

const cmpKey = (a: number[], b: number[]): number => { for (let k = 0; k < a.length; k++) { if (a[k] < b[k]) return -1; if (a[k] > b[k]) return 1; } return 0; };

export function bestOfDispatchVariants(net: AnyRecord, model: SpiderResourceModel, opts: AnyRecord = {}): { ok: boolean; best: AnyRecord | null; variants: AnyRecord[] } {
  const variants: AnyRecord[] = [];
  let best: AnyRecord | null = null, bestKey: number[] | null = null;
  for (const v of DISPATCH_VARIANTS) {
    const res = solveSpiderRsc(net, model, { ...opts, field: v.field, direction: v.direction });
    if (!res.ok) continue;
    const s = bestDispatchScore(net, res, v.field);
    const row = { ...v, name: v.field + (v.direction === 'desc' ? '-' : ''), finish: res.finish, workingUnits: s.workingUnits, realFinish: s.realFinish };
    variants.push(row);
    if (!bestKey || cmpKey(s.key, bestKey) < 0) { bestKey = s.key; best = { ...row, res }; }
  }
  return { ok: !!best, best, variants };
}
