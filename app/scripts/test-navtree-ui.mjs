// E-07 UI smoke: the Navigation switch (Grouped ribbon | Project tree) in the tab row, the tree of Projects / Portfolios / Documents and its launcher pane, on SYNTHETIC projects
// created in the test (the demo plan under three names). Persisted choice, ribbon back, keyboard, failed project with Retry / Hide, locked launcher, narrow window.
// Usage: UI_URL=http://localhost:33517 node scripts/test-navtree-ui.mjs   (PLAYWRIGHT_BROWSERS_PATH set like the other UI suites)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33517';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const sel = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const errors = [];

// COMBO02 cannot be read while __failOpen is on (a page reload drops the stub: call again)
const stub = (pg) => pg.evaluate(() => {
  const app = window.__wsApp, bad = (app.state.projRows.find(p => p.code === 'C2').cutoffs[0] || {}).id, orig = app.projApi.loadVersion.bind(app.projApi);
  window.__failOpen = true;
  app.projApi.loadVersion = async (cid) => { if (window.__failOpen && cid === bad) throw new Error('COMBO02: the file could not be read'); return orig(cid); };
});
// the harness overlay would cover the header: hide it; keep the windows the launchers ask for
const prep = async (pg) => { await pg.waitForSelector('[data-ws-harness]', { timeout: 30000 }); return pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = 'none'; window.__opened = []; window.addEventListener('airl-ws-open', e => window.__opened.push(e.detail)); }); };
async function start(ctx, seed = true) {
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  await pg.goto(new URL('/ws-harness.html?f=F74#tab=gantt', BASE).href);
  await pg.waitForSelector('[data-ws-harness] .c11', { timeout: 30000 });
  await prep(pg);
  if (seed) await pg.evaluate(async () => {
    const app = window.__wsApp, base = JSON.parse(JSON.stringify(app.project));
    for (const [code, name] of [['BR', 'Bridge'], ['RD', '1km_road'], ['C2', 'COMBO02']]) await app.projApi.createProject({ code, name, project: base });
    await app.projLoad(); await new Promise(r => setTimeout(r, 300));
  });
  await stub(pg);
  return pg;
}
const tab = (pg) => pg.evaluate(() => window.__wsApp.state.tab);
const useTree = async (pg) => { await pg.click(sel('nav-mode-tree')); await pg.waitForSelector(sel('navtree')); };

