// UI smoke for the Projects tab. Usage: node scripts/test-projects-ui.mjs (dev server on :5174)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:5174';
const SHOT = process.env.SHOT_DIR || '.';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error' && !/same key/.test(m.text())) errors.push(m.text()); });
await page.goto(BASE);
await page.waitForSelector('text=Simulate');

await page.click('button:text-is("Projects")');
await page.waitForSelector('text=My projects');
ok(await page.isVisible('text=No saved projects yet'), 'empty My projects state');
await page.screenshot({ path: SHOT + '/projects-home-empty.png' });

// Demo clone → tour prompt → Just open
await page.click('[data-testid="catalog-card-DEMO-J30"]');
await page.waitForSelector('text=Take a tour of DEMO-J30?');
await page.click('button:text-is("Just open")');
await page.waitForSelector('[data-testid="version-picker"]');
ok(await page.isVisible('text=▤ DEMO-J30'), 'dataset chip shows open project version');

// Save version from the picker
await page.click('[data-testid="version-picker"] button:text-is("Save version")');
await page.waitForFunction(() => document.querySelectorAll('[data-testid="version-picker"] option').length === 2);
ok((await page.locator('[data-testid="version-picker"] select option:checked').textContent()).startsWith('Update 2'), 'Save version switches to Update 2');

// Blank → My projects
await page.click('button:text-is("Projects")');
await page.click('[data-testid="catalog-card-NEW"]');
await page.waitForSelector('text=▤ NEW');
await page.click('button:text-is("Projects")');
ok(await page.isVisible('[data-testid="project-card-NEW"]'), 'blank lands in My projects');
await page.screenshot({ path: SHOT + '/projects-home.png' });

// Navigator: rows = project × version
await page.click('[data-testid="projects-nav-open"]');
await page.waitForSelector('[data-testid="projects-navigator"]');
await page.click('.nav-storages button:text-is("Demos")');
const demoRows = await page.locator('.nav-table tbody tr:not(.catalog)').count();
ok(demoRows === 2, 'navigator Demos lists DEMO-J30 × 2 versions (' + demoRows + ')');
await page.screenshot({ path: SHOT + '/projects-navigator.png' });
await page.keyboard.press('Escape');
ok(!(await page.isVisible('[data-testid="projects-navigator"]')), 'Esc closes navigator');

// Guarded delete
await page.click('[data-testid="project-card-DEMO-J30"] >> text=Delete');
const del = page.locator('.dialog button:text-is("Delete")');
ok(await del.isDisabled(), 'Delete disabled until code typed');
await page.fill('.dialog input', 'demo-j30');
await del.click();
await page.waitForSelector('[data-testid="project-card-DEMO-J30"]', { state: 'detached' });
ok(true, 'typed-code delete removes the project');

// Session survives reload
await page.reload();
await page.waitForSelector('[data-testid="version-picker"]');
ok(await page.isVisible('text=▤ NEW'), 'reload reopens last project version');

// Local library shelf: shown only when public/data/manifest.json loads
async function shelfCards(manifest) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  await ctx.route('**/data/manifest.json', r => manifest
    ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(manifest) })
    : r.fulfill({ status: 404, body: '' }));
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(BASE);
  await p.waitForSelector('text=Simulate');
  await p.click('button:text-is("Projects")');
  await p.waitForSelector('text=My projects');
  await p.waitForTimeout(300);
  const n = await p.locator('[data-testid^="lib-card-"]').count();
  const title = manifest ? await p.isVisible('h3:text-is("' + manifest.title + '")') : false;
  await ctx.close();
  return { n, title };
}
const none = await shelfCards(null);
ok(none.n === 0, 'library shelf hidden without a manifest (' + none.n + ' cards)');
const one = await shelfCards({ title: 'Sample library', projects: [{ key: 'x', url: '/data/x.json', code: 'X-1', name: 'Sample', industry: 'Test', tags: 't', desc: 'd' }] });
ok(one.n === 1 && one.title, 'library shelf renders manifest entries (' + one.n + ' cards)');

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
