// ARCL — Adaptive Resource Constraint Leveling
import {
  mulberry32, makeCalendar, solveCPM, airl, makeOrder, wdBefore, isFastProject, advanceWork, findCycle, cycleMessage,
  createOptimizer, buildJ30, runSelfTests as airlSelfTests,
} from './engine.js';

const wk5 = [1, 1, 1, 1, 1, 0, 0], wk7 = [1, 1, 1, 1, 1, 1, 1];

export interface ArclTimeWindow {
  release?: number;
  due?: number | null;
}

export interface ArclSetupTime {
  res: string;
  from: string;
  to: string;
  dur: number;
}

export interface ArclSkills {
  resources?: Record<string, string[]>;
  needs?: Record<string, string[]>;
}

export interface ArclDomain {
  kind?: string;
  timeWindows?: Record<string, ArclTimeWindow>;
  urgency?: Record<string, number>;
  skills?: ArclSkills;
  setupTimes?: ArclSetupTime[];
}

export interface ArclPred {
  id: string;
  type?: string;
  lag?: number;
}

export interface ArclActivity {
  id: string;
  name: string;
  dur: number;
  preds: ArclPred[];
  req: Record<string, number>;
  cal?: string;
}

export interface ArclResource {
  id: string;
  name: string;
  cap: number;
  rate?: number;
  color?: string;
}

export interface ArclCalendar {
  isWork: ArrayLike<number | boolean>;
  week: ReadonlyArray<number | boolean>;
  [key: string]: unknown;
}

export interface ArclProject {
  key?: string;
  name?: string;
  unit?: string;
  slotMin?: number;
  dayStart?: string;
  horizon: number;
  defaultCal: string;
  calendars: Record<string, ArclCalendar>;
  resources: ArclResource[];
  activities: ArclActivity[];
  dayCost?: number;
  deadlineWd?: number | null;
  penaltyPerDay?: number;
  currency?: string;
  domain?: ArclDomain;
  refOptimal?: number | null;
  refTarget?: number | null;
  refTargetNote?: string;
  note?: string;
}

export interface ArclViolation {
  id: string;
  kind: 'due';
  by: number;
}

export interface ArclOverload {
  res: string;
  from: number;
  to: number;
  peak: number;
}

export interface ArclPlacementEvent {
  id: string;
  orderIdx: number;
  precStart: number;
  start: number;
  finish: number;
  delayed: number;
}

export interface ArclPlacementSuccess {
  ok: true;
  mode?: string;
  S: Record<string, number>;
  F: Record<string, number>;
  makespan: number;
  makespanWd: number;
  usage: Record<string, Int16Array>;
  overloads: ArclOverload[];
  events: ArclPlacementEvent[];
  order: string[];
  violations: ArclViolation[];
}

export interface ArclPlacementFailure {
  ok: false;
  error: string;
  cycle?: string[] | null;
}

export type ArclPlacementResult = ArclPlacementSuccess | ArclPlacementFailure;

export type FeatureKey = 'lst' | 'slk' | 'dur' | 'rload' | 'succ' | 'urg';

export interface FeatureDef {
  key: FeatureKey;
  label: string;
  hint: string;
}

export type FeatureVector = Record<FeatureKey, number>;

export interface ExtractedFeatures {
  cpm: {
    ok: true;
    makespan: number;
    LS: Record<string, number>;
    TF: Record<string, number>;
    EF: Record<string, number>;
    [key: string]: unknown;
  };
  F: Record<string, FeatureVector>;
}

export interface DetectedClass {
  cls: string;
  strategy: string;
  fast: boolean;
  traits: string[];
  domainKind: string;
}

export interface ArclOptions {
  seed?: number;
  iters?: number;
  warmStarts?: string[][];
  [key: string]: unknown;
}

export interface ArclEvalEntry {
  order: string[];
  res: ArclPlacementResult;
  mk: number;
  viol: number;
  score: number;
  rule: string;
}

export interface ArclOpStat {
  key: 'wsample' | 'shift' | 'swap' | 'block';
  label: string;
  n: number;
  credit: number;
  share: number;
}

export interface ArclStepResult {
  iter: number;
  T: number;
  moveType: string;
  a: string;
  b: string;
  i: number;
  j: number;
  op: string;
  makespan: number;
  makespanWd: number;
  score: number;
  accepted: boolean;
  isBest: boolean;
  curScore: number;
  bestScore: number;
  bestMakespan: number;
  bestMakespanWd: number;
  bestViol: number;
  acceptRate: number;
  curOrder: string[];
}

export interface ArclOptimizer {
  step: () => ArclStepResult;
  kind: 'general' | 'fast';
  fast: boolean;
  total: number;
  objective: string;
  seedEvals: unknown[];
  det: DetectedClass;
  feats?: ExtractedFeatures;
  readonly best: ArclEvalEntry;
  readonly cur: ArclEvalEntry;
  readonly iter: number;
  readonly T: number;
  readonly weights?: { mu: FeatureVector; sig: FeatureVector };
  readonly opStats?: ArclOpStat[];
  readonly history?: Array<{ evals: number; best: number; viol: number }>;
}

