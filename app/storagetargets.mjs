// I-05 Storage targets (F67 Targets tab): FTP / FTPS / SFTP / cloud destinations. Same pattern as modelsetup.mjs: the dev/preview server keeps them in
// app/storage-targets.local.json (gitignored, never in the project file or an export), and the page only sees "set" flags. A blank secret on save keeps the
// stored one; a secret is cleared only by name. A browser cannot open FTP or SFTP, so "Test connection" runs here.
// What the test really does (ASSUMED field list: Spider's F67 Web page is undocumented): FTP and implicit FTPS sign in over the FTP protocol and look for the
// remote folder; SFTP only reads the server's SSH banner (this build has no SSH client, so the key and the host key are stored but not used); a cloud target
// asks its endpoint with the bearer token. No upload is built here; Publish (F65) keeps its own HTTP target.
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import tls from 'node:tls';
import { keyHint } from './src/agent/models.js';

const FILE = fileURLToPath(new URL('./storage-targets.local.json', import.meta.url));
export const TYPES = ['ftp', 'ftps', 'sftp', 'cloud'];
/** this computer only: a loopback socket and no proxy header (a tunnel or proxy in front would make every client look local) */
export const isLocal = (req) => !req.headers['x-forwarded-for'] && !req.headers['x-real-ip'] && /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(req.socket.remoteAddress || '');
export const DEFAULT_PORT = { ftp: 21, ftps: 990, sftp: 22 };
const SECRETS = ['password', 'passphrase', 'token'];
const MAX = 50;
const text = (v, n = 200) => String(v == null ? '' : v).trim().slice(0, n);
const bad = (m) => { throw Object.assign(new Error(m), { status: 400 }); };

export function loadTargets(file = FILE) {
  let raw = {};
  try { raw = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}; } catch { raw = {}; }
  return { targets: Array.isArray(raw.targets) ? raw.targets.filter(t => t && TYPES.includes(t.type)) : [] };
}
function saveTargets(cfg, file) {
  writeFileSync(file + '.tmp', JSON.stringify(cfg, null, 2), { mode: 0o600 });
  renameSync(file + '.tmp', file);
}

/** What the browser may see: no password, passphrase or token; only whether each is set (and a hint of a long token). */
export function publicTargets(cfg) {
  return {
    types: TYPES,
    targets: cfg.targets.map(t => {
      const { password, passphrase, token, ...rest } = t;
      return { ...rest, passwordSet: !!password, passphraseSet: !!passphrase, tokenSet: !!token, tokenHint: keyHint(token) };
    }),
  };
}

const HOST = /^([A-Za-z0-9_]([A-Za-z0-9_.-]*[A-Za-z0-9_])?|[0-9A-Fa-f:]+)$/;
const loopback = (h) => /^(localhost|127\.\d+\.\d+\.\d+|::1)$/.test(h);

