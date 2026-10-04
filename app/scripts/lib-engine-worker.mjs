// worker_threads twin of src/workspace/logic/engineJob.worker.js for node tests (test-pl3-engine.mjs).
import { parentPort } from 'node:worker_threads';
import { runEngineJob } from '../src/workspace/logic/engineJob.js';

parentPort.on('message', (m) => { try { parentPort.postMessage({ res: runEngineJob(m) }); } catch (err) { parentPort.postMessage({ error: String(err && err.message || err) }); } });
