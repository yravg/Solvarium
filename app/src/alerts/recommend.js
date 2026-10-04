// Recovery recommendations (REC-001..014, REC-030..033): a portfolio of strategy presets and blends, each one a search over AIRL priority
// orders (plus crashing where the project says an activity can be crashed) started from the do-nothing scenario. Every candidate is its own
// async job, measured against the same baseline, ranked per criterion, tiered, named and coloured. Nothing here edits the engine: it only
// calls airl / makeOrder / crashWhatIf / computeCosts through the E argument, so airl(project, rec.order) replays a recommendation exactly.
import { evaluate, baselineOf, costModelOn, fingerprint, hashText, deltas } from './metrics.js';
import { applyAll, applySpec, specEdits } from './disruption.js';
import { offPage, BIG } from '../workspace/logic/offPage.js';

// ---------------------------------------------------------------- ranks, tiers, names (REC-010..013)
/** ascending tie order: when two criteria share a rank the earlier one is listed first */
export const CRITERIA = ['faithful_now', 'timing_changes', 'cost', 'makespan'];
export const CRITERION_LABEL = { cost: 'Cost Saving', makespan: 'Lowest Makespan', timing_changes: 'Fewest total timing changes', faithful_now: 'Faithful now, moves disruptions to later' };
const METRIC = { cost: 'cost', makespan: 'days', timing_changes: 'sdc', faithful_now: 'faith' };
export const DEFAULT_TIER = { tier1Rank: 1, cap: 4, aggregate: 'median' };
const same = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/** rank of every item per criterion, 1 = best (lowest); ties share the better rank. Without a cost model the cost criterion is left out. */
export function rankAll(items, { costOn = true } = {}) {
  const crit = CRITERIA.filter(c => c !== 'cost' || costOn);
  return items.map(it => {
    const r = {};
    for (const c of crit) {
      const v = it.metrics[METRIC[c]];
      r[c] = 1 + items.filter(o => !same(o.metrics[METRIC[c]], v) && o.metrics[METRIC[c]] < v).length;
    }
    return r;
  });
}
/** the three best criterion ranks, ascending, as [{ c, r }] */
export const topRanks = (ranks) => Object.entries(ranks).map(([c, r]) => ({ c, r })).sort((a, b) => a.r - b.r || CRITERIA.indexOf(a.c) - CRITERIA.indexOf(b.c)).slice(0, 3);

/** Tier 1 when any rank is #1 (tier1Rank); otherwise the median (or mean / worst) of the three best ranks, at most cap (REC-012) */
export function tierOf(ranks, cfg = DEFAULT_TIER) {
  const t = topRanks(ranks).map(x => x.r), n = t.length;
  if (!n) return cfg.cap;
  if (t[0] <= cfg.tier1Rank) return 1;
  const agg = cfg.aggregate === 'worst' ? t[n - 1] : cfg.aggregate === 'mean' ? Math.round(t.reduce((a, b) => a + b, 0) / n) : (n % 2 ? t[(n - 1) / 2] : Math.ceil((t[n / 2 - 1] + t[n / 2]) / 2));
  return Math.min(cfg.cap, Math.max(2, agg));
}
/** "Tier 1: #1 Cost Saving | #1 Lowest Makespan | #8 Fewest total timing changes." (REC-011) */
export const tierLine = (ranks, tier) => 'Tier ' + tier + ': ' + topRanks(ranks).map(x => '#' + x.r + ' ' + CRITERION_LABEL[x.c]).join(' | ') + '.';

const WORD = { faithful_now: ['Most Faithful Now', 'Faithful Now'], timing_changes: ['Best as Planned', 'As Planned'], cost: ['Cheapest', 'Cost Effective'], makespan: ['Fastest', 'Fast'] };
/** the generated name (REC-013): #1 gives the superlative, #2 the plain word, #3 "fairly ..."; tier 4 reads "Moderate" and lists all three */
export function nameOf(ranks, tier) {
  const top = topRanks(ranks);
  if (!top.length) return 'Option';
  if (tier === 1) { const w = top.filter(x => x.r === 1).map(x => WORD[x.c][0]); return w.length > 1 ? w.slice(0, -1).join(', ') + ' and ' + w[w.length - 1] : w[0]; }
  if (tier >= 4) return 'Moderate ' + top.map(x => WORD[x.c][1]).join(', ');
  const parts = top.slice(0, 2).map(x => (x.r >= 3 ? 'fairly ' : '') + WORD[x.c][1]);
  return parts.length === 1 ? parts[0] : parts.join(parts[1].startsWith('fairly') ? ', ' : ' and ');
}

