import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { extractText } from 'unpdf';

const port = +(process.env.UI_PORT || 38514);
const server = await createServer({ root: join(import.meta.dirname, '..'), server: { host: '127.0.0.1', port, strictPort: true } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch();
  for (const scope of ['page', 'all']) {
    const pg = await browser.newPage({ viewport: { width: 1512, height: 800 } });
    const errors = [];
    pg.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
    await pg.goto(`http://127.0.0.1:${port}/scripts/dash-forms/harness.html?group=F11`);
    await pg.evaluate(async () => {
      const { engineApi } = await import('/src/engine/engineApi.js');
      if (!await engineApi.load()) throw new Error('Dashboard print fixtures need the WASM engine');
      const { default: Board } = await import('/src/dashboard/Board.tsx');
      const { sampleResult, SAMPLE_DATA_DAY } = await import('/src/dashboard/forms/sample.ts');
      const { normalizeDescription } = await import('/src/dashboard/describe.js');
      const { default: React } = await import('/node_modules/.vite/deps/react.js');
      const { default: { createRoot } } = await import('/node_modules/.vite/deps/react-dom_client.js');
      const make = (id, title, forms) => ({ id, title, style: { name: 'classic', mode: 'dark', skin: 'sol' },
        filters: { wbs: 'All', period: 'week', phase: 'All', responsible: 'All' },
        widgets: forms.map((form, i) => ({ ...normalizeDescription({ v: 1, id: id + i, form, title: `${id}${i} ${form}`, query: { source: 'cost' }, options: {} }).value,
          layout: { x: i % 2 * 6, y: Math.floor(i / 2) * 4, w: 6, h: 4 } })) });
      const pages = [make('A', 'Overview', ['scurve', 'histogram', 'flow', 'line']),
        make('B', 'Detail', ['availability', 'probtrend', 'distribution', 'scatter', 'waterfall', 'tornado', 'heatmap', 'ganttstrip']),
        make('C', 'Indicators', ['kpi', 'notes', 'table', 'sparktable'])];
      pages[0].widgets[0].title += ' for design, procurement and construction against the approved baseline including current forecast';
      pages[0].widgets[1].options.style = 'A1';
      const b = { boards: { pages }, title: 'Riverside Depot', dataDate: '30-Aug-2024', baseline: 'BL-01', dataDay: SAMPLE_DATA_DAY,
        msgs: [], options: { wbs: [], phase: [], responsible: [] }, fmtT: String, fmtD: String, evaluate: w => sampleResult(w.form) };
      const mount = document.createElement('div');
      mount.className = 'dsh';
      mount.style.cssText = 'position:fixed;inset:0;overflow:hidden;container-type:inline-size';
      document.body.append(mount);
      createRoot(mount).render(React.createElement(Board, { b, c: { state: { pages: [], layouts: [], zoom: 100 } }, page: 'A' }));
      window.print = () => {
        const copy = mount.querySelector('.dshb-print').cloneNode(true);
        copy.id = 'captured';
        mount.append(copy);
      };
    });
    await pg.getByTestId('dash-export-btn').click({ timeout: 8000 });
    if (scope === 'all') {
      await pg.getByTestId('dash-x-scope').selectOption('all');
      await pg.getByTestId('dash-x-look-screen').check();
    }
    await pg.getByTestId('dash-x-go').click();
    await pg.waitForFunction(() => document.querySelector('#captured') && document.querySelectorAll('.dshb-print').length === 1 && !document.body.classList.contains('dshb-printing'));
    assert.equal(await pg.locator('.dshb-print').isVisible(), false);
    await pg.evaluate(() => document.body.classList.add('dshb-printing'));
    await pg.emulateMedia({ media: 'print' });
    if (scope === 'all') assert.equal(await pg.locator('.dshb-print .dfs-spt tbody th').count(), 6);
    const expected = scope === 'all' ? 12 : 4;
    assert.equal(await pg.locator('.dshb-print .dshb-plot:has(svg):not(:has(.dfs-spt))').count(), expected);
    assert.ok(await pg.locator('.dshb-print [aria-label="A1 histogram"] .dshb-plot svg rect.col').count() > 0);
    assert.ok(await pg.locator('.dshb-print [aria-label="A3 line"] .dshb-plot svg path.ln[d^="M"]').count() > 1);
    const checks = await pg.locator('.dshb-print').evaluate(root => {
      const tiles = [...root.querySelectorAll('.dshb-tile')];
      const bad = tiles.filter(tile => {
        const r = tile.getBoundingClientRect();
        return [...tile.querySelectorAll('svg, svg text, .th strong, .kp b')].some(el => {
          const p = el.getBoundingClientRect();
          return p.width && (p.left < r.left - 1 || p.right > r.right + 1 || p.top < r.top - 1 || p.bottom > r.bottom + 1);
        });
      }).map(tile => tile.getAttribute('aria-label'));
      return { bad, style: tiles[1].dataset.dstyle, background: getComputedStyle(root.firstElementChild).getPropertyValue('--canvas'),
        active: getComputedStyle(document.querySelector('.dsh .dshb')).getPropertyValue('--canvas') };
    });
    assert.deepEqual(checks.bad, []);
    assert.equal(checks.style, 'A1');
    assert.equal(checks.background === checks.active, scope === 'all');
    const pdf = await pg.pdf({ preferCSSPageSize: true, printBackground: true, path: process.env.SHOT_DIR && join(process.env.SHOT_DIR, `${scope}.pdf`) });
    const pagesText = await extractText(new Uint8Array(pdf));
    const text = pagesText.text.map(t => t.replace(/\s+/g, " "));
    assert.ok(!text[0].includes("222222") && !text[0].includes("data datedata date"));
    console.log(scope, text.length, 'sheet(s);', expected, 'measured charts');
    assert.equal(text.length, scope === 'all' ? 4 : 1);
    assert.ok(text[0].includes('Riverside Depot') && text[0].includes('current forecast'));
    text.forEach((t, i) => assert.ok(t.includes((i + 1) + ' / ' + text.length)));
    assert.match(text[0], /30-Aug-2024.*BL-01/);
    assert.match(text[0], /Planned BL1/);
    if (scope === 'all') {
      assert.match(text[1], /B0 availability/);
      assert.match(text[2], /B4 waterfall/);
      assert.match(text[2], /B7 ganttstrip/);
      assert.match(text[3], /92.9 %/);
      assert.match(text[3], /Externals & handover/);
      assert.match(text[3], /31 % complete/);
    }
    assert.deepEqual(errors, []);
    await pg.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
