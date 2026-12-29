// NFR-003: an analysis that levels a variant of a large schedule runs off the page.
//   offPage(name, args, here)   the promise of JOBS[name](...args) (offPageJobs.js) made in offPage.worker.js; here() makes it on the page when
//                         no worker can start (the single file on file://) or an argument cannot be posted. Arguments and answers are plain data.
//   offPageThen(n, name, args, here, fresh, then)   for a caller that used the answer at once: under BIG activities then(here()) on the page, as
//                         before; from there on then(answer of the worker), unless fresh() says the schedule changed (the answer is dropped
//                         and dropped(), when given, tells the screen so the wait is not silent).
//   BIG                   the bound of state/schedule.js levelAsync: under it every caller stays synchronous, as before.
// ponytail: one worker per job, started on demand and ended with its answer; a pool if a screen ever fires many at once.
export const BIG = 2000;

const browserWorker = () => { try { return typeof Worker === 'undefined' ? null : new Worker(new URL('./offPage.worker.ts', import.meta.url), { type: 'module' }); } catch { return null; } };
export const offPage = (name: string, args: any[], here: () => any, spawn: () => any = browserWorker) => new Promise<any>((resolve, reject) => {
  const w = spawn(), local = () => { try { resolve(here()); } catch (e) { reject(e); } };
  if (!w) return local();
  w.onmessage = (e: any) => { w.terminate(); if (e.data.error) reject(new Error(e.data.error)); else resolve(e.data.res); };
  w.onerror = () => { w.terminate(); local(); };
  try { w.postMessage({ name, args }); } catch { w.terminate(); local(); }
});
export const offPageThen = (n: number, name: string, args: any[], here: () => any, fresh: () => boolean, then: (r: any) => any, dropped?: () => any) => (n < BIG ? then(here()) : offPage(name, args, here).then(r => (fresh() ? then(r) : dropped && dropped())));
