// Captures the real Dashboard (Riverside demo) for the Before views of the AUTO-DASH canvas: the Executive summary page, the empty
// page template picker, the Templates panel, the widget editor Form tab, and the editor's sample drawing of a sample-only form.
// Design source, not part of the app. Usage: node capture.mjs [base]   (2026-11-04: an own vite on :33097, SOLV_API_URL=http://127.0.0.1:9)
import { createRequire } from 'module';
import { fileURLToPath, pathToFileURL } from 'url';
const HERE = new URL('.', import.meta.url);
const { chromium } = createRequire(new URL('../../../app/package.json', HERE))('playwright');
const { openTab } = await import(pathToFileURL(fileURLToPath(new URL('../../../app/scripts/nav-lib.mjs', HERE))).href);
const BASE = process.argv[2] || 'http://localhost:33097';
const IMG = fileURLToPath(new URL('project/img/', HERE));
const b = await chromium.launch();
const pg = await (await b.newContext({ viewport: { width: 1528, height: 960 }, colorScheme: 'light' })).newPage();
const errs = []; pg.on('pageerror', e => errs.push(e.message));
const shot = async (n) => { await pg.mouse.move(760, 952); await pg.waitForTimeout(200); await pg.screenshot({ path: IMG + n + '.png' }); console.log('shot', n); };
const tryClick = async (sel) => { const l = pg.locator(sel).first(); if (await l.count() && await l.isVisible()) { await l.click(); await pg.waitForTimeout(300); return true; } return false; };
await pg.goto(BASE + '#tab=projects'); await pg.waitForSelector('.gtop', { timeout: 120000 });
await openTab(pg, 'Projects');
await pg.click('[data-testid="catalog-card-DEMO-RIV"]');
await pg.click('button:text-is("Just open")');
await pg.waitForSelector('[data-testid="version-picker"]', { timeout: 60000 });
await openTab(pg, 'Dashboard'); await pg.waitForSelector('[data-testid="dash-add-page"]', { timeout: 30000 });
for (const sel of ['[data-testid="ws-rail-nav"]', '[data-testid="insp-tab-props"]', '[data-testid^="insp-pane-close"]', 'button[aria-label="Close (Ctrl+J)"]']) await tryClick(sel);
await pg.waitForTimeout(800);
await pg.click('[data-testid="dash-add-page"]'); await pg.waitForSelector('[data-testid="dash-tpl-use-tpl-exec"]', { timeout: 20000 });
await shot('b-empty');
await pg.click('[data-testid="dash-tpl-use-tpl-exec"]'); await pg.waitForSelector('[data-testid="dash-board"] [data-testid^="dash-el-"]', { timeout: 30000 }); await pg.waitForTimeout(2000);
await shot('b-dash');
if (await tryClick('[data-testid="dash-templates"]')) { await pg.waitForTimeout(500); await shot('b-templates'); await tryClick('[data-testid="dash-templates"]'); }
const id = (await pg.locator('[data-testid^="dash-el-"]').nth(1).getAttribute('data-testid')).replace('dash-el-', '');
await pg.click('[data-testid="dash-edit"]'); await pg.waitForTimeout(500);
await pg.click(`[data-testid="dash-menu-${id}"]`); await pg.waitForTimeout(300);
await pg.click(`[data-testid="dash-editw-${id}"]`); await pg.waitForSelector('[data-testid="dash-editor"]'); await pg.waitForTimeout(1000);
await tryClick('[data-testid="dash-ed-tab-form"]'); await pg.waitForTimeout(600); await shot('b-editor-form');
for (const f of ['scatter', 'network', 'timeloc', 'ganttstrip']) if (await tryClick(`[data-testid="dash-ed-form-${f}"]`)) { await pg.waitForTimeout(1200); console.log('sample shown', await pg.locator('[data-testid="dash-ed-sample"]').count()); await shot('b-sample-' + f); break; }
await tryClick('[data-testid="dash-ed-cancel"]'); await pg.waitForTimeout(400);
if (await tryClick('[data-testid="dash-add-element"]')) { await pg.waitForTimeout(500); await shot('b-addwidget'); await pg.keyboard.press('Escape'); }
if (await tryClick('button:has-text("Skedy")')) { await pg.waitForTimeout(1200); await shot('b-skedy'); }
console.log('errs', errs.slice(0, 3));
await b.close();
