// ALICE materials (G7, docs/roadmap/alice-parity.md): reusable stock and consumables, over a.alice.materials ({ name, action, amount }) and the pool
// project.alice.materials ({ name, type: 'Reusable' | 'Consumable', qty, unitCost }).
// Reusable: an operation that Requires it takes `amount` units from its start until the operation of the same element that Supplies it back
// finishes (no Supplies: held to the end, warned). At most `qty` units are held on any day. resolveStock repairs a plan the way the exclusion
// groups do: the first over-limit hold waits (soft FS, run 'mat') for the earliest-ending hold already running, then the plan is levelled again.
// Consumable with no Provides anywhere: totals and cost only (amount x unitCost). A Provides (G39, cash) releases `amount` on the activity's finish
// day (F); a Requires consumes `amount` on its start day (S). End-of-day balance = Provides with F <= d minus Requires with S <= d.
// ASSUMED: on one day Provides are counted before Requires, so a delivery can fund a start that day. A week is 7 engine days from day 0; the table
// is the end-of-day balance on the week's last day inside the plan, and the lowest end-of-day balance in that week.
// ASSUMED: the consumer that first drives the balance below 0 waits on a soft FS (run 'mat') from the earliest later Provides whose own amount is at
// least that one draw. A draw no such delivery can cover stops the repair (60 + 60 against a delivery of 100 stays short).
// Amount is a number. A formula string is read only through formula.ts evalAmount (G38 assignment amounts) with a.alice.vars; recipe import already
// stores the number. A failed formula counts as 0.
import { airl, makeOrder, findCycle } from '../../engine/engine.js';
import { wasmStockCheck, wasmWalkCash } from '../../engine/analysisWasmBridge.ts';
import { evalAmount } from './formula.ts';

export interface AliceMaterialPoolItem {
  name: string;
  type?: string;
  qty?: number | null;
  unitCost?: number;
  [k: string]: unknown;
}

export interface AliceMaterialUsage {
  name: string;
  action?: string;
  amount?: number | string;
  [k: string]: unknown;
}

export interface AliceMaterialPred {
  id: string;
  type?: string;
  lag?: number;
  soft?: boolean;
  run?: string;
  [k: string]: unknown;
}

