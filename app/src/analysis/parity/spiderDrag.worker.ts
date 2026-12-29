// RSC drag in a Web Worker (analysis/parity/spiderDragPool.ts sends init / job; the handler is rscDragCore.ts), and one RSC levelling
// off the page (NFR-003: spiderDragPool.js levelAsync sends { type: 'level' }; spiderLevel.js levelJob answers).
import { makeDragHandler } from './rscDragCore.ts';
import type { DragWorkerInMessage } from './rscDragCore.ts';
import { levelJob } from './spiderLevel.js';

type SpiderDragWorkerMsg = DragWorkerInMessage | { type: 'level'; [key: string]: unknown };

interface DedicatedWorkerScopeLike {
  postMessage: (msg: unknown) => void;
  onmessage: ((e: MessageEvent<SpiderDragWorkerMsg>) => void) | null;
}

const workerScope = self as unknown as DedicatedWorkerScopeLike;
const handle = makeDragHandler((msg) => workerScope.postMessage(msg));
workerScope.onmessage = (e) => (e.data && e.data.type === 'level' ? workerScope.postMessage(levelJob(e.data)) : handle(e.data));
