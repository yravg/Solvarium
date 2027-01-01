import { expectLayoutDownload } from './spider-download.ts';
// UI smoke for Spider Mode (SM-001, SM-003, SM-006, SM-008, SM-010). Needs a dev server:
//   SOLV_API_URL=http://127.0.0.1:9 npx vite --host 127.0.0.1 --port 33162 ; UI_URL=http://127.0.0.1:33162 node scripts/test-spidermode-ui.mjs
// Opens the demo project, picks Spider Project on the Mode tab, walks the bar, reloads, and leaves the mode again.
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true, downloadsPath: process.env.SOLV_UI_DOWNLOADS });
const context = await browser.newContext({acceptDownloads:true,viewport:{width:1500,height:900}});
const pg = await context.newPage();
if (process.env.SOLV_UI_DOWNLOADS) {
  const session = await context.newCDPSession(pg);
  await session.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: process.env.SOLV_UI_DOWNLOADS });
}
await pg.route('**/api/**', r => r.abort());
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
const btns = () => pg.$$eval(T('sp-bar') + ' > button[role="menuitem"]', l => l.map(b => b.dataset.testid.replace('sp-menu-btn-', '')));
const openDemo = async () => {
  await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  if (await pg.getByTestId('planner-welcome-dismiss').isVisible()) await pg.getByTestId('planner-welcome-dismiss').click();
  if (!(await pg.evaluate(() => !!(window.__wsApp && window.__wsApp.project)))) { await pg.click(T('switcher')); await pg.getByTestId('switch-row-DEMO-RIV').getByRole('menuitem').click(); await pg.waitForTimeout(500); }
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'gantt', menu: null })); // Home has no ribbon row: the Mode body shows on a schedule screen
  await pg.waitForTimeout(200);
};

