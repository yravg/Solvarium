// HOD P1 local proxy to the solvarium-cli-pty sidecar (OD-Q1). Contract: docs/architecture/home-opendesign-cores.md#node-proxy-appcliptymjs
import { spawn, execFile } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, renameSync, statSync, realpathSync, readdirSync, createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isHostOwner } from './claudeCli.mjs';
import { readPicks } from './cliModels.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAX_BODY = 128 * 1024;
const SID = /^pty-\d{1,9}$/;
const GRANTS = fileURLToPath(new URL('./fs-grants.local.json', import.meta.url));
export const MAX_GRANTS = 20, MAX_LIST = 500, MAX_READ = 50 * 1024 * 1024;

export function insideGrant(p, roots) {
  if (!p || !path.isAbsolute(String(p))) return null;
  let real;
  try { real = realpathSync(String(p)); } catch { return null; }
  const root = roots.find(r => real === r || real.startsWith(r.endsWith(path.sep) ? r : r + path.sep));
  return root ? { real, root } : null;
}

export function listDir(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || (!e.isDirectory() && !e.isFile())) continue;
    let st = null;
    try { st = statSync(path.join(dir, e.name)); } catch { continue; }
    out.push({ name: e.name, dir: e.isDirectory(), size: e.isDirectory() ? null : st.size, mtime: st.mtimeMs });
  }
  out.sort((a, b) => (a.dir !== b.dir ? (a.dir ? -1 : 1) : a.name.localeCompare(b.name)));
  return { entries: out.slice(0, MAX_LIST), more: Math.max(0, out.length - MAX_LIST) };
}

export function grantStore(file = GRANTS) {
  const load = () => { try { const j = JSON.parse(readFileSync(file, 'utf8')); return Array.isArray(j.grants) ? j.grants.filter(g => g && typeof g.path === 'string') : []; } catch { return []; } };
  const save = (grants) => { writeFileSync(file + '.tmp', JSON.stringify({ grants }, null, 1)); renameSync(file + '.tmp', file); };
  return {
    list: () => load().map(g => ({ path: g.path, name: path.basename(g.path) || g.path, at: g.at || null, ok: (() => { try { return statSync(g.path).isDirectory(); } catch { return false; } })() })),
    add(raw, now = Date.now()) {
      const p = String(raw || '').trim();
      if (!p || !path.isAbsolute(p)) return { status: 400, error: 'Give the full path of a folder on this computer.' };
      let real;
      try { real = realpathSync(p); } catch { return { status: 404, error: 'No folder at that path.' }; }
      if (!statSync(real).isDirectory()) return { status: 400, error: 'That path is a file, not a folder.' };
      const g = load();
      if (g.some(x => x.path === real)) return { status: 200, grants: g };
      if (g.length >= MAX_GRANTS) return { status: 409, error: `At most ${MAX_GRANTS} folders can be granted. Revoke one first.` };
      g.push({ path: real, at: new Date(now).toISOString() }); save(g);
      return { status: 200, grants: g };
    },
    remove(p) { const g = load(), next = g.filter(x => x.path !== p); if (next.length === g.length) return { status: 404, error: 'Not a granted folder.' }; save(next); return { status: 200, grants: next }; },
  };
}

// HOD-012: the computer's own folder dialog; resolves '' when the person cancels
export function pickFolder({ platform = process.platform, run = execFile } = {}) {
  const cmd = platform === 'darwin' ? ['osascript', ['-e', 'POSIX path of (choose folder with prompt "Grant a folder to Solvarium")']]
    : platform === 'win32' ? ['powershell.exe', ['-NoProfile', '-STA', '-Command', 'Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; if ($d.ShowDialog() -eq "OK") { $d.SelectedPath }']]
    : ['zenity', ['--file-selection', '--directory', '--title=Grant a folder to Solvarium']];
  return new Promise((resolve) => {
    run(cmd[0], cmd[1], { timeout: 300000, windowsHide: false }, (err, stdout) => {
      if (err && !String(stdout || '').trim()) return resolve({ path: '', error: err.code === 'ENOENT' ? 'no folder dialog on this computer: paste the path instead' : '' });
      resolve({ path: String(stdout || '').trim().replace(/[\\/]$/, '') || '' });
    });
  });
}

