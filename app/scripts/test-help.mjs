// Help centre, release notes and support (M16). Usage: node scripts/test-help.mjs
import { build } from 'esbuild';
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseChangelog, latestRelease, whatsNewDue, SEEN_KEY } from '../src/help/releases.js';
import { GUIDE_IDS, loadGuides, searchGuides, guideForTab } from '../src/help/guides.js';
import { glossaryGuard } from '../src/i18n/glossary.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const here = dirname(fileURLToPath(import.meta.url));
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const tmp = mkdtempSync(join(here, '../node_modules/.sm-help-'));
// Vite's ?raw import → esbuild text loader.
const raw = { name: 'raw', setup(b) { b.onResolve({ filter: /\?raw$/ }, a => ({ path: join(a.resolveDir, a.path.slice(0, -4)) })); b.onLoad({ filter: /\.md$/ }, a => ({ contents: readFileSync(a.path, 'utf8'), loader: 'text' })); } };
// Bundle one .jsx view (React from node_modules) and server-render it.
async function render(file, props) {
  const out = join(tmp, file.replace(/\W/g, '_') + '.mjs');
  const entry = join(tmp, 'entry-' + file.replace(/\W/g, '_') + '.jsx');
  writeFileSync(entry, `import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import V from ${JSON.stringify(join(here, '..', file).replace(/\\/g, '/'))};
export default (p) => renderToStaticMarkup(React.createElement(V, p));`);
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.md': 'text' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error', plugins: [raw] });
  return (await import(pathToFileURL(out).href)).default(props);
}

console.log('release notes (T-16-04)');
{
  const pkg = JSON.parse(readFileSync(join(here, '../package.json'), 'utf8'));
  const rel = parseChangelog(readFileSync(join(here, '../../CHANGELOG.md'), 'utf8'));
  const latest = latestRelease(rel);
  ok(rel.length >= 2 && rel.every(r => r.version && r.sections.length), 'CHANGELOG.md parses into ' + rel.length + ' releases, each with changes');
  ok(latest && latest.version === pkg.version && /^\d{4}-\d{2}-\d{2}$/.test(latest.date), 'newest release ' + (latest && latest.version) + ' (' + (latest && latest.date) + ') = package.json version ' + pkg.version);
  const s = mem();
  ok(!whatsNewDue('1.1.0', s) && s.getItem(SEEN_KEY) === '1.1.0', 'first-ever load records the version, no notice');
  ok(!whatsNewDue('1.1.0', s), 'same version: no notice');
  ok(whatsNewDue('1.2.0', s) && !whatsNewDue('1.2.0', s), 'after a version bump the notice shows once');
  ok(!whatsNewDue('9', { getItem() { throw new Error('blocked'); } }), 'blocked storage never shows the notice');
  const html = await render('src/help/ReleaseNotes.jsx', { releases: rel, version: pkg.version });
  ok((await render('src/help/HelpHost.jsx', { tab: 'dash' })) === '', 'the help overlay bundles with CHANGELOG.md inlined and stays closed until opened');
  ok(html.includes('data-testid="release-' + pkg.version + '"') && html.includes(latest.date), 'the view lists ' + pkg.version + ' with its date');
}

console.log('help centre guides (T-16-01)');
{
  const read = (loc) => Object.fromEntries(GUIDE_IDS.map(id => [id, readFileSync(join(here, '../src/help/guides', loc, id + '.md'), 'utf8')]));
  const sources = { en: read('en'), id: read('id') };
  const en = loadGuides(sources, 'en'), idg = loadGuides(sources, 'id');
  ok(en.length === 6 && en.every(g => g.title !== g.id && g.sections.length >= 3 && g.sections.every(s => s.body)), 'six English guides, each with a title and at least three sections');
  ok(idg.every((g, i) => g.sections.map(s => s.id).join() === en[i].sections.map(s => s.id).join()), 'every Indonesian guide has the same section anchors as the English one');
  const gl = idg.map((g, i) => [g.id, glossaryGuard(readFileSync(join(here, '../src/help/guides/en', g.id + '.md'), 'utf8'), readFileSync(join(here, '../src/help/guides/id', g.id + '.md'), 'utf8'), [])]).filter(([, r]) => !r.ok);
  ok(!gl.length, 'Indonesian guides keep every glossary term' + (gl.length ? ' · ' + gl.map(([id, r]) => id + ': ' + r.missing.join('/')).join(' | ') : ''));
  ok(loadGuides({ en: sources.en, id: {} }, 'id')[0].title === en[0].title && loadGuides(sources, 'fr')[0].title === en[0].title, 'a missing translation falls back to the English guide');
  const top = (q) => (searchGuides(en, q)[0] || { guide: {} }).guide.id;
  const want = { 'xer': 'import-xer', 'spider': 'import-spider', 'excel': 'import-excel', 'leveling': 'airl-search', 'priority rule': 'airl-search', 'dcma': 'dcma', 'health score': 'dcma', 'templates': 'agent-templates' };
  const bad = Object.entries(want).filter(([q, id]) => top(q) !== id);
  ok(!bad.length, 'each topic finds its guide first: ' + Object.keys(want).join(', ') + (bad.length ? ' · wrong: ' + bad.map(([q]) => q + '→' + top(q)).join(', ') : ''));
  ok(searchGuides(en, 'zzz nothing').length === 0 && searchGuides(en, '').length === 6, 'no match lists nothing; an empty search lists all six');
  ok(top('leveling') === 'airl-search' && searchGuides(idg, 'kesehatan')[0].guide.id === 'dcma', 'Indonesian search works on Indonesian text');
  ok(guideForTab('valid') === 'dcma' && guideForTab('agent') === 'agent-templates' && guideForTab('projects') === 'import-xer' && guideForTab('reports') === null, 'a tab opens its matching guide');
  const html = await render('src/help/HelpTab.jsx', { guides: en, guide: 'airl-search', section: 'search' });
  ok(html.includes('data-testid="help-open-airl-search"') && html.includes('data-section="search"') && (html.match(/data-testid="help-guide-/g) || []).length === 6, 'the help centre opens a guide directly and lists all six in its index');
}

rmSync(tmp, { recursive: true, force: true });
if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
console.log('\nall help checks passed');
