// F192 Optimize and F193 Site canvas browser smoke in the workspace dev harness, on the Riverside demo project: empty, error and filled states,
// the window at 390 px, and no page or console error. F192 also shows a Targeted Optimization result (an.timecost.targeted) as its own series.
// Error states: F192 = the CPM the screens show fails (cpmForView stubbed, a cycle cannot be committed); F193 = a file that is not an image is refused.
// Usage: npx vite --host 127.0.0.1 --port 33185 & UI_URL=http://127.0.0.1:33185 node scripts/test-f192-f193-ui.mjs
//   (browser only: NOT_IN_CI in scripts/ci-suites.mjs; SHOTS=<dir> saves one screenshot per state)
import { chromium } from 'playwright';
import { markupPdf } from './make-markup-pdf.mjs';

const BASE = process.env.UI_URL || 'http://127.0.0.1:33185';
const SHOTS = process.env.SHOTS || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const count = (pg, id) => pg.locator(T(id)).count();

const browser = await chromium.launch();
const errors = [];
async function open(fid, width = 1280) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* storage off */ } });
  const pg = await ctx.newPage();
  await pg.route('**/api/agents/cli', route => route.fulfill({ json: { clis: [] } }));
  await pg.route('**/favicon.ico', route => route.fulfill({ status: 302, headers: { location: '/favicon.svg' } }));
  pg.on('pageerror', e => errors.push(fid + ': ' + e.message));
  // the dev server has no accounts API behind it: those requests answer 401
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource: the server responded with a status of 401/.test(m.text())) errors.push(fid + ': ' + m.text().slice(0, 200) + ' (' + m.location().url + ')'); });
  await pg.goto(BASE + '/ws-harness.html?f=' + fid);
  await pg.waitForSelector(T(fid.toLowerCase()), { timeout: 60000 });
  return pg;
}
const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + '/' + name + '.png' }); };
// the harness frame is a fixed box of the descriptor's width; the window itself is what is narrowed
const narrow = (pg) => pg.evaluate(() => { const f = document.querySelector('[data-ws-harness]'); f.style.left = '0'; f.style.top = '0'; f.style.width = '390px'; });
const frameOverflow = (pg) => pg.evaluate(() => { const f = document.querySelector('[data-ws-harness]'); return [f.scrollWidth, f.clientWidth]; });

// ---------- F192 Optimize ----------
console.log('F192 empty');
let pg = await open('F192');
await pg.waitForSelector(T('f192-empty-sol'));
ok(await count(pg, 'f192-empty-sol') === 1 && await count(pg, 'f192-scatter') === 0, 'before a run: the empty state says what to do, no chart');
ok(await pg.isEnabled(T('f192-run')) && await pg.isEnabled(T('f192-new')), 'Find solutions and Create New Scenario are enabled on the demo');
await shot(pg, 'f192-empty');

console.log('F192 filled');
await pg.click(T('f192-run'));
await pg.waitForSelector(T('f192-scatter'), { timeout: 120000 });
const dots = await pg.locator('[data-testid^="f192-dot-"]').count();
ok(dots >= 2, 'Find solutions draws the scatter with numbered dots (' + dots + ')');
ok(await count(pg, 'f192-empty-sol') === 0, 'the empty state is gone');
await pg.click(T('f192-mode-solutions'));
ok(await pg.locator(T('f192-table') + ' tbody tr').count() === dots, 'Solutions list has one row per dot');
await pg.click('[data-testid="f192-dot-1"]');
ok(await count(pg, 'f192-pop') === 1, 'a dot opens its popover');
await pg.click(T('f192-pop-close'));
await shot(pg, 'f192-filled');

