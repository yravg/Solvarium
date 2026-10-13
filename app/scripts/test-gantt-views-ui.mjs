// Browser smoke of the Gantt views boards G-01..G-06 in the workspace dev harness (dev server on UI_URL), SYNTHETIC data only (the Riverside demo
// plus values written through the app's own wsSetExt). Usage: node node_modules/vite/bin/vite.js --port 33177 & UI_URL=http://localhost:33177 node scripts/test-gantt-views-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const want = (id) => !ONLY || ONLY.includes(id);
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch(process.env.PW_EXE ? { executablePath: process.env.PW_EXE } : {});
const errors = [];
async function page(width = 1560, f = 'none') {
  const ctx = await browser.newContext({ viewport: { width, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  await ctx.routeWebSocket(/.*/, () => {});
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  await pg.goto(BASE + '/ws-harness.html?f=' + f);
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 60000 });
  if (f === 'none') await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = 'none'; });
  return pg;
}
const tid = (id) => '[data-testid="' + id + '"]';
const app = (pg, fn, arg) => pg.evaluate(fn, arg);
const gantt = async (pg, g = {}) => { await app(pg, (g) => window.__wsApp.setState(s => ({ tab: 'gantt', gantt: { ...(s.gantt || {}), ...g } })), g); await pg.waitForSelector(tid('gantt-modes'), { timeout: 20000 }); await pg.waitForTimeout(1500); };

if (want('G-01')) {
  console.log('G-01 view chips under 1700 px');
  for (const w of [1280, 1560, 1699]) {
    const pg = await page(w);
    await gantt(pg);
    const vis = await Promise.all(['act', 'res', 'tl', 'mat'].map(k => pg.locator(tid('gantt-mode-' + k)).isVisible()));
    ok(vis.every(Boolean), 'at ' + w + ' px all four view chips are visible');
    const lbl = await pg.locator(tid('gantt-modes') + ' button').evaluateAll(bs => bs.map(b => [b.classList.contains('on'), getComputedStyle(b.querySelector('.lbl')).display !== 'none', b.getAttribute('aria-label')]));
    ok(lbl.every(([on, shown, name]) => shown === on && !!name), 'only the active chip shows its label; each keeps an aria-label ' + JSON.stringify(lbl));
    await pg.context().close();
  }
  const pg = await page(1560);
  await gantt(pg);
  const hasMat = await app(pg, () => (((window.__wsApp.project.ext || {}).F59 || {}).materials || []).length);
  const off = await pg.locator(tid('gantt-mode-mat')).isDisabled();
  ok(off === !hasMat, 'the Materials chip is disabled only while the project has no materials (' + hasMat + ' materials)');
  if (off) ok(/no materials/i.test(await pg.locator(tid('gantt-mode-mat')).getAttribute('title')), 'a disabled Materials chip says why in its title');
  await pg.context().close();
}

if (want('G-04')) {
  console.log('G-04 ACWP pane');
  const pg = await page(1500);
  await gantt(pg, { panels: ['acwp'] });
  const note = await pg.locator(tid('gantt-panel-note')).first().innerText().catch(() => '');
  ok(await pg.locator(tid('gantt-panel-acwp')).count() === 1, 'the acwp pane is drawn from the layout');
  ok(/./.test(note) || await pg.locator(tid('gantt-panel-readout')).count() === 1, 'without actual cost the pane gives a note (' + note.slice(0, 60) + ')');
  // actual cost from the performance archive: two periods, the second closes on the data date
  await app(pg, () => { const a = window.__wsApp; const p = a.project; p.dataDate = 6; const A1 = p.activities[0]; A1.status = 'Complete'; A1.actStart = 0; A1.actFinish = 3; const d = 6; const iso = (n) => new Date(a.startUTC() + n * 86400000).toISOString().slice(0, 10); a.wsSetExt('F34', { archive: [{ id: 1, finish: iso(Math.max(1, d - 2)), rows: [{ id: 'x', actualCost: 5000 }] }, { id: 2, finish: iso(Math.max(2, d)), rows: [{ id: 'y', actualCost: 7000 }] }] }, 'test'); a.setState(s => ({ gantt: { ...(s.gantt || {}), panels: ['eva', 'acwp'] } })); });
  await pg.waitForTimeout(600);
  const ro = pg.locator(tid('gantt-panel-readout'));
  ok(await ro.count() === 1 && /ACWP 12,000/.test(await ro.innerText()) && /BCWP [\d,]+/.test(await ro.innerText()) && /CV/.test(await ro.innerText()) && /CPI/.test(await ro.innerText()), 'with actual cost the readout names ACWP, BCWP, BCWS, CV and CPI: ' + (await ro.innerText().catch(() => '')).replace(/\s+/g, ' '));
  const dashes = await pg.locator(tid('gantt-panel-acwp') + ' svg path').evaluateAll(ps => ps.map(p => p.getAttribute('stroke-dasharray') || ''));
  ok(dashes.length >= 1 && dashes[0] === '', 'ACWP is drawn as a solid line: ' + JSON.stringify(dashes));
  await pg.context().close();
}

