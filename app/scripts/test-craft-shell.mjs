// Craft shell, steps 4 to 7 (docs/roadmap/craft-revamp.md). Part 1 (node): key tip codes, the contextual group, dock defaults, desktop frame config.
// Part 2 (UI_URL=http://localhost:33033, Playwright): right dock tabs and side by side, the Activity tab, key tips, flat floating windows, Windows caption buttons.
//   node scripts/test-craft-shell.mjs        UI_URL=http://localhost:33033 node scripts/test-craft-shell.mjs
import fs from 'node:fs';
import { keyCodes, tabLetters } from '../src/workspace/logic/keyTips.ts';
import { DEFAULTS, sanitize, agentDockOn } from '../src/workspace/logic/panels.js';
import { GROUPS } from '../src/workspace/logic/headerNav.js';

let fail = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fail++; };

const codes = keyCodes(40);
ok(codes[0] === '1' && codes[8] === '9' && codes[9] === 'AA' && new Set(codes).size === 40, 'codes run 1-9 then AA, all unique');
ok(!codes.some(a => codes.some(b => a !== b && b.startsWith(a))), 'no code is the start of another');
const letters = tabLetters(['File', 'Plan', 'Schedule', 'Report', 'Risk', 'Resources']);
ok(new Set(letters).size === 6 && letters[0] === 'F' && letters[4] === 'I', 'tab letters are unique and come from the name: ' + letters.join(''));
ok(DEFAULTS.insp.tabbed === true && DEFAULTS.insp.w === 288, 'the right dock is tabs, 288 px');
ok(sanitize({}).insp.tabbed === true && sanitize({ insp: { tabbed: false } }).insp.tabbed === false, 'a stored layout keeps side by side, an old one gets tabs');
ok(!agentDockOn({ open: true, panes: ['props', 'agent'], fold: [], tabbed: true, tab: 'props' }) && agentDockOn({ open: true, panes: ['props', 'agent'], fold: [], tabbed: true, tab: 'agent' }), 'a hidden Agent tab does not count as showing');
ok(!GROUPS.some(g => g.id === 'activity'), 'the contextual tab takes no group slot');

const crate = new URL('../../engine-rs/crates/solvarium-desktop/', import.meta.url);
const conf = JSON.parse(fs.readFileSync(new URL('tauri.conf.json', crate), 'utf8')), win = conf.app.windows[0], caps = JSON.parse(fs.readFileSync(new URL('capabilities/shell.json', crate), 'utf8'));
ok(['nsis', 'msi', 'dmg', 'deb', 'appimage'].every(t => conf.bundle.targets.includes(t)), 'Windows, macOS and Linux bundles');
ok(win.titleBarStyle === 'Overlay' && win.hiddenTitle === true, 'macOS draws the traffic lights over the title row');
ok(conf.app.withGlobalTauri === true && caps.remote.urls.every(u => u.startsWith('http://127.0.0.1')), 'the window API reaches only the local page');
ok(['core:window:allow-minimize', 'core:window:allow-toggle-maximize', 'core:window:allow-close', 'core:window:allow-start-dragging', 'core:window:allow-internal-toggle-maximize'].every(p => caps.permissions.includes(p)) && caps.permissions.length === 5, 'the frame has exactly the five window permissions it uses');
ok(/cfg\(windows\)[\s\S]{0,120}set_decorations\(false\)/.test(fs.readFileSync(new URL('src/main.rs', crate), 'utf8')), 'only Windows drops the native frame');
ok(/ubuntu-22\.04/.test(fs.readFileSync(new URL('../../.github/workflows/desktop.yml', import.meta.url), 'utf8')), 'desktop.yml builds on Linux');

