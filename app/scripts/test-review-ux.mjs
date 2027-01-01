// UI smoke for the 2026-10-05 strict review, track ux (T-02-07): the Gantt gets the screen, the deep links work, the header and the
// status bar stay readable, the planner vocabulary reaches the palette, and the empty states say what to do next.
// Usage: dev server on :33124 (or UI_URL=...), then  node scripts/test-review-ux.mjs   [SHOTS=<dir> TAG=after saves screenshots]
import { chromium } from 'playwright';
import { readFileSync } from 'fs';
import { openTab } from './nav-lib.mjs';
import { openDemoFromSwitcher } from './lib/open-demo.ts';

const BASE = process.env.UI_URL || 'http://localhost:33124';
const SHOTS = process.env.SHOTS || '', TAG = process.env.TAG || 'after'; // SHOTS e.g. ../docs/reviews/shots/ux/
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const src = (p) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8');

// ---------------------------------------------------------------- static wiring (no browser)
console.log('static');
{
  const { searchCommands } = await import('../src/workspace/logic/commands.js');
  const { ALIASES } = await import('../src/workspace/logic/paletteAliases.ts');
  ok(Array.isArray(ALIASES) && ALIASES.length >= 8, 'the palette has a planner alias table (' + (ALIASES || []).length + ')');
  const cmds = [{ id: 'open:F85', label: 'Health checks', groupLabel: 'Screens', keywords: [] }, { id: 'open:F80', label: 'Scenarios', groupLabel: 'Screens', keywords: [] }, { id: 'critical-path', label: 'Critical path (show the longest path)', groupLabel: 'Rows', keywords: [] }];
  const { withAliases } = await import('../src/workspace/logic/paletteAliases.ts');
  const hit = (q) => searchCommands(withAliases(cmds), q).map(r => r.cmd.id);
  ok(hit('dcma')[0] === 'open:F85' && hit('14 point')[0] === 'open:F85' && hit('jalur kritis')[0] === 'critical-path' && hit('longest path')[0] === 'critical-path', 'DCMA / 14 point find the health checks; longest path and jalur kritis the critical path');
  ok(hit('what-if')[0] === 'open:F80' && hit('skenario')[0] === 'open:F80', 'what-if (and the Indonesian word) find Scenarios');
  const rv = await import('../src/workspace/logic/rightViews.ts');
  ok(typeof rv.shownRightRows === 'function' && rv.shownRightRows(() => true).every(r => r.id), 'FEAT-26: the right-pane chooser lists only views that have a window');
  ok(!/demos · versions are data-date snapshots · \{open \? 'open ' \+ open\.code : 'none open'\}/.test(src('projects/ProjectsTab.tsx')), 'UX-11: the Projects header no longer says "none open" from the store row alone');
}

const browser = await chromium.launch();
const fresh = async (w, h, { onboarding = 'skip' } = {}) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  if (onboarding === 'skip') await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg._errors = []; pg.on('pageerror', e => pg._errors.push(e.message));
  return pg;
};
const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + 'ux-' + name + '-' + TAG + '.png' }); };
const visibleRows = (pg) => pg.evaluate(() => {
  const sc = document.querySelector('[data-testid="gantt-scroll"]'); if (!sc) return 0;
  const s = sc.getBoundingClientRect();
  return [...document.querySelectorAll('[data-testid^="gt-row-"], [data-testid="gantt-group-row"]')].filter(r => { const b = r.getBoundingClientRect(); return b.height > 0 && b.top >= s.top && b.bottom <= s.bottom + 1; }).length;
});

