// Node stand-in for the browser Web Worker of the skill sandbox, for tests only: a worker_threads Worker running skillWorkerCore.js behind the
// same { postMessage, terminate, onmessage, onerror } surface skillSandbox.js uses.
import { Worker } from 'node:worker_threads';
const SRC = `import { parentPort } from 'node:worker_threads';
import { makeSkillHandler } from ${JSON.stringify(new URL('../src/workspace/logic/skillWorkerCore.js', import.meta.url).href)};
const h = makeSkillHandler((m) => parentPort.postMessage(m));
parentPort.on('message', h);`;
export function nodeSkillWorker() {
  const w = new Worker(new URL('data:text/javascript,' + encodeURIComponent(SRC)));
  const api = { onmessage: null, onerror: null, postMessage: (m) => w.postMessage(m), terminate: () => w.terminate() };
  w.on('message', (data) => api.onmessage && api.onmessage({ data }));
  w.on('error', (e) => api.onerror && api.onerror(e));
  return api;
}
