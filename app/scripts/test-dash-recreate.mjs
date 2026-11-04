// AUTO-DASH step 8 (AD-80..84): recreate a dashboard from a picture (src/dashboard/recreate.js) and the link snapshot (server/linkSnap.mjs).
// Recorded vision answers, no model call: our own 12 gated boards described as a perfect reader would (titles with their numbers, which must be
// stripped), recreated on the project and scored against a raster of the original. Rejections: numbers as data, a script in a title, a wrong
// board, wrong file type and size, no vision. Node, no browser.  Usage: node scripts/test-dash-recreate.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { generateTemplates, fillTemplate } from '../src/dashboard/templateGen.js';
import { gatePage } from '../src/dashboard/gate.js';
import { priceProject, emptyInputs } from '../src/analysis/timecost/costs.js';
import * as R from '../src/dashboard/recreate.js';
import { tokensOf, colourOf } from '../src/dashboard/styles.js';
import { hasVision, chatRequest } from '../src/agent/models.js';
import { createLinkSnap } from '../../server/linkSnap.mjs';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

const P = { ...E.buildConstruction(), ext: {} }, S = E.solveCPM(P);
const rate = Object.fromEntries(P.resources.map(r => [r.id, r.rate || 0]));
const lumpSums = P.activities.map(a => ({ act: a.id, amount: Object.entries(a.req || {}).reduce((s, [k, u]) => s + u * (rate[k] || 0) * a.dur, 0) / 1000 })).filter(l => l.amount > 0);
const priced = priceProject(P, S, { ...emptyInputs(), lumpSums }, null).per;
const baseline = E.solveCPM({ ...P, activities: P.activities.map(a => ({ ...a, dur: Math.floor(a.dur * 0.8) })) });
const ctx = { priced, startIso: '2024-07-15', day0: Date.UTC(2024, 6, 15), baseline };
const env = { project: P, schedule: S, ctx };

// the fixed set: the first 12 grammar boards that pass the gate on the demo (synthetic, no client data)
const BOARDS = [];
for (const T of generateTemplates()) { const f = fillTemplate(T, P, S, ctx); if (f.gate.pass) BOARDS.push(f.page); if (BOARDS.length === 12) break; }
ok(BOARDS.length === 12, '12 reference boards');
const accent = '#' + colourOf('var(--accent)', tokensOf({})).slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join(''); // the source drew our own accent
// a recorded vision answer: what a perfect reader would see (the titles keep the numbers drawn on the picture)
const specOf = (pg) => ({ name: pg.title, tiles: pg.widgets.map(w => ({ ...w.layout, form: w.form, title: w.title, catalogue: w.catalogue, confidence: { form: 0.95, source: 0.9, period: 0.9 } })),
  style: { colors: [accent], font: 'Inter', mode: 'light' } });
const recorded = (ans) => { const m = async (msgs) => { m.sent = msgs; return typeof ans === 'string' ? ans : JSON.stringify(ans); }; return m; };

console.log('input validation (the trust boundary)');
ok(R.checkInput({ name: 'a.png', type: 'image/png', size: 1000 }).kind === 'image', 'PNG accepted');
ok(R.checkInput({ name: 'v.mp4', type: 'video/mp4', size: 1e6 }).kind === 'video', 'MP4 accepted');
ok(!R.checkInput({ name: 'a.svg', type: 'image/svg+xml', size: 1000 }).ok, 'SVG refused (script carrier)');
ok(!R.checkInput({ name: 'a.exe', type: 'application/x-msdownload', size: 1000 }).ok, 'wrong type refused');
ok(/larger than 5 MB/.test(R.checkInput({ type: 'image/jpeg', size: 6 * 1048576 }).reason), 'oversize image refused');
ok(!R.checkInput({ type: 'video/webm', size: 61 * 1048576 }).ok, 'oversize video refused');
ok(!R.checkInput({ type: 'image/png', size: 0 }).ok, 'empty file refused');
ok(R.checkInput({ url: 'https://example.com/board' }).kind === 'link', 'https link accepted');
ok(!R.checkInput({ url: 'javascript:alert(1)' }).ok && !R.checkInput({ url: 'file:///c:/x' }).ok && !R.checkInput({ url: 'https://u:p@x.com' }).ok, 'javascript:, file: and credential links refused');
ok(R.sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0])) === 'image/png' && R.sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0, 0, 0, 0, 0, 0, 0, 0, 0])) === 'image/jpeg', 'magic bytes read');
ok(R.sniffImage(new TextEncoder().encode('<svg onload=alert(1)>')) === null, 'a renamed SVG / HTML is not an image');

console.log('video key frames');
const fr = (v) => new Array(64).fill(v);
ok(JSON.stringify(R.pickKeyFrames([fr(10), fr(11), fr(80), fr(81), fr(200), fr(10)])) === '[0,2,4,5]', 'scene changes picked, near-repeats skipped');
ok(R.pickKeyFrames(Array.from({ length: 30 }, (_, i) => fr(i * 40 % 256))).length === R.MAX_FRAMES, 'at most 6 frames');

