// Home chat @mentions and file attachments (port of Clausarium 9b446c97). Client side: app/src/workspace/logic/chatMentions.js
// (the @ query, the picker list, the request's attachments, the CLI folders). Server side: server/chat/attach.mjs (Node; the Rust
// twin is engine-rs/crates/solvarium-server/src/routes/attach.rs): a mentioned path is read only inside SOLV_ATTACH_ROOTS (no ..
// escape, no symlink out), 2 MB a file, text / PDF / xlsx become text, a binary is refused with a clear message.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { createRequire } from 'node:module';
import * as M from '../src/workspace/logic/chatMentions.js';
import { attachmentBlock, rootsOf, ATT, HEAD } from '../../server/chat/attach.mjs';
import { createUpstream, houseEgress } from '../../server/chat/upstream.mjs';
import { createServer } from 'node:http';
import { realpathSync } from 'node:fs';
import { cliPtyMiddleware, grantStore } from '../cliPty.mjs';

const { zipSync, strToU8 } = createRequire(import.meta.url)('fflate');
const b64 = (s) => Buffer.from(s).toString('base64');

// ---- fixtures (the parity scenario builds the same ones) ----
export function pdfOf(content) {
  const z = deflateSync(Buffer.from(content, 'latin1'));
  return Buffer.concat([Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Length ${z.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'), z, Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1')]);
}
export function xlsxOf() {
  return Buffer.from(zipSync({
    'xl/workbook.xml': strToU8('<workbook><sheets><sheet name="Plan" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    'xl/sharedStrings.xml': strToU8('<sst><si><t>Activity</t></si><si><t xml:space="preserve">Pile &amp; cap</t></si></sst>'),
    'xl/worksheets/sheet1.xml': strToU8('<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>Days</t></is></c></row>'
      + '<row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"><v>12</v></c></row></sheetData></worksheet>'),
  }));
}

test('mentionAt finds the @ word under the caret, and only at a word start', () => {
  assert.deepEqual(M.mentionAt('read @sched', 11), { start: 5, end: 11, query: 'sched' });
  assert.deepEqual(M.mentionAt('@', 1), { start: 0, end: 1, query: '' });
  assert.equal(M.mentionAt('mail me@site', 12), null, 'an e-mail is not a mention');
  assert.equal(M.mentionAt('read @sched now', 15), null, 'a space ends the mention');
  assert.deepEqual(M.mentionAt('see @/work/a', 12), { start: 4, end: 12, query: '/work/a' });
});

test('insertMention puts the path in, quotes one with spaces, keeps a folder open', () => {
  assert.deepEqual(M.insertMention('read @sc', { start: 5, end: 8 }, '/w/plan.txt', false), { text: 'read @/w/plan.txt ', caret: 18 });
  assert.deepEqual(M.insertMention('@x', { start: 0, end: 2 }, '/w/my files/a.txt', false), { text: '@"/w/my files/a.txt" ', caret: 21 });
  assert.deepEqual(M.insertMention('@x', { start: 0, end: 2 }, '/w/docs', true), { text: '@/w/docs/', caret: 9 });
});

test('mentionsIn lists the mentioned paths once, quoted or not; a plain @name is not a path', () => {
  assert.deepEqual(M.mentionsIn('compare @/w/a.txt with @"/w/my b.md" and @/w/a.txt, ask @john'), ['/w/a.txt', '/w/my b.md']);
  assert.deepEqual(M.mentionsIn('see @C:\\jobs\\notes.txt.'), ['C:\\jobs\\notes.txt']);
  assert.deepEqual(M.mentionsIn('no mentions here'), []);
});

test('pickList filters the folder list by the typed name: folders first, at most 8', () => {
  const entries = [{ name: 'b.txt', dir: false }, { name: 'Budget', dir: true }, { name: 'a.md', dir: false }, ...Array.from({ length: 12 }, (_, i) => ({ name: 'bx' + i, dir: false }))];
  const out = M.pickList(entries, '/w', 'b');
  assert.equal(out.length, 8);
  assert.deepEqual(out[0], { name: 'Budget', dir: true, path: '/w/Budget' });
  assert.ok(out.every(e => e.name.toLowerCase().includes('b')));
  assert.deepEqual(M.pickList([{ name: 'x', dir: false }], 'C:\\w', ''), [{ name: 'x', dir: false, path: 'C:\\w\\x' }]);
});

test('listTarget: a typed path lists its folder; a bare word searches the granted folders', () => {
  assert.deepEqual(M.listTarget('/w/docs/pl'), { dir: '/w/docs', filter: 'pl' });
  assert.deepEqual(M.listTarget('C:\\w\\pl'), { dir: 'C:\\w', filter: 'pl' });
  assert.deepEqual(M.listTarget('plan'), { dir: null, filter: 'plan' });
});

test('splitPicked: schedules and references keep the import path; other files ride with the message', () => {
  const f = (name, size = 10) => ({ name, size });
  const r = M.splitPicked([f('a.xer'), f('notes.txt'), f('b.pdf'), f('log.md')], ['.xer', '.pdf']);
  assert.deepEqual(r.local.map(x => x.name), ['a.xer', 'b.pdf']);
  assert.deepEqual(r.server.map(x => x.name), ['notes.txt', 'log.md']);
});

test('checkAdd refuses the sixth file and a file over 2 MB', () => {
  const five = Array.from({ length: 5 }, (_, i) => ({ name: i + '.txt', size: 1 }));
  assert.equal(M.checkAdd(five, { name: 'x.txt', size: 1 }), 'too_many');
  assert.equal(M.checkAdd([], { name: 'x.txt', size: M.MENTION.bytes + 1 }), 'too_large');
  assert.equal(M.checkAdd([], { name: 'x.txt', size: 5 }), null);
});

test('attachmentsFor builds the request list: files with data, mentions with path, at most 5', () => {
  const out = M.attachmentsFor({ files: [{ name: 'n.txt', size: 3, type: 'text/plain', data: 'YWJj' }], mentions: ['/w/a.txt', '/w/b.txt'] });
  assert.deepEqual(out, [
    { kind: 'file', name: 'n.txt', size: 3, type: 'text/plain', data: 'YWJj' },
    { kind: 'path', name: 'a.txt', path: '/w/a.txt' },
    { kind: 'path', name: 'b.txt', path: '/w/b.txt' },
  ]);
  assert.equal(M.attachmentsFor({ files: [], mentions: ['1', '2', '3', '4', '5', '6'].map(x => '/w/' + x) }).length, 5);
  assert.equal(M.b64(new TextEncoder().encode('abc')), 'YWJj');
});

test('cliDirs: the folders a CLI must be allowed to read for the mentioned paths', () => {
  assert.deepEqual(M.cliDirs(['/w/a.txt', '/w/b.txt', '/x/y/c.md']), ['/w', '/x/y']);
  assert.deepEqual(M.cliDirs(['C:\\w\\a.txt']), ['C:\\w']);
});

// ---- server: server/chat/attach.mjs ----
const tmp = mkdtempSync(join(tmpdir(), 'chat-att-'));
const root = join(tmp, 'root'), outside = join(tmp, 'outside');
mkdirSync(join(root, 'sub'), { recursive: true }); mkdirSync(outside);
writeFileSync(join(root, 'notes.txt'), '\uFEFFline one\r\nline two');
writeFileSync(join(root, 'sub', 'deep.md'), '# deep');
writeFileSync(join(outside, 'secret.txt'), 'SECRET');
writeFileSync(join(root, 'big.txt'), 'x'.repeat(ATT.fileBytes + 1));
writeFileSync(join(root, 'blob.bin'), Buffer.from([1, 2, 0, 3]));
symlinkSync(join(outside, 'secret.txt'), join(root, 'link.txt'));
const roots = [root];
const err = (fn) => { try { fn(); } catch (e) { return [e.status, e.message]; } return null; };

test('rootsOf: SOLV_ATTACH_ROOTS when set; else, on a local server, the granted folders; hosted with none: no roots', () => {
  const none = join(tmp, 'no-grants.json'), granted = join(tmp, 'grants.json');
  writeFileSync(granted, JSON.stringify({ grants: [{ path: root }, { path: 'relative' }, { nope: 1 }] }));
  assert.deepEqual(rootsOf({ SOLV_ATTACH_ROOTS: ` ${root} :relative:`, SOLV_FS_GRANTS: none }), [root]);
  assert.deepEqual(rootsOf({ SOLV_FS_GRANTS: none }), []);
  assert.deepEqual(rootsOf({ SOLV_FS_GRANTS: granted }), [root], 'local, no env: the granted folders');
  assert.deepEqual(rootsOf({ SOLV_FS_GRANTS: granted, APP_URL: 'http://127.0.0.1:33033' }), [root]);
  assert.deepEqual(rootsOf({ SOLV_FS_GRANTS: granted, NODE_ENV: 'production' }), [], 'hosted: never the grants file');
  assert.deepEqual(rootsOf({ SOLV_FS_GRANTS: granted, APP_URL: 'https://app.example.com' }), []);
});

test('a granted-folder @path is read with no SOLV_ATTACH_ROOTS on a local server; hosted it is refused', () => {
  const granted = join(tmp, 'grants2.json');
  writeFileSync(granted, JSON.stringify({ grants: [{ path: root }] }));
  const local = rootsOf({ SOLV_FS_GRANTS: granted });
  assert.equal(attachmentBlock([{ kind: 'path', path: join(root, 'sub', 'deep.md') }], local), HEAD + '\n### deep.md (mentioned)\n# deep');
  assert.deepEqual(err(() => attachmentBlock([{ path: join(outside, 'secret.txt') }], local)), [400, 'secret.txt: that path is outside the allowed folders.']);
  assert.equal(err(() => attachmentBlock([{ path: join(root, 'notes.txt') }], rootsOf({ SOLV_FS_GRANTS: granted, NODE_ENV: 'production' })))[0], 400);
});

test('attachmentBlock reads a mentioned path inside a root, relative or absolute, BOM and CRLF cleaned', () => {
  const s = attachmentBlock([{ path: join(root, 'notes.txt') }, { path: 'sub/deep.md' }], roots);
  assert.equal(s, HEAD + '\n### notes.txt (mentioned)\nline one\nline two\n\n### deep.md (mentioned)\n# deep');
});

test('attachmentBlock refuses a path escape, a symlink out, a missing file, a folder, no roots', () => {
  assert.deepEqual(err(() => attachmentBlock([{ path: '../outside/secret.txt' }], roots)), [400, 'secret.txt: that path is outside the allowed folders.']);
  assert.deepEqual(err(() => attachmentBlock([{ path: join(outside, 'secret.txt') }], roots)), [400, 'secret.txt: that path is outside the allowed folders.']);
  assert.deepEqual(err(() => attachmentBlock([{ path: join(outside, 'nothing.txt') }], roots)), [400, 'nothing.txt: that path is outside the allowed folders.'], 'no probing outside the roots');
  assert.deepEqual(err(() => attachmentBlock([{ path: 'link.txt' }], roots)), [400, 'link.txt: that path is outside the allowed folders.']);
  assert.deepEqual(err(() => attachmentBlock([{ path: 'nope.txt' }], roots)), [400, 'nope.txt: no such file in the allowed folders.']);
  assert.deepEqual(err(() => attachmentBlock([{ path: 'sub' }], roots)), [400, 'sub: is a folder, not a file; mention a file.']);
  assert.deepEqual(err(() => attachmentBlock([{ path: 'notes.txt' }], [])), [400, 'Mentioned paths are read only from folders granted on this computer, or from a server\'s allowed folders (SOLV_ATTACH_ROOTS); attach the file instead.']);
});

test('attachmentBlock size cap and binary refusal, for a path and for uploaded data', () => {
  assert.deepEqual(err(() => attachmentBlock([{ path: 'big.txt' }], roots)), [400, 'big.txt: larger than 2 MB; attach a smaller file or paste the part you need.']);
  assert.deepEqual(err(() => attachmentBlock([{ name: 'big.txt', data: Buffer.alloc(ATT.fileBytes + 1, 120).toString('base64') }], roots)), [400, 'big.txt: larger than 2 MB; attach a smaller file or paste the part you need.']);
  assert.deepEqual(err(() => attachmentBlock([{ path: 'blob.bin' }], roots)), [400, 'blob.bin: binary files cannot be read; attach text, PDF or xlsx.']);
  assert.deepEqual(err(() => attachmentBlock([{ name: 'x.txt', data: 'not base64!' }], roots)), [400, 'x.txt: the file data is not base64.']);
  assert.deepEqual(err(() => attachmentBlock([{ name: 'bad.txt', data: Buffer.from([0xff, 0xfe, 0x41]).toString('base64') }], [])), [400, 'bad.txt: binary files cannot be read; attach text, PDF or xlsx.']);
});

test('attachmentBlock: uploaded text, PDF and xlsx become text; metadata-only entries are skipped', () => {
  const pdf = pdfOf('BT /F1 12 Tf 72 712 Td (Hello \\(site\\)) Tj 0 -14 Td [(Pour) -250 ( slab)] TJ ET');
  const s = attachmentBlock([{}, { name: 'n.md', data: b64('hi') }, { name: 'r.pdf', data: pdf.toString('base64') }, { name: 'p.xlsx', data: xlsxOf().toString('base64') }], []);
  assert.equal(s, HEAD + '\n### n.md\nhi\n\n### r.pdf\nHello (site)\nPour slab\n\n### p.xlsx\n## Plan\nA1=Activity\tB1=Days\nA2=Pile & cap\tB2=12');
  assert.deepEqual(err(() => attachmentBlock([{ name: 'scan.pdf', data: pdfOf('q 1 0 0 1 0 0 cm /Im1 Do Q').toString('base64') }], [])), [400, 'scan.pdf: this PDF has no text layer (a scan?); paste the text instead.']);
  assert.deepEqual(err(() => attachmentBlock([{ name: 'w.xlsx', data: b64('PK not a zip') }], [])), [400, 'w.xlsx: the workbook could not be read.']);
  assert.equal(attachmentBlock([{ name: 'meta-only', size: 3 }], []), '');
});

test('attachmentBlock caps characters per file and in total', () => {
  const big = 'y'.repeat(ATT.fileChars + 5);
  const s = attachmentBlock([{ name: 'a.txt', data: b64(big) }], []);
  assert.ok(s.endsWith(`\n[cut: the first ${ATT.fileChars} of ${ATT.fileChars + 5} characters]`));
  const four = Array.from({ length: 4 }, (_, i) => ({ name: i + '.txt', data: b64(big) }));
  const t = attachmentBlock(four, []);
  assert.ok(t.includes(`[cut: the first ${ATT.totalChars - 3 * ATT.fileChars} of`), 'the fourth file gets what is left of the total');
  const five = attachmentBlock([...four, { name: '5.txt', data: b64('z') }], []);
  assert.ok(five.endsWith(`[more attachments left out: the ${ATT.totalChars} character cap is reached]`));
  assert.ok(!five.includes('### 5.txt'));
});

test('credits with the house key: an e-mail and a phone in an attachment are masked before the upstream call, the reply restored', async () => {
  const system = attachmentBlock([{ name: 'crew.txt', data: b64('Site lead budi.s@contractor.co.id, +62 812-3456-7890') }], []);
  let sent = null;
  const fetchImpl = async (url, init) => {
    sent = { url, body: init.body };
    const reply = { choices: [{ delta: { content: 'Ask [EMAIL_1] or [PHONE_1].' } }] };
    return new Response('data: ' + JSON.stringify(reply) + '\n\ndata: [DONE]\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  const up = createUpstream({ env: { SOLV_CHAT_UPSTREAM_KEY: 'k-test', SOLV_CHAT_UPSTREAM_PROVIDER: 'openai' }, fetchImpl, log: () => {} });
  let deltas = '';
  const out = await up.credits('gpt-4.1-mini', [{ role: 'user', content: 'who leads the site?' }], d => { deltas += d; }, undefined, system);
  assert.match(sent.url, /^https:\/\/api\.openai\.com\//);
  assert.ok(!sent.body.includes('budi.s@contractor.co.id') && !sent.body.includes('3456'), 'nothing personal leaves');
  assert.ok(sent.body.includes('[EMAIL_1]') && sent.body.includes('[PHONE_1]'));
  assert.equal(out.text, 'Ask budi.s@contractor.co.id or +62 812-3456-7890.');
  assert.equal(deltas, out.text);
  const local = houseEgress({ kind: 'ollama', baseUrl: 'http://127.0.0.1:11434' }, 'a@b.io', []);
  assert.equal(local.system, 'a@b.io', 'a house model on this machine gets the text as it is');
});

test('a Home CLI session gets the granted folders as extra read folders; a folder that is not granted is refused (cliPty.mjs)', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'chat-cli-')));
  const a = join(dir, 'a'), b = join(dir, 'b'), c = join(dir, 'c');
  for (const d of [a, b, c]) mkdirSync(d);
  symlinkSync(c, join(a, 'out'));
  const grants = grantStore(join(dir, 'grants.json'));
  grants.add(a); grants.add(b);
  const calls = [];
  const bridge = { async request(op, args = {}) { calls.push({ op, ...args }); return op === 'spawn' ? { ok: true, session: { sid: 'pty-1' } } : { ok: true }; }, subscribe() { return () => {}; } };
  const srv = createServer((req, res) => cliPtyMiddleware({ bridge, owner: () => true, grants, picks: () => ({}) })(req, res, () => { res.statusCode = 404; res.end(); }));
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const post = (body) => fetch('http://127.0.0.1:' + srv.address().port + '/api/agents/cli/sessions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  try {
    assert.equal((await post({ cli: 'claude', cwd: a, addDirs: [b, b] })).status, 200);
    assert.deepEqual(calls.at(-1).addDirs, [b], 'deduped, sent as the real path');
    assert.equal((await post({ cli: 'claude', cwd: a, addDirs: [c] })).status, 403, 'not granted');
    assert.equal((await post({ cli: 'claude', cwd: a, addDirs: [join(a, 'out')] })).status, 403, 'a symlink out of a grant');
    assert.equal((await post({ cli: 'claude', cwd: a, addDirs: ['relative'] })).status, 403);
    assert.equal((await post({ cli: 'claude', cwd: a })).status, 200);
    assert.equal(calls.at(-1).addDirs, undefined, 'none asked, none sent');
  } finally { srv.closeAllConnections(); await new Promise(r => srv.close(r)); rmSync(dir, { recursive: true, force: true }); }
});

