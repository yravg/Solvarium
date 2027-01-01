import assert from 'node:assert/strict';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { setUiModeInSettings } from './settings-ui-mode.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE_URL = process.env.SOLV_URL || '';
const DESKTOP = process.env.SOLV_OPTION_E_WIDE ? { width: 2040, height: 1000 } : { width: 1440, height: 900 };
const EVIDENCE = process.env.SOLV_OPTION_E_EVIDENCE;
const DEMO = 'demo#p=DEMO-RIV&v=Update+1&tab=gantt';

async function startPreview() {
  const port = 4390 + Math.floor(Math.random() * 180);
  const proc = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return { url, close: () => proc.kill('SIGTERM') };
    } catch { /* wait */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  proc.kill('SIGTERM');
  throw new Error('vite preview did not start in time');
}

async function dismissWelcome(page) {
  await page.evaluate(() => {
    try {
      localStorage.setItem(
        'solv.plannerOnboarding.v1',
        JSON.stringify({ role: 'p6', welcomeDone: true, welcomeSeen: true, welcomeDismissed: true, dismissed: true, checklistOpen: false }),
      );
    } catch { /* ignore */ }
  });
  const closeBtn = page.locator('[data-testid="planner-welcome-dismiss"], .po-welcome-backdrop button').last();
  if (await closeBtn.isVisible().catch(() => false)) {
    await closeBtn.click().catch(() => {});
    await page.waitForTimeout(150);
  }
}