export interface ArclReferenceEntry {
  tool: string;
  mk: number;
  kind: string;
  src: string;
}

export interface ArclAggregateReference {
  tool: string;
  pct: string;
  src: string;
}

export interface ArclSelfTestRow {
  id: string;
  name: string;
  pass: boolean;
  expected: string;
  got: string;
  ms: number;
}

export function domainOf(project: Pick<ArclProject, 'domain'>): ArclDomain {
  return project.domain || {};
}

export function skillCheck(project: ArclProject): { ok: boolean; problems: string[] } {
  const dom = domainOf(project);
  if (!dom.skills) return { ok: true, problems: [] };
  const problems: string[] = [];
  for (const [aid, needs] of Object.entries(dom.skills.needs || {})) {
    const a = project.activities.find((x) => x.id === aid);
    if (!a) continue;
    const rids = Object.keys(a.req || {});
    for (const s of needs) {
      if (!rids.some((rid) => ((dom.skills?.resources || {})[rid] || []).includes(s))) {
        problems.push(`${aid}: no assigned resource advertises skill "${s}"`);
      }
    }
  }
  return { ok: problems.length === 0, problems };
}

export function arclPlace(project: ArclProject, priority: ReadonlyArray<string>, opts: Record<string, unknown> = {}): ArclPlacementResult {
  const dom = domainOf(project);
  const tw = dom.timeWindows || {};
  const setups = dom.setupTimes || [];
  if (!Object.keys(tw).length && !setups.length) {
    const r = airl(project, priority, opts) as ArclPlacementResult;
    if (r.ok) r.violations = [];
    return r;
  }
  const map = new Map<string, ArclActivity>(project.activities.map((a) => [a.id, a]));
  const cal = (id: string): ArclCalendar => project.calendars[map.get(id)!.cal || project.defaultCal];
  const H = project.horizon;
  const cap: Record<string, number> = {};
  for (const r of project.resources) cap[r.id] = r.cap;
  const usage: Record<string, Int16Array> = {};
  for (const r of project.resources) usage[r.id] = new Int16Array(H + 2);
  const lastOnRes: Record<string, { id: string; finish: number }> = {};
  const S: Record<string, number> = {}, F: Record<string, number> = {};
  const placed = new Set<string>();
  const events: ArclPlacementEvent[] = [];
  const setupFor = (rid: string, toId: string, t: number): number => {
    const prev = lastOnRes[rid];
    if (!prev) return 0;
    let d = -1;
    for (const st of setups) if (st.res === rid && st.to === toId && (st.from === '*' || st.from === prev.id)) d = Math.max(d, st.dur);
    if (d < 0) return 0;
    return prev.finish + d > t ? prev.finish + d - t : 0;
  };
  const list = priority.slice();
  let guard = 0;
  while (placed.size < project.activities.length && guard++ < project.activities.length + 5) {
    let progressed = false;
    for (let li = 0; li < list.length; li++) {
      const id = list[li];
      if (placed.has(id)) continue;
      const a = map.get(id)!;
      if (!a.preds.every((p) => placed.has(p.id) || !map.has(p.id))) continue;
      const d = a.dur, c = cal(id);
      let es = tw[id]?.release ?? 0;
      for (const p of a.preds) if (map.has(p.id)) es = Math.max(es, advanceWork(cal(p.id), F[p.id], p.lag));
      let s = es, fits = false, days: number[] = [];
      while (!fits && s <= H) {
        while (d > 0 && s <= H && !c.isWork[s]) s++;
        days = [];
        for (let t = s; days.length < d && t <= H; t++) if (c.isWork[t]) days.push(t);
        fits = true;
        if (d > 0 && a.req) {
          for (const [rid, u] of Object.entries(a.req)) {
            if (!u || !usage[rid]) continue;
            const push = setupFor(rid, id, s);
            if (push > 0) { fits = false; s += push; break; }
            for (const t of days) if (usage[rid][t] + u > cap[rid]) { fits = false; s = t + 1; break; }
            if (!fits) break;
          }
        }
      }
      const start = d > 0 ? (days[0] ?? H + 1) : s;
      const fin = d > 0 ? (days.length === d ? days[days.length - 1] + 1 : H + 1) : s;
      S[id] = start; F[id] = fin;
      if (d > 0 && a.req) {
        for (const [rid, u] of Object.entries(a.req)) {
          if (!u || !usage[rid]) continue;
          for (const t of days) usage[rid][t] += u;
          lastOnRes[rid] = { id, finish: fin };
        }
      }
      placed.add(id);
      events.push({ id, orderIdx: li, precStart: es, start: S[id], finish: F[id], delayed: S[id] - es });
      progressed = true;
      break;
    }
    if (!progressed) {
      const cycle: string[] | null = findCycle(project.activities);
      return { ok: false, error: cycle ? cycleMessage(cycle) : 'Deadlock: unsatisfiable precedence', cycle };
    }
    guard = 0;
  }
  const makespan = Math.max(0, ...project.activities.map((a) => F[a.id]));
  const violations: ArclViolation[] = [];
  for (const [aid, w] of Object.entries(tw)) {
    if (w.due != null && F[aid] > w.due) violations.push({ id: aid, kind: 'due', by: F[aid] - w.due });
  }
  const overloads: ArclOverload[] = [];
  for (const r of project.resources) {
    const u = usage[r.id];
    for (let t = 0; t <= makespan; t++) {
      if (u[t] > r.cap) { overloads.push({ res: r.id, from: t, to: t + 1, peak: u[t] }); break; }
    }
  }
  return {
    ok: true, mode: 'arcl', S, F, makespan,
    makespanWd: wdBefore(project.calendars[project.defaultCal], makespan),
    usage, overloads, events, order: priority.slice(), violations,
  };
}

