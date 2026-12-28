// The iteration limits of a Monte Carlo run (mcPool.js re-exports them). Their own module so the F66 setup reader (workspace/logic/mcInputs.js)
// does not pull the simulation (mc.js) into the entry chunk (bundle plan step 5).
export const DEFAULT_ITERATIONS = 10000;
export const MIN_ITERATIONS = 100;
export const MAX_ITERATIONS = 100000;
export const LOW_ITERATIONS = 10000;
export const SLOW_RUN_SECONDS = 30;
export const clampIterations = (v: number | string): number =>
  Math.max(MIN_ITERATIONS, Math.min(MAX_ITERATIONS, Math.round(+v) || 0));
