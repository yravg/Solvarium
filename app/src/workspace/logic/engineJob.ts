// One engine job, the same code on the page, in a Web Worker and on the API server (ENG-012):
//   runEngineJob({ op: 'cpm' | 'level', project, order?, rule?, opts? })   what E.solveCPM / E.airl return; 'level' leaves room for
//                      resource-loaded level of effort (loeLoading.js levelAroundLOE: plain airl when the project has none)
//   engineAsync(job)   the job in engineJob.worker.js; on the page when no worker can start or the project cannot be posted
//   runSearch(job, post, ctl) / searchAsync(app, opt, opts)   the ordering search of Optimize off the page (NFR-003), below
//   serve(post)        the message handler of the worker files
//   wire(result)       the result as plain JSON (Sets and typed arrays as arrays): the answer of POST /api/orgs/:org/engine/run (server/engine.mjs)
import * as E from '../../engine/engine.js';
import { createSolver } from '../../engine/arcl.ts';
import { loeHold, reserveLOE } from './loeLoading.ts';
import { levelWithOptions, engineOptionsOn } from './engineOptions.js';
import { engineApi } from '../../engine/engineApi.js';
import { hasResourceDemand, shortCircuitZeroDemand } from '../../engine/resourceDemand.ts';
import { parseXER } from '../../io/xer.js';
import { evaluateGlobalChange } from '../../analysis/globalChange/globalChange.ts';

export interface EngineJobControl {
  stop?: boolean;
  pause?: boolean;
}

export interface EngineAsyncOptions {
  signal?: AbortSignal;
  onProgress?: (progress: any) => void;
}

export function runEngineJob(job: any): any {
  if (!job || !job.op) throw new Error('The job needs an op.');
  if (job.op === 'parseXer') return parseXER(job.text);
  if (job.op === 'globalChange') return evaluateGlobalChange(job.project, job.spec, job.ctx || {});
  if (job.op === 'baselineDiff') return engineApi.baselineDiff(job.baseline, job.current, job.options || {}, () => ({ ok: false, error: 'wasm unavailable', rows: [], counts: { added: 0, modified: 0, deleted: 0, selected: 0 } }));
  if (job.op === 'dcma14') return engineApi.dcma14(job.input, () => ({ rows: [], counts: { pass: 0, warn: 0, fail: 0, 'n/c': 0, info: 0 }, denomNote: '' }));
  if (job.op === 'p6Cpm') return engineApi.p6Cpm(job.net, job.over || null, () => ({ ok: false, error: 'wasm p6Cpm unavailable' }));
  if (job.op === 'p6Level') return engineApi.p6Level(job.input, () => ({ ok: false, error: 'wasm p6Level unavailable' }));
  if (job.op === 'solveAuto' || job.op === 'rcpspAuto') return engineApi.solveAuto(job.project, job.opts || {});
  const p = job.project;
  if (!p || !Array.isArray(p.activities)) throw new Error('The job needs a project.');
  if (job.op === 'cpm') return engineApi.cpm(p, job.opts || {});
  if (job.op === 'level') return levelWithOptions(E, p, job.order || E.makeOrder(p, job.rule || 'LST'), job.opts || {});
  throw new Error('Unknown engine job: ' + job.op);
}

export const wire = (res: any): any => JSON.parse(JSON.stringify(res, (_k, v) => (v instanceof Set ? [...v] : ArrayBuffer.isView(v) ? Array.from(v as unknown as ArrayLike<number>) : v)));

const browserWorker = (): Worker | null => { try { return typeof Worker === 'undefined' ? null : new Worker(new URL('./engineJob.worker.js', import.meta.url), { type: 'module' }); } catch { return null; } };
export const engineAsync = (job: any, spawn: () => any = browserWorker, { signal, onProgress }: EngineAsyncOptions = {}): Promise<any> => new Promise((resolve, reject) => {
  const payload = { wasm: engineApi.enabled(), ...job };
  const w = spawn(), local = () => { try { resolve(runEngineJob(payload)); } catch (e) { reject(e); } };
  if (signal && signal.aborted) return reject(new Error('Job cancelled'));
  if (!w) return local();
  const cleanup = () => { if (signal) signal.removeEventListener('abort', onAbort); };
  const onAbort = () => { cleanup(); w.terminate(); reject(new Error('Job cancelled')); };
  if (signal) signal.addEventListener('abort', onAbort, { once: true });
  w.onmessage = (e: MessageEvent) => {
    if (e.data && e.data.progress !== undefined) { if (onProgress) onProgress(e.data.progress); return; }
    cleanup(); w.terminate();
    if (e.data.error) reject(new Error(e.data.error)); else resolve(e.data.res);
  };
  w.onerror = () => { cleanup(); w.terminate(); local(); };
  try { w.postMessage(payload); } catch { cleanup(); w.terminate(); local(); } // a project that cannot be cloned runs here
});

// ---- Optimize off the page (NFR-003): the search of state/schedule.js runOptimize, in the worker from 2,000 activities ----
const pause = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));
const light = ({ curOrder: _curOrder, ...e }: Record<string, any>): Record<string, any> => e; // a step event without the order of N ids

