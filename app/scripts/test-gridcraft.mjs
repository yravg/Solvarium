// GridCraft mount (roadmap docs/roadmap/gridcraft-link.md): find it from the palette (step 1), the build pin (step 4), the bridge and the
// reviewed save (step 5). Pure logic, no DOM, no browser. The browser half: scripts/test-gridcraft-ui.mjs.
// Run: node scripts/test-gridcraft.mjs
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

console.log('step 1: the palette finds GridCraft');
{
  const C = await import('../src/workspace/logic/commands.js');
  const features = [];
  for (const id of ['F115', 'F127']) { const d = (await import('../src/workspace/features/' + id + '.js')).default; features.push({ ...d, state: 'ready' }); }
  const cmds = C.buildCommands({ app: {}, features, views: [], role: 'planner', projects: [] });
  eq(C.searchCommands(cmds, 'gridcraft').map(r => r.cmd.id).sort(), ['open:F115', 'open:F127'], '"gridcraft" lists the workbook viewer and the field extract');
  const w = (await import('../src/workspace/features/F182.js')).default;
  ok(w.keywords.includes('gridcraft') && w.id === 'F182', 'the GridCraft window is F182 and answers to "gridcraft"');
  const R = await import('../src/workspace/logic/ribbon.js');
  const items = R.ribbonModel('plan', { t: (k) => k, features: new Map([['F182', { ...w, state: 'ready' }]]), nameOf: (x) => x, role: 'planner', tab: 'gantt' }, {}).flatMap(c => c.items);
  const it = items.find(i => i.key === 'f:F182');
  ok(it && it.testid === 'rb-f-F182' && it.act.id === 'F182', 'step 8: the Plan ribbon opens GridCraft');
}

console.log('step 4: the build output is the pinned commit');
{
  const B = await import('./build-gridcraft.mjs');
  const pin = '66ce6be4743f4227047f76f56815520f824e6d81', other = '0'.repeat(40);
  const notice = `| App | Source | Pinned commit | Licence |\n|---|---|---|---|\n| WordCraft | https://x/w | ${other} | MIT |\n| GridCraft | https://github.com/storytold/gridcraft | ${pin} | MIT OR Apache-2.0 |\n`;
  eq(B.parsePin(notice), pin, 'the pin is the GridCraft row of crafts/NOTICE.md, not another app\'s');
  eq([B.parsePin(''), B.parsePin('| GridCraft | u | notasha | l |')], [null, null], 'no row or a bad sha is no pin');
  const dir = mkdtempSync(join(tmpdir(), 'gc-'));
  try {
    ok(!B.checkOutput(dir, pin).ok && /index\.html/.test(B.checkOutput(dir, pin).reason), 'an empty folder is no output');
    writeFileSync(join(dir, 'index.html'), '<html></html>');
    ok(/gridcraft\.build\.json/.test(B.checkOutput(dir, pin).reason), 'an output without a stamp is not proven');
    B.writeStamp(dir, other, 'trunk');
    ok(!B.checkOutput(dir, pin).ok && /pin is 66ce6be4743f/.test(B.checkOutput(dir, pin).reason), 'a stamp for another commit is stale');
    B.writeStamp(dir, pin, 'trunk');
    eq(B.checkOutput(dir, pin), { ok: true, commit: pin, reason: '' }, 'a stamp equal to the pin is current');
    writeFileSync(join(dir, B.STAMP), '{"app":"gridcraft","commit":"abc"}');
    ok(!B.checkOutput(dir, pin).ok, 'a malformed stamp is refused');
  } finally { rmSync(dir, { recursive: true, force: true }); }
  // the real output, when this machine built it: its recorded commit equals the pin Milestone holds (skipped without the output or Milestone)
  let real = null; try { real = B.readPin(); } catch { /* no Milestone checkout */ }
  if (real && existsSync(join(B.OUT, 'index.html'))) {
    const r = B.checkOutput(B.OUT, real);
    ok(r.ok, 'app/public/gridcraft was built from the pin in Milestone crafts/NOTICE.md (' + (r.reason || real.slice(0, 12)) + ')');
    ok(JSON.parse(readFileSync(join(B.OUT, B.STAMP), 'utf8')).commit === real, 'the recorded commit equals the pin');
  } else console.log('SKIP  real output or Milestone checkout not present');
}

