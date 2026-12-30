import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve, extname, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const [distArg, playwrightArg, aside, out] = process.argv.slice(2);
assert(out, 'Usage: node capture.mjs DIST PLAYWRIGHT_INDEX_MJS ASIDE_EXECUTABLE OUTPUT_DIR');
const dist = resolve(distArg);
const { chromium } = await import(pathToFileURL(resolve(playwrightArg)));
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.woff2': 'font/woff2',
  '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg',
};
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const file = resolve(dist, '.' + (path === '/' || path === '/demo' ? '/index.html' : path));
  if (req.method !== 'GET' || path.startsWith('/api/') || !file.startsWith(dist + sep)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ executablePath: aside, headless: true });
const viewports = [[2040, 1000], [1440, 900], [1024, 768]];
const tokens = ['panel', 'surface', 'text', 'muted', 'accent', 'accent-ink', 'line', 'line-2',
  'card-2', 'radius-s', 'fs-s', 'fs-xxs', 'h-tab', 'font-sans', 'font-code'];
const capture = { viewports: {}, menus: [] };
await mkdir(out, { recursive: true });

try {
  for (const [width, height] of viewports) {
    const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === origin && !url.pathname.startsWith('/api/') && route.request().method() === 'GET') return route.continue();
      return route.abort();
    });
    await context.addInitScript(() => localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({
      welcomeDismissed: true, checklistOpen: false, checklistMinimized: true,
    })));
    const page = await context.newPage();
    const test = id => page.getByTestId(id).first();
    await page.goto(origin + '/#p=DEMO-RIV&v=Update+1&tab=gantt', { waitUntil: 'domcontentloaded' });
    await test('hdr-mode').waitFor();
    if (await test('planner-welcome-dismiss').isVisible()) await test('planner-welcome-dismiss').click();
    await page.getByText('Mobilise & site setup', { exact: true }).first().waitFor({ state: 'attached' });
    await page.screenshot({ path: out + '/old-' + width + '.png', animations: 'disabled' });
    await test('settings-toggle').click();
    if (width === 2040) await test('settings-ui-mode-row').screenshot({ path: out + '/toggle-old.png' });
    await test('ui-mode-new').click();
    if (width === 2040) await test('settings-ui-mode-row').screenshot({ path: out + '/toggle-new.png' });
    if (await test('settings-panel').isVisible()) await test('settings-toggle').click();
    await test('option-e-nav').waitFor();
    await page.mouse.move(0, height - 1);
    await page.evaluate(() => document.fonts.ready);
    const result = await page.evaluate(({ tokens, width }) => {
      const box = selector => {
        const rect = document.querySelector(selector)?.getBoundingClientRect();
        return rect ? { left: Math.round(rect.left), top: Math.round(rect.top), bottom: Math.round(rect.bottom), width: Math.round(rect.width) } : null;
      };
      return {
        nav: box('[data-testid="option-e-nav"]'),
        row: box('.gt-row'),
        workflow: box('[data-testid="workflow-bar"]'),
        status: box('[data-testid="ws-status"]'),
        scrollWidth: document.documentElement.scrollWidth,
        tokens: Object.fromEntries(tokens.map(name => [name, getComputedStyle(document.documentElement).getPropertyValue('--' + name).trim()])),
        width,
      };
    }, { tokens, width });
    assert(result.nav && result.nav.bottom > result.nav.top, 'New UI navigation did not render');
    capture.viewports[width] = { ...result, height };
    await page.screenshot({ path: out + '/before-' + width + '.png', animations: 'disabled' });

    if (width === 2040) {
      const headers = page.locator('[data-menu-id]');
      const groups = await headers.evaluateAll(buttons => buttons.map(button => ({
        id: button.dataset.menuId, label: button.textContent.trim(), accel: button.querySelector('u')?.textContent.toUpperCase(),
      })));
      assert.equal(groups.length, 10);
      const rows = locator => locator.evaluateAll(buttons => buttons.map(button => ({
        id: button.dataset.itemKey, fid: button.dataset.fid || '', label: button.querySelector('.oe-drop-lbl').textContent,
        hint: button.querySelector('.oe-drop-hint')?.textContent || '', svg: button.querySelector('svg')?.outerHTML || '',
        disabled: button.disabled, checked: button.querySelector('.oe-drop-ck')?.textContent === '✓',
        sub: button.getAttribute('aria-haspopup') === 'menu',
        separator: button.previousElementSibling?.classList.contains('oe-drop-sep') || false,
      })));
      for (const group of groups) {
        await test('oe-menu-' + group.id).click();
        const menu = test('oe-dropdown-' + group.id);
        group.items = await rows(menu.locator(':scope > button[role="menuitem"]'));
        for (const item of group.items.filter(entry => entry.sub)) {
          await menu.locator('button[data-item-key="' + item.id + '"]').hover();
          item.children = await rows(menu.locator('.oe-drop-sub > button'));
        }
        await page.keyboard.press('Escape');
        if (await menu.isVisible()) await page.keyboard.press('Escape');
        assert(!(await menu.isVisible()), 'Escape did not close ' + group.id);
      }
      capture.menus = groups;
      capture.fixedToolbar = await page.locator('[data-testid="oe-toolbar"] button').evaluateAll(buttons => buttons.map(button => ({
        id: button.dataset.testid, label: button.querySelector('span')?.textContent, svg: button.querySelector('svg')?.outerHTML || '',
      })));
      await test('oe-search-btn').click();
      await test('wq-palette-input').fill('title bar');
      await test('wq-pal-row-fold-header').click();
      await test('settings-toggle').waitFor({ state: 'hidden' });
      await test('oe-search-btn').click();
      await test('wq-palette-input').fill('title bar');
      await test('wq-pal-row-fold-header').click();
      await test('settings-toggle').waitFor({ state: 'visible' });
    }
    await context.close();
    console.log(width + '×' + height, JSON.stringify(result));
  }
  await writeFile(out + '/capture.json', JSON.stringify(capture, null, 2) + '\n');
} finally {
  await browser.close();
  server.close();
}