// ---------------------------------------------------------------- UX-01 / UX-12: the Gantt gets the vertical space
for (const [w, h, min] of [[1440, 900, 11], [1280, 800, 8], [1024, 768, 6]]) {
  console.log('UX-01 Gantt at ' + w + 'x' + h);
  const pg = await fresh(w, h);
  await pg.goto(BASE); await pg.waitForSelector('.gtop');
  await openTab(pg, 'Gantt'); await pg.waitForSelector('[data-testid="gantt-scroll"]'); await pg.waitForTimeout(900);
  const top = await pg.evaluate(() => Math.round(document.querySelector('[data-testid^="gt-row-"]').getBoundingClientRect().top));
  const n = await visibleRows(pg);
  ok(n >= min, 'at least ' + min + ' rows visible (' + n + ', first row at y=' + top + ')');
  ok(await pg.locator('[data-testid="fuse-strip"]').count() === 0, 'the Fuse strip shows only with Guided review on (Analyse > rb-guided, ADR 0009)');
  ok(await pg.locator('[data-testid="gantt-playbar"]').count() === 0 && await pg.locator('[data-testid="gantt-play-strip"]').count() === 1, 'Playback is a closed strip until opened');
  const hdr = await pg.evaluate(() => { const ks = [...document.querySelectorAll('[data-testid="kpi-chips"] .kc')].filter(e => e.offsetWidth), lv = document.querySelector('[data-testid="level-airl"]'); const last = ks[ks.length - 1]; return { n: ks.length, gap: last && lv ? Math.round(lv.getBoundingClientRect().left - last.getBoundingClientRect().right) : null, clip: ks.filter(e => e.scrollWidth > e.clientWidth + 1).length }; });
  ok(hdr.n >= (w >= 1280 ? 3 : 1) && hdr.clip === 0, 'UX-09: ' + hdr.n + ' KPI cells in the status bar, none clipped');
  await shot(pg, '01' + (w === 1440 ? '' : '-' + w));
  if (w === 1440) {
    await pg.click('[data-testid="gantt-play-strip"]');
    ok(await pg.locator('[data-testid="gantt-playbar"]').count() === 1, 'opening the strip shows the playback controls');
    await pg.click('[data-testid="gantt-play-strip"]');
    // ribbon Level docks the calculation report: the grid keeps its rows
    await pg.click('[data-testid="hdr-group-schedule"]'); await pg.click('[data-testid="bar-tb-calc-level"]');
    await pg.waitForSelector('[data-testid="ws-win-F10"]', { timeout: 15000 }); await pg.waitForTimeout(1200);
    const n2 = await visibleRows(pg);
    ok(n2 >= 10, 'after ribbon Level with the report docked, the grid still shows >= 10 rows (' + n2 + ')');
    await shot(pg, '01-leveled');
    // UX-09: KPI chips do not overflow, Search keeps its accessible name
    const over = await pg.evaluate(() => [...document.querySelectorAll('[data-testid="kpi-chips"] .kc')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.dataset.testid));
    ok(over.length === 0, 'UX-09: no KPI chip overflows after levelling (' + over.join(',') + ')');
    const s = await pg.evaluate(() => { const b = document.querySelector('[data-testid="hdr-search"]'); return { name: b.getAttribute('aria-label'), clip: b.scrollWidth > b.clientWidth + 1 }; });
    ok(s.name && !s.clip, 'UX-09: Search is not clipped and keeps its name');
    ok(!(await pg.isVisible('[data-testid="kpi-action"]')), 'UX-09: below 1600 px "Ask agent to accelerate" sits in the Optimize menu, not the header');
    await shot(pg, '09');
    // UX-23: status bar items are separate
    // four-panel status bar (the mock): items are cells split by hairlines, as Primavera P6; measured as the room to the next item on the right
    const sb = await pg.evaluate(() => ['ws-sb-auto', 'ws-sb-windows'].map(id => { const e = document.querySelector('[data-testid="' + id + '"]'); if (!e) return null; const r = e.getBoundingClientRect(); const next = [...document.querySelectorAll('.ws-status *')].filter(x => !e.contains(x) && !x.contains(e) && x.getBoundingClientRect().width > 0 && x.getBoundingClientRect().left >= r.right - 0.5).map(x => x.getBoundingClientRect().left - r.right); return next.length ? Math.round(Math.min(...next)) : 99; }));
    ok(sb.every(x => x != null && x >= 0), 'UX-23: auto-recalc and the window count stand apart from the next item (' + sb.join(', ') + ' px)');
    // UX-16: the selection bar stays inside the Gantt pane
    await pg.click('[data-testid="gt-bar-A3"]');
    await pg.waitForSelector('[data-testid="wq-mini-toolbar"]', { timeout: 5000 }).catch(() => {});
    await pg.waitForTimeout(400);
    const mt = await pg.evaluate(() => { const m = document.querySelector('[data-testid="wq-mini-toolbar"]'), g = document.querySelector('[data-testid="gantt-scroll"]'); if (!m || !g) return null; const a = m.getBoundingClientRect(), b = g.getBoundingClientRect(); return { inside: a.left >= b.left - 1 && a.right <= b.right + 1, a: [a.left, a.right], b: [b.left, b.right] }; });
    ok(mt && mt.inside, 'UX-16: the selection bar stays within the Gantt pane ' + JSON.stringify(mt));
    await shot(pg, '16');
    // UX-22: truncated names carry a tooltip
    const bare = await pg.evaluate(() => [...document.querySelectorAll('[data-testid="gantt-scroll"] span')].filter(e => e.children.length <= 1 && e.scrollWidth > e.clientWidth + 1 && !e.title && !e.closest('[title]')).map(e => e.innerText).slice(0, 5));
    ok(bare.length === 0, 'UX-22: every truncated name has a tooltip (' + bare.join(' | ') + ')');
    // UX-13: a screen switch tucks the floating windows away
    await pg.evaluate(() => { const r = document.getElementById('root'); let n = r[Object.keys(r).find(k => k.startsWith('__reactContainer'))].child; while (n && !(n.stateNode && n.stateNode.wsOpen)) n = n.child; window.__app = n.stateNode; window.__app.wsOpen('F66'); });
    await pg.waitForSelector('[data-testid="ws-win-F66"]', { timeout: 15000 });
    await openTab(pg, 'Validation'); await pg.waitForTimeout(800);
    ok(!(await pg.isVisible('[data-testid="ws-win-F66"]')) && await pg.locator('[data-testid="ws-restore-F66"]').count() === 1, 'UX-13: switching screen minimises the float to the tray');
  }
  ok(pg._errors.length === 0, 'no page errors ' + pg._errors.slice(0, 2).join(' | '));
  await pg.context().close();
}

