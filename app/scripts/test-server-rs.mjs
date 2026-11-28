// RS-SVC.2 parity gate: the Rust API (engine-rs/crates/solvarium-server) against the Node API (server/index.mjs), the reference.
// Builds the release binary (SKIP, exit 0, without cargo), starts `node server/index.mjs <tmp>/node.db` and the Rust binary on
// <tmp>/rs.db on two free ports with the same env, then sends every step of app/scripts/server-rs/*.mjs to both and compares
// status, content-type, the security / cache / encoding headers, the Set-Cookie attribute sets (values masked) and the body (gzip
// undone; JSON with ISO times, uuids and long tokens masked, plus the keys a step lists in `mask`; byte-equal when nothing was masked).
// A Rust answer 501 {"error":"Not ported to Rust yet."} is a GAP, not a failure (SERVER_RS_STRICT=1 makes it one: the cut-over bar).
// Also: the Rust route table equals Node's handler.routes row by row, "not ported: N of M routes" (informational), and the shared
// database: same schema from the same migration files, a Node-migrated file opens in Rust with nothing re-applied, and the reverse.
// Step: { name, method, path, headers?, body? (JSON) | raw? (string / Buffer), as? (cookie-jar label), repeat?, mask?: [keys],
//         expect? (the status Node must give) } or { name, sql } (run on both database files). Header values may use {host}.
// Every step gets its own X-Forwarded-For (the gate runs with SCHEDMATE_TRUST_PROXY=1) unless it sets one, so the address limits
// trip only where a step means them to. Mail goes to the server log (MAIL_PROVIDER=console); the logs are kept per server.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const engine = join(root, 'engine-rs');
const STRICT = process.env.SERVER_RS_STRICT === '1';
const NOT_PORTED = '{"error":"Not ported to Rust yet."}';
const COMPARED = ['content-type', 'cache-control', 'content-encoding', 'vary', 'retry-after', 'location', 'content-disposition',
  'content-security-policy', 'x-solv-admin', 'x-content-type-options', 'x-frame-options', 'referrer-policy',
  'cross-origin-resource-policy', 'permissions-policy', 'strict-transport-security'];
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

// ---- two servers, same env
const tmp = mkdtempSync(join(tmpdir(), 'server-rs-'));
const base = { ...process.env };
for (const k of ['DATABASE_URL', 'NODE_ENV', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'SOLV_DEMO_USERS', 'TRUST_PROXY', 'MAIL_API_KEY', 'MAIL_FROM', 'SCHEDMATE_DATA_DIR', 'SOLVARIUM_ROOT', 'PORT']) delete base[k];
const env = { ...base, SCHEDMATE_SIGNUP: 'open', APP_URL: 'http://localhost:33033', MAIL_PROVIDER: 'console', SCHEDMATE_TRUST_PROXY: '1', SCHEDMATE_BASE_DOMAIN: 'solvarium.test' };
const freePort = () => new Promise((res, rej) => { const s = createServer(); s.on('error', rej); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });
const nodeDb = join(tmp, 'node.db'), rsDb = join(tmp, 'rs.db');
const live = [];

