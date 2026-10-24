// COM-010 Solver challenge (F178, PRD docs/plans/extensions-community.prd.md 7.3): a standing board where priority.rule extensions run on
// the PSPLIB j30 / j120 instances and the construction demo. Pure, shared by the window (ChallengeWindow via F178) and the server
// (server/challenge.mjs). An entry is the activity order a rule produced; its score is the finish of plain airl(project, order), so
// anyone (the server, another reader) replays it to the same number. The rule itself runs in the engine-rule host (engineHost.js: its
// own worker, the deterministic shim, seed SEED, budget BUDGET_MS) on the client; the server never runs extension code here, it only
// replays the order and refuses a claim that does not match.
//
//   CHALLENGES                         -> [{ id, label, build }]
//   challengeInfo(id)                  -> { id, label, activities, refOptimal, refCPM, baseline: { LST, MTS } } | null
//   replay(id, order)                  -> { ok, makespan, error }   makespan in working days of the project calendar
//   rankBoard(id, entries)             -> { rows: [{ rank, id, label, ruleRef, makespan, at, author }], hash, refused }
//   runChallengeRule(id, rule, opts)   -> Promise<{ ok, order, makespan, ruleRef, ms, error }>   opts.spawn as engineHost.runRule
import * as E from '../engine/engine.js';
import { runRule, textHash, ruleRef } from '../plugins/engineHost.js';
import { scheduleInput, orderOf } from '../plugins/rulePoints.js';

export const SEED = 1, BUDGET_MS = 5000;
export const CHALLENGES = [
  { id: 'j30', label: 'PSPLIB j30 (j301_1)', build: E.buildJ30 },
  { id: 'j120', label: 'PSPLIB j120 (j1201_1)', build: E.buildJ120 },
  { id: 'construction', label: 'Construction demo', build: E.buildConstruction },
];
// shortcut: PSPLIB j60 is not embedded in engine.js, so it has no board yet; add it when a j60 instance ships with the engine datasets.
const BY = new Map(CHALLENGES.map(c => [c.id, c]));
const built = new Map();
const projectOf = (id) => { if (!built.has(id)) built.set(id, BY.get(id).build()); return built.get(id); };

export function replay(id, order) {
  if (!BY.has(id)) return { ok: false, makespan: null, error: 'unknown challenge ' + id };
  const p = projectOf(id), ids = new Set(p.activities.map(a => a.id));
  if (!Array.isArray(order) || order.length !== ids.size) return { ok: false, makespan: null, error: 'the order must list every activity once (' + ids.size + ')' };
  const seen = new Set();
  for (const x of order) { if (!ids.has(x) || seen.has(x)) return { ok: false, makespan: null, error: 'the order names "' + String(x).slice(0, 40) + '" twice or it is no activity' }; seen.add(x); }
  const r = E.airl(p, order);
  return r.ok ? { ok: true, makespan: r.makespanWd ?? r.makespan, error: '' } : { ok: false, makespan: null, error: r.error || 'the order does not schedule' };
}

export function challengeInfo(id) {
  if (!BY.has(id)) return null;
  const p = projectOf(id), base = (rule) => replay(id, E.makeOrder(p, rule)).makespan;
  return { id, label: BY.get(id).label, activities: p.activities.length, refOptimal: p.refOptimal ?? null, refCPM: p.refCPM ?? null, baseline: { LST: base('LST'), MTS: base('MTS') } };
}

export const orderHash = (order) => textHash(order.join('\n'));

/** entries [{ id, label, ruleRef, order, at, author }]: replayed, the unschedulable ones refused, ranked by finish, then time, then id. */
export function rankBoard(id, entries, rep = replay) {
  const rows = [], refused = [];
  for (const e of entries || []) {
    const r = rep(id, e.order);
    if (r.ok) rows.push({ id: String(e.id), label: e.label || '', ruleRef: e.ruleRef || '', makespan: r.makespan, at: e.at || '', author: e.author || '' });
    else refused.push({ id: String(e.id), error: r.error });
  }
  rows.sort((a, b) => a.makespan - b.makespan || (a.at < b.at ? -1 : a.at > b.at ? 1 : 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  rows.forEach((r, i) => { r.rank = i && rows[i - 1].makespan === r.makespan ? rows[i - 1].rank : i + 1; });
  return { rows, refused, hash: textHash(JSON.stringify(rows.map(r => [r.id, r.makespan]))) };
}

/** Run one installed priority.rule (as engineRules.js lists it) on a challenge in the engine-rule host, then replay its order. */
export async function runChallengeRule(id, rule, o = {}) {
  if (!BY.has(id)) return { ok: false, error: 'unknown challenge ' + id };
  const p = projectOf(id), input = scheduleInput(p, E.solveCPM(p));
  const r = await runRule({ code: rule.code, wasm: rule.wasm, fuel: o.fuel, point: 'priority.rule', input, seed: SEED, budgetMs: o.budgetMs ?? BUDGET_MS }, o);
  if (!r.ok) return { ok: false, error: r.error, ms: r.ms };
  const order = orderOf(input, r.output), rep = replay(id, order);
  return { ok: rep.ok, order, makespan: rep.makespan, error: rep.error, ruleRef: rule.key ? ruleRef(rule) : '', ms: r.ms };
}