export const FEATURES: ReadonlyArray<FeatureDef> = [
  { key: 'lst', label: 'Latest start (LST)', hint: 'CPM urgency — schedule tight activities first' },
  { key: 'slk', label: 'Total float (SLK)', hint: 'low slack → high priority' },
  { key: 'dur', label: 'Duration (GRD)', hint: 'long activities early — they shape the profile' },
  { key: 'rload', label: 'Resource load (RLD)', hint: 'demand × duration vs capacity — heavy users early' },
  { key: 'succ', label: 'Successor weight (GRPW)', hint: 'many downstream activities → early' },
  { key: 'urg', label: 'Urgency (domain)', hint: 'triage level / due-date pressure' },
];

export function extractFeatures(project: ArclProject): ExtractedFeatures {
  const cpm = solveCPM(project) as ({ ok: false; error?: string } | ExtractedFeatures['cpm']);
  if (!cpm.ok) throw new Error(cpm.error);
  const dom = domainOf(project);
  const tw = dom.timeWindows || {}, urg = dom.urgency || {};
  const caps: Record<string, number> = Object.fromEntries(project.resources.map((r) => [r.id, r.cap]));
  const succN: Record<string, number> = {};
  for (const a of project.activities) succN[a.id] = 0;
  for (const a of project.activities) for (const p of a.preds) if (succN[p.id] != null) succN[p.id]++;
  const F: Record<string, FeatureVector> = {};
  const mk = Math.max(1, cpm.makespan);
  const maxDur = Math.max(1, ...project.activities.map((x) => x.dur));
  const maxSucc = Math.max(1, ...Object.values(succN));
  for (const a of project.activities) {
    let rl = 0;
    for (const [rid, u] of Object.entries(a.req || {})) if (caps[rid]) rl += (u / caps[rid]);
    const due = tw[a.id]?.due;
    F[a.id] = {
      lst: 1 - cpm.LS[a.id] / mk,
      slk: 1 - Math.min(1, cpm.TF[a.id] / mk),
      dur: a.dur / maxDur,
      rload: Math.min(1, rl * (a.dur / mk) * 4),
      succ: succN[a.id] / maxSucc,
      urg: Math.max((urg[a.id] || 1) / 3, due != null ? Math.min(1, 1 - (due - cpm.EF[a.id]) / mk) : 0),
    };
  }
  return { cpm, F };
}

export function weightedOrder(
  project: ArclProject,
  feats: ExtractedFeatures,
  w: Partial<FeatureVector>,
  rnd?: () => number,
): string[] {
  const score: Record<string, number> = {};
  for (const a of project.activities) {
    let s = 0;
    const f = feats.F[a.id];
    for (const k of FEATURES) s += (w[k.key] || 0) * f[k.key];
    score[a.id] = s + (rnd ? rnd() * 0.01 : 0);
  }
  const npred: Record<string, number> = {};
  const succs: Record<string, string[]> = {};
  for (const a of project.activities) { npred[a.id] = 0; succs[a.id] = []; }
  for (const a of project.activities) for (const p of a.preds) if (succs[p.id]) { succs[p.id].push(a.id); npred[a.id]++; }
  const elig = project.activities.filter((a) => !npred[a.id]).map((a) => a.id);
  const order: string[] = [];
  while (elig.length) {
    let best = 0;
    if (rnd) {
      let tot = 0;
      const ws = elig.map((id) => { const v = Math.pow(score[id] + 0.05, 3); tot += v; return v; });
      let r = rnd() * tot;
      best = elig.length - 1;
      for (let q = 0; q < elig.length; q++) { r -= ws[q]; if (r <= 0) { best = q; break; } }
    } else {
      for (let q = 1; q < elig.length; q++) if (score[elig[q]] > score[elig[best]]) best = q;
    }
    const id = elig.splice(best, 1)[0];
    order.push(id);
    for (const s2 of succs[id]) if (--npred[s2] === 0) elig.push(s2);
  }
  return order;
}