{
  const pg = await fresh(1024, 768);
  const dock = pg.getByTestId('bp-panel');
  const general = pg.getByTestId('bp-tab-general');
  const height = () => dock.evaluate(el => Math.round(el.getBoundingClientRect().height));
  const waitForHeight = (min, max = min) => pg.waitForFunction(([lo, hi]) => {
    const h = document.querySelector('[data-testid="bp-panel"]')?.getBoundingClientRect().height;
    return h >= lo && h <= hi;
  }, [min, max], { timeout: 8000 });
  const dismissSuggestion = async () => {
    const dismiss = pg.getByTestId('ol-rec-dismiss');
    if (await dismiss.isVisible()) await dismiss.click();
    const notice = pg.getByTestId('toast').getByRole('button', { name: 'Dismiss', exact: true }).first();
    if (await notice.isVisible()) await notice.click();
  };
  const reloadGantt = async () => {
    await pg.reload();
    await pg.locator('.gtop').waitFor();
    await openTab(pg, 'Gantt');
    await dock.waitFor();
  };
  await pg.goto(BASE);
  await pg.locator('.gtop').waitFor();
  await openTab(pg, 'Gantt');
  await waitForHeight(66);
  await dismissSuggestion();
  const blockedDockActions = await dock.locator('.ws-bp-sel button, .ws-bp-tabs > button').evaluateAll(buttons =>
    buttons.filter(button => {
      const { x, y, width, height } = button.getBoundingClientRect();
      return !button.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    }).map(button => button.dataset.testid || button.title)
  );
  ok(blockedDockActions.length === 0, 'all compact dock actions accept a pointer hit (' + blockedDockActions.join(', ') + ')');
  await pg.getByTestId('bp-menu').click();
  const more = pg.getByTestId('bp-menu-p6');
  const menuBounds = await more.boundingBox();
  ok(menuBounds && menuBounds.y >= 0 && menuBounds.y + menuBounds.height <= 768, 'the compact dock menu opens inside the viewport');
  await more.click();
  await pg.getByTestId('p6bp-tabs-dlg').waitFor();
  await pg.getByTestId('p6bp-tabs-cancel').click();

  await general.focus();
  ok(await general.evaluate(el => el === document.activeElement), 'General accepts keyboard focus in the compact dock');
  await pg.keyboard.press('Shift+F10');
  await pg.getByTestId('p6bp-menu').waitFor();
  ok(await pg.getByTestId('p6bp-hide').evaluate(el => el === document.activeElement), 'Shift+F10 opens the focused dock context menu');
  await pg.keyboard.press('Escape');
  await general.focus();
  await pg.keyboard.press('Enter');
  await waitForHeight(130);
  ok(await dock.locator('.ws-bp-body').isVisible(), 'Enter opens the General body at its normal height');
  await reloadGantt();
  await waitForHeight(66);
  await dismissSuggestion();

  const row = pg.getByTestId('gt-row-A3');
  await row.click({ position: { x: 25, y: 10 } });
  await waitForHeight(130);
  ok((await pg.getByTestId('bp-sel').innerText()).includes('A3'), 'selecting A3 restores the normal dock and shows A3');
  await row.click({ position: { x: 25, y: 10 } });
  await waitForHeight(66);
  ok(await height() === 66, 'clearing the selection restores the compact dock');

  const switchMode = async mode => {
    await pg.getByTestId('hdr-mode').click();
    await pg.getByTestId('mode-' + mode).click();
    await pg.locator(`[data-testid="ws-host"][data-mode="${mode}"]`).waitFor();
  };
  for (const mode of ['p6', 'spider', 'planlab']) {
    await switchMode(mode);
    await waitForHeight(130);
    ok(await dock.locator('.ws-bp-body').isVisible(), mode + ' keeps the normal Activity Details body');
  }
  await switchMode('solvarium');
  await waitForHeight(66);
  await dismissSuggestion();

  const handle = pg.getByTestId('bp-grip');
  await handle.click({ trial: true, position: { x: 70, y: 4 }, timeout: 4000 });
  const grip = await handle.boundingBox();
  const x = grip.x + 70, y = grip.y + 4;
  await pg.mouse.move(x, y);
  await pg.mouse.down();
  await pg.mouse.move(x, y - 135, { steps: 12 });
  await pg.mouse.up();
  await waitForHeight(175, 230).catch(async error => {
    console.log('After drag', await dock.evaluate(el => ({ height: el.getBoundingClientRect().height, parent: el.parentElement.clientHeight })));
    throw error;
  });
  const manual = await height();
  await reloadGantt();
  await waitForHeight(manual);
  ok(await height() === manual && await dock.locator('.ws-bp-body').isVisible(), 'the dragged height persists after reload (' + manual + ' px)');
  ok(pg._errors.length === 0, 'no page errors in the compact dock interactions ' + pg._errors.slice(0, 2).join(' | '));
  await pg.context().close();
}