console.log('step 4: only the GridCraft frame page may run wasm');
{
  const S = await import('../../deploy/serve.mjs');
  const page = S.contentSecurityPolicy('');
  ok(S.cspFor('/gridcraft/index.html', '.html', page) === S.GRIDCRAFT_CSP && S.cspFor('/gridcraft/', '.html', page) === S.GRIDCRAFT_CSP, 'the frame page gets its own policy');
  ok(/'wasm-unsafe-eval'/.test(S.GRIDCRAFT_CSP) && /frame-ancestors 'self'/.test(S.GRIDCRAFT_CSP) && /connect-src 'self'/.test(S.GRIDCRAFT_CSP) && !/https?:|\*/.test(S.GRIDCRAFT_CSP), 'wasm allowed, framed by this origin only, no outside host');
  const pageScript = page.split(';').map(s => s.trim()).find(s => s.startsWith('script-src ')) || '';
  ok(!/'unsafe-inline'|'unsafe-eval'/.test(pageScript) && !/wasm-unsafe-eval/.test(S.FRAME_PAGE_CSP), 'the app page keeps no unsafe-inline/unsafe-eval in script-src and the plugin frame keeps no wasm');
  ok(S.cspFor('/gridcraft/gridcraft-web.js', '.js', page) === null && S.cspFor('/gridcraft-x/index.html', '.html', page) === page && S.cspFor('/', '.html', page) === page, 'other paths get the page policy or none, never the GridCraft one, near names included');
  ok(/frame-src 'self'/.test(page), 'the app page may frame this origin');
}

