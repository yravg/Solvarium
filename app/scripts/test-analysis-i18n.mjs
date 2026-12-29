// F40 multi-language UI on the analysis screens: table parity, slots, glossary lock, no hard-coded JSX text,
// locale choice, and every analysis screen rendering in Indonesian with no raw key or empty slot left.
import { appSource } from './appSource.mjs';
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync, rmSync, readFileSync, readdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { parse } from '@babel/parser';
import _traverse from '@babel/traverse';
import en from '../src/i18n/en.js';
import wsShell from '../src/i18n/ws/index.js';
import wsLazy from '../src/i18n/ws/lazy.ts';
import id from '../src/i18n/id.js';
import { GLOSSARY, glossaryGuard, guardTranslation } from '../src/i18n/glossary.js';
import { fmt, localeFromNavigator, LOCALES, translationCoverage, loadTable } from '../src/i18n/index.js';
await loadTable('id'); // the Indonesian table loads on demand (bundle plan step 2)
import { AREAS, ANALYSIS_TABS, makeAnalysisContext } from '../src/analysis/context.js';
const traverse = _traverse.default;

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const slots = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(',');

console.log('tables');
const ek = Object.keys(en), ik = Object.keys(id);
const missing = ek.filter(k => !(k in id)), extra = ik.filter(k => !(k in en));
ok(missing.length === 0, `id has every en key (${ek.length})` + (missing.length ? ' · missing ' + missing.slice(0, 5).join(', ') : ''));
ok(extra.length === 0, 'id has no extra key' + (extra.length ? ' · ' + extra.slice(0, 5).join(', ') : ''));
const badSlots = ek.filter(k => k in id && slots(en[k]) !== slots(id[k]));
ok(badSlots.length === 0, 'id keeps every {slot}' + (badSlots.length ? ' · ' + badSlots.slice(0, 5).join(', ') : ''));
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const glossRe = GLOSSARY.map(t => [t, new RegExp('(^|[^A-Za-z])' + esc(t) + '(?![A-Za-z])')]);
const glossBad = ek.filter(k => k in id && glossRe.some(([, re]) => re.test(en[k]) && !re.test(id[k])));
ok(glossBad.length === 0, 'no locked glossary term translated' + (glossBad.length ? ' · ' + glossBad.slice(0, 5).map(k => k + ' → ' + id[k]).join(' | ') : ''));
ok(LOCALES.length === 12 && LOCALES.filter(l => l.rtl).map(l => l.code).join() === 'ar,ur', 'twelve locales, ar and ur right-to-left');

console.log('glossary guard on agent and report output (T-17-10)');
{
  const src = 'The Critical Path runs through A1200 and A1220; Data Date 2024-10-14 08:00, TF 0 on the FS link. P80 finish 2024-12-02.', ids = ['A1200', 'A1220'];
  const good = 'Critical Path melewati A1200 dan A1220; Data Date 2024-10-14 08:00, TF 0 pada tautan FS. Selesai P80 2024-12-02.';
  const bad = 'Jalur kritis melewati A1200 dan A-1220; tanggal data 14/10/2024 08:00, TF 0 pada tautan FS. Selesai P80 2024-12-02.';
  ok(glossaryGuard(src, good, ids).ok, 'a translation that keeps terms, activity IDs and ISO dates passes');
  const g = glossaryGuard(src, bad, ids);
  ok(!g.ok && ['Critical Path', 'Data Date', 'A1220', '2024-10-14 08:00'].every(k => g.missing.includes(k)) && !g.missing.includes('P80') && !g.missing.includes('A1200'), 'a translated term, a changed activity ID and a reformatted date are each named');
  const r = guardTranslation(src, bad, ids);
  ok(r.text === src && !r.ok && guardTranslation(src, good, ids).text === good, 'a failing output falls back to the English source; a passing one is kept');
  ok(!glossaryGuard('FFS and TFX are not terms', 'x', []).missing.length, 'terms match whole words only');
}

console.log('locale choice and templates');
ok(localeFromNavigator(['id-ID', 'en']) === 'id' && localeFromNavigator(['pt-BR']) === 'pt' && localeFromNavigator(['zh-CN']) === 'zh-CN' && localeFromNavigator(['xx']) === 'en', 'navigator languages → locale, English last');
ok(fmt('a {x} b {y}', { x: 1, y: null }) === 'a 1 b ' && fmt('{x}', {}) === '{x}', 'fmt fills slots, keeps a missing one visible');

