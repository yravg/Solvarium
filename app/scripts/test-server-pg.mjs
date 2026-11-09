// Runs the API server suites against a real PostgreSQL. Needs DATABASE_URL (postgres://user:pw@host:port/db): a role
// that may CREATE SCHEMA and CREATE DATABASE (the suites use a private schema each, dropped when they finish, and the
// backup suite restores into a throwaway database), and the postgresql-client tools (pg_dump, pg_restore) on PATH.
// Without DATABASE_URL it prints a notice and exits 0, so CI without PostgreSQL stays green.
//   DATABASE_URL=postgres://schedmate:secret@127.0.0.1:5432/schedmate npm run test:server-pg
// The same suites run on SQLite as test:server, test:server-auth, ... (what CI always runs).
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isPgUrl, openDb } from '../../server/db/index.mjs';

const url = process.env.DATABASE_URL;
if (!isPgUrl(url)) {
  console.log('test:server-pg SKIPPED: DATABASE_URL is not set to a postgres:// URL (the server suites ran on SQLite).');
  process.exit(0);
}

const SUITES = ['test-server-db', 'test-server', 'test-server-auth', 'test-server-ai', 'test-server-chat', 'test-server-tenants', 'test-server-backup',
  'test-server-account', 'test-server-usage', 'test-server-audit', 'test-server-collab', 'test-roles', 'test-plan-api', 'test-remote-store', 'test-billing-providers', 'test-ws-c11-server', 'test-pl5-collab', 'test-server-community', 'test-server-ext', 'test-plg-public-store', 'test-plg-connectors', 'test-com-challenge'];
const dir = fileURLToPath(new URL('./', import.meta.url));
const probe = await openDb(url, { scratch: true }).catch((e) => { console.error('test:server-pg FAILED: cannot use DATABASE_URL: ' + e.message); process.exit(1); });
const [{ v }] = await probe.all("SELECT current_setting('server_version') AS v").catch(() => [{ v: '?' }]);
await probe.close();
console.log('PostgreSQL ' + v + ' reachable; running ' + SUITES.length + ' suites');

let totalOk = 0, bad = [];
for (const s of SUITES) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, ['--no-warnings', dir + s + '.mjs'], { env: process.env, encoding: 'utf8', timeout: 10 * 60000 });
  const out = (r.stdout || '') + (r.stderr || '');
  const passed = (out.match(/^\s*✓ /gm) || []).length, failed = (out.match(/^\s*✗ /gm) || []).length;
  totalOk += passed;
  const good = r.status === 0 && failed === 0;
  if (!good) { bad.push(s); console.log(out.split('\n').filter(l => /✗|Error|error|FAILED/.test(l)).slice(0, 12).join('\n')); }
  console.log((good ? 'ok   ' : 'FAIL ') + s.padEnd(22) + String(passed).padStart(4) + ' checks passed' + (failed ? ', ' + failed + ' failed' : '') + '  (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
}

// every suite drops its private schema when it closes its database; a crashed suite leaves one behind. Report it
// (never delete: another run may be using the same database). Remove by hand: DROP SCHEMA sm_xxxx CASCADE.
const check = await openDb(url, { scratch: true });
const left = await check.all("SELECT nspname AS s FROM pg_namespace WHERE nspname LIKE 'sm\\_%' AND nspname <> ?", check.schema);
await check.close();
if (left.length) console.log('note: ' + left.length + ' scratch schema(s) still exist (' + left.map(x => x.s).join(', ') + '): a suite crashed, or another run is in progress');

console.log(bad.length ? '\ntest:server-pg FAILED: ' + bad.join(', ') : '\ntest:server-pg passed: ' + SUITES.length + ' suites, ' + totalOk + ' checks on PostgreSQL ' + v);
process.exit(bad.length ? 1 : 0);
