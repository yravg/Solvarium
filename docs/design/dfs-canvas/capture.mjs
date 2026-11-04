// Captures the real Dashboard of the Riverside demo for the Before views of the DFS canvas: the Executive summary page (applied
// from its built-in template), Edit mode, a tile menu, the widget editor (Data / Form / Options), Export and Templates; plus
// the uiux site item pages (kpi-chart, metrics-dashboard: the nearest chart items there today) from a local static server of
// E:/dev/yravgUIUX (read only). Navigator, Properties and the bottom pane are closed first so the page body is full width.
// Design source, not part of the app. Usage: node capture.mjs [base]   (default :33033; on 2026-11-04 it answered 504, so the
// captures came from a vite preview of the same main tree on :33092)
import { createRequire } from 'module';
import { fileURLToPath, pathToFileURL } from 'url';
import http from 'http'; import fs from 'fs'; import path from 'path';
const HERE = new URL('.', import.meta.url);
const req = createRequire(new URL('../../../app/package.json', HERE));
const { chromium } = req('playwright');
const { openTab } = await import(pathToFileURL(fileURLToPath(new URL('../../../app/scripts/nav-lib.mjs', HERE))).href);
const BASE = process.argv[2] || 'http://localhost:33033';
const IMG = fileURLToPath(new URL('project/img/', HERE));
const UIUX = 'E:/dev/yravgUIUX';
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1528, height: 960 }, deviceScaleFactor: 1, colorScheme: 'light' });
const pg = await ctx.newPage();
const errs = []; pg.on('pageerror', e => errs.push(e.message));
const shot = async (n) => { await pg.mouse.move(760, 952); await pg.waitForTimeout(150); await pg.screenshot({ path: IMG + n + '.png' }); };
const tryClick = async (sel) => { const l = pg.locator(sel).first(); if (await l.count() && await l.isVisible()) { await l.click(); await pg.waitForTimeout(300); return true; } return false; };
await pg.goto(BASE + '#tab=projects'); await pg.waitForSelector('.gtop', { timeout: 90000 });
await openTab(pg, 'Projects');
await pg.click('[data-testid="catalog-card-DEMO-RIV"]');
await pg.click('button:text-is("Just open")');
await pg.waitForSelector('[data-testid="version-picker"]', { timeout: 60000 });
await openTab(pg, 'Dashboard'); await pg.waitForSelector('[data-testid="dash-add-page"]', { timeout: 30000 });
// close the side panels with their own buttons (real UI): Navigator collapse, Properties close, bottom pane close
const closePanels = async () => { const hit = []; for (const sel of ['[data-testid="ws-rail-nav"]', '[data-testid="insp-tab-props"]', '[data-testid^="insp-pane-close"]', 'button[aria-label="Close (Ctrl+J)"]']) if (await tryClick(sel)) hit.push(sel); return hit; };
const closed = await closePanels();
console.log('closed', closed); await pg.waitForTimeout(800);
await pg.click('[data-testid="dash-add-page"]'); await pg.waitForSelector('[data-testid="dash-tpl-use-tpl-exec"]', { timeout: 20000 });
await shot('b-empty');
await pg.click('[data-testid="dash-tpl-use-tpl-exec"]'); await pg.waitForSelector('[data-testid="dash-board"] [data-testid^="dash-el-"]', { timeout: 30000 }); await pg.waitForTimeout(2000);
const right = await pg.evaluate(() => (document.querySelector('[data-testid="dash-board"]') || document.body).getBoundingClientRect().right); if (right < 1400) console.log('closed after', await closePanels()); await pg.waitForTimeout(800);
await shot('b-dash');
const m = await pg.evaluate(() => { const r = (s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().toJSON() : null; }; return { gtop: r('.gtop'), board: r('[data-testid="dash-board"]'), status: r('.gstatus') || r('footer'), tiles: [...document.querySelectorAll('[data-testid^="dash-el-"]')].map(e => e.dataset.testid + ':' + (e.querySelector('.th strong') || {}).textContent) }; });
console.log(JSON.stringify(m));
await pg.mouse.move(700, 600); await pg.mouse.wheel(0, 700); await pg.waitForTimeout(600); await shot('b-dash-2'); await pg.mouse.wheel(0, -2000); await pg.waitForTimeout(400);
// Edit, a tile menu on the banana / first chart tile, then the widget editor
const ids = m.tiles.map(t => t.split(':')[0].replace('dash-el-', ''));
const id = ids[m.tiles.findIndex(t => /banana|curve/i.test(t))] || ids[1] || ids[0];
await pg.click('[data-testid="dash-edit"]'); await pg.waitForTimeout(600); await shot('b-edit');
await pg.click(`[data-testid="dash-menu-${id}"]`); await pg.waitForTimeout(300); await shot('b-menu');
await pg.click(`[data-testid="dash-editw-${id}"]`); await pg.waitForSelector('[data-testid="dash-editor"]'); await pg.waitForTimeout(1200); await shot('b-editor');
await pg.mouse.move(700, 600); await pg.mouse.wheel(0, 600); await pg.waitForTimeout(500); await shot('b-editor-2'); await pg.mouse.wheel(0, -2000);
await pg.click('[data-testid="dash-ed-cancel"]'); await pg.waitForTimeout(400);
await pg.click('[data-testid="dash-edit"]'); await pg.waitForTimeout(400);
await pg.click('[data-testid="dash-export-btn"]'); await pg.waitForTimeout(500); await shot('b-export'); await pg.click('[data-testid="dash-export-btn"]');
if (await tryClick('[data-testid="dash-templates"]')) { await pg.waitForTimeout(500); await shot('b-templates'); await tryClick('[data-testid="dash-templates"]'); }
// more pages from built-in templates: the forms that fall back today (cash: flow + waterfall; monte-carlo: distribution, tornado, probability trend; cost: S-curve)
for (const t of ['cash', 'monte-carlo', 'cost', 'resource-risk']) {
  await pg.click('[data-testid="dash-add-page"]'); await pg.waitForSelector('[data-testid="dash-page-empty"]');
  if (!(await pg.locator('[data-testid="dash-tpl-use-tpl-' + t + '"]').count())) await pg.click('[data-testid="dash-page-empty"] button[aria-pressed]');
  await pg.click('[data-testid="dash-tpl-use-tpl-' + t + '"]'); await pg.waitForTimeout(2200); await shot('b-page-' + t);
}
console.log('errs', errs.slice(0, 3));
// uiux site: item pages of the chart items that exist there today (no schedule chart yet)
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp' };
const srv = http.createServer((q, r) => { let f = path.join(UIUX, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith(path.sep) || !path.extname(f)) f = path.join(f, 'index.html'); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(d); } }); }).listen(4179);
const up = await ctx.newPage();
for (const [n, u] of [['u-kpi-a2', 'components/kpi-chart/?tpl=A2'], ['u-kpi-b1', 'components/kpi-chart/?tpl=B1'], ['u-metrics-a6', 'blocks/metrics-dashboard/?tpl=A6']]) { await up.goto('http://localhost:4179/' + u); await up.waitForTimeout(3500); await up.screenshot({ path: IMG + n + '.png' }); }
await b.close(); srv.close();
