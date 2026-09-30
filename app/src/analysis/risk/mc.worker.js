// Monte Carlo in a Web Worker (F24, T-45-07). Message in: { project, cfg, opts } to start, { type: 'stop' } to cancel.
// Messages out: { type: 'progress', done, total } while running, then { type: 'done', result } or { type: 'error', error }.
// The run advances in ~50 ms slices (simulateSteps), so a stop is heard between slices and the partial
// result comes back labelled result.cancelled = { at, of }.
import { simulateSteps } from './mc.js';

let stop = false;
self.onmessage = (e) => {
  if (e.data && e.data.type === 'stop') { stop = true; return; }
  const { project, cfg, opts } = e.data;
  stop = false;
  let g;
  const fail = (err) => self.postMessage({ type: 'error', error: String((err && err.message) || err) });
  try { g = simulateSteps(project, cfg, { ...opts, onProgress: (done, total) => self.postMessage({ type: 'progress', done, total }) }); } catch (err) { fail(err); return; }
  const slice = () => {
    try {
      const t0 = Date.now();
      let r = g.next();
      while (!r.done && Date.now() - t0 < 50) r = g.next(stop ? 'stop' : undefined);
      if (!r.done && stop) r = g.next('stop');
      if (!r.done) { setTimeout(slice, 0); return; }
      const result = r.value;
      self.postMessage(result.ok === false ? { type: 'error', error: result.error } : { type: 'done', result });
    } catch (err) { fail(err); }
  };
  slice();
};
