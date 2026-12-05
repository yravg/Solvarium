// HOD P1: the local CLI terminal proxy (app/cliPty.mjs), the hosted 501 guard (server/cli/routes.mjs), and end to end with the
// real solvarium-cli-pty sidecar driving /bin/cat (skipped when the sidecar is not built or on Windows). Usage: npm run test:cli-pty
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { cliPtyMiddleware, createPtyBridge, sidecarPath, grantStore, mcpInfo, MAX_GRANTS } from '../cliPty.mjs';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LOCAL_ONLY } from '../../server/cli/routes.mjs';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';

async function serve(handler) {
  const srv = createServer((req, res) => handler(req, res, () => { res.statusCode = 404; res.end('next'); }));
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  return { base: 'http://127.0.0.1:' + srv.address().port, close: () => new Promise(r => { srv.closeAllConnections(); srv.close(r); }) };
}
const json = (body) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

function fakeBridge() {
  const calls = [];
  return {
    calls,
    async request(op, args = {}) {
      calls.push({ op, ...args });
      if (op === 'clis') return { re: 'r', ok: true, clis: [{ id: 'claude', installed: false }] };
      if (op === 'spawn' && args.cli !== 'fake') return { ok: false, status: 404, error: 'not installed' };
      if (op === 'spawn') return { ok: true, session: { sid: 'pty-1', rows: args.rows, cols: args.cols } };
      return { ok: true };
    },
    subscribe() { return () => {}; },
  };
}

test('a session starts with the picked model, never one from the request body', async () => {
  const br = fakeBridge();
  const s = await serve(cliPtyMiddleware({ bridge: br, owner: () => true, grants: grantStore(join(tmpdir(), 'solv-no-grants-' + process.pid + '.json')), picks: () => ({ fake: 'opus' }) }));
  try {
    await fetch(s.base + '/api/agents/cli/sessions', json({ cli: 'fake', model: 'haiku' }));
    assert.equal(br.calls.at(-1).model, 'opus');
  } finally { await s.close(); }
});

