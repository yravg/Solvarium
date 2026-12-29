// Web Worker for one seeded restart (ENG-023). The same restart() runs on the page when no worker can start.
import { restart } from './optRun.js';

interface OptRunWorkerMessage {
  project: unknown;
  o?: Record<string, unknown>;
}

interface WorkerScope {
  postMessage(message: unknown): void;
  onmessage: ((e: MessageEvent<OptRunWorkerMessage>) => void) | null;
}

const workerSelf = self as unknown as WorkerScope;
workerSelf.onmessage = (e: MessageEvent<OptRunWorkerMessage>) => workerSelf.postMessage(restart(e.data.project, e.data.o));
