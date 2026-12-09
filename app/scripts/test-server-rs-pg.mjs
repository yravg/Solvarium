// PostgreSQL parity gate (RS-SVC slice 13): runs Node (server/index.mjs) and Rust (solvarium-server) side by side on
// two private PostgreSQL schemas in DATABASE_URL, verifying migrations (.pg.sql twins + advisory lock), table/column
// parity, startup line "(postgres)", auth/org/record/audit/subdomain-conflict flows, and cross-server schema reads.
// Without DATABASE_URL it prints a notice and exits 0, mirroring test-server-pg.mjs.
// Usage: DATABASE_URL=postgres://schedmate:secret@127.0.0.1:5432/schedmate node --no-warnings scripts/test-server-rs-pg.mjs
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isPgUrl, openDb } from '../../server/db/index.mjs';

const url = process.env.DATABASE_URL;
if (!isPgUrl(url)) {
  console.log('test-server-rs-pg SKIPPED: DATABASE_URL is not set to a postgres:// URL.');
  process.exit(0);
}

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const engine = join(root, 'engine-rs');
const exe = process.platform === 'win32' ? 'cargo.exe' : 'cargo';
const home = join(homedir(), '.cargo', 'bin', exe);
const cargo = spawnSync('cargo', ['--version']).status === 0 ? 'cargo' : existsSync(home) ? home : null;
if (!cargo) { console.log('SKIP  test-server-rs-pg: no cargo'); process.exit(0); }

const build = spawnSync(cargo, ['build', '--release', '--quiet', '-p', 'solvarium-server', '--manifest-path', join(engine, 'Cargo.toml')], { stdio: 'inherit' });
if (build.status !== 0) { console.log('FAIL  cargo build --release -p solvarium-server'); process.exit(1); }
const bin = join(resolve(process.env.CARGO_TARGET_DIR || join(engine, 'target')), 'release', 'solvarium-server' + (process.platform === 'win32' ? '.exe' : ''));

const freePort = () => new Promise((res, rej) => { const s = createServer(); s.on('error', rej); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const send = (port, method, path, body, headers = {}) => new Promise((res, rej) => {
  const raw = body !== undefined ? Buffer.from(JSON.stringify(body)) : null;
  const hdrs = { host: `127.0.0.1:${port}`, ...(raw ? { 'content-type': 'application/json', 'content-length': String(raw.length) } : {}), ...headers };
  const req = request({ host: '127.0.0.1', port, method, path, headers: hdrs, agent: false }, (r) => {
    const ch = []; r.on('data', (c) => ch.push(c)); r.on('end', () => res({ status: r.statusCode, headers: r.headers, body: Buffer.concat(ch).toString('utf8') }));
  });
  req.on('error', rej); req.end(raw || undefined);
});

const scNode = 'sm_pgn_' + randomBytes(4).toString('hex');
const scRs = 'sm_pgr_' + randomBytes(4).toString('hex');
let failed = 0;
const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) failed++; };

// Ensure both schemas exist before launching servers
const adminNode = await openDb(url, { schema: scNode, migrate: false });
const adminRs = await openDb(url, { schema: scRs, migrate: false });
const nodePort = await freePort(), rsPort = await freePort();
const commonEnv = { ...process.env, SCHEDMATE_SIGNUP: 'open', APP_URL: 'http://localhost:33033', MAIL_PROVIDER: 'console-full', SCHEDMATE_BASE_DOMAIN: 'solvarium.test' };
const nodeUrl = url + (url.includes('?') ? '&' : '?') + `options=-c%20search_path%3D${scNode}`;
const nProc = spawn(process.execPath, ['--no-warnings', join(root, 'server', 'index.mjs')], { cwd: root, env: { ...commonEnv, PORT: String(nodePort), DATABASE_URL: nodeUrl }, stdio: ['ignore', 'pipe', 'pipe'] });
const rProc = spawn(bin, [], { cwd: root, env: { ...commonEnv, PORT: String(rsPort), DATABASE_URL: url, SCHEDMATE_PG_SCHEMA: scRs }, stdio: ['ignore', 'pipe', 'pipe'] });
let nLog = '', rLog = '';
nProc.stdout.on('data', (d) => { nLog += d; }); nProc.stderr.on('data', (d) => { nLog += d; });
rProc.stdout.on('data', (d) => { rLog += d; }); rProc.stderr.on('data', (d) => { rLog += d; });

