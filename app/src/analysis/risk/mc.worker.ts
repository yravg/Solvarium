// Monte Carlo in a Web Worker (F24, T-45-07; pool: WP4). One file, two roles, both driven by mcWorkerCore.ts:
//   a pool member (mcPool.js sends init / job / stop and merges the block partials), or, for a bare
//   { project, cfg, opts } message, the whole run in this worker (Risk benchmark timing) with progress / done / error.
// A stop is heard between ~40 ms slices; the partial result comes back labelled result.cancelled = { at, of }.
import { makeWorkerHandler } from './mcWorkerCore.ts';
import type { McWorkerMessage } from './mcWorkerCore.ts';

interface DedicatedWorkerScopeLike {
  postMessage: (msg: unknown, transfer?: Transferable[]) => void;
  onmessage: ((e: MessageEvent<McWorkerMessage>) => void) | null;
}

const workerScope = self as unknown as DedicatedWorkerScopeLike;
const handle = makeWorkerHandler((msg, transfer) => workerScope.postMessage(msg, transfer || []));
workerScope.onmessage = (e) => handle(e.data);
