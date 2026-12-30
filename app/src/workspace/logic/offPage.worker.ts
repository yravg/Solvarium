// Web Worker for one analysis job (NFR-003, offPage.js). The same JOBS run on the page when no worker can start.
import { serve } from './offPageJobs.ts';

interface WorkerScope {
  postMessage(message: unknown): void;
  onmessage: ((e: MessageEvent) => void) | null;
}

const workerSelf = self as unknown as WorkerScope;
const on = serve((m: unknown) => workerSelf.postMessage(m));
workerSelf.onmessage = (e: MessageEvent) => on(e.data);
