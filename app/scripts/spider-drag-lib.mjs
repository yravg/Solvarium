// Node stand-in for the browser Web Worker of the Spider RSC drag (analysis/parity/spiderDrag.worker.js): a worker_threads Worker running
// rscDragCore's handler, wrapped in the { postMessage, onmessage, onerror, terminate } shape spiderDragPool.js expects. Returns { spawn, cleanup }.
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
parentPort.on('message', handle);
`);
  const live = new Set();
  const spawn = () => {
    const w = new Worker(file); live.add(w);
    const a = { postMessage: m => w.postMessage(m), terminate: () => { live.delete(w); return w.terminate(); } };
    Object.defineProperty(a, 'onmessage', { set(f) { w.on('message', m => f({ data: m })); } });
    Object.defineProperty(a, 'onerror', { set(f) { w.on('error', f); } });
    return a;
  };
  return { spawn, cleanup: () => { for (const w of live) w.terminate(); rmSync(dir, { recursive: true, force: true }); } };
}
