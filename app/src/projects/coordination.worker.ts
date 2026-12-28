import { coordinate } from './coordination.ts';

export interface CoordinationWorkerMessage {
  project: Record<string, any>;
  start: string;
  updates: Record<string, any>[];
  hold?: Record<string, any>;
  resolve?: Record<string, any>;
}

self.onmessage = async ({ data: { project, start, updates, hold, resolve } }: MessageEvent<CoordinationWorkerMessage>) => {
  try {
    const result = await coordinate(project, start, updates as any, { hold, resolve, onStep: (step: unknown) => self.postMessage({ step }) });
    self.postMessage({ result });
  } catch (e: any) {
    self.postMessage({ error: e.message });
  }
};
