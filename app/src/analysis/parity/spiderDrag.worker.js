// RSC drag in a Web Worker (analysis/parity/spiderDragPool.js sends init / job; the handler is rscDragCore.js).
import { makeDragHandler } from './rscDragCore.js';

const handle = makeDragHandler((msg) => self.postMessage(msg));
self.onmessage = (e) => handle(e.data);
