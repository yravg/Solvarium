// UI-v3 s3: the Gantt has no agent rail; the agent is the Agent tab of the right dock. Other screens keep the floating drawer.
// Usage: node scripts/test-v3-agent-dock-ui.mjs   (staging dev server, UI_URL default http://localhost:33044)
import { seedReturningPlanner } from './lib/returning-planner.ts';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openTab } from './nav-lib.mjs';
const { chromium } = createRequire(new URL('../package.json', import.meta.url))('playwright');

const BASE = process.env.UI_URL || 'http://localhost:33044';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await seedReturningPlanner(page);
await page.goto(BASE);
await page.waitForSelector('.gtop');
await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('airl.ws.panels.v1')) localStorage.removeItem(k); });
await page.reload(); await page.waitForSelector('.gtop');
await page.click(T('switcher')); await page.getByTestId('switch-row-DEMO-RIV').getByRole('menuitem').click();

await openTab(page, 'Gantt');
await page.waitForSelector(T('gantt-scroll'));
const gone = [T('pane-open-agent'), T('pane-close-agent'), T('rail-gantt-agent')].join(', ');
ok(await page.locator(gone).count() === 0, 'Gantt: no agent rail, no open / close agent stub');
ok(await page.locator(T('pane-close-left')).count() === 1, 'Gantt: the grid + Gantt pane keeps its close button');
ok(await page.locator('[data-testid^="insp-pane-"]').count() === 0, 'dock has no pane open to start with (its icon rail stays, as in the mock)');

await page.keyboard.press('Control+Alt+KeyA');
await page.waitForSelector(T('insp-pane-agent') + ' ' + T('agent-composer'));
ok(await page.isVisible(T('insp-pane-agent') + ' ' + T('agent-input')), 'Ctrl+Alt+A opens the dock on the Agent tab with the composer');
ok(await page.locator(T('agent-presets')).count() === 0 && await page.locator(T('insp-pane-agent') + ' button.dk-btn.pri[aria-label]').count() === 1, 'compact layout, as the rail had it: send button, no presets rail');

await page.click(T('insp-pane-close-agent'));
ok(await page.locator(T('insp-pane-agent')).count() === 0, 'the Agent pane closes');
await page.click(T('insp-tab-agent'));
await page.waitForSelector(T('insp-pane-agent') + ' ' + T('agent-composer'));
ok(await page.getAttribute(T('insp-tab-agent'), 'aria-pressed') === 'true', 'AI quick action opens the dock on the Agent tab and shows pressed');
ok(await page.locator(T('agent-drawer')).count() === 0, 'the floating drawer is not shown on the Gantt');

await page.click(T('insp-pane-agent') + ' ' + T('agent-input'));
await page.keyboard.type('Show critical path');
await page.keyboard.press('Enter');
await page.waitForSelector(T('insp-pane-agent') + ' >> text=critical activities', { timeout: 20000 });
ok(true, 'the dock agent answers a question');
await page.screenshot({ path: join(process.env.TEMP || tmpdir(), 'v3-agent.png') });

await page.click(T('insp-tab-agent'));
ok(await page.locator(T('insp-pane-agent')).count() === 0 && await page.getAttribute(T('insp-tab-agent'), 'aria-pressed') === 'false', 'AI quick action again closes the Agent pane');

await openTab(page, 'Dashboard');
await page.waitForSelector(T('agent-fab'));
await page.click(T('agent-fab'));
await page.waitForSelector(T('agent-drawer') + ' ' + T('chat-input'));
ok(true, 'Dashboard: the floating agent button opens the drawer');
await page.click(T('agent-drawer') + ' .drawer-x');
ok(await page.locator(T('agent-drawer')).count() === 0, 'the drawer closes');
await page.click(T('insp-tab-agent'));
await page.waitForSelector(T('insp-pane-agent'));
ok(await page.locator(T('agent-drawer')).count() === 0, 'Dashboard: the rail Agent button opens the dock, not the drawer');

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' FAILED' : 'test-v3-agent-dock-ui: all passed');
process.exit(fails ? 1 : 0);
