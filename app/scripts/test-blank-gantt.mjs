// Spider two-pane Gantt table: the first n cells sit in the left pane, the rest (DUR, START, FINISH...) in the right pane.
// Regression: the cells came wrapped in a Fragment, React.Children.toArray kept it as one child, so the whole row
// landed in the narrow left pane and DUR / START / FINISH and the bars looked blank (owner, 2026-11-07, SP-ROAD-5).
import { build } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const here = dirname(fileURLToPath(import.meta.url));
const norm = p => JSON.stringify(p.split(String.fromCharCode(92)).join('/'));

const tmp = mkdtempSync(join(here, '../node_modules/.blank-gantt-'));
const entry = join(tmp, 'entry.jsx');
writeFileSync(entry, `export { default as GanttTab } from ${norm(join(here, '../src/views/GanttTab.jsx'))};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
const out = join(tmp, 'bundle.mjs');
let M = null;
try {
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
  M = await import(pathToFileURL(out).href);
} finally { rmSync(tmp, { recursive: true, force: true }); }

console.log('two-pane Gantt table');
const row = { key: 'A1', id: 'A1', aid: 'A1', isAct: true, name: 'Act A1', h: 24, fs: 11, dur: '7.5h', sd: 'SD-A1', fd: 'FD-A1', tf: '0', tip: 'A1', barStyle: 'left:0px; width:40px;', msStyle: 'display:none;' };
const v = { gtActMode: true, gtRows: [row], gtLegend: [], gtModeChips: [], gtZoomChips: [],
  gtHeadCols: [{ key: 'id', w: 40, just: 'center', label: 'ID' }, { key: 'nm', w: 160, just: 'flex-start', label: 'NAME' }, { key: 'cd', w: 48, just: 'center', label: 'CODE' }, { key: 'dur', w: 52, just: 'flex-end', label: 'DUR' }],
  gtMonths: [], gtT2: [], gtBands: [], gtVLines: [], gtSum: {}, gtLinks: [], gtResRows: [], gtLinksToggle: () => {},
  gtTableW: 500, gtChartW: 400, gtTotalW: 900, gtNameW: 160,
  gtTwo: { l: 211, r: 289, xl: 0, lCols: 248, rCols: 600 } };
const html = M.renderToString(M.createElement(M.GanttTab, { v, ctx: null }));
const rowHtml = html.slice(html.indexOf('data-testid="gt-row-A1"'));
const iL = rowHtml.indexOf('width:211px;flex:none'), iR = rowHtml.indexOf('width:289px;flex:none');
ok(iL > 0 && iR > iL, 'the activity row has a left and a right table pane');
const left = rowHtml.slice(iL, iR), right = rowHtml.slice(iR);
ok(left.includes('Act A1') && !left.includes('gt-cell-dur'), 'left pane: ID, name and code only');
ok(['7.5h', 'SD-A1', 'FD-A1'].every(s => right.includes(s)), 'right pane: DUR, START and FINISH');

console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
