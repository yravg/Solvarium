// RS-SVC.2 parity gate: the Rust API (engine-rs/crates/solvarium-server) against the Node API (server/index.mjs), the reference.
// Builds the release binary (SKIP, exit 0, without cargo), starts `node server/index.mjs <tmp>/node.db` and the Rust binary on
// <tmp>/rs.db on two free ports with the same env, then sends every step of app/scripts/server-rs/*.mjs to both and compares
// status, content-type, the security / cache / encoding headers, the Set-Cookie attribute sets (values masked) and the body (gzip
// undone; JSON with ISO times, uuids and long tokens masked, plus the keys a step lists in `mask`; byte-equal when nothing was masked).
// A Rust answer 501 {"error":"Not ported to Rust yet."} is a GAP, not a failure (SERVER_RS_STRICT=1 makes it one: the cut-over bar).
// Also: the Rust route table equals Node's handler.routes row by row, "not ported: N of M routes" (informational), and the shared
// database: same schema from the same migration files, a Node-migrated file opens in Rust with nothing re-applied, and the reverse.
// Step: { name, method, path, headers?, body? (JSON) | raw? (string / Buffer), as? (cookie-jar label), repeat?, mask?: [keys],
//         expect? (the status Node must give) } or { name, sql } (run on both database files) or { name, query } (its rows, ISO
//         times and uuids masked, are the same in both files) or { name, mail: '<address>' } (the
//         last mail to that address, codes and tokens masked, is the same text on both). Header values may use {host}. Strings in
//         path, headers and body may use {mail:code|signin|reset|invite:<address>} (from that server's last mail to the address),
//         {uid:<address>}, {org:<account name>}, {sql:<query>} (first column; from that server's database) and {session:<label>} (that jar's sm_session), so
//         each server gets its own secrets and ids.
// Outbound HTTPS (RS-SVC.3b): Node hardcodes the resend / postmark / Google token URLs and has no override, so neither server can be
// pointed at a fake from outside. Instead app/scripts/server-rs/outbound.json holds the exact wire requests and the callback outcomes:
// here Node's own code (mail.mjs over fetchTransport, the Google callback of createApp over global fetch) runs in-process against a
// local fake with only the provider host swapped, and must equal the file (WRITE_OUTBOUND=1 rewrites it from Node); then
// `cargo test --release --test outbound` sends Rust's requests to its own local fake and checks them against the same file.
// A scenario may export `cross` = [{ as, email, password, reads? }]: after the run, the other server opens each database file, signs in with
// that password and reads /api/auth/me with the first server's session (equal byte for byte); reads [{ keep, path }] must equal the step with that `keep`.
// Every step gets its own X-Forwarded-For (the gate runs with SCHEDMATE_TRUST_PROXY=1) unless it sets one, so the address limits
// trip only where a step means them to. Mail goes to the server log (MAIL_PROVIDER=console-full); the logs are kept per server.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer, request } from 'node:http';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const engine = join(root, 'engine-rs');
const STRICT = process.env.SERVER_RS_STRICT !== '0';
const NOT_PORTED = '{"error":"Not ported to Rust yet."}';
const COMPARED = ['content-type', 'cache-control', 'content-encoding', 'vary', 'retry-after', 'location', 'content-disposition',
  'content-security-policy', 'x-solv-admin', 'x-content-type-options', 'x-frame-options', 'referrer-policy',
  'cross-origin-resource-policy', 'permissions-policy', 'strict-transport-security', 'x-accel-buffering'];
