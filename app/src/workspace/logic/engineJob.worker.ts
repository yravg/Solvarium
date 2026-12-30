// Web Worker for one engine job (ENG-012). The same runEngineJob() runs on the page when no worker can start, and on the API server.
import { serve } from './engineJob.ts';

interface WorkerScope {
  postMessage(message: unknown): void;
  onmessage: ((e: MessageEvent) => void) | null;
}

const workerSelf = self as unknown as WorkerScope;
const on = serve((m: unknown) => workerSelf.postMessage(m));
workerSelf.onmessage = (e: MessageEvent) => on(e.data);