// ---------------------------------------------------------------- UX-08 deep links
console.log('UX-08 deep links');
{
  const pg = await fresh(1440, 900);
  await pg.goto(BASE + '/#tab=dashboard'); await pg.waitForSelector('.gtop'); await pg.waitForTimeout(1500);
  ok(/^Dashboard/.test(await pg.title()) && /tab=dashboard\b/.test(await pg.evaluate(() => location.hash)), '#tab=dashboard opens the Dashboard and keeps that name (AUD2-A5) (' + await pg.title() + ')');
  ok(await pg.locator('[data-testid="hdr-item-dash"][aria-selected="true"]').count() === 1, 'the Dashboard ribbon item is marked');
  await shot(pg, '08');
  await pg.goto(BASE + '/#tab=nonsense'); await pg.reload(); await pg.waitForSelector('.gtop'); await pg.waitForTimeout(1500);
  ok(/nonsense/.test(await pg.locator('[data-testid="screen-404"]').innerText().catch(() => '')), 'an unknown tab opens the one 404 screen (AUD2-A3, was: the Gantt with a toast)');
  await pg.context().close();
}

// ---------------------------------------------------------------- UX-07 / UX-15 / UX-20 Validation and palette
console.log('UX-07 Validation opens on DCMA 14-point');
{
  const pg = await fresh(1440, 900);
  await pg.goto(BASE); await pg.waitForSelector('.gtop');
  await openTab(pg, 'Validation'); await pg.waitForSelector('[data-testid="dcma-rule"]', { timeout: 15000 }).catch(() => {});
  const n = await pg.locator('[data-testid="dcma-rule"]').count();
  ok(n >= 10, 'the health table is scored on open (' + n + ' rules)');
  const order = await pg.evaluate(() => { const a = document.querySelector('[data-testid="valid-health"]'), b = document.querySelector('[data-testid="valid-selftests"]'); return a && b ? (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? 'health-first' : 'tests-first') : 'missing'; });
  ok(order === 'health-first', 'the schedule check comes before the engine self-tests (' + order + ')');
  ok(await pg.locator('[data-testid="valid-selftests"][open]').count() === 0, 'engine self-tests are folded under Diagnostics');
  await shot(pg, '07');
  console.log('UX-20 / UX-15 palette vocabulary');
  await openTab(pg, 'Gantt'); await pg.waitForTimeout(500);
  for (const [q, want] of [['DCMA', 'Health checks'], ['14 point', 'Health checks'], ['what-if', 'Scenario'], ['jalur kritis', 'Critical path'], ['critical path', 'Critical path'], ['longest path', 'Critical path'], ['export xer', 'Export']]) {
    await pg.keyboard.press('Control+k'); await pg.waitForSelector('[data-testid="wq-palette-input"]');
    await pg.fill('[data-testid="wq-palette-input"]', q); await pg.waitForTimeout(200);
    const first = (await pg.locator('.wq-pal-row').first().innerText().catch(() => '')).split('\n')[0];
    ok(first.includes(want), '"' + q + '" -> ' + first);
    if (q === 'critical path') { await shot(pg, '20'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(600); ok(/Critical path/.test(await pg.locator('[data-testid="gantt-crit-path"]').getAttribute('aria-label').catch(() => '')) && await pg.locator('[data-testid="gantt-crit-path"][aria-pressed="true"]').count() === 1, 'UX-15: the palette applies the Critical path layout and the toggle shows it'); } else await pg.keyboard.press('Escape');
  }
  ok(/MC/.test(await pg.locator('[data-testid="gantt-crit-toggle"]').getAttribute('aria-label')), 'UX-15: the Monte Carlo colouring is named as such');
  await shot(pg, '15');
  await pg.context().close();
}

// ---------------------------------------------------------------- UX-05 / UX-06 empty states
console.log('UX-05 / UX-06 empty states');
{
  const pg = await fresh(1440, 900);
  await pg.goto(BASE); await pg.waitForSelector('.gtop'); await openTab(pg, 'Gantt'); await pg.waitForTimeout(600);
  ok(!/CPM baseline/.test(await pg.locator('body').innerText()), 'UX-05: the Gantt legend no longer calls the CPM dates a baseline');
  await pg.evaluate(() => { const r = document.getElementById('root'); let n = r[Object.keys(r).find(k => k.startsWith('__reactContainer'))].child; while (n && !(n.stateNode && n.stateNode.wsOpen)) n = n.child; window.__app = n.stateNode; window.__app.wsOpen('F36'); });
  await pg.waitForSelector('[data-testid="f36-none"]', { timeout: 15000 });
  ok(await pg.locator('[data-testid="f36-use-plans"]').count() === 1, 'UX-05: no baseline -> one click compares the CPM plan with the levelled plan');
  await shot(pg, '05');
  await pg.click('[data-testid="f36-use-plans"]'); await pg.waitForTimeout(500);
  ok(await pg.locator('[data-testid="f36-plans"]').isVisible(), 'the plan comparison is shown');
  await pg.evaluate(() => { window.__app.wsCloseAll ? window.__app.wsCloseAll() : null; window.__app.wsOpen('F66'); });
  await pg.waitForSelector('[data-testid="f66"]', { timeout: 15000 });
  ok(await pg.locator('[data-testid="f66-run"]').isDisabled() && await pg.locator('[data-testid="f66-empty"]').isVisible(), 'UX-06: 0 uncertain activities -> Run disabled with an empty state');
  ok(/CPM|levelled|leveled/i.test(await pg.locator('[data-testid="f66-plan"]').innerText().catch(() => '')), 'UX-06: the sampled plan is named');
  await shot(pg, '06');
  await pg.click('[data-testid="f66-empty-template"]'); await pg.waitForTimeout(500);
  ok(!(await pg.locator('[data-testid="f66-run"]').isDisabled()), 'the template button gives every activity a range and enables Run');
  await pg.context().close();
}

// ---------------------------------------------------------------- UX-10 / UX-11 first screens
console.log('UX-10 / UX-11 onboarding and Projects');
{
  const pg = await fresh(1440, 900, { onboarding: 'show' });
  await pg.goto(new URL('/demo#tab=home', BASE).href);
  await pg.getByTestId('planner-welcome-dismiss').click();
  await openDemoFromSwitcher(pg, 'DEMO-RIV');
  await openTab(pg, 'Projects');
  await pg.getByTestId('projects-open-now').waitFor();
  ok(await pg.locator('[data-testid="projects-open-now"]').count() === 1 && /Riverside/.test(await pg.locator('[data-testid="projects-open-now"]').innerText()), 'UX-11: Projects shows the schedule open now');
  ok(!/none open/.test(await pg.locator('.projects-sub').innerText()), 'UX-11: the header does not say "none open"');
  await shot(pg, '11');
  await openTab(pg, 'Gantt'); await pg.waitForTimeout(800);
  ok(await pg.locator('[data-testid="onboarding"]').count() === 0, 'UX-10: no floating Get started card');
  await pg.getByTestId('help-link').click();
  await pg.getByTestId('hdr-help-tour').click();
  const tour = pg.getByTestId('guided-tour-card');
  await tour.waitFor();
  ok(await tour.isVisible(), 'UX-10: the header Help menu starts the guided tour');
  await pg.getByTestId('guided-tour-close').click();
  await shot(pg, '10');
  await pg.context().close();
}

// ---------------------------------------------------------------- FEAT-26
console.log('FEAT-26 right-pane chooser');
{
  const pg = await fresh(1440, 900);
  await pg.goto(BASE); await pg.waitForSelector('.gtop');
  await pg.evaluate(() => { const r = document.getElementById('root'); let n = r[Object.keys(r).find(k => k.startsWith('__reactContainer'))].child; while (n && !(n.stateNode && n.stateNode.wsOpen)) n = n.child; n.stateNode.wsOpen('F88'); });
  await pg.waitForSelector('[data-testid="f88-view-timeloc"]', { timeout: 15000 });
  const dis = await pg.evaluate(() => [...document.querySelectorAll('[data-testid^=f88-view-]')].filter(b => b.disabled).length);
  ok(dis === 0, 'no disabled (unbuilt) views are listed');
  await pg.context().close();
}

await browser.close();
console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ review-ux UI smoke passed');
process.exit(fails ? 1 : 0);