let failed = 0;
const ok = (cond, label) => { console.log((cond ? 'PASS  ' : 'FAIL  ') + label); if (!cond) failed++; return cond; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const exe = process.platform === 'win32' ? 'cargo.exe' : 'cargo';
const home = join(homedir(), '.cargo', 'bin', exe);
const cargo = spawnSync('cargo', ['--version']).status === 0 ? 'cargo' : existsSync(home) ? home : null;
if (!cargo) { console.log('SKIP  test-server-rs: no cargo on PATH or in ~/.cargo/bin (install Rust with rustup)'); process.exit(0); }
const build = spawnSync(cargo, ['build', '--release', '--quiet', '-p', 'solvarium-server', '--manifest-path', join(engine, 'Cargo.toml')], { stdio: 'inherit' });
if (build.status !== 0) { console.log('FAIL  cargo build --release -p solvarium-server'); process.exit(1); }
const bin = join(resolve(process.env.CARGO_TARGET_DIR || join(engine, 'target')), 'release', 'solvarium-server' + (process.platform === 'win32' ? '.exe' : ''));

// ---- the route table: Rust's hand-kept list against Node's
const rsRoutes = JSON.parse(spawnSync(bin, ['--routes'], { encoding: 'utf8' }).stdout || '[]');
const { createApp } = await import(pathToFileURL(join(root, 'server', 'index.mjs')).href);
const { openDb } = await import(pathToFileURL(join(root, 'server', 'db', 'index.mjs')).href);
const { migrationIds } = await import(pathToFileURL(join(root, 'server', 'db', 'migrate.mjs')).href);
const mem = await openDb(':memory:');
const nodeRoutes = createApp({ db: mem }).routes.map(([method, re, , signedIn]) => ({ method, pattern: re.source + (re.flags ? '/' + re.flags : ''), signedIn: !!signedIn }));
await mem.close();
const row = (r) => r ? `${r.method} ${r.pattern}${r.signedIn ? ' (signed in)' : ''}` : '(none)';
let drift = nodeRoutes.length ? -1 : 0;
for (let i = 0; drift === -1 && i < Math.max(nodeRoutes.length, rsRoutes.length); i++) if (row(nodeRoutes[i]) !== row(rsRoutes[i])) drift = i;
ok(drift === -1, `route table: Rust = Node (${nodeRoutes.length} routes, order, method, pattern, signed in)` +
  (drift === -1 ? '' : `: first difference at #${drift}: Node ${row(nodeRoutes[drift])} / Rust ${row(rsRoutes[drift])} (engine-rs/crates/solvarium-server/src/routes.rs)`));
const notPorted = rsRoutes.filter((r) => !r.ported);
console.log(`not ported: ${notPorted.length} of ${rsRoutes.length} routes`);
const genCheck = spawnSync(process.execPath, ['--no-warnings', join(here, 'gen-server-rs-data.mjs'), '--check'], { encoding: 'utf8' });
ok(genCheck.status === 0, `server-rs data equals the JS sources (gen-server-rs-data.mjs --check)` + (genCheck.status === 0 ? '' : '\n' + (genCheck.stdout || genCheck.stderr).trim()));

// ---- two servers, same env
const tmp = mkdtempSync(join(tmpdir(), 'server-rs-'));
const base = { ...process.env };
for (const k of ['DATABASE_URL', 'NODE_ENV', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'SOLV_DEMO_USERS', 'TRUST_PROXY', 'MAIL_API_KEY', 'MAIL_FROM', 'SCHEDMATE_DATA_DIR', 'SCHEDMATE_AI_SECRET', 'SOLVARIUM_ROOT', 'PORT']) delete base[k];
const env = { ...base, SCHEDMATE_SIGNUP: 'open', APP_URL: 'http://localhost:33033', MAIL_PROVIDER: 'console-full', SCHEDMATE_TRUST_PROXY: '1', SCHEDMATE_BASE_DOMAIN: 'solvarium.test' };
// RS-SVC slice 3: an operator for the /api/ops usage routes, and a backup folder (two backups in the 7-day window, one older,
// one name that is not a backup, a restore log) so the summary's `backups` (backupStatus of server/backup.mjs) is compared.
env.SCHEDMATE_OPERATORS = ' Ops@Account.test ,';
env.SCHEDMATE_BACKUP_DIR = join(tmp, 'backups');
{
  const dir = env.SCHEDMATE_BACKUP_DIR, day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
  mkdirSync(dir);
  writeFileSync(join(dir, `schedmate-${day(0)}.db`), Buffer.alloc(3000));
  writeFileSync(join(dir, `schedmate-${day(1)}.dump.enc`), Buffer.alloc(70000));
  writeFileSync(join(dir, `schedmate-${day(10)}.db`), Buffer.alloc(10));
  writeFileSync(join(dir, 'notes.txt'), 'not a backup');
  writeFileSync(join(dir, 'restore-tests.jsonl'), JSON.stringify({ at: day(9) + 'T01:00:00.000Z', pass: false }) + '\n' + JSON.stringify({ at: new Date().toISOString(), backup: `schedmate-${day(0)}.db`, pass: true, tables: 12 }) + '\n');
}
const freePort = () => new Promise((res, rej) => { const s = createServer(); s.on('error', rej); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });
const nodeDb = join(tmp, 'node.db'), rsDb = join(tmp, 'rs.db');
const live = [];

function start(label, cmd, args, port, more = {}) {
  const child = spawn(cmd, args, { cwd: root, env: { ...env, PORT: String(port), ...more }, stdio: ['ignore', 'pipe', 'pipe'] });
  const s = { label, child, port, host: `127.0.0.1:${port}`, log: [], jars: {}, sse: {}, db: args[args.length - 1] };
  child.stdout.on('data', (d) => s.log.push(String(d)));
  child.stderr.on('data', (d) => s.log.push(String(d)));
  live.push(s);
  return s;
}
const running = (s) => s.child.exitCode === null && s.child.signalCode === null;
async function stop(s) {
  for (const h of Object.values(s.sse || {})) h.close();
  s.sse = {};
  if (running(s)) {
    await new Promise((r) => {
      const t = setTimeout(() => { if (running(s)) try { s.child.kill('SIGKILL'); } catch {} }, 1500);
      s.child.once('exit', () => { clearTimeout(t); r(); });
      s.child.kill();
    });
  }
}
async function ready(s) {
  for (let i = 0; i < 300 && running(s); i++) {
    try { if ((await send(s, { method: 'GET', path: '/health' })).status === 200) return true; } catch { /* not up yet */ }
    await sleep(100);
  }
  console.log(`FAIL  ${s.label} did not answer /health:\n${s.log.join('')}`);
  return false;
}
async function shutdown(code) {
  for (const s of live) await stop(s);
  if (process.env.KEEP !== '1') rmSync(tmp, { recursive: true, force: true }); else console.log('kept ' + tmp);
  process.exit(code);
}

function send(s, step, extra = {}) {
  return new Promise((resolveReply, reject) => {
    const headers = {};
    for (const [k, v] of Object.entries(step.headers || {})) headers[k.toLowerCase()] = String(v).replaceAll('{host}', s.host);
    let body = null;
    if (step.raw !== undefined) body = Buffer.isBuffer(step.raw) ? step.raw : Buffer.from(String(step.raw));
    else if (step.body !== undefined) { body = Buffer.from(JSON.stringify(step.body)); headers['content-type'] ??= 'application/json'; }
    if (body && headers['content-length'] === undefined && headers['transfer-encoding'] === undefined) headers['content-length'] = String(body.length);
    headers.host ??= s.host;
    for (const [k, v] of Object.entries(extra)) headers[k] ??= v;
    let done = false;
    const req = request({ host: '127.0.0.1', port: s.port, method: step.method, path: step.path, headers, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { done = true; resolveReply({ status: res.statusCode, headers: res.headers, raw: Buffer.concat(chunks) }); });
      res.on('error', (e) => { if (!done) reject(e); });
    });
    req.on('error', (e) => { if (!done) reject(e); }); // a server that answered early (413) may reset the rest of the upload
    req.end(body || undefined);
  });
}

