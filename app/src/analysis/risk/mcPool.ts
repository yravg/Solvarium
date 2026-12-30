// Monte Carlo runner for the app (WP4, US-MC01): spreads a simulation over a pool of Web Workers, or, where no
// worker can be started (the single-file build on file://), runs it on the page in time slices that yield to the UI.
//
//   const run: any = startSimulation({ project, cfg, opts }, { onProgress(done, total), onDone(result), onError(msg) });
//   run.cancel();   // keeps the iterations done so far (result.cancelled = { at, of }); run.mode 'workers' | 'inline'
//
// The run is cut into blocks of BLOCK iterations (mc.js). Block b draws from its own seeded stream, workers pull the
// next block when free, and the partials are merged in block order, so the result is identical for any worker count
// and identical to simulate() in one process. A cancelled run keeps the longest contiguous run of finished blocks
// plus the partial block that follows it: the first n iterations of the full run, never a gap.
import { Aggregator, BLOCK, finalize, simulateSteps } from './mc.js';

/** Workers to start: one per core, at most 8 (more only add startup cost: each prepares its own copy of the network). */
export function defaultWorkers() {
  const hc: any = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 4;
  return Math.max(1, Math.min(8, hc));
}

// ---------------------------------------------------------------- iteration counts (US-MC01)
// Default 10,000, settable from 100 to 100,000. Below LOW_ITERATIONS the P-values and tornado ranks still move between
// runs. A run is "slow" past SLOW_RUN_SECONDS; the estimate is 0.45 µs per activity per iteration per core (typed CPM
// kernel + hour pass: 5,000 activities cost 2.1 ms per iteration on one core), divided by the workers; with no worker
// the page itself is one core.
import { LOW_ITERATIONS, SLOW_RUN_SECONDS } from './mcLimits.ts';
export { DEFAULT_ITERATIONS, MIN_ITERATIONS, MAX_ITERATIONS, LOW_ITERATIONS, SLOW_RUN_SECONDS, clampIterations } from './mcLimits.ts'; // the light constants, also read by workspace/logic/mcInputs.js
export const RUN_US_PER_ACT_ITER: any = 0.45;
export const workersAvailable: any = () => (typeof Worker === 'undefined' ? 1 : defaultWorkers());
export const estimateSeconds: any = (acts: any, iterations: any, workers = workersAvailable()) => (acts * iterations * RUN_US_PER_ACT_ITER * 1e-6) / Math.max(1, workers);
// → { low, slow, secondsNow, seconds10k }: low = fewer than LOW_ITERATIONS; slow = this run is estimated past
// SLOW_RUN_SECONDS; seconds10k = what the default count would take (shown with the low warning when that is itself slow).
export function iterationAdvice(acts: any = undefined, iterations: any = undefined, workers: any = workersAvailable()) {
  const secondsNow: any = estimateSeconds(acts, iterations, workers), seconds10k = estimateSeconds(acts, LOW_ITERATIONS, workers);
  return { low: iterations < LOW_ITERATIONS, slow: secondsNow >= SLOW_RUN_SECONDS, secondsNow, seconds10k };
}

// The browser worker. The pattern `new Worker(new URL(...), { type: 'module' })` is what Vite bundles.
function browserWorker() {
  try { return typeof Worker === 'undefined' ? null : new Worker(new URL('./mc.worker.ts', import.meta.url), { type: 'module' }); } catch { return null; }
}

const noFn: any = (opts: any = undefined) => { const o: any = { ...(opts || {}) }; delete o.onProgress; return o; };

export function startSimulation(payload: any = undefined, hooks: any = {}, o: any = {}) {
  const spawn: any = o.spawn || browserWorker, want = Math.max(1, o.workers || defaultWorkers());
  const N: any = Math.max(1, (payload.opts && payload.opts.iterations) | 0 || 1000), nBlocks = Math.ceil(N / BLOCK), W = Math.min(want, nBlocks);
  const first: any = spawn(); // a single worker still keeps the page free
  if (!first) return runInline(payload, hooks);
  return runPool(payload, hooks, first, spawn, W, N, nBlocks);
}

