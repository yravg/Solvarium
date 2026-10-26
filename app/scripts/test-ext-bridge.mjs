// Bridge extension and store tools (server/bridge/extensions.mjs): solv.ext.new / check / test on a scaffold and on a bad package,
// solv.book.inspect / compare on the synthetic vessel book (xlg-synth.mjs) and its revision with PFAA JKT pushed 5 days,
// and solv.store.search / get against the real server (server/index.mjs on SQLite in memory) with a signed-in bearer session.
// Synthetic only: acme.* keys, outside.example authors. Usage: node scripts/test-ext-bridge.mjs
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { workspace, createBridge } from '../../server/bridge/core.mjs';
import { TOOLS } from '../../server/bridge/index.mjs';
import { extensionTools } from '../../server/bridge/extensions.mjs';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { writeSolx } from '../src/plugins/solx.js';
import * as E from '../src/engine/engine.js';
import { readGanttWorkbook, ganttToProject } from '../src/io/xlsxGantt.js';
import { writeBook } from '../src/workspace/logic/xlgBook.js';
import { pushBar } from '../src/workspace/logic/xlgSync.js';
import { synthBook } from './xlg-synth.mjs';
import { writeFileSync } from 'node:fs';

let fails = 0, passed = 0;
const ok = (c, m, extra) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || extra === undefined ? '' : ' -> ' + JSON.stringify(extra))); if (c) passed++; else fails++; };
const refused = async (p, code) => { try { await p; return false; } catch (e) { return e.code === code; } };

const dir = mkdtempSync(join(tmpdir(), 'solv-ext-')), ws = workspace(join(dir, 'ws'));
const b = createBridge([...TOOLS.filter(t => !extensionTools.some(x => x.name === t.name)), ...extensionTools], { ws, log: join(dir, 'bridge.log') });
const L = { write: false, remote: false }, call = (t, a, c = L) => b.call(t, a, c);
const enc = (s) => new TextEncoder().encode(s);
let srv, db;

