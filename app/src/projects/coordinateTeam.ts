import { coordinate } from './coordination.ts';

export interface SearchBranchOptions {
  hold: unknown;
  resolve: unknown;
  onStep: (step: unknown) => void;
  signal: AbortSignal;
}

export interface SearchBranchResult {
  worker?: boolean;
  [key: string]: unknown;
}

export function searchBranch(
  project: any,
  start: any,
  updates: any[] | undefined,
  { hold, resolve, onStep, signal }: SearchBranchOptions,
): Promise<SearchBranchResult> {
  const local = (): Promise<SearchBranchResult> => coordinate(project, start, updates, { hold, resolve, onStep, cancel: () => signal.aborted }) as Promise<SearchBranchResult>;
  if (signal.aborted) return Promise.reject(Error('Cancelled'));
  if (typeof Worker === 'undefined') return local();
  return new Promise((done, fail) => {
    let worker: Worker | undefined;
    const close = (): void => { worker?.terminate(); signal.removeEventListener('abort', abort); };
    const abort = (): void => { close(); fail(Error('Cancelled')); };
    try {
      worker = new Worker(new URL('./coordination.worker.ts', import.meta.url), { type: 'module', name: 'Schedule coordination' });
      signal.addEventListener('abort', abort, { once: true });
      worker.onmessage = ({ data }: MessageEvent<{ step?: unknown; error?: string; result?: SearchBranchResult }>) => {
        if (data.step) { onStep(data.step); return; }
        close(); if (data.error) fail(Error(data.error)); else done({ ...data.result, worker: true });
      };
      worker.onerror = (e: ErrorEvent) => { e.preventDefault(); close(); fail(Error(e.message || 'Scheduling worker unavailable')); };
      worker.onmessageerror = () => { close(); fail(Error('Cannot read scheduling result')); };
      worker.postMessage({ project, start, updates, hold, resolve });
    } catch (e) {
      close();
      const err = e as { name?: string };
      if (err.name === 'DataCloneError' || err.name === 'SecurityError') done(local());
      else fail(e);
    }
  });
}
