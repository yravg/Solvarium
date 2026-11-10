// autoresearch/prepare.mjs — FIXED. Not edited by the experiment agent.
// Loads the eval sets, evaluates the agent's real code (src/agent/*.js, which read the tunables in
// train.mjs) and returns one record: { score, passed, total, perCase[], parts, families, fp }.
//
//   node autoresearch/prepare.mjs [--mode rules|model|both] [--json]
//   import { evaluate } from './prepare.mjs'; await evaluate({ mode: 'rules' })
//
// Budget: AR_BUDGET_S (default 120) seconds of wall clock for the whole evaluation; cases not reached
// in time count as failed, so a slow change can never score higher than a fast one. Seed: AR_SEED
// (default 1) orders the cases; the rules are deterministic, the seed exists so a model run can be
// replayed in the same order. Each evaluation must run in a FRESH process (loop.mjs spawns one):
// ES modules cache train.mjs, so an edited file is only seen by a new node.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import * as E from '../src/engine/engine.js';
import { EVAL_CASES, runEval, rulesAnswer, scoreCase } from '../src/agent/evalset.js';
import { BROAD_CASES, runBroad, broadRulesAnswer, isGenerative } from '../src/agent/evalset.broad.js';
import { CLARIFY_KIND } from '../src/agent/intents.js';
import * as Agent from '../src/agent/agent.js';
import { buildGrounding, normalizeArgs, providerFor, callModel } from '../src/agent/models.js';
import { split as splitSides } from '../scripts/lib-holdout.mjs';

export const BUDGET_S = Number(process.env.AR_BUDGET_S) > 0 ? Number(process.env.AR_BUDGET_S) : 120;
export const SEED = Number.isFinite(Number(process.env.AR_SEED)) ? Number(process.env.AR_SEED) : 1;
// Which side of the frozen split is scored: the holdout (default, the side every apply is gated on); AR_SIDE=train scores the training side.
export const SIDE = process.env.AR_SIDE === 'train' ? 'train' : 'holdout';
const sideOf = (cases) => splitSides(cases)[SIDE];
const here = fileURLToPath(new URL('.', import.meta.url));

// seeded shuffle (mulberry32): same seed → same case order
function order(list, seed) {
  let a = seed >>> 0; const rnd = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out = list.map((c, i) => ({ c, k: rnd(), i })).sort((x, y) => x.k - y.k || x.i - y.i).map(x => x.c);
  return out;
}