try {
  await pg.goto(BASE); await openDemo();
  if (await pg.locator(T('sp-bar')).count()) { await pg.click(T('sp-menu-btn-solvarium')); await pg.click(T('bar-item-sp-mode')); } // a stored Spider Mode from an earlier run
  await pg.click(T('hdr-mode')); await pg.click(T('mode-spider')); // NAV-003: the top-bar Mode switch
  await pg.waitForSelector(T('sp-bar'), { timeout: 5000 });
  ok(await pg.locator(T('sp-bar')).isVisible(), 'Spider Project on the Mode tab puts the Spider bar in the tab row');
  ok(!(await pg.locator(T('hdr-group-plan')).count()), 'the ribbon tab row steps aside');
  const first = await btns();
  ok(first.at(-1) === 'solvarium' && first.includes('calc') && first.includes('window') && first.includes('help'), 'menus then Solvarium: ' + first.join(' '));
  const capIcons = await pg.$$eval(T('sp-bar') + ' > button[role="menuitem"]', l => l.map(b => b.querySelectorAll('svg').length));
  ok(capIcons.length && capIcons.every(n => n >= 1), 'every SDPM menu caption has a Classic P6 icon');
  await pg.click(T('sp-menu-btn-calc'));
  ok(await pg.locator(T('sp-menu-calc')).isVisible(), 'a menu opens on click');
  ok(await pg.locator(T('sp-menu-calc') + ' [data-testid="bar-item-calc:cpm"]').count() === 1, 'Calculation holds Spider\'s CPM command (F9)');
  await pg.keyboard.press('Escape');
  ok(!(await pg.locator(T('sp-menu-calc')).count()), 'Esc closes it');
  await pg.focus(T('sp-menu-btn-project')); await pg.keyboard.press('ArrowRight');
  ok(await pg.evaluate(() => document.activeElement && document.activeElement.dataset.testid) === 'sp-menu-btn-' + first[1], 'ArrowRight walks the bar from the focused menu');
  // SM-003: the bar follows the view
  const win = () => pg.getAttribute(T('sp-bar'), 'data-window');
  const setSt = (patch) => pg.evaluate((p) => window.__wsApp.setState(s => ({ ...p, gantt: { ...(s.gantt || {}), ...(p.gantt || {}) }, menu: null })), patch).then(() => pg.waitForTimeout(150));
  ok(await win() === 'gantt-act', 'Gantt -> Activity Gantt bar');
  await setSt({ gantt: { view: 'res' } }); ok(await win() === 'gantt-res', 'resource view -> Resource Gantt bar');
  await setSt({ gantt: { view: 'act' }, tab: 'data' }); ok(await win() === 'table' && (await btns()).includes('table') && !(await btns()).includes('gantt'), 'the tables -> Table bar with its Table menu');
  await setSt({ tab: 'home' }); ok(await win() === 'main' && !(await btns()).includes('gantt'), 'Home -> Main window bar');
  await setSt({ tab: 'gantt' });
  await pg.click(T('sp-menu-btn-window'));
  ok(await pg.locator(T('sp-menu-window') + ' ' + T('bar-item-sp:view')).innerText() === 'Activity Gantt', 'Window menu heads with the active view');
  ok(await pg.locator(T('sp-menu-window') + ' ' + T('bar-item-sp:view') + ' .ck svg').count() === 1, 'and carries the check (SM-006)');
  ok(await pg.locator(T('sp-menu-window') + ' ' + T('bar-item-sp:view') + ' .ico svg').count() === 1, 'and carries the Classic layout icon');
  await pg.keyboard.press('Escape');
  await pg.click(T('sp-menu-btn-action'));
  const actionIcons = await pg.locator(T('sp-menu-action') + ' > button[role="menuitem"] .ico svg').count();
  const actionRows = await pg.locator(T('sp-menu-action') + ' > button[role="menuitem"]').count();
  ok(actionRows > 0 && actionIcons === actionRows, 'every Action dropdown row has a Classic P6 icon');
  await pg.keyboard.press('Escape');
  // SM-010: Gantt > Layout
  const layout = async (what) => { await pg.click(T('sp-menu-btn-gantt')); await pg.hover(T('bar-item-sp:layout')); await pg.click(T('bar-item-sp:layout:' + what)); };
  await layout('save-new');
  await pg.getByTestId('app-dialog-input').fill('Smoke view');
  await pg.getByTestId('app-dialog-input').press('Enter');
  await pg.waitForFunction(() => window.__wsApp.state.gantt.layoutId === 'm:smoke-view');
  const modes = () => pg.evaluate(() => ((window.__wsApp.project.ext || {}).SPMODES || { modes: [] }).modes.map(m => m.code));
  ok((await modes()).includes('smoke-view') && await pg.evaluate(() => window.__wsApp.state.gantt.layoutId) === 'm:smoke-view', 'Save to project as new adds the layout and makes it current');
  const layoutDownload = expectLayoutDownload('Smoke view.scnf');
  const downloadEvent = process.env.SOLV_UI_DOWNLOADS ? Promise.resolve(undefined) : pg.waitForEvent('download');
  const [dl] = await Promise.all([downloadEvent, layout('save-file')]);
  const file = await layoutDownload(dl), fs = await import('node:fs'), saved = fs.readFileSync(file, 'utf8');
  ok((dl?.suggestedFilename() ?? file.split(/[\\/]/).at(-1)) === 'Smoke view.scnf' && /^<Version>2<\/Version><ConfName>Smoke view<\/ConfName><Project><GantAct>/.test(saved), 'Save to file downloads a .scnf in the grammar');
  const [fc] = await Promise.all([pg.waitForEvent('filechooser'), layout('load')]);
  await fc.setFiles({ name: 'other.scnf', mimeType: 'text/plain', buffer: Buffer.from(saved.replace('Smoke view', 'Other view')) }); await pg.waitForTimeout(300);
  ok((await modes()).includes('other-view') && await pg.evaluate(() => window.__wsApp.state.gantt.layoutId) === 'm:other-view', 'Load from file adds the layout and applies it');
  // SM-005 / SM-007: Spider keys and the filter prompt
  const g = () => pg.evaluate(() => window.__wsApp.state.gantt || {});
  await pg.evaluate(() => document.activeElement && document.activeElement.blur());
  const inv0 = !!(await g()).invertFilter, insp = () => pg.locator('[data-testid^=insp-pane-]').count(), insp0 = await insp();
  await pg.keyboard.press('Alt+I'); await pg.waitForTimeout(150);
  ok(!!(await g()).invertFilter === !inv0, 'Alt+I inverts the filter in Spider Mode (S6: Spider wins)');
  ok(await insp() === insp0, 'and the inspector does not toggle with it');
  await pg.keyboard.press('Alt+I'); await pg.waitForTimeout(100);
  await pg.evaluate(() => window.__wsApp.showInGantt(window.__wsApp.project.activities.slice(0, 3).map(a => a.id), 'Smoke')); await pg.waitForTimeout(150);
  await pg.keyboard.press('Alt+F'); await pg.waitForSelector(T('sp-ask'), { timeout: 3000 });
  ok((await pg.innerText(T('sp-ask'))).includes('Cancel previous filter?'), 'Alt+F with a filter in force asks "Cancel previous filter?"');
  await pg.click(T('sp-ask-yes')); await pg.waitForTimeout(150);
  ok((await g()).focus == null && !(await pg.locator(T('sp-ask')).count()), 'Yes cancels the filter');
  await pg.click(T('sp-menu-btn-solvarium'));
  ok(await pg.locator(T('bar-item-sp-solv-insp')).innerText().then(x => /Alt\+I/.test(x)), 'the Solvarium menu keeps the Context inspector on Alt+I');
  await pg.keyboard.press('Escape');
  await pg.reload(); await openDemo();
  ok(await pg.locator(T('sp-bar')).isVisible(), 'a reload keeps Spider Mode (per user)');
  await pg.click(T('sp-menu-btn-solvarium')); await pg.click(T('bar-item-sp-mode'));
  await pg.waitForSelector(T('hdr-group-plan'), { timeout: 5000 });
  ok(!(await pg.locator(T('sp-bar')).count()) && await pg.locator(T('mode-bar')).isVisible(), 'Solvarium > Mode leaves Spider Mode and opens the Mode switch');
  await pg.evaluate(() => document.activeElement && document.activeElement.blur());
  const invS = !!(await pg.evaluate(() => (window.__wsApp.state.gantt || {}).invertFilter)), inspS = await pg.locator('[data-testid^=insp-pane-]').count();
  await pg.keyboard.press('Alt+I'); await pg.waitForTimeout(150);
  ok(!!(await pg.evaluate(() => (window.__wsApp.state.gantt || {}).invertFilter)) === invS && await pg.locator('[data-testid^=insp-pane-]').count() !== inspS, 'Solvarium mode: Alt+I toggles the inspector, not the filter (unchanged)');
  await pg.keyboard.press('Alt+I');
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} catch (e) { ok(false, 'threw: ' + e.message); }
await browser.close();
console.log(fails ? fails + ' failed' : 'test-spidermode-ui: all passed');
process.exit(fails ? 1 : 0);
