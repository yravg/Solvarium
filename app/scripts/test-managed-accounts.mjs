// Managed Claude/Codex accounts: /api/model-setup/accounts/managed/* with fake CLIs on PATH.
// From app/: node scripts/test-managed-accounts.mjs
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, existsSync, statSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as MS from '../modelsetup.mjs';
import { WIN_LOGIN_MSG } from '../claudeCli.mjs';
import { MANAGED_ID_RE, DEFAULT_ACCOUNTS_ROOT } from '../managedAccounts.mjs';

let fail = 0;
const check = (c, m, d) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || d == null ? '' : ' :: ' + d)); if (!c) fail++; };
const LOCAL = { remoteAddress: '127.0.0.1' };
const SETTLED = new Set(['signedIn', 'failed', 'cancelled']);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const SECRET = 'SECRET_MANAGED_CRED_xyz';

function writeFakeCli(binDir) {
  mkdirSync(binDir, { recursive: true });
  const claude = `#!/bin/sh
set -e
case "$1 $2" in
  "auth login")
    [ -n "$CLAUDE_CONFIG_DIR" ] || { echo "no CLAUDE_CONFIG_DIR" >&2; exit 2; }
    mkdir -p "$CLAUDE_CONFIG_DIR"
    printf '%s\\n' '{"token":"${SECRET}","email":"m@claude.test","organization":"Acme Org"}' > "$CLAUDE_CONFIG_DIR/credentials.json"
    exit 0
    ;;
  "auth status")
    [ -n "$CLAUDE_CONFIG_DIR" ] || { echo '{"loggedIn":false}'; exit 0; }
    if [ -f "$CLAUDE_CONFIG_DIR/credentials.json" ]; then
      printf '%s\\n' '{"loggedIn":true,"email":"m@claude.test","organization":"Acme Org"}'
    else
      printf '%s\\n' '{"loggedIn":false}'
    fi
    exit 0
    ;;
esac
echo "unknown $*" >&2; exit 1
`;
  const codex = `#!/bin/sh
set -e
case "$1" in
  login)
    if [ "$2" = "status" ]; then
      [ -n "$CODEX_HOME" ] || { echo '{"logged_in":false}'; exit 0; }
      if [ -f "$CODEX_HOME/auth.json" ]; then
        printf '%s\\n' '{"logged_in":true,"email":"m@codex.test","organization":"Codex Org"}'
      else
        printf '%s\\n' '{"logged_in":false}'
      fi
      exit 0
    fi
    [ -n "$CODEX_HOME" ] || { echo "no CODEX_HOME" >&2; exit 2; }
    mkdir -p "$CODEX_HOME"
    printf '%s\\n' '{"token":"${SECRET}","email":"m@codex.test"}' > "$CODEX_HOME/auth.json"
    exit 0
    ;;
esac
echo "unknown $*" >&2; exit 1
`;
  writeFileSync(join(binDir, 'claude'), claude, { mode: 0o755 });
  writeFileSync(join(binDir, 'codex'), codex, { mode: 0o755 });
  try { chmodSync(join(binDir, 'claude'), 0o755); chmodSync(join(binDir, 'codex'), 0o755); } catch { /* ok */ }
}

async function withServer(opts, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'airl-managed-'));
  const file = join(dir, 'model-setup.local.json');
  writeFileSync(file, '{}');
  const root = join(dir, '.accounts');
  const binDir = join(dir, 'bin');
  writeFakeCli(binDir);
  const prevPath = process.env.PATH;
  process.env.PATH = binDir + (prevPath ? ':' + prevPath : '');
  try {
    const mw = MS.modelSetupMiddleware(file, globalThis.fetch, undefined, {
      lookup: async () => [{ address: '203.0.113.10', family: 4 }],
      platform: opts.platform || 'linux',
      accountsDeps: { ...(opts.accountsDeps || {}) },
      managedDeps: { rootDir: root, ...(opts.managedDeps || {}) },
    });
    const call = (method, url, body, headers = {}, socket = LOCAL) => new Promise((resolve) => {
      const chunks = body !== undefined && body !== null ? [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))] : [];
      const req = { method, url, headers: { host: '127.0.0.1:33033', ...headers }, socket, on(ev, fn2) { if (ev === 'data') chunks.forEach(fn2); if (ev === 'end') setTimeout(fn2, 0); return req; }, destroy() {} };
      const res = { statusCode: 200, setHeader() {}, end(t) { resolve({ status: res.statusCode, json: JSON.parse(t || '{}'), raw: t || '' }); } };
      mw(req, res, () => resolve({ status: 'next' }));
    });
    await fn({ call, file, root, dir });
  } finally {
    process.env.PATH = prevPath;
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* ok */ }
  }
}

