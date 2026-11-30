// Sync button of Project folders (the click is the confirmation: 'both' passes --yes, the script needs it to write): POST /api/records-sync {mode: 'status' | 'both'} runs tools/sync-records.py (laptop API database <-> VPS one, newest
// updated_at wins, nothing deleted). It runs ssh from this computer, so it answers only a loopback client with no proxy header; the VPS copy of the app refuses.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isLocal } from './storagetargets.mjs';

const SCRIPT = fileURLToPath(new URL('../tools/sync-records.py', import.meta.url));
export const MODES = ['status', 'both'];
const TIMEOUT_MS = 180000;

/** default runner: python tools/sync-records.py <mode>, output merged, killed after 3 minutes */
export const runScript = (mode) => new Promise((resolve) => {
  const p = spawn(process.env.SOLV_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['-I', SCRIPT, mode, ...(mode === 'both' ? ['--yes'] : [])], { windowsHide: true });
  let out = '';
  const add = (d) => { out = (out + d).slice(-4000); };
  p.stdout.on('data', add); p.stderr.on('data', add);
  const timer = setTimeout(() => { p.kill(); add('\ntimed out after 3 minutes'); }, TIMEOUT_MS);
  p.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, out: 'cannot start python: ' + e.message }); });
  p.on('close', (code) => { clearTimeout(timer); resolve({ ok: code === 0, out: out.trim() }); });
});

let running = false;
export function makeServe(run = runScript) {
  return function serve(req, res, next) {
    if (new URL(req.url, 'http://local').pathname !== '/api/records-sync') return next();
    const send = (code, j) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(j)); };
    if (req.method !== 'POST') return send(405, { ok: false, out: 'POST only' });
    if (req.headers['sec-fetch-site'] === 'cross-site') return send(403, { ok: false, out: 'cross-site request refused' });
    if (!isLocal(req)) return send(403, { ok: false, out: 'Sync runs only from the laptop that holds the SSH key to the VPS.' });
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 1000) req.destroy(); });
    req.on('end', async () => {
      let mode; try { mode = JSON.parse(body || '{}').mode; } catch { mode = null; }
      if (!MODES.includes(mode)) return send(400, { ok: false, out: 'mode must be status or both' });
      if (running) return send(409, { ok: false, out: 'a sync is already running' });
      running = true;
      try { send(200, await run(mode)); } finally { running = false; }
    });
  };
}

export const recordSync = {
  name: 'record-sync',
  configureServer(s) { s.middlewares.use(makeServe()); },
  configurePreviewServer(s) { s.middlewares.use(makeServe()); },
};
