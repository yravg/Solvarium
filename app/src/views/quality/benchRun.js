// The Accuracy benchmark runs behind the CH22 page: the rule parser on the core, broad and real-world sets of the Riverside Depot demo
// (scored as scripts/lib-ska-sets.mjs scores them), and a connected model alone and through the chat pipeline (as state/agent.js agentBench:
// one call per case; alone = the model's tool args through normalizeArgs and resolveEditIntent with no wording; pipeline = with the wording,
// falling back to the rules when the model gives no tool call). Scoring only: nothing is applied.
import * as E from '../../engine/engine.js';
import * as Agent from '../../agent/agent.js';
import { EVAL_CASES, rulesAnswer, runEval, scoreCase } from '../../agent/evalset.js';
import { BROAD_CASES, runBroad, broadRulesAnswer, isGenerative } from '../../agent/evalset.broad.js';
import { REALWORLD_CASES, caseQuestion } from '../../agent/evalset.realworld.js';
import { buildGrounding, normalizeArgs, providerFor, readModelConfig } from '../../agent/models.js';

export const SIZES = { core: EVAL_CASES.length, broad: BROAD_CASES.length, realworld: REALWORLD_CASES.length };
const setsOf = (sets) => (sets.includes('all') ? ['core', 'broad', 'realworld'] : sets);
const edit = (r) => (r && r.ok ? { kind: r.kind, value: r.value, ids: [...new Set(r.proposal.edits.map(e => e.activityId))] } : null);

/** Real-world set: { pass, total, pending, rows, families } with a pending case counted as pass once the rules answer it (ratchet rule). */
async function runReal(solve) {
  const rows = [], families = {};
  for (const c of REALWORLD_CASES) {
    const q = caseQuestion(c);
    let got = null, err = '';
    try { got = await solve(q); } catch (e) { err = e.message; }
    const s = err ? { pass: false, why: err } : scoreCase(c, got);
    const promoted = !!(c.pending && got && got.ids && got.ids.length && s.pass);
    const row = { q, family: c.family, kind: c.kind, pass: c.pending ? promoted : s.pass, why: c.pending && !promoted ? c.pending : s.why, got, pending: !!c.pending && !promoted };
    rows.push(row);
    const f = families[c.family] || (families[c.family] = { pass: 0, total: 0, pending: 0 });
    if (row.pending) f.pending++; else { f.total++; if (row.pass) f.pass++; }
  }
  const pass = rows.filter(r => r.pass).length, pending = rows.filter(r => r.pending).length;
  return { pass, total: rows.length - pending, pendingCount: pending, rows, families };
}

/**
 * One benchmark run. model: null (rules only) or a provider id; api.app gives the model store. clock in ms.
 * → { core, broad?, realworld?, alone?, pipeline?, rows: [{ q, family, kind, pass, why, got, pending, set }], families, ms }
 */
export async function runBenchmark({ api, sets = ['core'], model = null, clock = () => Date.now() }) {
  const p = E.buildConstruction(), ids = setsOf(sets), t0 = clock();
  let ask = null;
  if (model) {
    const app = api && api.app;
    if (!app || !app.modelStore) throw new Error('no-model-store');
    const cfg = (app.state && app.state.agent && app.state.agent.model) || readModelConfig({ getItem: () => null });
    const prov = providerFor(cfg, model), cpm = E.solveCPM(p), replies = {};
    ask = async (q) => {
      if (!(q in replies)) {
        const g = buildGrounding({ project: p, message: q, projectCode: 'CONSTRUCTION', cpm });
        replies[q] = await app.modelStore.chat(prov.id, prov.model, g.system, [{ role: 'user', content: q }]);
      }
      return replies[q];
    };
  }
  const pipe = async (q) => { const out = await ask(q); if (!out.toolArgs) return rulesAnswer(p, q); const n = normalizeArgs(p, out.toolArgs, q); return edit(Agent.resolveEditIntent(p, q, n.filter, n)); };
  const out = { rows: [], families: {} };
  const tag = (set, rows) => rows.map(r => ({ ...r, set, family: r.family || set }));
  out.core = await runEval(q => rulesAnswer(p, q));
  out.rows.push(...tag('core', out.core.rows));
  if (model) {
    out.alone = await runEval(async q => { const o = await ask(q); if (!o.toolArgs) return null; const n = normalizeArgs(p, o.toolArgs, ''); return edit(Agent.resolveEditIntent(p, '', n.filter, n)); });
    out.pipeline = await runEval(pipe);
  }
  if (ids.includes('broad')) {
    out.broad = await runBroad(c => broadRulesAnswer(p, c));
    out.rows.push(...tag('broad', out.broad.rows));
    Object.assign(out.families, out.broad.families);
    if (model) out.broadPipeline = await runBroad(async c => (isGenerative(c) ? broadRulesAnswer(p, c) : pipe(c.q))); // the pipeline resolves edits; a what-if stays on the rules
  }
  if (ids.includes('realworld')) {
    out.realworld = await runReal(q => rulesAnswer(p, q));
    out.rows.push(...tag('realworld', out.realworld.rows));
    for (const [k, v] of Object.entries(out.realworld.families)) out.families['rw:' + k] = v;
    if (model) out.realPipeline = await runReal(pipe);
  }
  out.ms = Math.max(0, clock() - t0);
  return out;
}

/** The eval-file case behind a row (CHS-412): its expected kind, value, ids or intent. */
export function caseOf(row) {
  const list = row.set === 'core' ? EVAL_CASES : row.set === 'broad' ? BROAD_CASES : REALWORLD_CASES;
  return list.find(c => (c.q || caseQuestion(c)) === row.q) || null;
}
