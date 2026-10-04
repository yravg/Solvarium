// Web Worker for one engine job (ENG-012). The same runEngineJob() runs on the page when no worker can start, and on the API server.
import { runEngineJob } from './engineJob.js';

self.onmessage = (e) => { try { self.postMessage({ res: runEngineJob(e.data) }); } catch (err) { self.postMessage({ error: String(err && err.message || err) }); } };
