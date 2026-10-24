// Node stand-in for the browser engine-rule worker (PLG-030), tests only: a worker_threads Worker running plugins/engineRuleCore.js behind the
// { postMessage, terminate, onmessage, onerror } surface plugins/engineHost.js uses.
import { Worker } from 'node:worker_threads';
const SRC = `import { parentPort } from 'node:worker_threads';
import { makeRuleHandler } from ${JSON.stringify(new URL('../src/plugins/engineRuleCore.js', import.meta.url).href)};
const post = (m) => parentPort.postMessage(m);
const h = makeRuleHandler(post);
parentPort.on('message', h);`;
export function nodeRuleWorker() {
  const w = new Worker(new URL('data:text/javascript,' + encodeURIComponent(SRC)));
  const api = { onmessage: null, onerror: null, postMessage: (m) => w.postMessage(m), terminate: () => w.terminate() };
  w.on('message', (data) => api.onmessage && api.onmessage({ data }));
  w.on('error', (e) => api.onerror && api.onerror(e));
  return api;
}
