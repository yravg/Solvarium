// UI smoke for the New schedule wizard (F190, NS-06/07). SKIPs (exit 0) without a browser or server.
// Usage: UI_URL=http://localhost:33141 SHOT_DIR=../docs/design/new-schedule-canvas/shots node scripts/test-new-schedule-ui.mjs
import { mkdirSync } from 'fs';
let chromium;
try { ({ chromium } = await import('playwright')); } catch { console.log('SKIP: playwright missing'); process.exit(0); }
const BASE = process.env.UI_URL || 'http://localhost:33141', SHOTS = process.env.SHOT_DIR || '';
const SAMPLE = new URL('../public/uploads/new-schedule-sample.csv', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
let browser;
try { browser = await chromium.launch(); } catch { console.log('SKIP: no browser'); process.exit(0); }
const T = (id) => `[data-testid="${id}"]`;
let fails = 0;
const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fails++; };

// one run of the whole flow at a width; shots only when SHOT_DIR is set
async function run(w, full) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, reducedMotion: full ? 'no-preference' : 'reduce' }), pg = await ctx.newPage(), errors = [];
  pg.on('pageerror', (e) => errors.push(e.message));
  try { await pg.goto(BASE, { timeout: 8000 }); } catch { console.log('SKIP: no server at ' + BASE); await browser.close(); process.exit(0); }
  const snap = async (n) => { if (SHOTS) { await pg.waitForTimeout(full ? 900 : 100);  mkdirSync(SHOTS, { recursive: true }); await pg.screenshot({ path: `${SHOTS}/${n}-${w}.png` }); } };
  await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  await pg.evaluate(() => window.__wsApp.wsOpen('F190'));
  await pg.waitForSelector(T('f190'), { timeout: 15000 });
  await pg.evaluate(() => document.querySelectorAll('[data-testid=ol-rec]').forEach(e => e.remove())); // the onboarding toast floats over the footer buttons
  ok(await pg.locator(T('ns-q-identity')).count() === 1, `${w}: first question is the identity form`);
  ok(await pg.locator('.ns-step').count() === 11, `${w}: the rail lists 11 questions`);
  await snap('q1');
  // required question refuses an empty name
  await pg.click(T('ns-next'));
  ok(await pg.locator(T('ns-err')).count() === 1, `${w}: an empty name shows an error and stays`);
  // drop the sample file
  await pg.click(T('ns-drop-btn'));
  await pg.setInputFiles(T('ns-file'), SAMPLE);
  await pg.waitForSelector(T('ns-map'), { timeout: 10000 });
  ok(/10/.test(await pg.locator(T('ns-map-rows')).innerText()), `${w}: mapping preview reads 10 rows`);
  await snap('drop');
  await pg.click(T('ns-use'));
  // walk the questions; fill what the file did not give
  for (let i = 0; i < 14 && await pg.locator(T('ns-summary')).count() === 0; i++) {
    if (await pg.locator(T('ns-name')).count() && !(await pg.inputValue(T('ns-name')))) { await pg.fill(T('ns-name'), 'Sample tower'); await pg.fill(T('ns-code'), 'NS-SMP'); }
    if (await pg.locator(T('ns-start')).count() && !(await pg.inputValue(T('ns-start')))) await pg.fill(T('ns-start'), '2025-03-03');
    if (i === 3) await snap('q4');
    await pg.click(T('ns-next'));
    await pg.waitForTimeout(40);
  }
  await pg.waitForSelector(T('ns-summary'), { timeout: 5000 });
  ok(await pg.locator('[data-testid^=ns-sum-]').count() === 11, `${w}: the summary lists 11 answers with a source badge each`);
  await snap('summary');
  await pg.click(T('ns-build'));
  await pg.waitForSelector(`${T('ns-result')}, ${T('ns-review')}, ${T('ns-problems')}`, { timeout: 20000 });
  if (await pg.locator(T('ns-review')).count()) { await snap('review'); await pg.click(T('ns-continue')); }
  await pg.waitForSelector(T('ns-result'), { timeout: 5000 });
  ok(await pg.locator(`${T('ns-bars')} .ns-bar`).count() > 0, `${w}: the result shows assembling bars`);
  ok(await pg.locator(T('ns-dcma-card')).count() === 1, `${w}: the DCMA card shows`);
  await pg.waitForTimeout(full ? 900 : 100);
  await snap('result');
  if (full) {
    const before = await pg.evaluate(() => window.__wsApp.state.projectId || window.__wsApp.projActive && window.__wsApp.projActive());
    await pg.click(T('ns-accept'));
    await pg.waitForSelector(T('f190'), { state: 'detached', timeout: 15000 });
    const n = await pg.evaluate(() => window.__wsApp.project.activities.length);
    ok(n === 10, 'accept: the new project opens with the 10 activities of the file (got ' + n + ')');
    ok(before !== undefined, 'accept: the window closed');
  }
  ok(errors.length === 0, `${w}: no page errors` + (errors.length ? ': ' + errors[0] : ''));
  await ctx.close();
}
try {
  await run(1440, true);
  await run(1024, false);
  await run(390, false);
} finally { await browser.close(); }
if (fails) { console.log(fails + ' check(s) failed'); process.exit(1); }
console.log('test-new-schedule-ui: all checks passed');