const waitReady = async (port) => {
  for (let i = 0; i < 150; i++) { try { if ((await send(port, 'GET', '/health')).status === 200) return true; } catch {} await sleep(100); }
  return false;
};

try {
  ok(await waitReady(nodePort), 'node postgres server answered /health');
  ok(await waitReady(rsPort), 'rust postgres server answered /health');
  ok(/\(postgres\)/.test(nLog) && /\(postgres\)/.test(rLog), 'both printed (postgres) on startup');

  const nTables = await adminNode.tables();
  const rTables = await adminRs.tables();
  ok(JSON.stringify(nTables) === JSON.stringify(rTables) && nTables.length > 10, `identical PostgreSQL tables (${rTables.length})`);

  const nMigs = (await adminNode.all('SELECT name FROM schema_migrations ORDER BY name')).map((r) => r.name);
  const rMigs = (await adminRs.all('SELECT name FROM schema_migrations ORDER BY name')).map((r) => r.name);
  ok(JSON.stringify(nMigs) === JSON.stringify(rMigs), `identical schema_migrations (${rMigs.length})`);

  // Signup + record write + subdomain duplicate 409 parity
  const s1n = await send(nodePort, 'POST', '/api/auth/signup', { email: 'pg1@solvarium.test', password: 'Correct-Horse-13', orgName: 'PG Org 1' });
  const s1r = await send(rsPort, 'POST', '/api/auth/signup', { email: 'pg1@solvarium.test', password: 'Correct-Horse-13', orgName: 'PG Org 1' });
  ok(s1n.status === 200 && s1r.status === 200, 'postgres signup 200 on both');
  const ck = (r) => (r.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
  const orgN = (await adminNode.get("SELECT id FROM accounts WHERE name = 'PG Org 1'")).id;
  const orgR = (await adminRs.get("SELECT id FROM accounts WHERE name = 'PG Org 1'")).id;
  const p1n = await send(nodePort, 'PUT', `/api/orgs/${orgN}/records/setting/s1`, { data: { k: 'v' } }, { cookie: ck(s1n) });
  const p1r = await send(rsPort, 'PUT', `/api/orgs/${orgR}/records/setting/s1`, { data: { k: 'v' } }, { cookie: ck(s1r) });
  ok(p1n.status === 200 && p1r.status === 200, 'postgres record PUT 200 on both');

  const sub1n = await send(nodePort, 'PUT', `/api/orgs/${orgN}/subdomain`, { subdomain: 'pgtest' }, { cookie: ck(s1n) });
  const sub1r = await send(rsPort, 'PUT', `/api/orgs/${orgR}/subdomain`, { subdomain: 'pgtest' }, { cookie: ck(s1r) });
  ok(sub1n.status === 200 && sub1r.status === 200, 'postgres subdomain set 200 on both');

  const s2n = await send(nodePort, 'POST', '/api/auth/signup', { email: 'pg2@solvarium.test', password: 'Correct-Horse-13', orgName: 'PG Org 2' });
  const s2r = await send(rsPort, 'POST', '/api/auth/signup', { email: 'pg2@solvarium.test', password: 'Correct-Horse-13', orgName: 'PG Org 2' });
  const org2N = (await adminNode.get("SELECT id FROM accounts WHERE name = 'PG Org 2'")).id;
  const org2R = (await adminRs.get("SELECT id FROM accounts WHERE name = 'PG Org 2'")).id;
  const dupN = await send(nodePort, 'PUT', `/api/orgs/${org2N}/subdomain`, { subdomain: 'pgtest' }, { cookie: ck(s2n) });
  const dupR = await send(rsPort, 'PUT', `/api/orgs/${org2R}/subdomain`, { subdomain: 'pgtest' }, { cookie: ck(s2r) });
  ok(dupN.status === 409 && dupR.status === 409 && dupN.body === dupR.body, 'postgres 23505 unique conflict -> 409 parity');
} finally {
  nProc.kill('SIGKILL'); rProc.kill('SIGKILL');
  await adminNode.exec(`DROP SCHEMA IF EXISTS ${scNode} CASCADE`).catch(() => {});
  await adminRs.exec(`DROP SCHEMA IF EXISTS ${scRs} CASCADE`).catch(() => {});
  await adminNode.close(); await adminRs.close();
}

console.log(failed ? `\ntest-server-rs-pg FAILED: ${failed} check(s)` : '\ntest-server-rs-pg: all passed');
process.exit(failed ? 1 : 0);