export function detectClass(project: ArclProject): DetectedClass {
  const dom = domainOf(project);
  const n = project.activities.length;
  const fast = Boolean(isFastProject(project)) && !dom.timeWindows && !dom.setupTimes;
  const traits: string[] = [];
  const linkKinds = new Set<string>();
  let lags = 0;
  for (const a of project.activities) for (const p of a.preds) { linkKinds.add(p.type || 'FS'); if (p.lag) lags++; }
  const cals = new Set(project.activities.map((a) => a.cal || project.defaultCal));
  traits.push(`${n} activities, ${project.resources.length} renewable resources`);
  traits.push(`links: ${[...linkKinds].join(', ')}${lags ? ` (+${lags} lags)` : ''}`);
  traits.push(cals.size > 1 || !project.calendars[project.defaultCal].week.every(Boolean) ? 'calendar-constrained (shifts / weekends)' : 'continuous time grid');
  if (dom.timeWindows) traits.push(`${Object.keys(dom.timeWindows).length} time windows (release/due)`);
  if (dom.urgency) traits.push('urgency levels present (triage)');
  if (dom.skills) traits.push('skill-matched resources');
  if (dom.setupTimes) traits.push(`${dom.setupTimes.length} sequence-dependent setups`);
  let cls: string, strategy: string;
  if (fast && n >= 60) { cls = 'PSPLIB-class RCPSP (large)'; strategy = 'fast memetic GA + double justification (unit grid)'; }
  else if (fast) { cls = 'PSPLIB-class RCPSP (small)'; strategy = 'fast memetic GA + double justification (unit grid)'; }
  else if (dom.kind === 'surgery') { cls = 'Surgical case scheduling'; strategy = 'urgency-seeded ARCL placement + annealed ordering search'; }
  else if (dom.kind === 'manufacturing') { cls = 'Job-shop with changeovers'; strategy = 'setup-aware ARCL placement + annealed ordering search'; }
  else { cls = 'Generalized RCPSP (calendars/lags)'; strategy = 'ARCL placement + simulated annealing over orderings'; }
  return { cls, strategy, fast, traits, domainKind: dom.kind || 'project' };
}

type ArclOpKey = 'wsample' | 'shift' | 'swap' | 'block';

