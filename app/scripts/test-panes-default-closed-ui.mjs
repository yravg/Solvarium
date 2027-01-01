import { openDemoFromSwitcher } from './lib/open-demo.ts';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.SHOT_DIR || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => {
  try {
    if (!localStorage.getItem('schedmate.onboarding.local')) {
      localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false }));
    }
  } catch { /* ignore */ }
});
const pg = await ctx.newPage();
await pg.route('**/api/**', r => r.abort());
const pageErrors = [];
const consoleErrors = [];
pg.on('pageerror', e => pageErrors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to fetch|net::/i.test(m.text())) consoleErrors.push(m.text()); });

const paneState = () => pg.evaluate(() => {
  const nav = document.querySelector('[data-testid="nav-panel"]');
  const insp = document.querySelector('[data-testid="insp-panel"]');
  const rail = document.querySelector('[data-testid="ws-rail"]');
  const icons = document.querySelector('.ws-insp-icons');
  const center = document.querySelector('.ws-center');
  const navRect = nav ? nav.getBoundingClientRect() : null;
  const inspRect = insp ? insp.getBoundingClientRect() : null;
  const centerRect = center ? center.getBoundingClientRect() : null;
  return {
    navOpen: !!nav && nav.offsetWidth > 0,
    navPinned: nav ? nav.getAttribute('data-pinned') === '1' : false,
    navOver: !!nav && nav.classList.contains('over'),
    navPos: nav ? getComputedStyle(nav).position : null,
    inspOpen: !!insp && !insp.classList.contains('ws-insp-closed') && !!insp.querySelector('.ws-insp-pane'),
    railVisible: !!rail && rail.getBoundingClientRect().width > 0,
    iconsVisible: !!icons && icons.getBoundingClientRect().width > 0,
    centerW: centerRect ? Math.round(centerRect.width) : 0,
    centerLeft: centerRect ? Math.round(centerRect.left) : 0,
    centerRight: centerRect ? Math.round(centerRect.right) : 0,
    navRight: navRect ? Math.round(navRect.right) : 0,
    inspLeft: inspRect ? Math.round(inspRect.left) : 0,
    overflow: document.documentElement.scrollWidth > window.innerWidth,
  };
});