// ---- comparison
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{24,}$/, RIDS = /\b[a-z][0-9a-f]{16}\b/g, UUIDS = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const digits = (v) => (typeof v === 'number' ? 'N' : typeof v === 'string' ? (/^(?:[A-Z]{1,4}-)?[0-9a-f]{6,}$/i.test(v) ? '<hex>' : v.replace(/\d+/g, 'N')) : v);
function mask(v, keys, key) {
  if (key === 'passcode' && typeof v === 'string') return '<passcode>'; // EXT-009: a server-made passcode is random and never compared
  if (key !== undefined && keys.includes(key)) return digits(v);
  if (typeof v === 'string') return ISO.test(v) ? '<iso>' : UUID.test(v) ? '<uuid>' : TOKEN.test(v) ? '<token>' : v.replace(UUIDS, '<uuid>').replace(RIDS, '<rid>');
  if (Array.isArray(v)) return v.map((x) => mask(x, keys));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mask(x, keys, k)]));
  return v;
}
const cookieShape = (list) => (list || []).map((c) => {
  const [nv, ...attrs] = c.split(';').map((x) => x.trim());
  const name = nv.split('=')[0];
  return `${name}=${nv.slice(name.length + 1) ? '<v>' : ''}; ${attrs.sort().join('; ')}`;
}).sort();
// RS-SVC slice 3: a ZIP answer (the data export) is compared entry by entry (name, then the text, masked like a JSON body when the
// entry is JSON, ISO times masked in other text): fflate and flate2 deflate the same bytes differently.
const { unzipSync } = createRequire(join(root, 'app', 'package.json'))('fflate');
function zipView(raw, keys) {
  let files; try { files = unzipSync(new Uint8Array(raw)); } catch (e) { return `<broken zip: ${e.message}>`; }
  return Object.entries(files).map(([name, bytes]) => {
    const text = Buffer.from(bytes).toString('utf8');
    let json; try { json = name.endsWith('.json') ? JSON.parse(text) : undefined; } catch { json = undefined; }
    const masked = json === undefined ? text.replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z/g, '<iso>') : JSON.stringify(mask(json, keys), null, 2);
    return `== ${name}\n${json !== undefined && masked === JSON.stringify(json, null, 2) ? text : masked}`;
  }).join('\n');
}
function view(r, keys) {
  let raw = r.raw;
  if (/\bgzip\b/.test(r.headers['content-encoding'] || '')) { try { raw = gunzipSync(raw); } catch { raw = Buffer.from('<broken gzip>'); } }
  const text = /zip/.test(r.headers['content-type'] || '') ? zipView(raw, keys)
    : /application\/pdf/.test(r.headers['content-type'] || '') ? (raw.subarray(0, 5).toString('latin1') === '%PDF-' && raw.includes(Buffer.from('%%EOF')) ? '<pdf ok>' : '<bad pdf>')
    : raw.toString('utf8');
  let json; try { json = /json/.test(r.headers['content-type'] || '') && text ? JSON.parse(text) : undefined; } catch { json = undefined; }
  const ct = r.headers['content-type'] || '';
  const masked = json !== undefined ? JSON.stringify(mask(json, keys))
    : /(?:event-stream|text\/csv)/.test(ct) ? text.replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z/g, '<iso>') : text;
  const headers = Object.fromEntries(COMPARED.filter((h) => r.headers[h] !== undefined).map((h) => [h, keys.includes(h) ? digits(r.headers[h]) : r.headers[h]]));
  return { status: r.status, headers, cookies: cookieShape(r.headers['set-cookie']), body: json !== undefined && masked === JSON.stringify(json) ? text : masked };
}
function differences(a, b) {
  const out = [];
  if (a.status !== b.status) out.push(`status ${a.status} / ${b.status}`);
  for (const h of new Set([...Object.keys(a.headers), ...Object.keys(b.headers)])) if (a.headers[h] !== b.headers[h]) out.push(`${h}: ${a.headers[h]} / ${b.headers[h]}`);
  if (JSON.stringify(a.cookies) !== JSON.stringify(b.cookies)) out.push(`set-cookie ${JSON.stringify(a.cookies)} / ${JSON.stringify(b.cookies)}`);
  if (a.body !== b.body) out.push(`body ${a.body.slice(0, 300)} / ${b.body.slice(0, 300)}`);
  return out;
}
function keepCookies(s, label, r) {
  if (!label) return;
  const jar = (s.jars[label] ||= new Map());
  for (const c of r.headers['set-cookie'] || []) {
    const [nv] = c.split(';'), name = nv.split('=')[0].trim(), value = nv.slice(nv.indexOf('=') + 1);
    if (!value || /;\s*max-age=0\b/i.test(c)) jar.delete(name); else jar.set(name, value);
  }
}
const jarOf = (s, label) => { const jar = label && s.jars[label]; return jar && jar.size ? [...jar].map(([k, v]) => `${k}=${v}`).join('; ') : null; };
const q = (file, sql) => { const d = new DatabaseSync(file); try { return d.prepare(sql).all(); } finally { d.close(); } };
function runSql(file, sql) { const d = new DatabaseSync(file); try { d.exec('PRAGMA busy_timeout = 5000;'); d.exec(sql); } finally { d.close(); } }

// ---- per-server secrets and ids: {mail:<kind>:<address>}, {uid:<address>}, {org:<name>}
const MAIL = { code: /sign-in code: (\d{6})/, signin: /login\?signin=([\w-]+)/, reset: /login\?reset=([\w-]+)/, invite: /login\?invite=([\w-]+)/ };
const lastMail = (s, to) => { const all = s.log.join(''), at = all.lastIndexOf(`mail to ${to}\n`); return at < 0 ? null : all.slice(at).split(/\n(?=mail to |mail not configured)/)[0]; };
const one = (file, sql, arg) => { const d = new DatabaseSync(file); try { return d.prepare(sql).get(arg); } finally { d.close(); } };
async function fill(s, v) {
  if (typeof v === 'string') {
    let out = v;
    for (const [all, kind, arg] of v.matchAll(/\{(mail:\w+|uid|org|session|sql|kept):([^}]+)\}/g)) {
      let got;
      if (kind === 'session') got = s.jars[arg]?.get('sm_session');
      else if (kind === 'uid') got = one(s.db, 'SELECT id FROM users WHERE email = ?', arg)?.id;
      else if (kind === 'org') got = one(s.db, 'SELECT id FROM accounts WHERE name = ? ORDER BY id DESC', arg)?.id;
      else if (kind === 'sql') got = Object.values(q(s.db, arg)[0] || {})[0] ?? undefined;
      else if (kind === 'kept') { const [k, ...p] = arg.split('.'); try { got = p.reduce((o, f) => o?.[f], JSON.parse(s.kept?.[k]?.raw?.toString('utf8') || '{}')); } catch {} }
      else for (let i = 0; i < 50 && got === undefined; i++) { got = (MAIL[kind.slice(5)].exec(lastMail(s, arg) || '') || [])[1]; if (got === undefined) await sleep(40); }
      out = out.replace(all, got === undefined ? '<missing>' : String(got));
    }
    return out;
  }
  if (Array.isArray(v)) return Promise.all(v.map((x) => fill(s, x)));
  if (v && typeof v === 'object' && !Buffer.isBuffer(v)) return Object.fromEntries(await Promise.all(Object.entries(v).map(async ([k, x]) => [k, await fill(s, x)])));
  return v;
}
const filled = async (s, st) => ({ ...st, path: await fill(s, st.path), headers: await fill(s, st.headers), body: await fill(s, st.body) });
const maskMail = (m) => m && m.replace(/\b\d{6}\b/g, '<code>').replace(/=[\w-]{24,}/g, '=<token>');

function openSse(s, step, extra = {}) {
  return new Promise((resolveReply, reject) => {
    const headers = { host: s.host, ...extra };
    for (const [k, v] of Object.entries(step.headers || {})) headers[k.toLowerCase()] = String(v).replaceAll('{host}', s.host);
    const req = request({ host: '127.0.0.1', port: s.port, method: 'GET', path: step.path, headers, agent: false }, (res) => {
      let buf = '', ended = false;
      const frames = [], waiters = [];
      const push = (f) => { const w = waiters.shift(); if (w) w(f); else frames.push(f); };
      res.setEncoding('utf8');
      res.on('data', (c) => {
        buf += c;
        for (let at = buf.indexOf('\n\n'); at >= 0; at = buf.indexOf('\n\n')) {
          push(buf.slice(0, at));
          buf = buf.slice(at + 2);
        }
      });
      res.on('end', () => { ended = true; while (waiters.length) waiters.shift()(null); });
      res.on('error', () => { ended = true; while (waiters.length) waiters.shift()(null); });
      const next = (ms) => frames.length ? Promise.resolve(frames.shift()) : ended ? Promise.resolve(null) : new Promise((r) => {
        const t = setTimeout(() => { const i = waiters.indexOf(fn); if (i >= 0) waiters.splice(i, 1); r('<timeout>'); }, ms);
        const fn = (v) => { clearTimeout(t); r(v); };
        waiters.push(fn);
      });
      resolveReply({ status: res.statusCode, headers: res.headers, next, close: () => { try { req.destroy(); res.destroy(); } catch {} } });
    });
    req.on('error', reject);
    req.end();
  });
}
function maskSseFrame(f, keys) {
  if (typeof f !== 'string') return String(f);
  return f.split('\n').map((line) => {
    if (!line.startsWith('data: ')) return line;
    try { return 'data: ' + JSON.stringify(mask(JSON.parse(line.slice(6)), keys)); } catch { return line; }
  }).join('\n');
}

