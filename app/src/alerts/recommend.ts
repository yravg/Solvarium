// Recovery recommendations (REC-001..014, REC-030..033): a portfolio of strategy presets and blends, each one a search over AIRL priority
// orders (plus crashing where the project says an activity can be crashed) started from the do-nothing scenario. Every candidate is its own
// async job, measured against the same baseline, ranked per criterion, tiered, named and coloured. Nothing here edits the engine: it only
// calls airl / makeOrder / crashWhatIf / computeCosts through the E argument, so airl(project, rec.order) replays a recommendation exactly.
import { evaluate, baselineOf, costModelOn, fingerprint, hashText, deltas } from './metrics.ts';
import { applyAll, applySpec, specEdits } from './disruption.ts';
import { offPage, BIG } from '../workspace/logic/offPage.ts';

export type CriterionKey = 'faithful_now' | 'timing_changes' | 'cost' | 'makespan';

export interface TierConfig {
  tier1Rank: number;
  cap: number;
  aggregate: 'median' | 'mean' | 'worst';
}

export interface StrategyCandidate {
  id: string;
  title: string;
  kind: string;
  slot: number;
  seed: number;
  w?: { cost: number; days: number; sdc: number };
}

export const CRITERIA: readonly CriterionKey[] = ['faithful_now', 'timing_changes', 'cost', 'makespan'];
export const CRITERION_LABEL: Record<CriterionKey, string> = { cost: 'Cost Saving', makespan: 'Lowest Makespan', timing_changes: 'Fewest total timing changes', faithful_now: 'Faithful now, moves disruptions to later' };
const METRIC: Record<CriterionKey, 'cost' | 'days' | 'sdc' | 'faith'> = { cost: 'cost', makespan: 'days', timing_changes: 'sdc', faithful_now: 'faith' };
export const DEFAULT_TIER: TierConfig = { tier1Rank: 1, cap: 4, aggregate: 'median' };
const same = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

export function rankAll(items: readonly any[], { costOn = true }: { costOn?: boolean } = {}): Array<Partial<Record<CriterionKey, number>>> {
  const crit = CRITERIA.filter(c => c !== 'cost' || costOn);
  return items.map(it => {
    const r: Partial<Record<CriterionKey, number>> = {};
    for (const c of crit) {
      const v = it.metrics[METRIC[c]];
      r[c] = 1 + items.filter(o => !same(o.metrics[METRIC[c]], v) && o.metrics[METRIC[c]] < v).length;
    }
    return r;
  });
}
export const topRanks = (ranks: Partial<Record<CriterionKey, number>>): Array<{ c: CriterionKey; r: number }> => (Object.entries(ranks) as Array<[CriterionKey, number]>).map(([c, r]) => ({ c, r })).sort((a, b) => a.r - b.r || CRITERIA.indexOf(a.c) - CRITERIA.indexOf(b.c)).slice(0, 3);

export function tierOf(ranks: Partial<Record<CriterionKey, number>>, cfg: TierConfig = DEFAULT_TIER): number {
  const t = topRanks(ranks).map(x => x.r), n = t.length;
  if (!n) return cfg.cap;
  if (t[0] <= cfg.tier1Rank) return 1;
  const agg = cfg.aggregate === 'worst' ? t[n - 1] : cfg.aggregate === 'mean' ? Math.round(t.reduce((a, b) => a + b, 0) / n) : (n % 2 ? t[(n - 1) / 2] : Math.ceil((t[n / 2 - 1] + t[n / 2]) / 2));
  return Math.min(cfg.cap, Math.max(2, agg));
}
export const tierLine = (ranks: Partial<Record<CriterionKey, number>>, tier: number): string => 'Tier ' + tier + ': ' + topRanks(ranks).map(x => '#' + x.r + ' ' + CRITERION_LABEL[x.c]).join(' | ') + '.';

const WORD: Record<CriterionKey, [string, string]> = { faithful_now: ['Most Faithful Now', 'Faithful Now'], timing_changes: ['Best as Planned', 'As Planned'], cost: ['Cheapest', 'Cost Effective'], makespan: ['Fastest', 'Fast'] };
export function nameOf(ranks: Partial<Record<CriterionKey, number>>, tier: number): string {
  const top = topRanks(ranks);
  if (!top.length) return 'Option';
  if (tier === 1) { const w = top.filter(x => x.r === 1).map(x => WORD[x.c][0]); return w.length > 1 ? w.slice(0, -1).join(', ') + ' and ' + w[w.length - 1] : w[0]; }
  if (tier >= 4) return 'Moderate ' + top.map(x => WORD[x.c][1]).join(', ');
  const parts = top.slice(0, 2).map(x => (x.r >= 3 ? 'fairly ' : '') + WORD[x.c][1]);
  return parts.length === 1 ? parts[0] : parts.join(parts[1].startsWith('fairly') ? ', ' : ' and ');
}