test('routes, argument whitelist and status mapping (stand-in bridge)', async () => {
  const br = fakeBridge();
  const s = await serve(cliPtyMiddleware({ bridge: br, owner: () => true, grants: grantStore(join(tmpdir(), 'solv-no-grants-' + process.pid + '.json')), picks: () => ({}) }));
  try {
    let r = await fetch(s.base + '/api/agents/cli');
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(body.re, undefined, 'internal request id is not sent to the page');
    assert.deepEqual(body.clis, [{ id: 'claude', installed: false }]);
    r = await fetch(s.base + '/api/agents/cli/sessions', json({ cli: 'fake', rows: '24', cols: 80.7, argv: ['rm', '-rf'], op: 'kill', mcp: 'yes' }));
    assert.equal(r.status, 200);
    assert.deepEqual(br.calls.at(-1), { op: 'spawn', cli: 'fake', cwd: '', rows: 24, cols: 80, mcp: false }, 'only cli, cwd, rows, cols and a true mcp reach the sidecar');
    assert.equal((await fetch(s.base + '/api/agents/cli/sessions', json({ cli: 'fake', cwd: '/etc' }))).status, 403, 'a working folder outside the grants is refused');
    assert.equal((await fetch(s.base + '/api/agents/cli/sessions', json({ cli: 'bash' }))).status, 404);
    assert.equal((await fetch(s.base + '/api/agents/cli/sessions/pty-1/input', json({ data: 5 }))).status, 400);
    assert.equal((await fetch(s.base + '/api/agents/cli/sessions/pty-1/input', json({ data: 'ls\r' }))).status, 200);
    assert.equal((await fetch(s.base + '/api/agents/cli/sessions/..%2f..%2fetc/input', json({ data: 'x' }))).status, 404);
    assert.equal((await fetch(s.base + '/api/agents/cli/sessions/pty-1', { method: 'DELETE' })).status, 200);
    assert.equal((await fetch(s.base + '/api/agents/cli/sessions/pty-1/input', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'x' })).status, 415);
    assert.equal((await fetch(s.base + '/api/agents/cli/sessions/pty-1/input', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad' })).status, 400);
    assert.equal((await fetch(s.base + '/api/agents/cli/sessions/pty-1/input', json({ data: 'x'.repeat(200 * 1024) }))).status, 413);
    assert.equal((await fetch(s.base + '/api/agents/cli/sessions/pty-1/resize', { method: 'GET' })).status, 405);
    assert.equal(await (await fetch(s.base + '/api/agents/client')).text(), 'next', 'other paths pass through');
  } finally { await s.close(); }
});

test('guards: cross-site 403, not this computer 403, no sidecar 503', async () => {
  let s = await serve(cliPtyMiddleware({ bridge: fakeBridge(), owner: () => true }));
  try { assert.equal((await fetch(s.base + '/api/agents/cli', { headers: { 'sec-fetch-site': 'cross-site' } })).status, 403); } finally { await s.close(); }
  s = await serve(cliPtyMiddleware({ bridge: fakeBridge(), owner: () => false }));
  try { assert.equal((await fetch(s.base + '/api/agents/cli')).status, 403); } finally { await s.close(); }
  s = await serve(cliPtyMiddleware({ bin: '', owner: () => true }));
  try {
    const r = await fetch(s.base + '/api/agents/cli');
    assert.equal(r.status, 503, 'no sidecar: not 200, so the CLI Terminal segment stays hidden (cliStudioVisible)');
    assert.equal((await r.json()).error, 'pty_unavailable');
  } finally { await s.close(); }
  assert.equal(sidecarPath({ SOLV_CLI_PTY_BIN: '/no/such/bin' }), '');
});

test('hosted API answers 501 local_only for every terminal and folder-picker path', async () => {
  for (const p of ['/api/agents/cli', '/api/agents/cli/sessions', '/api/agents/cli/sessions/pty-1/stream', '/api/agents/cli/mcp', '/api/fs/pick-folder', '/api/fs/grants', '/api/fs/list', '/api/fs/read']) assert.ok(LOCAL_ONLY.test(p), p);
  for (const p of ['/api/agents/client', '/api/agents/clix', '/api/fs/pick-folder/x']) assert.ok(!LOCAL_ONLY.test(p), p);
  const db = await openTestDb();
  const s = await serve(createApp({ db, env: {} }));
  try {
    for (const [m, p] of [['GET', '/api/agents/cli'], ['GET', '/api/agents/cli/sessions/pty-1/stream'], ['DELETE', '/api/agents/cli/sessions/pty-1']]) {
      const r = await fetch(s.base + p, { method: m });
      assert.equal(r.status, 501, m + ' ' + p);
      assert.equal((await r.json()).error, 'local_only');
    }
  } finally { await s.close(); }
});

test('folder grants (HOD-012): absolute existing folders only, deduped, capped, revoke; the native dialog grants what it returns', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'solv-grants-')));
  const a = join(dir, 'a'), b = join(dir, 'b'); mkdirSync(a); mkdirSync(b); writeFileSync(join(dir, 'f.txt'), 'x');
  const grants = grantStore(join(dir, 'grants.json'));
  let picked = b;
  const s = await serve(cliPtyMiddleware({ bridge: fakeBridge(), owner: () => true, grants, pick: async () => ({ path: picked }) }));
  try {
    assert.deepEqual((await (await fetch(s.base + '/api/fs/grants')).json()).grants, []);
    assert.equal((await fetch(s.base + '/api/fs/grants', json({ path: 'relative/dir' }))).status, 400);
    assert.equal((await fetch(s.base + '/api/fs/grants', json({ path: join(dir, 'nope') }))).status, 404);
    assert.equal((await fetch(s.base + '/api/fs/grants', json({ path: join(dir, 'f.txt') }))).status, 400, 'a file is not a folder');
    let r = await (await fetch(s.base + '/api/fs/grants', json({ path: a + '/' }))).json();
    assert.deepEqual(r.grants.map(g => [g.path, g.name, g.ok]), [[a, 'a', true]]);
    r = await (await fetch(s.base + '/api/fs/grants', json({ path: join(a, '..', 'a') }))).json();
    assert.equal(r.grants.length, 1, 'the same folder twice stays one grant (real path)');
    r = await (await fetch(s.base + '/api/fs/pick-folder', json({}))).json();
    assert.equal(r.path, b);
    assert.deepEqual(r.grants.map(g => g.path), [a, b]);
    picked = '';
    assert.equal((await (await fetch(s.base + '/api/fs/pick-folder', json({}))).json()).cancelled, true, 'a cancelled dialog grants nothing');
    assert.equal((await fetch(s.base + '/api/fs/grants?path=' + encodeURIComponent(join(dir, 'x')), { method: 'DELETE' })).status, 404);
    r = await (await fetch(s.base + '/api/fs/grants?path=' + encodeURIComponent(a), { method: 'DELETE' })).json();
    assert.deepEqual(r.grants.map(g => g.path), [b]);
    assert.equal((await fetch(s.base + '/api/fs/grants', { method: 'PUT' })).status, 405);
    for (let i = 0; i < MAX_GRANTS; i++) { const d = join(dir, 'g' + i); mkdirSync(d); grants.add(d); }
    const c = join(dir, 'over'); mkdirSync(c);
    assert.equal((await fetch(s.base + '/api/fs/grants', json({ path: c }))).status, 409, 'at most ' + MAX_GRANTS + ' folders');
  } finally { await s.close(); rmSync(dir, { recursive: true, force: true }); }
  let s2 = await serve(cliPtyMiddleware({ bridge: fakeBridge(), owner: () => false, grants }));
  try { assert.equal((await fetch(s2.base + '/api/fs/grants')).status, 403, 'grants answer only this computer'); } finally { await s2.close(); }
});