let n = 0, steps = 0, gaps = 0;
async function step(st, nodeS, rsS) {
  if (st.sseOpen) {
    n++; steps++;
    const xff = `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
    const extra = (s) => ({ 'x-forwarded-for': xff, ...(jarOf(s, st.as) ? { cookie: jarOf(s, st.as) } : {}) });
    const [a, b] = await Promise.all([openSse(nodeS, await filled(nodeS, st), extra(nodeS)), openSse(rsS, await filled(rsS, st), extra(rsS))]);
    nodeS.sse[st.sseOpen] = a; rsS.sse[st.sseOpen] = b;
    const h = (r) => Object.fromEntries(COMPARED.filter((k) => r.headers[k] !== undefined).map((k) => [k, r.headers[k]]));
    const same = a.status === (st.expect ?? 200) && a.status === b.status && JSON.stringify(h(a)) === JSON.stringify(h(b));
    ok(same, `${st.name}: SSE ${a.status}` + (same ? '' : ` -- Node ${a.status} ${JSON.stringify(h(a))} / Rust ${b.status} ${JSON.stringify(h(b))}`));
    return;
  }
  if (st.sseRead) {
    steps++;
    const count = st.count || 1, ms = st.timeoutMs || 5000, keys = st.mask || [];
    const readN = async (h) => { const out = []; for (let i = 0; i < count; i++) out.push(maskSseFrame(await h.next(ms), keys)); return out; };
    const [a, b] = await Promise.all([readN(nodeS.sse[st.sseRead]), readN(rsS.sse[st.sseRead])]);
    const same = JSON.stringify(a) === JSON.stringify(b) && !a.includes('<timeout>') && !a.includes('null');
    ok(same, `${st.name}: ${count} SSE frame(s)` + (same ? '' : ` -- Node / Rust differ:\n  N: ${JSON.stringify(a)}\n  R: ${JSON.stringify(b)}`));
    return;
  }
  if (st.sseClose) {
    nodeS.sse[st.sseClose]?.close(); rsS.sse[st.sseClose]?.close();
    delete nodeS.sse[st.sseClose]; delete rsS.sse[st.sseClose];
    await sleep(120);
    return;
  }
  if (st.sql) { runSql(nodeDb, st.sql); runSql(rsDb, st.sql); console.log(`SETUP ${st.name}`); return; }
  if (st.query) {
    steps++;
    const [a, b] = [nodeDb, rsDb].map((f) => JSON.stringify(mask(q(f, st.query), [])));
    ok(a === b, `${st.name}: ${JSON.parse(a).length} rows` + (a === b ? '' : ` -- Node / Rust differ:\n${a}\n${b}`));
    return;
  }
  if (st.mail) {
    steps++;
    let a = null, b = null;
    for (let i = 0; i < 50 && (!a || !b); i++) { a = lastMail(nodeS, st.mail); b = lastMail(rsS, st.mail); if (!a || !b) await sleep(40); }
    ok(!!a && maskMail(a) === maskMail(b), `${st.name}: mail text` + (a && maskMail(a) === maskMail(b) ? '' : ` -- Node / Rust differ:\n${maskMail(a)}\n---\n${maskMail(b)}`));
    return;
  }
  for (let i = 0; i < (st.repeat || 1); i++) {
    const name = st.name + (st.repeat ? ` #${i + 1}` : ''), keys = st.mask || [];
    n++; steps++;
    const xff = `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
    const extra = (s) => ({ 'x-forwarded-for': xff, ...(jarOf(s, st.as) ? { cookie: jarOf(s, st.as) } : {}) });
    let a, b;
    try { a = await send(nodeS, await filled(nodeS, st), extra(nodeS)); b = await send(rsS, await filled(rsS, st), extra(rsS)); } catch (e) { ok(false, `${name}: request failed: ${e.message}`); continue; }
    keepCookies(nodeS, st.as, a); keepCookies(rsS, st.as, b);
    if (st.keep) { (nodeS.kept ||= {})[st.keep] = a; (rsS.kept ||= {})[st.keep] = b; }
    if (st.expect !== undefined && a.status !== st.expect) { ok(false, `${name}: Node answered ${a.status}, the scenario expects ${st.expect}`); continue; }
    if (!STRICT && b.status === 501 && b.raw.toString('utf8') === NOT_PORTED) { gaps++; console.log(`GAP   ${name} (Node ${a.status}; route not ported to Rust yet)`); continue; }
    const diff = differences(view(a, keys), view(b, keys));
    ok(diff.length === 0, `${name}: ${a.status}` + (diff.length ? ' -- Node / Rust differ: ' + diff.join(' | ') : ''));
  }
}

// ---- outbound requests: Node's side of the shared fixture, then Rust's (cargo test)
console.log('\n— outbound HTTPS (shared fixture) —');
const fixtureFile = join(here, 'server-rs', 'outbound.json');
const b64url = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
async function captureNode(fx) {
  const seen = [];
  let answer = () => ({ status: 200, body: '{"id":"x"}' });
  const fake = createHttpServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const headers = [];
      for (let i = 0; i < req.rawHeaders.length; i += 2) headers.push([req.rawHeaders[i], req.rawHeaders[i] === 'host' ? '<host>' : req.rawHeaders[i + 1]]);
      seen.push({ method: req.method, path: req.url, headers, body });
      const a = answer(req.url);
      res.writeHead(a.status, { 'content-type': 'application/json', connection: 'close', ...(a.location ? { location: a.location } : {}) });
      res.end(a.body || '');
    });
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${fake.address().port}`;
  const out = { mail: {}, google: { request: null, cases: [] } };
  try {
    const { mailerFromEnv } = await import(pathToFileURL(join(root, 'server', 'mail.mjs')).href);
    const { fetchTransport } = await import(pathToFileURL(join(root, 'server', 'billing', 'common.mjs')).href);
    const viaFake = (url, init) => fetchTransport()(base + new URL(url).pathname, init);
    const m = fx.message;
    for (const provider of ['resend', 'postmark']) {
      const mailer = mailerFromEnv({ MAIL_PROVIDER: provider, MAIL_API_KEY: fx.mailKey, MAIL_FROM: fx.mailFrom }, { transport: viaFake });
      seen.length = 0; answer = () => ({ status: 200, body: '{"id":"x"}' });
      await mailer.send(m);
      const request = seen[0];
      answer = () => ({ status: 422, body: '{"message":"bad"}' });
      const quiet = console.error; console.error = () => {};
      let error = null;
      try { await mailer.send(m); } catch (e) { error = e.message; } finally { console.error = quiet; }
      out.mail[provider] = { request, error };
    }
    const g = fx.google;
    const realFetch = globalThis.fetch;
    globalThis.fetch = (url, init) => realFetch(String(url) === 'https://oauth2.googleapis.com/token' ? base + '/token' : url, init);
    const db = await openDb(':memory:');
    const app = createApp({ db, appUrl: g.appUrl, googleClientId: g.clientId, googleClientSecret: g.clientSecret, signup: 'open' });
    const srv = createHttpServer(app);
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    try {
      for (const c of g.cases) {
        const t = c.token;
        const body = t.raw !== undefined ? t.raw : JSON.stringify({ access_token: 'at', id_token: `h.${b64url(t.claims)}.sig` });
        answer = (path) => (t.redirect && path === '/token' ? { status: t.redirect, location: '/token2' } : { status: t.status, body });
        seen.length = 0;
        const r = await send({ host: `127.0.0.1:${srv.address().port}`, port: srv.address().port }, { method: 'GET', path: `/api/auth/google/callback?state=s&code=${encodeURIComponent(g.code)}`, headers: { cookie: 'sm_gstate=s' } });
        if (!out.google.request) out.google.request = seen[0];
        out.google.cases.push({ ...c, status: r.status, location: r.headers.location, cookies: cookieShape(r.headers['set-cookie']), hops: seen.map((x) => `${x.method} ${x.path} ${x.headers.map((h) => h[0]).join(',')}`) });
      }
    } finally { globalThis.fetch = realFetch; await new Promise((r) => srv.close(r)); await db.close(); }
  } finally { await new Promise((r) => fake.close(r)); }
  return out;
}
{
  const fx = JSON.parse(readFileSync(fixtureFile, 'utf8'));
  const node = await captureNode(fx);
  if (process.env.WRITE_OUTBOUND === '1') { writeFileSync(fixtureFile, JSON.stringify({ ...fx, ...node, google: { ...fx.google, ...node.google } }, null, 2) + '\n'); console.log('wrote ' + fixtureFile); }
  const want = JSON.parse(readFileSync(fixtureFile, 'utf8'));
  for (const p of ['resend', 'postmark']) ok(JSON.stringify(node.mail[p]) === JSON.stringify(want.mail[p]), `outbound ${p}: Node's request and error equal the fixture` + (JSON.stringify(node.mail[p]) === JSON.stringify(want.mail[p]) ? '' : `\n${JSON.stringify(node.mail[p])}`));
  ok(JSON.stringify(node.google.request) === JSON.stringify(want.google.request), "outbound google: Node's token request equals the fixture");
  for (const [i, c] of node.google.cases.entries()) ok(JSON.stringify(c) === JSON.stringify(want.google.cases[i]), `outbound google callback, ${c.name}: Node ${c.status} ${c.location}` + (JSON.stringify(c) === JSON.stringify(want.google.cases[i]) ? '' : ` -- fixture: ${JSON.stringify(want.google.cases[i])}`));
  const { isPrivateAddress } = await import(pathToFileURL(join(root, 'server', 'guard.mjs')).href);
  const wrong = [...want.guard.private.filter((a) => !isPrivateAddress(a)), ...want.guard.public.filter((a) => isPrivateAddress(a))];
  ok(wrong.length === 0, `outbound guard: Node's isPrivateAddress gives the fixture's verdict for ${want.guard.private.length + want.guard.public.length} addresses` + (wrong.length ? ': wrong for ' + wrong.join(', ') : ''));
  const rt = spawnSync(cargo, ['test', '--release', '--quiet', '-p', 'solvarium-server', '--test', 'outbound', '--manifest-path', join(engine, 'Cargo.toml')], { encoding: 'utf8' });
  const summary = (rt.stdout.match(/test result: .*$/m) || [rt.stderr.trim().split('\n').slice(-3).join(' ')])[0];
  ok(rt.status === 0, `outbound: Rust's requests and callback outcomes equal the fixture (cargo test --test outbound: ${summary})` + (rt.status === 0 ? '' : '\n' + rt.stdout.slice(-3000)));
}

// ---- RS-SVC slice 6: SSO sign-in and webhook deliveries against local fakes (shared fixture sso-webhooks.json). Node refuses http and
// private provider / hook hosts when started from env, so Node's own code runs in-process (createApp with sso.allowHttp and an
// injected fetch, webhooks with a hand lookup and no retry waits) and must equal the file; then cargo test --test sso_webhooks.
console.log('\n— SSO sign-in and webhook deliveries (shared fixture) —');
const swFile = join(here, 'server-rs', 'sso-webhooks.json');
async function swTokens(fx) {
  const { generateKeyPairSync, sign } = await import('node:crypto');
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = publicKey.export({ format: 'jwk' });
  const head = b64url({ alg: 'RS256', kid: 'k1', typ: 'JWT' });
  const jwt = (claims) => { const p = `${head}.${b64url(claims)}`; return `${p}.${sign('sha256', Buffer.from(p), privateKey).toString('base64url')}`; };
  const base = { iss: fx.issuer, aud: fx.sso.clientId, nonce: 'nonce-1', exp: 4102444800, iat: 1767225600, sub: 'u-1', email: 'Ana.Bell@Fixture.test', email_verified: true, name: 'Ana Bell' };
  const good = jwt(base), [h, , s] = good.split('.');
  return {
    jwks: { keys: [{ kty: 'RSA', kid: 'k1', alg: 'RS256', use: 'sig', n: jwk.n, e: jwk.e }] },
    tokens: { good, otherAudience: jwt({ ...base, aud: 'client-2' }), unverified: jwt({ ...base, email_verified: false }),
      otherDomain: jwt({ ...base, email: 'eve@elsewhere.test' }), badSignature: `${h}.${b64url({ ...base, email: 'mallory@fixture.test' })}.${s}`, expired: jwt({ ...base, exp: 1700000000 }) },
  };
}
async function captureSw(fx) {
  const { createHash } = await import('node:crypto');
  const seen = [], queue = [];
  let token = { status: 200, body: '' };
  const disco = JSON.stringify({ issuer: fx.issuer, authorization_endpoint: `${fx.issuer}/auth`, token_endpoint: `${fx.issuer}/token`, jwks_uri: `${fx.issuer}/jwks` });
  const fake = createHttpServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const headers = [];
      for (let i = 0; i < req.rawHeaders.length; i += 2) headers.push([req.rawHeaders[i], req.rawHeaders[i] === 'host' ? '<host>' : req.rawHeaders[i + 1]]);
      seen.push({ method: req.method, path: req.url, headers, body });
      const a = req.url === '/in' ? { status: queue.shift() ?? 200, body: '{}' } : req.url === '/token' ? token
        : { status: 200, body: req.url === '/jwks' ? JSON.stringify(fx.jwks) : disco };
      res.writeHead(a.status, { 'content-type': 'application/json', connection: 'close', ...(a.status === 302 ? { location: '/elsewhere' } : {}) });
      res.end(a.body || '');
    });
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${fake.address().port}`;
  const hookBase = 'https://hooks.fixture.test';
  const viaFake = (url, init) => fetch(String(url).startsWith(fx.issuer) ? base + String(url).slice(fx.issuer.length) : String(url).startsWith(hookBase) ? base + String(url).slice(hookBase.length) : url, init);
  const lookup = async (host) => { if (host === 'hooks.fixture.test') return [{ address: '93.184.216.34', family: 4 }]; if (host === 'private.fixture.test') return [{ address: '10.0.0.1', family: 4 }]; throw new Error('ENOTFOUND'); };
  const db = await openDb(':memory:');
  const app = createApp({ db, now: () => fx.now, appUrl: fx.appUrl, signup: 'open', sso: { allowHttp: true, fetchImpl: viaFake }, webhooks: { lookup, fetchImpl: viaFake, retryMs: [0, 0, 0] } });
  const srv = createHttpServer(app);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const s = { host: `127.0.0.1:${srv.address().port}`, port: srv.address().port };
  const out = { settings: [], callbacks: [], deliveries: [], rows: {} };
  const hop = (x) => ({ method: x.method, path: x.path, headers: x.headers, body: x.body });
  const answer = (r) => { let b = r.raw.toString('utf8'); try { const j = JSON.parse(b); if (j && j.user && j.user.id) j.user.id = '<id>'; b = JSON.stringify(j); } catch { /* not JSON */ } return b; };
  try {
    const su = await send(s, { method: 'POST', path: '/api/auth/signup', body: { email: fx.owner.email, password: fx.owner.password, orgName: fx.owner.orgName, name: fx.owner.name } });
    const cookie = (su.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
    const org = (await db.get('SELECT id FROM accounts WHERE name = ?', fx.owner.orgName)).id;
    await db.exec(fx.setup);
    const steps = [
      { name: 'set the SSO settings', method: 'PUT', path: `/api/orgs/${org}/sso`, body: { issuer: fx.issuer, clientId: fx.sso.clientId, clientSecret: fx.sso.clientSecret, domains: [fx.sso.domain], defaultRole: 'editor' } },
      { name: 'test the stored issuer', method: 'POST', path: `/api/orgs/${org}/sso/test`, body: {} },
      { name: 'start a sign-in', method: 'GET', path: `/api/auth/sso/start?org=${org}&redirect=${encodeURIComponent(fx.sso.redirect)}` },
    ];
    for (const st of steps) {
      seen.length = 0;
      const r = await send(s, { ...st, headers: { cookie } });
      let body = answer(r);
      if (st.method === 'GET') body = body.replace(/(state|nonce|code_challenge)=[\w-]+/g, '$1=<v>');
      out.settings.push({ name: st.name, status: r.status, body, hops: seen.map(hop) });
    }
    for (const c of fx.ssoCases) {
      await db.run("INSERT INTO sso_state (state, account_id, verifier, nonce, redirect, expires_at) VALUES (?, ?, 'ver-1', 'nonce-1', ?, '2999-01-01T00:00:00.000Z')", createHash('sha256').update(c.state).digest('hex'), org, fx.sso.redirect);
      token = { status: c.status, body: JSON.stringify({ access_token: 'at', token_type: 'Bearer', id_token: fx.tokens[c.token] }) };
      seen.length = 0;
      const r = await send(s, { method: 'POST', path: '/api/auth/sso/callback', body: { state: c.state, code: fx.sso.code } });
      out.callbacks.push({ name: c.name, status: r.status, body: answer(r), cookies: cookieShape(r.headers['set-cookie']), hops: seen.map(hop) });
    }
    for (const c of fx.hookCases) {
      await db.run('UPDATE webhooks SET last_status = NULL, last_at = NULL');
      seen.length = 0; queue.length = 0; queue.push(...c.answers);
      const r = await send(s, { method: c.method, path: c.path.replace('{org}', org), body: c.body, headers: { cookie } });
      for (let i = 0; i < 200; i++) {
        const left = (await db.get('SELECT COUNT(*) AS n FROM webhooks WHERE last_status IS NULL')).n;
        if (seen.length >= c.tries && (left === 0 || (c.method === 'POST' && left === 1))) break;
        await new Promise((ok2) => setTimeout(ok2, 25));
      }
      await new Promise((ok2) => setTimeout(ok2, 100));
      const tries = seen.map(hop).sort((a, b) => String(a.headers.find((h) => h[0] === 'x-schedmate-event')?.[1]).localeCompare(String(b.headers.find((h) => h[0] === 'x-schedmate-event')?.[1])));
      out.deliveries.push({ name: c.name, status: r.status, tries, hooks: await db.all('SELECT id, url, last_status, last_at FROM webhooks ORDER BY id') });
    }
    out.rows.users = await db.all('SELECT email, name FROM users ORDER BY email');
    out.rows.members = await db.all('SELECT u.email, m.role FROM members m JOIN users u ON u.id = m.user_id ORDER BY u.email');
    out.rows.sessions = await db.all('SELECT u.email, COUNT(*) AS n FROM sessions s JOIN users u ON u.id = s.user_id GROUP BY u.email ORDER BY u.email');
    out.rows.sso = await db.all('SELECT issuer, client_id, client_secret, domains, default_role, enabled, updated_at FROM sso_config');
    out.rows.state = await db.all('SELECT COUNT(*) AS n FROM sso_state');
    out.rows.audit = await db.all('SELECT action, subject, result, message, detail, at FROM audit_log ORDER BY id');
  } finally { await new Promise((r) => srv.close(r)); await db.close(); await new Promise((r) => fake.close(r)); }
  return out;
}
{
  let fx = JSON.parse(readFileSync(swFile, 'utf8'));
  if (!fx.tokens) fx = { ...fx, ...(await swTokens(fx)) };
  const node = await captureSw(fx);
  if (process.env.WRITE_SSO_WEBHOOKS === '1' || !fx.results) { writeFileSync(swFile, JSON.stringify({ ...fx, results: node }, null, 2) + '\n'); console.log('wrote ' + swFile); }
  const want = JSON.parse(readFileSync(swFile, 'utf8')).results;
  for (const part of ['settings', 'callbacks', 'deliveries']) for (const [i, c] of node[part].entries()) ok(JSON.stringify(c) === JSON.stringify(want[part][i]), `slice 6 ${part}, ${c.name}: Node ${c.status}` + (JSON.stringify(c) === JSON.stringify(want[part][i]) ? '' : `\n${JSON.stringify(c)}\n${JSON.stringify(want[part][i])}`));
  ok(JSON.stringify(node.rows) === JSON.stringify(want.rows), "slice 6 rows: Node's database equals the fixture");
  const rt = spawnSync(cargo, ['test', '--release', '--quiet', '-p', 'solvarium-server', '--test', 'sso_webhooks', '--manifest-path', join(engine, 'Cargo.toml')], { encoding: 'utf8' });
  const summary = (rt.stdout.match(/test result: .*$/m) || [rt.stderr.trim().split('\n').slice(-3).join(' ')])[0];
  ok(rt.status === 0, `slice 6: Rust's sign-ins and deliveries equal the fixture (cargo test --test sso_webhooks: ${summary})` + (rt.status === 0 ? '' : '\n' + rt.stdout.slice(-3000)));
}