try {
  console.log('scaffold, check, test');
  ok(extensionTools.every(t => b.list(L).some(x => x.name === t.name && x.inputSchema && x.outputSchema)), 'every extension tool is listed with its schemas');
  const n = await call('solv.ext.new', { key: 'acme.board', name: 'Board' });
  ok(n.manifest.key === 'acme.board' && n.manifest.kind === 'window' && n.files.includes('board/index.html') && n.solx.length > 100, 'solv.ext.new scaffolds a window extension', n.manifest);
  ok(await refused(call('solv.ext.new', { key: 'Bad Key' }), 'invalid_input'), 'a key that is not reverse-domain is refused');
  const c = await call('solv.ext.check', { solx: n.solx });
  ok(c.ok && c.manifest.tier === 'T0' && c.scopes.length === 1 && c.scopes[0].scope === 'schedule:read' && c.findings.length === 0, 'the scaffold checks clean: schedule:read, T0', c);
  const evil = Buffer.from(writeSolx({ key: 'acme.evil', name: 'Evil', version: '1.0.0', apps: ['solvarium'], author: { name: 'x' }, scopes: ['schedule:read'], commands: [{ id: 'go', kind: 'js', file: 'go.js' }] },
    { 'go.js': enc('return eval("1+1");') })).toString('base64');
  const e = await call('solv.ext.check', { solx: evil });
  ok(!e.ok && e.findings.some(f => f.file === 'go.js' && /eval/.test(f.rule)), 'eval in a command is a scan finding', e.findings);
  ok(await refused(call('solv.ext.check', { solx: Buffer.from('not a zip').toString('base64') }), 'invalid_input'), 'bytes that are not a .solx are refused');
  const cmd = Buffer.from(writeSolx({ key: 'acme.count', name: 'Count', version: '1.0.0', apps: ['solvarium'], author: { name: 'x' }, scopes: ['schedule:read'], commands: [{ id: 'count', kind: 'js', file: 'count.js' }] },
    { 'count.js': enc('const a = await sol.activities.list(); return a.length;') })).toString('base64');
  let t = await call('solv.ext.test', { solx: cmd });
  ok(t.ok && t.rows.length === 1 && t.rows[0].status === 'pass' && t.rows[0].project === 'construction demo', 'solv.ext.test: the command passes twice on the construction demo', t);
  const p = (await call('solv.project.import', { dataset: 'j30' })).id;
  t = await call('solv.ext.test', { solx: cmd, project: p });
  ok(t.ok && t.rows[0].project === p, 'and on a staged project', t.rows);
  t = await call('solv.ext.test', { solx: n.solx });
  ok(t.rows.some(r => r.kind === 'window' && r.status === 'not run'), 'a window is listed as not run');

  console.log('Excel books');
  const { book } = synthBook(), { project, meta } = ganttToProject(readGanttWorkbook(book));
  const jkt = project.activities.find(a => a.name === 'PFAA JKT').id, pushed = pushBar(project, jkt, 5).project;
  const rev = writeBook({ project: pushed, res: E.solveCPM(pushed), meta, raw: book, base: 'synthetic' }).bytes;
  writeFileSync(join(ws.inbox, 'rev1.xlsm'), new Uint8Array(book));
  const i = await call('solv.book.inspect', { file: 'rev1.xlsm' });
  ok(i.bars > 0 && i.vessels === 2 && i.ntp.some(x => x.sheet === 'NTP' && x.merge > 0) && i.startDate === '2027-01-09' && i.unnamed.length === 1 && i.barNames > 0, 'solv.book.inspect: two vessels, bars, names on 3 of 4 bars, the NTP sheet reading merges', i);
  ok(await refused(call('solv.book.inspect', { file: 'rev1.xlsm' }, { ...L, remote: true }), 'forbidden'), 'a remote caller cannot read the inbox');
  ok(await refused(call('solv.book.inspect', {}), 'invalid_input') && await refused(call('solv.book.inspect', { base64: Buffer.from('no').toString('base64') }), 'invalid_input'), 'no book, or bytes that are not a workbook: invalid_input');
  const cmp = await call('solv.book.compare', { base: { file: 'rev1.xlsm' }, compare: { base64: Buffer.from(rev).toString('base64') } });
  ok(cmp.counts.moved === 3 && cmp.counts.ntp === 5 && cmp.sections[0].rows[0].join('|') === 'Moved|PFAA JKT|HLV|2027-01-14 - 2027-01-23|+5', 'solv.book.compare: JKT +5 moves 3 bars and 5 milestone cells, as the add-in compare', cmp.counts);
  ok((await call('solv.book.compare', { base: { file: 'rev1.xlsm' }, compare: { file: 'rev1.xlsm' } })).counts.moved === 0, 'a book against itself: nothing moved');

  console.log('store');
  ok(b.tool('solv.store.search').local && b.tool('solv.store.get').local, 'store tools are local only');
  ok(await refused(call('solv.store.search', {}, { ...L, remote: true }), 'forbidden'), 'a remote caller cannot use the store tools');
  delete process.env.SOLV_SERVER_URL; delete process.env.SOLV_SERVER_TOKEN;
  ok(await refused(call('solv.store.search', {}), 'unavailable'), 'no SOLV_SERVER_URL / TOKEN: unavailable, says what to set');
  const mailer = memoryMailer(); db = await openTestDb();
  srv = createServer(createApp({ db, mailer, now: () => Date.parse('2026-10-26T09:00:00Z'), admins: ['ops@example.com'] }));
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const post = (path, body, s) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(s ? { authorization: 'Bearer ' + s } : {}) }, body: JSON.stringify(body) });
  const signIn = async (email) => {
    await post('/api/auth/link', { email });
    const m = [...mailer.outbox].reverse().find(x => x.to === email), tok = /signin=([\w-]+)/.exec(m.text)[1];
    const r = await post('/api/auth/signin', { token: tok, name: email.split('@')[0] });
    return (/sm_session=([^;]+)/.exec(r.headers.get('set-cookie') || '') || [])[1];
  };
  const dev = await signIn('dev@outside.example'), ops = await signIn('ops@example.com');
  await fetch(base + '/api/store/me', { method: 'PUT', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + dev }, body: JSON.stringify({ handle: 'outside-dev', name: 'Outside Dev' }) });
  const files = { 'count.js': Buffer.from('const a = await sol.activities.list(); return a.length;').toString('base64') };
  const sub = await (await post('/api/store/submissions', { manifest: { key: 'acme.count', name: 'Count', version: '1.0.0', apps: ['solvarium'], author: { name: 'Outside Dev' }, scopes: ['schedule:read'], commands: [{ id: 'count', kind: 'js', file: 'count.js' }] }, files, category: 'analysis' }, dev)).json();
  await post('/api/store/submissions/' + sub.submission.id + '/review', { decision: 'approve' }, ops);
  process.env.SOLV_SERVER_URL = base; process.env.SOLV_SERVER_TOKEN = dev;
  const s = await call('solv.store.search', { category: 'analysis' });
  ok(s.listings.length === 1 && s.listings[0].key === 'acme.count' && s.listings[0].kind === 'command' && s.listings[0].author === 'Outside Dev', 'solv.store.search finds the approved listing on its shelf', s);
  ok((await call('solv.store.search', { q: 'nothing-like-this' })).listings.length === 0, 'a query with no match is empty');
  const g = await call('solv.store.get', { key: 'acme.count' });
  ok(g.manifest.version === '1.0.0' && (await call('solv.ext.check', { solx: g.solx })).ok, 'solv.store.get returns the latest as a .solx that checks clean');
  ok((await call('solv.ext.test', { solx: g.solx })).ok, 'and the downloaded package passes the test kit');
  ok(await refused(call('solv.store.get', { key: 'acme.missing' }), 'not_found'), 'an unknown key is not_found');
  process.env.SOLV_SERVER_TOKEN = 'not-a-session';
  ok(await refused(call('solv.store.search', {}), 'forbidden'), 'a bad session is forbidden');
} catch (e) { ok(false, 'threw: ' + (e && e.stack || e)); }
finally {
  if (srv) srv.close(); if (db && db.close) await db.close();
  delete process.env.SOLV_SERVER_URL; delete process.env.SOLV_SERVER_TOKEN;
  rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${passed} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