/** one target from a patch: validates, keeps blank secrets, resets the last test when the place or the user changes */
function build(cur, p) {
  const type = text(p.type || (cur && cur.type));
  if (!TYPES.includes(type)) bad('unknown target type ' + type);
  const name = text(p.name != null ? p.name : cur && cur.name, 80);
  if (!name) bad('a target needs a name');
  const next = { ...(cur || {}), id: cur ? cur.id : 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, type };
  const str = (k, n) => { if (p[k] != null) next[k] = text(p[k], n); else if (next[k] == null) next[k] = ''; };
  if (type === 'cloud') {
    str('url', 500); str('bucket', 200);
    let u; try { u = new URL(next.url); } catch { bad('the endpoint must be a full URL'); }
    if (!/^https?:$/.test(u.protocol) || (u.protocol === 'http:' && !loopback(u.hostname))) bad('the endpoint must be https (http only for this computer)');
    for (const k of ['host', 'port', 'user', 'folder', 'auth', 'keyFile', 'hostKey', 'mode']) delete next[k];
  } else {
    str('host', 253); str('user', 100); str('folder', 300);
    if (!HOST.test(next.host)) bad('the host is not a valid server name');
    const port = p.port != null && p.port !== '' ? Number(p.port) : next.port || DEFAULT_PORT[type];
    if (!Number.isInteger(port) || port < 1 || port > 65535) bad('the port must be a number from 1 to 65535');
    next.port = port;
    if (/[\r\n\0]/.test(next.folder + next.user)) bad('the user and folder cannot hold line breaks');
    if (type === 'sftp') { str('keyFile', 300); str('hostKey', 128); next.auth = p.auth === 'key' || (p.auth == null && next.auth === 'key') ? 'key' : 'password'; if (next.hostKey && !/^[A-Za-z0-9+/=:]+$/.test(next.hostKey)) bad('the host key fingerprint has characters it cannot hold'); }
    else for (const k of ['auth', 'keyFile', 'hostKey']) delete next[k];
    // I-05: FTP data connection, passive (default, works behind a firewall) or active (the server connects back)
    if (type === 'ftp') next.mode = (p.mode != null ? p.mode : next.mode) === 'active' ? 'active' : 'passive'; else delete next.mode;
    delete next.url; delete next.bucket;
  }
  // a stored secret goes only to the place it was saved for: a changed destination keeps none unless the request brings a different one
  // a host key pinned for one server is not the key of another: moving host or port drops the pin unless the request brings a new one
  if (cur && (p.hostKey == null || p.hostKey === cur.hostKey) && (cur.host !== next.host || cur.port !== next.port)) next.hostKey = '';
  // I-05: the day a host key was pinned ("trusted 13/10/26"): set when the key is new or changed, dropped with it
  if (type !== 'sftp' || !next.hostKey) delete next.hostKeyAt; else if (!cur || cur.hostKey !== next.hostKey) next.hostKeyAt = new Date().toISOString();
  const dest = (t) => [t.type, t.host, t.port, t.user, t.url, t.bucket, t.keyFile].join('|'), moved = cur && dest(cur) !== dest(next);
  for (const k of SECRETS) {
    const given = typeof p[k] === 'string' && p[k] !== '';
    if (given && /[\r\n\0]/.test(p[k])) bad('the ' + k + ' cannot hold line breaks');
    if (moved && !given) delete next[k];
    if (given) next[k] = p[k].slice(0, 2000);
    if (Array.isArray(p.clear) && p.clear.includes(k)) delete next[k];
    if ((k === 'token') !== (type === 'cloud') && k !== 'passphrase') delete next[k];
  }
  if (type !== 'sftp') delete next.passphrase;
  const where = (t) => [t.type, t.host, t.port, t.user, t.folder, t.url, t.bucket, t.keyFile].join('|');
  if (!cur || where(cur) !== where(next) || SECRETS.some(k => typeof p[k] === 'string' && p[k] !== '')) delete next.lastTest;
  return next;
}

/** { target: {id?, ...fields, password?, clear?: [names]} } saves one; { delete: id } removes one. Throws {status:400} on bad input. */
export function applyTargetPatch(cfg, patch) {
  const out = { targets: cfg.targets.map(t => ({ ...t })) };
  if (patch.delete != null) {
    if (!out.targets.some(t => t.id === patch.delete)) bad('unknown target');
    out.targets = out.targets.filter(t => t.id !== patch.delete);
    return out;
  }
  const p = patch.target;
  if (!p || typeof p !== 'object') bad('nothing to save');
  const at = p.id != null ? out.targets.findIndex(t => t.id === p.id) : -1;
  if (p.id != null && at < 0) bad('unknown target');
  const next = build(at >= 0 ? out.targets[at] : null, p);
  if (out.targets.some(t => t.id !== next.id && t.name.toLowerCase() === next.name.toLowerCase())) bad('another target already has this name');
  if (at >= 0) out.targets[at] = next; else if (out.targets.length >= MAX) bad('at most ' + MAX + ' targets'); else out.targets.push(next);
  return out;
}

// ------------------------------------------------------------------------------------------------------------------ test connection
/** an FTP control connection: send(cmd) -> { code, text } of the full (possibly multi-line) reply; the password goes out on the socket only */
function ftpSession(sock, ms) {
  let buf = '', fail = null, wake = null;
  const poke = () => { if (wake) { const w = wake; wake = null; w(); } };
  sock.setEncoding('utf8');
  sock.on('data', d => { buf += d; poke(); });
  sock.on('error', e => { fail = e; poke(); });
  sock.on('close', () => { fail = fail || new Error('the server closed the connection'); poke(); });
  const whole = () => { // a reply is one line "NNN text", or "NNN-" lines up to the line "NNN text"
    const m = /^(\d{3})([ -])/.exec(buf); if (!m) return null;
    const hit = (m[2] === ' ' ? /^[^\r\n]*\r\n/ : new RegExp('\\r\\n' + m[1] + ' [^\\r\\n]*\\r\\n')).exec(buf); if (!hit) return null;
    const end = hit.index + hit[0].length, line = buf.slice(0, end);
    buf = buf.slice(end);
    return { code: +m[1], text: line.replace(/\r\n/g, ' ').slice(4).trim() };
  };
  const reply = () => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('no answer in ' + ms / 1000 + ' s')), ms);
    const look = () => {
      if (buf.includes('\r\n') && !/^\d{3}[ -]/.test(buf)) { clearTimeout(timer); return reject(new Error('the server does not speak FTP')); }
      const r = whole();
      if (r) { clearTimeout(timer); resolve(r); } else if (fail) { clearTimeout(timer); reject(fail); } else wake = look;
    };
    look();
  });
  return { reply, send: (cmd) => { sock.write(cmd + '\r\n'); return reply(); } };
}