export function createARCL(project: ArclProject, opts: ArclOptions = {}): ArclOptimizer {
  const seed = opts.seed ?? 12;
  const iters = Math.max(1, opts.iters || 1200);
  const rnd: () => number = mulberry32(seed);
  const det = detectClass(project);
  const feats = extractFeatures(project);
  const place = (ord: ReadonlyArray<string>): ArclPlacementResult => arclPlace(project, ord);
  const urg = domainOf(project).urgency || {};

  const mu = {} as FeatureVector;
  const sig = {} as FeatureVector;
  for (const f of FEATURES) {
    mu[f.key] = f.key === 'lst' ? 0.9 : f.key === 'urg' ? (Object.keys(urg).length ? 0.9 : 0.1) : 0.4;
    sig[f.key] = 0.35;
  }
  const sampleW = (): FeatureVector => {
    const w = {} as FeatureVector;
    for (const f of FEATURES) w[f.key] = Math.max(0, mu[f.key] + (rnd() * 2 - 1) * sig[f.key] * 1.5);
    return w;
  };
  const elites: Array<{ w: FeatureVector; mk: number }> = [];
  function refit(): void {
    if (elites.length < 6) return;
    elites.sort((a, b) => a.mk - b.mk);
    elites.length = Math.min(elites.length, 10);
    for (const f of FEATURES) {
      const vals = elites.map((e) => e.w[f.key]);
      const m = vals.reduce((s, v) => s + v, 0) / vals.length;
      const v = Math.sqrt(vals.reduce((s, x) => s + (x - m) * (x - m), 0) / vals.length);
      mu[f.key] = 0.7 * mu[f.key] + 0.3 * m;
      sig[f.key] = Math.max(0.06, 0.7 * sig[f.key] + 0.3 * v);
    }
  }

  const OPS: ReadonlyArray<{ key: ArclOpKey; label: string }> = [
    { key: 'wsample', label: 'Weighted re-seed' },
    { key: 'shift', label: 'Precedence-safe shift' },
    { key: 'swap', label: 'Delayed-pair swap' },
    { key: 'block', label: 'Chain block move' },
  ];
  const stats: Record<ArclOpKey, { n: number; credit: number }> = {
    wsample: { n: 1, credit: 1 },
    shift: { n: 1, credit: 1 },
    swap: { n: 1, credit: 1 },
    block: { n: 1, credit: 1 },
  };
  let pulls = OPS.length;
  const pickOp = (): { key: ArclOpKey; label: string } => {
    let bestOp = OPS[0], bv = -1;
    for (const o of OPS) {
      const s = stats[o.key];
      const v = s.credit / s.n + Math.sqrt(2 * Math.log(pulls) / s.n);
      if (v > bv) { bv = v; bestOp = o; }
    }
    return bestOp;
  };

  let curW = sampleW();
  let cur!: ArclEvalEntry;
  let best!: ArclEvalEntry;
  let evals = 0, accepted = 0;
  let T = 0, cool = 1;
  const history: Array<{ evals: number; best: number; viol: number }> = [];

  function evalOrder(ord: string[], opKey: ArclOpKey | null, w: FeatureVector | null): { e: ArclEvalEntry; isBest: boolean } {
    evals++;
    const res = place(ord);
    const viol = res.ok ? (res.violations || []).reduce((s, v) => s + v.by, 0) : Infinity;
    const mk = res.ok ? res.makespan : Infinity;
    const score = mk + viol * 8;
    if (w) elites.push({ w, mk: score });
    const e: ArclEvalEntry = { order: ord, res, mk, viol, score, rule: opKey || 'seed' };
    if (!best || score < best.score) {
      best = e;
      if (opKey) stats[opKey].credit += 2;
      history.push({ evals, best: mk, viol });
      return { e, isBest: true };
    }
    return { e, isBest: false };
  }

  function init(): void {
    for (const rule of ['LST', 'LFT', 'SLK', 'MTS']) {
      const { e } = evalOrder(makeOrder(project, rule), null, null);
      if (!cur || e.score < cur.score) cur = e;
    }
    for (const wArr of (opts.warmStarts || [])) {
      if (Array.isArray(wArr) && wArr.length === project.activities.length) {
        const { e } = evalOrder(wArr.slice(), null, null);
        if (e.score < cur.score) cur = e;
      }
    }
    for (let i = 0; i < 8; i++) {
      const w = sampleW();
      const { e } = evalOrder(weightedOrder(project, feats, w, rnd), 'wsample', w);
      if (e.score < cur.score) cur = e;
    }
    refit();
    T = Math.max(2, cur.mk * 0.05);
    cool = Math.pow(0.02 / T, 1 / iters);
  }
  init();
  const total = evals + iters;

  const idxOf = (ord: ReadonlyArray<string>): Map<string, number> => {
    const m = new Map<string, number>();
    ord.forEach((id, i) => m.set(id, i));
    return m;
  };
  const predsOf = new Map<string, Set<string>>(project.activities.map((a) => [a.id, new Set(a.preds.map((p) => p.id))]));

  interface NeighborMove {
    ord: string[];
    w?: FeatureVector;
    a: string;
    b?: string;
    i: number;
    j: number;
  }

  function neighbor(op: ArclOpKey): NeighborMove {
    const ord = cur.order.slice();
    const curEvents = cur.res.ok ? (cur.res.events || []) : [];
    const pool = curEvents.filter((e) => e.delayed > 0).map((e) => e.id);
    const pick = (): string => (pool.length && rnd() < 0.75) ? pool[Math.floor(rnd() * pool.length)] : ord[Math.floor(rnd() * ord.length)];
    const idx = idxOf(ord);
    if (op === 'wsample') {
      curW = sampleW();
      const o = weightedOrder(project, feats, curW, rnd);
      return { ord: o, w: curW, a: o[0], i: 0, j: 0 };
    }
    if (op === 'shift') {
      const a = pick();
      const i = idx.get(a)!;
      const wnd = Math.max(2, ord.length >> 2);
      const j = Math.max(0, Math.min(ord.length - 1, i + Math.floor((rnd() * 2 - 1) * wnd)));
      const [x] = ord.splice(i, 1);
      ord.splice(j, 0, x);
      return { ord, a, i, j };
    }
    if (op === 'swap') {
      const a = pick(), b = pick();
      const i = idx.get(a)!, j = idx.get(b)!;
      if (i !== j && !predsOf.get(ord[Math.max(i, j)])?.has(ord[Math.min(i, j)])) {
        [ord[i], ord[j]] = [ord[j], ord[i]];
      }
      return { ord, a, b, i, j };
    }
    const a = pick();
    const i = idx.get(a)!;
    const chain = [a];
    for (const x of project.activities) if (predsOf.get(x.id)?.has(a) && rnd() < 0.7) chain.push(x.id);
    const rest = ord.filter((id) => !chain.includes(id));
    const j = Math.floor(rnd() * rest.length);
    rest.splice(j, 0, ...chain);
    return { ord: rest, a, i, j };
  }

  function step(): ArclStepResult {
    const op = pickOp();
    pulls++;
    stats[op.key].n++;
    const nb = neighbor(op.key);
    const { e, isBest } = evalOrder(nb.ord, op.key, nb.w || null);
    const dE = e.score - cur.score;
    const accept = dE <= 0 || rnd() < Math.exp(-dE / Math.max(0.01, T));
    if (accept) { cur = e; accepted++; if (dE < 0) stats[op.key].credit += 1; }
    T *= cool;
    if (evals % 40 === 0) refit();
    const eMkWd = e.res.ok ? (e.res.makespanWd ?? e.mk) : e.mk;
    const bestMkWd = best.res.ok ? (best.res.makespanWd ?? best.mk) : best.mk;
    return {
      iter: evals, T, moveType: op.key, a: nb.a, b: nb.b ?? nb.a, i: nb.i, j: nb.j, op: op.key,
      makespan: e.mk, makespanWd: eMkWd, score: e.score, accepted: accept, isBest,
      curScore: cur.score, bestScore: best.score, bestMakespan: best.mk, bestMakespanWd: bestMkWd, bestViol: best.viol,
      acceptRate: accepted / evals, curOrder: cur.order,
    };
  }
  return {
    step, kind: 'general', fast: false, total, objective: 'time', seedEvals: [], det, feats,
    get best() { return best; }, get cur() { return cur; }, get iter() { return evals; }, get T() { return T; },
    get weights() { return { mu: { ...mu }, sig: { ...sig } }; },
    get opStats() { return OPS.map((o) => ({ ...o, n: stats[o.key].n, credit: stats[o.key].credit, share: stats[o.key].n / pulls })); },
    get history() { return history; },
  };
}

