// HOD P1 local proxy to the solvarium-cli-pty sidecar (OD-Q1). Contract: docs/architecture/home-opendesign-cores.md#node-proxy-appcliptymjs
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isHostOwner } from './claudeCli.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAX_BODY = 128 * 1024;
const SID = /^pty-\d{1,9}$/;

export function sidecarPath(env = process.env, exists = existsSync) {
  if (env.SOLV_CLI_PTY_BIN) return exists(env.SOLV_CLI_PTY_BIN) ? env.SOLV_CLI_PTY_BIN : '';
  const bin = path.join(HERE, '..', 'engine-rs', 'target', 'release', 'solvarium-cli-pty' + (process.platform === 'win32' ? '.exe' : ''));
  return exists(bin) ? bin : '';
}

export function createPtyBridge({ bin, env = process.env, spawnImpl = spawn, timeoutMs = 10000 }) {
  let child = null, buf = '', seq = 0;
  const pending = new Map(), subs = new Map();
  const lost = () => {
    child = null;
    for (const resolve of pending.values()) resolve({ ok: false, status: 503, error: 'the terminal service stopped' });
    pending.clear();
    for (const [sid, set] of subs) for (const fn of set) fn({ ev: 'exit', sid, state: 'lost', exit_code: null });
    subs.clear();
  };
  const onLine = (line) => {
    let v;
    try { v = JSON.parse(line); } catch { return; }
    if (v.re !== undefined && pending.has(v.re)) { pending.get(v.re)(v); pending.delete(v.re); return; }
    if (v.ev && v.sid) for (const fn of subs.get(v.sid) || []) fn(v);
  };
  const start = () => {
    child = spawnImpl(bin, [], { stdio: ['pipe', 'pipe', 'ignore'], env, windowsHide: true });
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { onLine(buf.slice(0, i)); buf = buf.slice(i + 1); } });
    child.on('exit', lost);
    child.on('error', lost);
    child.stdin.on('error', () => {});
  };
  return {
    request(op, args = {}) {
      if (!child) start();
      const re = 'r' + (++seq);
      return new Promise((resolve) => {
        const t = setTimeout(() => { pending.delete(re); resolve({ ok: false, status: 504, error: 'the terminal service did not answer' }); }, timeoutMs);
        pending.set(re, (v) => { clearTimeout(t); resolve(v); });
        child.stdin.write(JSON.stringify({ ...args, re, op }) + '\n');
      });
    },
    subscribe(sid, fn) {
      if (!subs.has(sid)) subs.set(sid, new Set());
      subs.get(sid).add(fn);
      return () => { const s = subs.get(sid); if (s) { s.delete(fn); if (!s.size) subs.delete(sid); } };
    },
    stop() { if (child) child.stdin.end(); },
  };
}

function readJson(req) {
  return new Promise((resolve) => {
    let size = 0; const parts = [];
    req.on('data', (c) => { size += c.length; if (size <= MAX_BODY) parts.push(c); });
    req.on('end', () => {
      if (size > MAX_BODY) return resolve({ tooBig: true });
      try { resolve({ body: parts.length ? JSON.parse(Buffer.concat(parts).toString('utf8')) : {} }); } catch { resolve({ bad: true }); }
    });
    req.on('error', () => resolve({ bad: true }));
  });
}

const int = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.trunc(Number(v))) : 0);

export function cliPtyMiddleware({ bridge = null, bin = sidecarPath(), owner = isHostOwner, makeBridge = createPtyBridge } = {}) {
  let br = bridge;
  return async (req, res, next) => {
    const url = new URL(req.url || '/', 'http://local');
    const p = url.pathname;
    if (p !== '/api/agents/cli' && !p.startsWith('/api/agents/cli/')) return next();
    const send = (code, body) => { res.statusCode = code; res.setHeader('content-type', 'application/json; charset=utf-8'); res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify(body)); };
    if (req.headers['sec-fetch-site'] === 'cross-site') return send(403, { error: 'cross-site' });
    if (!owner(req)) return send(403, { error: 'The terminal runs only on this computer.' });
    if (!br) {
      if (!bin) return send(503, { error: 'pty_unavailable', hint: 'cargo build --release -p solvarium-cli-pty (in engine-rs)' });
      br = makeBridge({ bin });
    }
    const reply = (v) => {
      if (!v.ok) return send(v.status || 500, { error: v.error || 'terminal error' });
      const { re, ok, ...rest } = v;
      return send(200, rest);
    };
    let body = {};
    if (req.method === 'POST') {
      if (!/^application\/json/i.test(String(req.headers['content-type'] || ''))) return send(415, { error: 'send JSON' });
      const r = await readJson(req);
      if (r.tooBig) return send(413, { error: 'request too large' });
      if (r.bad || typeof r.body !== 'object' || r.body === null) return send(400, { error: 'bad JSON' });
      body = r.body;
    }
    const m = /^\/api\/agents\/cli\/sessions\/([^/]+)(\/(stream|input|resize))?$/.exec(p);
    if (p === '/api/agents/cli' && req.method === 'GET') return reply(await br.request('clis'));
    if (p === '/api/agents/cli/sessions' && req.method === 'GET') return reply(await br.request('list'));
    if (p === '/api/agents/cli/sessions' && req.method === 'POST') {
      return reply(await br.request('spawn', { cli: String(body.cli || ''), cwd: String(body.cwd || ''), rows: int(body.rows), cols: int(body.cols) }));
    }
    if (!m) return send(404, { error: 'not found' });
    const sid = m[1], action = m[3] || '';
    if (!SID.test(sid)) return send(404, { error: 'no such session' });
    if (!action && req.method === 'GET') return reply(await br.request('snapshot', { sid, after: int(url.searchParams.get('after')) }));
    if (!action && req.method === 'DELETE') return reply(await br.request('kill', { sid }));
    if (action === 'input' && req.method === 'POST') {
      if (typeof body.data !== 'string') return send(400, { error: 'data must be text' });
      return reply(await br.request('input', { sid, data: body.data }));
    }
    if (action === 'resize' && req.method === 'POST') return reply(await br.request('resize', { sid, rows: int(body.rows), cols: int(body.cols) }));
    if (action === 'stream' && req.method === 'GET') {
      const queue = [];
      let live = null;
      const unsub = br.subscribe(sid, (ev) => (live ? live(ev) : queue.push(ev)));
      const snap = await br.request('snapshot', { sid, after: int(url.searchParams.get('after')) });
      if (!snap.ok) { unsub(); return reply(snap); }
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
      const frame = (ev) => { res.write('event: ' + ev.ev + '\ndata: ' + JSON.stringify(ev) + '\n\n'); if (ev.ev === 'exit') { unsub(); res.end(); } };
      const at = snap.session.seq;
      res.write('event: snapshot\ndata: ' + JSON.stringify({ data: snap.data, session: snap.session }) + '\n\n');
      live = frame;
      for (const ev of queue) if (ev.ev !== 'out' || ev.seq > at) frame(ev);
      if (snap.session.state !== 'running' && !queue.some(e => e.ev === 'exit')) frame({ ev: 'exit', sid, state: snap.session.state, exit_code: snap.session.exit_code });
      const ping = setInterval(() => res.write(': ping\n\n'), 25000);
      req.on('close', () => { clearInterval(ping); unsub(); });
      return undefined;
    }
    return send(405, { error: 'method not allowed' });
  };
}

export const cliPty = {
  name: 'cli-pty',
  configureServer(s) { s.middlewares.use(cliPtyMiddleware()); },
  configurePreviewServer(s) { s.middlewares.use(cliPtyMiddleware()); },
};