const nodeS = start('node', process.execPath, ['--no-warnings', join(root, 'server', 'index.mjs'), nodeDb], await freePort());
const rsS = start('rust', bin, [rsDb], await freePort());
if (!(await ready(nodeS)) || !(await ready(rsS))) await shutdown(1);
const startLine = (s) => (s.log.join('').match(/^Solvarium API .* on :\d+ \(sqlite\)$/m) || [''])[0].replace(/:\d+ /, ':<port> ');
ok(startLine(nodeS) !== '' && startLine(nodeS) === startLine(rsS), `start line: ${startLine(rsS) || '(none)'}`);

const dir = join(here, 'server-rs');
const cross = [], crossRead = [];
const pairs = []; // scenario pairs (see below)
for (const f of readdirSync(dir).filter((x) => x.endsWith('.mjs')).sort()) {
  const mod = await import(pathToFileURL(join(dir, f)).href), scenario = mod.default;
  cross.push(...(mod.cross || []));
  crossRead.push(...(mod.crossRead || []));
  pairs.push(...(mod.pairs || []));
  if (!ok(Array.isArray(scenario), `${f}: exports an array of steps`)) continue;
  console.log(`\n— ${f} (${scenario.length} steps) —`);
  for (const st of scenario) await step(st, nodeS, rsS);
}