async function poll(call, after = 0) {
  let st = { phase: 'starting', revision: after }, n = 0;
  while (!SETTLED.has(st.phase) && n++ < 80) {
    await sleep(15);
    const w = await call('POST', '/api/model-setup/accounts/managed/status', { afterRevision: st.revision || 0 });
    check(w.status === 200, 'status poll 200');
    check(!new RegExp(SECRET, 'i').test(w.raw), 'status: no secret leak');
    st = w.json;
  }
  return st;
}

{
  check(MANAGED_ID_RE.test('abcd1234'), 'id re: 8 hex ok');
  check(MANAGED_ID_RE.test('a'.repeat(32)), 'id re: 32 hex ok');
  check(!MANAGED_ID_RE.test('../etc'), 'id re: traversal refused');
  check(!MANAGED_ID_RE.test('abcd-1234'), 'id re: non-hex refused');
  check(typeof DEFAULT_ACCOUNTS_ROOT === 'string' && DEFAULT_ACCOUNTS_ROOT.includes('.accounts'), 'default root under app/.accounts');
}

await withServer({}, async ({ call, file, root }) => {
  let r = await call('POST', '/api/model-setup/accounts/managed/start', { vendor: 'nope' });
  check(r.status === 400 && /unknown/i.test(r.json.error || ''), 'start: unknown vendor → 400');

  r = await call('POST', '/api/model-setup/accounts/managed/start', { vendor: 'claude' }, { 'sec-fetch-site': 'cross-site' });
  check(r.status === 403 && r.json.error === 'cross-site', 'start: cross-site → 403');

  r = await call('POST', '/api/model-setup/accounts/managed/start', { vendor: 'claude' }, {}, { remoteAddress: '172.18.0.3' });
  check(r.status === 403 && /this computer|host/i.test(r.json.error || ''), 'start: non-owner → 403');

  r = await call('POST', '/api/model-setup/accounts/managed/start', { vendor: 'claude' });
  check(r.status === 200 && (r.json.phase === 'starting' || r.json.phase === 'waiting' || r.json.phase === 'signedIn'),
    'start: claude begins', JSON.stringify(r.json));
  check(!new RegExp(SECRET, 'i').test(r.raw), 'start: no secret in response');

  const st = await poll(call, r.json.revision || 0);
  check(st.phase === 'signedIn' && st.email === 'm@claude.test', 'add: signedIn with email', JSON.stringify(st));
  check(st.accountId && MANAGED_ID_RE.test(st.accountId), 'add: returns account id', st.accountId);

  const acctDir = join(root, 'claude', st.accountId);
  check(existsSync(acctDir), 'add: account dir created', acctDir);
  check(existsSync(join(acctDir, 'credentials.json')), 'add: credential file written in CLAUDE_CONFIG_DIR');
  const mode = statSync(acctDir).mode & 0o777;
  check(mode === 0o700, 'add: dir mode 0700', '0o' + mode.toString(8));
  const cred = readFileSync(join(acctDir, 'credentials.json'), 'utf8');
  check(cred.includes(SECRET), 'host holds secret on disk');

  const disk = JSON.parse(readFileSync(file, 'utf8'));
  const rows = (((disk.accounts || {}).managed || {}).claude || {}).rows || [];
  check(rows.some(x => x.id === st.accountId && x.email === 'm@claude.test'), 'add: row registered in config', JSON.stringify(rows));
  check(!JSON.stringify(disk).includes(SECRET), 'config: never stores credential secret');

  let list = await call('GET', '/api/model-setup/accounts/claude');
  check(list.status === 200 && Array.isArray(list.json.rows), 'claude status: has rows');
  const managed = (list.json.rows || []).find(x => x.id === st.accountId);
  check(managed && managed.email === 'm@claude.test', 'claude status: managed row with email', JSON.stringify(managed));
  check(managed.org === 'Acme Org' || managed.organization === 'Acme Org' || /Acme/.test(managed.label || ''), 'claude status: org surfaced', JSON.stringify(managed));
  check(!new RegExp(SECRET, 'i').test(list.raw), 'claude status: no secret');

  r = await call('POST', '/api/model-setup/accounts/managed/select', { vendor: 'claude', accountId: st.accountId });
  check(r.status === 200 && (r.json.activeId === st.accountId || r.json.ok), 'select: managed active', JSON.stringify(r.json));
  list = await call('GET', '/api/model-setup/accounts/claude');
  const activeRow = (list.json.rows || []).find(x => x.id === st.accountId);
  check(activeRow && activeRow.active === true, 'select: row Active', JSON.stringify(activeRow));
  check(list.json.activeId === st.accountId, 'select: activeId on status');

  r = await call('POST', '/api/model-setup/accounts/managed/select', { vendor: 'claude', accountId: 'system' });
  check(r.status === 200, 'select: system');
  list = await call('GET', '/api/model-setup/accounts/claude');
  check(!list.json.activeId || list.json.activeId === 'system', 'select system: active cleared');

  r = await call('POST', '/api/model-setup/accounts/managed/remove', { vendor: 'claude', accountId: st.accountId });
  check(r.status === 200, 'remove: 200', JSON.stringify(r.json));
  check(!existsSync(acctDir), 'remove: deletes account dir');
  list = await call('GET', '/api/model-setup/accounts/claude');
  check(!(list.json.rows || []).some(x => x.id === st.accountId), 'remove: row gone from status');
});