export const cardOrder = (a: any, b: any): number => a.tier - b.tier || topRanks(a.ranks)[0].r - topRanks(b.ranks)[0].r
  || (Object.values(a.ranks) as number[]).reduce((x, y) => x + y, 0) - (Object.values(b.ranks) as number[]).reduce((x, y) => x + y, 0);

export function finalise(recs: readonly any[], tierCfg: TierConfig = DEFAULT_TIER, costOn = true): any[] {
  const ready = recs.filter(r => r.status === 'ready' || r.status === 'opened' || r.status === 'accepted');
  const ranks = rankAll(ready, { costOn }), byId = new Map<string, any>();
  ready.forEach((r, i) => { const tier = tierOf(ranks[i], tierCfg); byId.set(r.id, { ranks: ranks[i], tier, line: tierLine(ranks[i], tier), ...(r.nameEdited ? {} : { name: nameOf(ranks[i], tier) }) }); });
  return recs.map(r => (byId.has(r.id) ? { ...r, ...byId.get(r.id) } : r));
}

export function markDuplicates(recs: readonly any[]): any[] {
  const seen: Array<{ id: string; m: any }> = [], dup = new Map<string, string>();
  for (const r of recs.filter(x => x.metrics && x.ranks).sort(cardOrder)) {
    const m = r.metrics, f = seen.find(s => Math.abs(s.m.cost - m.cost) < 0.5 && Math.abs(s.m.days - m.days) < 1e-6 && Math.abs(s.m.sdc - m.sdc) < 1e-6);
    if (f) dup.set(r.id, f.id); else seen.push({ id: r.id, m });
  }
  return recs.map(r => (dup.has(r.id) ? { ...r, duplicateOf: dup.get(r.id) } : { ...r, duplicateOf: undefined }));
}

export const PALETTE = ['#7B4FC4', '#E0723A', '#2E8C6B', '#C23B5A', '#2F7FC1', '#B8962E', '#5C6F7D', '#D9488F', '#4A9C2E', '#8C5B3A', '#18A2B8', '#A0522D'];
export const PRESETS = [
  { id: 'cost', title: 'Minimise cost', kind: 'cost' },
  { id: 'makespan', title: 'Minimise days', kind: 'makespan' },
  { id: 'as_planned', title: 'Stay close to the plan', kind: 'as_planned' },
  { id: 'faithful_now', title: 'Faithful now, move the disruption later', kind: 'faithful_now' },
  { id: 'reverse', title: 'Reverse the sequence', kind: 'reverse' },
];
const BLENDS = [[0.7, 0.3, 0], [0.3, 0.7, 0], [0.5, 0.5, 0], [0.4, 0.2, 0.4], [0.2, 0.2, 0.6], [0, 0.5, 0.5], [0.34, 0.33, 0.33], [0.6, 0, 0.4]];
export function candidatePlan(n = 12): StrategyCandidate[] {
  const out: StrategyCandidate[] = PRESETS.map((p, i) => ({ ...p, slot: i, seed: 11 + i }));
  for (let i = 0; out.length < Math.max(10, n); i++) {
    const w = BLENDS[i] || (() => { const a = ((i * 37) % 10) / 10, b = ((i * 53) % 10) / 10 * (1 - a); return [a, b, 1 - a - b]; })();
    out.push({ id: 'blend' + (i + 1), title: 'Blend ' + w.map(x => Math.round(x * 100)).join('/'), kind: 'blend', w: { cost: w[0], days: w[1], sdc: w[2] }, slot: out.length, seed: 101 + i * 7 });
  }
  return out;
}
export function strategyFromTitle(title: string, slot = 12): { ok: true; cand: StrategyCandidate } | { ok: false; question: string } {
  const t = String(title || '').toLowerCase().trim();
  if (!t) return { ok: false, question: 'Type a title such as "keep it cheap" or "finish sooner".' };
  const id = 'title-' + hashText(t);
  const base = { id, title: String(title).trim(), slot, seed: 500 + (parseInt(id.slice(6), 36) % 997) };
  if (/\breverse|\bflip|opposite/.test(t)) return { ok: true, cand: { ...base, kind: 'reverse' } };
  if (/faithful now|near.?term|right now|moves? .*later/.test(t)) return { ok: true, cand: { ...base, kind: 'faithful_now' } };
  const w = { cost: /cheap|cost|sav(e|ing)|budget|money|afford/.test(t) ? 1 : 0, days: /fast|quick|soon|speed|short|compress|sooner|earlier|days|time/.test(t) ? 1 : 0, sdc: /plan|original|stay|minimal|least change|few(er)? changes/.test(t) ? 1 : 0 };
  const s = w.cost + w.days + w.sdc;
  if (!s) return { ok: false, question: 'I could not map "' + String(title).trim() + '" to cost, days or staying close to the plan. Which one matters most?' };
  return { ok: true, cand: { ...base, kind: 'blend', w: { cost: w.cost / s, days: w.days / s, sdc: w.sdc / s } } };
}

