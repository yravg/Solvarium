// UI smoke for the Projects tab. Usage: node scripts/test-projects-ui.mjs (dev server on :33033)
import { chromium } from 'playwright';
import { runAnalysisChecks } from './test-analysis-ui.mjs';

import { openTab, activeTab } from './nav-lib.mjs';
import { signInContexts } from './lib/demo-login.mjs';
const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOT = process.env.SHOT_DIR || '.';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
// Tabs: Simulate / How it works / Drag Lab / Validation live in the Lab ▾ menu.
const LAB = ['Simulate', 'How it works', 'Drag Lab', 'Validation'];
const tab = async (pg, name) => {
  if (LAB.includes(name)) await openTab(pg, name);
  else await openTab(pg, '' + name + '');
};

const browser = await chromium.launch();
const newContext = browser.newContext.bind(browser);
browser.newContext = async options => {
  const ctx = await newContext(options);
  await ctx.addInitScript(() => localStorage.setItem("solv.plannerOnboarding.v1", JSON.stringify({ welcomeDismissed: true, checklistOpen: false })));
  return ctx;
};
const apiOn = await signInContexts(browser, BASE); // API on: the app sends a signed-out visitor to /login
const page = await (await browser.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => {
  if (!apiOn && /502/.test(m.text()) && ['/api/auth/me', '/api/ai/setup', '/api/ai/shell/me'].includes(m.location().url.split('?')[0].slice(BASE.length))) return;
  if (m.type() === 'error' && !/same key/.test(m.text()) && !(apiOn && m.location().url.includes('/records/scenario/') && /404/.test(m.text()))) errors.push(m.text()); });
await page.goto(BASE);
await page.waitForSelector('.gtop');

await tab(page, 'Projects');
await page.waitForSelector('text=My projects');
ok(await page.isVisible('text=No saved projects yet'), 'empty My projects state');
ok((await page.locator('.pj-empty-line').boundingBox()).height < 70, 'the empty row is one line, so the templates stay in the first view');
await page.screenshot({ path: SHOT + '/projects-home-empty.png' });

// Demo clone → tour prompt → Just open
await page.click('[data-testid="catalog-card-DEMO-J30"]');
await page.waitForSelector('text=Take a tour of DEMO-J30?');
await page.click('button:text-is("Just open")');
await page.waitForSelector('[data-testid="version-picker"]');
// the switcher is icon-only in the grouped header (its aria-label names the project) and shows the name as text in the classic one
const sw = (code) => `[data-testid="switcher"][aria-label*="${code}"], [data-testid="switcher"]:has-text("${code}")`;
ok(await page.isVisible(sw('DEMO-J30')), 'switcher shows open project');

// Save version from the picker
const picker = page.getByTestId("version-picker-btn");
await picker.click();
await page.getByTestId("picker-save-version").click();
await picker.click();
ok(await page.getByTestId("version-menu").getByTestId(/^ver-pick-/).count() === 1, "Save version keeps Update 1 in place");
await page.getByTestId("picker-new-update").click();
await page.getByTestId("new-update-submit").click();
await page.getByTestId("new-update-dialog").waitFor({ state: "hidden" });
await picker.filter({ hasText: "Update 2" }).waitFor();
await picker.click();
ok(await page.locator("[data-testid^=ver-row-]").count() === 2, "New update switches to Update 2 and keeps both versions");
await page.keyboard.press("Escape");

// Blank → My projects
await tab(page, 'Projects');
await page.click('[data-testid="catalog-card-NEW"]');
await page.waitForSelector(sw('NEW'));
await tab(page, 'Projects');
await page.getByTestId('pf-project-NEW').waitFor();
ok(await page.isVisible('[data-testid="pf-project-NEW"]'), 'blank lands in My projects');
await page.screenshot({ path: SHOT + '/projects-home.png' });

