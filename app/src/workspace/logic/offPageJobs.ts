// The jobs of offPage.js: each one is the function the page itself calls under 2,000 activities, with the engine module bound here.
import * as E from '../../engine/engine.js';
import { airlChecks, spiderChecks } from './levelResults.js';
import { placeOrder } from '../../alerts/metrics.ts';
import { contextOf, computeCandidate } from '../../alerts/recommend.ts';
import { recoveryByOptimiser } from '../../analysis/forensics/recovery.ts';
import { optimiseScenario } from './optRun.js';
import { generateStrategies } from './generate.js';
import { scoreAlert, createAlert, answerAlert, changeSpec } from '../../alerts/store.ts';
import { runBench, determinism } from './perfMonitor.js';
import { reviewModel } from './floatReview.js';
import { levelWithOptions } from './engineOptions.js';
import { spiderParityRsc } from '../../analysis/parity/spiderParity.ts';
import { trendSelfTests } from '../../analysis/forensics/selftest.ts';

type AnyFn = (...args: any[]) => any;

export interface OffPageJobMessage {
  name: OffPageJobName;
  args: unknown[];
}

export type OffPageJobReply = { res: unknown } | { error: string };

const ALERT: Record<string, AnyFn> = { scoreAlert, createAlert, answerAlert, changeSpec }; // the store functions that score (two levellings each)

export const JOBS = {
  airlChecks: (project: any, order: any, plan: any, cpmCrit: any) => airlChecks(E, project, order, plan, cpmCrit),
  spiderChecks: spiderChecks as AnyFn,
  place: (project: any, order: any) => placeOrder(E, project, order), // alerts/overlay.js overlayAsync (that module also draws: it stays out of the worker)
  // ponytail: the context (baseline and do-nothing, two levellings) is made again for every candidate; one job for the whole portfolio if that shows
  candidate: (live: any, spec: any, cand: any, o: any) => computeCandidate(contextOf(E, live, spec), cand, o),
  recovery: recoveryByOptimiser as AnyFn,
  optimise: optimiseScenario as AnyFn, // optAsync.js (F80 Optimise)
  generate: generateStrategies as AnyFn, // generateAsync.js (chat "generate N strategies", GEN-015)
  alert: (name: string, live: any, ...args: any[]) => ALERT[name](E, live, ...args), // F76Window
  dragTable: (project: any, o: any) => E.computeDragTable(project, o), // state/schedule.js dragTable (Drag Lab): one pass per activity
  review: reviewModel as AnyFn, // F06Window (FEAT-27): the float review with Spider drag, one CPM per activity
  levelPlan: (project: any, order: any) => levelWithOptions(E, project, order), // scenarioPlan.planFor (F80 + chat what-ifs): a scenario's AIRL plan, the call of app.levelPlan
  parityRsc: (project: any, o: any) => spiderParityRsc(project, o), // state/spider.js spiderParityVals: the levelled trial of the parity card (up to twelve RSC runs)
  bench: (id: any) => runBench(E, id), // F25Window: a benchmark of 2,000 activities or more (its clock is the worker's)
  determinism: (project: any, o: any) => determinism(E, project, o), // F25Window: the day-grid rows; the Spider row is levelled in Spider workers
  selfTests: () => [...E.runSelfTests(), ...trendSelfTests()], // state/schedule.js first load: about 1 s of engine runs, the page stays free (F44 / F41 read the rows)
};

export type OffPageJobName = keyof typeof JOBS;

/** the message handler of the worker files: { name, args } -> { res } | { error } */
export const serve = (post: (msg: OffPageJobReply) => void) => (m: OffPageJobMessage): void => {
  try {
    const fn = JOBS[m.name] as AnyFn;
    post({ res: fn(...m.args) });
  } catch (e: unknown) {
    post({ error: String((e && typeof e === 'object' && 'message' in e && (e as { message?: unknown }).message) || e) });
  }
};
