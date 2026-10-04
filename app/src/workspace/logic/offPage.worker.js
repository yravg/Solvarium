// Web Worker for one analysis job (NFR-003, offPage.js). The same JOBS run on the page when no worker can start.
import { serve } from './offPageJobs.js';

const on = serve((m) => self.postMessage(m));
self.onmessage = (e) => on(e.data);