function runPool(payload: any = undefined, hooks: any = undefined, first: any = undefined, spawn: any = undefined, W: any = undefined, N: any = undefined, nBlocks: any = undefined) {
  const t0: any = Date.now(), workers = [first];
  for (let k: any = 1; k < W; k++) { const w: any = spawn(); if (!w) break; workers.push(w); }
  const state: any = { meta: null, plainMeta: null, withPlain: false, agg: null, plainAgg: null, phase: 'main', next: 0, nextPlain: 0, stopping: false, finished: false };
  const parts: any = { main: new Map(), plain: new Map() }; // finished partials waiting for their turn, by variant
  let doneIters: any = 0, ready = 0;
  const post: any = noFn(payload.opts);
  const kill = () => {
    for (const worker of workers) { try { worker.terminate(); } catch { /* gone */ } }
    parts.main.clear();
    parts.plain.clear();
  };
  let inner: any = null; // the page itself, when the workers cannot start (a file:// page loads no worker script)
  const fail: any = (error: any = undefined) => {
    if (state.finished) return;
    state.finished = true; kill();
    if (!ready && !state.meta && !inner) { inner = runInline(payload, hooks); handle.mode = 'inline'; handle.workers = 0; return; }
    if (hooks.onError) hooks.onError(error);
  };
  const busy: any = () => workers.filter(w => w.busy).length;

  const finish: any = (cancelled: any = undefined) => {
    if (state.finished) return;
    state.finished = true; kill();
    if (!state.agg || !state.agg.n) { if (hooks.onDone) hooks.onDone({ ok: false, cancelled: true, error: 'cancelled before the first iteration' }); return; }
    const full: any = state.agg.n === N;
    const plain: any = state.plainAgg && !cancelled && full && state.plainAgg.n === N ? Array.from(state.plainAgg.finish[0]) : null;
    const result: any = finalize(state.meta, state.agg, plain);
    result.runInfo = { mode: 'workers', workers: workers.length, ms: Date.now() - t0 };
    if (hooks.onDone) hooks.onDone(result);
  };

  // merge what is finished, in block order; a partial block ends the contiguous prefix
  const drain: any = (variant: any = undefined) => {
    const agg: any = variant === 'plain' ? state.plainAgg : state.agg, map = parts[variant];
    let stopAt: any = false;
    for (;;) {
      const b: any = agg.n / BLOCK;
      if (!Number.isInteger(b) || !map.has(b)) break;
      const p: any = map.get(b); map.delete(b);
      agg.add(p);
      if (agg.converged) break; // stop rule: later blocks are not merged
      if (p.n < Math.min(BLOCK, N - p.from)) { stopAt = true; break; }
    }
    return stopAt;
  };

  const dispatchIdle = () => {
    if (state.finished || state.stopping) return;
    const variant = state.phase;
    const next = variant === 'plain' ? 'nextPlain' : 'next';
    const aggregated = variant === 'plain' ? state.plainAgg.n : state.agg.n;
    // Leave room for a second wave without queueing every later block behind one slow worker.
    const limit = Math.min(nBlocks, Math.floor(aggregated / BLOCK) + workers.length * 2);
    for (const worker of workers) {
      if (state[next] >= limit) break;
      if (worker.busy) continue;
      worker.busy = true;
      worker.postMessage({ type: 'job', b: state[next]++, variant });
    }
    if (state[next] === nBlocks && !busy()) afterPhase();
  };

  const afterPhase: any = () => {
    if (state.phase === 'main') {
      drain('main');
      if (state.agg.n < N) return fail('blocks missing');
      if (state.withPlain) { state.phase = 'plain'; state.plainAgg = new Aggregator(state.plainMeta); dispatchIdle(); return; }
      finish(false);
    } else { drain('plain'); finish(false); }
  };

  const onStopped: any = () => { // every busy worker has handed back what it had
    if (busy()) return;
    drain('main');
    finish(true);
  };

  workers.forEach((w: any = undefined, k: any = undefined) => {
    w.busy = true; // initialising
    w.onmessage = (e: any = undefined) => {
      const m: any = e.data;
      if (state.finished) return;
      if (m.type === 'error') return fail(m.error);
      if (m.type === 'ready') {
        w.busy = false; ready++;
        if (!state.meta) { state.meta = m.meta; state.plainMeta = m.plainMeta; state.withPlain = m.withPlain; state.agg = new Aggregator(m.meta); }
        if (state.stopping) { if (!busy()) onStopped(); return; }
        dispatchIdle();
        return;
      }
      if (m.type === 'block') {
        w.busy = false;
        const partial: any = m.partial;
        parts[m.variant].set(partial.b, partial);
        if (m.variant === 'main') {
          doneIters += partial.n;
          if (hooks.onProgress) hooks.onProgress(Math.min(doneIters, N), N);
          if (!state.stopping) drain('main');
          if (state.agg.converged) return finish(false); // QSR-002: converged before the cap, the workers are dropped
        } else if (!state.stopping) drain('plain');
        if (state.stopping) { if (!busy()) onStopped(); return; }
        dispatchIdle();
      }
    };
    w.onerror = (e: any = undefined) => fail((e && e.message) || 'worker failed');
    w.postMessage({ type: 'init', project: payload.project, cfg: payload.cfg, opts: post });
  });

  const handle: any = {
    mode: 'workers', workers: workers.length,
    abort() { if (inner) return inner.abort(); state.finished = true; kill(); }, // drop the run: nothing is reported
    cancel() {
      if (inner) return inner.cancel();
      if (state.finished || state.stopping) return;
      state.stopping = true;
      for (const w of workers) if (w.busy) w.postMessage({ type: 'stop' });
      if (!busy()) onStopped();
      // a worker that never answers must not hold the page: take what has come back after a few seconds
      const t: any = setTimeout(() => { if (!state.finished) { drain('main'); finish(true); } }, 5000);
      if (t && t.unref) t.unref();
    },
  };
  return handle;
}

