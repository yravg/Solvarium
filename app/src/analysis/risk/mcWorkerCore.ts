// The message handler behind mc.worker.ts (kept apart so node tests can drive it from a worker_threads wrapper).
// Messages in:
//   { type:'init', project, cfg, opts }   prepare the run once; reply { type:'ready', meta, plainMeta, withPlain } or { type:'error' }
//   { type:'job', b, variant }            run block b ('main' | 'plain'); reply { type:'block', b, variant, partial }
//   { type:'stop' }                       end the running job at the iteration it has reached (its partial comes back)
//   { project, cfg, opts }                the whole run in this one worker (Risk benchmark timing): progress / done / error
// A job runs in ~40 ms slices (at least one iteration per slice) so a stop is heard between them.
import { createRunner, simulateSteps, partialBuffers } from './mc.js';

export type McWorkerPost = (msg: Record<string, unknown>, transfer?: Transferable[]) => void;

export interface McWorkerMessage {
  type?: 'stop' | 'init' | 'job';
  project?: unknown;
  cfg?: unknown;
  opts?: Record<string, unknown>;
  b?: number;
  variant?: string;
}

interface McRunner {
  ok: boolean;
  error?: string;
  meta?: unknown;
  plainMeta?: unknown;
  withPlain?: unknown;
  job: (b: number | undefined, variant: string | undefined) => Generator<unknown, unknown, unknown>;
}

const SLICE_MS = 40;

export function makeWorkerHandler(post: McWorkerPost): (msg: McWorkerMessage | null | undefined) => void {
  let runner: McRunner | null = null;
  let stop = false;
  let job: { b: number | undefined; variant: string | undefined; g: Generator<unknown, unknown, unknown> } | null = null;
  const fail = (err: unknown): void => post({ type: 'error', error: String((err && (err as Error).message) || err) });

  const pump = (): void => {
    try {
      if (!job) return;
      const t0 = Date.now();
      let r = job.g.next();
      while (!r.done && !stop && Date.now() - t0 < SLICE_MS) r = job.g.next();
      if (!r.done && stop) r = job.g.next('stop');
      if (!r.done) { setTimeout(pump, 0); return; }
      const partial = r.value, { b, variant } = job;
      job = null;
      post({ type: 'block', b, variant, partial }, partialBuffers(partial) as Transferable[]);
    } catch (err) { fail(err); }
  };

  const whole = (msg: McWorkerMessage): void => {
    let g: Generator<unknown, { ok?: boolean; error?: string }, unknown>;
    try {
      g = simulateSteps(msg.project, msg.cfg, { ...(msg.opts || {}), onProgress: (done: number, total: number) => post({ type: 'progress', done, total }) }) as Generator<unknown, { ok?: boolean; error?: string }, unknown>;
    } catch (err) { fail(err); return; }
    const slice = (): void => {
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

  return function onMessage(msg: McWorkerMessage | null | undefined): void {
    if (!msg) return;
    if (msg.type === 'stop') { stop = true; return; }
    if (msg.type === 'init') {
      stop = false;
      try {
        runner = createRunner(msg.project, msg.cfg, msg.opts || {}) as McRunner;
        if (!runner.ok) { post({ type: 'error', error: runner.error || 'cannot simulate' }); return; }
        post({ type: 'ready', meta: runner.meta, plainMeta: runner.plainMeta, withPlain: runner.withPlain });
      } catch (err) { fail(err); }
      return;
    }
    if (msg.type === 'job') {
      try {
        if (!runner) throw new Error('runner not initialized');
        job = { b: msg.b, variant: msg.variant, g: runner.job(msg.b, msg.variant) };
      } catch (err) { fail(err); return; }
      pump();
      return;
    }
    if (msg.project) { stop = false; whole(msg); }
  };
}