const URL_ = process.env.UI_URL;
if (URL_) {
  const { chromium } = await import('playwright');
  const b = await chromium.launch(), errs = [];
  const T = id => `[data-testid="${id}"]`;
  const open = async (w, h, init) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h } });
    await ctx.addInitScript(() => localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })));
    if (init) await ctx.addInitScript(init);
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.goto(URL_); await p.waitForSelector(T('ws-status'), { timeout: 60000 });
    await p.click(T('switcher')); await p.getByTestId('switch-row-DEMO-RIV').getByRole('menuitem').click(); await p.waitForTimeout(1000);
    await p.click(T('hdr-group-schedule')); await p.waitForTimeout(600);
    return p;
  };
  const p = await open(1600, 900);

  // the contextual tab: no selection, no tab
  ok(!(await p.locator(T('hdr-group-activity')).count()), 'no Activity tab without a selection');
  await p.click(T('gt-bar-A3')); await p.waitForTimeout(300);
  ok(await p.locator(T('hdr-group-activity')).count() === 1, 'a selection brings the Activity tab');
  await p.click(T('hdr-group-activity')); await p.waitForTimeout(300);
  ok(await p.locator(T('rb-tb-activity-inspect')).count() === 1 && await p.locator(T('rb-cmd-link-selected')).count() === 1, 'Activity shows Inspect and Selection');
  await p.click(T('rb-pane-why')); await p.waitForTimeout(400);

  // the right dock
  await p.click(T('rb-pane-notes')); await p.waitForTimeout(300);
  ok(await p.getAttribute(T('insp-panel'), 'data-mode') === 'tabs', 'the dock opens as tabs');
  const box = await p.locator('.ws-insp-col').boundingBox();
  ok(box.width === 288, 'one 288 px column: ' + box.width);
  ok(await p.locator(T('insp-dtab-why')).count() === 1 && await p.locator(T('insp-dtab-notes')).getAttribute('aria-selected') === 'true', 'opened panes are tabs, the newest in front');
  ok(await p.locator(T('insp-pane-notes')).isVisible() && !(await p.locator(T('insp-pane-why')).isVisible()), 'only the front tab shows');
  await p.click(T('insp-dtab-why')); await p.waitForTimeout(200);
  ok(await p.locator(T('insp-pane-why')).isVisible(), 'a tab click brings its pane to the front');
  await p.click(T('insp-tab-notes')); await p.waitForTimeout(200);
  ok(await p.locator(T('insp-pane-notes')).isVisible(), 'the icon rail fronts an open pane, it does not close it');
  await p.locator(T('insp-dtab-notes')).focus(); await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(200);
  ok(await p.locator(T('insp-pane-notes')).isHidden(), 'arrow keys walk the tabs');
  await p.click(T('insp-panes')); await p.click(T('insp-side')); await p.waitForTimeout(300);
  const side = await p.locator('.ws-insp-pane:visible, .ws-insp-fstrip').count();
  ok(await p.getAttribute(T('insp-panel'), 'data-mode') === 'side' && !(await p.locator('.ws-dtabs').count()) && side >= 2, 'Panes > Side by side still lays the panes out in a row: ' + side);
  await p.click(T('insp-panes')); await p.click(T('insp-side')); await p.waitForTimeout(200);

  // the selection goes: the tab goes and the ribbon falls back
  await p.evaluate(() => window.__wsApp.setState({ selection: null })); await p.waitForTimeout(300);
  ok(!(await p.locator(T('hdr-group-activity')).count()) && await p.getAttribute(T('ribbon'), 'data-group') === 'schedule', 'no selection: back on the screen group');

  // an empty Properties column stays out of a screen's way only while nothing was picked: a picked tab never takes the strip away
  const r = await open(1600, 900), strip = () => r.locator('.ws-dtabs').isVisible();
  await r.click(T('hdr-group-analyse')); await r.waitForTimeout(800);
  ok(!(await strip()) && await r.locator(T('insp-tab-props')).isVisible(), 'at rest on Analyse: no empty column, the icons stay');
  for (const k of ['display', 'agent', 'props']) { await r.click(T('insp-tab-' + k)); await r.waitForTimeout(200); }
  ok(await strip() && await r.locator(T('insp-dtab-display')).isVisible(), 'Properties picked with nothing selected: the strip stays');
  await r.click(T('insp-tab-agent')); await r.waitForTimeout(200); await r.click(T('insp-pane-close-agent')); await r.waitForTimeout(200);
  ok(await strip() && await r.locator(T('insp-dtab-display')).isVisible(), 'closing a tab onto empty Properties keeps the strip');
  await r.click(T('insp-tab-display')); await r.waitForTimeout(200); await r.click(T('insp-pane-close-display')); await r.waitForTimeout(200);
  ok(await strip(), 'the last tab left is still shown, so it can be closed');
  await r.click(T('hdr-group-schedule')); await r.waitForTimeout(600);
  await r.click(T('insp-tab-display')); await r.waitForTimeout(200); await r.click(T('hdr-group-analyse')); /* ADR 0009: Risk in Analyse */ await r.waitForTimeout(600);
  ok(await strip(), 'a screen with no pick of its own: an opened tab keeps the strip');
  const homeContext = await b.newContext({ viewport: { width: 1600, height: 900 } });
  await homeContext.addInitScript(() => localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })));
  const h = await homeContext.newPage(); h.on('pageerror', e => errs.push(e.message));
  const homeUrl = new URL('/demo#tab=projects', URL_);
  await h.goto(homeUrl.href);
  await h.locator('.ydcs-page').waitFor({ timeout: 60000 });
  ok(await h.locator('.ydcs-page').isVisible() && await h.locator('.ws-insp-col').isHidden(), 'Projects home at rest: no dock');
  await h.keyboard.press('Control+Alt+a'); await h.waitForTimeout(300);
  ok(await h.locator(T('insp-pane-agent')).isVisible(), 'Ctrl+Alt+A opens Agent on Projects home');
  await h.click(T('insp-pane-close-agent')); await h.waitForTimeout(300);
  ok(await h.locator(T('insp-tab-display')).isVisible(), 'closing it leaves the icons, not an empty edge');

  // key tips
  const tips =() => p.$$eval('.keytip', s => s.map(x => x.textContent));
  await p.mouse.click(800, 500);
  await p.keyboard.press('Alt'); await p.waitForTimeout(150);
  const tabsT = await tips();
  ok(tabsT.length >= 8 && new Set(tabsT).size === tabsT.length, 'Alt shows a letter per tab: ' + tabsT.join(' '));
  await p.keyboard.press('Escape'); await p.waitForTimeout(100);
  ok(!(await tips()).length, 'Esc ends them');
  const tabKey = async (id) => {
    const tabs = await p.locator(T('rb-file') + ', .hdr-groups button.grp').evaluateAll(elements => elements
      .filter(element => element.getClientRects().length)
      .map(element => ({ id: element.dataset.testid, label: element.textContent })));
    const index = tabs.findIndex(tab => tab.id === id);
    if (index < 0) throw new Error('Missing visible key-tip tab ' + id);
    return tabLetters(tabs.map(tab => tab.label))[index].toLowerCase();
  };
  await p.keyboard.press('Alt');
  await p.keyboard.press(await tabKey('hdr-group-schedule'));
  await p.locator('.keytips[data-stage="cmds"]').waitFor();
  ok(await p.getAttribute(T('ribbon'), 'data-group') === 'schedule', 'the letter opens Schedule and shows its command codes');
  const commands = await p.locator('.ribbon .rb-cmd:not(:disabled), .ribbon .as-step, .ribbon .as-v').evaluateAll(elements => elements
    .filter(element => element.getClientRects().length)
    .map(element => element.dataset.testid));
  const calendarKey = keyCodes(commands.length)[commands.indexOf('rb-f-F03')];
  if (!calendarKey) throw new Error('Missing Calendar ribbon command');
  for (const key of calendarKey.toLowerCase()) await p.keyboard.press(key);
  await p.getByTestId('ws-win-F03').waitFor();
  ok(!(await tips()).length, 'the command code opens Calendars');
  await p.getByTestId('ws-close-F03').click();
  await p.keyboard.press('Alt');
  await p.keyboard.press(await tabKey('hdr-group-addins'));
  await p.getByTestId('f171-nav').waitFor();
  ok(!(await tips()).length, 'the Add-ins tab code opens the Store page');
  await p.keyboard.press('Alt+i'); await p.waitForTimeout(200);
  ok(!(await tips()).length, 'Alt+I still only toggles the inspector');

  // floating windows
  await p.click(T('hdr-group-plan')); await p.waitForTimeout(300);
  await p.evaluate(() => window.__wsApp.wsOpen('F05')); await p.waitForSelector('.ws-win[data-mode="float"]', { timeout: 15000 });
  const css = await p.$eval('.ws-win[data-mode="float"]', e => ({ r: getComputedStyle(e).borderRadius, s: getComputedStyle(e).boxShadow }));
  ok(css.r === '4px' && css.s !== 'none', 'floating window: 4 px radius, elevation token');
  const hdH = await p.$$eval('.ws-nav-hd, .ws-bp-tabs, .ws-pan-hd', es => es.filter(e => e.offsetParent).map(e => Math.round(e.getBoundingClientRect().height)));
  ok(hdH.every(h => h === 28), 'dock headers are 28 px (' + hdH + ')');

  // desktop frame: a browser draws none; with the window API the caption buttons run it
  ok(!(await p.locator('.wcs').count()), 'a browser draws no caption buttons');
  const q = await open(1280, 720, () => { window.__calls = []; const w = { minimize: () => window.__calls.push('min'), toggleMaximize: () => window.__calls.push('max'), close: () => window.__calls.push('close') }; window.__TAURI__ = { window: { getCurrentWindow: () => w } }; Object.defineProperty(navigator, 'platform', { get: () => 'Win32' }); });
  for (const id of ['min', 'max', 'close']) await q.click(T('wc-' + id));
  ok((await q.evaluate(() => window.__calls.join())) === 'min,max,close', 'Windows caption buttons run the window API');
  ok(await q.evaluate(() => document.documentElement.dataset.os) === 'win' && await q.getAttribute('.gtop[data-nav="groups"] .gt-row', 'data-tauri-drag-region') !== null, 'the title row is the drag region');
  const m = await open(1280, 720, () => { window.__TAURI__ = { window: {} }; Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' }); });
  ok(await m.$eval('.gtop .gt-row', e => getComputedStyle(e).paddingLeft) === '78px' && !(await m.locator('.wcs').count()), 'macOS leaves room for the traffic lights, no caption buttons');

  ok(!errs.length, 'no page errors: ' + errs.slice(0, 3).join(' | '));
  await b.close();
}
console.log(fail ? fail + ' failed' : 'all passed');
process.exit(fail ? 1 : 0);