export function createSolver(project: ArclProject, opts: ArclOptions = {}): ArclOptimizer {
  const det = detectClass(project);
  if (det.fast) {
    const inner = createOptimizer(project, opts) as ArclOptimizer;
    inner.det = det;
    inner.kind = 'fast';
    return inner;
  }
  return createARCL(project, opts);
}

const REF_NOTE = 'thesis reference result (ARCL run), not a proven optimum';
export function buildSurgery(): ArclProject {
  const H = 96;
  const cases: Array<[string, string, number, number, number, number, string, number, number | null]> = [
    ['P01', 'Hip replacement', 1, 3, 8, 6, 'ORTHO', 0, null],
    ['P02', 'Knee arthroscopy', 1, 2, 4, 4, 'ORTHO', 0, null],
    ['P03', 'CABG (bypass)', 2, 4, 12, 8, 'CARD', 0, 48],
    ['P04', 'Hernia repair', 1, 2, 4, 4, 'GEN', 0, null],
    ['P05', 'Cholecystectomy', 1, 2, 5, 4, 'GEN', 0, null],
    ['P06', 'Appendectomy', 2, 1, 4, 4, 'GEN', 0, 36],
    ['P07', 'Valve repair', 2, 4, 10, 8, 'CARD', 0, 60],
    ['P08', 'Shoulder repair', 1, 2, 5, 4, 'ORTHO', 0, null],
    ['P09', 'Emergency laparotomy', 3, 1, 6, 6, 'GEN', 16, 34],
    ['P10', 'Emergency thoracotomy', 3, 1, 8, 8, 'CARD', 24, 46],
    ['P11', 'Cataract (bilateral)', 1, 1, 3, 2, 'GEN', 0, null],
    ['P12', 'Spinal fusion', 2, 3, 9, 6, 'ORTHO', 0, 64],
  ];
  const acts: ArclActivity[] = [];
  const tw: Record<string, ArclTimeWindow> = {};
  const urgMap: Record<string, number> = {};
  const needs: Record<string, string[]> = {};
  for (const [id, nm, u, pr, sg, rc, team, rel, due] of cases) {
    acts.push({ id: id + 'a', name: nm + ' — prep', dur: pr, preds: [], req: { PREP: 1, NUR: 1 }, cal: 'all7' });
    acts.push({ id: id + 'b', name: nm + ' — surgery', dur: sg, preds: [{ id: id + 'a', type: 'FS', lag: 0 }], req: { OR: 1, [team]: 1, NUR: 2 }, cal: 'all7' });
    acts.push({ id: id + 'c', name: nm + ' — recovery', dur: rc, preds: [{ id: id + 'b', type: 'FS', lag: 0 }], req: { REC: 1, NUR: 1 }, cal: 'all7' });
    urgMap[id + 'a'] = u; urgMap[id + 'b'] = u; urgMap[id + 'c'] = u;
    if (rel) { tw[id + 'a'] = { release: rel }; }
    if (due != null) tw[id + 'c'] = { ...(tw[id + 'c'] || {}), due };
    needs[id + 'b'] = [team];
  }
  return {
    key: 'surgery', name: 'St. Anne OR suite — one day', unit: 'slot', slotMin: 15, dayStart: '08:00',
    horizon: H, defaultCal: 'all7',
    calendars: { all7: makeCalendar('all7', 'Continuous day', wk7, 0, H) },
    resources: [
      { id: 'OR', name: 'Operating rooms', cap: 3, rate: 900, color: '#B04A5A' },
      { id: 'PREP', name: 'Prep bays', cap: 2, rate: 120, color: '#C88A2D' },
      { id: 'REC', name: 'Recovery beds', cap: 4, rate: 140, color: '#3E7CB1' },
      { id: 'ORTHO', name: 'Ortho team', cap: 1, rate: 700, color: '#2F6B4F' },
      { id: 'CARD', name: 'Cardiac team', cap: 1, rate: 800, color: '#7D5BA6' },
      { id: 'GEN', name: 'General team', cap: 2, rate: 600, color: '#4A8C8C' },
      { id: 'NUR', name: 'Nurses', cap: 8, rate: 90, color: '#8A8264' },
    ],
    activities: acts, dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£',
    domain: { kind: 'surgery', timeWindows: tw, urgency: urgMap, skills: { resources: { ORTHO: ['ORTHO'], CARD: ['CARD'], GEN: ['GEN'] }, needs } },
    refOptimal: null, refTarget: 41, refTargetNote: REF_NOTE,
    note: '12 cases · 36 activities. Emergencies P09/P10 arrive mid-day (release slots 16/24) with hard SLA due slots. 1 slot = 15 min from 08:00. Thesis reference: 41 slots.',
  };
}