/** The connected provider for headless model runs: AR_MODEL_SETUP (default app/model-setup.local.json), AR_PROVIDER overrides cfg.providerId. */
export function modelProvider() {
  const file = process.env.AR_MODEL_SETUP || new URL('../model-setup.local.json', import.meta.url);
  if (!existsSync(file)) return { provider: null, why: 'no model-setup.local.json (connect a provider on the Models tab of the dev server first)' };
  let cfg; try { cfg = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { return { provider: null, why: 'model-setup.local.json unreadable: ' + e.message }; }
  const id = process.env.AR_PROVIDER || cfg.providerId;
  const p = providerFor(cfg, id);
  if (p.kind === 'claude-cli') return { provider: p, cli: true, why: '' }; // the Claude Code sign-in of this computer (app/claudeCli.mjs)
  if (p.needsKey && !p.apiKey) return { provider: null, why: `${p.name} has no API key in model-setup.local.json` };
  return { provider: p, cli: false, why: '' };
}

async function askModel(mp, system, q) {
  if (mp.cli) { const { claudeChat } = await import('../claudeCli.mjs'); return claudeChat(mp.provider.model, system, [{ role: 'user', content: q }]); }
  return callModel(mp.provider, system, [{ role: 'user', content: q }]);
}

/**
 * evaluate({ mode }) → {
 *   score, passed, total, fp, perCase: [{ set, family, q, kind, pass, why, pending }],
 *   parts: { rules: {pass,total,pct}, broad: {...}, generative: {pass,total,pct,pending,implemented}, model?: {...}, pipeline?: {...} },
 *   families: { offshore: {pass,total,pending,implemented}, ... }, budget: { s, used, timedOut }, model: { provider, why } }
 * score = rules % + broad % (+ generative % once a generative kind is implemented) (+ model % in model mode).
 * fp = edits proposed where none should be (negative cases) or with the wrong operation / scope: the tie-breaker (lower wins).
 */
export async function evaluate({ mode = 'rules', budgetS = BUDGET_S, seed = SEED } = {}) {
  const t0 = performance.now();
  const deadline = () => performance.now() - t0 > budgetS * 1000;
  let timedOut = false;
  const guard = (fn) => (c) => { if (deadline()) { timedOut = true; throw new Error('budget exhausted'); } return fn(c); };
  const p = E.buildConstruction();
  const cpm = E.solveCPM(p);

  const core = await runEval(guard(q => rulesAnswer(p, q)), order(sideOf(EVAL_CASES), seed));
  const broadCases = order(sideOf(BROAD_CASES).filter(c => !isGenerative(c)), seed), genCases = sideOf(BROAD_CASES).filter(isGenerative);
  const broad = await runBroad(guard(c => broadRulesAnswer(p, c)), broadCases);
  const gen = await runBroad(guard(c => broadRulesAnswer(p, c)), genCases);

  const perCase = [
    ...core.rows.map(r => ({ set: 'core', family: 'core', q: r.q, kind: EVAL_CASES.find(c => c.q === r.q).kind, pass: r.pass, why: r.why, pending: false, got: r.got })),
    ...[...broad.rows, ...gen.rows].map(r => ({ set: 'broad', family: r.family, q: r.q, kind: r.kind, pass: r.pass, why: r.why, pending: r.pending, got: r.got })),
  ];
  // false positives: an edit where a question was due, or an edit with the wrong operation / scope (a wrong edit is worse than a question)
  const fp = perCase.filter(r => !r.pass && !r.pending && r.got && r.got.kind && r.got.kind !== 'unknown' && r.got.kind !== CLARIFY_KIND && (r.got.ids || []).length).length;

  const pct = (x) => (x.total ? Math.round((100 * x.pass) / x.total) : 0);
  const genFam = gen.families.generative || { pass: 0, total: 0, pending: 0, implemented: 0 };
  const parts = {
    rules: { pass: core.pass, total: core.total, pct: core.pct },
    broad: { pass: broad.pass, total: broad.total, pct: pct(broad) },
    generative: { pass: genFam.pass, total: genFam.total, pct: pct(genFam), pending: genFam.pending, implemented: genFam.implemented, cases: genCases.length },
  };
  let score = parts.rules.pct + parts.broad.pct + (genFam.implemented ? parts.generative.pct : 0);
  const families = { ...broad.families, ...gen.families };

  const model = { provider: null, why: '' };
  if (mode === 'model' || mode === 'both') {
    const mp = modelProvider();
    model.provider = mp.provider ? mp.provider.id + '/' + mp.provider.model : null; model.why = mp.why;
    if (mp.provider) {
      const replies = {};
      const ask = async (q) => {
        if (!(q in replies)) { const g = buildGrounding({ project: p, message: q, projectCode: 'CONSTRUCTION', cpm }); replies[q] = await askModel(mp, g.system, q); }
        return replies[q];
      };
      const edit = (r) => (r && r.ok ? { kind: r.kind, value: r.value, ids: [...new Set(r.proposal.edits.map(e => e.activityId))] } : null);
      const cases = order(sideOf(EVAL_CASES), seed);
      try {
        const alone = await runEval(guard(async q => { const out = await ask(q); if (!out.toolArgs) return null; const n = normalizeArgs(p, out.toolArgs, ''); return edit(Agent.resolveEditIntent(p, '', n.filter, n)); }), cases);
        const pipe = await runEval(guard(async q => { const out = await ask(q); if (!out.toolArgs) return rulesAnswer(p, q); const n = normalizeArgs(p, out.toolArgs, q); return edit(Agent.resolveEditIntent(p, q, n.filter, n)); }), cases);
        parts.model = { pass: alone.pass, total: alone.total, pct: alone.pct };
        parts.pipeline = { pass: pipe.pass, total: pipe.total, pct: pipe.pct };
        perCase.push(...alone.rows.map(r => ({ set: 'model', family: 'model', q: r.q, kind: scoreCase ? EVAL_CASES.find(c => c.q === r.q).kind : '', pass: r.pass, why: r.why, pending: false, got: r.got })));
        score += parts.model.pct;
      } catch (e) { model.why = e.message; }
    }
  }
  const scored = perCase.filter(r => !r.pending);
  return {
    score, passed: scored.filter(r => r.pass).length, total: scored.length, fp, perCase, parts, families,
    budget: { s: budgetS, used: Math.round((performance.now() - t0) / 100) / 10, timedOut }, seed, mode,
    model, side: SIDE, counts: { core: sideOf(EVAL_CASES).length, broad: sideOf(BROAD_CASES).length, generative: genCases.length },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const r = await evaluate({ mode: arg('--mode', 'rules') });
  if (process.argv.includes('--json')) { console.log(JSON.stringify(r)); }
  else {
    console.log(`score ${r.score}  rules ${r.parts.rules.pass}/${r.parts.rules.total}  broad ${r.parts.broad.pass}/${r.parts.broad.total}  generative ${r.parts.generative.pass}/${r.parts.generative.total} (${r.parts.generative.pending} pending)` + (r.parts.model ? `  model ${r.parts.model.pass}/${r.parts.model.total}  pipeline ${r.parts.pipeline.pass}/${r.parts.pipeline.total}` : r.mode !== 'rules' ? `  model: ${r.model.why}` : '') + `  fp ${r.fp}  ${r.budget.used}s`);
    for (const [f, v] of Object.entries(r.families)) console.log(`  ${f.padEnd(12)} ${v.pass}/${v.total}${v.pending ? ` (+${v.pending} pending)` : ''}`);
    for (const c of r.perCase.filter(x => !x.pass && !x.pending)) console.log(`  MISS [${c.family}] ${c.q} — ${c.why}`);
  }
}
