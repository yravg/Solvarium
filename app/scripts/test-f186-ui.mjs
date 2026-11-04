// F186 BoQ to zones browser smoke (Intelligent Scheduling S2, docs/roadmap/intelligent-scheduling.md, board IS02 in docs/design/is-canvas) in the
// workspace dev harness (dev server, UI_URL), light and dark, at 1024 px: empty state, a synthetic road BoQ opened through the real file chooser,
// columns found by header name, a bad row reported by number, Create relations, Save as generator input (undoable ext), the saved mapping found
// again on the next open, keyboard reaches the controls; no page or console errors, no horizontal overflow.
// Usage: UI_URL=http://localhost:33033 node scripts/test-f186-ui.mjs   (browser only: on NOT_IN_CI in scripts/ci-suites.mjs)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const W = '[data-ws-harness="F186"] ';
const SECS = ['Km 0+000', 'Km 0+200', 'Km 0+400', 'Km 0+600', 'Km 0+800'];
const ITEMS = [['CLR', 'Clearing and grubbing', 4000, 'm2', 1.2], ['EXC', 'Excavation to formation', 1600, 'm3', 6.5], ['SUB', 'Granular subbase 200 mm', 800, 'm3', 28], ['BAS', 'Crushed stone base 150 mm', 600, 'm3', 41], ['ASP', 'Asphalt wearing course 50 mm', 3600, 'm2', 9.8]];
const rows = SECS.flatMap(s => ITEMS.map(i => [i[0], i[1], i[2], i[3], i[4], s]));
rows[12][2] = 'tbc'; // row 14 of the sheet: header is row 1
const CSV = ['Item Code,Description,Qty,Unit,Unit Rate,Section', ...rows.map(r => r.join(',')), ',Subtotal,,,,'].join('\r\n');
const file = { name: 'Road works BoQ.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) };

const browser = await chromium.launch();
for (const scheme of ['light', 'dark']) {
  console.log(scheme);
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 900 }, colorScheme: scheme });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* storage off */ } });
  const pg = await ctx.newPage(), errors = [];
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  const text = (t) => pg.textContent(W + `[data-testid="${t}"]`);
  try {
    await pg.goto(BASE + '/ws-harness.html?f=F186');
    await pg.waitForSelector(W + '[data-testid="f186-empty"]', { timeout: 60000 });
    ok(true, 'empty state with Open a BoQ');
    const [chooser] = await Promise.all([pg.waitForEvent('filechooser'), pg.click(W + '[data-testid="f186-open"]')]);
    await chooser.setFiles(file);
    await pg.waitForSelector(W + '[data-testid="f186-cols"]');
    ok(await pg.inputValue(W + '[data-testid="f186-map-qty"]') === '2' && await pg.isChecked(W + '[data-testid="f186-zone-5"]'), 'Qty column and the Section zone column found by header name');
    ok(await text('f186-n') === 'Scope items24' && /row 14: quantity "tbc"/.test(await text('f186-errors')), 'scope: 24 items, row 14 reported and left out');
    ok(await pg.locator(W + '[data-testid="f186-zs-section"] .c4-chip').count() === 5, 'zone set Section with 5 zones in BoQ order');
    await pg.click(W + '[data-testid="f186-rel-section"]');
    ok(/4 relations/.test(await text('f186-rel-n-section')), 'Create relations: 4 FS relations');
    await pg.click(W + '[data-testid="f186-save"]');
    ok(/Saved: 24 scope items, 1 zone sets, 4 relations/.test(await text('f186-msg')), 'Save as generator input answers with the counts');
    const ext = await pg.evaluate(() => window.__wsApi.ext('F186'));
    ok(ext && ext.scope.length === 24 && ext.zoneSets[0].links.length === 4 && ext.costItems.ASP.unitCost === 9.8, 'stored on the project: scope, zone links, unit costs');
    const [ch2] = await Promise.all([pg.waitForEvent('filechooser'), pg.click(W + '[data-testid="f186-open"]')]);
    await ch2.setFiles(file);
    await pg.waitForSelector(W + '[data-testid="f186-found"]');
    ok(true, 'the same BoQ layout finds its saved mapping');
    await pg.focus(W + '[data-testid="f186-map-code"]'); await pg.keyboard.press('Tab');
    ok(await pg.evaluate(() => document.activeElement && document.activeElement.dataset.testid === 'f186-map-desc'), 'keyboard: Tab moves from one column picker to the next');
    ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal page overflow at 1024 px');
  } catch (e) { ok(false, 'crashed: ' + (e.stack || e)); }
  ok(errors.length === 0, 'no page or console errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}
await browser.close();
console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
