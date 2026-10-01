// The message handler behind mc.worker.js (kept apart so node tests can drive it from a worker_threads wrapper).
// Messages in:
//   { type:'init', project, cfg, opts }   prepare the run once; reply { type:'ready', meta, plainMeta, withPlain } or { type:'error' }
//   { type:'job', b, variant }            run block b ('main' | 'plain'); reply { type:'block', b, variant, partial }
//   { type:'stop' }                       end the running job at the iteration it has reached (its partial comes back)
//   { project, cfg, opts }                the whole run in this one worker (Risk benchmark timing): progress / done / error
// A job runs in ~40 ms slices (at least one iteration per slice) so a stop is heard between them.
import { createRunner, simulateSteps } from './mc.js';
import { partialBuffers } from './mc.js';

const SLICE_MS = 40;

export function makeWorkerHandler(post) {
  let runner = null, stop = false, job = null;
  const fail = (err) => post({ type: 'error', error: String((err && err.message) || err) });

  const pump = () => {
    try {
      const t0 = Date.now();
      let r = job.g.next();
      while (!r.done && !stop && Date.now() - t0 < SLICE_MS) r = job.g.next();
      if (!r.done && stop) r = job.g.next('stop');
      if (!r.done) { setTimeout(pump, 0); return; }
      const partial = r.value, { b, variant } = job;
      job = null;
      post({ type: 'block', b, variant, partial }, partialBuffers(partial));
    } catch (err) { fail(err); }
  };

  const whole = (msg) => { // legacy: one worker runs everything, as before the pool
    let g;
    try { g = simulateSteps(msg.project, msg.cfg, { ...msg.opts, onProgress: (done, total) => post({ type: 'progress', done, total }) }); } catch (err) { fail(err); return; }
    const slice = () => {
      try {
        const t0 = Date.now();
        let r = g.next();
        while (!r.done && Date.now() - t0 < 50) r = g.next(stop ? 'stop' : undefined);
        if (!r.done && stop) r = g.next('stop');
        if (!r.done) { setTimeout(slice, 0); return; }
        const result = r.value;
        post(result.ok === false ? { type: 'error', error: result.error } : { type: 'done', result });
      } catch (err) { fail(err); }
    };
    slice();
  };

  return function onMessage(msg) {
    if (!msg) return;
    if (msg.type === 'stop') { stop = true; return; }
    if (msg.type === 'init') {
      stop = false;
      try {
        runner = createRunner(msg.project, msg.cfg, msg.opts || {});
        if (!runner.ok) { post({ type: 'error', error: runner.error || 'cannot simulate' }); return; }
        post({ type: 'ready', meta: runner.meta, plainMeta: runner.plainMeta, withPlain: runner.withPlain });
      } catch (err) { fail(err); }
      return;
    }
    if (msg.type === 'job') {
      try { job = { b: msg.b, variant: msg.variant, g: runner.job(msg.b, msg.variant) }; } catch (err) { fail(err); return; }
      pump();
      return;
    }
    if (msg.project) { stop = false; whole(msg); }
  };
}