export function buildManufacturing(): ArclProject {
  const H = 80;
  const routes: Array<[string, string, number[]]> = [
    ['K1', 'Frame kit A', [3, 4, 2, 3]], ['K2', 'Frame kit B', [2, 5, 2, 2]],
    ['K3', 'Housing std', [4, 3, 3, 3]], ['K4', 'Housing HD', [3, 6, 3, 4]],
    ['K5', 'Bracket set', [2, 2, 1, 2]], ['K6', 'Panel line', [3, 3, 2, 3]],
  ];
  const stages: Array<[string, string]> = [['CUT', 'Saw cell'], ['CNC', 'CNC cell'], ['PAINT', 'Paint booth'], ['ASSY', 'Assembly']];
  const acts: ArclActivity[] = [];
  for (const [pid, pname, durs] of routes) {
    stages.forEach(([rid], si) => acts.push({
      id: pid + '·' + rid, name: pname + ' — ' + rid.toLowerCase(),
      dur: durs[si], preds: si ? [{ id: pid + '·' + stages[si - 1][0], type: 'FS', lag: 0 }] : [],
      req: { [rid]: 1 }, cal: 'wd5',
    }));
  }
  const setups: ArclSetupTime[] = [];
  for (const [a] of routes) {
    for (const [b] of routes) {
      if (a !== b) {
        setups.push({ res: 'PAINT', from: a + '·PAINT', to: b + '·PAINT', dur: 1 });
        if ((a === 'K4') !== (b === 'K4')) setups.push({ res: 'CNC', from: a + '·CNC', to: b + '·CNC', dur: 1 });
      }
    }
  }
  return {
    key: 'mfg', name: 'Cell 3 job-shop — weekly plan', unit: 'shift',
    horizon: H, defaultCal: 'wd5',
    calendars: { wd5: makeCalendar('wd5', '5-shift week', wk5, 0, H), all7: makeCalendar('all7', '24/7', wk7, 0, H) },
    resources: [
      { id: 'CUT', name: 'Saw cell', cap: 2, rate: 260, color: '#3E7CB1' },
      { id: 'CNC', name: 'CNC cell', cap: 2, rate: 420, color: '#7D5BA6' },
      { id: 'PAINT', name: 'Paint booth', cap: 1, rate: 380, color: '#C88A2D' },
      { id: 'ASSY', name: 'Assembly', cap: 2, rate: 240, color: '#2F6B4F' },
    ],
    activities: acts, dayCost: 3200, deadlineWd: null, penaltyPerDay: 0, currency: '£',
    domain: { kind: 'manufacturing', setupTimes: setups },
    refOptimal: null, refTarget: 37, refTargetNote: REF_NOTE,
    note: '6 jobs × 4 operations. Paint booth pays a 1-shift color changeover between different products; CNC pays 1 shift swapping the HD fixture (K4 ↔ others). 5-shift week. Thesis reference: 37 shifts.',
  };
}