console.log('step 5: the bridge trusts one window, one origin');
const G = await import('../src/workspace/logic/gridcraftBridge.js');
const { writeXlsx } = await import('../src/analysis/quality/xlsx.js');
const book = (rows) => writeXlsx([{ name: 'Plan', rows }, { name: 'Notes', rows: [['n1']] }]);
{
  const frame = {}, stranger = {};
  ok(G.trusted({ origin: 'http://h', source: frame }, frame, 'http://h'), 'the frame on our origin is heard');
  ok(!G.trusted({ origin: 'http://evil', source: frame }, frame, 'http://h'), 'another origin is not heard');
  ok(!G.trusted({ origin: 'http://h', source: stranger }, frame, 'http://h'), 'another window on our origin is not heard');
  ok(!G.trusted({ origin: 'http://h', source: null }, frame, 'http://h') && !G.trusted({ origin: 'http://h', source: frame }, null, 'http://h'), 'no source or no frame is not heard');
  eq(G.parse({ type: 'gridcraft:ready', version: '0.1.0' }), { type: 'ready', version: '0.1.0' }, 'ready');
  eq(G.parse({ type: 'gridcraft:dirty', dirty: true }), { type: 'dirty', dirty: true }, 'dirty');
  eq(G.parse({ type: 'gridcraft:failed', error: 'x'.repeat(500) }).error.length, 200, 'a failure text is capped');
  const bytes = book([['a', 1]]);
  const s = G.parse({ type: 'gridcraft:save', name: 'C:\\x\\Plan.xlsx', bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
  ok(s && s.type === 'save' && s.name === 'Plan.xlsx' && s.bytes instanceof Uint8Array && s.bytes.length === bytes.length, 'save: a workbook as an ArrayBuffer, the name cut to its file name');
  ok(G.parse({ type: 'gridcraft:save', name: 'a.xlsx', bytes }).bytes.length === bytes.length, 'save: Uint8Array bytes too');
  eq([G.parse(null), G.parse('x'), G.parse({ type: 'other' }), G.parse({ type: 'gridcraft:save', name: 'a.xlsx', bytes: 'x' }), G.parse({ type: 'gridcraft:save', name: 'a.xlsx', bytes: new Uint8Array([1, 2, 3, 4]) })],
    [null, null, null, null, null], 'unknown types, a text for bytes and bytes that are not a workbook are dropped');
  ok(G.parse({ type: 'gridcraft:save', name: 'a.pdf', bytes }) === null, 'save: an export as PDF is not a workbook change');
  ok(G.parse({ type: 'gridcraft:save', name: 'a.xlsx', bytes: new Uint8Array(51 * 1024 * 1024).fill(0x50) }) === null, 'save: over the upload limit is dropped');
  eq(G.openMessage('Plan.xlsx', bytes), { type: 'gridcraft:open', name: 'Plan.xlsx', bytes }, 'open carries name and bytes');
}

console.log('step 5: a save is a pending change with a diff, never an edit');
{
  const v0 = book([['Task', 'Days'], ['A', 3], ['B', 4]]);
  const v1 = book([['Task', 'Days'], ['A', 5], ['B', 4], ['C', 2]]);
  const d = G.diffBooks(v0, v1);
  eq(d.changes.map(c => [c.sheet, c.ref, c.was, c.now]), [['Plan', 'B2', '3', '5'], ['Plan', 'A4', '', 'C'], ['Plan', 'B4', '', '2']], 'the diff lists the changed and the added cells, by sheet and address');
  eq(G.diffBooks(v1, v0).changes.map(c => [c.ref, c.was, c.now]), [['B2', '5', '3'], ['A4', 'C', ''], ['B4', '2', '']], 'a removed cell shows its old value and an empty new one');
  eq(G.diffBooks(v0, v0), { changes: [], total: 0 }, 'identical books have no diff');
  const big = G.diffBooks(book([['x']]), book(Array.from({ length: 700 }, (_, i) => [i])));
  ok(big.changes.length === 500 && big.total === 700, 'the shown diff is capped at 500, the total is exact');

  let s = G.start('Plan.xlsx', v0);
  ok(s.base.bytes === v0 && s.pending.length === 0 && !G.canUndo(s), 'a new session has the opened book and nothing pending');
  s = G.reduce(s, { type: 'save', name: 'Plan.xlsx', bytes: v1, at: 't1' });
  ok(s.base.bytes === v0 && s.pending.length === 1 && s.pending[0].diff.total === 3, 'a save leaves the accepted book alone and queues a change with its diff');
  const id = s.pending[0].id;
  const s0 = G.start('Plan.xlsx', v0);
  eq(G.reduce(s0, { type: 'save', name: 'Plan.xlsx', bytes: v0, at: 't2' }), s0, 'a save that changes nothing queues nothing');
  eq(G.reduce(s, { type: 'save', name: 'Plan.xlsx', bytes: v0, at: 't2' }).pending.length, 0, 'a save that undoes the pending edits clears it: the grid equals the accepted book again');
  eq(G.reduce(G.reduce(s, { type: 'save', name: 'Plan.xlsx', bytes: book([['Task', 'Days'], ['A', 9], ['B', 4]]), at: 't2' }), { type: 'noop' }).pending.length, 1, 'a later save replaces the pending one (the grid holds all edits so far)');
  s = G.reduce(s, { type: 'accept', id, by: 'Ana', at: 't3' });
  ok(s.base.bytes === v1 && s.pending.length === 0 && G.canUndo(s) && s.log.at(-1).text.includes('Accepted') && s.log.at(-1).by === 'Ana', 'accept makes it the accepted book, keeps the old one for undo and logs who');
  s = G.reduce(s, { type: 'undo', by: 'Ana', at: 't4' });
  ok(s.base.bytes === v0 && !G.canUndo(s) && s.log.at(-1).text.includes('Undid'), 'undo brings the old book back');
  let r = G.reduce(s, { type: 'save', name: 'Plan.xlsx', bytes: v1, at: 't5' });
  r = G.reduce(r, { type: 'reject', id: r.pending[0].id, reason: 'wrong sheet', by: 'Ana', at: 't6' });
  ok(r.base.bytes === v0 && r.pending.length === 0 && r.log.at(-1).text.includes('Rejected') && r.log.at(-1).text.includes('wrong sheet'), 'reject drops the change, keeps the book, logs the reason');
  eq(G.reduce(s, { type: 'accept', id: 'nope' }), s, 'accept of an unknown change does nothing');
  const q = G.reduce(s, { type: 'save', name: 'Plan.xlsx', bytes: v1, at: 'a' });
  eq(G.reduce(q, { type: 'reject', id: 'x' }), q, 'reject of an unknown change does nothing');
  ok(q.reload === s.reload && G.reduce(q, { type: 'accept', id: q.pending[0].id }).reload === s.reload, 'queueing and accepting leave the grid as it is (it already shows the edit)');
  ok(r.reload > q.reload && s.reload > G.start('Plan.xlsx', v0).reload, 'reject and undo reload the grid with the accepted book, so it never shows an unreviewed edit');
}

console.log('steps 6 + 7: the hand-off to Milestone (logic/milestoneHandoff.js)');
{
  const H = await import('../src/workspace/logic/milestoneHandoff.js');
  const MS = 'https://milestone.test', bytes = new Uint8Array([0x50, 0x4B, 1, 2, 3]);
  const reply = (status, body) => async () => ({ status, body });
  eq(await H.probe(reply(200, { available: true, audiences: [MS, 'https://other.test'] })), { available: true, audience: MS }, 'the probe takes the first audience when the server says yes');
  for (const r of [reply(404, { error: 'Not found.' }), reply(401, { error: 'Sign in first.' }), reply(0, { error: 'offline' }), reply(200, { available: false, audiences: [MS] }), reply(200, { available: true, audiences: [] }), reply(200, { available: true, audiences: ['javascript:alert(1)'] }), reply(200, null), async () => { throw new Error('x'); }]) {
    eq(await H.probe(r), { available: false, audience: '' }, 'no, an older server, a signed-out visitor or a bad answer: unavailable, so the button stays hidden');
  }
  ok(H.canOffer({ available: true, org: 5, project: 1, hasBook: true }) && !H.canOffer({ available: false, org: 5, project: 1, hasBook: true }) && !H.canOffer({ available: true, org: null, project: 1, hasBook: true }) && !H.canOffer({ available: true, org: 5, project: null, hasBook: true }) && !H.canOffer({ available: true, org: 5, project: 1, hasBook: false }), 'the button shows only with the endpoint, an organisation, a project and a book');
  const meta = await H.bookMeta('Plan.xlsx', bytes);
  ok(meta.name === 'Plan.xlsx' && meta.size === 5 && /^[0-9a-f]{64}$/.test(meta.sha256), 'the workbook meta is name, size and a SHA-256');
  eq((await H.bookMeta('x.xlsx', new Uint8Array(0))).sha256, 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'the hash is real SHA-256');
  const payload = (o) => 'v1.' + Buffer.from(JSON.stringify(o)).toString('base64url') + '.sig';
  eq(H.jtiOf(payload({ jti: 'abc' })), 'abc', 'the ticket id is read from the payload');
  eq([H.jtiOf('x'), H.jtiOf(''), H.jtiOf(null), H.jtiOf('v1.%%%.x')], ['', '', '', ''], 'junk gives no id');
  const win = {}, other = {};
  const ev = (o) => ({ source: win, origin: MS, data: { type: 'milestone:ready', jti: 'j1' }, ...o });
  ok(H.readyFrom(ev(), win, MS, 'j1'), 'the ready message from the window we opened, its origin and its ticket id is heard');
  ok(!H.readyFrom(ev({ source: other }), win, MS, 'j1') && !H.readyFrom(ev({ origin: 'https://evil.test' }), win, MS, 'j1') && !H.readyFrom(ev({ data: { type: 'milestone:ready', jti: 'j2' } }), win, MS, 'j1') && !H.readyFrom(ev({ data: { type: 'other', jti: 'j1' } }), win, MS, 'j1') && !H.readyFrom(ev({ data: null }), win, MS, 'j1') && !H.readyFrom(null, win, MS, 'j1'), 'another window, another origin, another ticket, another type and junk are ignored');
  eq(H.workbookMessage('j1', 'Plan.xlsx', bytes), { type: 'solvarium:workbook', jti: 'j1', name: 'Plan.xlsx', bytes }, 'the workbook message shape Milestone expects');

  // the whole flow with fakes: the window opens first (pop-up rule), then the ticket, then the workbook after the ready message
  const flow = async (post, pageSays) => {
    const calls = [], sent = [], handlers = []; let nav = '', closed = false;
    const w = { location: { set href(v) { nav = v; } }, postMessage: (m, o, t) => sent.push({ m, o, t }), close: () => { closed = true; } };
    const p = H.handoff({ request: async (m, path, body) => { calls.push([m, path, body]); return post; }, org: 5, project: 1, audience: MS, book: { name: 'Plan.xlsx', bytes }, open: () => w, listen: (h) => { handlers.push(h); return () => handlers.splice(handlers.indexOf(h), 1); }, timeoutMs: 30 });
    await new Promise(r => setTimeout(r, 5));
    if (pageSays) for (const h of [...handlers]) h({ source: w, origin: MS, data: { type: 'milestone:ready', jti: 'j1' } });
    return { out: await p, calls, sent, nav: () => nav, closed: () => closed, handlers };
  };
  const good = { status: 200, body: { ticket: payload({ jti: 'j1' }), url: MS + '/#/crafts?p=1&t=T' } };
  let f = await flow(good, true);
  ok(f.out.ok && f.calls[0][0] === 'POST' && f.calls[0][1] === '/api/auth/ticket' && f.calls[0][2].org === 5 && f.calls[0][2].workbook.size === 5 && f.calls[0][2].audience === MS, 'the ticket request names organisation, project, audience and the workbook meta');
  ok(f.nav() === good.body.url && f.sent.length === 1 && f.sent[0].o === MS && f.sent[0].m.type === 'solvarium:workbook' && f.sent[0].m.bytes.length === 5, 'the window goes to the url and the workbook is posted once, to the audience origin only');
  ok(f.handlers.length === 0, 'the listener is removed afterwards');
  f = await flow(good, false);
  ok(!f.out.ok && f.out.code === 'timeout' && f.sent.length === 0 && f.handlers.length === 0, 'no ready message in time: nothing is sent and the listener is removed');
  f = await flow({ status: 404, body: { error: 'Not found.' } }, false);
  ok(!f.out.ok && f.out.error === 'Not found.' && f.closed() && f.nav() === '', 'a refused ticket closes the blank window and shows the server text');
  f = await flow({ status: 0, body: { error: 'offline' } }, false);
  ok(!f.out.ok && f.closed(), 'no server: the same');
  const blocked = await H.handoff({ request: async () => good, org: 5, project: 1, audience: MS, book: { name: 'a.xlsx', bytes }, open: () => null, listen: () => () => {} });
  ok(!blocked.ok && blocked.code === 'popup', 'a blocked pop-up is reported');
}

console.log('\n' + n + ' checks passed');
