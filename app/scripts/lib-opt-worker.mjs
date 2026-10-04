// worker_threads twin of src/workspace/logic/optRun.worker.js for node tests (test-pl2-optim.mjs).
import { parentPort } from 'node:worker_threads';
import { restart } from '../src/workspace/logic/optRun.js';

parentPort.on('message', (m) => parentPort.postMessage(restart(m.project, m.o)));