// Home on the vendored Files screen: the tagged controls, list view, sort direction, no-match state, keyboard
for (const id of ['home-shelf-all', 'home-shelf-docs', 'home-search', 'home-sort']) ok(await page.locator('[data-testid="' + id + '"]').count() === 1, 'home keeps ' + id);
ok(await page.locator('.pj-a1 [role="tablist"]').getAttribute('aria-label') === 'Project shelves', 'the shelf tabs keep their label');
ok(await page.evaluate(() => getComputedStyle(document.querySelector('.yr-files__bar')).display) === 'flex', 'the Files styles load on the All tab, before Project folders is opened');
ok(await page.getAttribute('[data-testid="home-view-list"]', 'aria-pressed') === 'true' && await page.getByTestId('home-demos').locator('[data-testid^="catalog-card-"]').first().evaluate(e => e.tagName) === 'TR', 'list is the default view');
ok(await page.locator('[data-testid="home-demos"] tbody tr').count() > 1, 'the demos are rows too');
await page.click('[data-testid="home-view-grid"]');
ok(await page.getByTestId('home-demos').locator('[data-testid^="catalog-card-"]').first().evaluate(e => e.tagName) === 'LI' && await page.locator('ul[data-testid="home-demos"] li').count() > 1, 'grid turns demo rows into cards');
await page.click('[data-testid="home-shelf-templates"]');
ok(await page.locator('li[data-testid="catalog-card-NEW"]').count() === 1, 'the view switch reaches the Templates shelf');
await page.click('[data-testid="home-view-list"]');
ok(await page.locator('tr[data-testid="catalog-card-NEW"]').count() === 1, 'and back to rows');
await page.click('[data-testid="home-shelf-all"]');
const codes = () => page.locator('[data-testid^="pf-project-"]').evaluateAll(els => els.map(e => e.dataset.testid));
const up = await codes();
await page.click('[data-testid="home-sort-dir"]');
ok(up.length > 1 && JSON.stringify(await codes()) === JSON.stringify([...up].reverse()), 'the sort button reverses the order');
await page.click('[data-testid="home-sort-dir"]');
await page.fill('[data-testid="home-search"]', 'zz-no-such-project');
ok(await page.isVisible('text=Nothing matches'), 'a search with no hit says so');
await page.fill('[data-testid="home-search"]', '');
await page.click('[data-testid="home-shelf-templates"]');
ok(await page.isVisible('[data-testid="catalog-card-NEW"]') && !(await page.isVisible('[data-testid="pf-project-NEW"]')), 'the Templates shelf shows templates only');
await page.click('[data-testid="home-shelf-all"]');
await page.focus('[data-testid="pf-project-NEW"] button:text-is("Delete")');
await page.keyboard.press('Enter');
ok(await page.isVisible('.dialog button:text-is("Delete")'), 'Enter on a card action runs that action, not Open');
await page.click('.dialog button:text-is("Cancel")');

// Navigator: rows = project × version
await page.click('[data-testid="projects-nav-open"]');
await page.waitForSelector('[data-testid="projects-navigator"]');
await page.click('.nav-storages button:text-is("Demos")');
// the Demos storage may hold other demo clones (the CI runner shows 5 rows); what matters is that DEMO-J30 lists its 2 versions
const demoCodes = await page.locator('.nav-table tbody tr:not(.catalog) td.mono:first-child').allTextContents();
const j30Rows = demoCodes.filter(c => c.trim() === 'DEMO-J30').length;
ok(j30Rows === 2 && demoCodes.length >= 2, 'navigator Demos lists DEMO-J30 × 2 versions (' + j30Rows + ' of ' + demoCodes.length + ' rows: ' + demoCodes.map(c => c.trim()).join(', ') + ')');
await page.screenshot({ path: SHOT + '/projects-navigator.png' });
await page.keyboard.press('Escape');
ok(!(await page.isVisible('[data-testid="projects-navigator"]')), 'Esc closes navigator');
for (const id of ['switcher', 'hdr-home']) { await page.click('[data-testid="' + id + '"]', { modifiers: ['ControlOrMeta'] }); await page.waitForSelector('[data-testid="projects-navigator"]'); ok(await page.locator('[data-testid="switch-menu"]').count() === 0, 'Ctrl/Cmd+click on ' + id + ' opens the window, no menu'); await page.keyboard.press('Escape'); await page.waitForSelector('[data-testid="projects-navigator"]', { state: 'detached' }); }