// ---- RS-SVC slice 3, crossRead: a scenario may export `crossRead` = [request steps with `as`]. Each is answered by both servers
// here, then again by the other server opened on the first server's database file (same session cookie), and compared with what
// the first server answered: data one server wrote, read by the other. Keep them free of writes the next one would see (mask counts).
const readBack = new Map();
for (const st of crossRead) {
  const extra = (s) => ({ 'x-forwarded-for': '10.251.0.' + crossRead.indexOf(st), ...(jarOf(s, st.as) ? { cookie: jarOf(s, st.as) } : {}) });
  readBack.set(st, { node: await send(nodeS, await filled(nodeS, st), extra(nodeS)), rust: await send(rsS, await filled(rsS, st), extra(rsS)) });
  if (st.expect !== undefined) for (const [k, r] of Object.entries(readBack.get(st))) ok(r.status === st.expect, `crossRead ${st.name}: ${k} answered ${r.status}, the scenario expects ${st.expect}`);
}
async function crossReads(other, first, what) {
  for (const st of crossRead) {
    const was = readBack.get(st)[first === nodeS ? 'node' : 'rust'];
    const now = await send(other, await filled(first, st), { 'x-forwarded-for': '10.252.0.' + crossRead.indexOf(st), ...(jarOf(first, st.as) ? { cookie: jarOf(first, st.as) } : {}) });
    const diff = differences(view(was, st.mask || []), view(now, st.mask || []));
    ok(diff.length === 0, `${what}: ${st.name}: ${other.label} reads what ${first.label} wrote (${now.status})` + (diff.length ? ' -- differ: ' + diff.join(' | ') : ''));
  }
}