test('a .txt is routed by content: PSPLIB imports (HOM-021), any other text rides with the message', async () => {
  const PSP = '*'.repeat(72) + '\nfile with basedata            : J12051_.BAS\nprojects                      :  1\njobs (incl. supersource/sink ):  122\n';
  assert.ok(M.isPsplib(PSP) && M.isPsplib('x\nPRECEDENCE RELATIONS:\n') && !M.isPsplib('crane day 3') && !M.isPsplib(''), 'PSPLIB markers');
  assert.ok(!M.isPsplib('x'.repeat(4096) + 'PRECEDENCE RELATIONS'), 'only the first 4 KB count');
  const f = (name, text) => new File([text], name);
  const accept = ['.xer', '.sm', '.txt', '.csv'];
  const r = await M.splitSniffed([f('notes.txt', 'crane day 3'), f('j30.txt', PSP), f('plan.xer', 'ERMHDR'), f('a.md', '# x')], accept);
  assert.deepEqual(r.local.map(x => x.name), ['j30.txt', 'plan.xer'], 'a PSPLIB .txt and a schedule take the import path');
  assert.deepEqual(r.server.map(x => x.name).sort(), ['a.md', 'notes.txt'], 'a plain .txt and a .md ride with the message');
  assert.ok(M.mayRide([f('notes.txt', 'x')], accept) && !M.mayRide([f('plan.xer', 'x')], accept), 'a drop with a .txt is the composer\'s (sniffed after); a schedule alone stays with HomeDrop');
});

test.after(() => rmSync(tmp, { recursive: true, force: true }));
