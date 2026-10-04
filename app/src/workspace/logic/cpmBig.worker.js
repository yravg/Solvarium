// Web Worker for the CPM of a schedule above the lazy threshold (IMP-007). The same serveBig() runs in the node twin scripts/lib-cpmbig-worker.mjs.
import { serveBig } from './cpmBig.js';

const on = serveBig((m, transfer) => self.postMessage(m, transfer || []));
self.onmessage = (e) => on(e.data);