try {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 } });
  await ctx.addInitScript(() => { try { if (!localStorage.getItem('schedmate.onboarding.local')) localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const pg = await start(ctx);

  console.log('The switch');
  await pg.waitForSelector(sel('nav-mode'));
  ok(await pg.locator(sel('ribbon')).count() === 1 && await pg.locator(sel('navtree')).count() === 0, 'the grouped ribbon is the default');
  
  eq(await pg.$$eval(sel('nav-mode') + ' button', b => b.map(x => [x.textContent, x.getAttribute('aria-label'), x.getAttribute('aria-pressed')])), [['', 'Grouped ribbon', 'true'], ['', 'Project tree', 'false']], 'two icon-only choices (meaning in aria-label), the ribbon pressed');
  ok(await pg.locator(sel('hdr-group-plan')).count() === 1, 'the ribbon group tabs are there');
  ok(await pg.locator(sel('nav-mode-new')).count() === 0 && (await pg.innerText(sel('nav-mode'))).trim() === '', 'no Navigation label and no NEW badge');
  ok(await pg.locator(sel('ws-sb-navcounts')).count() === 0, 'the status bar has no open-projects readout while the ribbon is shown');
  await useTree(pg);
  ok(await pg.locator(sel('ribbon')).count() === 0 && await pg.locator(sel('hdr-group-plan')).count() === 0, 'the tree replaces the ribbon and its group tabs');
  ok(await pg.locator(sel('rb-controls')).count() === 1, 'Controls stays reachable (icon in the top row)');
  eq(await pg.evaluate(() => localStorage.getItem('solv.navmode')), 'tree', 'the choice is saved');
  await pg.evaluate(async () => { await window.__wsApp.projLoad(); });
  eq((await pg.innerText(sel('ws-sb-navcounts'))).replace(/\s+/g, ' ').trim(), '4 projects open · 1 portfolio', 'the status bar counts the open projects and portfolios');
  ok(await pg.locator(sel('nt-tool-new')).count() === 1 && await pg.locator(sel('nt-tool-open')).count() === 1, 'New and Open sit above the tree');
  await pg.click(sel('nt-tool-open')); eq(await tab(pg), 'projects', 'Open goes to the Projects home'); await pg.click(sel('nav-mode-ribbon')); await useTree(pg);
  await pg.evaluate(() => { location.hash = '#tab=gantt'; });
  await pg.waitForFunction(() => window.__wsApp.state.tab === 'gantt');
  await pg.reload(); await prep(pg);
  await pg.waitForSelector(sel('navtree'), { timeout: 30000 }).catch(async error => {
    const restored = await pg.evaluate(() => ({
      tab: window.__wsApp.state.tab,
      choice: localStorage.getItem('solv.navmode'),
      treeSelected: document.querySelector('[data-testid="nav-mode-tree"]')?.getAttribute('aria-pressed'),
      windows: Object.values(window.__wsApp.state.ws?.wins || {}).map(win => win.featureId || win.fid),
    }));
    console.log('After reload:', restored);
    throw error;
  });
  await pg.waitForFunction(() => window.__wsApp.state.projRows.length >= 3); await stub(pg);
  ok(true, 'and it survives a reload');
  await pg.click(sel('nav-mode-ribbon')); await pg.waitForSelector(sel('ribbon'));
  ok(await pg.locator(sel('navtree')).count() === 0 && await pg.getAttribute(sel('nav-mode-ribbon'), 'aria-pressed') === 'true', 'the ribbon is one click away');
  await useTree(pg);
  await pg.evaluate(async () => { await window.__wsApp.projLoad(); });

  console.log('The tree');
  eq(await pg.$$eval('[data-testid^="nt-count-"]', e => e.map(x => [x.getAttribute('data-testid').slice(9), x.textContent])), [['projects', '4'], ['portfolios', '1'], ['documents', '0']], 'three headings with their counts (3 saved projects and the plan on screen)');
  ok(await pg.locator(sel('nt-tree') + '[role=tree]').count() === 1 && await pg.locator('[role=treeitem]').count() >= 7, 'a tree with treeitems');
  eq(await pg.locator(sel('nt-p-current')).getAttribute('data-state'), 'open', 'the plan on screen is listed first and marked open');
  ok(/30/.test(await pg.innerText(sel('nt-p-current'))), 'with its activity count');
  eq(await pg.getAttribute(sel('nt-pane'), 'data-kind'), 'project', 'the pane follows the selection');
  const groups = await pg.$$eval('[data-testid^="nt-grp-"]', e => e.map(x => x.getAttribute('data-testid').slice(7)));
  eq(groups, ['diagrams', 'actlinks', 'resources', 'cost', 'materials', 'assignments', 'calendars', 'performance', 'filters', 'templates', 'risk', 'other', 'structures', 'more'], 'the launcher groups are those of the project window, More tools last');
  eq(await pg.$$eval('.nt-card h4', e => e.slice(0, 3).map(x => x.textContent.replace(/[−+]/, ''))), ['Diagrams', 'Activities, links', 'Resources'], 'with their titles');
  ok(/^Project /.test(await pg.innerText(sel('nt-title'))), 'the pane head reads Project <name>');
  const icons = await pg.$$eval('.nt-l:not(.locked) svg.ti', e => e.map(x => x.innerHTML)); const seenI = {}; (await pg.$$eval('.nt-l:not(.locked)', e => e.map(x => [x.getAttribute('data-testid'), x.querySelector('svg.ti').innerHTML]))).forEach(([id, h]) => { (seenI[h] = seenI[h] || []).push(id); });
  ok(icons.length >= 55 && new Set(icons).size === icons.length, 'every launcher has its own coloured icon (' + icons.length + ' launchers, ' + new Set(icons).size + ' pictures)' + Object.values(seenI).filter(a => a.length > 1).join(' = '));
  eq(await pg.$$eval('.nt-row svg.ti', e => new Set(e.map(x => x.innerHTML)).size), 3, 'a folder, the open project and the portfolio row have different icons');
  ok(!/spider/i.test(await pg.innerText(sel('navtree')) + await pg.innerText(sel('nav-mode'))), 'no word of another product in the tree, the pane or the switch');
  ok((await pg.evaluate(() => getComputedStyle(document.querySelector('.nt-ls')).gridTemplateColumns)).split(' ').length >= 5, 'at least five columns in the tree window at 1560 px (the window is narrower than the old band)');
  await pg.click(sel('nt-gt-diagrams'));
  ok(await pg.locator(sel('nt-grp-diagrams') + ' .nt-l').count() === 0 && await pg.getAttribute(sel('nt-gt-diagrams'), 'aria-expanded') === 'false', 'a group title folds its launchers');
  await pg.click(sel('nt-gt-diagrams'));
  ok(await pg.locator(sel('nt-grp-diagrams') + ' .nt-l').count() >= 7, 'and opens them again');
  ok(await pg.locator(sel('nt-go-gantt')).count() === 1 && await pg.locator(sel('nt-go-dash')).count() === 1, 'every screen has a launcher');
  await pg.click(sel('nt-go-sim'));
  eq(await tab(pg), 'sim', 'a launcher opens its screen');
  await pg.evaluate(() => window.__wsApp.wsOpen('U13')); // the Simulate screen minimises floating windows; the tree comes back like any window
  eq(await pg.locator(sel('nt-go-sim')).getAttribute('class'), 'nt-l on', 'and is marked');

  console.log('A saved project, a portfolio, a document');
  await pg.click(sel('nt-p-' + await pg.evaluate(() => window.__wsApp.state.projRows.find(p => p.code === 'BR').id)));
  eq(await pg.locator('[data-testid^="nt-p-"][aria-selected=true]').count(), 1, 'one row selected');
  ok(/Bridge/.test(await pg.innerText('.nt-ph')) && /Version/.test(await pg.innerText('.nt-ph')), 'the pane head names the project and its version');
  await pg.dblclick(sel('nt-p-' + await pg.evaluate(() => window.__wsApp.state.projRows.find(p => p.code === 'BR').id)));
  await pg.waitForFunction(() => window.__wsApp.state.tab === 'gantt', null, { timeout: 15000 });
  ok(await pg.evaluate(() => window.__wsApp.projActive() && window.__wsApp.projActive().project.code === 'BR'), 'double-click opens the project on its default view (Gantt)');
  eq(await pg.getAttribute(sel('nt-p-' + await pg.evaluate(() => window.__wsApp.projActive().project.id)), 'data-state'), 'open', 'the open project is marked');
  await pg.click(sel('nt-f-all'));
  eq(await pg.getAttribute(sel('nt-pane'), 'data-kind'), 'portfolio', 'a portfolio shows its own launchers');
  eq(await pg.$$eval('[data-testid^="nt-win-F75"]', e => e.map(x => x.getAttribute('data-testid'))), ['nt-win-F75-pbs', 'nt-win-F75-gantt', 'nt-win-F75-links', 'nt-win-F75-dash'], 'the PBS table, Projects Gantt, Links and Dashboard');
  await pg.click(sel('nt-win-F75-links'));
  await pg.waitForSelector(sel('ws-win-F75'), { timeout: 15000 });
  eq(await pg.evaluate(() => window.__opened.filter(o => o.id === 'F75').pop()), { id: 'F75', props: { tab: 'links' } }, 'a portfolio launcher opens the programme window on that tab');
  await pg.evaluate(() => { const e = new CustomEvent('x'); localStorage.setItem('schedmate.reports.recent', JSON.stringify([{ report: 'weekly', name: 'Weekly look-ahead.pdf', ok: true, at: '2026-10-12T08:00:00Z' }, { report: 'dcma', name: null, ok: false, error: 'no space' }])); });
  await pg.click(sel('nav-mode-ribbon')); await useTree(pg);
  eq(await pg.innerText(sel('nt-count-documents')), '2', 'a document is a report exported from this browser');
  await pg.click(sel('nt-d-0'));
  eq(await pg.getAttribute(sel('nt-pane'), 'data-kind'), 'document', 'the pane shows a document');
  ok(/Reports/.test(await pg.innerText(sel('nt-open-default'))), 'with a way to open Reports');

  console.log('Failed project');
  const bad = await pg.evaluate(() => window.__wsApp.state.projRows.find(p => p.code === 'C2').id);
  await pg.dblclick(sel('nt-p-' + bad));
  await pg.waitForSelector(sel('nt-err-' + bad));
  ok(/Failed to open/.test(await pg.innerText(sel('nt-failed-' + bad))), 'a project that fails to open stays in the list, marked');
  ok(/could not be read/.test(await pg.innerText(sel('nt-err-' + bad))), 'with its reason in text');
  eq(await pg.getAttribute(sel('nt-err-' + bad), 'role'), 'alert', 'announced as an alert');
  ok(await pg.locator(sel('nt-open-default')).isDisabled(), 'Open default view is off for it (the reason is its title)');
  { const ls = pg.locator('.nt-pane .nt-l'), n = await ls.count(), off = await pg.$$eval('.nt-pane .nt-l', e => e.filter(x => x.getAttribute('aria-disabled') === 'true' && /could not be read/.test(x.title)).length);
    ok(n > 10 && off === n, 'every launcher of the failed project is locked with the reason (' + off + ' of ' + n + ')');
    const t0 = await tab(pg); await pg.click(sel('nt-go-sim'), { force: true }); await pg.waitForTimeout(400);
    ok(await tab(pg) === t0 && await pg.locator(sel('nt-err-' + bad)).count() === 1, 'a locked launcher opens nothing and does not retry'); }
  eq(await pg.innerText(sel('nt-hide-' + bad)), 'Remove', 'the row offers Remove (from the list only)');
  await pg.click(sel('nt-retry-' + bad));
  await pg.waitForTimeout(500);
  ok(await pg.locator(sel('nt-err-' + bad)).count() === 1, 'Retry fails again while the file is unreadable');
  await pg.evaluate(() => { window.__failOpen = false; });
  await pg.click(sel('nt-retry-' + bad));
  await pg.waitForFunction((id) => !document.querySelector('[data-testid="nt-err-' + id + '"]'), bad, { timeout: 15000 });
  ok(await pg.evaluate(() => window.__wsApp.projActive().project.code === 'C2'), 'Retry opens it once it can be read');
  await pg.evaluate(() => { window.__failOpen = true; });
  const rd = await pg.evaluate(() => window.__wsApp.state.projRows.find(p => p.code === 'RD').id);
  await pg.dblclick(sel('nt-p-' + rd)); await pg.waitForTimeout(600); // opens fine
  await pg.dblclick(sel('nt-p-' + bad)); await pg.waitForSelector(sel('nt-hide-' + bad));
  await pg.click(sel('nt-hide-' + bad));
  ok(await pg.locator(sel('nt-p-' + bad)).count() === 0, 'Remove takes it off the tree');
  ok(await pg.evaluate((id) => window.__wsApp.state.projRows.some(p => p.id === id), bad), 'nothing is deleted');

  console.log('Keyboard');
  await pg.focus(sel('nt-s-projects'));
  await pg.keyboard.press('ArrowDown');
  ok(await pg.evaluate(() => document.activeElement.getAttribute('data-nt-key').startsWith('p:')), 'ArrowDown moves to the next row');
  await pg.keyboard.press('End');
  eq(await pg.evaluate(() => document.activeElement.getAttribute('data-nt-key')), 'd:1', 'End goes to the last row');
  await pg.keyboard.press('Home');
  await pg.keyboard.press('ArrowLeft');
  eq(await pg.getAttribute(sel('nt-s-projects'), 'aria-expanded'), 'false', 'ArrowLeft closes an open heading');
  ok(await pg.locator('[data-testid^="nt-p-"]').count() === 0, 'its items leave the walk');
  await pg.keyboard.press('ArrowRight');
  eq(await pg.getAttribute(sel('nt-s-projects'), 'aria-expanded'), 'true', 'ArrowRight opens it');
  await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('Enter');
  await pg.waitForFunction(() => window.__wsApp.state.tab === 'gantt', null, { timeout: 15000 });
  ok(true, 'Enter opens the default view');
  const tips = await pg.$$eval('[data-testid^="nt-"], [data-testid^="nav-mode"]', e => e.filter(x => /^(BUTTON|INPUT|SELECT)$/.test(x.tagName) && !x.hasAttribute('tabindex') && !x.getAttribute('title') && !x.textContent.trim()).map(x => x.getAttribute('data-testid')));
  eq(tips, [], 'every button without a visible label has a title');

  console.log('Narrow window');
  await pg.setViewportSize({ width: 700, height: 900 });
  await pg.waitForTimeout(300);
  eq((await pg.evaluate(() => getComputedStyle(document.querySelector('[data-testid="navtree"]')).gridTemplateColumns)).split(' ').length, 1, 'below 760 px the launchers move under the tree');
  { const w = await pg.evaluate(() => [document.querySelector('.nt-pane').getBoundingClientRect().width, getComputedStyle(document.querySelector('.nt-ls')).gridTemplateColumns.split(' ').length]); ok(w[1] < 7, 'and the icon grid reflows to fewer than seven columns (pane ' + Math.round(w[0]) + ' px, ' + w[1] + ' columns)'); }
  
  ok(await pg.locator(sel('nav-mode-ribbon')).isVisible(), 'the switch stays on screen, so the ribbon is reachable');
  await pg.setViewportSize({ width: 1560, height: 1000 });

  console.log('Edition lock');
  await pg.evaluate(() => localStorage.setItem('airl.edition.v1', JSON.stringify({ edition: 'lite' })));
  await pg.click(sel('nav-mode-ribbon')); await useTree(pg);
  await pg.click(sel('nt-s-projects')); await pg.click(sel('nt-s-projects')); // re-render
  const lockId = await pg.evaluate(() => (document.querySelector('[data-testid^="nt-lock-"]') || {}).dataset ? document.querySelector('[data-testid^="nt-lock-"]').dataset.testid : '');
  ok(/^nt-lock-F\d+$/.test(lockId), 'an edition-locked launcher shows its lock and tag: ' + lockId);
  if (lockId) {
    const btn = pg.locator('button:has([data-testid="' + lockId + '"])');
    eq(await btn.getAttribute('aria-disabled'), 'true', 'it stays focusable (aria-disabled, not removed)');
    ok(/not in your edition/i.test(await btn.getAttribute('title')), 'and says why on hover');
    await btn.click({ force: true }); await pg.waitForSelector(sel('ws-edition-locked'), { timeout: 15000 });
    ok(true, 'a click opens the locked screen');
  }
  await pg.close(); await ctx.close();

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
} catch (e) { console.log('  ✗ ' + (e && e.stack || e)); fails++; }
await browser.close();
console.log(`test-navtree-ui: ${fails} failed`);
process.exitCode = fails ? 1 : 0;
