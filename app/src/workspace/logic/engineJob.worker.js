// Web Worker for one engine job (ENG-012). The same runEngineJob() runs on the page when no worker can start, and on the API server.
import { serve } from './engineJob.js';

const on = serve((m) => self.postMessage(m));
self.onmessage = (e) => on(e.data);