console.log('F192 Targeted Optimization series');
const acts = await pg.evaluate(() => window.__wsApi.project().activities.filter(a => a.dur >= 3 && a.status !== 'Complete').slice(0, 2).map(a => a.id));
await pg.evaluate((ids) => window.__wsApp.setState(s => ({ an: { ...s.an, timecost: { ...(s.an.timecost || {}), targeted: { cuts: Object.fromEntries(ids.map(i => [i, 1])), addedCost: 1000, daysGained: ids.length, reached: true } } } })), acts);
await pg.click(T('f192-mode-scenarios'));
await pg.waitForSelector(T('f192-sc-targeted'), { timeout: 20000 });
ok(await pg.locator('[data-testid^="f192-dot-"]').count() === dots + 1, 'its result is one more dot, numbered after the found solutions');
ok(await count(pg, 'f192-color-targeted') === 1, 'listed as its own scenario with its own colour');
await pg.click('[data-testid="f192-dot-' + (dots + 1) + '"]');
await pg.click(T('f192-pop-tab-analyze'));
ok(await pg.isDisabled(T('f192-apply')), 'it cannot be applied from here (it changes durations: Accept stays in Targeted Optimization)');
await shot(pg, 'f192-targeted');
await pg.click(T('f192-targeted-clear'));
await pg.waitForSelector(T('f192-sc-targeted'), { state: 'detached', timeout: 20000 }).catch(() => {});
ok(await count(pg, 'f192-sc-targeted') === 0 && await pg.locator('[data-testid^="f192-dot-"]').count() === dots, 'Remove takes the series off the chart');
await pg.context().close();

console.log('F192 empty: no resources');
pg = await open('F192');
await pg.evaluate(() => { const p = JSON.parse(JSON.stringify(window.__wsApi.project())); p.resources = []; p.activities.forEach(a => { a.req = {}; }); window.__wsApi.commit(p, 'no resources'); });
await pg.waitForSelector(T('f192-empty-res'), { timeout: 20000 });
ok(await pg.isDisabled(T('f192-run')), 'no resources: the empty state explains it and Find solutions is off');
await shot(pg, 'f192-empty-res');
await pg.context().close();

console.log('F192 error');
pg = await open('F192');
await pg.evaluate(() => { const a = window.__wsApp; a.cpmForView = () => ({ ok: false, error: 'stubbed CPM failure' }); a.setState(s => ({ rev: (s.rev || 0) + 1 })); });
await pg.waitForSelector(T('f192-error'), { timeout: 20000 });
ok(await pg.getAttribute(T('f192-error'), 'role') === 'alert' && /\S/.test(await pg.innerText(T('f192-error'))), 'a CPM that fails shows an alert with text, not a blank chart');
ok(await pg.isDisabled(T('f192-run')) && await pg.isDisabled(T('f192-targeted')), 'Find solutions and Targeted Optimization are off');
await shot(pg, 'f192-error');
await pg.context().close();

console.log('F192 at 390 px');
pg = await open('F192', 390);
await narrow(pg);
await pg.click(T('f192-run'));
await pg.waitForSelector(T('f192-scatter'), { timeout: 120000 });
await pg.click(T('f192-mode-solutions'));
const [chartTop, listTop] = await pg.evaluate(() => [document.querySelector('[data-testid="f192-chart"]').getBoundingClientRect().top, document.querySelector('[data-testid="f192-list"]').getBoundingClientRect().top]);
ok(chartTop < listTop, 'the chart comes before the list (' + Math.round(chartTop) + ' < ' + Math.round(listTop) + ')');
ok(await pg.evaluate(() => getComputedStyle(document.querySelector('.opt-col-scen')).display === 'none'), 'the scenario column of the list is hidden');
const [sw, cw] = await frameOverflow(pg);
ok(sw <= cw + 1, 'no horizontal overflow in the window (' + sw + ' <= ' + cw + ')');
await shot(pg, 'f192-390');
await pg.context().close();

// ---------- F193 Site canvas ----------
console.log('F193 empty');
pg = await open('F193');
ok(await count(pg, 'sc-empty') === 1 && await pg.isEnabled(T('sc-upload')) && await pg.isEnabled(T('sc-sample-btn')), 'no image or block: the empty state with Upload and Use sample');
await shot(pg, 'f193-empty');

