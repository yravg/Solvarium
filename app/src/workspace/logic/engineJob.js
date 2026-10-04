// One engine job, the same code on the page, in a Web Worker and on the API server (ENG-012):
//   runEngineJob({ op: 'cpm' | 'level', project, order?, rule?, opts? })   what E.solveCPM / E.airl return; 'level' leaves room for
//                      resource-loaded level of effort (loeLoading.js levelAroundLOE: plain airl when the project has none)
//   engineAsync(job)   the job in engineJob.worker.js; on the page when no worker can start or the project cannot be posted
//   wire(result)       the result as plain JSON (Sets and typed arrays as arrays): the answer of POST /api/orgs/:org/engine/run (server/engine.mjs)
import * as E from '../../engine/engine.js';
import { levelAroundLOE } from './loeLoading.js';

export function runEngineJob(job) {
  const p = job && job.project;
  if (!p || !Array.isArray(p.activities)) throw new Error('The job needs a project.');
  if (job.op === 'cpm') return E.solveCPM(p, job.opts || {});
  if (job.op === 'level') return levelAroundLOE(E, p,job.order || E.makeOrder(p, job.rule || 'LST'), job.opts || {});
  throw new Error('Unknown engine job: ' + job.op);
}

export const wire = (res) => JSON.parse(JSON.stringify(res, (k, v) => (v instanceof Set ? [...v] : ArrayBuffer.isView(v) ? Array.from(v) : v)));

const browserWorker = () => { try { return typeof Worker === 'undefined' ? null : new Worker(new URL('./engineJob.worker.js', import.meta.url), { type: 'module' }); } catch { return null; } };
export const engineAsync = (job, spawn = browserWorker) => new Promise((resolve, reject) => {
  const w = spawn(), local = () => { try { resolve(runEngineJob(job)); } catch (e) { reject(e); } };
  if (!w) return local();
  w.onmessage = (e) => { w.terminate(); if (e.data.error) reject(new Error(e.data.error)); else resolve(e.data.res); };
  w.onerror = () => { w.terminate(); local(); };
  try { w.postMessage(job); } catch { w.terminate(); local(); } // a project that cannot be cloned runs here
});
