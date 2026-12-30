import assert from 'node:assert/strict';
import type { FocusedCase } from './verify-ui-focused.ts';

const strip = 'nav.wf-bar-nav, .wf-bar-row, [data-testid="wf-bar-toggle"]';
const viewports = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const tabs = ['gantt', 'reports'] as const;
const demo = (tab: typeof tabs[number]) => '/demo#p=DEMO-RIV&tab=' + tab + '&mode=spider';

export const verify: FocusedCase = async ({ inspect, privateOverlay }) => {
  let stripNodes = 0;
  for (const viewport of viewports) {
    await inspect(viewport, async ({ page, open, record, shot }) => {
      const id = (key: string) => page.getByTestId(key);
      await page.addInitScript(() => {
        localStorage.setItem('solv.uiMode.v1', 'new');
        localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({
          role: 'spider', welcomeDismissed: true, checklistOpen: false, checklistMinimized: true,
        }));
      });
      for (const tab of tabs) {
        await open(demo(tab));
        await id('switcher-name').filter({ hasText: 'DEMO-RIV' }).waitFor();
        const host = page.locator('[data-testid="ws-host"][data-mode="spider"]');
        await host.waitFor();
        if (tab === 'reports') {
          await id('pack-build').click({ trial: true });
        } else if (viewport.width === 390) {
          await id('phone-gantt').getByText('Mobilise & site setup', { exact: true }).waitFor();
          const bar = await page.locator('[data-testid^=phone-gantt-bar-]').first().boundingBox();
          assert.ok(bar && bar.width > 0);
        } else {
          await id('gt-row-A2').filter({ hasText: 'Mobilise & site setup' }).waitFor();
          const bar = await id('gt-bar-A2').boundingBox();
          assert.ok(bar && bar.width > 12);
        }
        const layout = await host.evaluate(el => {
          if (!el.parentElement) throw new Error('Workspace shell has no parent');
          const siblings = Array.from(el.parentElement.children);
          const rows = siblings.slice(0, siblings.indexOf(el) + 1)
            .filter(child => !['absolute', 'fixed'].includes(getComputedStyle(child).position))
            .map(child => child.getBoundingClientRect()).filter(box => box.height > 0);
          const spacing = rows.slice(1).map((box, index) => box.top - rows[index].bottom);
          return {
            hostTop: el.getBoundingClientRect().top,
            rows: rows.length,
            gap: Math.max(0, ...spacing),
            overlap: Math.max(0, ...spacing.map(value => -value)),
            overflow: document.documentElement.scrollWidth - innerWidth,
          };
        });
        const count = await page.locator(strip).count();
        stripNodes += count;
        record({ tab, stripNodes: count, ...layout });
        await shot(viewport.width + '-' + tab);
        assert.ok(layout.rows >= 2 && layout.gap <= 1 && layout.overlap <= 1 && layout.overflow <= 1,
          'Shell spacing, overlap and document width');
      }
      if (privateOverlay && viewport.width === 1440) {
        // The private workbench is exercised only on the synthetic demo.
        await open(demo('gantt'));
        await id('gt-row-A2').waitFor();
        await id('simple-switch-simple').click();
        await page.getByRole('button', { name: 'Full toolbar', exact: true }).click();
        const tools = page.locator('.smw-native-tools');
        await tools.getByTestId('settings-toggle').click();
        await tools.getByTestId('settings-panel').waitFor();
        assert.equal(await tools.locator(strip).count(), 0);
        assert.equal(await tools.getByTestId('settings-ui-mode-row').count(), 0);
        record({ action: 'private-full-toolbar' });
      }
    });
  }
  assert.equal(stripNodes, 0, 'Planner stage nav, row and toggle must be absent');
};