console.log('F193 error');
await pg.setInputFiles(T('sc-file'), { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
await pg.waitForSelector(T('sc-msg'), { timeout: 10000 });
const msg = await pg.innerText(T('sc-msg'));
ok(/notes\.txt/.test(msg) && /Nothing was added/.test(msg), 'a file that is not an image is refused by name: ' + msg.replace(/\s+/g, ' ').slice(0, 90));
ok(await count(pg, 'sc-empty') === 1 && await count(pg, 'sc-info') === 0, 'nothing was added');
await shot(pg, 'f193-error');

console.log('F193 filled');
await pg.click(T('sc-sample-btn'));
await pg.waitForSelector(T('sc-info'), { timeout: 10000 });
ok(await count(pg, 'sc-sample') === 1 && /\.svg/.test(await pg.innerText(T('sc-info'))) && await count(pg, 'sc-empty') === 0, 'Use sample puts the labelled sample plan on the board');
await pg.locator(T('sc-tool') + ' button').nth(1).click();
const bb = await pg.locator(T('sc-board')).boundingBox();
await pg.mouse.move(bb.x + bb.width * 0.3, bb.y + bb.height * 0.3);
await pg.mouse.down();
await pg.mouse.move(bb.x + bb.width * 0.5, bb.y + bb.height * 0.5, { steps: 5 });
await pg.mouse.up();
await pg.waitForSelector('[data-testid^="sc-block-"]', { timeout: 10000 });
ok(await pg.locator('[data-testid^="sc-block-"]').count() === 1 && await count(pg, 'sc-inspector') === 1, 'drawing on the board adds a block and opens its inspector');
await shot(pg, 'f193-filled');
// PDF markups (C-02): no PDF -> a hint; a PDF with a square and a polygon -> two blocks; again -> none new
await pg.selectOption(T('sc-source'), 'markup'); await pg.click(T('sc-generate'));
ok(/Upload a PDF plan/.test(await pg.innerText(T('sc-msg'))), 'PDF markups without a PDF says to upload one');
await pg.click(T('sc-remove-img'));
await pg.setInputFiles(T('sc-file'), { name: 'plan.pdf', mimeType: 'application/pdf', buffer: Buffer.from(markupPdf()) });
await pg.waitForSelector(T('sc-remove-img'), { timeout: 60000 });
await pg.waitForFunction(() => !/Upload a PDF/.test(document.querySelector('[data-testid="sc-msg"]')?.textContent || ''), null, { timeout: 60000 }).catch(() => {});
await pg.click(T('sc-generate'));
await pg.waitForFunction(() => /PDF markups/.test(document.querySelector('[data-testid="sc-msg"]')?.textContent || ''), null, { timeout: 60000 });
ok(await pg.locator('[data-testid^="sc-block-"]').count() === 3, 'the PDF markups source adds one block per markup (Zone A, Zone B) to the drawn one');
await pg.click(T('sc-generate'));
await pg.waitForFunction(() => /every markup already has one/.test(document.querySelector('[data-testid="sc-msg"]')?.textContent || ''), null, { timeout: 20000 });
ok(await pg.locator('[data-testid^="sc-block-"]').count() === 3, 'a second Generate adds nothing');
await pg.context().close();

console.log('F193 at 390 px');
pg = await open('F193', 390);
await narrow(pg);
await pg.click(T('sc-sample-btn'));
await pg.waitForSelector(T('sc-info'), { timeout: 10000 });
const [sw3, cw3] = await frameOverflow(pg);
ok(sw3 <= cw3 + 1, 'no horizontal overflow in the window (' + sw3 + ' <= ' + cw3 + ')');
const bw = (await pg.locator(T('sc-board')).boundingBox()).width;
ok(bw > 200 && bw <= 390, 'the board fits the width (' + Math.round(bw) + ' px)');
await shot(pg, 'f193-390');
await pg.context().close();

ok(errors.length === 0, 'no page or console error' + errors.map(e => '\n      ' + e).join(''));
await browser.close();
process.exit(fails ? 1 : 0);
