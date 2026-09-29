// Monte Carlo in a Web Worker (F24). Message in: { project, cfg, opts }. Messages out:
// { type: 'progress', done, total } while running, then { type: 'done', result } or { type: 'error', error }.
// Cancel = worker.terminate() from the page.
import { simulate } from './mc.js';

self.onmessage = (e) => {
  const { project, cfg, opts } = e.data;
  try {
    const result = simulate(project, cfg, { ...opts, onProgress: (done, total) => self.postMessage({ type: 'progress', done, total }) });
    self.postMessage(result.ok === false ? { type: 'error', error: result.error } : { type: 'done', result });
  } catch (err) {
    self.postMessage({ type: 'error', error: String(err && err.message || err) });
  }
};
