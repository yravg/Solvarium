// worker_threads twin of src/workspace/logic/cpmBig.worker.js for node tests (test-pl6-scale.mjs).
import { parentPort } from 'node:worker_threads';
import { serveBig } from '../src/workspace/logic/cpmBig.js';

parentPort.on('message', serveBig((m, transfer) => parentPort.postMessage(m, transfer || [])));