function start(label, cmd, args, port) {
  const child = spawn(cmd, args, { cwd: root, env: { ...env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  const s = { label, child, port, host: `127.0.0.1:${port}`, log: [], jars: {} };
  child.stdout.on('data', (d) => s.log.push(String(d)));
  child.stderr.on('data', (d) => s.log.push(String(d)));
  live.push(s);
  return s;
}
const running = (s) => s.child.exitCode === null && s.child.signalCode === null;
async function stop(s) {
  if (running(s)) { const gone = new Promise((r) => s.child.once('exit', r)); s.child.kill(); await gone; }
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
const TOKEN = /^[A-Za-z0-9_-]{24,}$/;
const digits = (v) => (typeof v === 'number' ? 'N' : typeof v === 'string' ? v.replace(/\d+/g, 'N') : v);
function mask(v, keys, key) {
  if (key !== undefined && keys.includes(key)) return digits(v);
  if (typeof v === 'string') return ISO.test(v) ? '<iso>' : UUID.test(v) ? '<uuid>' : TOKEN.test(v) ? '<token>' : v;
  if (Array.isArray(v)) return v.map((x) => mask(x, keys));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mask(x, keys, k)]));
  return v;
}
const cookieShape = (list) => (list || []).map((c) => {
  const [nv, ...attrs] = c.split(';').map((x) => x.trim());
  const name = nv.split('=')[0];
  return `${name}=${nv.slice(name.length + 1) ? '<v>' : ''}; ${attrs.sort().join('; ')}`;
}).sort();
function view(r, keys) {
  let raw = r.raw;
  if (/\bgzip\b/.test(r.headers['content-encoding'] || '')) { try { raw = gunzipSync(raw); } catch { raw = Buffer.from('<broken gzip>'); } }
  const text = raw.toString('utf8');
  let json; try { json = /json/.test(r.headers['content-type'] || '') && text ? JSON.parse(text) : undefined; } catch { json = undefined; }
  const masked = json === undefined ? text : JSON.stringify(mask(json, keys));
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
function runSql(file, sql) { const d = new DatabaseSync(file); try { d.exec('PRAGMA busy_timeout = 5000;'); d.exec(sql); } finally { d.close(); } }

let n = 0, steps = 0, gaps = 0;
async function step(st, nodeS, rsS) {
  if (st.sql) { runSql(nodeDb, st.sql); runSql(rsDb, st.sql); console.log(`SETUP ${st.name}`); return; }
  for (let i = 0; i < (st.repeat || 1); i++) {
    const name = st.name + (st.repeat ? ` #${i + 1}` : ''), keys = st.mask || [];
    n++; steps++;
    const xff = `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
    const extra = (s) => ({ 'x-forwarded-for': xff, ...(jarOf(s, st.as) ? { cookie: jarOf(s, st.as) } : {}) });
    let a, b;
    try { a = await send(nodeS, st, extra(nodeS)); b = await send(rsS, st, extra(rsS)); } catch (e) { ok(false, `${name}: request failed: ${e.message}`); continue; }
    keepCookies(nodeS, st.as, a); keepCookies(rsS, st.as, b);
    if (st.expect !== undefined && a.status !== st.expect) { ok(false, `${name}: Node answered ${a.status}, the scenario expects ${st.expect}`); continue; }
    if (!STRICT && b.status === 501 && b.raw.toString('utf8') === NOT_PORTED) { gaps++; console.log(`GAP   ${name} (Node ${a.status}; route not ported to Rust yet)`); continue; }
    const diff = differences(view(a, keys), view(b, keys));
    ok(diff.length === 0, `${name}: ${a.status}` + (diff.length ? ' -- Node / Rust differ: ' + diff.join(' | ') : ''));
  }
}

const nodeS = start('node', process.execPath, ['--no-warnings', join(root, 'server', 'index.mjs'), nodeDb], await freePort());
const rsS = start('rust', bin, [rsDb], await freePort());
if (!(await ready(nodeS)) || !(await ready(rsS))) await shutdown(1);
const startLine = (s) => (s.log.join('').match(/^Solvarium API .* on :\d+ \(sqlite\)$/m) || [''])[0].replace(/:\d+ /, ':<port> ');
ok(startLine(nodeS) !== '' && startLine(nodeS) === startLine(rsS), `start line: ${startLine(rsS) || '(none)'}`);

const dir = join(here, 'server-rs');
for (const f of readdirSync(dir).filter((x) => x.endsWith('.mjs')).sort()) {
  const scenario = (await import(pathToFileURL(join(dir, f)).href)).default;
  if (!ok(Array.isArray(scenario), `${f}: exports an array of steps`)) continue;
  console.log(`\n— ${f} (${scenario.length} steps) —`);
  for (const st of scenario) await step(st, nodeS, rsS);
}

// ---- the shared database
console.log('\n— shared database —');
await stop(nodeS); await stop(rsS);
const q = (file, sql) => { const d = new DatabaseSync(file); try { return d.prepare(sql).all(); } finally { d.close(); } };
const schema = (file) => JSON.stringify(q(file, "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name"));
const rows = (file) => JSON.stringify(q(file, 'SELECT name, at FROM schema_migrations ORDER BY name'));
const ids = migrationIds();
const names = (file) => q(file, 'SELECT name FROM schema_migrations ORDER BY name').map((r) => r.name);
ok(JSON.stringify(names(rsDb)) === JSON.stringify(ids) && JSON.stringify(names(nodeDb)) === JSON.stringify(ids), `both recorded the same ${ids.length} migration files in schema_migrations`);
ok(schema(nodeDb) === schema(rsDb), `same schema from the same files (${q(rsDb, "SELECT 1 FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'").length} tables, indexes and triggers)`);
const nodeBefore = rows(nodeDb);
const rsOnNode = start('rust on node.db', bin, [nodeDb], await freePort());
if (await ready(rsOnNode)) { await stop(rsOnNode); ok(rows(nodeDb) === nodeBefore, `a database migrated by Node opens in Rust: 0 of ${ids.length} migrations re-applied`); }
const rsBefore = rows(rsDb);
const nodeOnRs = start('node on rs.db', process.execPath, ['--no-warnings', join(root, 'server', 'index.mjs'), rsDb], await freePort());
if (await ready(nodeOnRs)) { await stop(nodeOnRs); ok(rows(rsDb) === rsBefore, `a database migrated by Rust opens in Node: 0 of ${ids.length} migrations re-applied`); }
const cli = spawnSync(process.execPath, ['--no-warnings', join(root, 'server', 'db', 'migrate.mjs'), rsDb], { encoding: 'utf8', env });
ok(cli.stdout.trim() === 'applied: nothing (up to date)', `node server/db/migrate.mjs on the Rust database: ${cli.stdout.trim() || cli.stderr.trim()}`);

console.log(`\nserver-rs: ${steps} steps, ${steps - gaps} compared, ${gaps} not ported (GAP), ${failed} failed checks; not ported: ${notPorted.length} of ${rsRoutes.length} routes`);
if (failed) for (const s of live) if (s.log.length) console.log(`\n--- ${s.label} log ---\n${s.log.join('').slice(-3000)}`);
await shutdown(failed ? 1 : 0);