const START_RULES = ['LST', 'LFT', 'SLK', 'ES', 'MTS'];
function objective(cand: StrategyCandidate, ctx: any): (m: any) => number {
  const { dnM, n } = ctx, c0 = Math.max(dnM.cost, 1), d0 = Math.max(dnM.days, 1), s0 = Math.max(dnM.sdc, n);
  switch (cand.kind) {
    case 'cost': return (m) => m.cost + m.days * 1e-6;
    case 'makespan': return (m) => m.days + m.cost * 1e-12;
    case 'as_planned': return (m) => (m.days > dnM.days + 1e-9 ? 1e6 + (m.days - dnM.days) * 1e3 : 0) + m.sdc + m.cost * 1e-12;
    case 'faithful_now': return (m) => m.faith + m.days * 1e-6;
    case 'reverse': return (m) => m.days + m.cost * 1e-12;
    default: return (m) => (cand.w?.cost || 0) * m.cost / c0 + (cand.w?.days || 0) * m.days / d0 + (cand.w?.sdc || 0) * m.sdc / s0;
  }
}
function crashEdits(E: any, project: any, order: any, cand: StrategyCandidate) {
  const edits: any[] = []; let extra = 0, p = project;
  const wantAll = cand.kind === 'makespan' || cand.kind === 'reverse' || (cand.kind === 'blend' && (cand.w?.days || 0) >= (cand.w?.cost || 0));
  if (!wantAll && cand.kind !== 'cost' && !(cand.kind === 'blend' && (cand.w?.cost || 0) > 0)) return { edits, extra, project: p };
  for (const a of project.activities.filter((x: any) => x.crash && x.dur > 0).slice(0, 12)) {
    let best: any = null;
    for (let cut = 1; cut <= Math.min(a.crash.maxCut, p.activities.find((x: any) => x.id === a.id).dur); cut++) {
      const r = E.crashWhatIf(p, a.id, cut, { order });
      if (r && r.savedWd > 0 && (wantAll ? (!best || cut > best.cut) : r.net > 0 && (!best || r.net > best.net))) best = r;
    }
    if (!best) continue;
    const before = p.activities.find((x: any) => x.id === a.id).dur;
    edits.push({ activityId: a.id, activityName: a.name, field: 'duration', before, after: before - best.cut });
    extra += best.crashCost; p = applyAll(p, [edits[edits.length - 1]]);
  }
  return { edits, extra, project: p };
}

export function contextOf(E: any, live: any, spec: any) {
  const base = baselineOf(E, live), dn = applySpec(live, spec);
  const dnM = evaluate(E, dn, E.makeOrder(dn, 'LST'), base);
  if (!dnM) throw new Error('the do-nothing scenario cannot be placed');
  return { E, live, base, dn, dnM, n: live.activities.length, costOn: costModelOn(live) };
}

export function computeCandidate(ctx: any, cand: StrategyCandidate, { iters = 40, budgetMs = 4000 }: { iters?: number; budgetMs?: number } = {}) {
  const { E, base, dn } = ctx, rng = E.mulberry32(cand.seed || 1), t0 = Date.now();
  const crash = crashEdits(E, dn, E.makeOrder(dn, 'LST'), cand), proj = crash.project;
  const obj = objective(cand, ctx), ev = (o: any) => evaluate(E, proj, o, base, crash.extra);
  const starts = START_RULES.map(r => E.makeOrder(proj, r));
  starts.push(base.order.slice(), base.order.slice().reverse());
  const first = cand.kind === 'reverse' ? [base.order.slice().reverse()] : cand.kind === 'as_planned' ? [base.order.slice(), ...starts] : starts;
  let cur: { order: any; m: any; score: number } | null = null;
  for (const o of first) { const m = ev(o); if (m && (!cur || obj(m) < cur.score)) cur = { order: o, m, score: obj(m) }; }
  if (!cur) throw new Error('no placeable order');
  let best = cur;
  for (let i = 0; i < iters && Date.now() - t0 < budgetMs; i++) {
    const o: any[] = cur.order.slice(), a = Math.floor(rng() * o.length), b = Math.floor(rng() * o.length);
    if (rng() < 0.5) [o[a], o[b]] = [o[b], o[a]]; else { const [x] = o.splice(a, 1); o.splice(b, 0, x); }
    const m = ev(o);
    if (!m) continue;
    const sc = obj(m);
    if (sc <= cur.score) { cur = { order: o, m, score: sc }; if (sc < best.score) best = cur; }
  }
  const ref = E.airl(dn, E.makeOrder(dn, 'LST')).S, moves: Array<{ id: string; from: number; to: number }> = [];
  for (const a of proj.activities) if (best.m.S[a.id] !== ref[a.id]) moves.push({ id: a.id, from: ref[a.id], to: best.m.S[a.id] });
  const { S, ...metrics } = best.m;
  return { edits: crash.edits, extraCost: crash.extra, order: best.order, metrics, moves: moves.slice(0, 400), movesN: moves.length };
}

