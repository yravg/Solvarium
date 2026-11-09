// The jobs of offPage.js: each one is the function the page itself calls under 2,000 activities, with the engine module bound here.
import * as E from '../../engine/engine.js';
import { airlChecks, spiderChecks } from './levelResults.js';
import { placeOrder } from '../../alerts/metrics.js';
import { contextOf, computeCandidate } from '../../alerts/recommend.js';
import { recoveryByOptimiser } from '../../analysis/forensics/recovery.js';
import { optimiseScenario } from './optRun.js';
import { generateStrategies } from './generate.js';
import { scoreAlert, createAlert, answerAlert, changeSpec } from '../../alerts/store.js';
import { runBench, determinism } from './perfMonitor.js';
import { reviewModel } from './floatReview.js';
import { levelWithOptions } from './engineOptions.js';
import { spiderParityRsc } from '../../analysis/parity/spiderParity.js';
import { trendSelfTests } from '../../analysis/forensics/selftest.js';

const ALERT = { scoreAlert, createAlert, answerAlert, changeSpec }; // the store functions that score (two levellings each)

export const JOBS = {
  airlChecks: (project, order, plan, cpmCrit) => airlChecks(E, project, order, plan, cpmCrit),
  spiderChecks,
  place: (project, order) => placeOrder(E, project, order), // alerts/overlay.js overlayAsync (that module also draws: it stays out of the worker)
  // ponytail: the context (baseline and do-nothing, two levellings) is made again for every candidate; one job for the whole portfolio if that shows
  candidate: (live, spec, cand, o) => computeCandidate(contextOf(E, live, spec), cand, o),
  recovery: recoveryByOptimiser,
  optimise: optimiseScenario, // optAsync.js (F80 Optimise)
  generate: generateStrategies, // generateAsync.js (chat "generate N strategies", GEN-015)
  alert: (name, live, ...args) => ALERT[name](E, live, ...args), // F76Window
  dragTable: (project, o) => E.computeDragTable(project, o), // state/schedule.js dragTable (Drag Lab): one pass per activity
  review: reviewModel, // F06Window (FEAT-27): the float review with Spider drag, one CPM per activity
  levelPlan: (project, order) => levelWithOptions(E, project, order), // scenarioPlan.planFor (F80 + chat what-ifs): a scenario's AIRL plan, the call of app.levelPlan
  parityRsc: (project, o) => spiderParityRsc(project, o), // state/spider.js spiderParityVals: the levelled trial of the parity card (up to twelve RSC runs)
  bench: (id) => runBench(E, id), // F25Window: a benchmark of 2,000 activities or more (its clock is the worker's)
  determinism: (project, o) => determinism(E, project, o), // F25Window: the day-grid rows; the Spider row is levelled in Spider workers
  selfTests: () => [...E.runSelfTests(), ...trendSelfTests()], // state/schedule.js first load: about 1 s of engine runs, the page stays free (F44 / F41 read the rows)
};

/** the message handler of the worker files: { name, args } -> { res } | { error } */
export const serve = (post) => (m) => { try { post({ res: JOBS[m.name](...m.args) }); } catch (e) { post({ error: String((e && e.message) || e) }); } };