/** I-05: names in the folder over a passive data connection (NLST); null when the server will not say. The address in the 227 reply is ignored on purpose: a server could point it elsewhere. */
async function countFiles(f, host, ms) {
  const p = await f.send('PASV'), m = /\((\d+),(\d+),(\d+),(\d+),(\d+),(\d+)\)/.exec(p.text);
  if (p.code !== 227 || !m) return null;
  const data = net.connect({ host, port: m[5] * 256 + +m[6] });
  const list = new Promise(res => { let b = ''; data.setEncoding('utf8'); data.on('data', d => { b += d; }); data.on('end', () => res(b)); data.on('error', () => res(null)); data.setTimeout(ms, () => { data.destroy(); res(null); }); });
  const r = await f.send('NLST');
  if (r.code >= 400) { data.destroy(); return null; }
  const names = await list; await f.reply().catch(() => {});
  return names == null ? null : names.split(/\r?\n/).filter(Boolean).length;
}

export async function probeFtp(t, { connect = (o, cb) => (t.type === 'ftps' ? tls.connect({ ...o, servername: o.host }, cb) : net.connect(o, cb)), ms = 8000 } = {}) {
  const sock = await new Promise((resolve, reject) => {
    const s = connect({ host: t.host, port: t.port }, () => resolve(s));
    s.setTimeout(ms, () => { s.destroy(); reject(new Error('no answer in ' + ms / 1000 + ' s')); });
    s.once('error', reject);
  });
  try {
    const f = ftpSession(sock, ms), hello = await f.reply();
    if (hello.code !== 220) return { ok: false, detail: 'The server did not greet as an FTP server (' + hello.code + ').' };
    let r = await f.send('USER ' + (t.user || 'anonymous'));
    if (r.code === 331) r = await f.send('PASS ' + (t.password || ''));
    if (r.code !== 230) return { ok: false, detail: 'Sign-in refused (' + r.code + '). Check the user and the password.' };
    let found = '';
    if (t.folder) { const c = await f.send('CWD ' + t.folder); if (c.code !== 250) return { ok: false, detail: 'Signed in, but the folder ' + t.folder + ' cannot be opened (' + c.code + ').' }; found = ' · folder ' + t.folder + ' found'; if (t.type === 'ftp' && t.mode !== 'active') { const n = await countFiles(f, t.host, 3000).catch(() => null); if (n != null) found += ' · ' + n + (n === 1 ? ' file' : ' files'); } }
    await f.send('QUIT').catch(() => {});
    return { ok: true, level: 'login', detail: 'Signed in as ' + (t.user || 'anonymous') + found + (t.type === 'ftp' ? ' · plain FTP sends the password unencrypted' : '') };
  } finally { sock.destroy(); }
}

export async function probeSsh(t, { ms = 8000 } = {}) {
  const sock = await new Promise((resolve, reject) => { const s = net.connect({ host: t.host, port: t.port }, () => resolve(s)); s.setTimeout(ms, () => { s.destroy(); reject(new Error('no answer in ' + ms / 1000 + ' s')); }); s.once('error', reject); });
  try {
    const banner = await new Promise((resolve, reject) => {
      let b = ''; sock.setEncoding('utf8'); sock.on('data', d => { b += d; const m = b.match(/^SSH-[^\r\n]*/m); if (m) resolve(m[0].slice(0, 80)); });
      sock.on('close', () => reject(new Error('the server closed the connection'))); sock.on('error', reject);
    });
    return { ok: true, level: 'reach', detail: 'The server answers: ' + banner + '. The sign-in and the host key were not tested: this build has no SSH client.' };
  } finally { sock.destroy(); }
}

