// Surface crawl: walks the running app the way a user does and lists every control it can reach, with the path that reached it.
// Screens, sub-screens, ribbon groups and their menus, File page, right-click menus, right dock, bottom dock and every feature window.
//   node scripts/surface-crawl.mjs http://localhost:33033 out.json
// Used by test-surface.mjs (docs/registry/README.md, Surface map). Only opens things: it never clicks a delete, reset, close-project or sign-out control.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { openDemoFromSwitcher } from './lib/open-demo.ts';
import { openTab } from './nav-lib.mjs';

const SKIP = /delete|remove|reset|clear|close|logout|sign-?(in|out)|purge|wipe|discard|revoke|hdr-more/i;
// the map must say what it could not check: skipped, failed and timedOut come back with the controls
// a row, an activity or a project id in a test id is data: gt-row-A3 and gt-row-A4 are one control
const TIME_COST_ACTIVITY = /^(tc-cand(?:-crashdur|-ncost|-ccost)?|tc-row-(?:cost|days|measure))-[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+$/;
export const norm = (id) => {
  const candidate = TIME_COST_ACTIVITY.exec(id);
  if (candidate) return candidate[1] + '-*';
  return id.replace(/^file-(bar-|reports-)/, '$1').replace(/-[A-Z]{0,3}\d+$/, '-*').replace(/-(north|south|riverside)[\w-]*$/i, '-*');
};

export async function observeClassicBottomMenu(bottom, collect) {
  const menu = bottom.getByTestId('bp-menu');
  const list = bottom.getByTestId('bp-menu-list');
  await menu.click();
  try {
    await list.waitFor({ timeout: 2500 });
    await collect('classic bottom dock > More');
    await list.getByTestId('bp-menu-custom').click();
    await list.getByRole('menuitemcheckbox').first().waitFor({ timeout: 2500 });
    await collect('classic bottom dock > More > Customise');
  } finally {
    if (await list.isVisible()) await menu.click();
  }
}

export async function observeCategoryFlyouts(page, collect) {
  const all = page.getByTestId('ws-rail-all');
  if (!(await all.isVisible())) return;
  const expand = await all.getAttribute('aria-expanded') !== 'true';
  if (expand) await all.click();
  try {
    const ids = await page.getByTestId(/^ws-rail-cat-/).evaluateAll(nodes => nodes.map(node => node.dataset.testid));
    for (const id of ids) {
      const category = id.slice('ws-rail-cat-'.length);
      await page.getByTestId(id).click();
      await page.getByTestId('ws-fly-' + category).waitFor({ timeout: 2500 });
      await collect('category flyout > ' + category);
      await page.keyboard.press('Escape');
    }
  } finally {
    if (expand) await all.click();
  }
}

export async function observeRegistryWindow(page, id, collect) {
  if (id === 'F05') {
    const window = page.getByTestId('ws-win-F05');
    await window.getByTestId('tab-open').click();
    await window.getByTestId('f05-storage-sel').waitFor({ timeout: 2500 });
    await collect('window F05 > Open from storage');
  }
  if (id === 'U05') {
    const bottom = page.getByTestId('bp-window');
    if (await bottom.getAttribute('data-panel') === 'classic') return;
    await bottom.getByTestId('bp-panel-classic').click();
    try {
      await bottom.getByTestId('bpw-tab-report').waitFor({ timeout: 2500 });
      await collect('window U05 > Bottom panel');
    } finally {
      await bottom.getByTestId('bp-panel-p6').click();
    }
  }
}

export async function observeReportNarrative(page, collect) {
  await page.evaluate(() => new Promise(resolve => {
    window.__wsApp.setState(s => ({ tab: 'reports', sub: { ...s.sub, reports: 'reports' }, menu: null }), resolve);
  }));
  await page.getByTestId('reports').waitFor({ timeout: 5000 });
  const tab = page.getByTestId('rpt-tab-narrative');
  if (await tab.isVisible()) await tab.click();
  await page.getByTestId('narrative').waitFor({ timeout: 2500 });
  await collect('Riverside sample > Reports > Draft narrative');
}

export async function observeSolverList(page, collect) {
  await page.evaluate(() => new Promise(resolve => window.__wsApp.setState({ tab: 'settings', menu: null }, resolve)));
  const settings = page.getByTestId('settings-window');
  await settings.getByTestId('models-tab-bench').click();
  try {
    await settings.getByTestId('quality-tab-solvers').click();
    await settings.getByTestId('solvers-list').waitFor({ timeout: 4000 });
    await collect('Settings > Accuracy & Solvers > Solvers');
  } finally {
    await settings.getByTestId('settings-close').click();
  }
}

export async function observeEmptyLocationChart(page, collect) {
  await page.evaluate(() => {
    const app = window.__wsApp, project = app.project;
    const first = project.activities.find(activity => activity.dur > 0);
    if (!first) throw new Error('The location fixture needs a scheduled activity.');
    const activities = project.activities.map(activity => ({
      ...activity, xs: undefined, xf: undefined,
      name: activity.id === first.id ? 'Prepare Zone A' : activity.name,
    }));
    const ext = { ...project.ext, F72: {} };
    app.setCustom('PRJ', 'Surface location fixture', { ...project, name: 'Surface location fixture', activities, ext }, {});
    app.initDataset('custom', false);
  });
  await page.waitForFunction(() => window.__wsApp.project.name === 'Surface location fixture');
  await page.evaluate(() => window.__wsApp.wsOpen('F72', { tab: 'chart' }));
  await page.getByTestId('ws-win-F72').getByTestId('f72-fill-empty').waitFor({ timeout: 5000 });
  await collect('window F72 > unplaced zone activity');
}

export async function crawl(url, { log = () => {} } = {}) {
  const { chromium } = await import('playwright');
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1920, height: 1080 } });
  await ctx.addInitScript(() => localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })));
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const p = await ctx.newPage(), seen = new Map(), T = id => `[data-testid="${id}"]`, skipped = [], failed = [], timedOut = [];
  const miss = (what) => () => { failed.push(what); };
  p.setDefaultTimeout(4000);
  const collect = async (via) => {
    const ids = await p.$$eval('[data-testid]', elements => elements.filter(e => {
      if (e.getClientRects().length) return true;
      if (!e.childElementCount || getComputedStyle(e).display !== 'contents') return false;
      return [...e.children].some(child => child.getClientRects().length && getComputedStyle(child).visibility === 'visible');
    }).map(e => e.dataset.testid));
    for (const id of ids) { const k = norm(id); if (!seen.has(k)) seen.set(k, via); }
  };
  const app = (f, a) => p.evaluate(f, a).catch(() => null);
  // a control that left the app (a sign-in page, a docs link) or a window left over a screen must not end the walk
  const alive = async () => {
    await p.bringToFront(); for (const q of ctx.pages()) if (q !== p) await q.close().catch(() => {});
    if (await app(() => !!(window.__wsApp && document.querySelector('[data-testid="ws-status"]')))) { await app(() => { const a = window.__wsApp; if (a.wsCloseAll) a.wsCloseAll(); }); return; }
    log('left the app at ' + p.url()); await p.goto(url); await p.waitForSelector(T('ws-status'), { timeout: 60000 }); await p.click(T('switcher')); await p.getByTestId('switch-row-DEMO-RIV').getByRole('menuitem').click(); await p.waitForTimeout(1200);
  };
  const esc = async () => { await p.keyboard.press('Escape').catch(() => {}); await p.mouse.click(960, 700).catch(() => {}); await p.waitForTimeout(60); };
  await p.goto(url); await p.waitForSelector(T('ws-status'), { timeout: 120000 });
  await p.click(T('switcher')); await collect('switcher'); await p.getByTestId('switch-row-DEMO-RIV').getByRole('menuitem').click(); await p.waitForTimeout(1200);

  // every button that opens something inside `scope`: click, collect, close
  const popups = async (scope, via) => {
    const list = await p.$$eval(scope + ' [aria-haspopup][data-testid]', s => s.filter(e => e.getClientRects().length && !e.disabled).map(e => e.dataset.testid));
    for (const id of [...new Set(list)]) {
      if (SKIP.test(id)) { skipped.push(id); continue; }
      await p.click(T(id), { timeout: 1500 }).catch(miss(id));
      await p.waitForTimeout(120); await collect(via + ' > ' + id); await esc();
    }
  };
  const tabs = await app(() => { const a = window.__wsApp; return [...new Set([...document.querySelectorAll('[data-testid^="hdr-item-"], [data-testid^="tab-"]')].map(e => e.dataset.testid.replace(/^(hdr-item|tab)-/, ''))), 'projects', 'dash', 'gantt', 'data', 'agent', 'models', 'timecost', 'assurance', 'forensics', 'risk', 'reports', 'planlab', 'sim', 'how', 'drag', 'valid']; });
  for (const tab of [...new Set(tabs || [])]) {
    await alive();
    await app((t) => window.__wsApp.setState({ tab: t, menu: null }), tab); await p.waitForTimeout(500);
    await collect('screen ' + tab);
    for (const sub of await p.$$eval('[data-testid^="sub-"], [data-testid^="rb-sub-"], [data-testid^="agent-left-"], [data-testid^="agent-right-"], [data-testid^="models-tab-"]', s => s.filter(e => e.getClientRects().length).map(e => e.dataset.testid)).catch(() => [])) {
      await p.click(T(sub), { timeout: 1500 }).catch(miss(sub)); await p.waitForTimeout(250); await collect('screen ' + tab + ' > ' + sub);
    }
    await popups('body', 'screen ' + tab);
  }
  log('screens ' + seen.size);

  await alive(); await app(() => window.__wsApp.setState({ tab: 'gantt', menu: null })); await p.waitForTimeout(800);
  for (const g of await p.$$eval('[data-testid^="hdr-group-"]', s => s.map(e => e.dataset.testid))) {
    await p.click(T(g), { timeout: 2000 }).catch(miss(g)); await p.waitForTimeout(250); await collect('tab ' + g);
    await popups('.ribbon', 'tab ' + g);
    const o = p.locator(T('rb-overflow')); if (await o.count()) { await o.click().catch(() => {}); await p.waitForTimeout(150); await collect('tab ' + g + ' > More'); await esc(); }
    for (const t of ['rb-guided', 'rb-generate']) if (await p.locator(T(t)).count()) {
      await p.click(T(t)).catch(miss(t)); await p.waitForTimeout(250); await collect('tab ' + g + ' > ' + t);
      if (t === 'rb-guided') {
        const projects = p.getByTestId('fuse-tab:projects');
        await projects.click({ timeout: 2000 }).catch(miss('Guided review > Projects'));
        await p.locator('.tbx[data-tb^="fuse.s1-"]').first().waitFor({ state: 'attached', timeout: 2500 }).catch(miss('Guided review project toolbars'));
        await collect('Guided review > Projects');
        const overflow = p.getByTestId('rb-overflow');
        if (await overflow.isVisible()) {
          await overflow.click().catch(miss('Guided review overflow'));
          await p.getByTestId('rb-overflow-pop').waitFor({ timeout: 2500 }).catch(miss('Guided review overflow contents'));
          await collect('Guided review > Projects > More');
          await esc();
        }
      }
      if (await p.getByTestId(t).isVisible()) await p.click(T(t)).catch(() => {});
      await p.waitForTimeout(100);
    }
    await app(() => window.__wsApp.setState({ tab: 'gantt', menu: null })); await p.waitForTimeout(100);
  }
  if (await p.locator(T('hdr-mode')).count()) { await p.click(T('hdr-mode')).catch(miss('hdr-mode')); await p.waitForTimeout(200); await collect('Mode switch'); await esc(); } // the top-bar Mode switch (NAV-003)
  // All toolbars: every group's toolbars at once, as Primavera P6, with each toolbar's button list
  if (await p.locator(T('rb-style')).count()) {
    await p.click(T('rb-style')); await p.locator(T('rb-style-menu') + ' button, ' + T('rb-style-menu') + ' [role=menuitem]').nth(1).click().catch(() => {}); await p.waitForTimeout(500);
    await collect('All toolbars'); await popups('.ribbon', 'All toolbars');
    for (const id of await p.$$eval('[data-testid^="rb-tb-menu-"]', s => s.map(e => e.dataset.testid))) { await p.click(T(id), { timeout: 1200 }).catch(miss(id)); await p.waitForTimeout(80); await collect('All toolbars > ' + id); await esc(); }
    await p.click(T('rb-style')); await p.locator(T('rb-style-menu') + ' button, ' + T('rb-style-menu') + ' [role=menuitem]').nth(0).click().catch(() => {}); await p.waitForTimeout(300);
  }
  // the classic menus: the File page in the shell, the Menus dropdown before it
  if (await p.locator(T('rb-file')).count()) {
    await p.click(T('rb-file'));
    for (const n of await p.$$eval('[data-testid^="file-n-"]', s => s.map(e => e.dataset.testid))) { await p.click(T(n)); await p.waitForTimeout(80); await collect('File > ' + n); }
    await p.click(T('file-back'));
  }
  if (await p.getByTestId('rb-menus-btn').isVisible()) {
    await p.click(T('rb-menus-btn')); await p.waitForTimeout(100);
    const rows = p.locator(T('rb-menus-menu') + ' > [role=menuitem]');
    for (const row of await rows.all()) { await row.hover().catch(miss('Menus hover')); await p.waitForTimeout(120); await collect('Menus'); }
    await esc();
  }
  log('ribbon ' + seen.size);

  // right-click menus of the Gantt, the docks and their tabs
  await alive(); await app(() => window.__wsApp.setState({ tab: 'gantt', menu: null, selection: 'A3' })); await p.waitForTimeout(600);
  await collect('Gantt with a selection');
  for (const [sel, name] of [['[data-testid="gantt-scroll"] >> text=ACTIVITY', 'column header'], [T('gt-row-A3'), 'row'], [T('gt-bar-A3'), 'bar'], [T('ribbon'), 'ribbon'], ['.ws-status', 'status bar']]) {
    await p.click(sel, { button: 'right', timeout: 2000 }).catch(miss('right-click ' + name)); await p.waitForTimeout(200); await collect('right-click ' + name);
    const cols = p.locator(T('gt-menu-columns')); if (await cols.count()) { await cols.click().catch(() => {}); await p.waitForTimeout(500); await collect('right-click ' + name + ' > Columns'); await p.keyboard.press('Escape'); }
    await esc();
  }
  const dockTabs = async prefixes => {
    for (const prefix of prefixes) {
      const tabs = await p.locator(`[data-testid^="${prefix}"]`).evaluateAll(elements =>
        elements.filter(tab => tab.getClientRects().length).map(tab => tab.dataset.testid));
      for (const id of tabs) {
        await p.getByTestId(id).first().click({ timeout: 1500 }).catch(miss(id));
        await p.waitForTimeout(200);
        await collect('dock ' + id);
      }
    }
  };
  await dockTabs(['insp-tab-', 'bp-tab-']);
  const bottom = p.getByTestId('bp-panel'), initiallyOpen = await bottom.isVisible();
  if (!initiallyOpen) await p.keyboard.press('Control+j');
  await bottom.waitFor({ state: 'visible', timeout: 2000 }).catch(miss('bottom dock'));
  for (const mode of ['classic', 'p6']) {
    const switcher = bottom.getByTestId('bp-panel-' + mode);
    if (await switcher.isVisible() && await bottom.getAttribute('data-panel') !== mode) await switcher.click().catch(miss('bottom dock ' + mode));
    await collect('bottom dock ' + mode);
    await dockTabs(['bp-tab-']);
    if (mode === 'classic' && await bottom.getAttribute('data-panel') === 'classic') {
      await observeClassicBottomMenu(bottom, collect).catch(miss('classic bottom dock menu'));
    }
  }
  if (!initiallyOpen && await bottom.isVisible()) await p.keyboard.press('Control+j');
  const navigator = p.getByTestId('nav-panel'), navToggle = p.getByTestId('ws-rail-nav');
  if (!(await navigator.isVisible()) && await navToggle.isVisible()) {
    await navToggle.click().catch(miss('Navigator'));
  }
  if (await navigator.isVisible()) {
    await navigator.getByTestId('nav-body').waitFor({ timeout: 4000 }).catch(miss('Navigator body'));
    await dockTabs(['ws-nav-tab-', 'nav-tab-']);
  }
  await observeCategoryFlyouts(p, collect).catch(miss('category flyouts'));
  log('docks ' + seen.size);

  // every window of the registry
  const feats = await app(() => window.__wsApp._wsFeatureList ? [...window.__wsApp._wsFeatureList].map(f => f.id) : []);
  for (const id of feats || []) {
    if (await app((x) => {
      const a = window.__wsApp;
      a.wsCloseAll?.();
      if (x === 'U04') {
        const activity = a.project.activities.find(row => row.wbs) || a.project.activities[0];
        if (activity) a.wsApi().select([activity.id]);
      }
      a.wsOpen(x);
      return 1;
    }, id) === null) continue;
    // lazy windows take their time: wait for real content, not a fixed pause
    await p.waitForFunction((x) => { const w = document.querySelector('[data-testid="ws-win-' + x + '"] .ws-body'); return !!w && w.innerText.trim().length > 30 && !/^Loading/.test(w.innerText.trim()); }, id, { timeout: 2500 }).catch(() => { timedOut.push(id); });
    await p.waitForTimeout(150); await collect('window ' + id);
    await observeRegistryWindow(p, id, collect).catch(miss('window controls ' + id));
  }
  log('windows ' + seen.size);
  await alive();
  await app(() => window.__wsApp.setState({ tab: 'gantt', menu: null }));
  const modeSwitcher = p.getByTestId('hdr-mode');
  const workspace = p.getByTestId('ws-host');
  for (const mode of ['p6', 'spider']) {
    if (!(await modeSwitcher.isVisible())) break;
    if (await workspace.getAttribute('data-mode') !== mode) {
      await modeSwitcher.click().catch(miss('Mode switch ' + mode));
      const option = p.getByTestId('mode-' + mode);
      if (!(await option.isVisible())) continue;
      await option.click().catch(miss('Mode option ' + mode));
      try {
        await p.locator(T('ws-host') + '[data-mode="' + mode + '"]').waitFor({ timeout: 2500 });
      } catch {
        failed.push('Mode render ' + mode);
        continue;
      }
    }
    await collect('mode ' + mode);
    for (const tab of ['gantt', 'dash', 'timecost', 'risk', 'assurance']) {
      await app(next => window.__wsApp.setState({ tab: next, menu: null }), tab);
      await p.waitForTimeout(250);
      await collect('mode ' + mode + ' > screen ' + tab);
      await popups('.ribbon', 'mode ' + mode + ' > screen ' + tab);
    }
    const addPin = p.getByTestId('hdr-pin-add');
    const morePins = p.getByTestId('hdr-pin-more');
    if (await addPin.isVisible()) await addPin.click().catch(miss('Quick pins ' + mode));
    else if (await morePins.isVisible()) {
      await morePins.click().catch(miss('Quick pins overflow ' + mode));
      await collect('mode ' + mode + ' > Quick pins overflow');
      const addFromOverflow = p.getByTestId('hdr-pin-more-add');
      if (await addFromOverflow.isVisible()) await addFromOverflow.click().catch(miss('Add quick pins ' + mode));
    }
    await collect('mode ' + mode + ' > Add quick pins');
    await p.keyboard.press('Escape');
  }
  log('mode toolbars ' + seen.size);

  await alive();
  if (await workspace.getAttribute('data-mode') !== 'solvarium') {
    await modeSwitcher.click();
    await p.getByTestId('mode-solvarium').click();
    await p.locator(T('ws-host') + '[data-mode="solvarium"]').waitFor({ timeout: 2500 });
  }
  await openDemoFromSwitcher(p, 'SP-ROAD-5');
  await app(() => {
    const a = window.__wsApp;
    a.setState(s => ({ tab: 'timecost', sub: { ...s.sub, timecost: 'crash' }, menu: null }));
  });
  const collectTimeCost = async (id, result, via) => {
    await p.getByTestId(id).click({ timeout: 3000 }).catch(miss(id));
    await p.getByTestId(result).waitFor({ timeout: 3000 }).catch(miss(result));
    await collect(via);
  };
  await p.getByTestId('tc-crash').waitFor({ timeout: 6000 }).catch(miss('priced Crash screen'));
  await collect('priced schedule > Crash');
  await collectTimeCost('tc-low-compare', 'tc-compare', 'priced schedule > Crash > Scenario comparison');
  await collectTimeCost('tc-low-cut', 'tc-accel-open', 'priced schedule > Crash > Manual cut');
  await collectTimeCost('tc-accel-open', 'tc-cut-editor', 'priced schedule > Candidates');
  for (const [view, result] of [['seq', 'tc-seq'], ['log', 'tc-changelog'], ['export', 'tc-accel-export']]) {
    await collectTimeCost('tc-side-' + view, result, 'priced schedule > Candidates > ' + view);
  }
  log('priced schedule ' + seen.size);

  await p.evaluate(() => window.__wsApp.initDataset('construction', false));
  await p.waitForFunction(() => window.__wsApp.state.datasetKey === 'construction');
  for (const [tab, views] of [
    ['risk', ['exposure', 'results', 'register', 'weather', 'costrisk']],
    ['assurance', ['metrics', 'quality', 'parity', 'scorecard', 'benchmark']],
    ['forensics', ['trend', 'eot', 'halfstep', 'tia', 'compare']],
  ]) {
    for (const sub of views) {
      const via = 'Riverside sample > ' + tab + ' > ' + sub;
      await p.evaluate(([tab, sub]) => new Promise(resolve => {
        window.__wsApp.setState(s => ({ tab, sub: { ...s.sub, [tab]: sub }, menu: null }), resolve);
      }), [tab, sub]);
      await p.locator('.an-body > :first-child').first().waitFor({ timeout: 2500 }).catch(miss(via));
      await p.locator('.an-body .ws-loading').waitFor({ state: 'hidden', timeout: 4000 }).catch(miss(via + ' loading'));
      if (await p.locator('.an-body .ws-failed, [data-testid="demo-inputs-error"]').first().isVisible()) failed.push(via + ' demo inputs');
      await collect(via);
      if (tab === 'assurance' && sub === 'metrics') {
        const scheme = p.getByTestId('metric-rail-scheme');
        await scheme.click({ timeout: 2500 }).catch(miss(via + ' Scheme'));
        await p.getByTestId('metric-set-picker').waitFor({ timeout: 2500 }).catch(miss(via + ' Scheme controls'));
        await collect(via + ' > Scheme');
      }
    }
  }
  log('Riverside sample ' + seen.size);

  for (const [tab, sub, ready] of [
    ['assurance', 'cleanse', 'cleanse-neg'],
    ['projects', 'setup', 'tc-ld-chart'],
  ]) {
    const via = 'Riverside sample > ' + tab + ' > ' + sub;
    await p.evaluate(([tab, sub]) => new Promise(resolve => {
      window.__wsApp.setState(s => ({ tab, sub: { ...s.sub, [tab]: sub }, menu: null }), resolve);
    }), [tab, sub]);
    await p.getByTestId(ready).waitFor({ timeout: 4000 }).catch(miss(via));
    await collect(via);
  }

  await observeReportNarrative(p, collect).catch(miss('Riverside Reports narrative'));
  await p.evaluate(() => new Promise(resolve => {
    window.__wsApp.setState(s => ({ tab: 'reports', sub: { ...s.sub, reports: 'monthly' }, menu: null }), resolve);
  }));
  await p.getByTestId('fx-monthly-mip').waitFor({ timeout: 4000 }).catch(miss('Riverside Monthly report'));
  await collect('Riverside sample > Reports > Monthly');

  await p.evaluate(() => window.__wsApp.wsOpen('F36', { kind: 'baseline' }));
  await p.getByTestId('ws-win-F36').getByTestId('f36-open-f05').waitFor({ timeout: 4000 }).catch(miss('Riverside F36 without baseline'));
  await collect('Riverside sample > F36 without baseline');
  await alive();

  await openTab(p, 'Dashboard').catch(miss('Riverside Dashboard navigation'));
  const dashMore = p.getByTestId('dash-more');
  await dashMore.waitFor({ timeout: 5000 }).catch(miss('Riverside Dashboard'));
  if (await dashMore.isVisible()) {
    await collect('Riverside sample > Dashboard');
    if (await dashMore.getAttribute('aria-expanded') !== 'true') await dashMore.click().catch(miss('Dashboard More'));
    await p.getByTestId('dash-recalc').waitFor({ timeout: 2500 }).catch(miss('Dashboard More controls'));
    await collect('Riverside sample > Dashboard > More');
  }
  await observeSolverList(p, collect).catch(miss('Settings solvers'));
  await observeEmptyLocationChart(p, collect).catch(miss('F72 without location fields'));

  await b.close();
  return { controls: Object.fromEntries([...seen].sort(([a], [z]) => a.localeCompare(z))), skipped: [...new Set(skipped)], failed: [...new Set(failed)], timedOut };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [url, out] = process.argv.slice(2);
  const r = await crawl(url, { log: (m) => console.log(m) });
  fs.writeFileSync(out, JSON.stringify(r.controls, null, 0));
  console.log(Object.keys(r.controls).length + ' controls; skipped ' + r.skipped.length + ', failed ' + r.failed.join(' ') + ', timed out ' + r.timedOut.join(' '));
}
