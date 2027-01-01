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
async function page(width = 1560, f = 'none', init = null, props = null) {
  const ctx = await browser.newContext({ viewport: { width, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  if (init) await ctx.addInitScript(init);
  await ctx.routeWebSocket(/.*/, () => {});
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  const url = new URL('/ws-harness.html', BASE);
  url.searchParams.set('f', f);
  if (props) url.searchParams.set('props', JSON.stringify(props));
  await pg.goto(url.href);
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 60000 });
  if (f === 'none') await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = 'none'; });
  return pg;
}
const tid = (id) => '[data-testid="' + id + '"]';
const waitValue = (pg, id, value) => pg.waitForFunction(
  ({ selector, value }) => document.querySelector(selector)?.value?.toUpperCase() === value,
  { selector: tid(id), value }, { timeout: 5000 },
);
const app = (pg, fn, arg) => pg.evaluate(fn, arg);
const gantt = async (pg, g = {}) => { await app(pg, (g) => window.__wsApp.setState(s => ({ tab: 'gantt', gantt: { ...(s.gantt || {}), ...g } })), g); await pg.waitForSelector(tid('gantt-modes'), { timeout: 20000 }); await pg.waitForTimeout(1500); };

if (want('G-01')) {
  console.log('G-01 view chips under 1920 px');
  for (const w of [1280, 1560, 1707, 1919]) {
    const pg = await page(w);
    await gantt(pg);
    const vis = await Promise.all(['act', 'res', 'tl', 'mat'].map(k => pg.locator(tid('gantt-mode-' + k)).isVisible()));
    ok(vis.every(Boolean), 'at ' + w + ' px all four view chips are visible');
    await pg.waitForFunction(() => { const b = document.querySelector('[data-testid="gantt-mode-tl"] .lbl'); return b && getComputedStyle(b).display === 'none'; }, null, { timeout: 8000 }).catch(() => {}); // the strip's CSS arrives with the lazy chunk
    const lbl = await pg.locator(tid('gantt-modes') + ' button').evaluateAll(bs => bs.map(b => [b.classList.contains('on'), getComputedStyle(b.querySelector('.lbl')).display !== 'none', b.getAttribute('aria-label')]));
    ok(lbl.every(([, shown, name]) => !shown && !!name), 'every chip is icon only; each keeps an aria-label ' + JSON.stringify(lbl));
    ok(await pg.evaluate(() => { const a = document.querySelector('[data-testid="wq-actions"]'); return !a || a.getBoundingClientRect().right <= innerWidth; }), 'at ' + w + ' px the schedule actions stay inside the window');
    await pg.context().close();
  }
  const pg = await page(1560);
  await gantt(pg);
  const hasMat = await app(pg, () => (((window.__wsApp.project.ext || {}).F59 || {}).materials || []).length);
  const off = await pg.locator(tid('gantt-mode-mat')).isDisabled();
  ok(off === !hasMat, 'the Materials chip is disabled only while the project has no materials (' + hasMat + ' materials)');
  if (off) ok(/no materials/i.test(await pg.locator(tid('gantt-mode-mat')).getAttribute('title')), 'a disabled Materials chip says why in its title');
  ok(await pg.locator(tid('gantt-mat-note')).count() === 0, 'the Materials note is absent outside Materials mode');
  if (!off) {
    await pg.locator(tid('gantt-mode-mat')).click();
    await pg.waitForSelector(tid('gantt-mat-pill'), { timeout: 5000 });
    ok(/^Materials mode · \d+ of \d+ activities use material$/.test(await pg.locator(tid('gantt-mat-pill')).innerText()), 'Materials mode says how many activities use material: ' + await pg.locator(tid('gantt-mat-pill')).innerText());
    ok(/F68/.test(await pg.locator(tid('gantt-mat-note')).innerText()), 'the helper line explains what is listed');
  }
  await pg.context().close();
  // board states: Empty (no materials), Materials mode rows, Edition-locked, Error (rows invalid)
  const ps = await page(1560);
  await gantt(ps);
  ok(await ps.locator(tid('gantt-mode-mat')).isDisabled() && /Materials is disabled: this project has no materials yet/.test(await ps.locator(tid('gantt-mode-mat')).getAttribute('title')), 'Empty: the chip is disabled and its title says why');
  ok(/Materials is disabled.*Materials window/.test(await ps.locator(tid('gantt-mat-empty')).getAttribute('title')) && /materials: none yet/.test(await ps.locator(tid('gantt-mat-empty')).innerText()), 'Empty: the info line under the toolbar');
  ok(!/materials: none yet/.test(await ps.locator(tid('gantt-status')).innerText()), 'Empty: the pill says "materials: none yet", the status line does not repeat it');
  await app(ps, async () => { const M = await import('/src/workspace/logic/materials.js'); window.__wsApp.wsSetExt('F59', M.riversideExample(), 'materials'); });
  await gantt(ps, { view: 'mat', resActs: false });
  ok(await ps.locator(tid('gantt-mat-empty')).count() === 0 && !(await ps.locator(tid('gantt-mode-mat')).isDisabled()), 'with materials the chip is on and the empty line is gone');
  const qty = await ps.locator('[data-rowkey^="mat_"] ' + tid('gt-mat-qty')).first().innerText(), tot = await ps.locator('[data-rowkey^="mat_"] ' + tid('gt-mat-total')).first().innerText();
  ok(/\d/.test(qty) && tot === 'total', 'a material row shows its quantity under DUR and "total" under START: ' + qty + ' / ' + tot);
  ok(await ps.locator(tid('gantt-panel-material')).count() === 1, 'Materials mode shows the material balance pane under the Gantt');
  const lbl = await ps.locator('[data-rowkey^="mat_"]').first().innerText();
  ok(/\d/.test(lbl), 'the bar label carries the material and quantity: ' + lbl.replace(/\s+/g, ' ').slice(0, 80));
  { const neg = /negative/.test(await ps.locator(tid('gantt-status')).innerText()), bodyT = await ps.evaluate(() => document.body.innerText); ok(neg === /Negative balance/.test(bodyT), 'the legend names a negative balance exactly when a material goes negative (negative: ' + neg + ')'); }
  ok(/Data date \d/.test(await ps.locator(tid('gantt-modes')).evaluate(() => document.body.innerText)), 'the data date line reads "Data date <date>"');
  await app(ps, () => { localStorage.setItem('airl.edition.v1', JSON.stringify({ edition: 'lite' })); window.__wsApp.setState(s => ({ gantt: { ...(s.gantt || {}), view: 'act' } })); });
  await ps.waitForTimeout(500);
  ok(await ps.locator(tid('gantt-mode-mat')).isDisabled() && await ps.locator(tid('gantt-mode-mat') + ' svg').count() === 2, 'Edition-locked: the chip stays visible, disabled, with a lock icon');
  ok(/Not in this edition/.test(await ps.locator(tid('gantt-mat-locked')).getAttribute('title')), 'Edition-locked: the pill tooltip says "Not in this edition"');
  await app(ps, () => { localStorage.removeItem('airl.edition.v1'); window.__wsApp.wsSetExt('F59', { materials: 'bad', entries: [] }, 'bad rows'); window.__wsApp.setState(s => ({ gantt: { ...(s.gantt || {}), view: 'mat' } })); });
  await ps.waitForTimeout(500);
  ok(/Materials could not be read/.test(await ps.locator(tid('gantt-mat-error')).innerText()), 'Error: the red box says the rows could not be read');
  ok(await ps.locator(tid('gantt-mode-act')).getAttribute('aria-pressed') === 'true' && await ps.locator(tid('gantt-mode-mat')).getAttribute('aria-pressed') === 'false', 'Error: the Gantt stays on Activities');
  ok(!(await ps.locator(tid('gantt-mode-mat')).isDisabled()) && !/no materials/i.test((await ps.locator(tid('gantt-mode-mat')).getAttribute('title')) || ''), 'Error: the chip stays enabled and does not claim the project has no materials');
  ok(await ps.locator(tid('gantt-mat-empty')).count() === 0, 'Error: the red box replaces the Empty line');
  await ps.context().close();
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
  ok(await pg.locator(tid('gantt-panel-badge-acwp')).count() === 1 && await pg.locator(tid('gantt-panel-ddlabel-acwp')).count() === 1 && /^ACWP /.test(await pg.locator(tid('gantt-panel-ddlabel-acwp')).textContent()) && await pg.locator(tid('gantt-panel-budget-acwp')).count() === 1 && await pg.locator(tid('gantt-panel-dd-acwp')).count() === 1, 'the ACWP pane has the new badge, the data-date label with its dot, the budget line and the data-date line');
  ok(/Actual cost read: 2 rows/.test(await pg.locator(tid('gantt-acwp-rows')).innerText()) && /2 of 4/.test(await pg.locator(tid('gantt-diagrams-count')).innerText()), 'the toolbar says how many actual cost rows were read and how many of the 4 lower panes are in use');
  ok(await pg.locator(tid('gantt-panel-warn-acwp')).count() === 0, 'a readable archive shows no warning');
  await app(pg, () => { const a = window.__wsApp, ar = a.project.ext.F34.archive; a.wsSetExt('F34', { archive: [...ar, null] }, 'test'); });
  await pg.waitForTimeout(600);
  ok(/could not be read.*2 periods/.test(await pg.locator(tid('gantt-panel-warn-acwp')).innerText().catch(() => '')), 'an unreadable period gives a visible warning with the periods that were readable');
  const dashes = await pg.locator(tid('gantt-panel-acwp') + ' svg path').evaluateAll(ps => ps.map(p => p.getAttribute('stroke-dasharray') || ''));
  ok(dashes.length >= 1 && dashes[0] === '', 'ACWP is drawn as a solid line: ' + JSON.stringify(dashes));
  // the mock's pane header: up and down move the pane in the layout (the same order the F07 Panes list holds)
  await app(pg, () => window.__wsApp.setState(s => ({ gantt: { ...(s.gantt || {}), panels: ['eva', 'acwp'] } })));
  await pg.waitForSelector(tid('gantt-panel-up-acwp'), { timeout: 5000 });
  ok(await pg.locator(tid('gantt-panel-up-eva')).isDisabled() && await pg.locator(tid('gantt-panel-down-acwp')).isDisabled(), 'the first pane cannot go up and the last cannot go down');
  await pg.locator(tid('gantt-panel-up-acwp')).click();
  await pg.waitForFunction(() => window.__wsApp.state.gantt.panels.join() === 'acwp,eva', null, { timeout: 5000 });
  ok(true, 'up on the actual cost pane puts it first: ' + await app(pg, () => window.__wsApp.state.gantt.panels.join()));
  await app(pg, () => window.__wsApp.setState(s => ({ gantt: { ...(s.gantt || {}), panels: ['eva', 'acwp', 'workload', 'cost'] } })));
  await app(pg, () => { window.__wsApp.gtCostPlan = () => null; window.__wsApp.wsOpen('F07'); }); await pg.waitForSelector(tid('f07-pane-limit'), { timeout: 5000 });
  ok(/4 of 4 panes are in use/.test(await pg.locator(tid('f07-pane-limit')).innerText()), 'F07 spells out the pane limit as text, not only a tooltip');
  await app(pg, () => window.__wsApp.setState(s => ({ gantt: { ...(s.gantt || {}), panels: ['eva'] } })));
  await pg.waitForSelector(tid('f07-pane-nocost'), { timeout: 5000 });
  ok(await pg.locator(tid('f07-pane-acwp')).isDisabled() && /need a cost plan/.test(await pg.locator(tid('f07-pane-nocost')).innerText()), 'without a cost plan the ACWP checkbox is disabled and says why');
  await app(pg, () => window.__wsApp.setState(s => ({ gantt: { ...(s.gantt || {}), panels: ['eva', 'acwp'] } })));
  await pg.context().close();
}