// HOD-014 / OD-Q6: the solv.* bridge tools and the MCP config a local CLI is started with (read-only tools; writes stay proposal-only)
export async function mcpInfo() {
  const root = path.join(HERE, '..', 'server', 'bridge');
  const { TOOLS } = await import(pathToFileURL(path.join(root, 'index.mjs')).href);
  const reg = JSON.parse(readFileSync(path.join(root, 'registry.json'), 'utf8'));
  const names = TOOLS.map(t => t.name).filter(Boolean);
  return { version: reg.bridgeVersion || '', tools: names.length, names, config: { mcpServers: { solv: { command: process.execPath, args: [path.join(root, 'solv.mjs'), 'mcp'] } } } };
}

export function sidecarPath(env = process.env, exists = existsSync) {
  if (env.SOLV_CLI_PTY_BIN) return exists(env.SOLV_CLI_PTY_BIN) ? env.SOLV_CLI_PTY_BIN : '';
  const bin = path.join(HERE, '..', 'engine-rs', 'target', 'release', 'solvarium-cli-pty' + (process.platform === 'win32' ? '.exe' : ''));
  return exists(bin) ? bin : '';
}

export function createPtyBridge({ bin, env = { ...process.env, SOLV_CLI_PTY_MCP_NODE: process.execPath, SOLV_CLI_PTY_MCP_SCRIPT: path.join(HERE, '..', 'server', 'bridge', 'solv.mjs') }, spawnImpl = spawn, timeoutMs = 10000 }) {
  let child = null, buf = '', seq = 0;
  const pending = new Map(), subs = new Map();
  const lost = (c) => {
    if (c && c !== child) return;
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
    const c = child;
    c.on('exit', () => lost(c));
    c.on('error', () => lost(c));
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
    stop() { if (child) { const c = child; lost(c); c.stdin.end(); } },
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

export function cliPtyMiddleware({ bridge = null, bin = sidecarPath(), owner = isHostOwner, makeBridge = createPtyBridge, grants = grantStore(), pick = pickFolder, mcp = mcpInfo, picks = readPicks } = {}) {
  let br = bridge;
  return async (req, res, next) => {
    const url = new URL(req.url || '/', 'http://local');
    const p = url.pathname;
    const fsPath = p === '/api/fs/grants' || p === '/api/fs/pick-folder' || p === '/api/fs/list' || p === '/api/fs/read';
    if (!fsPath && p !== '/api/agents/cli' && !p.startsWith('/api/agents/cli/')) return next();
    const send = (code, body) => { res.statusCode = code; res.setHeader('content-type', 'application/json; charset=utf-8'); res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify(body)); };
    if (req.headers['sec-fetch-site'] === 'cross-site') return send(403, { error: 'cross-site' });
    if (!owner(req)) return send(403, { error: 'The terminal runs only on this computer.' });
    let body = {};
    if (req.method === 'POST') {
      if (!/^application\/json/i.test(String(req.headers['content-type'] || ''))) return send(415, { error: 'send JSON' });
      const r = await readJson(req);
      if (r.tooBig) return send(413, { error: 'request too large' });
      if (r.bad || typeof r.body !== 'object' || r.body === null) return send(400, { error: 'bad JSON' });
      body = r.body;
    }
    if (p === '/api/fs/grants' && req.method === 'GET') return send(200, { grants: grants.list() });
    if (p === '/api/fs/grants' && req.method === 'POST') { const r = grants.add(body.path); return r.error ? send(r.status, { error: r.error }) : send(200, { grants: grants.list() }); }
    if (p === '/api/fs/grants' && req.method === 'DELETE') { const r = grants.remove(url.searchParams.get('path') || ''); return r.error ? send(r.status, { error: r.error }) : send(200, { grants: grants.list() }); }
    if (p === '/api/fs/pick-folder' && req.method === 'POST') {
      const r = await pick();
      if (!r.path) return send(200, { cancelled: true, ...(r.error ? { error: r.error } : {}) });
      const g = grants.add(r.path);
      return g.error ? send(g.status, { error: g.error }) : send(200, { path: r.path, grants: grants.list() });
    }
    if ((p === '/api/fs/list' || p === '/api/fs/read') && req.method === 'GET') {
      const at = insideGrant(url.searchParams.get('path'), grants.list().map(g => g.path));
      if (!at) return send(403, { error: 'Not inside a granted folder.' });
      const st = statSync(at.real);
      if (p === '/api/fs/list') return st.isDirectory() ? send(200, { path: at.real, root: at.root, ...listDir(at.real) }) : send(400, { error: 'Not a folder.' });
      if (!st.isFile()) return send(400, { error: 'Not a file.' });
      if (st.size > MAX_READ) return send(413, { error: 'Files over 50 MB are not read here.' });
      res.statusCode = 200; res.setHeader('content-type', 'application/octet-stream'); res.setHeader('content-length', String(st.size)); res.setHeader('cache-control', 'no-store');
      createReadStream(at.real).on('error', () => res.destroy()).pipe(res);
      return undefined;
    }
    if (fsPath) return send(405, { error: 'method not allowed' });
    if (p === '/api/agents/cli/mcp' && req.method === 'GET') {
      try { return send(200, await mcp()); } catch (e) { return send(503, { error: 'the solv.* bridge did not load', detail: String((e && e.message) || e).slice(0, 200) }); }
    }
    if (!br) {
      if (!bin) return send(503, { error: 'pty_unavailable', hint: 'cargo build --release -p solvarium-cli-pty (in engine-rs)' });
      br = makeBridge({ bin });
    }
    const reply = (v) => {
      if (!v.ok) return send(v.status || 500, { error: v.error || 'terminal error' });
      const { re, ok, ...rest } = v;
      return send(200, rest);
    };
    const m = /^\/api\/agents\/cli\/sessions\/([^/]+)(\/(stream|input|resize))?$/.exec(p);
    if (p === '/api/agents/cli' && req.method === 'GET') return reply(await br.request('clis'));
    if (p === '/api/agents/cli/rescan' && req.method === 'POST') { // the sidecar reads PATH when it starts: a restart finds a CLI installed since, unless a session runs
      const l = await br.request('list');
      if (l.ok && !(l.sessions || []).some(x => x.state === 'running')) br.stop();
      return reply(await br.request('clis'));
    }
    if (p === '/api/agents/cli/sessions' && req.method === 'GET') return reply(await br.request('list'));
    if (p === '/api/agents/cli/sessions' && req.method === 'POST') {
      const cwd = String(body.cwd || '');
      if (cwd && !insideGrant(cwd, grants.list().map(g => g.path))) return send(403, { error: 'The working folder must be a granted folder.' });
      const cli = String(body.cli || ''), model = picks()[cli];
      const addDirs = Array.isArray(body.addDirs) ? [...new Set(body.addDirs.map(String))].slice(0, 8) : []; // granted folders the CLI may also read (@mentions)
      const gp = grants.list().map(g => g.path), outDir = addDirs.find(d => !insideGrant(d, gp));
      if (outDir !== undefined) return send(403, { error: 'Every extra folder must be a granted folder.' });
      const extra = addDirs.map(d => insideGrant(d, gp).real);
      return reply(await br.request('spawn', { cli, cwd, rows: int(body.rows), cols: int(body.cols), mcp: body.mcp === true, ...(typeof model === 'string' ? { model } : {}), ...(extra.length ? { addDirs: extra } : {}) }));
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
