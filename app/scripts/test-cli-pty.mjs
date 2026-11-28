// HOD P1: the local CLI terminal proxy (app/cliPty.mjs), the hosted 501 guard (server/cli/routes.mjs), and end to end with the
// real solvarium-cli-pty sidecar driving /bin/cat (skipped when the sidecar is not built or on Windows). Usage: npm run test:cli-pty
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { cliPtyMiddleware, createPtyBridge, sidecarPath } from '../cliPty.mjs';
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

test('routes, argument whitelist and status mapping (stand-in bridge)', async () => {
  const br = fakeBridge();
  const s = await serve(cliPtyMiddleware({ bridge: br, owner: () => true }));
  try {
    let r = await fetch(s.base + '/api/agents/cli');
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(body.re, undefined, 'internal request id is not sent to the page');
    assert.deepEqual(body.clis, [{ id: 'claude', installed: false }]);
    r = await fetch(s.base + '/api/agents/cli/sessions', json({ cli: 'fake', rows: '24', cols: 80.7, argv: ['rm', '-rf'], op: 'kill' }));
    assert.equal(r.status, 200);
    assert.deepEqual(br.calls.at(-1), { op: 'spawn', cli: 'fake', cwd: '', rows: 24, cols: 80 }, 'only cli, cwd, rows, cols reach the sidecar');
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
  for (const p of ['/api/agents/cli', '/api/agents/cli/sessions', '/api/agents/cli/sessions/pty-1/stream', '/api/fs/pick-folder']) assert.ok(LOCAL_ONLY.test(p), p);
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

const BIN = sidecarPath();
test('end to end with the real sidecar and /bin/cat: spawn, stream, input echo, reconnect replay, resize, kill', { skip: !BIN || process.platform === 'win32' ? 'sidecar not built (cargo build --release -p solvarium-cli-pty) or Windows' : false }, async () => {
  const bridge = createPtyBridge({ bin: BIN, env: { ...process.env, SOLV_CLI_PTY_FAKE: '/bin/cat' } });
  const s = await serve(cliPtyMiddleware({ bridge, owner: () => true }));
  try {
    const clis = await (await fetch(s.base + '/api/agents/cli')).json();
    assert.ok(Array.isArray(clis.clis));
    let r = await fetch(s.base + '/api/agents/cli/sessions', json({ cli: 'fake', cwd: '/tmp', rows: 24, cols: 80 }));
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
  } finally { bridge.stop(); await s.close(); }
});