// Guarded delete
await page.getByTestId("home-shelf-demos").click();
await page.click('[data-testid="project-card-DEMO-J30"] >> text=Delete');
const del = page.locator('.dialog button:text-is("Delete")');
ok(await del.isDisabled(), 'Delete disabled until code typed');
await page.fill('.dialog input', 'demo-j30');
await del.click();
await page.waitForSelector('[data-testid="project-card-DEMO-J30"]', { state: 'detached' });
ok(true, 'typed-code delete removes the project');

// Session survives reload
await page.reload();
await page.waitForSelector('[data-testid="version-picker"]');
ok(await page.isVisible(sw('NEW')), 'reload reopens last project version');

// Project folders shelf: shown only when the dev server's /api/library answers
const SM = await (await fetch(BASE + '/uploads/j12051_2.sm')).text();
const LISTING = { roots: [{ dir: 'C:/P6', count: 4, hidden: 2 }], files: [
  { root: 0, rel: 'A.xer', size: 2048, mtime: 0, cat: 'p6' },
  { root: 0, rel: 'Excel/B.xlsb', size: 2048, mtime: 0, cat: 'excel' },
  { root: 0, rel: 'psplib/j120/j12051_2.sm', size: 2048, mtime: 0, cat: 'psplib' },
  { root: 0, rel: 'psplib/j120/j12051_3.sm', size: 2048, mtime: 0, cat: 'psplib' },
] };
async function shelf(listing) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  await ctx.route('**/api/library', r => listing
    ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(listing) })
    : r.fulfill({ status: 404, body: '' }));
  await ctx.route('**/api/library/file?*', r => r.fulfill({ status: 200, body: SM }));
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(BASE);
  await p.waitForSelector('.gtop');
  await tab(p, 'Projects');
  await p.waitForSelector('text=My projects');
  await p.click('[data-testid="home-shelf-folders"]');
  await p.waitForTimeout(300);
  return { ctx, p, shown: await p.isVisible('[data-testid="folder-library"]') };
}
const none = await shelf(null);
ok(!none.shown, 'folder shelf hidden without /api/library');
await none.ctx.close();
const lib = await shelf(LISTING);
ok(lib.shown, 'folder shelf renders the listing');
ok(/P6\s*1/.test(await lib.p.textContent('[data-testid="lib-cat-p6"]')) && /PSPLIB\s*2/.test(await lib.p.textContent('[data-testid="lib-cat-psplib"]')), 'category counts');
ok(await lib.p.isVisible('text=2 macOS metadata files'), 'hidden metadata files are reported');
ok(await lib.p.isVisible('[data-testid="lib-file-A.xer"]'), 'a file at the top of the folder is listed on opening');
await lib.p.click('[data-testid="lib-cat-excel"]');
ok(await lib.p.isVisible('.pj-lib-sub:text-is("Recent files")') && await lib.p.isVisible('[data-testid="lib-file-B.xlsb"]'), 'a file in a subfolder shows in Recent files under the folder tiles');
ok(/Excel/.test(await lib.p.textContent('[data-testid="lib-file-B.xlsb"] .pj-lib-dir')), 'a recent file names its folder');
await lib.p.click('.pj-lib .yr-files__dir[title="Excel"]');
ok(await lib.p.isVisible('[data-testid="lib-file-B.xlsb"] >> text=binary workbook'), 'unreadable file listed with the reason');
await lib.p.click('[data-testid="lib-cat-psplib"]');
ok(/2 files/.test(await lib.p.textContent('.pj-lib .yr-files__dir[title="psplib"]')), 'a folder tile counts the files of its subfolders');
await lib.p.click('.pj-lib .yr-files__dir[title="psplib"]');
await lib.p.click('.pj-lib .yr-files__dir:has-text("j120")'); // the tile sits under the mouse, and the app tooltip takes its title on hover
ok((await lib.p.textContent('.pj-lib [aria-current="page"]')) === 'j120', 'the breadcrumb ends at the open folder');
await lib.p.click('.pj-lib .yr-folder__crumb:text-is("PSPLIB")');
await lib.p.click('[data-testid="lib-view-all"]');
ok(!(await lib.p.isVisible('.pj-lib .yr-files__dir')) && /psplib/.test(await lib.p.textContent('[data-testid="lib-file-j12051_3.sm"] .pj-lib-dir')), 'All files drops the tiles and names the folder of each row');
await lib.p.click('[data-testid="lib-view-folders"]');
await lib.p.click('.pj-lib .yr-files__dir:has-text("psplib")');
ok(await lib.p.isVisible('.pj-lib .yr-files__dir:has-text("j120")'), 'the breadcrumb goes back up');
await lib.p.click('[data-testid="lib-cat-p6"]');
await lib.p.click('[data-testid="lib-type"]');
ok(await lib.p.isVisible('text=.xer · 1'), 'the type filter lists the extensions of the category with counts');
await lib.p.keyboard.press('Escape');
await lib.p.click('[data-testid="lib-pop-out"]');
await lib.p.waitForSelector('[data-testid="ws-win-F181"] [data-testid="lib-cat-p6"]');
ok(true, 'Pop out opens Project folders in its own window');
ok(!(await lib.p.isVisible('[data-testid="ws-win-F181"] [data-testid="lib-pop-out"]')), 'the window has no Pop out button');
await lib.p.click('[data-testid="ws-close-F181"]');
await lib.p.waitForSelector('[data-testid="ws-win-F181"]', { state: 'detached' });
await lib.p.click('[data-testid="lib-cat-psplib"]');
await lib.p.fill('input[aria-label="Search files"]', 'j12051_3');
ok(await lib.p.isVisible('[data-testid="lib-file-j12051_3.sm"]') && !(await lib.p.isVisible('[data-testid="lib-file-j12051_2.sm"]')), 'search finds a file in any folder of the category');
await lib.p.fill('input[aria-label="Search files"]', 'j12051_2');
await lib.p.click('[data-testid="lib-file-j12051_2.sm"] button:text-is("Open")');
await lib.p.waitForSelector('[data-testid="folder-library"]', { state: 'detached' });
ok(await lib.p.isVisible('text=j12051_2.sm'), 'Open imports the file in place and leaves Projects');
await lib.ctx.close();


