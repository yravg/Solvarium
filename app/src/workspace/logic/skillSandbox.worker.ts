// Skill sandbox worker (AST-008): one file, driven by skillWorkerCore.js. Started by skillSandbox.js with { type: 'module' } (the pattern Vite bundles).
import { makeSkillHandler } from './skillWorkerCore.ts';

interface WorkerScope {
  postMessage(message: unknown): void;
  onmessage: ((e: MessageEvent) => void) | null;
}

const workerSelf = self as unknown as WorkerScope;
const handle = makeSkillHandler((msg: unknown) => workerSelf.postMessage(msg));
workerSelf.onmessage = (e: MessageEvent) => handle(e.data);
