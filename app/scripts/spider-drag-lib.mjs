// Node stand-in for the browser Web Worker of the Spider RSC drag (analysis/parity/spiderDrag.worker.js): a worker_threads Worker running
// rscDragCore's handler, wrapped in the { postMessage, onmessage, onerror, terminate } shape spiderDragPool.js expects. Returns { spawn, cleanup }.
// Threads are leased, not created and killed per pool run: on Windows with Node 24 creating and terminating worker threads in quick succession
// under load crashes the process now and then (0xC0000005 / segfault; 12 of 72 loads of 25 x 8 create+terminate cycles, none from the engine code).
// terminate() therefore returns the thread to the idle list; what it still posts is dropped (the lease is dead) and the next init resets its state.
import { Worker } from 'node:worker_threads';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export function nodeDragWorkers() {
  const dir = mkdtempSync(join(tmpdir(), 'spider-drag-worker-')), file = join(dir, 'worker.mjs');
  writeFileSync(file, `import { parentPort } from 'node:worker_threads';
import { makeDragHandler } from ${JSON.stringify(pathToFileURL(join(here, '../src/analysis/parity/rscDragCore.js')).href)};
const handle = makeDragHandler((m) => parentPort.postMessage(m));
parentPort.on('message', (m) => (m === '__stop' ? process.exit(0) : handle(m)));
`);
  const idle = [], all = [];
  const spawn = () => {
    const w = idle.pop() || (() => { const n = new Worker(file); all.push(n); return n; })();
    let on = null, err = null, alive = true, dead = false;
    const onMsg = (m) => { if (alive && on) on({ data: m }); }, onErr = (e) => { dead = true; if (alive && err) err(e); };
    w.on('message', onMsg); w.on('error', onErr);
    const a = { postMessage: m => w.postMessage(m), terminate: () => { if (!alive) return; alive = false; w.off('message', onMsg); w.off('error', onErr); if (!dead) idle.push(w); } };
    Object.defineProperty(a, 'onmessage', { set(f) { on = f; } });
    Object.defineProperty(a, 'onerror', { set(f) { err = f; } });
    return a;
  };
  return { spawn, cleanup: () => { for (const w of all) w.postMessage('__stop'); rmSync(dir, { recursive: true, force: true }); } };
}
