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
  ok(!/wasm-unsafe-eval/.test(page) && !/wasm-unsafe-eval/.test(S.FRAME_PAGE_CSP), 'the app page and the other frame keep the strict policy');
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

console.log('\n' + n + ' checks passed');