test('F202 list / read (HOD-021): only inside a granted folder, no .. or symlink escape, dotfiles hidden, folders first', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'solv-files-')));
  const root = join(dir, 'granted'), out = join(dir, 'outside');
  mkdirSync(join(root, 'sub'), { recursive: true }); mkdirSync(out);
  writeFileSync(join(root, 'plan.xer'), 'ERMHDR\t1'); writeFileSync(join(root, '.secret'), 'x'); writeFileSync(join(out, 'private.txt'), 'nope');
  if (process.platform !== 'win32') symlinkSync(out, join(root, 'link'));
  const grants = grantStore(join(dir, 'g.json')); grants.add(root);
  const s = await serve(cliPtyMiddleware({ bridge: fakeBridge(), owner: () => true, grants }));
  const q = (p, kind = 'list') => fetch(s.base + '/api/fs/' + kind + '?path=' + encodeURIComponent(p));
  try {
    const l = await (await q(root)).json();
    assert.deepEqual(l.entries.filter(e => e.name !== 'link').map(e => [e.name, e.dir]), [['sub', true], ['plan.xer', false]], 'folders first, no dotfiles');
    assert.equal(l.root, root);
    assert.equal(await (await q(join(root, 'plan.xer'), 'read')).text(), 'ERMHDR\t1');
    assert.equal((await q(out)).status, 403, 'a folder outside every grant');
    assert.equal((await q(join(root, '..', 'outside', 'private.txt'), 'read')).status, 403, '.. cannot leave the grant');
    if (process.platform !== 'win32') assert.equal((await q(join(root, 'link', 'private.txt'), 'read')).status, 403, 'a symlink out of the grant is refused (real path)');
    assert.equal((await q('relative')).status, 403);
    assert.equal((await q(root, 'read')).status, 400, 'read of a folder');
    assert.equal((await q(join(root, 'plan.xer'))).status, 400, 'list of a file');
    assert.equal((await fetch(s.base + '/api/fs/list?path=' + encodeURIComponent(root), { method: 'DELETE' })).status, 405);
  } finally { await s.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('solv.* MCP info (HOD-014, OD-Q6): the real bridge tool list and a stdio config for a local CLI', async () => {
  const info = await mcpInfo();
  assert.ok(info.tools >= 30 && info.names.includes('solv.changeset.preview'), 'the bridge lists its tools (' + info.tools + ')');
  assert.equal(info.config.mcpServers.solv.args.at(-1), 'mcp');
  assert.match(info.config.mcpServers.solv.args[0], /server[\\/]bridge[\\/]solv\.mjs$/);
  const s = await serve(cliPtyMiddleware({ bridge: fakeBridge(), owner: () => true }));
  try { const r = await fetch(s.base + '/api/agents/cli/mcp'); assert.equal(r.status, 200); assert.equal((await r.json()).tools, info.tools); } finally { await s.close(); }
});

const BIN = sidecarPath();
test('end to end with the real sidecar and /bin/cat: spawn, stream, input echo, reconnect replay, resize, kill', { skip: !BIN || process.platform === 'win32' ? 'sidecar not built (cargo build --release -p solvarium-cli-pty) or Windows' : false }, async () => {
  const bridge = createPtyBridge({ bin: BIN, env: { ...process.env, SOLV_CLI_PTY_FAKE: '/bin/cat' } });
  const gdir = realpathSync(mkdtempSync(join(tmpdir(), 'solv-e2e-'))), grants = grantStore(join(gdir, 'g.json')); grants.add(gdir);
  const s = await serve(cliPtyMiddleware({ bridge, owner: () => true, grants }));
  try {
    const clis = await (await fetch(s.base + '/api/agents/cli')).json();
    assert.ok(Array.isArray(clis.clis));
    let r = await fetch(s.base + '/api/agents/cli/sessions', json({ cli: 'fake', cwd: gdir, rows: 24, cols: 80 }));
    assert.equal(r.status, 200);
    const { sid } = (await r.json()).session;
    const ac = new AbortController();
    const stream = await fetch(s.base + `/api/agents/cli/sessions/${sid}/stream`, { signal: ac.signal });
    assert.match(stream.headers.get('content-type'), /text\/event-stream/);
    const reader = stream.body.getReader();
    const dec = new TextDecoder();
    let seen = '';
    assert.equal((await fetch(s.base + `/api/agents/cli/sessions/${sid}/input`, json({ data: 'solv echo 42\r' }))).status, 200);
    const end = Date.now() + 10000;
    while (!seen.includes('solv echo 42') && Date.now() < end) { const { value, done } = await reader.read(); if (done) break; seen += dec.decode(value); }
    assert.ok(seen.startsWith('event: snapshot'), 'the stream starts with the snapshot');
    assert.ok(seen.includes('event: out') && seen.includes('solv echo 42'), 'live output arrives on the stream');
    ac.abort();
    const snap = await (await fetch(s.base + `/api/agents/cli/sessions/${sid}?after=0`)).json();
    assert.ok(snap.data.includes('solv echo 42'), 'a reconnect replays the scrollback');
    r = await fetch(s.base + `/api/agents/cli/sessions/${sid}/resize`, json({ rows: 40, cols: 120 }));
    assert.equal((await r.json()).cols, 120);
    assert.equal((await fetch(s.base + `/api/agents/cli/sessions/${sid}`, { method: 'DELETE' })).status, 200);
    assert.equal((await fetch(s.base + `/api/agents/cli/sessions/${sid}`)).status, 404);
    assert.equal((await fetch(s.base + '/api/agents/cli/sessions', json({ cli: 'bash' }))).status, 404, 'a program off the allowlist never starts');
    const rs = await fetch(s.base + '/api/agents/cli/rescan', json({}));
    assert.equal(rs.status, 200, 'Rescan restarts the idle sidecar and answers the CLI list');
    assert.ok(Array.isArray((await rs.json()).clis));
    const again = await fetch(s.base + '/api/agents/cli/sessions', json({ cli: 'fake', cwd: gdir }));
    assert.equal(again.status, 200, 'the restarted sidecar starts sessions');
  } finally { bridge.stop(); await s.close(); rmSync(gdir, { recursive: true, force: true }); }
});
