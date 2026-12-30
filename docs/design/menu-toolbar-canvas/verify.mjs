import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [playwright, aside, output] = process.argv.slice(2);
assert(output, 'Usage: node verify.mjs PLAYWRIGHT_INDEX_MJS ASIDE_EXECUTABLE OUTPUT_DIR');
const { chromium } = await import(pathToFileURL(resolve(playwright)));
const browser = await chromium.launch({ executablePath: aside, headless: true });
const viewports = [[2040, 1000], [1440, 900], [1024, 768]];
const menus = ['file', 'edit', 'view', 'project', 'schedule', 'resources', 'analysis', 'reports', 'tools', 'help'];
const first = ['f:F190', 'edit:undo', 'view:gantt', 'f:F23', 'sched:cpm', 'f:F17', 'f:F85', 'rep:tab', 'f:F217', 'f:F220'];
await mkdir(output, { recursive: true });
const visible = locator => locator.waitFor({ state: 'visible', timeout: 3000 });
let transitions = 0;

try {
  for (const [option, filename] of [['a', 'A-split-menus.dc.html'], ['b', 'B-linked-menus.dc.html']]) {
    for (const [width, height] of viewports) {
      const context = await browser.newContext({ viewport: { width, height }, offline: true });
      const page = await context.newPage();
      page.setDefaultTimeout(3500);
      const errors = [];
      const requests = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      page.on('request', request => { if (/^https?:/.test(request.url())) requests.push(request.url()); });
      await page.goto(new URL(filename, import.meta.url).href);
      await page.locator('#width').selectOption(String(width));
      const reachable = await page.locator('#capture').evaluate(el => {
        const { menus } = JSON.parse(el.textContent);
        const entries = menus.flatMap(menu => menu.items.flatMap(item => item.children || [item]));
        return new Set(entries.map(item => item.fid).filter(Boolean)).size;
      });
      assert.equal(reachable, 212);
      const frame = page.locator('.frame');
      const nav = frame.locator('.nav');
      const toolbar = nav.getByRole('toolbar');
      const popup = frame.locator('.popup');
      const panel = page.getByRole('dialog');
      const bounds = await frame.boundingBox();
      assert.equal(bounds.width, width);
      assert.equal(bounds.height, height);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      const menu = id => frame.locator('[data-select="' + id + '"]');
      const arrow = id => frame.locator('[data-dropdown="' + id + '"]');
      const command = (root, id) => root.locator('[data-command="' + id + '"]');

      for (let index = 0; index < menus.length; index++) {
        const id = menus[index];
        await menu(id).click();
        await visible(command(toolbar, first[index]));
        assert.match(await toolbar.getAttribute('aria-label'), / toolbar$/);
        if (option === 'a') {
          assert(!(await popup.isVisible()));
          await arrow(id).click();
        }
        await visible(popup);
        assert(await popup.locator(':scope > button').count() >= 10);
        await page.keyboard.press('Escape');
        assert(!(await popup.isVisible()));
        await visible(command(toolbar, first[index]));
        transitions++;
      }

      await page.keyboard.press('Alt+o');
      await visible(popup.getByRole('menuitem', { name: /Reports Workspace/ }));
      await page.keyboard.press('ArrowRight');
      await visible(popup.getByRole('menuitem', { name: /AI & Agents Hub/ }));
      await page.keyboard.press('ArrowDown');
      assert(await popup.evaluate(el => el.contains(document.activeElement)));
      await page.keyboard.press('Escape');
      await page.keyboard.press('Alt+f');
      const submenu = popup.locator('[data-submenu]').first();
      await submenu.scrollIntoViewIfNeeded();
      await submenu.click();
      assert(await popup.locator('.submenu').first().isVisible());
      await page.keyboard.press('Escape');
      if (await popup.isVisible()) await page.keyboard.press('Escape');

      await menu('view').click();
      if (option === 'b') await page.keyboard.press('Escape');
      await command(toolbar, 'title-bar').click();
      await visible(frame.getByRole('button', { name: 'Show title bar', exact: true }));
      assert(!(await frame.locator('.top-slice').isVisible()));
      const restoreBounds = await frame.getByRole('button', { name: 'Show title bar', exact: true }).boundingBox();
      assert(restoreBounds.x >= 0 && restoreBounds.x + restoreBounds.width < width);
      await frame.getByRole('button', { name: 'Show title bar', exact: true }).click();
      await visible(frame.locator('.top-slice'));
      await command(toolbar, 'title-bar').click();
      await page.keyboard.press('Control+k');
      await panel.getByRole('searchbox').fill('title bar');
      await panel.getByRole('searchbox').press('Enter');
      await visible(frame.locator('.top-slice'));
      assert(!(await panel.isVisible()));

      await menu('schedule').click();
      if (option === 'b') await page.keyboard.press('Escape');
      await frame.getByRole('button', { name: 'Customize toolbar' }).click();
      await panel.getByRole('checkbox', { name: 'Update Progress', exact: true }).uncheck();
      await panel.getByRole('searchbox').fill('F214');
      await panel.getByRole('checkbox', { name: /F214/ }).check();
      await panel.getByRole('button', { name: 'Done' }).click();
      assert.equal(await command(toolbar, 'f:F218').count(), 0);
      await visible(command(toolbar, 'f:F214'));
      await page.reload();
      await visible(command(toolbar, 'f:F214'));
      assert.equal(await command(toolbar, 'f:F218').count(), 0);
      await page.keyboard.press('Alt+s');
      await visible(command(popup, 'f:F218'));
      await page.keyboard.press('Escape');
      await frame.getByRole('button', { name: 'Customize toolbar' }).click();
      await panel.getByRole('button', { name: 'Reset defaults' }).click();
      await panel.getByRole('button', { name: 'Done' }).click();
      await visible(command(toolbar, 'f:F218'));
      assert.equal(await command(toolbar, 'f:F214').count(), 0);

      await page.getByRole('button', { name: 'Before', exact: true }).click();
      await visible(frame.locator('.still'));
      assert.equal(await frame.locator('.still').evaluate(el => el.naturalWidth), width);
      await page.getByRole('button', { name: 'After', exact: true }).click();
      await page.getByRole('button', { name: 'Old UI', exact: true }).click();
      assert.match(await frame.locator('.still').getAttribute('alt'), /Old UI grouped ribbon/);
      await page.getByRole('button', { name: 'New UI', exact: true }).click();
      await visible(command(toolbar, 'sched:cpm'));
      await page.mouse.move(width - 1, height - 1);
      await frame.screenshot({ path: join(output, option + '-' + width + '-after.png') });
      await page.keyboard.press('Alt+o');
      await frame.screenshot({ path: join(output, option + '-' + width + '-reports.png') });
      await page.keyboard.press('Escape');
      await page.keyboard.press('F9');
      assert.match(await frame.getByRole('status').textContent(), /Schedule \(CPM\)/);
      assert.deepEqual(errors, []);
      assert.deepEqual(requests, []);
      console.log(option.toUpperCase(), width + '×' + height, 'menus, shortcuts, title recovery, customization, comparison and offline checks passed');
      await context.close();
    }
  }
  assert.equal(transitions, 60);
  console.log('60 menu-to-toolbar checks passed');
} finally {
  await browser.close();
}
