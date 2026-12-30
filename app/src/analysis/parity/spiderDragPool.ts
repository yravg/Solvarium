// RSC drag for the app: one re-levelling per activity (rscDrag), spread over a pool of Web Workers, or, where no worker can be started (the single-file
// build on file://), run on the page in short time slices that yield to the UI (a slice ends after the removal that passes 16 ms; one removal is one levelling, 3 to 30 ms at 200 to 1000 activities). Same numbers either way: every removal is independent, so the Map equals
// runSpiderRscDrag(run) for any worker count (test:spider-app).
//
//   const job: any = startRscDrag(run, { onProgress(done, total), onDone(map), onCancel(done, total), onError(msg) }, { workers, spawn });
//   job.cancel();   // stops at once, nothing is reported as a result (a partial drag would mislead); job.mode 'workers' | 'inline'
//
// `run` = runSpiderLevel(project, ...): it carries the Spider source, the unit and the options the levelling used. Measured (HANDOFF.md): 200 / 500 / 1000
// activities cost 0.7 / 4.4 / 29 s on one thread, so a screen must not run it in one go.
import { networkFromSpider } from './network.ts';
import { readSpiderResourceModel, rscDragPrepare, rscDragOne } from './spiderRsc.ts';
import { dragMap } from './rscDragCore.ts';
import { runSpiderLevel, levelOptions, dragOptionsOf } from './spiderLevel.ts';
export { dragOptionsOf };

export const DRAG_SLICE_MS: any = 16, DRAG_CHUNK = 4;


/** Workers to start: one per core, at most 8 (each rebuilds the net and levels once before it takes a chunk). */
export function defaultDragWorkers() {
  const hc: any = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 4;
  return Math.max(1, Math.min(8, hc));
}

// The browser worker. The pattern `new Worker(new URL(...), { type: 'module' })` is what Vite bundles.
function browserWorker() {
  try { return typeof Worker === 'undefined' ? null : new Worker(new URL('./spiderDrag.worker.ts', import.meta.url), { type: 'module' }); } catch { return null; }
}

/** NFR-003: one RSC levelling (or the best of the dispatch variants) off the page. The worker solves it from the Spider source, the page builds
 *  the run the views keep around its answer: the same run as runSpiderLevel(project, o). Without a worker the page levels it itself.
 *  ponytail: the fallback is one go on the page, not slices: a levelling is one engine call (about 0.1 s at the largest source the app keeps). */
export const levelAsync: any = (project: any = undefined, o: any = {}, spawn: any = browserWorker) => new Promise((resolve: any = undefined) => {
  const local: any = () => resolve(runSpiderLevel(project, o)), w = project && project.spiderSource ? spawn() : null;
  if (!w) return local();
  w.onmessage = (e: any = undefined) => { w.terminate(); resolve(runSpiderLevel(project, { ...o, solved: e.data.out })); };
  w.onerror = () => { w.terminate(); local(); };
  try { w.postMessage({ type: 'level', source: project.spiderSource, unit: o.unit || 1000, options: levelOptions(o) }); } catch { w.terminate(); local(); }
});

const tick: any = (fn: any = undefined) => {
  if (typeof MessageChannel !== 'undefined') { const c: any = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); fn(); }; c.port2.postMessage(0); } else setTimeout(fn, 0);
};

export function startRscDrag(run: any = undefined, hooks: any = {}, o: any = {}) {
  if (!run || !run.ok || !run.source) { setTimeout(() => hooks.onError && hooks.onError('no Spider run to take the drag of'), 0); return { mode: 'inline', workers: 0, cancel() {} }; }
  const spawn: any = o.spawn || browserWorker;
  const todo: any[] = []; run.net.tasks.forEach((t: any = undefined, i: any = undefined) => { if (t.type !== 'hammock' && t.dur > 0) todo.push(i); }); // the order rscDragPrepare uses
  const total: any = todo.length;
  if (!total) { setTimeout(() => hooks.onDone && hooks.onDone(new Map()), 0); return { mode: 'inline', workers: 0, cancel() {} }; }
  const want: any = Math.max(1, Math.min(o.workers || defaultDragWorkers(), Math.ceil(total / DRAG_CHUNK)));
  const first: any = spawn();
  if (!first) return runInline(run, hooks, todo);
  return runPool(run, hooks, todo, first, spawn, want);
}

