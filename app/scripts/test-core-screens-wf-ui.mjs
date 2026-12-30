import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { openGeneralSettings, openQuickSettings, setUiModeInSettings } from './settings-ui-mode.mjs';

const base = process.env.UI_URL || process.env.SOLV_URL;
const executablePath = process.env.ASIDE_EXECUTABLE;
const evidence = process.env.SHELL_EVIDENCE_DIR;
const before = process.argv.includes('--before');
const beforeSettings = before || process.argv.includes('--before-settings');
assert.ok(base && executablePath?.endsWith('/Aside.app/Contents/MacOS/Aside'),
  'Set UI_URL to a disposable Solvarium preview and ASIDE_EXECUTABLE to Aside.app');
if (evidence) await mkdir(evidence, { recursive: true });

const browser = await chromium.launch({ executablePath });
const viewports = [{ width: 2040, height: 945 }, { width: 1440, height: 900 }, { width: 390, height: 844 }];
const workflow = 'nav.wf-bar-nav, .wf-bar-row, [data-testid="wf-bar-toggle"]';

try {
  for (const viewport of viewports) {
    const page = await browser.newPage({ viewport });
    const id = key => page.getByTestId(key);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const shot = async name => {
      if (evidence) await page.screenshot({ path: join(evidence, `${viewport.width}-${name}.png`), animations: 'disabled' });
    };
    await page.addInitScript(() => {
      localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({
        role: 'spider', welcomeDismissed: true, checklistOpen: false, checklistMinimized: true,
      }));
      if (!localStorage.getItem('solv.uiMode.v1')) localStorage.setItem('solv.uiMode.v1', 'new');
    });

    for (const tab of ['gantt', 'reports']) {
      await page.goto(new URL(`/demo#p=DEMO-RIV&tab=${tab}&mode=spider`, base).href);
      await page.locator('html[data-ui-mode=new]').waitFor({ state: 'attached' });
      await id('switcher-name').filter({ hasText: 'DEMO-RIV' }).waitFor();
      const host = id('ws-host');
      await host.waitFor();
      assert.equal(await host.getAttribute('data-mode'), 'spider');
      if (tab === 'reports') {
        await id('pack-build').waitFor();
        assert.match(await id('pack-build').innerText(), /^Export ZIP \(0\)$/);
        await id('studio-template-search').waitFor();
      } else if (viewport.width === 390) {
        await id('phone-gantt').getByText('Mobilise & site setup', { exact: true }).waitFor();
        assert.ok((await page.locator('[data-testid^=phone-gantt-bar-]').first().boundingBox()).width > 0);
      } else {
        await id('gt-row-A2').filter({ hasText: 'Mobilise & site setup' }).waitFor();
        await id('gt-bar-A2').waitFor();
        assert.match(await id('gt-row-A2').innerText(), /Mobilise & site setup/);
        assert.ok((await id('gt-bar-A2').boundingBox()).width > 12);
      }

      if (viewport.width === 1440) {
        const help = id('hdr-help-cluster');
        await help.waitFor();
        const width = (await help.boundingBox()).width;
        assert.ok(width > 0 && width < 150, `Compact Help cluster < 150 px (got ${width}px)`);
      }

      const layout = await host.evaluate(el => {
        const segments = [];
        for (const child of el.parentElement.children) {
          const style = getComputedStyle(child);
          const box = child.getBoundingClientRect();
          if (box.height && style.position !== 'absolute' && style.position !== 'fixed') {
            segments.push({ name: child.getAttribute('data-testid') || child.className, top: box.top, bottom: box.bottom });
          }
          if (child === el) break;
        }
        const gaps = segments.slice(1).map((segment, i) => segment.top - segments[i].bottom);
        return { hostTop: el.getBoundingClientRect().top, maxGap: Math.max(0, ...gaps), segments };
      });
      console.log(`${viewport.width} ${tab} ${JSON.stringify(layout)}`);
      await shot(tab);
      assert.ok(layout.segments.length >= 2, 'Header and workspace both participate in shell layout');
      assert.ok(layout.maxGap <= 1, 'Header and working view meet without a blank row');
      assert.equal(await page.locator(workflow).count(), before ? 3 : 0, 'Planner stage nav, row and toggle');
    }

    const quick = await openQuickSettings(page);
    await shot('quick-settings');
    assert.equal(await quick.locator('.ui-sw-menu-row, [data-testid="settings-ui-mode-row"]').count(), beforeSettings ? 1 : 0);
    if (beforeSettings) {
      assert.equal(await quick.getByTestId('ui-mode-new').getAttribute('aria-pressed'), 'true');
      assert.deepEqual(errors, []);
      await page.context().close();
      continue;
    }
    assert.equal(await quick.getByTestId('ui-mode-toggle').count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem('solv.uiMode.v1')), 'new');
    const full = await openGeneralSettings(page);
    assert.equal(await full.getByTestId('ui-mode-new').getAttribute('aria-pressed'), 'true');
    await shot('full-settings');
    await full.getByTestId('ui-mode-old').click();
    await page.locator('html[data-ui-mode=old]').waitFor({ state: 'attached' });
    await full.getByTestId('settings-back').click();
    await id('pack-build').waitFor();
    await page.reload();
    await id('pack-build').waitFor();
    assert.equal(await page.locator('html').getAttribute('data-ui-mode'), 'old');
    await setUiModeInSettings(page, 'new');
    await id('pack-build').waitFor();

    for (const mode of ['solvarium', 'p6', 'spider']) {
      if (viewport.width === 390) {
        await page.goto(new URL(`/demo?shell-mode=${mode}#p=DEMO-RIV&tab=gantt&mode=${mode}`, base).href);
      } else {
        await id('hdr-mode').click();
        await id(`mode-${mode}`).click();
      }
      const host = page.locator(`[data-testid="ws-host"][data-mode="${mode}"]`);
      await host.waitFor();
      if (mode === 'p6') assert.equal(await host.getAttribute('data-p6-chrome'), 'classic');
      assert.equal(await page.locator('html').getAttribute('data-ui-mode'), 'new');
      assert.equal(await page.locator(workflow).count(), 0);
    }
    await page.reload();
    await page.locator('[data-testid="ws-host"][data-mode="spider"]').waitFor();
    assert.equal(await page.locator('html').getAttribute('data-ui-mode'), 'new');

    if (viewport.width === 1440) {
      await page.route('**/api/feedback', route => route.fulfill({ status: 503, json: {} }));
      await id('fb-button').click();
      await id('fb-panel').waitFor();
      await id('fb-text').fill('Disposable shell regression feedback');
      await id('fb-send').click();
      await id('fb-local').waitFor();
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('airl.ws.feedback.local.v1') || '[]'));
      assert.ok(saved.length >= 1, 'Feedback is still saved locally for F204');
    }
    assert.deepEqual(errors, []);
    await page.context().close();
  }
  console.log('PASS test-core-screens-wf-ui');
} finally {
  await browser.close();
}
