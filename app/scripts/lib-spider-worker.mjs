// worker_threads twin of src/analysis/parity/spiderDrag.worker.js for node tests (test-pl6-worker.mjs).
import { parentPort } from 'node:worker_threads';
import { makeDragHandler } from '../src/analysis/parity/rscDragCore.js';
import { levelJob } from '../src/analysis/parity/spiderLevel.js';

const handle = makeDragHandler((m) => parentPort.postMessage(m));
parentPort.on('message', (m) => (m && m.type === 'level' ? parentPort.postMessage(levelJob(m)) : handle(m)));