const tick = () => new Promise<void>(r => setTimeout(r, 0));
export async function runRecommendations(
  E: any,
  live: any,
  alert: any,
  { n = 12, iters = 40, budgetMs = 4000, tier = DEFAULT_TIER, onUpdate = () => {}, yieldFn = tick, extra = [], only = null, keep = [] }: { n?: number; iters?: number; budgetMs?: number; tier?: TierConfig; onUpdate?: (recs: any[]) => void; yieldFn?: () => Promise<void>; extra?: StrategyCandidate[]; only?: string[] | null; keep?: any[] } = {},
) {
  const far = live.activities.length >= BIG, ctx = far ? null : contextOf(E, live, alert.spec), bFp = fingerprint(live), sFp = specFp(alert.spec);
  const plan = [...candidatePlan(n), ...extra].filter(c => !only || only.includes(c.id));
  let recs: any[] = [...keep, ...plan.map(c => ({ id: alert.id + ':' + c.id, candId: c.id, alertId: alert.id, name: c.title, title: c.title, strategy: c, status: 'computing', colour: PALETTE[c.slot % PALETTE.length], baseFp: bFp, specFp: sFp }))];
  onUpdate(recs);
  for (const c of plan) {
    await yieldFn();
    const id = alert.id + ':' + c.id;
    let upd: any;
    try { upd = { ...(far ? await offPage('candidate', [live, alert.spec, c, { iters, budgetMs }], () => computeCandidate(contextOf(E, live, alert.spec), c, { iters, budgetMs })) : computeCandidate(ctx, c, { iters, budgetMs })), status: 'ready', computedAt: Date.now(), error: undefined }; }
    catch (e: any) { upd = { status: 'failed', error: String((e && e.message) || e) }; }
    recs = finalise(recs.map(r => (r.id === id ? { ...r, ...upd } : r)), tier, costModelOn(live));
    onUpdate(recs);
  }
  return markDuplicates(recs);
}

export const specFp = (spec: any): string => (spec ? hashText(JSON.stringify([spec.kind, spec.value, spec.targets, spec.resourceId || ''])) : '');
export const isStale = (live: any, alert: any): boolean => !!alert && !!alert.baseFp && (alert.baseFp !== fingerprint(live) || alert.specFp !== specFp(alert.spec));
export const markStale = (recs: readonly any[]) => recs.map(r => (r.status === 'ready' ? { ...r, stale: true } : r));

export function planAccept(live: any, alert: any, rec: any) {
  if (!rec || (rec.status !== 'ready' && rec.status !== 'opened')) return { ok: false as const, error: 'not_ready' };
  if (rec.baseFp !== fingerprint(live) || rec.specFp !== specFp(alert.spec)) return { ok: false as const, error: 'stale' };
  const dEdits = specEdits(live, alert.spec), p1 = applyAll(live, dEdits), rEdits = rec.edits || [];
  return { ok: true as const, project: applyAll(p1, rEdits), order: rec.order.slice(),
    review: [...dEdits.map(e => ({ group: 'disruption', ...e })), ...rEdits.map((e: any) => ({ group: 'recovery', ...e })), ...(rec.movesN ? [{ group: 'sequence', moves: rec.moves, n: rec.movesN }] : [])] };
}
export function scenarioOf(live: any, alert: any, rec: any) {
  return { project: applyAll(applySpec(live, alert.spec), rec.edits || []), order: (rec.order || []).slice() };
}
export const vsDoNothing = (rec: any, alertMetrics: any) => deltas(rec.metrics, alertMetrics);