export async function probeCloud(t, { fetchImpl = globalThis.fetch, ms = 8000 } = {}) {
  const url = t.url.replace(/\/+$/, '') + (t.bucket ? '/' + encodeURIComponent(t.bucket) : ''), headers = t.token ? { Authorization: 'Bearer ' + t.token } : {};
  let r = await fetchImpl(url, { method: 'HEAD', headers, signal: AbortSignal.timeout(ms), redirect: 'manual' });
  if (r.status === 405 || r.status === 501) r = await fetchImpl(url, { method: 'GET', headers, signal: AbortSignal.timeout(ms), redirect: 'manual' });
  if (r.status === 401 || r.status === 403) return { ok: false, detail: 'The server refused the token (' + r.status + ').' };
  if (r.status >= 200 && r.status < 400) return { ok: true, level: 'login', detail: 'The endpoint answers ' + r.status + (t.token ? ' to the token' : '') + '.' };
  return { ok: false, detail: 'The endpoint answers ' + r.status + '.' };
}

/** runs the test for a merged target; never throws, never puts a secret in the text */
export async function testTarget(t, deps = {}) {
  const t0 = Date.now();
  let out;
  try { out = t.type === 'cloud' ? await probeCloud(t, deps) : t.type === 'sftp' ? await probeSsh(t, deps) : await probeFtp(t, deps); }
  catch (e) { out = { ok: false, detail: String(e && e.code === 'ECONNREFUSED' ? 'Connection refused.' : e && e.code === 'ENOTFOUND' ? 'The host name is not known.' : (e && e.message) || e).replace(/[\r\n]+/g, ' ').slice(0, 200) }; }
  let detail = out.detail;
  for (const k of SECRETS) if (t[k] && t[k].length > 2) detail = detail.split(t[k]).join('***');
  return { ...out, detail, ms: Date.now() - t0, at: new Date().toISOString() };
}

// ------------------------------------------------------------------------------------------------------------------ middleware
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > 1e5) { reject(new Error('body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(new Error('bad JSON')); } });
    req.on('error', reject);
  });
}

export function storageTargetsMiddleware(file = process.env.SCHEDMATE_TARGETS_FILE || FILE, deps = {}, allow = isLocal) {
  return async function serve(req, res, next) {
    const url = new URL(req.url, 'http://local');
    if (!url.pathname.startsWith('/api/storage-targets')) return next();
    const send = (code, j) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(j)); };
    const site = req.headers['sec-fetch-site'];
    if ((site && site !== 'same-origin' && site !== 'none') || !allow(req)) return send(403, { error: 'This computer only' });
    try {
      const cfg = loadTargets(file);
      if (url.pathname === '/api/storage-targets' && req.method === 'GET') return send(200, publicTargets(cfg));
      const body = req.method === 'GET' ? {} : await readBody(req);
      if (url.pathname === '/api/storage-targets' && (req.method === 'PUT' || req.method === 'DELETE')) {
        const next = applyTargetPatch(cfg, req.method === 'DELETE' ? { delete: url.searchParams.get('id') } : body);
        saveTargets(next, file);
        const savedId = req.method === 'PUT' ? body.target.id || (next.targets.find(t => !cfg.targets.some(c => c.id === t.id)) || {}).id : undefined;
        return send(200, { ...publicTargets(next), ...(savedId ? { savedId } : {}) });
      }
      if (url.pathname === '/api/storage-targets/test' && req.method === 'POST') {
        const stored = body.id != null ? cfg.targets.find(t => t.id === body.id) : null;
        if (body.id != null && !stored) return send(400, { error: 'unknown target' });
        const merged = build(stored, body.target && typeof body.target === 'object' ? { ...body.target, id: undefined } : {});
        const r = await testTarget(merged, deps);
        if (stored && !body.target) { const next = { targets: loadTargets(file).targets.map(t => (t.id === stored.id ? { ...t, lastTest: { at: r.at, ok: r.ok, level: r.level || '', detail: r.detail, ms: r.ms } } : t)) }; saveTargets(next, file); return send(200, { ...r, cfg: publicTargets(next) }); }
        return send(200, r);
      }
      return send(404, { error: 'not found' });
    } catch (e) {
      return send(e.status || 502, { error: e.message });
    }
  };
}

export const storageTargets = {
  name: 'storage-targets',
  configureServer(s) { s.middlewares.use(storageTargetsMiddleware()); },
  configurePreviewServer(s) { s.middlewares.use(storageTargetsMiddleware()); },
};
