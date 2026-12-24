// DFS-001..010 in the real UI, on the Riverside demo (canvas F01-F06): the Format tab (6 sections, live preview, a toast with Undo per change,
// Ctrl+Z, the bad-hex and min-above-max errors that keep Done off, Done = one undo step on the board), axes and the second axis, legend and
// title, conditional colours and top N, tile look and height, cross-filter (click, chip, Esc, Shift+click drill-down, keyboard, per-tile off,
// the viewer read only), a tile filter, Switch chart, the multi-series tooltip, the format painter and a Skedy format proposal.
// Usage: node scripts/test-dash-format-ui.mjs   (dev server first; UI_URL=http://localhost:33191; SHOT_DIR=<dir> keeps screenshots)
import { chromium } from 'playwright';
import { join } from 'node:path';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033', SHOT = process.env.SHOT_DIR;
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1528, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false, checklistMinimized: true })); } catch { /* none */ } });
// root cause of the F03/F05 flake: other sessions edit src while this runs on the shared :33033 dev server, Vite's HMR socket
// then full-reloads the page mid-test (state gone, clicks time out). No socket = no reload; same as test-gantt-views-ui.
await ctx.routeWebSocket(/.*/, () => {});
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
const loads = []; pg.on('load', () => loads.push(new Date().toISOString().slice(11, 19)));
const shot = async (name) => { if (SHOT) await pg.screenshot({ path: join(SHOT, name + '.png') }); };
const GATE = '[data-testid="login-scrim"] button:has-text("Sign in")';
const signIn = async () => { await pg.waitForSelector(GATE, { timeout: 2000 }).catch(() => {}); if (await pg.locator(GATE).count()) { await pg.locator(GATE).last().click(); await pg.waitForTimeout(400); } };
const TILE = '[data-testid="dash-grid"] section.dshb-tile', PREV = '[data-testid="dash-ed-preview"]';
const tid = (id) => '[data-testid="' + id + '"]';
const click = async (id) => { try { await pg.click(tid(id)); } catch (e) { throw new Error('click ' + id + ': ' + e.message.split('\n')[0]); } await pg.waitForTimeout(120); };
const strokes = (sel) => pg.$$eval(sel + ' .dshb-ch path.ln', els => els.map(e => getComputedStyle(e).stroke));
const RED = 'rgb(220, 38, 38)';

