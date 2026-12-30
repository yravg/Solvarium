import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';

const executablePath = process.env.ASIDE_EXECUTABLE;
const base = process.env.UI_URL;
assert.ok(executablePath && base, 'Set ASIDE_EXECUTABLE to Aside.app and UI_URL to the local Solvarium instance');
const evidence = process.env.CENTER_EVIDENCE_DIR;
if (evidence) await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ executablePath });
const features = ['F19', 'F214', 'F10', 'F85'];
const mainHash = 'p=DEMO-RIV&tab=gantt&mode=spider';

try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 } });
    page.setDefaultTimeout(10000);
    const id = key => page.getByTestId(key);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const shot = async (name) => {
      if (evidence) await page.screenshot({ path: join(evidence, width + '-' + name + '.png'), animations: 'disabled' });
    };
    const active = async fid => {
      const win = id('ws-win-' + fid);
      await win.waitFor();
      await win.getByTestId('ws-win-fid-' + fid).waitFor();
      assert.equal(await win.getAttribute('data-zone'), 'center');
    };
    const windowMenu = () => id('sp-menu-btn-window').click();
    const choose = async fid => {
      await windowMenu();
      await id('bar-item-w:' + fid).click();
      await active(fid);
    };

    await page.addInitScript(() => localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({
      role: 'spider', welcomeDismissed: true, checklistOpen: false, checklistMinimized: true,
    })));
    await page.goto(new URL('/demo#' + mainHash + '&r=F19', base).href);
    await active('F19');
    await page.waitForURL(/p=DEMO-RIV&v=.+r=F19/);
    for (const fid of features.slice(1)) {
      const link = new URL(page.url());
      const params = new URLSearchParams(link.hash.slice(1));
      params.set('r', fid);
      link.hash = params.toString();
      link.searchParams.set('center-fixture', fid);
      await page.goto(link.href);
      await active(fid);
      await id('ws-center-tab-' + fid).waitFor();
    }
    assert.equal(await id('ws-center-strip').evaluate(el => el.offsetHeight), 37);
    await shot('01-old-strip');
    await id('settings-toggle').click();
    const settings = id('settings-panel');
    if (width === 390) {
      await settings.evaluate(el => Object.assign(el.style, { position: 'fixed', top: '39px', left: '70px', right: 'auto' }));
    }
    await settings.getByTestId('ui-mode-new').click();
    await page.locator('html[data-ui-mode=new]').waitFor({ state: 'attached' });
    if (await settings.isVisible()) await id('settings-toggle').click();
    await active('F85');
    await shot('02-new-cover');
    assert.equal(await id('ws-center-strip').count(), 0);

    for (const fid of features) await choose(fid);
    await choose('F214');
    assert.match(await id('ws-win-F214').innerText(), /Portfolio Projects/);
    await shot('03-window-selected-F214');

    if (width === 1440) {
      await id('sp-menu-btn-window').focus();
      await page.keyboard.press('Enter');
      await id('sp-menu-window').waitFor();
      await page.keyboard.press('Escape');
      assert.equal(await id('sp-menu-btn-window').evaluate(el => el === document.activeElement), true);
      await page.keyboard.press('Control+Alt+3');
      await active('F10');
      await page.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'ws-win-F10');
    }
    const returnToMain = () => width === 390 ? id('phone-tab-gantt').click() : id('wq-vtab-gantt').press('Enter');
    await returnToMain();
    await page.locator('.ws-cover').waitFor({ state: 'detached' });
    if (width === 390) {
      await page.getByTestId('phone-gantt').getByText('Mobilise & site setup', { exact: true }).waitFor();
      assert.ok(await page.locator('[data-testid^=phone-gantt-bar-]').first().isVisible());
    } else {
      assert.match(await id('gt-row-A2').innerText(), /Mobilise & site setup/);
      assert.ok((await id('gt-bar-A2').boundingBox()).width > 12);
    }
    assert.equal(new URLSearchParams(new URL(page.url()).hash.slice(1)).has('r'), false);
    await shot('04-main-view');
    await windowMenu();
    for (const fid of features) await id('bar-item-w:' + fid).waitFor();
    await id('bar-item-w:F214').click();
    await active('F214');
    await page.waitForURL(/r=F214(?:&|$)/);
    await page.reload();
    await active('F214');
    assert.equal(await id('ws-center-strip').count(), 0);
    assert.equal(await page.locator('html').getAttribute('data-ui-mode'), 'new');
    await shot('05-reloaded-F214');
    await returnToMain();
    await page.locator('.ws-cover').waitFor({ state: 'detached' });
    await page.reload();
    assert.equal(await page.locator('.ws-cover').count(), 0);
    await choose('F214');
    if (width === 1440) {
      await id('ws-fav-star-F214').click();
      await id('ws-fav-F214').waitFor();
      await id('ws-float-F214').click();
      await id('ws-min-F214').click();
      await id('ws-restore-F214').waitFor();
      await windowMenu();
      await id('bar-item-w:F85').click();
      await id('ws-win-F85').waitFor();
      await id('ws-tab-F214').click();
      await id('ws-min-F214').click();
      await id('ws-restore-F214').click();
      await id('ws-dock-F214').click();
      await id('ws-dockto-F214-bottom').click();
      await id('ws-dock-bottom').getByTestId('ws-win-F214').waitFor();
      await id('ws-tab-F10').click();
      await id('ws-dock-bottom').getByTestId('ws-win-F10').waitFor();
      await id('ws-fav-F214').click();
      await id('ws-dock-left').getByTestId('ws-win-F214').waitFor();
      await page.goto(new URL('/demo#p=DEMO-RIV&tab=gantt&mode=p6&r=F19', base).href);
      await active('F19');
      await id('ws-center-strip').waitFor();
      await page.goto(new URL('/demo#p=DEMO-RIV&tab=gantt&mode=solvarium&r=F19', base).href);
      await active('F19');
      await id('ws-center-strip').waitFor();
      await page.goto(new URL('/demo#' + mainHash + '&r=F19', base).href);
      await active('F19');
      await id('settings-toggle').click();
      await settings.getByTestId('ui-mode-old').click();
      await id('ws-center-tab-F19').waitFor();
      await page.reload();
      assert.equal(await page.locator('html').getAttribute('data-ui-mode'), 'old');
      await id('ws-center-tab-F19').waitFor();
    }
    assert.deepEqual(errors, []);
    console.log(`PASS ${width}px: window menu, F-numbers, Main view, saved mode, and r= restoration`);
    await page.close();
  }
} finally {
  await browser.close();
}
