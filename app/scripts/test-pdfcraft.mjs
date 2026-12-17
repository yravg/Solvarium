// PDF-01: the PdfCraft window F199. Pin and download checks (scripts/build-pdfcraft.mjs), the `?host=parent` bridge and the kept versions
// (workspace/logic/pdfcraftBridge.js), the frame's content policy and the feature descriptor. Pure; the browser half is test-pdfcraft-ui.mjs.
// Run: node scripts/test-pdfcraft.mjs
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as B from './build-pdfcraft.mjs';
import * as P from '../src/workspace/logic/pdfcraftBridge.js';
import { MAX_UPLOAD_BYTES } from '../src/io/uploadGuard.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const pdf = (s) => new TextEncoder().encode('%PDF-1.4 ' + s);

console.log('the pin names one upstream release and its checksum');
const pin = B.readPin();
eq([pin.repo, pin.licence, pin.asset], ['https://github.com/storytold/pdfcraft', 'Apache-2.0', 'pdfcraft-web-' + pin.tag.slice(1) + '.zip'], 'repo, licence and the release web build');
eq(B.assetUrl(pin), 'https://github.com/storytold/pdfcraft/releases/download/' + pin.tag + '/' + pin.asset, 'the download is the release asset of the tag');
for (const bad of [{}, { ...pin, repo: 'https://example.com/x' }, { ...pin, commit: 'abc' }, { ...pin, sha256: 'abc' }, { ...pin, asset: 'other.zip' }, { ...pin, tag: 'main' }, { ...pin, licence: 'AGPL-3.0' }]) { assert.throws(() => B.validatePin(bad)); n++; }
ok(['index.html', 'models/a.bin', 'snippets/x/inline0.js'].every(B.safeEntry) && !['../x', '/etc/x', 'a/../../x', 'c:\\x', 'a\\b', ''].some(B.safeEntry), 'archive entries that step outside the folder are refused');
const dir = mkdtempSync(join(tmpdir(), 'pdfcraft-'));
try {
  ok(!B.checkOutput(dir, pin).ok, 'an empty folder is not a build');
  writeFileSync(join(dir, 'index.html'), '<!doctype html>');
  ok(/no readable/.test(B.checkOutput(dir, pin).reason), 'a build with no stamp is not trusted');
  B.writeStamp(dir, { ...pin, tag: 'v0.0.1' });
  ok(/pin is /.test(B.checkOutput(dir, pin).reason), 'a stamp for another release is stale');
  B.writeStamp(dir, pin);
  eq(B.checkOutput(dir, pin), { ok: true, reason: '' }, 'a stamp equal to the pin is current');
} finally { rmSync(dir, { recursive: true, force: true }); }
if (existsSync(join(B.OUT, 'index.html'))) ok(B.checkOutput(B.OUT, pin).ok, 'app/public/pdfcraft is the pinned release'); else console.log('SKIP  real output not present');

console.log('the weekly job moves the pin only to a newer, complete release');
{
  const { nextPin } = await import('./pdfcraft-watch.mjs');
  const sha = 'a'.repeat(64), c = 'b'.repeat(40), base = { ...pin, tag: 'v0.20.0', asset: 'pdfcraft-web-0.20.0.zip' };
  const rel = { tag_name: 'v0.21.0', assets: [{ name: 'pdfcraft-web-0.21.0.zip', digest: 'sha256:' + sha }, { name: 'pdfcraft-linux.tar.gz', digest: 'sha256:' + sha }] };
  const n = nextPin(base, rel, c);
  eq([n.pin.tag, n.pin.commit, n.pin.asset, n.pin.sha256, n.reason], ['v0.21.0', c, 'pdfcraft-web-0.21.0.zip', sha, 'v0.20.0 -> v0.21.0'], 'a newer release: tag, commit, web build and its sha256');
  ok(base.tag === 'v0.20.0' && /nothing newer/.test(nextPin(base, { ...rel, tag_name: 'v0.20.0' }, c).reason) && /nothing newer/.test(nextPin(base, { ...rel, tag_name: 'v0.9.9' }, c).reason), 'the same or an older release moves nothing');
  for (const [bad, why] of [[{ ...rel, prerelease: true }, /pre-release/], [{ ...rel, draft: true }, /draft/], [{ ...rel, assets: [] }, /no pdfcraft-web/], [{ ...rel, assets: [{ name: 'pdfcraft-web-0.21.0.zip' }] }, /sha256/], [{ tag_name: 'nightly' }, /no vX/], [{}, /no vX/]])
    ok(nextPin(base, bad, c).pin === null && why.test(nextPin(base, bad, c).reason), 'refused: ' + nextPin(base, bad, c).reason);
  ok(nextPin(base, rel, 'main').pin === null, 'a release whose commit is not a sha is refused');
}