// ---------------------------------------------------------------- the page itself (no worker available)
const tick: any = (fn: any = undefined) => {
  if (typeof MessageChannel !== 'undefined') { const c: any = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); fn(); }; c.port2.postMessage(0); } else setTimeout(fn, 0);
};

function runInline(payload: any = undefined, hooks: any = undefined) {
  const t0: any = Date.now(), N = Math.max(1, (payload.opts && payload.opts.iterations) | 0 || 1000);
  let stop: any = false, finished = false, lastP = 0;
  let g;
  try { g = simulateSteps(payload.project, payload.cfg, { ...noFn(payload.opts) }); } catch (err: any) { setTimeout(() => hooks.onError && hooks.onError(String((err && err.message) || err)), 0); return { mode: 'inline', workers: 0, abort() {}, cancel() {} }; }
  const slice: any = () => {
    if (finished) return;
    try {
      const s0: any = Date.now();
      let r: any = g.next(), at = 0;
      while (!r.done && Date.now() - s0 < 30) { at = r.value; r = g.next(stop ? 'stop' : undefined); }
      if (!r.done && stop) r = g.next('stop');
      if (!r.done) {
        const now: any = Date.now();
        if (hooks.onProgress && now - lastP > 100) { lastP = now; hooks.onProgress(Math.min(r.value || at, N), N); }
        tick(slice); return;
      }
      finished = true;
      const result: any = r.value;
      if (result.ok === false) { if (hooks.onError) hooks.onError(result.error); return; }
      result.runInfo = { mode: 'inline', workers: 0, ms: Date.now() - t0 };
      if (hooks.onDone) hooks.onDone(result);
    } catch (err: any) { finished = true; if (hooks.onError) hooks.onError(String((err && err.message) || err)); }
  };
  tick(slice);
  return { mode: 'inline', workers: 0, abort() { finished = true; }, cancel() { stop = true; } };
}