/** job = { project, opts } (opts of E.createOptimizer; a domain dataset runs ARCL.createSolver, as on the page). post({ total }) once the optimizer stands, post({ step }) for every new best and about
 *  every 50 ms, post({ done: { order, res, iter } }) at the end: the best order and its plan (room left for loaded level of effort, as completeSearch
 *  makes it on the page). ctl.stop ends the search with the best so far, ctl.pause holds it. */
export async function runSearch(job: any, post: (msg: any) => void, ctl: EngineJobControl = {}): Promise<void> {
  const p = job.project, room = reserveLOE(p, loeHold(p, E.solveCPM(p))).project;
  if (!p.domain && !hasResourceDemand(room)) {
    const opt: any = shortCircuitZeroDemand(room, job.opts), order = opt.best.order.slice();
    post({ total: 1 });
    post({ done: { order, res: room === p && !engineOptionsOn(p) ? opt.best.res : levelWithOptions(E, p, order, { keepOrder: true }), iter: 1, zeroDemand: true } });
    return;
  }
  (engineApi as any).flag ??= !!job.wasm; // the worker has no URL flag or localStorage: the page passes its choice, an opt-out included (RS-WASM.2 / .3)
  if (engineApi.flag) await engineApi.load();
  const opt: any = p.domain ? createSolver(room, job.opts) : engineApi.createOptimizer(room, job.opts), total = opt.total ?? job.opts.iters;
  post({ total });
  while (opt.iter < total && !ctl.stop) {
    if (ctl.pause) { await pause(50); continue; }
    const t1 = Date.now(); let e: any;
    do { e = opt.step(); if (e.isBest) post({ step: light(e) }); } while (opt.iter < total && Date.now() - t1 < 50);
    if (!e.isBest) post({ step: light(e) });
    await pause(0); // a stop or a pause gets in here
  }
  const order = opt.best.order.slice();
  post({ done: { order, res: room === p && !engineOptionsOn(p) ? opt.best.res : levelWithOptions(E, p, order, { keepOrder: true }), iter: opt.iter } });
}

export const serve = (post: (msg: any) => void): ((m: any) => void) => {
  const ctl: EngineJobControl = {}, fail = (err: any) => post({ error: String((err && err.message) || err) });
  return (m: any) => {
    if (m.ctl) Object.assign(ctl, m.ctl);
    else if (m.op === 'search') runSearch(m, post, ctl).catch(fail);
    else {
      const run = async () => {
        if (m.wasm !== undefined) (engineApi as any).flag = !!m.wasm;
        if (engineApi.enabled()) await engineApi.load();
        if (ctl.stop) return fail('Job cancelled');
        post({ progress: { op: m.op, stage: 'running', pct: 0 } });
        const res = runEngineJob(m);
        if (ctl.stop) return fail('Job cancelled');
        post({ progress: { op: m.op, stage: 'done', pct: 100 } });
        post({ res });
      };
      run().catch(fail);
    }
  };
};

/** The page side: `opt` is the stand-in the app holds as _opt ({ remote, iter, cur }); the events fill it and the convergence chart, the last one
 *  hands the best plan to completeSearch. A stand-in the app no longer holds (Undo, another schedule, another run) ends the worker and drops the answer. */
export function searchAsync(app: any, opt: any, opts: any, spawn: () => any = browserWorker): void {
  if (app._opt !== opt) return;
  const job = { op: 'search', project: app.project, opts, wasm: engineApi.enabled() }, ctl: EngineJobControl = {};
  let w = spawn();
  const end = () => { if (w) w.terminate(); else ctl.stop = true; };
  const tell = (c: EngineJobControl) => { if (w) w.postMessage({ ctl: c }); else Object.assign(ctl, c); };
  const on = (m: any) => {
    if (app._opt !== opt) return end();
    if (m.error) { end(); app._opt = null; app.setState({ anim: { ...app.state.anim, phase: 'idle', playing: false } }); app.toastUndo('Optimize failed: ' + m.error); }
    else if (m.total) { app._optTarget = m.total; opt.stop = () => tell({ stop: true }); opt.pause = (v: boolean) => tell({ pause: v }); }
    else if (m.step) {
      const e = m.step;
      opt.iter = e.iter; app._optAccRate = Math.round((e.acceptRate || 0) * 100); app._optBestSpan = e.bestMakespan;
      app.pushConv(e); if (e.accepted || e.isBest) app.pushLog(e);
      app.setState({ convRev: app.state.convRev + 1 });
    } else if (m.done) { end(); opt.iter = m.done.iter; opt.best = m.done; app.completeSearch(); }
  };
  const local = () => { w = null; runSearch(job, on, ctl).catch(err => on({ error: String((err && err.message) || err) })); };
  if (!w) return local();
  w.onmessage = (e: MessageEvent) => on(e.data);
  w.onerror = () => { w.terminate(); local(); };
  try { w.postMessage(job); } catch { w.terminate(); local(); }
}