console.log('bridge: only well-formed messages of the frame are heard');
const frame = {};
ok(P.trusted({ source: frame, origin: 'https://a' }, frame, 'https://a') && !P.trusted({ source: {}, origin: 'https://a' }, frame, 'https://a') && !P.trusted({ source: frame, origin: 'https://b' }, frame, 'https://a'), 'our frame on our origin, nothing else');
eq(P.parse({ type: 'pdfcraft:ready', version: '0.20.0' }), { type: 'ready', version: '0.20.0' }, 'ready');
eq(P.parse({ type: 'pdfcraft:dirty', dirty: true }), { type: 'dirty', dirty: true }, 'dirty');
eq(P.parse({ type: 'pdfcraft:failed', error: 'x'.repeat(300) }).error.length, 200, 'a failure text is cut at 200 characters');
const saved = P.parse({ type: 'pdfcraft:save', name: 'C:\\docs\\notice.pdf', bytes: pdf('a').buffer });
ok(saved.type === 'save' && saved.name === 'notice.pdf' && saved.bytes instanceof Uint8Array && saved.bytes[0] === 0x25, 'a save: the base name and the PDF bytes');
for (const bad of [null, 'x', { type: 'gridcraft:save' }, { type: 'pdfcraft:save', name: 'a.pdf', bytes: new TextEncoder().encode('PK not a pdf') }, { type: 'pdfcraft:save', name: 'a.exe', bytes: pdf('a') }, { type: 'pdfcraft:save', name: 'a.pdf' }, { type: 'pdfcraft:save', name: 'a.pdf', bytes: { length: MAX_UPLOAD_BYTES + 1 } }])
  ok(P.parse(bad) === null, 'refused: ' + JSON.stringify(bad && bad.type ? bad.type + ' ' + bad.name : bad));
eq(P.openMessage('a.pdf', pdf('a')).type, 'pdfcraft:open', 'we send pdfcraft:open');
ok(P.isPdf(pdf('a')) && !P.isPdf(new Uint8Array([0x50, 0x4B])) && !P.isPdf(null), 'a PDF starts with %PDF');

console.log('versions: every save is kept, the opened file never dropped');
let s = P.start('notice.pdf', pdf('v0'), 't0');
eq([s.versions.map(v => v.id), s.current, P.current(s).name], [['V-000'], 0, 'notice.pdf'], 'the opened file is V-000');
s = P.reduce(s, { type: 'save', name: 'notice.pdf', bytes: pdf('v1'), at: 't1' });
eq([s.versions.map(v => v.id), s.current, s.reload], [['V-000', 'V-001'], 1, 0], 'a save is a new version and the current one; the frame already shows it');
ok(P.reduce(s, { type: 'save', name: 'notice.pdf', bytes: pdf('v1'), at: 't2' }) === s, 'saving the same bytes again adds nothing');
const back = P.reduce(s, { type: 'restore', id: 'V-000' });
eq([back.current, back.reload, back.versions.length], [0, 1, 2], 'restore shows an earlier version again (the frame reloads) and deletes nothing');
ok(P.reduce(s, { type: 'restore', id: 'V-999' }) === s && P.reduce(s, { type: 'restore', id: 'V-001' }) === s, 'an unknown or the current version: nothing changes');
for (let i = 2; i <= 30; i++) s = P.reduce(s, { type: 'save', name: 'notice.pdf', bytes: pdf('v' + i), at: 't' + i });
eq([s.versions.length, s.versions[0].id, s.versions[1].id, P.current(s).id], [P.MAX_VERSIONS, 'V-000', 'V-012', 'V-030'], 'at most ' + P.MAX_VERSIONS + ' kept: the opened file and the newest saves');

console.log('deploy: the PdfCraft frame page has the frame policy, the app page keeps its own');
const S = await import('../../deploy/serve.mjs'), page = S.contentSecurityPolicy('');
ok(S.cspFor('/pdfcraft/index.html', '.html', page) === S.GRIDCRAFT_CSP && S.cspFor('/pdfcraft/', '.html', page) === S.GRIDCRAFT_CSP, 'the frame page may run wasm, framed by this origin only');
const pageScript = page.split(';').map(s => s.trim()).find(s => s.startsWith('script-src ')) || '';
ok(S.cspFor('/pdfcraft/other.html', '.html', page) === page && !/'unsafe-inline'/.test(pageScript), 'nothing else gains inline script');

console.log('the window is F199 and is found by name');
const w = (await import('../src/workspace/features/F199.js')).default;
ok(w.id === 'F199' && ['pdf', 'pdfcraft', 'edit pdf', 'sign', 'ocr'].every(k => w.keywords.includes(k)), 'F199 answers to pdf, pdfcraft, edit pdf, sign, ocr');
const { CATALOG } = await import('../src/workspace/catalog.js');
ok(CATALOG.filter(c => c.id === 'F199').length === 1, 'one catalog row');
const strings = (await import('../src/i18n/ws/pdfcraft.json', { with: { type: 'json' } })).default;
ok(Object.values(strings.en).every(Boolean) && Object.keys(strings.en).join() === Object.keys(strings.id).join(), 'English and Indonesian carry the same keys');

console.log('pdfcraft: ' + n + ' checks ok');