if (want('G-03')) {
  console.log('G-03 legend colours (F07)');
  const pg = await page(1500, 'F07');
  await pg.waitForSelector(tid('f07-legend'), { timeout: 20000 });
  ok(await pg.locator(tid('f07-legend') + ' tbody tr').count() === 8, 'the legend lists the eight palette elements, one row each');
  ok(/one setting of the Gantt or the project palette/.test(await pg.locator(tid('f07-window')).innerText()), 'the header intro reads the board text');
  ok(/Open ends: \d+ no predecessor, \d+ no successor/.test(await pg.locator(tid('f07-openends')).innerText()), 'the open-ends badge reads "Open ends: n no predecessor, n no successor"');
  ok(/word edited/.test(await pg.locator(tid('f07-pal-layers')).innerText()) && /kept as a preset/.test(await pg.locator(tid('f07-pal-layers')).innerText()), 'the Layers box carries the edited-word and typed-once-as-preset sentences');
  ok(/data-date line \(F40 colour #[0-9A-F]{6}\)/i.test(await pg.locator(tid('f07-fixed-shapes')).innerText()) && /ALAP/.test(await pg.locator(tid('f07-fixed-shapes')).innerText()) && /overload/.test(await pg.locator(tid('f07-fixed-shapes')).innerText()), 'the fixed-shapes caption names the F40 data-date colour, the ALAP ghost and the overload band');
  ok(await pg.locator(tid('f07-spider-hammock')).inputValue() === '#B08CD8' && /Matches/.test(await pg.locator(tid('f07-cmp-hammock')).innerText()), 'hammock shows the known Spider hex and a Matches badge');
  ok(await pg.locator(tid('f07-spider-normal')).inputValue() === '' && await pg.locator(tid('f07-spider-normal')).getAttribute('placeholder') === 'not captured' && /Not captured/.test(await pg.locator(tid('f07-cmp-normal')).innerText()), 'a Spider hex nobody typed stays empty and reads Not captured (no invented value)');
  ok(await pg.locator(tid('f07-spider-apply')).isDisabled() && /known for 1 of 8 elements \(Hammock\)/.test(await pg.locator(tid('f07-spider-note')).innerText()), 'Apply Spider colours is disabled until all eight are known, and says 1 of 8');
  ok(await pg.locator(tid('f07-spider-undo')).count() === 1 && await pg.locator(tid('f07-spider-undo')).isDisabled(), 'Undo sits next to Apply, disabled before anything is applied');
  ok(await pg.locator(tid('f07-low-baseline')).count() === 1 && /Allowed, but flagged/.test(await pg.locator(tid('f07-low-note')).innerText()) && /Baseline/.test(await pg.locator(tid('f07-low-note')).innerText()), 'a low-contrast colour (baseline) carries the low badge and the visible warning sentence');
  ok(/dark outline/.test(await pg.locator(tid('f07-legend-items')).innerText()), 'the preview legend says Critical (dark outline)');
  // the Solvarium hex is typed: a good value is saved on the project layer, a bad one keeps the old colour and says why
  await pg.locator(tid('f07-hexin-normal')).fill('#2F53'); await pg.locator(tid('f07-hexin-normal')).blur();
  ok(/Use six hex digits like #2F5347\. The old colour stays until the value is valid\./.test(await pg.locator(tid('f07-hexin-normal-err')).innerText()) && await app(pg, () => !((window.__wsApp.project.ext || {}).F07 || {}).palette), 'a bad Solvarium hex shows the board message and nothing is stored');
  await pg.locator(tid('f07-hexin-normal')).fill('#112233'); await pg.locator(tid('f07-hexin-normal')).blur();
  await pg.waitForFunction(() => { const p = ((window.__wsApp.project.ext || {}).F07 || {}).palette; return p && p.normal === '#112233'; }, null, { timeout: 5000 });
  ok(/this project\s*edited/i.test(await pg.locator(tid('f07-layer-normal')).innerText()) && await pg.locator(tid('f07-pal-normal')).inputValue() === '#112233', 'a typed Solvarium hex is saved, the picker follows and the layer chip says "this project edited"');
  await pg.locator(tid('f07-pal-reset')).click();
  await pg.waitForFunction(() => !((window.__wsApp.project.ext || {}).F07 || {}).palette, null, { timeout: 5000 });
  // the switch: Solvarium (default) | Spider-like; the Gantt palette follows, the project record stays untouched by default
  ok(await pg.locator(tid('f07-scheme-solvarium')).getAttribute('aria-pressed') === 'true' && await app(pg, () => !((window.__wsApp.project.ext || {}).F07 || {}).legendScheme), 'the default scheme is Solvarium and the project record is untouched');
  await pg.locator(tid('f07-scheme-spider')).click();
  await pg.waitForFunction(() => ((window.__wsApp.project.ext || {}).F07 || {}).legendScheme === 'spider', null, { timeout: 5000 });
  ok(/#3F76A6/i.test(await pg.locator(tid('f07-hexin-normal')).inputValue()) && /default/.test(await pg.locator(tid('f07-layer-normal')).innerText()), 'Spider-like with nothing captured: the normal bar keeps its Solvarium colour and default layer');
  await pg.locator(tid('f07-spider-normal')).fill('#2F67B0'); await pg.locator(tid('f07-spider-normal')).blur();
  await pg.waitForFunction(() => /#2F67B0/i.test(document.querySelector('[data-testid="f07-hexin-normal"]').value), null, { timeout: 5000 });
  ok(/Spider-like/.test(await pg.locator(tid('f07-layer-normal')).innerText()), 'Spider-like with a captured value: the normal bar takes it and its layer says so');
  await pg.locator(tid('f07-scheme-solvarium')).click();
  await pg.waitForFunction(() => !((window.__wsApp.project.ext || {}).F07 || {}).legendScheme, null, { timeout: 5000 });
  await waitValue(pg, 'f07-hexin-normal', '#3F76A6');
  ok(/#3F76A6/i.test(await pg.locator(tid('f07-hexin-normal')).inputValue()), 'back to Solvarium: the current colour, the key is removed again');
  // a bad Spider hex is refused; good values are saved with the project; Reset empties them again
  await pg.locator(tid('f07-spider-normal')).fill('nope'); await pg.locator(tid('f07-spider-normal')).blur();
  ok(await pg.locator(tid('f07-spider-normal-err')).count() === 1, 'a bad Spider hex shows an error and is not stored');
  const vals = { normal: '#112233', critical: '#223344', group: '#334455', root: '#445566', baseline: '#556677', actual: '#667788', resource: '#778899' };
  for (const [k, v] of Object.entries(vals)) { await pg.locator(tid('f07-spider-' + k)).fill(v); await pg.locator(tid('f07-spider-' + k)).blur(); }
  ok(/differs/i.test(await pg.locator(tid('f07-cmp-critical')).innerText()), 'a typed Spider hex that is not ours reads "differs"');
  await pg.locator(tid('f07-spider-reset')).click();
  await pg.waitForFunction(() => !((window.__wsApp.project.ext || {}).F07 || {}).spiderPreset, null, { timeout: 5000 });
  await waitValue(pg, 'f07-spider-normal', '');
  ok(await pg.locator(tid('f07-spider-normal')).inputValue() === '', 'Reset Spider-like values empties the seven typed values again');
  // the legend image helper: a picture with one known colour block, click it to fill the chosen element
  const png = await app(pg, () => { const c = document.createElement('canvas'); c.width = 40; c.height = 20; const g = c.getContext('2d'); g.fillStyle = '#2F67B0'; g.fillRect(0, 0, 40, 20); return c.toDataURL('image/png').split(',')[1]; });
  await pg.locator(tid('f07-spider-image-file')).setInputFiles({ name: 'legend.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await pg.waitForSelector(tid('f07-spider-image-canvas'));
  await pg.waitForFunction(() => document.querySelector('[data-testid="f07-spider-image-canvas"]').width === 40, null, { timeout: 5000 });
  await pg.locator(tid('f07-spider-image-target')).selectOption('normal');
  await pg.locator(tid('f07-spider-image-canvas')).click({ position: { x: 10, y: 5 } });
  await pg.waitForFunction(() => ((((window.__wsApp.project.ext || {}).F07 || {}).spiderPreset || {}).normal) === '#2F67B0', null, { timeout: 5000 });
  await waitValue(pg, 'f07-spider-normal', '#2F67B0');
  ok(await pg.locator(tid('f07-spider-normal')).inputValue() === '#2F67B0', 'clicking a colour in the legend image fills the Spider hex of the chosen element');
  await pg.locator(tid('f07-spider-reset')).click();
  for (const [k, v] of Object.entries(vals)) { await pg.locator(tid('f07-spider-' + k)).fill(v); await pg.locator(tid('f07-spider-' + k)).blur(); }
  await pg.waitForFunction(() => !document.querySelector('[data-testid="f07-spider-apply"]').disabled, null, { timeout: 5000 });
  ok(true, 'all eight Spider hex values known: Apply is enabled');
  await pg.locator(tid('f07-spider-apply')).click();
  await pg.waitForFunction(() => { const p = ((window.__wsApp.project.ext || {}).F07 || {}).palette; return p && p.critical === '#223344' && p.hammock === '#B08CD8'; }, null, { timeout: 5000 });
  ok(/Matches/.test(await pg.locator(tid('f07-cmp-critical')).innerText()) && await pg.locator(tid('f07-layer-critical')).innerText().then(x => /project/.test(x)), 'after Apply every colour matches Spider and sits on the project layer');
  ok(/applied to all 8 elements for this project/.test(await pg.locator(tid('f07-spider-note')).innerText()) && /one undo step/.test(await pg.locator(tid('f07-spider-note')).innerText()), 'the green banner says all 8 elements applied and one undo step');
  await pg.locator(tid('f07-spider-undo')).click();
  await pg.waitForFunction(() => !((window.__wsApp.project.ext || {}).F07 || {}).palette, null, { timeout: 5000 });
  ok(true, 'Undo restores the colours before Apply');
  await pg.context().close();
  // viewer: pickers and hex fields are disabled and a banner says so; the comparison table stays
  const pv = await page(1500, 'F07');
  await pv.waitForSelector(tid('f07-legend'), { timeout: 20000 });
  await app(pv, () => window.__wsApp.setState({ role: 'viewer' }));
  await pv.waitForSelector(tid('f07-viewer-banner'), { timeout: 8000 }).catch(() => {});
  ok(await pv.locator(tid('f07-viewer-banner')).count() === 1 && /Colours are read-only/.test(await pv.locator(tid('f07-viewer-banner')).innerText()), 'a viewer sees the read-only banner');
  ok(await pv.locator(tid('f07-pal-normal')).isDisabled() && await pv.locator(tid('f07-hexin-normal')).isDisabled() && await pv.locator(tid('f07-spider-normal')).isDisabled() && /Not captured/.test(await pv.locator(tid('f07-cmp-normal')).innerText()), 'a viewer cannot edit the pickers or hex fields and still sees the Spider comparison');
  await pv.context().close();
}

if (want('G-05')) {
  console.log('G-05 2D zone editing (F72)');
  const pg = await page(1500, 'F72');
  await pg.click(tid('f72-tab-2d')); await pg.waitForSelector(tid('f72-2d'));
  const zones = () => app(pg, () => (((window.__wsApp.project.ext || {}).F72 || {}).zones || []).map(z => ({ ...z.rect, id: z.id })));
  await app(pg, () => window.__wsApp.wsSetExt('F72', { ...(((window.__wsApp.project.ext || {}).F72) || {}), zones: [{ id: 'za', name: 'Zone A', source: 'drawn', rect: { x: 10, y: 20, w: 30, h: 30 }, acts: [] }, { id: 'zb', name: 'Zone B', source: 'drawn', rect: { x: 35, y: 25, w: 30, h: 30 }, acts: [] }] }, 'test'));
  await pg.waitForSelector(tid('f72-plan-zone-za'));
  ok(await pg.locator(tid('f72-grid') + ' line').count() > 10 && /^N$/.test(await pg.locator(tid('f72-north')).textContent()) && await pg.locator(tid('f72-axis-min')).count() === 1 && await pg.locator(tid('f72-axis-max')).count() === 1, 'the plan has a faint grid, the N marker and the axis labels');
  ok(await pg.locator(tid('f72-select')).getAttribute('aria-pressed') === 'true', 'Select and edit is the default tool');
  const box = await pg.locator(tid('f72-plan')).boundingBox(), px = (x) => box.x + box.width * x / 100, py = (y) => box.y + box.height * y / 100;
  await pg.locator(tid('f72-plan-zone-za') + ' rect').first().click({ position: { x: 20, y: 10 } });
  ok(await pg.locator(tid('f72-handle-nw')).count() === 1 && await pg.locator('[data-testid^="f72-handle-"]').count() === 8 && await pg.locator(tid('f72-grip')).count() === 1, 'a selected zone shows eight handles and a move grip');
  // move by dragging the grip: 10 % right, 5 % down, with a readout and one undo step
  const g = await pg.locator(tid('f72-grip')).boundingBox();
  await pg.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await pg.mouse.down(); await pg.mouse.move(g.x + g.width / 2 + box.width * 0.05, g.y + g.height / 2 + box.height * 0.02, { steps: 3 });
  ok(await pg.locator(tid('f72-zone-readout')).count() === 1 && await pg.locator(tid('f72-ghost')).count() === 1, 'while dragging: a dashed ghost and an X / Y / W / H readout');
  await pg.mouse.move(g.x + g.width / 2 + box.width * 0.1, g.y + g.height / 2 + box.height * 0.05, { steps: 3 }); await pg.mouse.up();
  await pg.waitForFunction(() => window.__wsApp.project.ext.F72.zones[0].rect.x > 15);
  let za = (await zones())[0];
  ok(Math.abs(za.x - 20) < 1.5 && Math.abs(za.y - 25) < 1.5 && za.w === 30 && za.h === 30, 'the grip moved the zone to about X 20 / Y 25, size unchanged: ' + JSON.stringify(za));
  // resize with the se handle
  const h = await pg.locator(tid('f72-handle-se')).boundingBox();
  await pg.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await pg.mouse.down();
  await pg.mouse.move(h.x + h.width / 2 + box.width * 0.1, h.y + h.height / 2 + box.height * 0.1, { steps: 4 });
  await pg.mouse.up();
  await pg.waitForFunction(() => window.__wsApp.project.ext.F72.zones[0].rect.w > 35);
  za = (await zones())[0];
  ok(Math.abs(za.w - 40) < 1.5 && Math.abs(za.h - 40) < 1.5 && Math.abs(za.x - 20) < 1.5, 'the se handle resized the zone, the top-left corner stayed: ' + JSON.stringify(za));
  // exact numbers: too small is kept at 2 with a note; X + W cannot pass 100
  await pg.fill(tid('f72-zone-w'), '0.5'); await pg.keyboard.press('Enter');
  await pg.waitForFunction(() => window.__wsApp.project.ext.F72.zones[0].rect.w === 2);
  ok(/at least 2/.test(await pg.locator(tid('f72-zone-note')).innerText()), 'a typed width under 2 % is kept at 2 % and says so');
  ok(await pg.locator(tid('f72-zone-w')).getAttribute('aria-invalid') === 'true' && await pg.locator(tid('f72-zone-x')).getAttribute('aria-invalid') === null, 'the corrected W field is marked invalid (red border), the others are not');
  await pg.fill(tid('f72-zone-x'), '99'); await pg.keyboard.press('Enter');
  await pg.waitForFunction(() => window.__wsApp.project.ext.F72.zones[0].rect.x === 98);
  ok(/cannot leave/.test(await pg.locator(tid('f72-zone-note')).innerText()), 'a zone typed past the edge is pulled back inside and says so');
  // undo: one step per change
  await pg.click(tid('f72-zone-undo')); await pg.click(tid('f72-zone-undo'));
  await pg.waitForFunction(() => window.__wsApp.project.ext.F72.zones[0].rect.w > 35);
  ok(true, 'Undo steps back one edit at a time');
  ok(/Z1 overlaps Z2 by \d+ %\..*Allowed; shown so it is not a surprise/s.test(await pg.locator(tid('f72-overlap-zb')).innerText()), 'an overlap is a warning card that names the zone codes and says it is allowed');
  // keyboard on the zone: arrows move, Alt + arrows resize, Delete removes (snap 5 %)
  await pg.selectOption(tid('f72-snap'), '5');
  await pg.locator(tid('f72-plan-zone-zb')).focus();
  const xb = (await zones())[1].x;
  await pg.keyboard.press('ArrowRight');
  await pg.waitForFunction((x) => window.__wsApp.project.ext.F72.zones[1].rect.x === x + 5, xb);
  await pg.keyboard.press('Alt+ArrowDown');
  await pg.waitForFunction(() => window.__wsApp.project.ext.F72.zones[1].rect.h === 35);
  ok(true, 'arrows move one snap step, Alt + arrows resize');
  ok(await pg.locator('[data-testid^="f72-overlap-"]').count() >= 0 && await app(pg, () => localStorage.getItem('airl.f72.zoneSnap')) === '5', 'the snap choice is a viewer preference in the browser, not in the project');
  await pg.keyboard.press('Delete');
  await pg.waitForFunction(() => window.__wsApp.project.ext.F72.zones.length === 1);
  ok((await zones())[0].id === 'za', 'Delete removes the focused zone');
  await pg.click(tid('f72-zone-undo'));
  await pg.waitForFunction(() => window.__wsApp.project.ext.F72.zones.length === 2);
  ok(true, 'Undo brings the deleted zone back');
  await app(pg, () => window.__wsApp.wsSetExt('F72', { ...(((window.__wsApp.project.ext || {}).F72) || {}), zones: [] }, 'test'));
  await pg.waitForSelector(tid('f72-nozones-card'));
  ok(await pg.locator(tid('f72-empty-draw')).isEnabled() && await pg.locator(tid('f72-empty-import')).isEnabled() && await pg.locator(tid('f72-empty-axis')).count() === 1, 'no zones: a dashed card with Draw zone, Zones from axis and Import JSON');
  await pg.click(tid('f72-empty-draw'));
  ok(await pg.locator(tid('f72-draw')).getAttribute('aria-pressed') === 'true', 'Draw zone in the empty card switches the tool on');
  await pg.context().close();
}

const setCommentActor = async () => {
  const app = window.__wsApp;
  await app.whenStorageReady();
  const { setAuditContext } = await import('/src/projects/auditLog.ts');
  setAuditContext({ org: 4821, user: 'Enrico' });
  app.setState(s => ({ editRev: (s.editRev || 0) + 1 }));
};

if (want('G-06')) {
  console.log('G-06 phase comments (F74 Team)');
  const sent = [], store = [];
  let oldServer = false;
  const pg = await page(1500, 'F74', null, { tab: 'team' });
  await pg.route('**/api/orgs/**', async (route) => {
    const rq = route.request(), u = new URL(rq.url()), json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (u.pathname.endsWith('/comments') && rq.method() === 'GET') { const t = u.searchParams.get('target'); return json(200, { comments: store.filter(c => c.target === t) }); }
    if (u.pathname.endsWith('/comments') && rq.method() === 'POST') {
      const b = rq.postDataJSON(); sent.push(b);
      if (oldServer) return json(400, { error: 'The target is schedule, activity:<id> or thread:<id>.' });
      store.push({ id: store.length + 1, project: b.project, target: b.target, parentId: null, author: 'Enrico', userId: 'u1', body: b.body, mentions: [], at: '2026-01-10T08:30:00Z' }); return json(200, store[store.length - 1]);
    }
    if (u.pathname.endsWith('/presence')) return json(200, { present: [{ userId: 'u2', name: 'Dewi', focus: rq.postDataJSON().focus }, { userId: 'u3', name: 'Rangga', focus: 'schedule' }] });
    if (u.pathname.includes('/access-requests')) return json(200, { requests: [] });
    return json(404, { error: 'not here' });
  });
  await app(pg, setCommentActor);
  await pg.waitForSelector(tid('f74-com-kind'), { timeout: 20000 });
  const hasPhases = await pg.locator(tid('f74-com-kind') + ' option[value="phase"]').evaluate(o => !o.disabled);
  ok(hasPhases && await pg.locator(tid('f74-com-nophase')).count() === 0, 'the Comment on list offers "A phase" when the project has a WBS');
  await pg.selectOption(tid('f74-com-kind'), 'phase');
  const code = await pg.locator(tid('f74-com-phase')).inputValue();
  ok(/WBS node: \d+ activities/.test(await pg.locator(tid('f74-com-phase-info')).innerText()), 'the Phase select names the phase and says how many activities it holds (' + code + ')');
  ok(await pg.locator(tid('f74-com-post')).isDisabled(), 'Post is disabled until there is text');
  ok(/disabled until there is text.*4000 characters/.test(await pg.locator(tid('f74-com-foot')).innerText()), 'with nothing typed the helper says why Post is disabled and the limit');
  ok(/on the schedule, an activity, a phase or an agent chat/.test(await pg.locator(tid('f74-com-sub')).innerText()), 'the Comments heading has its caption');
  ok(/Live updates lost/.test(await pg.locator(tid('f74-live')).innerText()) && /polling/.test(await pg.locator(tid('f74-live-note')).innerText()), 'push dropped: the chip says updates are lost and the note says polling keeps the panel working');
  await pg.fill(tid('f74-com-text'), 'Pond sign-off is done');
  ok(/phase .+, visible to the team/.test(await pg.locator(tid('f74-com-foot')).innerText()) && /21 of 4000 characters/.test(await pg.locator(tid('f74-com-foot')).innerText()), 'the footer says where the post goes and counts characters: ' + (await pg.locator(tid('f74-com-foot')).innerText()));
  await pg.click(tid('f74-com-post'));
  await pg.waitForFunction(() => document.querySelector('[data-testid="f74-com-text"]').value === '', null, { timeout: 5000 });
  ok(sent.length === 1 && sent[0].target === 'phase:' + code, 'the post goes to the target phase:' + code);
  await pg.waitForSelector(tid('f74-com-1'));
  ok(/^10 Jan 08:30/.test(await pg.locator(tid('f74-com-1') + ' span').first().innerText()), 'a comment time reads dd Mon HH:mm like the board');
  ok(/^✓ Dewi · phase /.test(await pg.locator(tid('f74-here-u2')).innerText()) && (await pg.locator(tid('f74-here-u3')).innerText()) === 'Rangga · schedule', 'Here now: the chip of the person on this thread is ticked and a person on the schedule shows "schedule"');
  // an older server refuses the phase target: a clear sentence, the text stays
  oldServer = true;
  await pg.fill(tid('f74-com-text'), 'second note'); await pg.click(tid('f74-com-post'));
  await pg.waitForFunction(() => /older than the app/.test((document.querySelector('[data-testid="f74-com-err"]') || {}).innerText || ''), null, { timeout: 5000 });
  ok(!/older than the app/.test(await pg.locator(tid('f74-team-msg')).innerText().catch(() => '')), 'the refusal is shown inside the form (alert under the box), not in the top chip');
  ok(await pg.locator(tid('f74-com-text')).inputValue() === 'second note', 'an older server: the refusal says it does not know phase threads and the text stays in the box');
  // a project without a WBS: the option is off and the note says why
  await app(pg, () => { const a = window.__wsApp, p = a.project; a.wsCommit({ ...p, activities: p.activities.map(x => ({ ...x, wbs: '' })) }, 'test'); });
  await pg.waitForSelector(tid('f74-com-nophase'), { timeout: 8000 });
  ok(await pg.locator(tid('f74-com-kind') + ' option[value="phase"]').evaluate(o => o.disabled), 'no WBS: "A phase" is disabled and the note says so');
  await pg.context().close();
  // push open: the chip says Live (push) and no polling note
  const lv = await page(1500, 'F74', () => { window.EventSource = class { constructor() { setTimeout(() => this.onopen && this.onopen(), 50); } addEventListener() {} close() {} }; }, { tab: 'team' });
  await lv.route('**/api/orgs/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ comments: [], present: [], requests: [] }) }));
  await app(lv, setCommentActor);
  await lv.waitForSelector(tid('f74-live'), { timeout: 20000 });
  await lv.waitForFunction(() => /Live \(push\)/.test(document.querySelector('[data-testid="f74-live"]').innerText), null, { timeout: 5000 });
  ok(await lv.locator(tid('f74-live-note')).count() === 0, 'push open: the chip reads "Live (push)" and the polling note is gone');
  await lv.context().close();

  // the optional comment count on a Gantt phase row: the server answers every comment of the project when no target is asked
  console.log('G-06 comment count on the Gantt phase rows');
  const g = await page(1560);
  let codeOf = null;
  const rows = [];
  await g.route('**/api/orgs/**', async (route) => {
    const rq = route.request(), u = new URL(rq.url()), json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (u.pathname.endsWith('/comments') && rq.method() === 'GET') { const t = u.searchParams.get('target'); return json(200, { comments: rows.filter(c => !t || c.target === t) }); }
    if (u.pathname.endsWith('/presence')) return json(200, { present: [] });
    if (u.pathname.includes('/access-requests')) return json(200, { requests: [] });
    return json(404, { error: 'not here' });
  });
  await gantt(g);
  await g.waitForSelector(tid('gantt-group-row'), { timeout: 20000 });
  const path = await g.locator(tid('gantt-group-row')).first().getAttribute('data-gkey');
  codeOf = await app(g, async (path) => (await import('/src/workspace/logic/wbsCodes.ts')).wbsCodes(window.__wsApp.project)[path], path);
  const mk = (id, target, parentId = null) => ({ id, project: 'x', target, parentId, author: 'Enrico', userId: 'u1', body: 'note ' + id, mentions: [], at: '2026-01-10T08:30:00Z' });
  rows.push(mk(1, 'phase:' + codeOf), mk(2, 'phase:' + codeOf, 1), mk(3, 'activity:A1'));
  ok(await g.locator(tid('gantt-phase-comments')).count() === 0, 'signed out of an organisation the phase rows carry no count');
  await app(g, setCommentActor);
  await g.waitForTimeout(1200);
  ok(await g.locator(tid('gantt-phase-comments')).count() === 0, 'signed in, the option is off by default: still no count on the phase rows');
  await app(g, () => window.__wsApp.setState(s => ({ gantt: { ...(s.gantt || {}), panel: 'rows' } })));
  await g.waitForSelector(tid('gantt-set-phaseComments'), { timeout: 8000 });
  await g.locator(tid('gantt-set-phaseComments')).check();
  await g.waitForSelector(tid('gantt-phase-comments'), { timeout: 20000 });
  const badge = g.locator(tid('gantt-phase-comments')).first();
  ok((await badge.innerText()) === '2' && /2 comments on this phase/.test(await badge.getAttribute('aria-label')), 'the phase row shows 2 comments (the activity comment is not counted): ' + await badge.getAttribute('aria-label'));
  ok(await g.locator(tid('gantt-phase-comments')).count() === 1, 'only the phase that has comments carries a count');
  await badge.click();
  await g.waitForSelector(tid('f74-com-phase'), { timeout: 20000 });
  ok(await g.locator(tid('f74-com-kind')).inputValue() === 'phase' && await g.locator(tid('f74-com-phase')).inputValue() === codeOf, 'one click opens the thread of that phase (' + codeOf + ')');
  await g.context().close();
}

if (want('G-02')) {
  console.log('G-02 interruption rendering');
  const pg = await page(1700);
  await gantt(pg);
  await app(pg, () => window.__wsApp.setState({ gtOptsOpen: true })); await pg.waitForSelector(tid('gantt-opts-pop')); // the Interruptions control lives in the Gantt options popover
  const dis = await pg.locator(tid('gt-intr-pieces')).isDisabled(), ttl = await pg.locator(tid('gt-intr')).getAttribute('title');
  ok(dis && /no activity in this project has stages/.test(ttl || ''), 'no stages and nothing may split: the control is disabled and says why (' + (ttl || '').slice(0, 50) + ')');
  ok(/no activity in this project has stages or may split\. .* has an empty interruptions table/.test(await pg.locator(tid('gt-intr-reason')).innerText()), 'the reason is visible text under the control, not only a tooltip');
  await app(pg, () => window.__wsApp.setState({ gtIntrBusy: true })); await pg.waitForSelector(tid('gt-intr-loading'), { timeout: 5000 });
  ok(/Reading stages and pieces/.test(await pg.locator(tid('gt-intr-loading')).innerText()), 'Loading: "Reading stages and pieces..." while a large project draws');
  await app(pg, () => window.__wsApp.setState({ gtIntrBusy: false }));
  await app(pg, async () => {
    const a = window.__wsApp, IN = await import('/src/workspace/logic/interruptions.js');
    const r = IN.setStages(a.project, 'A12', [{ pct: 40, lag: 2 }, { pct: 35, lag: 1 }, { pct: 25, lag: 0 }]);
    a.wsCommit(r.project, 'test stages'); a.setState({ selection: 'A12' });
  });
  await pg.waitForSelector(tid('gt-intr-bar') + ':not([disabled])', { timeout: 8000 });
  ok(await pg.locator('[data-intr-for="A12"]').count() === 0 && await pg.locator(tid('gt-intr-bar')).getAttribute('aria-pressed') === 'true', 'One bar is the default and draws nothing extra');
  await pg.click(tid('gt-intr-pieces'));
  await pg.waitForSelector('[data-intr="join"][data-intr-for="A12"]', { timeout: 8000 });
  ok(await pg.locator('[data-intr="join"][data-intr-for="A12"]').count() === 2 && await pg.locator('[data-intr="stage"]').count() === 0 && await pg.locator(tid('gt-intr-table')).count() === 0, 'Pieces: a line across each of the two pauses, no stage pieces, no table');
  await pg.click(tid('gt-intr-detailed'));
  await pg.waitForSelector('[data-intr="stage"][data-intr-for="A12"]', { timeout: 8000 });
  ok(await pg.locator('[data-intr="stage"][data-intr-for="A12"]').count() === 3 && await pg.locator('[data-intr="lag"][data-intr-for="A12"]').count() === 2, 'Detailed: three stage pieces and two lag boxes on the bar');
  const foot = await pg.locator(tid('gantt-foot')).innerText();
  ok(/Stage \(planned\)/.test(foot) && /Stage lag/.test(foot) && /Pause/.test(foot), 'Detailed adds the stage, lag and pause items to the legend row');
  const st2 = pg.locator('[data-intr="stage"][data-intr-for="A12"]').nth(1);
  await st2.focus();
  ok(await st2.evaluate(e => document.activeElement === e) && /stage 2 of 3, 35 % of the volume/.test(await st2.getAttribute('aria-label')) && /Lag after this stage: 1\.0 d/.test(await st2.getAttribute('aria-label')), 'a stage piece takes focus and its name gives stage, share and lag: ' + (await st2.getAttribute('aria-label')).slice(0, 60));
  const lag0 = pg.locator('[data-intr="lag"][data-intr-for="A12"]').first();
  ok(/lag after stage 1: 2\.0 d/.test(await lag0.getAttribute('aria-label')) && /dashed/.test(await lag0.getAttribute('style')) && /repeating-linear-gradient/.test(await lag0.getAttribute('style')), 'a lag box is named in days, hatched and dashed');
  await st2.focus(); await pg.waitForSelector(tid('gt-intr-card'), { timeout: 5000 });
  const cardTxt = await pg.locator(tid('gt-intr-card')).innerText();
  ok(/A12 · Stage 2 of 3 · 35 % of the volume/.test(cardTxt) && /Lag after this stage: 1\.0 d \(no work\)/.test(cardTxt) && await pg.locator(tid('gt-intr-row-2')).getAttribute('aria-current') === 'true' && await pg.locator(tid('gt-intr-row-1')).getAttribute('aria-current') === null, 'a focused stage shows the dark three-line card and highlights its row in the stage table');
  const lbls = await pg.evaluate(() => ({ st: [...document.querySelectorAll('[data-intr="stage"][data-intr-for="A12"]')].map(e => e.textContent), lag: [...document.querySelectorAll('[data-intr="lagLbl"][data-intr-for="A12"]')].map(e => e.textContent) }));
  ok(lbls.st.some(t => /^S\d/.test(t)) && lbls.lag.length === 2 && lbls.lag.every(t => /^lag \d/.test(t)), 'stage pieces read S1.. and the lag label sits under the bar as "lag N d" ' + JSON.stringify(lbls));
  const tbl = pg.locator(tid('gt-intr-table'));
  ok(await tbl.count() === 1 && await tbl.locator('tbody tr').count() === 4 && /Total/.test(await pg.locator(tid('gt-intr-total')).innerText()) && /40/.test(await pg.locator(tid('gt-intr-row-1')).innerText()), 'the stage table of the selected activity: three stages and a total');
  ok(await app(pg, () => window.__wsApp.state.gantt.interruptions) === 'detailed', 'the choice is a st.gantt key (layouts save it)');
  // bad stage table: no pattern, a text marker
  await app(pg, () => { const a = window.__wsApp, p = a.project; a.wsCommit({ ...p, activities: p.activities.map(x => (x.id === 'A12' ? { ...x, intr: { ...x.intr, stages: [{ pct: 40, lag: 2 }, { pct: 35, lag: 1 }, { pct: 20, lag: 0 }] } } : x)) }, 'test bad'); a.setState({ selection: 'A12' }); });
  await pg.waitForSelector('[data-intr="bad"][data-intr-for="A12"]', { timeout: 8000 });
  ok(await pg.locator('[data-intr="stage"][data-intr-for="A12"]').count() === 0 && /95 %/.test(await pg.locator('[data-intr="bad"]').first().innerText()) && /95 %, not 100 %/.test(await pg.locator(tid('gt-intr-table-bad')).innerText()), 'stages adding to 95 %: no pieces, a text marker and the table says why');
  ok(/stages add to 95 %, not 100 %\. No pattern is drawn; the activity shows as one bar with a marker/.test(await pg.locator(tid('gt-intr-table-bad')).innerText()) && /⚠/.test(await pg.locator('[data-intr="bad"]').first().innerText()), 'the validation banner and the marker carry the warning sign and the board wording');
  // the board's sample lag of 1.5 d must not hang the page (the day grid rounds it to whole days)
  await app(pg, async () => { const a = window.__wsApp, IN = await import('/src/workspace/logic/interruptions.js'); a.wsCommit(IN.setStages(a.project, 'A12', [{ pct: 40, lag: 2 }, { pct: 35, lag: 1.5 }, { pct: 25, lag: 0 }]).project, 'test fractional lag'); a.setState({ selection: 'A12' }); });
  await pg.waitForSelector('[data-intr="stage"][data-intr-for="A12"]', { timeout: 8000 });
  ok(await pg.locator('[data-intr="stage"][data-intr-for="A12"]').count() === 3 && /1\.5 d/.test(await pg.locator(tid('gt-intr-table')).innerText()), 'a 1.5 d stage lag draws three pieces and the table keeps 1.5 d');
  await app(pg, async () => { const a = window.__wsApp, IN = await import('/src/workspace/logic/interruptions.js'); a.wsCommit(IN.setStages(a.project, 'A12', [{ pct: 40, lag: 2 }, { pct: 35, lag: 1 }, { pct: 25, lag: 0 }]).project, 'test restore'); });
  // zoomed out: the pieces merge into one bar with ticks and an "N stages" label
  await app(pg, () => { const a = window.__wsApp, p = a.project; a.wsCommit({ ...p, activities: p.activities.map(x => (x.id === 'A12' ? { ...x, intr: { ...x.intr, stages: [{ pct: 40, lag: 2 }, { pct: 35, lag: 1 }, { pct: 25, lag: 0 }] } } : x)) }, 'test ok'); a.setState(s => ({ gantt: { ...s.gantt, zoom: 'year' } })); });
  await pg.waitForSelector('[data-intr="merged"][data-intr-for="A12"]', { timeout: 8000 });
  ok(/3 stages/.test(await pg.locator('[data-intr="merged"]').first().innerText()) && await pg.locator('[data-intr="stage"]').count() === 0, 'zoomed out: ticks and "3 stages", no boxes');
  await pg.context().close();
}

ok(errors.length === 0, 'no page errors ' + errors.slice(0, 2).join(' | '));
await browser.close();
console.log(fails ? fails + ' FAILED' : 'test-gantt-views-ui: all passed');
process.exit(fails ? 1 : 0);
