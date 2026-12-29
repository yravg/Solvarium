// Web Worker for the CPM of a schedule above the lazy threshold (IMP-007). The same serveBig() runs in the node twin scripts/lib-cpmbig-worker.mjs.
import { serveBig } from './cpmBig.ts';

interface WorkerScope {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  onmessage: ((e: MessageEvent) => void) | null;
}

const workerSelf = self as unknown as WorkerScope;
const on = serveBig((m: unknown, transfer?: Transferable[]) => workerSelf.postMessage(m, transfer || []));
workerSelf.onmessage = (e: MessageEvent) => on(e.data);
