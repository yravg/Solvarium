// Spider "Optimization" pass on the minute RSC model: Solvarium's own ordering search ON TOP of the exact Spider dispatch.
import { mulberry32 } from '../../engine/engine.js';
import { solveSpiderRsc, segmentsOf, capacityAt, calOfRun, teamDemandsOf, teamWeights, DISPATCH_VARIANTS } from './spiderRsc.ts';
import type { SpiderResourceModel, SpiderResourceEntry } from './spiderRsc.ts';
import { wasmSpiderOptimizeVerifyOcc } from '../../engine/analysisWasmBridge.ts';

type AnyRecord = Record<string, any>;

export interface VerifySpiderScheduleResult {
  ok: boolean;
  problems: string[];
}

export interface SpiderOptimizeOptions {
  seed?: number;
  iters?: number;
  kernel?: Record<string, unknown>;
  field?: string;
  direction?: 'asc' | 'desc';
  shouldStop?: (iteration: number, evaluated: number) => boolean;
}

export interface SpiderOptimizeSeedSummary {
  name: string;
  workingUnits: number;
  workingH: number;
}

export interface SpiderOptimizeResult {
  ok: boolean;
  error?: string;
  fallback?: { variant: string; problems: string[] } | null;
  res?: AnyRecord;
  order?: number[];
  priorityValues?: number[];
  workingUnits?: number;
  workingH?: number;
  evaluated?: number;
  stopped?: boolean;
  seed?: number;
  iters?: number;
  seeds?: SpiderOptimizeSeedSummary[];
  base?: string;
  baseWorkingH?: number;
  improved?: boolean;
  verify?: VerifySpiderScheduleResult;
}

export const OPT_SEED = 12, OPT_ITERS = 1500;

