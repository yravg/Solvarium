import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [origin, playwright, aside, output, lane] = process.argv.slice(2);
assert(output, 'Usage: node capture.mjs LOOPBACK_ORIGIN PLAYWRIGHT_INDEX ASIDE_EXECUTABLE OUTPUT_DIR');
assert.equal(new URL(origin).hostname, '127.0.0.1', 'Use a disposable local build');
const { chromium } = await import(pathToFileURL(resolve(playwright)));
const browser = await chromium.launch({ executablePath: aside, headless: true });
await mkdir(output, { recursive: true });

async function capture(width, height, expanded = false, key = String(width)) {
  const context = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: 1, serviceWorkers: 'block',
  });
  try {
    await context.route('**/*', route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin === new URL(origin).origin && !url.pathname.startsWith('/api/') && request.method() === 'GET') {
        return route.continue();
      }
      return route.abort();
    });
    await context.addInitScript(() => localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({
      role: 'p6', welcomeDone: true, welcomeSeen: true, welcomeDismissed: true, dismissed: true, checklistOpen: false,
    })));
    const page = await context.newPage();
    const test = id => page.getByTestId(id).first();
    await page.goto(new URL('/demo#p=DEMO-RIV&v=Update+1&tab=gantt', origin).href);
    const bars = page.locator(width === 390 ? '[data-testid^="phone-gantt-bar-"]:visible' : '[data-testid^="gt-bar-"]:visible');
    const demo = async () => {
      await page.getByText('Mobilise & site setup', { exact: true }).first().waitFor({ state: 'attached' });
      await bars.first().waitFor();
      await page.evaluate(() => document.fonts.ready);
    };
    const chooseMode = async mode => {
      await test('hdr-mode').click();
      await test('mode-' + mode).click();
      await page.getByText(/^Switched to .* mode$/).first().waitFor({ state: 'hidden', timeout: 12000 });
    };
    const chooseInterface = async version => {
      if (await test('hdr-right-toggle').evaluate(el => el.classList.contains('is-collapsed'))) {
        await test('hdr-right-toggle').click();
      }
      await test('settings-toggle').click();
      await test('ui-mode-' + version).click();
      await page.keyboard.press('Escape');
      if (await test('settings-panel').isVisible()) await test('settings-toggle').click();
    };
    const save = async name => {
      await demo();
      await page.mouse.move(0, height - 1);
      await page.evaluate(() => document.activeElement.blur());
      const geometry = await page.evaluate(() => [
        'option-e-nav', 'sp-menu-btn-project', 'oe-menubar', 'oe-toolbar', 'ribbon', 'workflow-bar',
      ].flatMap(id => {
        const rect = document.querySelector('[data-testid="' + id + '"]')?.getBoundingClientRect();
        return rect?.width ? [{ id, b: rect.toJSON() }] : [];
      }));
      await page.screenshot({ path: join(output, key + '-' + name + '.png'), animations: 'disabled' });
      await writeFile(join(output, key + '-' + name + '.json'), JSON.stringify(geometry) + '\n');
    };

    await demo();
    if (typeof expanded === 'string' && expanded.endsWith('-after')) {
      if (width === 390) {
        await page.evaluate(() => localStorage.setItem('solv.uiMode.v1', 'new'));
        await page.reload();
        await test('oe-mob-bar').waitFor();
      } else {
        if (expanded.startsWith('sdpm')) await chooseMode('spider');
        await chooseInterface('new');
        await test(expanded.startsWith('sdpm') ? 'sp-menu-btn-project' : 'oe-toolbar').waitFor();
      }
      const stages = page.locator('nav.wf-bar-nav');
      await stages.waitFor();
      await page.addStyleTag({ content: 'nav.wf-bar-nav { display: none !important }' });
      await stages.waitFor({ state: 'hidden' });
      await save(expanded);
      return;
    }
    if (expanded === 'ribbon') {
      const tabs = page.locator('[data-testid^="hdr-group-"]:visible');
      const groups = await tabs.evaluateAll(buttons => buttons.filter(button => ['schedule', 'report'].includes(button.dataset.gid)).map(button => ({
        id: button.dataset.gid,
        label: button.textContent.trim(),
      })));
      for (const { id } of groups) {
        await test('hdr-group-' + id).click();
        const bar = page.locator('[data-testid="ribbon"][data-group="' + id + '"]');
        await bar.waitFor({ timeout: 8000 });
        const measured = await bar.evaluate(el => {
          const end = Math.round(el.getBoundingClientRect().bottom);
          const top = Math.round(el.getBoundingClientRect().top) - 32;
          const rect = item => {
            const { x, y, width, height } = item.getBoundingClientRect();
            return { left: x, top: y - top, width, height };
          };
          const tabs = [...document.querySelectorAll('[data-testid^="hdr-group-"]')].filter(item => item.offsetWidth).map(item => ({
            id: item.dataset.gid, label: item.textContent.trim(), ...rect(item),
          }));
          const actions = [...el.querySelectorAll('button[title]')].filter(item => {
            const box = rect(item);
            return box.width && box.height && box.left >= 0 && box.left + box.width <= innerWidth;
          }).map(item => ({
            label: item.getAttribute('aria-label') || item.title,
            disabled: item.disabled,
            ...rect(item),
          }));
          return { top, height: end - top, tabs, actions };
        });
        assert.equal(measured.height, 130);
        await page.evaluate(() => document.activeElement.blur());
        await page.mouse.move(0, height - 1);
        await page.screenshot({
          path: join(output, key + '-ribbon-' + id + '.png'),
          clip: { x: 0, y: measured.top, width, height: measured.height },
          animations: 'disabled',
        });
        await writeFile(join(output, key + '-ribbon-' + id + '.json'), JSON.stringify(measured) + '\n');
      }
      await writeFile(join(output, key + '-ribbons.json'), JSON.stringify(groups) + '\n');
      return;
    }
    if (expanded === 'placement-body') {
      await chooseInterface('new');
      await test('oe-toolbar').waitFor();
      await save('placement-body');
      return;
    }
    if (expanded) {
      await chooseMode('spider');
      await chooseInterface('new');
      await test('sp-menu-btn-project').waitFor();
      await save('sdpm-expanded');
      return;
    }
    await save('old');
    if (width === 390) {
      await page.evaluate(() => localStorage.setItem('solv.uiMode.v1', 'new'));
      await page.reload();
      await test('oe-mob-bar').waitFor();
      await save('new');
      return;
    }
    await chooseInterface('new');
    await test('oe-menubar').waitFor();
    await save('new');

    if (width === 2040 && height === 1000) {
      const menus = ['file', 'edit', 'view', 'project', 'schedule', 'resources', 'analysis', 'reports', 'tools', 'help'];
      const commands = {};
      for (const id of menus) {
        await test('oe-open-' + id).click();
        const menu = test('oe-dropdown-' + id);
        const markup = el => el.outerHTML;
        const submenus = {};
        const parents = await menu.locator('button[aria-haspopup="menu"]:enabled').all();
        for (const parent of parents) {
          await parent.hover();
          const key = await parent.getAttribute('data-item-key');
          const submenu = test('oe-sub-' + key.replace(/[^a-zA-Z0-9_-]/g, '-'));
          submenus[key] = await submenu.evaluate(markup);
        }
        const rootMenu = await menu.evaluate(el => {
          const copy = el.cloneNode(true);
          copy.querySelector('.oe-drop-sub')?.remove();
          copy.querySelector('[aria-expanded="true"]')?.setAttribute('aria-expanded', 'false');
          return copy.outerHTML;
        });
        commands[id] = { toolbar: await test('oe-toolbar').evaluate(markup), menu: rootMenu, submenus };
        await page.keyboard.press('Escape');
        if (await menu.isVisible()) await page.keyboard.press('Escape');
      }
      await writeFile(join(output, 'commands-2040.json'), JSON.stringify(commands) + '\n');
    }

    await chooseMode('spider');
    await test('sp-menu-btn-project').waitFor();
    await save('sdpm-new');
    await chooseMode('p6');
    await test('p6-menu-btn-file').waitFor();
    await save('classic-new');
    await chooseInterface('old');
    await save('classic-old');
    await chooseMode('spider');
    await save('sdpm-old');
  } finally {
    await context.close();
  }
}

try {
  if (lane === 'stages') {
    await Promise.all([
      capture(2040, 946, false, '2040x946'), capture(2040, 946, 'ribbon', '2040x946'),
      capture(390, 833, 'placement-after'), capture(390, 844, 'sdpm-existing-after'),
    ]);
    for (const [width, height, key] of [[2040, 1000, '2040'], [1440, 900, '1440'], [2040, 946, '2040x946']]) {
      await Promise.all([
        capture(width, height - 130, 'placement-after', key),
        capture(width, height + 54, 'sdpm-split-after', key),
        capture(width, height, 'sdpm-existing-after', key),
      ]);
    }
  } else if (lane === 'placement') {
    await Promise.all([
      capture(2040, 1000, 'ribbon'), capture(1440, 900, 'ribbon'),
      capture(2040, 870, 'placement-body'), capture(1440, 770, 'placement-body'),
    ]);
  } else await Promise.all([
    capture(2040, 1000), capture(1440, 900), capture(390, 844),
    capture(2040, 1054, true), capture(1440, 954, true),
  ]);
} finally {
  await browser.close();
}