// ---- the shared database
console.log('\n— shared database —');
await stop(nodeS); await stop(rsS);
const schema = (file) => JSON.stringify(q(file, "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name"));
const rows = (file) => JSON.stringify(q(file, 'SELECT name, at FROM schema_migrations ORDER BY name'));
const ids = migrationIds();
const names = (file) => q(file, 'SELECT name FROM schema_migrations ORDER BY name').map((r) => r.name);
ok(JSON.stringify(names(rsDb)) === JSON.stringify(ids) && JSON.stringify(names(nodeDb)) === JSON.stringify(ids), `both recorded the same ${ids.length} migration files in schema_migrations`);
ok(schema(nodeDb) === schema(rsDb), `same schema from the same files (${q(rsDb, "SELECT 1 FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'").length} tables, indexes and triggers)`);
const nodeBefore = rows(nodeDb);
// the accounts one server made work on the other: password hash (scrypt), session hash (SHA-256) and user rows
async function crossCheck(other, first, what) {
  for (const c of cross) {
    const me = { method: 'GET', path: '/api/auth/me', headers: { cookie: jarOf(first, c.as) || '' } };
    const r1 = await send(other, me), u1 = JSON.parse(r1.raw.toString('utf8') || '{}').user;
    ok(r1.status === 200 && u1 && u1.email === c.email, `${what}: the session ${first.label} issued to ${c.email} is valid on ${other.label} (${r1.status})`);
    const login = { method: 'POST', path: '/api/auth/login', body: { email: c.email, password: c.password }, headers: { 'x-forwarded-for': '10.250.0.' + cross.indexOf(c) } };
    const r2 = await send(other, login), u2 = JSON.parse(r2.raw.toString('utf8') || '{}').user;
    ok(r2.status === 200 && u2 && u2.email === c.email && u2.id === u1?.id, `${what}: ${other.label} signs ${c.email} in with the password hashed by ${first.label} (${r2.status})`);
    for (const r of c.reads || []) {
      const got = await send(other, { method: 'GET', path: await fill(first, r.path), headers: { cookie: jarOf(first, c.as) || '' } }), was = first.kept?.[r.keep];
      const diff = was ? differences(view(got, r.mask || []), view(was, r.mask || [])) : ['no kept answer ' + r.keep];
      ok(diff.length === 0, `${what}: ${other.label} reads ${r.keep} as ${first.label} answered it (${got.status})` + (diff.length ? ' -- ' + diff.join(' | ') : ''));
    }
  }
}
const rsOnNode = start('rust on node.db', bin, [nodeDb], await freePort());
if (await ready(rsOnNode)) { await crossReads(rsOnNode, nodeS, 'Node -> Rust'); await crossCheck(rsOnNode, nodeS, 'Node -> Rust'); await stop(rsOnNode); ok(rows(nodeDb) === nodeBefore, `a database migrated by Node opens in Rust: 0 of ${ids.length} migrations re-applied`); }
const rsBefore = rows(rsDb);
const nodeOnRs = start('node on rs.db', process.execPath, ['--no-warnings', join(root, 'server', 'index.mjs'), rsDb], await freePort());
if (await ready(nodeOnRs)) { await crossReads(nodeOnRs, rsS, 'Rust -> Node'); await crossCheck(nodeOnRs, rsS, 'Rust -> Node'); await stop(nodeOnRs); ok(rows(rsDb) === rsBefore, `a database migrated by Rust opens in Node: 0 of ${ids.length} migrations re-applied`); }