if (!process.argv.includes("--projects-only")) {
// ---- floating agent button + drawer ----
for (const name of ['Simulate', 'How it works', 'Drag Lab', 'Data', 'Validation']) {
  await tab(page, name);
  // the floating pill is button.fab; an analysis sub-strip carries its own inline pill with the same testid, and the previous screen's strip can linger (hidden) while a lazy screen loads
  ok(await page.locator('button.fab[data-testid="agent-fab"]').waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false), 'floating agent button on ' + name);
}
await tab(page, 'Simulate');
const fabBox = await page.locator('[data-testid="agent-fab"]').boundingBox();
const footBox = await page.locator('.gbot').boundingBox();
ok(fabBox && footBox && fabBox.y + fabBox.height <= footBox.y + 1, 'floating button sits above the footer');
await page.click('[data-testid="agent-fab"]');
await page.waitForSelector('[data-testid="agent-drawer"]');
await page.click('[data-testid="agent-drawer"] [data-testid="agent-input"]');
await page.keyboard.type('Show critical path');
await page.press('[data-testid="agent-drawer"] [data-testid="agent-input"]', 'Enter');
await page.waitForSelector('[data-testid="agent-drawer"] >> text=critical activities');
await page.click('[data-testid="agent-drawer"] .drawer-x'); // the four-panel centre is narrow: an open drawer would cover the Simulate rails clicked below
await tab(page, 'Agent');
ok(await page.isVisible('text=critical activities'), 'drawer thread is the Agent tab thread');
for (const name of ['Agent', 'Gantt']) { await tab(page, name); ok(!(await page.isVisible('[data-testid="agent-fab"]')), 'no floating button on ' + name); }