export function verifySpiderSchedule(net: AnyRecord, model: SpiderResourceModel, res: AnyRecord | null | undefined): VerifySpiderScheduleResult {
  const problems: string[] = [];
  if (!res || !res.ok) return { ok: false, problems: ['no schedule'] };
  const { tasks, links, cals } = net, n: number = tasks.length;
  const isHam = (i: number): boolean => tasks[i].type === 'hammock';
  const durOf = (i: number): number => Math.max(0, res.options && res.options.dur && i in res.options.dur ? res.options.dur[i] : tasks[i].dur);
  const calOf = (i: number): AnyRecord => calOfRun(net, res, i);
  const teamsOpt = res.options && res.options.teams;
  const teamOf = (i: number) => (tasks[i].status !== 'Complete' && durOf(i) > 0 ? teamDemandsOf(teamsOpt, model, tasks[i].code) : null);
  const lagCal = (l: AnyRecord): AnyRecord => (l.cal && cals[l.cal]) || cals[net.options.projCal] || calOf(l.from);
  const shift = (v: number, lag: number, c: AnyRecord): number => (lag ? c.add(v, lag, false) : v);
  const iso = (ms: number): string => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
  const segsOf: Array<Array<[number, number]> | null> = new Array(n).fill(null);
  const startOf = (l: AnyRecord): number => (tasks[l.from].status === 'Active' && tasks[l.from].actStart != null && !l.fromRem ? tasks[l.from].actStart : res.S[l.from]);
  for (let i = 0; i < n; i++) {
    if (isHam(i)) continue;
    const S: number | null = res.S[i], F: number | null = res.F[i], c = calOf(i), dd = durOf(i);
    if (S == null || F == null) { problems.push(`${tasks[i].code}: not placed`); continue; }
    if (tasks[i].status === 'Complete' && tasks[i].actEnd != null) {
      if (S !== (tasks[i].actStart ?? tasks[i].actEnd) || F !== tasks[i].actEnd) problems.push(`${tasks[i].code}: complete, but ${iso(S)} / ${iso(F)} are not its actual dates`);
      continue;
    }
    let floor: number = net.dataDate;
    for (const k of tasks[i].cstr || []) if (k.type === 'CS_MSOA' && k.t != null) floor = Math.max(floor, k.t);
    if (S < floor) problems.push(`${tasks[i].code}: starts ${iso(S)} before its floor ${iso(floor)}`);
    if (dd > 0) {
      const segs: Array<[number, number]> = res.pieces && res.pieces[i] ? res.pieces[i] : segmentsOf(c, c.startAt(c.idx(S)), dd);
      if (c.startAt(c.idx(S)) !== S) problems.push(`${tasks[i].code}: start ${iso(S)} is not a working instant of its calendar`);
      const want = segs.reduce((s, [a, b]) => s + Math.floor((b - a) / c.unit), 0);
      if (want !== dd) problems.push(`${tasks[i].code}: ${want} working units booked, duration ${dd}`);
      if (segs.length && (segs[0][0] !== S || segs[segs.length - 1][1] !== F)) problems.push(`${tasks[i].code}: finish ${iso(F)} is not the end of its ${dd} working units from ${iso(S)}`);
      segsOf[i] = segs;
    } else if (F !== S) problems.push(`${tasks[i].code}: a milestone with start ${iso(S)} and finish ${iso(F)}`);
    for (const l of links) {
      if (l.to !== i || isHam(l.from) || (tasks[i].status === 'Active' && (l.type === 'FS' || l.type === 'SS'))) continue;
      const base = l.type === 'FS' || l.type === 'FF' ? res.F[l.from] : startOf(l);
      if (base == null) continue;
      const x = shift(base, l.lag, lagCal(l));
      const okLink = l.type === 'FF' || l.type === 'SF' ? c.idx(F) >= c.idx(x) : c.idx(S) >= c.idx(x);
      if (!okLink) problems.push(`${tasks[i].code}: ${l.type} link from ${tasks[l.from].code} (lag ${l.lag || 0}) not respected (${iso(S)} / ${iso(F)} vs ${iso(x)})`);
    }
  }
  const occ = new Map<string, Array<{ i: number; u: number; segs: Array<[number, number]> }>>();
  for (let i = 0; i < n; i++) {
    if (isHam(i) || durOf(i) <= 0) continue;
    const dem = model.demands.get(tasks[i].code) || { fixed: [], pools: [] }, tm = teamOf(i), fixedD: AnyRecord[] = tm ? tm.fixed : dem.fixed;
    const booked: AnyRecord[] = res.assigned && res.assigned[i] ? res.assigned[i] : fixedD;
    for (const a of fixedD) if (!booked.some((b) => b.res === a.res && !b.pool && Math.abs(b.units - a.units) < 1e-9)) problems.push(`${tasks[i].code}: fixed demand ${a.res} x ${a.units} not booked`);
    for (const p of dem.pools) {
      const bs = booked.filter((x) => x.pool === p.pool);
      if (!bs.length) problems.push(`${tasks[i].code}: skill pool ${p.pool} not booked`);
      for (const b of bs) if (!p.allowed.includes(b.res)) problems.push(`${tasks[i].code}: pool ${p.pool} member ${b.res} is not allowed`);
      if (bs.length > 1 && (new Set(bs.map((b) => b.res)).size < bs.length || Math.abs(bs.reduce((s, b) => s + b.units, 0) - p.units) > 1e-9)) problems.push(`${tasks[i].code}: pool ${p.pool} members ${bs.map((b) => b.res + ' x ' + b.units).join(', ')} do not book its ${p.units} units once each`);
    }
    for (const b of booked) {
      if (!occ.has(b.res)) occ.set(b.res, []);
      if (b.steps) for (const st of b.steps) occ.get(b.res)!.push({ i, u: st.u, segs: (segsOf[i] || []).map(([a, e]): [number, number] => [Math.max(a, st.s), Math.min(e, st.f)]).filter(([a, e]) => e > a) });
      else if (b.lag > 0) { const c = calOf(i); occ.get(b.res)!.push({ i, u: b.units, segs: b.lag < durOf(i) ? segmentsOf(c, c.startAt(c.idx(res.S[i]) + b.lag), durOf(i) - b.lag) : [] }); }
      else occ.get(b.res)!.push({ i, u: b.units, segs: segsOf[i] || [] });
    }
    if (tm && tm.volume > 0 && res.teams && res.teams[i]) {
      const w1 = teamWeights(tm.ordered, durOf(i)), tot = w1.reduce((q, v) => q + v, 0);
      if (tot > 0) (res.teams[i] as AnyRecord[]).forEach((x, k) => { const want = tm.volume * w1[k] / tot; if (Math.abs((x.share || 0) - want) > 1e-9 * Math.max(1, tm.volume)) problems.push(`${tasks[i].code}: team ${x.id} has volume share ${x.share}, the rule gives ${want}`); });
    }
  }
  const occEntries = [...occ.entries()];
  const knownEntries: Array<[string, Array<{ i: number; u: number; segs: Array<[number, number]> }>, SpiderResourceEntry]> = [];
  for (const [rc, list] of occEntries) {
    const r = model.resources.get(rc);
    if (!r) { problems.push(`unknown resource ${rc}`); continue; }
    if (!r.use) continue;
    knownEntries.push([rc, list, r]);
  }
  if (knownEntries.length > 0) {
    const nR = knownEntries.length;
    const resSegOff = new Uint32Array(nR + 1), resAvOff = new Uint32Array(nR + 1);
    const resCap = new Float64Array(nR), resUse = new Uint8Array(nR);
    const segS: number[] = [], segE: number[] = [], segU: number[] = [];
    const avS: number[] = [], avF: number[] = [], avCap: number[] = [];
    for (let ri = 0; ri < nR; ri++) {
      const [, list, r] = knownEntries[ri];
      resSegOff[ri] = segS.length;
      resAvOff[ri] = avS.length;
      resCap[ri] = r.capacity;
      resUse[ri] = 1;
      for (const o of list) for (const [a, b] of o.segs) { segS.push(a); segE.push(b); segU.push(o.u); }
      for (const p of r.avail || []) { avS.push(p.s); avF.push(p.f); avCap.push(p.cap); }
    }
    resSegOff[nR] = segS.length;
    resAvOff[nR] = avS.length;
    const wOcc = wasmSpiderOptimizeVerifyOcc(resSegOff, Float64Array.from(segS), Float64Array.from(segE), Float64Array.from(segU), resAvOff, Float64Array.from(avS), Float64Array.from(avF), Float64Array.from(avCap), resCap, resUse);
    if (wOcc) {
      const nViol = wOcc[0] | 0;
      for (let v = 0; v < nViol; v++) {
        const ri = wOcc[1 + v * 4] | 0, load = wOcc[2 + v * 4], cap = wOcc[3 + v * 4], l = wOcc[4 + v * 4];
        const [rc, list] = knownEntries[ri];
        const who = list.filter((o) => o.segs.some(([a, b]) => a <= l && b > l)).map((o) => tasks[o.i].code);
        problems.push(`resource ${rc}: ${load} of ${cap} at ${iso(l)} (${who.join(', ')})`);
      }
      return { ok: !problems.length, problems };
    }
  }
  for (const [rc, list, r] of knownEntries) {
    const pts = new Set<number>(); for (const o of list) for (const [a, b] of o.segs) { pts.add(a); pts.add(b); }
    for (const p of r.avail || []) { pts.add(p.s); pts.add(p.f); }
    const P = [...pts].sort((a, b) => a - b);
    for (let k = 0; k + 1 < P.length; k++) {
      const l = P[k], rr = P[k + 1];
      let load = 0; const who: string[] = [];
      for (const o of list) if (o.segs.some(([a, b]) => a < rr && b > l)) { load += o.u; who.push(tasks[o.i].code); }
      const cap = capacityAt(r, l);
      if (load > cap + 1e-9) { problems.push(`resource ${rc}: ${load} of ${cap} at ${iso(l)} (${who.join(', ')})`); break; }
    }
  }
  return { ok: !problems.length, problems };
}