export interface AliceMaterialActivity {
  id: string;
  wbs?: string | null;
  preds: AliceMaterialPred[];
  alice?: {
    element?: string | null;
    materials?: AliceMaterialUsage[];
    vars?: Record<string, number>;
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export interface AliceMaterialProject {
  activities?: AliceMaterialActivity[];
  alice?: {
    materials?: AliceMaterialPoolItem[];
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export interface AliceScheduleResult {
  ok?: boolean;
  S: Record<string, number>;
  F: Record<string, number>;
  makespan: number;
  [k: string]: unknown;
}

export interface MaterialHold {
  material: string;
  units: number;
  take: string;
  give: string | null;
  from: number;
  to: number;
}

export interface StockViolation {
  material: string;
  day: number;
  use: number;
  qty: number;
}

export interface ConsumableSummary {
  name: string;
  total: number;
  cost: number;
}

export interface StockCheckResult {
  violations: StockViolation[];
  consumables: ConsumableSummary[];
  warnings: string[];
}

export interface CashWeekBalance {
  week: number;
  end: number;
  min: number;
}

export interface CashLimitedItem {
  name: string;
  short: number[];
  weeks: CashWeekBalance[];
}

export interface CashCheckResult {
  warnings: Array<{ name: string; code: string }>;
  limited: CashLimitedItem[];
}

export interface ResolveStockOptions {
  maxIter?: number;
}

export interface ResolveStockResult {
  ok: boolean;
  why?: string;
  project: AliceMaterialProject;
  order?: string[];
  res?: AliceScheduleResult;
  check?: StockCheckResult;
  cash?: CashCheckResult;
}

interface CashEvent {
  name: string;
  amt: number;
  id: string;
  kind: 'p' | 'r';
  day: number;
}

const pool = (p: AliceMaterialProject): Map<string, AliceMaterialPoolItem> => new Map(((p.alice && p.alice.materials) || []).map((m) => [m.name, m]));
const elementOf = (a: AliceMaterialActivity): string | null | undefined => (a.alice && a.alice.element) || a.wbs;

function cashAmount(m: AliceMaterialUsage, a: AliceMaterialActivity): number {
  if (typeof m.amount === 'number' && Number.isFinite(m.amount)) return m.amount;
  const ev = evalAmount(m.amount, (a.alice && a.alice.vars) || {});
  return ev.ok ? ev.value : 0;
}

function holds(project: AliceMaterialProject, res: AliceScheduleResult): { holds: MaterialHold[]; warnings: string[] } {
  const out: MaterialHold[] = [], warnings: string[] = [], pm = pool(project), acts = project.activities || [];
  for (const a of acts) for (const m of (a.alice && a.alice.materials) || []) {
    if (m.action !== 'Requires' || !/^reusable$/i.test((pm.get(m.name) || {}).type || '')) continue;
    const back = acts.filter((b) => elementOf(b) === elementOf(a) && (b.alice?.materials || []).some((x) => x.name === m.name && x.action === 'Supplies') && b.id !== a.id).sort((x, y) => res.F[x.id] - res.F[y.id])[0];
    if (!back) warnings.push(`${a.id}: requires ${m.name} but no operation of ${elementOf(a)} Supplies it back; held to the end`);
    out.push({ material: m.name, units: typeof m.amount === 'number' && Number.isFinite(m.amount) ? m.amount : 1, take: a.id, give: back ? back.id : null, from: res.S[a.id], to: back ? res.F[back.id] : res.makespan });
  }
  return { holds: out, warnings };
}

function cashEvents(project: AliceMaterialProject, res: AliceScheduleResult): { events: CashEvent[]; warnings: Array<{ name: string; code: string }> } {
  const pm = pool(project), events: CashEvent[] = [], provided = new Set<string>();
  for (const a of project.activities || []) for (const m of (a.alice && a.alice.materials) || []) {
    const meta = pm.get(m.name);
    if (!meta || !/^consumable$/i.test(meta.type || '')) continue;
    const act = String(m.action || ''), amt = cashAmount(m, a), row = { name: m.name, amt, id: a.id };
    if (/^provides$/i.test(act)) { provided.add(m.name); events.push({ ...row, kind: 'p', day: res.F[a.id] }); }
    else if (/^requires$/i.test(act)) events.push({ ...row, kind: 'r', day: res.S[a.id] });
  }
  const warnings: Array<{ name: string; code: string }> = [], seen = new Set<string>(), kept: CashEvent[] = [];
  for (const e of events) {
    if (provided.has(e.name)) kept.push(e);
    else if (!seen.has(e.name)) { seen.add(e.name); warnings.push({ name: e.name, code: 'no-provider' }); }
  }
  return { events: kept, warnings };
}

function walkCash(events: CashEvent[], makespan: number): { short: number[]; weeks: CashWeekBalance[]; culprit: CashEvent | null } {
  const finite = events.filter((e) => Number.isFinite(e.day));
  const uniqueIds = [...new Set(finite.map((e) => String(e.id)))].sort((a, b) => a.localeCompare(b));
  const idRank = new Map<string, number>();
  for (let i = 0; i < uniqueIds.length; i++) idRank.set(uniqueIds[i], i);
  const n = finite.length;
  const days = new Int32Array(n);
  const kinds = new Uint8Array(n);
  const amts = new Float64Array(n);
  const ranks = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const e = finite[i];
    days[i] = e.day | 0;
    kinds[i] = e.kind === 'p' ? 0 : 1;
    amts[i] = e.amt;
    ranks[i] = idRank.get(String(e.id)) ?? 0;
  }
  const wRes = wasmWalkCash(days, kinds, amts, ranks, makespan);
  if (wRes) {
    return {
      short: wRes.short,
      weeks: wRes.weeks,
      culprit: wRes.culpritIdx >= 0 && wRes.culpritIdx < n ? finite[wRes.culpritIdx] : null,
    };
  }
  const ev = finite.slice().sort((a, b) => a.day - b.day || (a.kind === 'p' ? 0 : 1) - (b.kind === 'p' ? 0 : 1) || String(a.id).localeCompare(String(b.id)));
  const last = Math.max(0, makespan | 0, ...ev.map((e) => e.day));
  const daily: number[] = [];
  let bal = 0, i = 0, culprit: CashEvent | null = null;
  for (let t = 0; t <= last; t++) {
    while (i < ev.length && ev[i].day < t) i++;
    while (i < ev.length && ev[i].day === t) {
      const e = ev[i++];
      bal += e.kind === 'p' ? e.amt : -e.amt;
      if (!culprit && e.kind === 'r' && bal < -1e-9) culprit = e;
    }
    daily.push(bal);
  }
  const short: number[] = [];
  for (let t = 0; t < daily.length; t++) if (daily[t] < -1e-9) short.push(t);
  const weeks: CashWeekBalance[] = [];
  for (let w = 0; w * 7 < daily.length; w++) {
    const a = w * 7, b = Math.min(daily.length - 1, a + 6);
    let min = daily[a];
    for (let t = a + 1; t <= b; t++) if (daily[t] < min) min = daily[t];
    weeks.push({ week: w, end: daily[b], min });
  }
  return { short, weeks, culprit };
}

export function cashCheck(project: AliceMaterialProject, res: Partial<AliceScheduleResult> | null | undefined): CashCheckResult {
  if (!res || !res.ok) return { warnings: [], limited: [] };
  const solved = res as AliceScheduleResult;
  const { events, warnings } = cashEvents(project, solved);
  const limited = [...new Set(events.map((e) => e.name))].map((name) => {
    const w = walkCash(events.filter((e) => e.name === name), solved.makespan);
    return { name, short: w.short, weeks: w.weeks };
  });
  return { warnings, limited };
}

function cashRepair(project: AliceMaterialProject, res: AliceScheduleResult): { project?: AliceMaterialProject; why?: string } {
  const { events } = cashEvents(project, res);
  const actsList = project.activities || [];
  for (const name of new Set(events.map((e) => e.name))) {
    const mine = events.filter((e) => e.name === name), w = walkCash(mine, res.makespan);
    if (!w.short.length) continue;
    const c = w.culprit;
    if (!c) return { why: 'cannot repair' };
    const host = actsList.find((a) => a.id === c.id);
    const prov = mine.filter((e) => e.kind === 'p' && e.id !== c.id && e.amt + 1e-9 >= c.amt && e.day > c.day)
      .sort((a, b) => a.day - b.day || String(a.id).localeCompare(String(b.id)))
      .find((p) => !((host && host.preds) || []).some((l) => l.run === 'mat' && l.id === p.id));
    if (!prov) return { why: 'cannot repair' };
    const acts = actsList.map((a) => (a.id === c.id ? { ...a, preds: [...a.preds, { id: prov.id, type: 'FS', lag: 0, soft: true, run: 'mat' }] } : a));
    if (findCycle(acts)) return { why: 'loop' };
    return { project: { ...project, activities: acts } };
  }
  return { why: 'cannot repair' };
}

export function stockCheck(project: AliceMaterialProject, res: AliceScheduleResult): StockCheckResult {
  const pm = pool(project), { holds: hs, warnings } = holds(project, res), violations: StockViolation[] = [];
  const reusableNames: string[] = [];
  const reusableIdx = new Map<string, number>();
  const qtysList: number[] = [];
  for (const [name, m] of pm) {
    if (!/^reusable$/i.test(m.type || '') || m.qty == null) continue;
    reusableIdx.set(name, reusableNames.length);
    reusableNames.push(name);
    qtysList.push(m.qty);
  }
  let usedWasm = false;
  if (reusableNames.length > 0 && res.makespan >= 0) {
    const validHolds: Array<{ mi: number; from: number; to: number; units: number }> = [];
    for (const h of hs) {
      const mi = reusableIdx.get(h.material);
      if (mi !== undefined) validHolds.push({ mi, from: h.from | 0, to: h.to | 0, units: h.units });
    }
    const hLen = validHolds.length;
    const matIndices = new Uint32Array(hLen);
    const froms = new Int32Array(hLen);
    const tos = new Int32Array(hLen);
    const units = new Float64Array(hLen);
    for (let i = 0; i < hLen; i++) {
      matIndices[i] = validHolds[i].mi;
      froms[i] = validHolds[i].from;
      tos[i] = validHolds[i].to;
      units[i] = validHolds[i].units;
    }
    const wRaw = wasmStockCheck(matIndices, froms, tos, units, Float64Array.from(qtysList), res.makespan);
    if (wRaw !== null) {
      usedWasm = true;
      for (let i = 0; i + 3 < wRaw.length; i += 4) {
        const mi = Math.round(wRaw[i]);
        violations.push({ material: reusableNames[mi], day: wRaw[i + 1], use: wRaw[i + 2], qty: wRaw[i + 3] });
      }
    }
  }
  if (!usedWasm) {
    for (const [name, m] of pm) {
      if (!/^reusable$/i.test(m.type || '') || m.qty == null) continue;
      const mine = hs.filter((h) => h.material === name);
      for (let t = 0; t <= res.makespan; t++) {
        const use = mine.filter((h) => h.from <= t && t < h.to).reduce((s, h) => s + h.units, 0);
        if (use > m.qty) { violations.push({ material: name, day: t, use, qty: m.qty }); break; }
      }
    }
  }
  const tot = new Map<string, number>();
  for (const a of project.activities || []) for (const m of (a.alice && a.alice.materials) || []) {
    if (m.action !== 'Requires' || /^reusable$/i.test((pm.get(m.name) || {}).type || '')) continue;
    tot.set(m.name, (tot.get(m.name) || 0) + cashAmount(m, a));
  }
  const consumables = [...tot].map(([name, total]) => ({ name, total, cost: total * ((pm.get(name) || {}).unitCost || 0) }));
  return { violations, consumables, warnings };
}

export function resolveStock(project: AliceMaterialProject, { maxIter = 200 }: ResolveStockOptions = {}): ResolveStockResult {
  const acts = project.activities || [];
  let p: AliceMaterialProject = { ...project, activities: acts.map((a) => ({ ...a, preds: (a.preds || []).filter((l) => l.run !== 'mat') })) };
  for (let k = 0; k < maxIter; k++) {
    const order = makeOrder(p, 'LST') as string[], res = airl(p, order) as unknown as AliceScheduleResult;
    if (!res.ok) return { ok: false, why: 'no plan', project: p };
    const chk = stockCheck(p, res);
    if (!chk.violations.length) {
      const cash = cashCheck(p, res);
      if (!cash.limited.some((x) => x.short.length)) return { ok: true, project: p, order, res, check: chk, cash };
      const fix = cashRepair(p, res);
      if (!fix.project) return { ok: false, why: fix.why, project: p, check: chk, cash, res, order };
      p = fix.project;
      continue;
    }
    const v = chk.violations[0], m = pool(p).get(v.material), { holds: hs } = holds(p, res);
    const active = hs.filter((h) => h.material === v.material && h.from <= v.day && v.day < h.to).sort((x, y) => x.from - y.from || x.to - y.to);
    const late = active[active.length - 1]; // the last one to start waits for the earliest-ending other hold
    const free = active.filter((h) => h !== late && h.give).sort((x, y) => x.to - y.to)[0];
    if (!free || !m || m.qty == null || active.reduce((s, h) => s + h.units, 0) <= m.qty) return { ok: false, why: 'cannot repair', project: p, check: chk };
    const acts = (p.activities || []).map((a) => (a.id === late.take ? { ...a, preds: [...a.preds, { id: free.give!, type: 'FS', lag: 0, soft: true, run: 'mat' }] } : a));
    if (findCycle(acts)) return { ok: false, why: 'loop', project: p, check: chk };
    p = { ...p, activities: acts };
  }
  return { ok: false, why: 'iterations', project: p };
}
