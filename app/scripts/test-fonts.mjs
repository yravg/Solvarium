// T-17-09: the bundled font subsets cover every Devanagari, Bengali, Arabic/Urdu, Chinese and Japanese
// character in app/src, each face is a real woff2, and the single-file build carries the fonts and the ten
// locale tables inline (no file or network fetch). Runs offline with no browser.
//   node scripts/test-fonts.mjs          (SINGLE_HTML=path also checks a built single-file page)
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { SCRIPTS, neededChars } from './font-subsets-shared.mjs';
import faces from '../src/i18n/fonts.gen.ts';
import { loaderId, LOADERS, perfAliases } from '../perf.config.mjs';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const covers = (range, cp) => range.split(',').some(r => { const [a, b] = r.replace('U+', '').split('-').map(h => parseInt(h, 16)); return cp >= a && cp <= (b ?? a); });

console.log('== font subsets');
for (const s of SCRIPTS) {
  const mine = faces.filter(f => f.script === s.id);
  // 简 appears only in the Chinese name "简体中文" in the language menu; the Chinese set draws it.
  const miss = [...neededChars(app, s)].filter(cp => !mine.some(f => covers(f.range, cp)) && !(s.id === 'jp' && faces.some(f => f.script === 'sc' && covers(f.range, cp))));
  ok(mine.length > 0 && !miss.length, s.id + ': ' + mine.length + ' faces cover every character the UI uses' + (miss.length ? ' — missing ' + miss.map(c => String.fromCodePoint(c)).join('') + ' (run node scripts/build-font-subsets.mjs)' : ''));
}
ok(faces.every(f => Buffer.from(f.b64, 'base64').subarray(0, 4).toString('latin1') === 'wOF2'), 'every face is a woff2 font');
const kb = Math.round(faces.reduce((n, f) => n + f.b64.length, 0) / 1024);
ok(kb < 520, 'the subsets add ' + kb + ' KB to the bundle (limit 520 KB)'); // was 400 KB until the 10 locale drafts of 13 Oct 2026 (487 KB measured)
const main = readFileSync(join(app, 'src/main.tsx'), 'utf8');
ok(/registerFonts\(\)/.test(main), 'main.jsx registers the fonts at startup');
ok(loaderId('/src/app/src/i18n/fontFaces.lazy.ts', '/src/app/src') === 'src/i18n/fontFaces.lazy.ts', 'Docker workdir /src/app keeps the font loader id');
ok(loaderId('/home/runner/work/repo/app/src/i18n/fontFaces.lazy.ts', '/home/runner/work/repo/app/src') === 'src/i18n/fontFaces.lazy.ts', 'a normal checkout path keeps the same font loader id');
ok(LOADERS.includes('src/i18n/fontFaces.lazy.ts') && LOADERS.every(id => id.startsWith('src/') && !id.includes('/src/')), 'discovered loader ids stay under src/ and do not repeat /src/');
ok(!perfAliases(false).some(a => String(a.replacement).replace(/\\/g, '/').endsWith('/fontFaces.eager.js')), 'the web build leaves the font loader lazy');

if (process.env.SINGLE_HTML) {
  console.log('== single-file page');
  const html = readFileSync(process.env.SINGLE_HTML, 'utf8');
  const match = /var __SM_PAYLOAD__ = (\{.*?\});\n/s.exec(html);
  ok(Boolean(match), 'the single file carries its gzip payload');
  const payload = match ? JSON.parse(match[1]) : null;
  const content = payload ? [payload.main, ...Object.values(payload.chunks)]
    .map(data => gunzipSync(Buffer.from(data, 'base64')).toString('utf8')).join('\n') : '';
  const locales = ['ja', 'zh-CN', 'hi', 'bn', 'ar', 'ur', 'fr', 'es', 'pt', 'ru'];
  const keys = ['agent.preset_cleanse', 'agent.preset_fragnet', 'agent.preset_monthly'];
  ok(Boolean(content) && !/import\(["']\.\/[^"']+\.js["']\)/.test(content), 'no import() of a separate chunk file is left in the decoded bundle');
  ok(locales.every(locale => {
    const strings = JSON.parse(readFileSync(join(app, 'src/i18n', locale + '.json'), 'utf8'));
    return keys.every(key => typeof strings[key] === 'string' && content.includes(JSON.stringify(strings[key])));
  }), 'the decoded bundle contains translated entries from all ten locale tables');
  ok(faces.every(f => content.includes(f.b64)), 'every complete font face is inline');
}
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
