// In-app versions of two test gates, for the Readiness and Solvers pages (CHS-448, 449): the Skills check (every task preset parses on the
// demo, as test:agent-sessions asserts) and the Solvers check (j30 reaches its optimum 43 with seed 12, and the stored j12051_2 order
// replays to 227 d, as test:engine asserts). The engine is used read-only; results are kept with their time in localStorage.
import * as E from '../../engine/engine.js';
import { PRESETS } from '../../agent/presets.js';
import { fillSkill, parses } from '../../agent/skillEval.js';
import { bestEffort } from '../../util/safe.js';

export const SOLVER_CHECK_KEY = 'airl.quality.solvercheck.v1';

/** → { ok: n parsing, total: 14, bad: [preset ids] } */
export function skillsCheck() {
  const p = E.buildConstruction();
  const bad = PRESETS.filter(x => !parses(p, fillSkill(x.text, p, {}))).map(x => x.id);
  return { ok: PRESETS.length - bad.length, total: PRESETS.length, bad };
}

/** → { j30, replay (null when the bundled file is not reachable), ms, at } */
export async function solverCheck({ fetchImpl = globalThis.fetch, clock = () => Date.now() } = {}) {
  const t0 = clock();
  const o = E.createOptimizer(E.buildJ30(), { objective: 'time', seed: 12, iters: 20000 });
  while (o.iter < o.total) o.step();
  const j30 = o.best.res.makespan;
  let replay = null;
  try {
    const [sm, bo] = await Promise.all([fetchImpl('/uploads/j12051_2.sm').then(r => (r.ok ? r.text() : null)), fetchImpl('/best-order-227.json').then(r => (r.ok ? r.json() : null))]);
    if (sm && bo && Array.isArray(bo.order)) replay = E.airl(E.buildFromSMText(sm, 'j12051_2.sm'), bo.order).makespan;
  } catch { replay = null; }
  return { j30, replay, ms: Math.max(0, clock() - t0), at: Date.now() };
}
export const readSolverCheck = (storage) => { try { return JSON.parse(storage.getItem(SOLVER_CHECK_KEY)) || null; } catch { return null; } };
export const writeSolverCheck = (storage, v) => { try { storage.setItem(SOLVER_CHECK_KEY, JSON.stringify(v)); } catch (e) { bestEffort('blocked storage: shown, not kept')(e); } };
