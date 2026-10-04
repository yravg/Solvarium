// Web Worker for one seeded restart (ENG-023). The same restart() runs on the page when no worker can start.
import { restart } from './optRun.js';

self.onmessage = (e) => self.postMessage(restart(e.data.project, e.data.o));