async function run() {
  const srv = BASE_URL ? { url: BASE_URL, close: () => {} } : await startPreview();
  const browser = await chromium.launch({ headless: true, executablePath: process.env.ASIDE_EXECUTABLE || process.env.SOLV_ASIDE_EXECUTABLE });
  try {
    const ctx = await browser.newContext({ viewport: DESKTOP });
    const page = await ctx.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/favicon|401|net::ERR_/.test(m.text())) errors.push('console: ' + m.text());
    });

    await page.goto(new URL('/' + DEMO, srv.url).href, { waitUntil: 'domcontentloaded' });
    await dismissWelcome(page);
    await page.goto(new URL('/' + DEMO, srv.url).href, { waitUntil: 'networkidle' });
    const fullBtn = page.locator('[data-testid="simple-exit"], [data-testid="simple-switch-full"]');
    if ((await fullBtn.count()) && !(await page.locator('.gtop').count())) {
      await fullBtn.first().click();
      await page.waitForTimeout(300);
    }
    await page.waitForSelector('.gtop', { timeout: 15000 });

    assert.equal(await page.locator('[data-testid="option-e-nav"]').count(), 0, 'Old UI keeps Option E hidden by default');
    assert.ok((await page.locator('[data-testid^="hdr-group-"]').count()) >= 6, 'Old UI keeps original group tabs intact');

    await setUiModeInSettings(page, 'new');
    await page.waitForSelector('[data-testid="option-e-nav"]', { timeout: 5000 });
    assert.equal(await page.evaluate(() => localStorage.getItem('solv.uiMode.v1')), 'new', 'New UI mode persisted');

    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="option-e-nav"]', { timeout: 15000 });
    const toolbar = page.getByTestId('oe-toolbar');
    const tab = (id) => page.getByTestId(`oe-menu-${id}`);
    for (const viewport of [{ width: 2040, height: 1000 }, { width: 1024, height: 768 }]) {
      await page.setViewportSize(viewport);
      await tab('resources').click();
      await toolbar.getByRole('button', { name: 'Resources Dictionary', exact: true }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width);
      await tab('schedule').click();
    }
    await page.setViewportSize(DESKTOP);
    await page.locator('[data-testid^="gt-row-"]').first().waitFor();
    await page.locator('[data-testid^="gt-bar-"]:visible').first().waitFor();
    await tab('view').click();
    await toolbar.getByRole('button', { name: 'Hide title bar', exact: true }).click();
    const restore = page.getByTestId('oe-show-title-bar');
    await restore.waitFor();
    await page.reload({ waitUntil: 'networkidle' });
    await restore.click();
    await page.locator('.gt-row').first().waitFor();
    assert.equal(await restore.isVisible(), false);
    await tab('view').click();
    await toolbar.getByRole('button', { name: 'Hide title bar', exact: true }).click();
    await page.getByTestId('oe-search-btn').click();
    await page.getByTestId('wq-palette-input').fill('title bar');
    await page.getByTestId('wq-pal-row-fold-header').click();
    await page.locator('.gt-row').first().waitFor();
    await tab('schedule').focus();
    await page.keyboard.press('Alt+s');
    await page.getByTestId('oe-dropdown-schedule').waitFor();
    await page.keyboard.press('ArrowRight');
    await page.getByTestId('oe-dropdown-resources').waitFor();
    await page.keyboard.press('Escape');
    await page.getByTestId('oe-dropdown-resources').waitFor({ state: 'hidden' });
    assert.equal(await toolbar.getAttribute('data-active-menu'), 'resources');
    await page.keyboard.press('Alt');
    await page.getByTestId('keytips').waitFor();
    assert.equal(await page.getByTestId('keytips').getAttribute('data-stage'), 'cmds');
    await page.keyboard.press('Escape');
    await tab('schedule').click();

    const scale = await page.evaluate(() => {
      const mbar = document.querySelector('[data-testid="oe-menubar"]');
      const mbtn = document.querySelector('[data-testid="oe-menu-file"]');
      const tbar = document.querySelector('[data-testid="oe-toolbar"]');
      const tbtn = document.querySelector('[data-testid="oe-tb-tb-schedule"]');
      const gtRow = document.querySelector('.gt-row');
      const workspace = document.querySelector('[data-testid="ws-host"]');
      const rRow = gtRow?.getBoundingClientRect();
      const rM = mbar?.getBoundingClientRect();
      const rT = tbar?.getBoundingClientRect();
      const rW = workspace?.getBoundingClientRect();
      return {
        mbarH: rM ? Math.round(rM.height) : 0,
        mbtnH: mbtn ? Math.round(mbtn.getBoundingClientRect().height) : 0,
        mbtnFont: mbtn ? getComputedStyle(mbtn).fontSize : '',
        tbtnH: tbtn ? Math.round(tbtn.getBoundingClientRect().height) : 0,
        tbtnFont: tbtn ? getComputedStyle(tbtn).fontSize : '',
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
        overlapRowMbar: rRow && rM ? rRow.bottom - rM.top > 1 : false,
        overlapMbarTbar: rM && rT ? rM.bottom - rT.top > 1 : false,
        overlapTbarWorkspace: rT && rW ? rT.bottom - rW.top > 1 : false,
      };
    });
    assert.ok(scale.mbarH >= 28 && scale.mbarH <= 32, `Menubar at true app scale ~30px (got ${scale.mbarH}px)`);
    assert.equal(scale.mbtnH, 26, `Menubar button height 26px (got ${scale.mbtnH}px)`);
    assert.equal(scale.mbtnFont, '12px', `Menubar font 12px (got ${scale.mbtnFont})`);
    assert.equal(scale.tbtnH, 24, `Compact toolbar button height 24px (got ${scale.tbtnH}px)`);
    assert.equal(scale.tbtnFont, '12px', `Toolbar font 12px (got ${scale.tbtnFont})`);
    assert.ok(scale.overflowX <= 2, `0 horizontal overflow at 1440x900 (delta=${scale.overflowX}px)`);
    assert.equal(scale.overlapRowMbar, false, '0 overlap between title row and menubar');
    assert.equal(scale.overlapMbarTbar, false, '0 overlap between menubar and toolbar');
    assert.equal(scale.overlapTbarWorkspace, false, '0 overlap between toolbar and workspace');

    const expectedMenuIds = ['file', 'edit', 'view', 'project', 'schedule', 'resources', 'analysis', 'reports', 'tools', 'help'];
    const fullRibbonActions = {
      file: ['rb-file-versions', 'F05'],
      edit: ['rb-cmd-select-all', null],
      view: ['rb-f-F03', 'F03'],
      project: ['rb-f-F182', 'F182'],
      schedule: ['rb-m-calc', null],
      resources: ['rb-resource-F17', 'F17'],
      analysis: ['rb-f-F66', 'F66'],
      reports: ['rb-f-F47', 'F47'],
      tools: ['rb-f-F183', 'F183'],
      help: ['rb-new-all', 'F102'],
    };
    const renderedIds = await page.$$eval('[data-testid^="oe-menu-"]', (els) => els.map((e) => e.getAttribute('data-menu-id')));
    assert.deepEqual(renderedIds, expectedMenuIds, 'All 10 classic menus rendered in exact order');

    const inventories = new Set();
    for (const id of expectedMenuIds) {
      const activeView = page.url();
      await page.click(`[data-testid="oe-menu-${id}"]`);
      const drop = page.locator(`[data-testid="oe-dropdown-${id}"]`);
      assert.equal(await drop.isVisible(), false, `${id} label switches the toolbar with the dropdown closed`);
      assert.equal(await page.getByTestId('oe-toolbar').getAttribute('data-active-menu'), id);
      const counts = { file: [3, 3], edit: [2, 4], view: [5, 2], project: [3, 2], schedule: [4, 2], resources: [3, 3], analysis: [3, 3], reports: [3, 3], tools: [3, 3], help: [4, 2] };
      const groups = toolbar.locator(`[data-testid^="oe-tb-group-${id}-"]`);
      assert.deepEqual(await groups.evaluateAll(els => els.map(el => el.querySelectorAll('button:not([data-testid="oe-tb-tb-customize"]):not([data-testid="oe-tb-add-shortcut"])').length)), counts[id]);
      assert.equal(await groups.last().getByTestId('oe-tb-tb-customize').count(), 1);
      const compact = await groups.evaluateAll(els => els.map(group => {
        const label = group.querySelector('.oe-tbar-glbl').getBoundingClientRect();
        const icons = group.querySelector('.oe-tbar-gbtns').getBoundingClientRect();
        return {
          caption: Math.round(label.top), icons: Math.round(icons.top), bottom: Math.round(icons.bottom),
          targets: Array.from(group.querySelectorAll('button'), button => {
            const rect = button.getBoundingClientRect();
            return rect.width >= 24 && rect.height >= 24;
          }),
        };
      }));
      assert.equal(compact[0].caption, compact[1].caption);
      assert.equal(compact[0].icons, compact[1].icons);
      assert.ok(compact.every(group => group.caption >= group.bottom && group.targets.every(Boolean)));
      assert.equal(await page.locator('[data-testid="oe-tb-group-toolbar"]').count(), 0, `${id} drops the shared Toolbar group`);
      assert.equal(await page.locator('[data-testid="oe-tb-group-shortcuts"]').count(), 0, `${id} adds no separate shortcut group`);
      const addBtn = groups.last().getByTestId('oe-tb-add-shortcut');
      assert.equal(await addBtn.count(), 1, `${id} + shortcut button joins the existing last group`);
      const addBox = await addBtn.boundingBox();
      assert.ok(addBox && addBox.width >= 24 && addBox.height >= 24, `${id} + shortcut target is at least 24x24`);
      const band = page.locator('.oe-ribbon-band');
      const contextual = await toolbar.boundingBox();
      const fullRibbon = band.getByTestId('ribbon');
      const full = await fullRibbon.boundingBox();
      assert.ok(full && contextual.x < full.x && Math.abs(full.y - contextual.y) <= 1);
      const commandIds = await fullRibbon.locator('.rb-cmd[data-testid]').evaluateAll(els => els.map(el => el.dataset.testid));
      assert.ok(commandIds.includes(fullRibbonActions[id][0]), `${id} includes its representative full ribbon command`);
      assert.equal(commandIds.includes('bar-tb-calc-cpm'), id === 'schedule', `${id} avoids the Schedule calculation fallback`);
      inventories.add(commandIds.slice().sort().join(','));
      assert.equal(await page.locator('.gtop [data-testid^="hdr-group-"]').count(), 0);
      assert.equal(await page.getByTestId('oe-menubar').getByTestId('workspace-controls').count(), 1);
      if (EVIDENCE) await page.getByTestId('option-e-nav').screenshot({ path: path.join(EVIDENCE, `strip-${DESKTOP.width}-${id}.png`), animations: 'disabled' });
      await page.getByTestId(`oe-open-${id}`).click();
      await drop.waitFor({ state: 'visible', timeout: 3000 });
      const info = await drop.evaluate((el) => {
        const items = [...el.querySelectorAll('[role="menuitem"]')];
        const hasMore = items.some((b) => /^\s*more\b/i.test(b.textContent || ''));
        return { count: items.length, hasMore };
      });
      assert.ok(info.count >= 8, `Menu "${id}" opens with >= 8 items (got ${info.count})`);
      assert.equal(info.hasMore, false, `Menu "${id}" has no vague "More" bucket`);
      await page.keyboard.press('Escape');
      await drop.waitFor({ state: 'hidden', timeout: 3000 });
      assert.equal(page.url(), activeView, `${id} toolbar and dropdown leave the active view unchanged`);
    }
    assert.equal(inventories.size, 10, 'All ten full ribbon inventories differ');
    await tab('schedule').click();
    if (EVIDENCE) await page.screenshot({ path: path.join(EVIDENCE, `desktop-${DESKTOP.width}.png`), animations: 'disabled' });

    await page.click('[data-testid="oe-open-project"]');
    await page.click('[data-testid="oe-item-f-F209"]');
    await page.waitForSelector('[data-testid^="ws-win-fid-"]', { timeout: 6000 });
    const f209Title = await page.evaluate(() => ({
      fids: [...document.querySelectorAll('[data-testid^="ws-win-fid-"], [data-testid^="ws-tab-fid-"]')].map((e) => e.textContent?.trim()),
      docTitle: document.title,
    }));
    assert.ok(f209Title.fids.includes('F209'), `F209 shown in window title (got ${f209Title.fids.join(', ')})`);

    await page.click('[data-testid="oe-menu-schedule"]');
    await page.click('[data-testid="oe-tb-tb-progress"]');
    await page.waitForTimeout(300);
    const hasF218 = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid^="ws-win-fid-"], [data-testid^="ws-tab-fid-"]')].some((e) => e.textContent?.trim() === 'F218'),
    );
    assert.equal(hasF218, true, 'Update Progress toolbar button opens F218 with F218 in window title');

    await page.click('[data-testid="oe-menu-analysis"]');
    await page.click('[data-testid="oe-tb-tb-dcma"]');
    await page.waitForTimeout(300);
    const hasF85 = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid^="ws-win-fid-"], [data-testid^="ws-tab-fid-"]')].some((e) => e.textContent?.trim() === 'F85'),
    );
    assert.equal(hasF85, true, 'DCMA Check toolbar button opens F85 with F85 in window title');

    await page.click('[data-testid="oe-menu-reports"]');
    await page.click('[data-testid="oe-tb-tb-recent-exports"]');
    await page.waitForSelector('[data-testid="oe-recent-exports-pop"]', { timeout: 3000 });
    const popTop = await page.evaluate(() => Math.round(document.querySelector('[data-testid="oe-recent-exports-pop"]').getBoundingClientRect().top));
    assert.ok(popTop < 350, `Recent Exports popover opens above the fold (top=${popTop}px)`);
    const customizeBox = await page.getByTestId('oe-tb-tb-customize').boundingBox();
    assert.ok(customizeBox.y + customizeBox.height <= popTop);
    await page.keyboard.press('Escape');
    await page.getByTestId('oe-recent-exports-pop').waitFor({ state: 'hidden' });

    await page.click('[data-testid="oe-tb-tb-customize"]');
    await page.waitForSelector('[data-testid="oe-customize-modal"]', { timeout: 3000 });
    await page.getByTestId('oe-cust-btn-tb:recent-exports').uncheck();
    await page.fill('[data-testid="oe-cust-search"]', 'F66');
    await page.click('[data-testid="oe-cust-pin-F66"]');
    await page.click('[data-testid="oe-customize-done"]');
    await page.waitForSelector('[data-testid="oe-tb-tb-pin-F66"]', { timeout: 3000 });
    assert.equal(await page.getByTestId('oe-tb-tb-recent-exports').count(), 0);
    await tab('file').click();
    await page.getByTestId('oe-tb-tb-recent-exports').waitFor();
    assert.equal(await page.locator('[data-testid="oe-tb-tb-pin-F66"]').count(), 0, 'a menu shortcut stays on its own menu');
    await page.reload({ waitUntil: 'networkidle' });
    await tab('reports').click();
    assert.equal(await page.getByTestId('oe-tb-tb-recent-exports').count(), 0);
    await page.getByTestId('oe-tb-tb-pin-F66').waitFor();
    await page.click('[data-testid="oe-tb-tb-customize"]');
    await page.click('[data-testid="oe-customize-reset"]');
    await page.click('[data-testid="oe-customize-done"]');
    assert.equal(await page.locator('[data-testid="oe-tb-tb-pin-F66"]').count(), 0, 'Reset Defaults removes the menu shortcut F66');

    await page.click('[data-testid="oe-tb-add-shortcut"]');
    await page.waitForSelector('[data-testid="oe-shortcut-pop"]', { timeout: 3000 });
    await page.fill('[data-testid="oe-shortcut-search"]', 'F66');
    await page.click('[data-testid="oe-shortcut-pick-F66"]');
    await page.waitForSelector('[data-testid="oe-toolbar"] [data-testid="oe-tb-tb-pin-F66"]', { timeout: 3000 });
    await page.getByTestId('oe-shortcut-done').click();
    await page.getByTestId('oe-shortcut-pop').waitFor({ state: 'hidden' });
    await tab('file').click();
    assert.equal(await page.locator('[data-testid="oe-tb-tb-pin-F66"]').count(), 0, '+ adds a shortcut to the selected menu only');
    await page.reload({ waitUntil: 'networkidle' });
    await tab('reports').click();
    await page.getByTestId('oe-tb-tb-pin-F66').waitFor();
    await page.click('[data-testid="oe-tb-add-shortcut"]');
    await page.waitForSelector('[data-testid="oe-shortcut-pop"]', { timeout: 3000 });
    assert.equal(await page.getByTestId('oe-shortcut-pick-F66').isChecked(), true, 'the + picker shows the saved shortcut checked');
    await page.getByTestId('oe-shortcut-pick-F66').click();
    await page.getByTestId('oe-shortcut-done').click();
    await page.getByTestId('oe-shortcut-pop').waitFor({ state: 'hidden' });
    assert.equal(await page.locator('[data-testid="oe-tb-tb-pin-F66"]').count(), 0, 'unchecking in the + picker removes the shortcut');

    for (const [id, [command, fid]] of Object.entries(fullRibbonActions)) {
      await page.goto(new URL('/' + DEMO, srv.url).href, { waitUntil: 'networkidle' });
      await tab(id).click();
      await page.getByTestId('ribbon').getByTestId(command).click();
      if (fid) {
        await page.locator('[data-testid^="ws-win-fid-"], [data-testid^="ws-tab-fid-"]').getByText(fid, { exact: true }).first().waitFor();
      } else if (id === 'edit') {
        await page.getByText(/^[1-9]\d* selected$/i).first().waitFor();
      } else {
        await page.getByTestId('rb-menu-m:calc').waitFor();
        await page.keyboard.press('Escape');
        await page.getByTestId('rb-menu-m:calc').waitFor({ state: 'hidden' });
      }
    }

    for (const mode of ['p6', 'spider']) {
      await page.getByTestId('hdr-mode').click();
      await page.getByTestId(`mode-${mode}`).click();
      await page.getByTestId('oe-open-file').waitFor({ state: 'hidden' });
      assert.equal(await page.locator('[data-active-menu]').count(), 0);
      if (mode === 'spider') {
        const toggle = page.getByTestId('sdpm-toolbar-toggle');
        await toggle.click();
        await page.getByTestId('oe-open-file').waitFor();
        await page.reload({ waitUntil: 'networkidle' });
        await page.getByTestId('oe-open-file').waitFor();
        await toggle.click();
        await page.getByTestId('sp-menu-btn-project').waitFor();
        await page.getByTestId('oe-open-file').waitFor({ state: 'hidden' });
      }
      await page.getByTestId('hdr-mode').click();
      await page.getByTestId('mode-solvarium').click();
      await page.getByTestId('oe-open-file').waitFor();
      assert.equal(await toolbar.getAttribute('data-active-menu'), 'schedule');
    }

    await setUiModeInSettings(page, 'old');
    await page.waitForTimeout(200);
    assert.equal(await page.locator('[data-testid="option-e-nav"]').count(), 0, 'Toggling back to Old UI hides Option E cleanly');
    assert.ok((await page.locator('[data-testid^="hdr-group-"]').count()) >= 6, 'Old UI group tabs restored cleanly');
    await page.getByTestId('rb-collapse').click();
    await page.getByTestId('ribbon').waitFor({ state: 'hidden' });
    await page.getByTestId('hdr-group-schedule').click();
    const peek = page.getByTestId('ribbon');
    await peek.waitFor();
    await peek.getByTestId('rb-m-calc').click();
    await page.getByTestId('rb-menu-m:calc').waitFor();
    assert.ok(await peek.isVisible(), 'A ribbon submenu leaves peek open');
    await page.keyboard.press('Escape');
    await peek.waitFor({ state: 'hidden' });
    await page.getByTestId('hdr-group-schedule').click();
    await peek.getByTestId('rb-f-F03').focus();
    await page.keyboard.press('Enter');
    await peek.waitFor({ state: 'hidden' });
    assert.equal(errors.length, 0, '0 desktop errors: ' + errors.join('; '));
    await ctx.close();

    const mctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mpage = await mctx.newPage();
    mpage.setDefaultTimeout(12000);
    const merrors = [];
    mpage.on('pageerror', (e) => merrors.push('pageerror: ' + e.message));
    mpage.on('console', (m) => {
      if (m.type() === 'error' && !/favicon|401|net::ERR_/.test(m.text())) merrors.push('console: ' + m.text());
    });
    await mpage.addInitScript(() => {
      localStorage.setItem('solv.uiMode.v1', 'new');
      localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ role: 'p6', welcomeDone: true, welcomeDismissed: true, checklistOpen: false }));
    });
    await mpage.goto(new URL('/' + DEMO, srv.url).href, { waitUntil: 'networkidle' });
    await mpage.waitForSelector('[data-testid="oe-mob-bar"]', { timeout: 15000 });

    assert.equal(await mpage.getByTestId('oe-open-file').count(), 0, 'desktop split controls are absent from the phone');
    await mpage.locator('[data-testid^="phone-gantt-bar-"]:visible').first().waitFor();

    const mobGeom = await mpage.evaluate(() => {
      const mbar = document.querySelector('[data-testid="oe-menubar"]');
      const tbar = document.querySelector('[data-testid="oe-toolbar"]');
      const mobBar = document.querySelector('[data-testid="oe-mob-bar"]');
      const gtRow = document.querySelector('.gt-row');
      const phTabs = document.querySelector('[data-testid="phone-tabs"]');
      const rRow = gtRow?.getBoundingClientRect();
      const rMob = mobBar?.getBoundingClientRect();
      const rTabs = phTabs?.getBoundingClientRect();
      return {
        desktopMbarHidden: mbar ? getComputedStyle(mbar).display === 'none' : true,
        desktopTbarHidden: tbar ? getComputedStyle(tbar).display === 'none' : true,
        mobBarVisible: !!(rMob && rMob.height > 20 && rMob.width <= window.innerWidth + 1),
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
        overlapRowMob: rRow && rMob ? rRow.bottom - rMob.top > 1 : false,
        overlapMobTabs: rMob && rTabs ? rMob.bottom > rTabs.top : false,
      };
    });
    assert.equal(mobGeom.desktopMbarHidden, true, 'Desktop menubar hidden at 390x844');
    assert.equal(mobGeom.desktopTbarHidden, true, 'Desktop toolbar hidden at 390x844');
    assert.equal(mobGeom.mobBarVisible, true, 'Mobile labelled quick bar visible at 390x844');
    assert.ok(mobGeom.overflowX <= 2, `0 horizontal overflow at 390x844 (delta=${mobGeom.overflowX}px)`);
    assert.equal(mobGeom.overlapRowMob, false, '0 overlap between mobile header row and Option E quick bar');
    assert.equal(mobGeom.overlapMobTabs, false, '0 overlap between Option E quick bar and bottom tabs');

    await mpage.click('[data-testid="oe-mob-menu-btn"]');
    await mpage.waitForSelector('[data-testid="oe-mob-drawer"]', { timeout: 4000 });
    const mobAccCount = await mpage.locator('[data-testid^="oe-mob-acc-btn-"]').count();
    assert.equal(mobAccCount, 10, 'Mobile drawer contains all 10 classic menu accordions');
    await mpage.fill('[data-testid="oe-mob-search"]', 'F209');
    await mpage.click('[data-testid="oe-mob-item-f-F209"]');
    await mpage.locator('[data-testid^="ws-win-fid-"], [data-testid^="ws-tab-fid-"]').filter({ hasText: /^F209$/ }).first().waitFor({ state: 'attached' });
    if (EVIDENCE) await mpage.screenshot({ path: path.join(EVIDENCE, 'phone-390.png'), animations: 'disabled' });
    assert.equal(await mpage.locator('[data-testid="oe-mob-drawer"]').count(), 0, 'Mobile drawer closes after picking F209');
    assert.equal(merrors.length, 0, '0 mobile errors: ' + merrors.join('; '));
    await mctx.close();

    console.log(
      `PASS test-nav-option-e-ui: ${DESKTOP.width}x${DESKTOP.height} (mbar=${scale.mbarH}px, btn=${scale.mbtnH}px/${scale.mbtnFont}, overflow=${scale.overflowX}px, 10/10 menus, F209/F218/F85/RecentExports/Customize, Classic/SDPM) & 390x844 (overflow=${mobGeom.overflowX}px, 10/10 drawer menus, 0 errors)`,
    );
  } finally {
    await browser.close();
    srv.close();
  }
}

run().catch((err) => {
  console.error('FAIL test-nav-option-e-ui:', err);
  process.exit(1);
});