// ---- a second pair with invite-only sign-up and an instance admin: the refusals the main env cannot reach
console.log('\n— invite-only sign-up, instance admin —');
{
  const more = { SCHEDMATE_SIGNUP: 'invite', SCHEDMATE_ADMIN_EMAILS: ' Admin@Auth.test ,' };
  const [ns, rs] = [start('node invite', process.execPath, ['--no-warnings', join(root, 'server', 'index.mjs'), join(tmp, 'inv-node.db')], await freePort(), more),
    start('rust invite', bin, [join(tmp, 'inv-rs.db')], await freePort(), more)];
  if ((await ready(ns)) && (await ready(rs))) {
    const PW = 'Correct-Horse-9';
    for (const st of [
      { name: 'invite-only: sign-up refused', method: 'POST', path: '/api/auth/signup', body: { email: 'new@auth.test', password: PW, orgName: 'N' }, expect: 403 },
      { name: 'invite-only: link to an unknown address sends nothing', method: 'POST', path: '/api/auth/link', body: { email: 'new@auth.test' }, expect: 200 },
    ]) await step(st, ns, rs);
    await sleep(200);
    ok(lastMail(ns, 'new@auth.test') === null && lastMail(rs, 'new@auth.test') === null, 'invite-only: no mail to an address that may not join');
    for (const st of [
      { name: 'invite-only: an admin signs up', method: 'POST', path: '/api/auth/signup', as: 'adm', body: { email: 'admin@auth.test', password: PW, orgName: 'Admin Org' }, expect: 200 },
      { name: 'invite-only: gate says admin', method: 'GET', path: '/api/auth/gate', as: 'adm', expect: 200 },
      { name: 'invite-only: invite new', method: 'POST', path: '/api/orgs/{org:Admin Org}/invites', as: 'adm', body: { email: 'new@auth.test' }, expect: 200 },
      { name: 'invite-only: the invited may not sign up', method: 'POST', path: '/api/auth/signup', body: { email: 'new@auth.test', password: PW, orgName: 'N' }, expect: 403 },
      { name: 'invite-only: the invited signs in by link', method: 'POST', path: '/api/auth/link', body: { email: 'new@auth.test' }, expect: 200 },
      { name: 'invite-only: link sign-in creates the invited account', method: 'POST', path: '/api/auth/signin', as: 'new', body: { token: '{mail:signin:new@auth.test}' }, expect: 200 },
      { name: 'invite-only: an uninvited code sign-in', method: 'POST', path: '/api/auth/code', body: { email: 'stranger@auth.test', code: '123456' }, expect: 401 },
    ]) await step(st, ns, rs);
  }
  await stop(ns); await stop(rs);
}

// ---- scenario pairs: a scenario may export pairs = [{ label, env, steps, cross? }]. Each pair runs on its own Node and Rust servers
// with the main env plus `env` ({data} in a value: the pair's own data dir). Steps as above, plus { name, write: '<file>', text }
// (text into the data dir; null deletes it); `sql` and `query` steps use the pair's database files. `cross` steps run after the
// steps on the swapped pair (Rust on Node's file, Node on Rust's file, each with the cookie jars of the server that wrote the file).
{
  const { mkdirSync, writeFileSync } = await import('node:fs');
  for (const [pi, pair] of pairs.entries()) {
    console.log(`\n— ${pair.label} —`);
    const data = join(tmp, `pair-${pi}-data`);
    mkdirSync(data, { recursive: true });
    const more = Object.fromEntries(Object.entries(pair.env || {}).map(([k, v]) => [k, String(v).replaceAll('{data}', data)]));
    const files = [join(tmp, `pair-${pi}-node.db`), join(tmp, `pair-${pi}-rs.db`)];
    const run = async (list, ns, rs) => {
      for (const st of list) {
        if (st.write) { const f = join(data, st.write); if (st.text == null) rmSync(f, { force: true }); else writeFileSync(f, st.text); console.log(`SETUP ${st.name}`); continue; }
        if (st.sql) { runSql(files[0], st.sql); runSql(files[1], st.sql); console.log(`SETUP ${st.name}`); continue; }
        if (st.query) {
          steps++;
          const [a, b] = files.map((f) => JSON.stringify(mask(q(f, st.query), [])));
          ok(a === b, `${st.name}: ${JSON.parse(a).length} rows` + (a === b ? '' : ` -- Node / Rust differ:\n${a}\n${b}`));
          continue;
        }
        await step(st, ns, rs);
      }
    };
    const [ns, rs] = [start(`node ${pair.label}`, process.execPath, ['--no-warnings', join(root, 'server', 'index.mjs'), files[0]], await freePort(), more),
      start(`rust ${pair.label}`, bin, [files[1]], await freePort(), more)];
    if ((await ready(ns)) && (await ready(rs))) await run(pair.steps || [], ns, rs);
    await stop(ns); await stop(rs);
    if (!(pair.cross || []).length) continue;
    const [nr, rn] = [start(`node on rust file (${pair.label})`, process.execPath, ['--no-warnings', join(root, 'server', 'index.mjs'), files[1]], await freePort(), more),
      start(`rust on node file (${pair.label})`, bin, [files[0]], await freePort(), more)];
    nr.jars = rs.jars; rn.jars = ns.jars;
    console.log(`  cross: Node reads the Rust file, Rust reads the Node file`);
    if ((await ready(nr)) && (await ready(rn))) await run(pair.cross, nr, rn);
    await stop(nr); await stop(rn);
  }
}

// ---- demo users (SOLV_DEMO_USERS=1): the same accounts, and the same refusals
console.log('\n— demo users —');
for (const [why, more] of [['seeded', {}], ['NODE_ENV=production', { NODE_ENV: 'production' }], ['APP_URL is not local', { APP_URL: 'https://app.example.com' }]]) {
  const pair = [];
  for (const [label, cmd, pre] of [['node', process.execPath, ['--no-warnings', join(root, 'server', 'index.mjs')]], ['rust', bin, []]]) {
    const file = join(tmp, `demo-${label}-${pair.length}-${why.replace(/\W+/g, '')}.db`);
    const s = start(`${label} demo`, cmd, [...pre, file], await freePort(), { SOLV_DEMO_USERS: '1', ...more });
    if (!(await ready(s))) { pair.push(null); continue; }
    const login = await send(s, { method: 'POST', path: '/api/auth/login', body: { email: 'demo1@solvarium.test', password: 'solvarium-demo-ok' }, headers: { 'x-forwarded-for': '10.251.0.1' } });
    const refused = (s.log.join('').match(/^demo users refused: .*$/m) || [''])[0];
    const orgs = q(file, "SELECT a.name, m.role, a.trial_ends_at IS NOT NULL AS trial FROM accounts a JOIN members m ON m.account_id = a.id JOIN users u ON u.id = m.user_id WHERE u.email LIKE 'demo%' ORDER BY a.name");
    pair.push(JSON.stringify({ status: login.status, refused, orgs }));
    await stop(s);
  }
  ok(pair[0] && pair[0] === pair[1], `demo users, ${why}: ${pair[1]}` + (pair[0] === pair[1] ? '' : ` -- Node: ${pair[0]}`));
}
const cli = spawnSync(process.execPath, ['--no-warnings', join(root, 'server', 'db', 'migrate.mjs'), rsDb], { encoding: 'utf8', env });
ok(cli.stdout.trim() === 'applied: nothing (up to date)', `node server/db/migrate.mjs on the Rust database: ${cli.stdout.trim() || cli.stderr.trim()}`);

console.log(`\nserver-rs: ${steps} steps, ${steps - gaps} compared, ${gaps} not ported (GAP), ${failed} failed checks; not ported: ${notPorted.length} of ${rsRoutes.length} routes`);
if (failed) for (const s of live) if (s.log.length) console.log(`\n--- ${s.label} log ---\n${s.log.join('').slice(-3000)}`);
await shutdown(failed ? 1 : 0);
