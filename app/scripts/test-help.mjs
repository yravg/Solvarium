// Help centre, release notes and support (M16). Usage: node scripts/test-help.mjs
import { build } from 'esbuild';
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseChangelog, latestRelease, whatsNewDue, SEEN_KEY } from '../src/help/releases.js';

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

rmSync(tmp, { recursive: true, force: true });
if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
console.log('\nall help checks passed');