function runPool(run: any = undefined, hooks: any = undefined, todo: any = undefined, first: any = undefined, spawn: any = undefined, want: any = undefined) {
  const total: any = todo.length, workers = [first];
  for (let k: any = 1; k < want; k++) { const w: any = spawn(); if (!w) break; workers.push(w); }
  const units: any = new Array(run.net.tasks.length).fill(null), perTask = new Array(total).fill(null);
  let next: any = 0, done = 0, ready = 0, finished = false, inner: any = null;
  const kill: any = () => { for (const w of workers) { try { w.terminate(); } catch { /* gone */ } } };
  const fail: any = (error: any = undefined) => {
    if (finished) return;
    finished = true; kill();
    // a page that creates the Worker object but cannot load its script (file:// origin): the page does the work itself
    if (!ready && !inner) { inner = runInline(run, hooks, todo); handle.mode = 'inline'; handle.workers = 0; return; }
    if (hooks.onError) hooks.onError(error);
  };
  const dispatch: any = (w: any = undefined) => {
    if (finished || next >= total) return;
    const from: any = next, to = Math.min(total, next + DRAG_CHUNK);
    next = to; w.postMessage({ type: 'job', from, to });
  };
  const o: any = dragOptionsOf(run);
  workers.forEach((w: any = undefined) => {
    w.onmessage = (e: any = undefined) => {
      const m: any = e.data;
      if (finished) return;
      if (m.type === 'error') return fail(m.error);
      if (m.type === 'ready') { ready++; dispatch(w); return; }
      if (m.type === 'part') {
        m.units.forEach((u: any = undefined, k: any = undefined) => { perTask[m.from + k] = u; });
        done += m.units.length;
        if (hooks.onProgress) hooks.onProgress(done, total);
        if (done >= total) {
          finished = true; kill();
          todo.forEach((i: any = undefined, k: any = undefined) => { units[i] = perTask[k]; });
          if (hooks.onDone) hooks.onDone(dragMap(run.net, units));
          return;
        }
        dispatch(w);
      }
    };
    w.onerror = (e: any = undefined) => fail((e && e.message) || 'worker failed');
    w.postMessage({ type: 'init', source: run.source, unit: run.unit, o });
  });
  const handle: any = {
    mode: 'workers', workers: workers.length,
    cancel() {
      if (inner) return inner.cancel();
      if (finished) return;
      finished = true; kill();
      if (hooks.onCancel) hooks.onCancel(done, total);
    },
  };
  return handle;
}

// the page itself: one removal at a time inside slices of DRAG_SLICE_MS, a tick between slices (one removal is one levelling, tens of ms)
function runInline(run: any = undefined, hooks: any = undefined, todo: any = undefined) {
  const total: any = todo.length;
  let ctx;
  try { ctx = rscDragPrepare(run.net, run.model, dragOptionsOf(run)); } catch (err: any) { setTimeout(() => hooks.onError && hooks.onError(String((err && err.message) || err)), 0); return { mode: 'inline', workers: 0, cancel() {} }; }
  if (!ctx.ok) { setTimeout(() => hooks.onError && hooks.onError(ctx.error || 'cannot level'), 0); return { mode: 'inline', workers: 0, cancel() {} }; }
  const units: any = new Array(run.net.tasks.length).fill(null);
  let k: any = 0, stop = false, finished = false, lastP = 0;
  const slice: any = () => {
    if (finished) return;
    try {
      const s0: any = Date.now();
      do { const i: any = todo[k++]; units[i] = rscDragOne(ctx, i); } while (k < total && !stop && Date.now() - s0 < DRAG_SLICE_MS);
      if (stop) { finished = true; if (hooks.onCancel) hooks.onCancel(k, total); return; }
      if (k < total) {
        const now: any = Date.now();
        if (hooks.onProgress && now - lastP > 100) { lastP = now; hooks.onProgress(k, total); }
        tick(slice); return;
      }
      finished = true;
      if (hooks.onProgress) hooks.onProgress(total, total);
      if (hooks.onDone) hooks.onDone(dragMap(run.net, units));
    } catch (err: any) { finished = true; if (hooks.onError) hooks.onError(String((err && err.message) || err)); }
  };
  tick(slice);
  return { mode: 'inline', workers: 0, cancel() { if (!finished) stop = true; } };
}