/** card order: by tier, then best rank, then the sum of ranks */
export const cardOrder = (a, b) => a.tier - b.tier || topRanks(a.ranks)[0].r - topRanks(b.ranks)[0].r
  || Object.values(a.ranks).reduce((x, y) => x + y, 0) - Object.values(b.ranks).reduce((x, y) => x + y, 0);

/** rank, tier, line and name of every ready recommendation; a user-edited name is kept (REC-013) */
export function finalise(recs, tierCfg = DEFAULT_TIER, costOn = true) {
  const ready = recs.filter(r => r.status === 'ready' || r.status === 'opened' || r.status === 'accepted');
  const ranks = rankAll(ready, { costOn }), byId = new Map();
  ready.forEach((r, i) => { const tier = tierOf(ranks[i], tierCfg); byId.set(r.id, { ranks: ranks[i], tier, line: tierLine(ranks[i], tier), ...(r.nameEdited ? {} : { name: nameOf(ranks[i], tier) }) }); });
  return recs.map(r => (byId.has(r.id) ? { ...r, ...byId.get(r.id) } : r));
}

/** flag a card whose cost, days and churn equal a better ordered card's: it stays (the candidate was computed) but says so */
export function markDuplicates(recs) {
  const seen = [], dup = new Map();
  for (const r of recs.filter(x => x.metrics && x.ranks).sort(cardOrder)) {
    const m = r.metrics, f = seen.find(s => Math.abs(s.m.cost - m.cost) < 0.5 && Math.abs(s.m.days - m.days) < 1e-6 && Math.abs(s.m.sdc - m.sdc) < 1e-6);
    if (f) dup.set(r.id, f.id); else seen.push({ id: r.id, m });
  }
  return recs.map(r => (dup.has(r.id) ? { ...r, duplicateOf: dup.get(r.id) } : { ...r, duplicateOf: undefined }));
}

