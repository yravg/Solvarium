// The iteration limits of a Monte Carlo run (mcPool.js re-exports them). Their own module so the F66 setup reader (workspace/logic/mcInputs.js)
// does not pull the simulation (mc.js) into the entry chunk (bundle plan step 5).
export const DEFAULT_ITERATIONS = 10000, MIN_ITERATIONS = 100, MAX_ITERATIONS = 100000, LOW_ITERATIONS = 10000, SLOW_RUN_SECONDS = 30;
export const clampIterations = v => Math.max(MIN_ITERATIONS, Math.min(MAX_ITERATIONS, Math.round(+v) || 0));
