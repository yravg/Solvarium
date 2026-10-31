// T-17-02: the right-to-left shell. In Arabic and Urdu the page is dir="rtl", the popovers, drawers and edges that are
// placed with left/right flip, and the Gantt activity table mirrors while its time axis still reads left to right.
// Runs against a mock Arabic table (no ar.js ships yet), so no browser is needed.
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const here = dirname(fileURLToPath(import.meta.url));
const norm = p => JSON.stringify(p.split(String.fromCharCode(92)).join('/'));

const tmp = mkdtempSync(join(here, '../node_modules/.rtl-'));
const entry = join(tmp, 'entry.jsx');
writeFileSync(entry, `export { default as GanttTab } from ${norm(join(here, '../src/views/GanttTab.jsx'))};
export * as I from ${norm(join(here, '../src/i18n/index.js'))};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
const out = join(tmp, 'bundle.mjs');
let M = null;
try {
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
  M = await import(pathToFileURL(out).href);
} finally { rmSync(tmp, { recursive: true, force: true }); }
const { I } = M;

console.log('page direction');
globalThis.document = { documentElement: {} };
const root = globalThis.document.documentElement;
ok(I.isRtl('ar') && I.isRtl('ur') && ['en', 'id', 'zh-CN', 'ja', 'hi', 'es', 'fr', 'bn', 'pt', 'ru'].every(c => !I.isRtl(c)), 'only Arabic and Urdu are right-to-left');
const AR = Object.fromEntries(Object.keys(I.TABLES.en).map(k => [k, 'تجريبي ' + k.split('.').pop().replace(/_/g, ' ')]));
I.TABLES.ar = AR; I.TABLES.ur = AR;
I.setLocale('ar');
ok(root.dir === 'rtl' && root.lang === 'ar', 'Arabic sets <html dir="rtl" lang="ar">');
I.setLocale('ur');
ok(root.dir === 'rtl' && root.lang === 'ur', 'Urdu sets <html dir="rtl" lang="ur">');
I.setLocale('en');
ok(root.dir === 'ltr' && root.lang === 'en', 'English sets it back to ltr');

console.log('Gantt activity table and time axis');
const row = (id, x) => ({ key: id, id, aid: id, isAct: true, name: 'Act ' + id, h: 24, fs: 11, dur: '5', sd: '01-Jul-24', fd: '05-Jul-24', tf: '0', tip: id, barStyle: `left:${x}px; width:40px; background:#3F76A6;`, msStyle: 'display:none;' });
const v = { gtActMode: true, gtRows: [row('A1', 0), row('A2', 120)], gtLegend: [], gtModeChips: [], gtZoomChips: [],
  gtHeadCols: [{ key: 'id', w: 40, just: 'center', label: 'ID' }, { key: 'nm', w: 194, just: 'flex-start', label: 'NAME' }],
  gtMonths: [{ key: 'm1', x: 0, w: 100, label: 'JUL' }, { key: 'm2', x: 100, w: 100, label: 'AUG' }], gtT2: [{ key: 't1', x: 0, w: 50, label: '1' }, { key: 't2', x: 50, w: 50, label: '8' }],
  gtBands: [], gtVLines: [], gtSum: {}, gtLinks: [], gtResRows: [], gtLinksToggle: () => {}, gtTableW: 490, gtChartW: 400, gtTotalW: 890, gtNameW: 194 };
const render = () => M.renderToString(M.createElement(M.GanttTab, { v, ctx: null }));
const lefts = h => (h.match(/left:\s*-?[\d.]+(px)?/g) || []).join(' ');
const en = render();
I.setLocale('ar');
const ar = render();
I.setLocale('en');
const tableCells = h => (h.match(/<div[^>]*data-gt-table="1"[^>]*>/g) || []);
ok(!en.includes('dir="rtl"') && tableCells(en).length === 4, 'English: no right-to-left markup; header, summary and both rows are table cells');
ok(tableCells(ar).length === 4 && tableCells(ar).every(t => t.includes('dir="rtl"')), 'Arabic: the header, summary and every activity row of the table are dir="rtl" (columns and text mirror)');
ok(/<div[^>]*dir="ltr"[^>]*data-testid="gantt-scroll"/.test(ar) && /<div[^>]*dir="ltr"[^>]*data-testid="gantt-scroll"/.test(en), 'the Gantt scroll block is pinned dir="ltr" in every language');
ok(lefts(ar) === lefts(en) && /left:0 [^]*left:100px/.test(lefts(ar)), 'Arabic: month headers and bars sit at the same x as English; earliest month on the left');
ok(ar.includes('left:0px;width:40px') && ar.includes('left:120px;width:40px'), 'Arabic: bar geometry unchanged');
ok(/text-align:end/.test(ar) && !/text-align:right/.test(ar), 'numeric table columns align to the reading end (right in English, left in Arabic)');
const gt = readFileSync(join(here, '../src/views/GanttTab.jsx'), 'utf8');
ok(/<div dir="ltr" style=\{\{ flex: 1, minHeight: 0, overflow: 'auto', background: v\.gtTlTheme/.test(gt), 'the timeline view block is also pinned ltr');

console.log('shell stylesheet');
const css = readFileSync(join(here, '../src/styles.css'), 'utf8');
ok(!/text-align:\s*left/.test(css), 'no rule pins text to the left; they use start');
for (const sel of ['.pop', '.export-menu', '.export-menu.left', '.import-panel', '.fab', '.drawer', '.drawer-x', '.hist-x', '.split .btn.caret', '.split .btn:first-child', '.kpi .v small', '.gt-status', '.grant button', '.rail-toggle[data-side="left"]', '.rail-toggle[data-side="right"]'])
  ok(css.includes(sel + ':dir(rtl)'), `${sel} has a right-to-left counterpart`);

console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
