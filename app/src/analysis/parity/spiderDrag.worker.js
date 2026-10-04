// RSC drag in a Web Worker (analysis/parity/spiderDragPool.js sends init / job; the handler is rscDragCore.js), and one RSC levelling
// off the page (NFR-003: spiderDragPool.js levelAsync sends { type: 'level' }; spiderLevel.js levelJob answers).
import { makeDragHandler } from './rscDragCore.js';
import { levelJob } from './spiderLevel.js';

const handle = makeDragHandler((msg) => self.postMessage(msg));
self.onmessage = (e) => (e.data && e.data.type === 'level' ? self.postMessage(levelJob(e.data)) : handle(e.data));