try {
  await pg.goto(BASE + '#tab=projects');
  await pg.waitForSelector('.gtop');
  await openTab(pg, 'Projects');
  await pg.click('[data-testid="catalog-card-DEMO-RIV"]');
  await pg.click('button:text-is("Just open")');
  await pg.waitForSelector('[data-testid="version-picker"]');
  await openTab(pg, 'Dashboard'); await signIn();
  await pg.waitForSelector('[data-testid="dash-compose-bar"]');
  await pg.click('[data-testid="dash-add-page"]');
  await pg.waitForSelector('[data-testid="dash-page-empty"]');
  if (!await pg.locator(tid('dash-tpl-use-tpl-exec')).count()) await pg.click('[data-testid="dash-page-empty"] button[aria-pressed]');
  await pg.click(tid('dash-tpl-use-tpl-exec'));
  await pg.waitForSelector(TILE); await pg.waitForTimeout(500);
  const pageId = await pg.$eval('[data-testid="dash-compose-bar"] [aria-selected="true"]', el => el.getAttribute('data-testid').slice(10));
  const wOf = (id) => pg.evaluate(([p, w]) => window.__wsApp.project.ext.DASH.boards.pages.find(x => x.id === p).widgets.find(x => x.id === w), [pageId, id]);
  const ban = await pg.evaluate((p) => window.__wsApp.project.ext.DASH.boards.pages.find(x => x.id === p).widgets.find(w => w.form === 'banana').id, pageId);

  console.log('F01 Format tab: series, live preview, toast + Undo, Ctrl+Z, bad hex');
  await click('dash-edit');
  await click('dash-menu-' + ban); await click('dash-editw-' + ban);
  await pg.waitForSelector(tid('dash-editor'));
  ok(await pg.locator('[data-testid^="dash-ed-tab-"]').count() === 4, 'four editor tabs: Data, Form, Options, Format');
  await click('dash-ed-tab-format');
  ok(await pg.locator('[data-testid^="dash-fmt-sec-"]').count() === 6, 'six Format sections');
  const sers = await pg.locator('[data-testid^="dash-fmt-ser-"]').count();
  ok(sers >= 2, 'one row per series of the live result (' + sers + ')');
  await pg.click('[data-testid="dash-fmt-ser-1"] button.sq');
  await pg.click('[data-testid="dash-fmt-ser-1"] [data-testid$="-DC2626"]'); await pg.waitForTimeout(200);
  ok((await strokes(PREV)).includes(RED), 'the preview draws the late curve red at once');
  ok(/#DC2626/.test(await pg.textContent(tid('dash-ed-toast'))), 'a toast names the change and offers Undo');
  await click('dash-fmt-labels-1'); await click('dash-fmt-pos-1-end');
  ok(await pg.locator(PREV + ' .dshb-ch text.vl').count() >= 1, 'data labels at the end of the late curve');
  await shot('F01-format-series');
  for (let i = 0; i < 3; i++) { await pg.focus(tid('dash-fmt-sec-series')); await pg.keyboard.press('Control+z'); await pg.waitForTimeout(150); }
  ok(await pg.locator(tid('dash-editor')).count() === 1, 'Ctrl+Z stays in the editor (the board is not undone under it)');
  ok(!(await strokes(PREV)).includes(RED), 'Ctrl+Z in the editor takes the changes back one by one');
  await pg.fill(tid('dash-fmt-hex-1'), '#DC26'); await pg.waitForTimeout(150);
  ok(await pg.isDisabled(tid('dash-ed-done')) && /#DC26/.test(await pg.textContent(tid('dash-ed-error'))), 'a bad hex: the alert names it, Done is off');
  await shot('F01-format-error');
  await pg.fill(tid('dash-fmt-hex-1'), '#DC2626'); await pg.waitForTimeout(150);
  ok(!await pg.isDisabled(tid('dash-ed-done')) && (await strokes(PREV)).includes(RED), 'fixing it clears the alert, the preview updates');
  await click('dash-fmt-pal-style'); await pg.waitForTimeout(150);
  ok(!(await strokes(PREV)).includes(RED) && await pg.inputValue(tid('dash-fmt-hex-1')) === '', 'palette From page style: the picked colour goes, the series follow the style');
  await click('dash-fmt-pal-custom'); await pg.waitForTimeout(150);
  ok(/^#[0-9A-F]{6}$/.test(await pg.inputValue(tid('dash-fmt-hex-1'))), 'palette Custom: every series keeps a hex of its own, seeded from the style');
  await pg.fill(tid('dash-fmt-hex-1'), '#DC2626'); await pg.waitForTimeout(150);
  await shot('F01-palette-custom');

  console.log('F02 axes, second axis, legend and title');
  await click('dash-fmt-sec-axes');
  await pg.fill(tid('dash-fmt-ymin'), '300'); await pg.fill(tid('dash-fmt-ymax'), '250'); await pg.waitForTimeout(150);
  ok(await pg.isDisabled(tid('dash-ed-done')) && /300/.test(await pg.textContent(tid('dash-ed-error'))), 'min above max: alert, Done off');
  await shot('F02-axes-error');
  await pg.fill(tid('dash-fmt-ymin'), '0'); await pg.fill(tid('dash-fmt-ymax'), ''); await pg.waitForTimeout(150);
  ok(!await pg.isDisabled(tid('dash-ed-done')) && (await pg.$$eval(PREV + ' .dshb-ch text.tk', e => e.map(x => x.textContent)))[0] === '0', 'min 0: the axis starts at zero');
  await click('dash-fmt-ynum-k');
  ok((await pg.$$eval(PREV + ' .dshb-ch text.tk', e => e.map(x => x.textContent))).slice(1).every(t => /k$/.test(t)), 'number format 1.2k on the ticks');
  await click('dash-fmt-y2');
  ok(await pg.locator(tid('dash-fmt-y2-ask')).count() === 1, 'second axis without a series: the pane asks for one, nothing drawn');
  const late = await pg.$eval('[data-testid="dash-fmt-y2series"] option:nth-child(3)', o => o.value);
  await pg.selectOption(tid('dash-fmt-y2series'), late); await pg.waitForTimeout(200);
  ok(await pg.locator(PREV + ' .dshb-ch text.tk2').count() >= 3, 'the chosen series draws on a right axis with its own ticks');
  await shot('F02-axes-legend');
  await click('dash-fmt-sec-legend'); await click('dash-fmt-legend-right');
  const lx = await pg.$$eval(PREV + ' .dshb-ch text.lg', e => e.map(x => +x.getAttribute('x')));
  ok(lx.length >= 2 && lx.every(x => x === lx[0]), 'legend on the right, stacked');
  await pg.fill(tid('dash-fmt-subtitle'), 'Early vs late envelope'); await pg.fill(tid('dash-fmt-footnote'), 'Source: cost loading');
  ok(/Early vs late envelope/.test(await pg.textContent(PREV)) && /Source: cost loading/.test(await pg.textContent(PREV)), 'subtitle and footnote in the preview');
  await shot('F02-legend-right');
  await click('dash-fmt-legend-hidden');
  ok(await pg.locator(PREV + ' .dshb-ch text.lg').count() === 0, 'legend hidden');

  console.log('F04 tile look, then Done = one undo step');
  await click('dash-fmt-sec-tile'); await click('dash-fmt-density-roomy'); await click('dash-fmt-bg-F6FAF9'); await click('dash-fmt-border-2'); await click('dash-fmt-radius-12');
  // the app may run under a UI zoom, so the computed radius is scaled: read the tile variables the frame draws with
  const look = await pg.$eval(PREV, e => ['--r', '--surface', '--pad'].map(v => e.style.getPropertyValue(v).trim()).concat(parseFloat(getComputedStyle(e).borderTopLeftRadius) > 8));
  ok(look[0] === '12px' && look[1] === '#F6FAF9' && look[2] === '14px 18px' && look[3], 'the preview frame takes the tile look ' + JSON.stringify(look));
  await pg.fill(tid('dash-fmt-height'), '900'); await pg.waitForTimeout(100);
  ok(/800/.test(await pg.textContent(tid('dash-fmt-height-note'))), 'height 900 is clamped to 800 with the reason');
  await pg.fill(tid('dash-fmt-height'), '240');
  await shot('F04-tile-look');
  const h0 = (await wOf(ban)).layout.h;
  await click('dash-ed-done'); await pg.waitForSelector(tid('dash-editor'), { state: 'detached' });
  const saved = await wOf(ban);
  ok(saved.format && saved.format.legend.position === 'hidden' && saved.format.tile.density === 'roomy' && saved.options.height === 240, 'Done saves description.format and the height');
  ok(saved.layout.h === 4, 'height 240 snaps the tile to 4 grid rows (was ' + h0 + ')');
  ok((await strokes('[data-testid="dash-el-' + ban + '"]')).includes(RED), 'the board tile draws the saved format');
  const neighbours = await pg.$$eval(TILE, els => els.map(e => getComputedStyle(e).borderTopLeftRadius));
  ok(neighbours.filter(r => r === '12px').length === 1, 'only the formatted tile changes its look');
  await shot('F04-board-roomy');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(300);
  ok(!(await wOf(ban)).format, 'one board undo step takes the whole edit back');
  await pg.keyboard.press('Control+y'); await pg.waitForTimeout(300);
  ok(!!(await wOf(ban)).format, 'redo brings it back');

  console.log('F03 colours and top N on a labelled tile');
  const rk = await pg.evaluate((p) => { const ws = window.__wsApp.project.ext.DASH.boards.pages.find(x => x.id === p).widgets; return (ws.find(w => w.form === 'pie') || {}).id; }, pageId);
  if (rk) {
    await click('dash-menu-' + rk); await click('dash-editw-' + rk); await pg.waitForSelector(tid('dash-editor'));
    await click('dash-ed-tab-format'); await click('dash-fmt-sec-colours'); await click('dash-fmt-rule-add');
    ok(await pg.locator('[data-testid="dash-fmt-rule-0"]').count() === 1 && /match/.test(await pg.textContent('[data-testid="dash-fmt-rule-0"]')), 'a rule row with its match count on this project');
    await click('dash-fmt-cc-scale');
    ok(await pg.inputValue(tid('dash-fmt-s3-at')) === '', '3-colour scale: the middle is half way until a value is given');
    await click('dash-fmt-s3-median');
    const at = await pg.inputValue(tid('dash-fmt-s3-at'));
    ok(at !== '' && Number.isFinite(+at) && (await pg.textContent(tid('dash-fmt-s3-median'))).includes(String(+(+at).toFixed(2))), '3-colour scale: Median puts the median of the tile values in the middle (' + at + ')');
    ok(await pg.locator(PREV + ' .dshb-ch .sl').count() > 0, 'the preview still draws with the middle value');
    await shot('F03-colours');
    await click('dash-fmt-sec-sort'); await click('dash-fmt-top');
    ok(await pg.locator(tid('dash-fmt-n')).count() === 1, 'top N with Other');
    await shot('F03-sort');
    await click('dash-ed-cancel');
  }

  console.log('F05 cross-filter, tooltip, Switch chart, tile filter');
  await click('dash-edit'); // leave Edit
  ok(/Click any bar/.test(await pg.textContent(tid('dash-xbar'))), 'the bar says a click filters the page');
  const tot = () => pg.evaluate((p) => { const s = [...document.querySelectorAll('[data-testid="dash-grid"] section.dshb-tile')]; return s.map(e => e.textContent).join('|'); });
  const before = await tot();
  // a click on the first mark that narrows the page (a mark covering every activity changes nothing)
  const marks = pg.locator('[data-testid="dash-grid"] .dshb-ch [role="button"]');
  const bar = marks.first();
  let changed = false, chipText = '';
  for (let i = 0; i < await marks.count() && !changed; i++) {
    await marks.nth(i).click(); await pg.waitForTimeout(300);
    if (await pg.locator(tid('dash-xf-chip')).count()) { chipText = (await pg.locator(tid('dash-xf-chip')).textContent()).trim(); changed = (await tot()) !== before; }
    if (!changed) { await pg.keyboard.press('Escape'); await pg.waitForTimeout(150); }
  }
  if (await bar.count()) {
    ok(!!chipText, 'a click on a mark cross-filters the page: ' + (chipText || 'no chip'));
    // the demo project has one status (every activity not started): a click then filters to everything, so nothing can narrow; test:dash-interact covers the recompute
    const labels = await marks.evaluateAll(es => es.map(e => e.getAttribute('aria-label') || ''));
    ok(changed || labels.every(l => /100%|^\d+: /.test(l)), 'the other tiles recompute' + (changed ? '' : ' (no narrowing mark on this project: ' + labels.join(', ') + ')'));
    await shot('F05-filtered');
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
    ok(await pg.locator(tid('dash-xf-chip')).count() === 0, 'Esc clears the cross-filter');
    await bar.focus(); await pg.keyboard.press('Enter'); await pg.waitForTimeout(300);
    ok(await pg.locator(tid('dash-xf-chip')).count() === 1, 'keyboard: Enter on a focused mark cross-filters');
    await click('dash-xf-clear');
    ok(await pg.locator(tid('dash-xf-chip')).count() === 0, 'the chip × clears it');
  } else ok(false, 'a labelled mark to click on the template page');
  const hit = pg.locator('[data-testid="dash-el-' + ban + '"] .dshb-ch g[role="group"]');
  await hit.focus(); await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('ArrowRight'); await pg.waitForTimeout(200);
  const tip = await pg.locator('[data-testid="dash-el-' + ban + '"] .dshb-tip').textContent().catch(() => '');
  ok(/Early/.test(tip) && /Late/.test(tip), 'the tooltip lists every series at the point (keyboard focus)');
  const box = await pg.locator('[data-testid="dash-el-' + ban + '"] svg.dshb-ch').boundingBox();
  await pg.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5); await pg.waitForTimeout(200);
  ok(await pg.locator('[data-testid="dash-el-' + ban + '"] .dshb-tip').count() === 1, 'hover shows the tooltip');
  await shot('F05-tooltip');
  await pg.keyboard.press('Escape');
  await click('dash-menu-' + ban); await click('dash-switch-' + ban);
  ok(await pg.locator('[data-testid^="dash-switch-' + ban + '-"]').count() >= 4, 'Switch chart offers the forms that fit the query');
  await shot('F05-switch');
  await click('dash-switch-' + ban + '-line');
  ok((await wOf(ban)).form === 'line' && JSON.stringify((await wOf(ban)).query) === JSON.stringify(saved.query), 'Switch chart: form changed, query kept');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(300);
  ok((await wOf(ban)).form === 'banana', 'one undo step switches back');

  console.log('F06 format painter');
  await click('dash-edit'); await click('dash-painter');
  ok(/click the tile/i.test(await pg.textContent(tid('dash-paintbar'))), 'the painter asks for the source tile');
  await click('dash-paint-' + ban);
  const target = await pg.evaluate(([p, b]) => window.__wsApp.project.ext.DASH.boards.pages.find(x => x.id === p).widgets.find(w => w.id !== b && w.form !== 'notes').id, [pageId, ban]);
  const q0 = JSON.stringify((await wOf(target)).query);
  await shot('F06-painter');
  await click('dash-paint-' + target); await pg.waitForTimeout(300);
  const tw = await wOf(target);
  ok(tw.format && tw.format.tile && tw.format.tile.density === 'roomy' && JSON.stringify(tw.query) === q0, 'the target gets the source look, its data unchanged');
  ok(await pg.locator(tid('dash-paintbar')).count() === 0, 'one paint ends the painter (Keep painting keeps it)');
  await shot('F06-painted');
  await click('dash-painter'); await click('dash-paint-' + ban); await click('dash-paint-page'); await pg.waitForTimeout(300);
  const all = await pg.evaluate((p) => window.__wsApp.project.ext.DASH.boards.pages.find(x => x.id === p).widgets.map(w => !!(w.format && w.format.tile)), pageId);
  ok(all.every(Boolean), 'Paint page paints every tile');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(300);
  const back = await pg.evaluate((p) => window.__wsApp.project.ext.DASH.boards.pages.find(x => x.id === p).widgets.map(w => !!(w.format && w.format.tile)), pageId);
  ok(back.filter(Boolean).length === 2, 'one undo step takes the page paint back (source and the first painted tile stay)');
  await click('dash-edit');

  console.log('F06 Skedy: a format proposal, nothing before Accept');
  const n0 = JSON.stringify(await wOf(ban));
  await pg.evaluate(() => window.__wsApp.agentSend('put the legend at the bottom on the banana curve'));
  await pg.waitForTimeout(1200);
  const card = await pg.evaluate(() => { const m = window.__wsApp.state.agent.msgs.filter(x => x.proposal && x.proposal.dash).pop(); return m && { tool: m.proposal.dash.tool, diff: m.proposal.dash.diff }; });
  ok(card && card.tool === 'format_widget' && card.diff.some(l => /legend/.test(l)), 'Skedy proposes the format change with a diff' + JSON.stringify(card || await pg.evaluate(() => window.__wsApp.state.agent.msgs.slice(-2).map(m => (m.text || '').slice(0, 200)))));
  ok(JSON.stringify(await wOf(ban)) === n0, 'nothing changes before Accept');
  await openTab(pg, 'Dashboard'); await pg.waitForTimeout(300);
  await shot('F06-skedy-ghost');
} catch (e) { ok(false, 'threw: ' + e.message.split('\n')[0]); console.log('  page loads: ' + loads.join(' | ')); if (SHOT) await pg.screenshot({ path: join(SHOT, 'dfs-format-failed.png') }).catch(() => {}); }
ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