// ---- agent tab v2: presets, history, references, network ----
await page.click('[data-testid="switcher"]'); await page.click('[data-testid="switch-construction"]');
await tab(page, 'Agent');
ok(await page.isVisible('[data-testid="agent-presets"]'), 'presets rail');
ok(await page.isVisible('[data-testid="agent-history"]'), 'history rail');
await page.click('[data-testid="agent-presets"] button:has-text("Delay impact")');
const composer = '[data-testid="agent-composer"] [data-testid="agent-input"]';
await page.waitForFunction((sel) => /^Delay #/.test(document.querySelector(sel).innerText), composer, { timeout: 5000 }).catch(() => {});
ok(/^Delay #/.test(await page.innerText(composer)), 'preset fills the composer');
await page.press(composer, 'Enter');
await page.waitForSelector('[data-testid="agent-history"] >> text=Delay impact:');
await page.waitForSelector('text=Edits proposed'); // reply lands after the processing log
ok(await page.isVisible('[data-testid="agent-history"] >> text=Today'), 'history groups by day');
await page.click('[data-testid="agent-history"] button:has-text("+ New")');
ok((await page.locator('[data-testid="agent-history"] .hist-row').count()) >= 1, 'previous chat stays listed after New');
await page.click('[data-testid="agent-history"] .hist-row:has-text("Delay impact:") >> nth=0');
ok(await page.isVisible('text=Edits proposed'), 'reopened chat shows its proposal');
ok(await page.isVisible('.ref-chip'), 'reply carries reference chips');
await page.locator('[role=radio], [role=tab]').filter({ hasText: 'Network' }).first().click();
await page.waitForSelector('[data-testid="agent-network"] circle');
ok((await page.locator('[data-testid="agent-network"] circle').count()) > 1, 'network view draws nodes');


// ---- collapsible rails on every tab ----
for (const [name, id] of [['Simulate', 'sim-left'], ['Simulate', 'sim-right'], ['Agent', 'agent-left'], ['Agent', 'agent-right'], ['Drag Lab', 'drag-left'], ['Data', 'data-left'], ['How it works', 'how-left']]) {
  await tab(page, name);
  const rail = '[data-testid="rail-' + id + '"]';
  await page.waitForSelector(rail);
  const wide = (await page.locator(rail).boundingBox()).width;
  await page.click(rail + ' .rail-toggle');
  const narrow = (await page.locator(rail).boundingBox()).width;
  ok(narrow < 40 && wide > 200, id + ' collapses ' + Math.round(wide) + ' -> ' + Math.round(narrow));
  await page.reload(); await page.waitForSelector('.gtop'); await tab(page, name); await page.waitForSelector(rail); // the lazy screen mounts after the click
  ok(await page.locator(rail + '[data-collapsed="1"]').count() === 1, id + ' stays collapsed after reload');
  await page.click(rail);
  ok(Math.round((await page.locator(rail).boundingBox()).width) === Math.round(wide), id + ' expands back');
}
// ---- Gantt: no agent rail, the agent is the Agent tab of the right dock ----
await tab(page, 'Gantt');
ok(await page.locator('[data-testid="rail-gantt-agent"], [data-testid="pane-open-agent"], [data-testid="pane-close-agent"]').count() === 0, 'Gantt has no second agent rail');
await page.keyboard.press('Control+Alt+KeyA');
await page.waitForSelector('[data-testid="insp-pane-agent"] [data-testid="agent-composer"]');
ok(await page.isVisible('[data-testid="insp-pane-agent"] [data-testid="agent-input"]'), 'Gantt: the right-dock Agent tab holds the agent composer');
// ---- analysis tabs (each section in its own context) ----
if (apiOn) console.log('  SKIP analysis sections: local-mode suite, run it with the API off');
else await runAnalysisChecks(browser, ok, errors);
}
ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