export const REFERENCES: {
  j120512: ArclReferenceEntry[];
  j30: ArclReferenceEntry[];
  surgery: ArclReferenceEntry[];
  mfg: ArclReferenceEntry[];
  aggregate: ArclAggregateReference[];
} = {
  j120512: [
    { tool: 'CPM (no resources)', mk: 92, kind: 'lower bound', src: 'PSPLIB MPM time' },
    { tool: 'Microsoft Project', mk: 286, kind: 'derived', src: '227 × 1.26 — published +26% avg vs Planlab (aggregate, not per-instance)' },
    { tool: 'Classic Layout leveling', mk: 275, kind: 'derived', src: '227 × 1.21 — published +21% avg vs Planlab (aggregate, not per-instance)' },
    { tool: 'SDPM Layout RSC', mk: 247, kind: 'derived', src: '227 × 1.09 — published +9% avg vs Planlab (aggregate, not per-instance)' },
    { tool: 'AIRL · Planlab', mk: 227, kind: 'reported', src: 'planlab.ai benchmark — thesis reference result' },
  ],
  j30: [
    { tool: 'CPM (no resources)', mk: 38, kind: 'lower bound', src: 'PSPLIB MPM time' },
    { tool: 'Proven optimum', mk: 43, kind: 'optimal', src: 'Kolisch & Sprecher 1997' },
  ],
  surgery: [{ tool: 'ARCL (thesis)', mk: 41, kind: 'reference', src: REF_NOTE }],
  mfg: [{ tool: 'ARCL (thesis)', mk: 37, kind: 'reference', src: REF_NOTE }],
  aggregate: [
    { tool: 'Microsoft Project', pct: '+25.6%', src: 'avg vs Planlab across PSPLIB sets' },
    { tool: 'Classic Layout', pct: '+21.1%', src: 'avg vs Planlab across PSPLIB sets' },
    { tool: 'SDPM Layout', pct: '+9.3%', src: 'avg vs Planlab across PSPLIB sets' },
  ],
};

export function runARCLTests(): ArclSelfTestRow[] {
  const T: ArclSelfTestRow[] = airlSelfTests();
  const t = (id: string, name: string, fn: () => { pass: boolean; expected: string; got: string }): void => {
    const s = performance.now();
    try {
      T.push({ id, name, ...fn(), ms: Math.round(performance.now() - s) });
    } catch (e) {
      T.push({ id, name, pass: false, expected: '—', got: 'threw: ' + (e instanceof Error ? e.message : String(e)), ms: 0 });
    }
  };
  t('surgFeas', 'Surgery: ARCL placement feasible, emergencies respect release slots', () => {
    const p = buildSurgery();
    const res = arclPlace(p, makeOrder(p, 'LST'));
    if (!res.ok) return { pass: false, expected: 'feasible; P09 ≥ slot 16, P10 ≥ slot 24', got: `fail: ${res.error}` };
    const relOK = res.S['P09a'] >= 16 && res.S['P10a'] >= 24;
    return { pass: res.overloads.length === 0 && relOK, expected: 'feasible; P09 ≥ slot 16, P10 ≥ slot 24', got: `ok; P09a@${res.S['P09a']}, P10a@${res.S['P10a']}; overloads ${res.overloads.length}` };
  });
  t('surgOpt', 'Surgery: adaptive search removes SLA violations found by the naive order', () => {
    const p = buildSurgery();
    const naive = arclPlace(p, makeOrder(p, 'LST'));
    const opt = createSolver(p, { seed: 5, iters: 900 });
    for (let i = 0; i < 900; i++) opt.step();
    const b = opt.best.res;
    if (!naive.ok || !b.ok) return { pass: false, expected: 'feasible schedules', got: 'placement failed' };
    const v0 = naive.violations.length, v1 = b.violations.length;
    return { pass: v1 < Math.max(1, v0), expected: `SLA violations < ${v0} (ideally 0)`, got: `mk ${b.makespan}, SLA viol ${v1} (naive ${v0})` };
  });
  t('mfgSetup', 'Manufacturing: paint changeovers enforced (gap ≥ 1 between different products)', () => {
    const p = buildManufacturing();
    const res = arclPlace(p, makeOrder(p, 'LST'));
    if (!res.ok) return { pass: false, expected: 'every consecutive paint pair separated by ≥ 1 shift', got: `fail: ${res.error}` };
    const paint = p.activities.filter((a) => a.req.PAINT).map((a) => ({ id: a.id, s: res.S[a.id], f: res.F[a.id] })).sort((x, y) => x.s - y.s);
    let ok = true;
    for (let i = 1; i < paint.length; i++) if (paint[i].s < paint[i - 1].f + 1) ok = false;
    return { pass: ok, expected: 'every consecutive paint pair separated by ≥ 1 shift', got: ok ? 'all changeovers respected' : 'violation found' };
  });
  t('detect', 'Auto-detect: j30 → fast memetic; surgery → urgency-seeded ARCL', () => {
    const a = detectClass(buildJ30()), b = detectClass(buildSurgery());
    return { pass: a.fast && !b.fast && b.cls.includes('Surgical'), expected: 'j30 fast; surgery ARCL', got: `${a.cls} / ${b.cls}` };
  });
  t('adapt', 'Adaptive weights: elite refit moves μ away from prior', () => {
    const p = buildSurgery();
    const s = createARCL(p, { seed: 9, iters: 300 });
    const before = JSON.stringify(s.weights?.mu);
    for (let i = 0; i < 300; i++) s.step();
    return { pass: JSON.stringify(s.weights?.mu) !== before, expected: 'μ vector updated', got: 'μ ' + (JSON.stringify(s.weights?.mu) !== before ? 'moved' : 'static') };
  });
  return T;
}
