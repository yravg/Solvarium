// Monte Carlo in a Web Worker (F24, T-45-07; pool: WP4). One file, two roles, both driven by mcWorkerCore.js:
//   a pool member (mcPool.js sends init / job / stop and merges the block partials), or, for a bare
//   { project, cfg, opts } message, the whole run in this worker (Risk benchmark timing) with progress / done / error.
// A stop is heard between ~40 ms slices; the partial result comes back labelled result.cancelled = { at, of }.
import { makeWorkerHandler } from './mcWorkerCore.js';

const handle = makeWorkerHandler((msg, transfer) => self.postMessage(msg, transfer || []));
self.onmessage = (e) => handle(e.data);
