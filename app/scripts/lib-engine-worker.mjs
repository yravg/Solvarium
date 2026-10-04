// worker_threads twin of src/workspace/logic/engineJob.worker.js for node tests (test-pl3-engine.mjs).
import { parentPort } from 'node:worker_threads';
import { serve } from '../src/workspace/logic/engineJob.js';

parentPort.on('message', serve((m) => parentPort.postMessage(m)));