console.log('spec checks: structure, never numbers');
const s0 = specOf(BOARDS[0]);
const c0 = R.checkSpec(JSON.stringify(s0));
ok(c0.ok, 'a recorded answer parses: ' + (c0.reasons || []).join('; '));
ok(c0.spec.tiles.every(t => !/\d/.test(t.title)), 'digits are stripped from extracted titles: ' + c0.spec.tiles.map(t => t.title).join(' | '));
ok(R.checkSpec('```json\n' + JSON.stringify(s0) + '\n```').ok, 'a fenced answer parses');
const withNum = { ...s0, tiles: s0.tiles.map((t, i) => (i === 1 ? { ...t, value: 129 } : t)) };
ok(!R.checkSpec(withNum).ok && /numbers read from the picture/.test(R.checkSpec(withNum).reasons[0]), 'a numeric value field is refused (AD-81)');
ok(!R.checkSpec({ ...s0, tiles: s0.tiles.map((t, i) => (i === 0 ? { ...t, series: [{ name: 'Actual', data: [1, 2, 3] }] } : t)) }).ok, 'series data from the picture is refused');
ok(/markup or script/.test(R.checkSpec({ ...s0, tiles: s0.tiles.map((t, i) => (i === 2 ? { ...t, title: 'Finish <script>alert(1)</script>' } : t)) }).reasons[0]), 'a script in an extracted title is refused');
ok(!R.checkSpec({ ...s0, tiles: s0.tiles.map((t, i) => (i === 2 ? { ...t, title: '<img src=x onerror=alert(1)>' } : t)) }).ok, 'HTML in an extracted title is refused');
ok(R.checkSpec({ tiles: [] }).empty, 'nothing recognised says so');
ok(!R.checkSpec('I see a dashboard with four charts').ok, 'prose is refused');
const pie = R.checkSpec({ tiles: [{ x: 0, y: 0, w: 6, h: 4, form: 'pie', parts: 6, title: 'Cost by WBS', catalogue: 'C01' }, { x: 6, y: 0, w: 6, h: 4, form: 'gauge', title: 'SPI', catalogue: 'C99' }] }).spec;
ok(pie.tiles[0].form === 'ranked' && /R3/.test(pie.tiles[0].note), 'a pie of 6 parts arrives as a ranked bar with the reason (AD-82)');
ok(pie.tiles[1].form === 'bullet' && /gauge → bullet/.test(pie.tiles[1].note), 'a gauge becomes a bullet with a note');
ok(pie.tiles[1].conf.source <= 0.3, 'an unknown catalogue id is a low-confidence guess');

console.log('build on the project, asks below 0.6');
const b0 = R.buildPage(env, c0.spec);
ok(b0.ok, 'our own board recreates through checkDraft, fillDraft and the gate: ' + (b0.reasons || []).join('; '));
ok(b0.page.widgets.every(w => /\d/.test(w.title)), 'every value comes from the open project (titles carry live numbers)');
ok(b0.page.gen.source === 'Recreated by Skedy' && b0.asks.length === 0, 'confident bindings ask nothing');
const low = { ...c0.spec, tiles: c0.spec.tiles.map((t, i) => (i === 3 ? { ...t, conf: { ...t.conf, source: 0.4 } } : t)) };
const bl = R.buildPage(env, low);
ok(bl.asks.length === 1 && bl.asks[0].i === 3 && bl.asks[0].options.length >= 1, 'a binding at 0.4 asks the user, with choices');
ok(R.buildPage(env, low, { 3: bl.asks[0].options[0].id }).asks.length === 0, 'an answer closes the ask');
const few = R.checkSpec({ name: 'Four tiles', tiles: s0.tiles.slice(0, 4) }).spec, bf = R.buildPage(env, few);
ok(bf.page.widgets.length === 4 && bf.notes.some(x => /kept from the source/.test(x)), 'a 4-tile source keeps 4 tiles; the R12 count is reported, not forced');

console.log('style: nearest look');
const dark = R.lookOf({ colors: ['#0A3B22'], font: 'JetBrains Mono', radius: 3, density: 'compact', mode: 'dark' });
ok(dark.look.mode === 'dark' && /A4|B4/.test(dark.look.name), 'mono, square, compact, dark reads as a Console style: ' + JSON.stringify(dark.look));
ok(R.lookOf({ colors: ['#FF00AA'], mode: 'light' }).accent, 'an accent no look carries becomes a tile override');