// ---------------------------------------------------------------- strategies (REC-001, REC-003)
export const PALETTE = ['#7B4FC4', '#E0723A', '#2E8C6B', '#C23B5A', '#2F7FC1', '#B8962E', '#5C6F7D', '#D9488F', '#4A9C2E', '#8C5B3A', '#18A2B8', '#A0522D'];
export const PRESETS = [
  { id: 'cost', title: 'Minimise cost', kind: 'cost' },
  { id: 'makespan', title: 'Minimise days', kind: 'makespan' },
  { id: 'as_planned', title: 'Stay close to the plan', kind: 'as_planned' },
  { id: 'faithful_now', title: 'Faithful now, move the disruption later', kind: 'faithful_now' },
  { id: 'reverse', title: 'Reverse the sequence', kind: 'reverse' },
];
const BLENDS = [[0.7, 0.3, 0], [0.3, 0.7, 0], [0.5, 0.5, 0], [0.4, 0.2, 0.4], [0.2, 0.2, 0.6], [0, 0.5, 0.5], [0.34, 0.33, 0.33], [0.6, 0, 0.4]];
/** n candidates (default 12, never fewer than 10): the presets, then weighted blends of cost / days / start changes with their own seeds */
export function candidatePlan(n = 12) {
  const out = PRESETS.map((p, i) => ({ ...p, slot: i, seed: 11 + i }));
  for (let i = 0; out.length < Math.max(10, n); i++) {
    const w = BLENDS[i] || (() => { const a = ((i * 37) % 10) / 10, b = ((i * 53) % 10) / 10 * (1 - a); return [a, b, 1 - a - b]; })();
    out.push({ id: 'blend' + (i + 1), title: 'Blend ' + w.map(x => Math.round(x * 100)).join('/'), kind: 'blend', w: { cost: w[0], days: w[1], sdc: w[2] }, slot: out.length, seed: 101 + i * 7 });
  }
  return out;
}
/** a typed title becomes a strategy; a title with no known word asks instead of guessing (REC-003) */
export function strategyFromTitle(title, slot = 12) {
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

// ---------------------------------------------------------------- one candidate
const START_RULES = ['LST', 'LFT', 'SLK', 'ES', 'MTS'];
function objective(cand, ctx) {
  const { dnM, n } = ctx, c0 = Math.max(dnM.cost, 1), d0 = Math.max(dnM.days, 1), s0 = Math.max(dnM.sdc, n);
  switch (cand.kind) {
    case 'cost': return (m) => m.cost + m.days * 1e-6;
    case 'makespan': return (m) => m.days + m.cost * 1e-12;
    case 'as_planned': return (m) => (m.days > dnM.days + 1e-9 ? 1e6 + (m.days - dnM.days) * 1e3 : 0) + m.sdc + m.cost * 1e-12; // never longer than do-nothing
    case 'faithful_now': return (m) => m.faith + m.days * 1e-6;
    case 'reverse': return (m) => m.days + m.cost * 1e-12;
    default: return (m) => cand.w.cost * m.cost / c0 + cand.w.days * m.days / d0 + cand.w.sdc * m.sdc / s0;
  }
}
/** crash the activities the project marks crashable: cost strategies only where it nets a saving, the rest wherever it saves days */
function crashEdits(E, project, order, cand) {
  const edits = []; let extra = 0, p = project;
  const wantAll = cand.kind === 'makespan' || cand.kind === 'reverse' || (cand.kind === 'blend' && cand.w.days >= cand.w.cost);
  if (!wantAll && cand.kind !== 'cost' && !(cand.kind === 'blend' && cand.w.cost > 0)) return { edits, extra, project: p };
  for (const a of project.activities.filter(x => x.crash && x.dur > 0).slice(0, 12)) {
    let best = null;
    for (let cut = 1; cut <= Math.min(a.crash.maxCut, p.activities.find(x => x.id === a.id).dur); cut++) {
      const r = E.crashWhatIf(p, a.id, cut, { order });
      if (r && r.savedWd > 0 && (wantAll ? (!best || cut > best.cut) : r.net > 0 && (!best || r.net > best.net))) best = r;
    }
    if (!best) continue;
    const before = p.activities.find(x => x.id === a.id).dur;
    edits.push({ activityId: a.id, activityName: a.name, field: 'duration', before, after: before - best.cut });
    extra += best.crashCost; p = applyAll(p, [edits[edits.length - 1]]);
  }
  return { edits, extra, project: p };
}

/** build the shared context of one alert: baseline, do-nothing project and its metrics */
export function contextOf(E, live, spec) {
  const base = baselineOf(E, live), dn = applySpec(live, spec);
  const dnM = evaluate(E, dn, E.makeOrder(dn, 'LST'), base);
  if (!dnM) throw new Error('the do-nothing scenario cannot be placed');
  return { E, live, base, dn, dnM, n: live.activities.length, costOn: costModelOn(live) };
}

/** run one candidate: { edits, order, metrics, extraCost, moves } ; iters bounds the search, budgetMs stops it early (REC-006) */
export function computeCandidate(ctx, cand, { iters = 40, budgetMs = 4000 } = {}) {
  const { E, base, dn, dnM } = ctx, rng = E.mulberry32(cand.seed || 1), t0 = Date.now();
  const crash = crashEdits(E, dn, E.makeOrder(dn, 'LST'), cand), proj = crash.project;
  const obj = objective(cand, ctx), ev = (o) => evaluate(E, proj, o, base, crash.extra);
  const starts = START_RULES.map(r => E.makeOrder(proj, r));
  starts.push(base.order.slice(), base.order.slice().reverse());
  const first = cand.kind === 'reverse' ? [base.order.slice().reverse()] : cand.kind === 'as_planned' ? [base.order.slice(), ...starts] : starts;
  let cur = null;
  for (const o of first) { const m = ev(o); if (m && (!cur || obj(m) < cur.score)) cur = { order: o, m, score: obj(m) }; }
  if (!cur) throw new Error('no placeable order');
  let best = cur;
  for (let i = 0; i < iters && Date.now() - t0 < budgetMs; i++) {
    const o = cur.order.slice(), a = Math.floor(rng() * o.length), b = Math.floor(rng() * o.length);
    if (rng() < 0.5) [o[a], o[b]] = [o[b], o[a]]; else { const [x] = o.splice(a, 1); o.splice(b, 0, x); }
    const m = ev(o);
    if (!m) continue;
    const sc = obj(m);
    if (sc <= cur.score) { cur = { order: o, m, score: sc }; if (sc < best.score) best = cur; }
  }
  const ref = E.airl(dn, E.makeOrder(dn, 'LST')).S, moves = [];
  for (const a of proj.activities) if (best.m.S[a.id] !== ref[a.id]) moves.push({ id: a.id, from: ref[a.id], to: best.m.S[a.id] });
  const { S, ...metrics } = best.m;
  return { edits: crash.edits, extraCost: crash.extra, order: best.order, metrics, moves: moves.slice(0, 400), movesN: moves.length };
}

const tick = () => new Promise(r => setTimeout(r, 0));
/** Run the portfolio as async jobs (REC-002, REC-022): every card starts "computing", fills in as its job ends, and a failing job keeps an
 *  error the user can retry. onUpdate(recs) fires after every step. Returns the final ranked, tiered, named recs. */
export async function runRecommendations(E, live, alert, { n = 12, iters = 40, budgetMs = 4000, tier = DEFAULT_TIER, onUpdate = () => {}, yieldFn = tick, extra = [], only = null, keep = [] } = {}) {
  // NFR-003: from 2,000 activities every candidate is searched in a worker (workspace/logic/offPage.js) and nothing is levelled here
  const far = live.activities.length >= BIG, ctx = far ? null : contextOf(E, live, alert.spec), bFp = fingerprint(live), sFp = specFp(alert.spec);
  const plan = [...candidatePlan(n), ...extra].filter(c => !only || only.includes(c.id));
  let recs = [...keep, ...plan.map(c => ({ id: alert.id + ':' + c.id, candId: c.id, alertId: alert.id, name: c.title, title: c.title, strategy: c, status: 'computing', colour: PALETTE[c.slot % PALETTE.length], baseFp: bFp, specFp: sFp }))];
  onUpdate(recs);
  for (const c of plan) {
    await yieldFn();
    const id = alert.id + ':' + c.id;
    let upd;
    try { upd = { ...(far ? await offPage('candidate', [live, alert.spec, c, { iters, budgetMs }], () => computeCandidate(contextOf(E, live, alert.spec), c, { iters, budgetMs })) : computeCandidate(ctx, c, { iters, budgetMs })), status: 'ready', computedAt: Date.now(), error: undefined }; }
    catch (e) { upd = { status: 'failed', error: String((e && e.message) || e) }; }
    recs = finalise(recs.map(r => (r.id === id ? { ...r, ...upd } : r)), tier, costModelOn(live));
    onUpdate(recs);
  }
  return markDuplicates(recs);
}

export const specFp = (spec) => (spec ? hashText(JSON.stringify([spec.kind, spec.value, spec.targets, spec.resourceId || ''])) : '');
/** the alert's results are old when the live schedule or the disruption spec moved since they were computed (REC-004) */
export const isStale = (live, alert) => !!alert && !!alert.baseFp && (alert.baseFp !== fingerprint(live) || alert.specFp !== specFp(alert.spec));
export const markStale = (recs) => recs.map(r => (r.status === 'ready' ? { ...r, stale: true } : r));

// ---------------------------------------------------------------- accept (REC-032, REC-033)
/** What accepting changes in the live schedule. Blocked (stale guard) when the live schedule or the disruption moved since the
 *  recommendation was computed. ok: { project, order, review } ; the caller commits project as ONE transaction and sets app.order. */
export function planAccept(live, alert, rec) {
  if (!rec || (rec.status !== 'ready' && rec.status !== 'opened')) return { ok: false, error: 'not_ready' };
  if (rec.baseFp !== fingerprint(live) || rec.specFp !== specFp(alert.spec)) return { ok: false, error: 'stale' };
  const dEdits = specEdits(live, alert.spec), p1 = applyAll(live, dEdits), rEdits = rec.edits || [];
  return { ok: true, project: applyAll(p1, rEdits), order: rec.order.slice(),
    review: [...dEdits.map(e => ({ group: 'disruption', ...e })), ...rEdits.map(e => ({ group: 'recovery', ...e })), ...(rec.movesN ? [{ group: 'sequence', moves: rec.moves, n: rec.movesN }] : [])] };
}
/** the scenario project of a recommendation (live + disruption + its edits) with its order, for Open / Copy as scenario (REC-030, REC-031) */
export function scenarioOf(live, alert, rec) {
  return { project: applyAll(applySpec(live, alert.spec), rec.edits || []), order: (rec.order || []).slice() };
}
/** card numbers against do-nothing */
export const vsDoNothing = (rec, alertMetrics) => deltas(rec.metrics, alertMetrics);