try {
  await pg.goto(BASE, { waitUntil: 'domcontentloaded' });
  await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  await openDemoFromSwitcher(pg, 'DEMO-RIV');
  await pg.waitForTimeout(400);

  const stHome = await paneState();
  ok(!stHome.navOpen && !stHome.inspOpen, 'fresh load (Home): left Navigator and right Inspector start closed');
  ok(stHome.railVisible && stHome.iconsVisible, 'fresh load (Home): slim Left Rail and Right Icon Strip are visible');
  ok(!stHome.overflow, 'fresh load (Home): zero horizontal overflow');

  await openTab(pg, 'Gantt');
  await pg.waitForSelector(T('gantt-scroll'), { timeout: 15000 });
  await pg.waitForTimeout(300);

  const stStd = await paneState();
  ok(!stStd.navOpen && !stStd.inspOpen, 'fresh load (Standard Gantt): both side panes closed');
  ok(stStd.railVisible && stStd.iconsVisible, 'fresh load (Standard Gantt): Left Rail and Right Icon Strip visible');
  ok(!stStd.overflow, 'fresh load (Standard Gantt): zero horizontal overflow');

  await pg.click(T('hdr-mode'));
  await pg.waitForSelector(T('mode-p6'));
  await pg.click(T('mode-p6'));
  await pg.keyboard.press('Escape');
  await pg.waitForTimeout(350);

  const stP6 = await paneState();
  ok(!stP6.navOpen && !stP6.inspOpen, 'mode switch (Standard -> Primavera P6): both side panes remain closed');
  ok(stP6.railVisible && stP6.iconsVisible, 'Primavera P6 mode: Left Rail and Right Icon Strip remain visible');
  ok(!stP6.overflow, 'Primavera P6 mode: zero horizontal overflow');
  if (SHOTS) await pg.screenshot({ path: SHOTS + '/01-p6-fresh-panes-closed.png' });

  const row = pg.locator('[data-testid^="gt-row-"][data-aid]').first();
  ok((await row.count()) === 1, 'Gantt activity row is rendered and clickable');
  await row.click();
  await pg.waitForTimeout(200);
  const stRow = await paneState();
  ok(!stRow.navOpen && !stRow.inspOpen, 'selecting a Gantt/table row does not auto-open either pane');

  await pg.evaluate(() => {
    window.dispatchEvent(new CustomEvent('ws-apply-layout', { detail: 'p6-schedule' }));
  });
  await pg.waitForTimeout(300);
  const stLay = await paneState();
  ok(!stLay.navOpen && !stLay.inspOpen, 'applying P6 Classic Schedule layout does not auto-open either pane');

  await pg.evaluate(() => {
    const a = window.__wsApp;
    if (a && a.gtApplyLayoutTemplate) a.gtApplyLayoutTemplate('classic-p6');
  });
  await pg.waitForTimeout(200);
  const stTpl = await paneState();
  ok(!stTpl.navOpen && !stTpl.inspOpen, 'applying Scheduling Layout template does not auto-open either pane');

  await pg.click(T('ws-rail-nav'));
  await pg.waitForSelector(T('nav-panel'));
  const stNav = await paneState();
  ok(stNav.navOpen && !stNav.navPinned && !stNav.navOver && stNav.navPos !== 'absolute', 'clicking Left Rail opens Navigator unpinned in flex-push layout (no .over)');
  ok(stNav.centerLeft >= stNav.navRight - 2, 'Navigator flex-pushes center pane without overlap (' + stNav.centerLeft + ' >= ' + stNav.navRight + ')');

  await pg.click(T('nav-pin'));
  await pg.waitForTimeout(150);
  await pg.click(T('insp-tab-props'));
  await pg.waitForSelector(T('insp-pane-props'));
  await pg.waitForTimeout(250);

  const stBoth = await paneState();
  ok(stBoth.navOpen && stBoth.navPinned && stBoth.inspOpen, 'pinning Navigator and opening Properties keeps both side panes open');
  ok(stBoth.centerLeft >= stBoth.navRight - 2 && stBoth.centerRight <= stBoth.inspLeft + 2, 'both panes flex-push cleanly with zero overlap');
  ok(!stBoth.overflow, 'both panes open: zero horizontal overflow');
  const gain = stP6.centerW - stBoth.centerW;
  ok(gain >= 400, 'center Activity Table + Gantt width gain with panes closed: +' + gain + 'px (' + stP6.centerW + 'px closed vs ' + stBoth.centerW + 'px open)');
  if (SHOTS) await pg.screenshot({ path: SHOTS + '/02-panes-opened-on-demand.png' });

  await pg.reload({ waitUntil: 'domcontentloaded' });
  await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  await pg.waitForTimeout(400);
  const stReload = await paneState();
  ok(stReload.navOpen && stReload.navPinned && stReload.inspOpen, 'reload preserves explicit user open/pinned pane choices');

  await pg.click(T('nav-fold'));
  await pg.click(T('insp-pane-close-props'));
  await pg.waitForTimeout(200);
  await pg.reload({ waitUntil: 'domcontentloaded' });
  await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  await pg.waitForTimeout(400);
  const stClosedReload = await paneState();
  ok(!stClosedReload.navOpen && !stClosedReload.inspOpen, 'closing both panes persists across reload');

  ok(pageErrors.length === 0, 'zero pageerror events (' + pageErrors.join('; ') + ')');
  ok(consoleErrors.length === 0, 'zero app console errors (' + consoleErrors.join('; ') + ')');
} finally {
  await browser.close();
}

console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
