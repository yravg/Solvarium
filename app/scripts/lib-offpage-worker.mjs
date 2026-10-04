// worker_threads twin of src/workspace/logic/offPage.worker.js for node tests (test-pl6-worker.mjs).
import { parentPort } from 'node:worker_threads';
import { serve } from '../src/workspace/logic/offPageJobs.js';

parentPort.on('message', serve((m) => parentPort.postMessage(m)));