export function spiderOptimize(net: AnyRecord, model: SpiderResourceModel, opts: SpiderOptimizeOptions = {}): SpiderOptimizeResult {
  const seed = opts.seed ?? OPT_SEED, iters = opts.iters ?? OPT_ITERS, kernel = { ...(opts.kernel || {}), optim: true };
  if (!net.options || net.options.profile !== 'spider') return { ok: false, error: 'a Spider net (networkFromSpider) is required' };
  const { tasks } = net, n: number = tasks.length, pc = net.cals[net.options.projCal], U = 3600000 / net.unit;
  const real: number[] = []; for (let i = 0; i < n; i++) if (tasks[i].type !== 'hammock') real.push(i);
  if (!real.length) return { ok: false, error: 'nothing to level' };
  const rankOf = (order: number[]): number[] => { const v = new Array<number>(n).fill(0); order.forEach((i, k) => { v[i] = k; }); return v; };
  interface EvalEntry { order: number[]; res: AnyRecord; units: number; score: number }
  const evalOrder = (order: number[]): EvalEntry | null => {
    const res = solveSpiderRsc(net, model, { ...kernel, priorityValues: rankOf(order) }) as AnyRecord;
    if (!res.ok) return null;
    const units: number = pc.idx(res.finish) - pc.idx(res.start);
    let sum = 0; for (const i of real) sum += pc.idx(res.F[i]);
    return { order, res, units, score: units + (sum / real.length) / (units + 1) * 1e-3 };
  };
  const seeds: Array<{ name: string; units: number; e: EvalEntry }> = [];
  for (const v of DISPATCH_VARIANTS) {
    const r = solveSpiderRsc(net, model, { ...kernel, field: v.field, direction: v.direction }) as AnyRecord;
    if (!r.ok) continue;
    const e = evalOrder(r.order.slice());
    if (e) seeds.push({ name: v.field + (v.direction === 'desc' ? '-' : ''), units: e.units, e });
  }
  if (!seeds.length) return { ok: false, error: 'no dispatch variant could be levelled' };
  const pref = seeds.findIndex((s) => s.name === (opts.field || 'start') + (opts.direction === 'desc' ? '-' : ''));
  if (pref > 0) seeds.unshift(...seeds.splice(pref, 1));
  seeds.sort((a, b) => a.e.score - b.e.score);
  const base = seeds[0];
  let best = base.e, cur = base.e, evaluated = seeds.length, stopped = false;
  const rnd = mulberry32(seed) as () => number;
  const span0 = Math.max(1, best.units);
  let T = Math.max(1, span0 * 0.06);
  const cool = Math.pow(0.02 / T, 1 / Math.max(1, iters));
  const pool = (e: EvalEntry): number[] => { const out: number[] = []; for (const i of real) { const d = e.res.delay[i]; if (d && d.kind === 'resource') out.push(i); if (e.res.F[i] === e.res.finish) out.push(i); } return out.length ? out : real; };
  for (let it = 0; it < iters; it++) {
    if (opts.shouldStop && opts.shouldStop(it, evaluated)) { stopped = true; break; }
    const ord = cur.order.slice(), idx = new Map<number, number>(ord.map((i, k) => [i, k]));
    const cand = pool(cur), a = cand[Math.floor(rnd() * cand.length)], i = idx.get(a)!;
    const roll = rnd();
    if (roll < 0.55) { const w = Math.max(2, Math.floor(ord.length * 0.25)); const j = Math.max(0, Math.min(ord.length - 1, i + Math.floor((rnd() * 2 - 1) * w))); const [x] = ord.splice(i, 1); ord.splice(j, 0, x); }
    else if (roll < 0.85) { const b = cand[Math.floor(rnd() * cand.length)], j = idx.get(b)!; [ord[i], ord[j]] = [ord[j], ord[i]]; }
    else { const j = Math.min(ord.length - 1, i + 1); [ord[i], ord[j]] = [ord[j], ord[i]]; }
    const e = evalOrder(ord); evaluated++;
    if (!e) { T *= cool; continue; }
    const dE = e.score - cur.score;
    if (dE <= 0 || rnd() < Math.exp(-dE / T)) cur = e;
    if (e.score < best.score - 1e-12) best = e;
    T *= cool;
  }
  const replay = evalOrder(best.order.slice());
  const same = Boolean(replay && replay.units === best.units && real.every((i) => replay.res.S[i] === best.res.S[i] && replay.res.F[i] === best.res.F[i]));
  let verify = verifySpiderSchedule(net, model, best.res);
  let fallback: { variant: string; problems: string[] } | null = null;
  if (!same) return { ok: false, error: 'the best order does not replay identically', verify };
  if (!verify.ok) {
    const s = seeds.find((x) => verifySpiderSchedule(net, model, x.e.res).ok);
    if (!s) return { ok: false, error: 'the best schedule fails the feasibility check: ' + verify.problems.slice(0, 3).join(' | '), verify };
    fallback = { variant: s.name, problems: verify.problems.slice(0, 3) };
    best = s.e; verify = verifySpiderSchedule(net, model, best.res);
  }
  return {
    fallback,
    ok: true, res: best.res, order: best.order.slice(), priorityValues: rankOf(best.order), workingUnits: best.units, workingH: best.units / U,
    evaluated, stopped, seed, iters, seeds: seeds.map((s) => ({ name: s.name, workingUnits: s.units, workingH: s.units / U })), base: base.name, baseWorkingH: base.units / U,
    improved: best.units < base.units, verify,
  };
}