await withServer({}, async ({ call, root }) => {
  let r = await call('POST', '/api/model-setup/accounts/managed/start', { vendor: 'codex' });
  check(r.status === 200, 'codex start');
  const st = await poll(call, r.json.revision || 0);
  check(st.phase === 'signedIn' && st.email === 'm@codex.test', 'codex add: email', JSON.stringify(st));
  check(existsSync(join(root, 'codex', st.accountId, 'auth.json')), 'codex: auth under CODEX_HOME');
  const list = await call('GET', '/api/model-setup/accounts/codex');
  check((list.json.rows || []).some(x => x.id === st.accountId && x.email === 'm@codex.test'), 'codex status: managed row');
  check(!new RegExp(SECRET, 'i').test(list.raw), 'codex: no secret in status');
  r = await call('POST', '/api/model-setup/accounts/managed/remove', { vendor: 'codex', accountId: st.accountId });
  check(r.status === 200 && !existsSync(join(root, 'codex', st.accountId)), 'codex remove deletes dir');
});

await withServer({
  managedDeps: {
    loginRun: async (_vendor, { signal }) => {
      await new Promise((resolve, reject) => {
        const t = setTimeout(resolve, 5000);
        signal.addEventListener('abort', () => { clearTimeout(t); reject(new Error('cancelled')); }, { once: true });
      });
      return { email: 'x@test', org: '' };
    },
  },
}, async ({ call }) => {
  const r = await call('POST', '/api/model-setup/accounts/managed/start', { vendor: 'claude' });
  check(r.status === 200 && !SETTLED.has(r.json.phase), 'concurrent: first start running', JSON.stringify(r.json));
  const r2 = await call('POST', '/api/model-setup/accounts/managed/start', { vendor: 'codex' });
  check(r2.status === 400 && /already running/i.test(r2.json.error || ''), 'concurrent: second start → 400 already running', JSON.stringify(r2.json));
  const c = await call('POST', '/api/model-setup/accounts/managed/cancel', {});
  check(c.status === 200 && (c.json.phase === 'cancelled' || SETTLED.has(c.json.phase)), 'cancel: settles', JSON.stringify(c.json));
});

await withServer({}, async ({ call }) => {
  let r = await call('POST', '/api/model-setup/accounts/managed/remove', { vendor: 'claude', accountId: '../etc' });
  check(r.status === 400 && /invalid/i.test(r.json.error || ''), 'traversal: ../etc refused', JSON.stringify(r.json));
  r = await call('POST', '/api/model-setup/accounts/managed/remove', { vendor: 'claude', accountId: 'abcd1234/../../tmp' });
  check(r.status === 400, 'traversal: slash id refused');
  r = await call('POST', '/api/model-setup/accounts/managed/select', { vendor: 'claude', accountId: 'not-hex!!' });
  check(r.status === 400, 'traversal: select bad id → 400');
  r = await call('POST', '/api/model-setup/accounts/managed/start', { vendor: 'claude', accountId: '../../../etc' });
  check(r.status === 400, 'traversal: start again with bad id → 400');
});

await withServer({ platform: 'win32' }, async ({ call }) => {
  const r = await call('POST', '/api/model-setup/accounts/managed/start', { vendor: 'claude' });
  check(r.status === 400 && (r.json.error === WIN_LOGIN_MSG || /terminal|Windows/i.test(r.json.error || '')),
    'windows: run-in-terminal message', r.json.error);
});

console.log(fail ? '\n' + fail + ' FAILED' : '\nall passed');
process.exit(fail ? 1 : 0);