console.log('no hard-coded JSX text in views/analysis');
const here = dirname(fileURLToPath(import.meta.url));
const VIEWS = join(here, '../src/views/analysis');
const gl = new Set(GLOSSARY);
const wordy = (s) => (s.match(/[A-Za-z][A-Za-z'’-]*/g) || []).some(w => w.length > 1 && !gl.has(w) && !/^[A-Z0-9]{1,5}$/.test(w) && !/^(d|h|wd|cd|mo|wk|min|k|vs|rev)$/i.test(w));
const left = [];
for (const f of readdirSync(VIEWS, { recursive: true }).filter(f => /\.jsx?$/.test(f))) {
  const src = readFileSync(join(VIEWS, f), 'utf8');
  traverse(parse(src, { sourceType: 'module', plugins: ['jsx'] }), {
    JSXText(p) { if (wordy(p.node.value)) left.push(f + ':' + p.node.loc.start.line + ' ' + p.node.value.trim().slice(0, 40)); },
    JSXAttribute(p) { const v = p.node.value; if (v && v.type === 'StringLiteral' && /^(title|placeholder|aria-label|alt)$/.test(p.node.name.name) && wordy(v.value)) left.push(f + ':' + p.node.loc.start.line + ' ' + v.value.slice(0, 40)); },
  });
}
// T-17-04: the main tabs are in the catalogue too
const MAIN = ["SpiderBits","DashboardTab","DataTab","GanttTab","settings/SettingsTab","settings/providers","settings/aiPages","settings/setupPages","settings/UpdatesPage","settings/UpdatePopup","settings/parts","KpiStrip","SimulateTab","TimelineView","HowTab","AgentTab","AgentDrawer","AgentBits"];
for (const m of MAIN) {
  const f = existsSync(join(VIEWS, '..', m + '.tsx')) ? m + '.tsx' : m + '.jsx', src = readFileSync(join(VIEWS, '..', f), 'utf8');
  traverse(parse(src, { sourceType: 'module', plugins: ['jsx', 'typescript'] }), {
    JSXText(p) { if (wordy(p.node.value)) left.push(f + ':' + p.node.loc.start.line + ' ' + p.node.value.trim().slice(0, 40)); },
    JSXAttribute(p) { const v = p.node.value; if (v && v.type === 'StringLiteral' && /^(title|placeholder|aria-label|alt)$/.test(p.node.name.name) && wordy(v.value)) left.push(f + ':' + p.node.loc.start.line + ' ' + v.value.slice(0, 40)); },
  });
}
ok(left.length === 0, 'every JSX text and text attribute goes through tr()' + (left.length ? ' · ' + left.slice(0, 6).join(' | ') : ''));

console.log('screens in Indonesian');
const tmp = mkdtempSync(join(here, '../node_modules/.an-i18n-'));
const fwd = (p) => JSON.stringify(join(here, p).split(String.fromCharCode(92)).join('/'));
writeFileSync(join(tmp, 'entry.jsx'), `export { REGISTRY, loadAllAreas, default as Shell } from ${fwd('../src/views/analysis/Shell.tsx')};
export { setLocale, getLocale, loadTable, loadError, TABLES, LOADERS, isDraft, isFallback, tr, isRtl, translationCoverage as liveCoverage } from ${fwd('../src/i18n/index.js')};
export { default as Coverage } from ${fwd('../src/views/TranslationCoverage.tsx')};
export { LangPick, LangSettings } from ${fwd('../src/views/LangPick.tsx')};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
const out = join(tmp, 'bundle.mjs');
await build({ entryPoints: [join(tmp, 'entry.jsx')], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
const M = await import(pathToFileURL(out).href);
await M.loadAllAreas(); // T-08-11: the screens are lazy per area in the app
await M.loadTable('id'); // the Indonesian table loads on demand (bundle plan step 2)
// The older checks below assume no draft table is loaded; the T-17-05 section restores the real loaders.
const REAL_LOADERS = { ...M.LOADERS }; for (const k of Object.keys(M.LOADERS)) delete M.LOADERS[k];
rmSync(tmp, { recursive: true, force: true });
const KEY = /\b(shell|parity|quality|forensics|timecost|risk|reports|projects)\.[a-z0-9_]{3,}\b/;
const render = (tab, key) => {
  const ctx = makeAnalysisContext({ tab, subState: { [tab]: key }, go: () => {}, v: {}, E: null, project: null, datasetKey: 'construction', an: {}, setAn: () => {}, toast: () => {} });
  try { return M.renderToString(M.createElement(M.Shell, { ctx })).replace(/<style[\s\S]*?<\/style>/g, ''); } catch (e) { return 'THROW ' + e.message; }
};
for (const tab of [...ANALYSIS_TABS, 'projects']) {
  for (const sub of AREAS[tab].subs) {
    if (!sub.area) continue;
    M.setLocale('en'); const h0 = render(tab, sub.key);
    M.setLocale('id'); const h1 = render(tab, sub.key);
    const leak = (h1.match(KEY) || h1.match(/>[^<]*\{[a-zA-Z]\w*\}[^<]*</) || [])[0];
    ok(!h1.startsWith('THROW') && h1 !== h0 && !leak && h1.includes('Paritas belum dicek'), `${tab}/${sub.key} renders in id` + (leak ? ' · leak ' + leak.slice(0, 60) : h1.startsWith('THROW') ? ' · ' + h1.slice(0, 80) : ''));
  }
}
console.log('translation coverage (T-17-03)');
{
  const cov = translationCoverage({ en: { a: 'A', b: 'B', c: 'C', d: 'D' }, id: { a: 'a', b: 'b', c: 'c', d: 'd' }, fr: { a: 'x', b: 'y', c: '' } });
  const by = Object.fromEntries(cov.map(r => [r.code, r]));
  ok(cov.length === 12 && by.id.pct === 100 && by.fr.pct === 50 && by.fr.missing === 2 && !by.fr.fallback && by.ja.pct === 0 && by.ja.fallback && by.ar.rtl, 'fixture tables: id 100 %, fr 50 % (empty string counts as missing), ja English fallback, ar right-to-left');
  const live = translationCoverage();
  ok(live.find(r => r.code === 'en').pct === 100 && live.find(r => r.code === 'id').pct === 100 && live.filter(r => r.fallback).length === 10, 'live tables: en and id complete, ten locales on English fallback');
  M.setLocale('en');
  const h = M.renderToString(M.createElement(M.Coverage, { rows: cov }));
  ok((h.match(/data-testid="coverage-/g) || []).length === 12 && h.includes('50%') && h.includes('dir="rtl"') && h.includes('Translation coverage'), 'panel renders one row per locale with its percentage');
  M.setLocale('id');
  ok(M.renderToString(M.createElement(M.Coverage, { rows: cov })).includes('Cakupan terjemahan'), 'panel renders in Indonesian');
  // T-17-01: header picker and Settings panel list the twelve languages in their own names; the ten machine drafts say so
  M.setLocale('en');
  const hp = M.renderToString(M.createElement(M.LangPick, { testid: 'header-lang-pick' })), sp = M.renderToString(M.createElement(M.LangSettings));
  const names = ['English', 'Bahasa Indonesia', '日本語', 'العربية', 'اردو', '简体中文', 'हिन्दी'];
  ok(hp.includes('data-testid="header-lang-pick"') && (hp.match(/<option /g) || []).length === 12 && names.every(n => hp.includes('>' + n)) && (hp.match(/· draft translation/g) || []).length === 10 && hp.includes('>English</option>') && hp.includes('>Bahasa Indonesia</option>'), 'header menu: 12 languages in their own script, draft suffix on the ten, none on en and id');
  ok((sp.match(/data-testid="settings-lang-/g) || []).length === 12 && (sp.match(/data-testid="lang-draft-/g) || []).length === 10 && !sp.includes('lang-draft-en') && !sp.includes('lang-draft-id') && sp.includes('lang-draft-ar'), 'Settings panel: 12 rows, draft badge on the ten, none on en and id');
  M.setLocale('ja');
  const hj = M.renderToString(M.createElement(M.LangPick, {}));
  ok(hj.includes('data-testid="lang-draft-ja"'), 'a draft language picked in the header shows its badge next to the menu');
  M.setLocale('id');
  ok(M.renderToString(M.createElement(M.LangSettings)).includes('Disimpan di perangkat ini') && !M.renderToString(M.createElement(M.LangPick, {})).includes('lang-draft-'), 'Settings panel follows the language; Indonesian shows no draft badge');
  const hsrc = readFileSync(join(here, '../src/views/Header.tsx'), 'utf8'), asrc = appSource();
  ok(!/<LangPick /.test(hsrc) && /data-testid="settings-panel"[\s\S]*<LangSettings/.test(hsrc) && /onLocale\(\(\) => this\.forceUpdate\(\)\)/.test(asrc), 'language is in the Settings panel (not the header row); the app re-renders on a language change');
  const vsrc = readFileSync(join(here, '../src/views/ValidationTab.tsx'), 'utf8');
  ok(vsrc.includes('<TranslationCoverage />'), 'the Validation tab shows the coverage panel');
}
M.setLocale('ja');
ok(render('assurance', 'parity').includes('Parity not checked'), 'a locale without a table falls back to English');
M.setLocale('en');

console.log('on-demand table loader (T-17-07)');
{
  let calls = 0;
  const fr = await M.loadTable('fr', async () => { calls++; return { default: { 'shell.language': 'Langue' } }; });
  M.setLocale('fr');
  ok(fr && M.TABLES.fr === fr && M.tr('shell.language') === 'Langue' && M.tr('shell.english_fallback') === en['shell.english_fallback'] && M.loadError('fr') === null, 'a loaded table is used; its missing keys fall back to English');
  await M.loadTable('fr', async () => { calls++; return {}; });
  ok(calls === 1, 'a table loads once');
  const ru = await M.loadTable('ru', async () => { throw new Error('network down'); });
  M.setLocale('ru');
  const h = render('assurance', 'parity') + M.renderToString(M.createElement(M.LangPick, {}));
  ok(ru === null && M.loadError('ru') === 'network down' && h.includes('table failed to load') && h.includes('network down') && h.includes('Parity not checked'), 'a failed load names the reason in the picker and the screens stay in English');
  ok(await M.loadTable('ja') === null && M.loadError('ja') === null, 'a locale with no table yet is English fallback, not an error');
  delete M.TABLES.fr; M.setLocale('en');
}

console.log('picker, right-to-left and coverage on the real resolver (T-17-12)');
{
  globalThis.document = { documentElement: {} };
  const el = globalThis.document.documentElement;
  M.setLocale('ar');
  ok(el.dir === 'rtl' && el.lang === 'ar' && M.isRtl(), 'Arabic sets dir="rtl" on the page');
  M.setLocale('ur'); const ur = el.dir;
  M.setLocale('id');
  ok(ur === 'rtl' && el.dir === 'ltr' && el.lang === 'id', 'Urdu is right-to-left too; Indonesian goes back to left-to-right');
  await M.loadTable('pt', async () => ({ default: { 'shell.language': 'Idioma' } }));
  const pt = M.liveCoverage().find(r => r.code === 'pt');
  ok(pt.done === 1 && !pt.fallback, 'a table loaded by the real loader shows in the coverage report');
  const h = M.renderToString(M.createElement(M.Coverage, {}));
  ok(h.includes('data-testid="coverage-pt"') && /data-testid="coverage-ar" dir="rtl"/.test(h), 'the coverage panel reads the live tables');
  delete M.TABLES.pt; M.setLocale('en'); delete globalThis.document;
}

console.log('machine-drafted tables for the ten locales (T-17-05)');
{
  const drafts = LOCALES.map(l => l.code).filter(c => c !== 'en' && c !== 'id');
  Object.assign(M.LOADERS, REAL_LOADERS);
  ok(drafts.length === 10 && drafts.every(c => typeof M.LOADERS[c] === 'function'), 'each of the ten draft locales has a loader');
  const slots = s => (String(s).match(/\{\w+\}/g) || []).sort().join();
  for (const c of drafts) {
    const tb = await M.loadTable(c);
    const keys = tb ? Object.keys(tb) : [];
    const enAll = { ...en, ...wsShell.en, ...wsLazy.en }; // locale tables may carry feature-window (ws.*) rows too
    const bad = keys.filter(k => !(k in enAll) || !String(tb[k]).trim() || slots(tb[k]) !== slots(enAll[k]) || !glossaryGuard(enAll[k], tb[k]).ok);
    ok(tb && keys.length >= 150 && !bad.length && M.isFallback(c) === false && M.isDraft(c), c + ': ' + keys.length + ' keys, slots and glossary terms intact' + (bad.length ? ' · bad ' + bad.slice(0, 3).join() : ''));
    // the Spider engine screens (spider.*) are translated in every table, not left to the English fallback
    const spiderKeys = Object.keys(en).filter(k => k.startsWith('spider.')), noSpider = spiderKeys.filter(k => !(k in tb));
    ok(spiderKeys.length >= 160 && !noSpider.length, c + ': all ' + spiderKeys.length + ' spider.* strings are in the table' + (noSpider.length ? ' · missing ' + noSpider.slice(0, 3).join() : ''));
  }
  M.setLocale('ja');
  const hj = render('assurance', 'parity') + M.renderToString(M.createElement(M.LangPick, {}));
  ok(M.tr('shell.sub_assurance_parity') === 'パリティ' && hj.includes('lang-draft-ja') && !hj.includes('table failed to load'), 'Japanese chrome shows from its draft table with the draft badge');
  M.setLocale('ar');
  ok(M.tr('shell.language') === 'اللغة' && M.tr('shell.sub_forensics_eot').includes('EoT'), 'Arabic draft keeps glossary terms in English');
  ok(M.liveCoverage().filter(r => r.fallback).length === 0, 'coverage report: no locale left on full English fallback');
  M.setLocale('en');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