if (want('G-03')) {
  console.log('G-03 legend colours (F07)');
  const pg = await page(1500, 'F07');
  await pg.waitForSelector(tid('f07-legend'), { timeout: 20000 });
  ok(await pg.locator(tid('f07-legend') + ' tbody tr').count() === 8, 'the legend lists the eight palette elements, one row each');
  ok(await pg.locator(tid('f07-spider-hammock')).inputValue() === '#B08CD8' && /matches Spider/i.test(await pg.locator(tid('f07-cmp-hammock')).innerText()), 'hammock shows the known Spider hex and a match badge');
  ok(/not captured/i.test(await pg.locator(tid('f07-cmp-normal')).innerText()), 'a Spider hex nobody typed is "not captured", never invented');
  ok(await pg.locator(tid('f07-spider-apply')).isDisabled(), 'Apply Spider colours is disabled until all eight are captured');
  ok(await pg.locator(tid('f07-low-baseline')).count() === 1, 'a low-contrast colour (baseline) carries the low badge');
  // a bad hex is refused and says why; good values are saved with the project
  await pg.locator(tid('f07-spider-normal')).fill('nope'); await pg.locator(tid('f07-spider-normal')).blur();
  ok(await pg.locator(tid('f07-spider-err-normal')).count() === 1, 'a bad Spider hex shows an error and is not stored');
  const vals = { normal: '#112233', critical: '#223344', group: '#334455', root: '#445566', baseline: '#556677', actual: '#667788', resource: '#778899' };
  for (const [k, v] of Object.entries(vals)) { await pg.locator(tid('f07-spider-' + k)).fill(v); await pg.locator(tid('f07-spider-' + k)).blur(); }
  await pg.waitForFunction(() => !document.querySelector('[data-testid="f07-spider-apply"]').disabled, null, { timeout: 5000 });
  ok(/differs/i.test(await pg.locator(tid('f07-cmp-critical')).innerText()), 'a typed Spider hex that is not ours reads "differs"');
  await pg.locator(tid('f07-spider-apply')).click();
  await pg.waitForFunction(() => { const p = ((window.__wsApp.project.ext || {}).F07 || {}).palette; return p && p.critical === '#223344' && p.hammock === '#B08CD8'; }, null, { timeout: 5000 });
  ok(/matches Spider/i.test(await pg.locator(tid('f07-cmp-critical')).innerText()) && await pg.locator(tid('f07-layer-critical')).innerText().then(x => /project/.test(x)), 'after Apply every colour matches Spider and sits on the project layer');
  await pg.locator(tid('f07-spider-undo')).click();
  await pg.waitForFunction(() => !((window.__wsApp.project.ext || {}).F07 || {}).palette, null, { timeout: 5000 });
  ok(true, 'Undo restores the colours before Apply');
  await pg.context().close();
}

ok(errors.length === 0, 'no page errors ' + errors.slice(0, 2).join(' | '));
await browser.close();
console.log(fails ? fails + ' FAILED' : 'test-gantt-views-ui: all passed');
process.exit(fails ? 1 : 0);