console.log('match score on the fixed set');
const scores = [];
for (const pg of BOARDS) {
  const r = await R.recreate(env, { images: [{ type: 'image/png', data: 'AAAA' }] }, recorded(specOf(pg)));
  ok(r.ok, pg.title + ' recreates: ' + (r.reasons || []).join('; '));
  const m = R.matchScore(r.spec, r.page, R.rasterOf(pg));
  scores.push(m.score);
  ok(m.structure.score >= 0.85, pg.title + ' structure ' + m.structure.score.toFixed(2) + ' >= 0.85 (' + JSON.stringify(m.structure.parts) + ')');
  ok(m.score >= 0.85, pg.title + ' match ' + m.score.toFixed(2) + ' >= 0.85');
}
console.log('  scores ' + scores.map(s => s.toFixed(2)).join(' ') + ' mean ' + (scores.reduce((a, b) => a + b) / scores.length).toFixed(3));
const wrong = R.matchScore(R.checkSpec(specOf(BOARDS[0])).spec, { ...BOARDS[5], widgets: BOARDS[5].widgets.slice(0, 3).map((w, i) => ({ ...w, form: 'table', layout: { x: 0, y: i * 5, w: 12, h: 5 } })) }, R.rasterOf(BOARDS[0]));
ok(wrong.score < 0.6 && wrong.diffs.length > 3, 'a different board is rejected: ' + wrong.score.toFixed(2));
ok(R.matchScore(c0.spec, b0.page).look === null, 'no picture (a link read as text): structure alone, look not invented');
console.log('  wrong board ' + wrong.score.toFixed(2));
const blank = { width: 96, height: 64, data: new Uint8ClampedArray(96 * 64 * 4).fill(255) };
ok(R.matchScore(c0.spec, b0.page, blank, blank).look.score > 0.99 && R.matchScore(c0.spec, b0.page, blank).look.score < 0.99, 'a raster of our real board (the browser render) is used for look when given, the schematic otherwise');
const r0 = R.rasterOf(BOARDS[0]); ok(R.lookScore(r0, r0).score > 0.99, 'the same raster looks the same');

console.log('vision gate and wire format');
ok((await R.recreate(env, { images: [] }, null)).reasons[0].includes('cannot read images'), 'no vision model: refused with the fix');
ok(hasVision({ kind: 'anthropic', model: 'claude-opus-5-5' }) && !hasVision({ kind: 'claude-cli', model: 'sonnet' }) && !hasVision({ kind: 'openai', model: 'deepseek-chat' }) && hasVision({ kind: 'ollama', model: 'llava:7b' }), 'hasVision by provider kind and model');
const img = { type: 'image/png', data: 'iVBORw0KGgo=' }, um = [{ role: 'user', content: 'read', images: [img] }];
const an = chatRequest({ kind: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', model: 'm', apiKey: 'k' }, 's', um).body.messages[0].content;
ok(an[0].type === 'image' && an[0].source.media_type === 'image/png' && an[1].text === 'read', 'Anthropic: image block then text');
const oa = chatRequest({ kind: 'openai', baseUrl: 'https://x/v1', model: 'm' }, 's', um).body.messages[1].content;
ok(oa[1].type === 'image_url' && oa[1].image_url.url.startsWith('data:image/png;base64,'), 'OpenAI-compatible: image_url data URL');
ok(chatRequest({ kind: 'ollama', baseUrl: 'http://localhost:11434', model: 'llava' }, 's', um).body.messages[1].images[0] === img.data, 'Ollama: images array');
ok(typeof chatRequest({ kind: 'anthropic', baseUrl: 'https://a/v1', model: 'm' }, 's', [{ role: 'user', content: 'plain' }]).body.messages[0].content === 'string', 'a message without images is unchanged');

console.log('link snapshot (server)');
const pub = async () => [{ address: '93.184.216.34' }];
const res = (status, type, body, headers = {}) => new Response(body, { status, headers: { 'content-type': type, ...headers } });
const snap = (f, lookup = pub) => createLinkSnap({ fetchImpl: async (u) => f(String(u)), lookup });
const h = await snap(() => res(200, 'text/html', '<html><head><title>Board</title><script>evil()</script></head><body><h1>Cost by WBS</h1><svg><title>S-curve</title></svg></body></html>'))('https://example.com/b');
ok(h.kind === 'html' && /Cost by WBS/.test(h.text) && /S-curve/.test(h.text) && !/evil/.test(h.text), 'public HTML read as text, scripts dropped');
const im = await snap(() => res(200, 'image/png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5, 6, 7, 8])))('https://example.com/b.png');
ok(im.kind === 'image' && im.type === 'image/png' && im.data, 'a public image is passed on as an image');
ok((await snap(() => res(401, 'text/html', 'no'))('https://example.com/b')).login, '401 asks for a screenshot');
ok((await snap(() => res(302, 'text/html', '', { location: 'https://example.com/login?next=/b' }))('https://example.com/b')).login, 'a redirect to a sign-in page asks for a screenshot');
ok((await snap(() => res(200, 'text/html', '<form><input type="password"></form>'))('https://example.com/b')).login, 'a password form asks for a screenshot');
await assert.rejects(snap(() => res(200, 'text/html', 'x'), async () => [{ address: '10.0.0.5' }])('https://intranet.example.com/'), /private network/); n++;
await assert.rejects(snap(() => res(200, 'text/html', 'x'))('http://example.com/'), /https/); n++;
await assert.rejects(snap(() => res(200, 'text/html', 'x'.repeat(3 * 1048576)))('https://example.com/big'), /larger than/); n++;
await assert.rejects(snap(() => res(200, 'application/zip', 'x'))('https://example.com/a.zip'), /cannot be read/); n++;

console.log('\n' + n + ' checks passed');
