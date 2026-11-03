// UI smoke for the PlanLab parity tab (F90): the eighth header group fits at 1280 px, the counts and the status filter, the Open buttons (a header tab and a
// workspace window), and the runner under each of the five features added with the tab. Runs on the Spider demo project 1km_road_1.json (public/uploads/spider-demo).
//
// Usage: node scripts/test-planlab-tab-ui.mjs    (npm run dev first; UI_URL for another port; SHOT_DIR=... keeps screenshots; SKIPs when the demo file is missing)
import { chromium } from 'playwright';
import { existsSync, readFileSync } from 'node:fs';
import { FEATURES, counts, AREAS } from '../src/workspace/logic/planlabFeatures.js';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.SHOT_DIR || '';
const DEMO = new URL('../public/uploads/spider-demo/1km_road_1.json', import.meta.url);
if (!existsSync(DEMO)) { console.log('test-planlab-tab-ui: SKIP (no 1km_road_1.json under public/uploads/spider-demo)'); process.exit(0); }

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const C = counts(FEATURES);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
await pg.addLocatorHandler(pg.locator('[data-testid="login-gate"]'), () => pg.click('[data-testid="login-submit"]'));   // E-05: the Spider import lists an Admin user, the gate asks again on every project switch
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource/i.test(m.text())) errors.push(m.text().slice(0, 160)); });
const count = (sel) => pg.locator(sel).count();
const text = async (sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const shot = (n) => (SHOTS ? pg.screenshot({ path: SHOTS + '/planlab-' + n + '.png' }) : null);

try {
  await pg.goto(BASE); await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  await openTab(pg, 'Projects');
  await pg.setInputFiles(T('project-import-input'), { name: '1km_road_1.json', mimeType: 'application/json', buffer: readFileSync(DEMO) });
  await pg.waitForSelector(T('calc-chip') + ', ' + T('parent-prompt'), { timeout: 30000 });
  if (await pg.isVisible(T('parent-prompt'))) { await pg.click(T('parent-new')); await pg.waitForSelector(T('calc-chip')); }
  await pg.waitForTimeout(400);
  const panel = await pg.$('button[title="Close"]'); if (panel) await panel.click();

  // ---- the eighth group fits the header row at 1280 px
  ok(await count('[data-testid^="hdr-group-"]') === 11 && await count(T('hdr-group-planlab')) === 1, 'the header shows eleven groups at 1280 px, PlanLab parity among them');
  const box = await pg.locator(T('hdr-group-planlab')).boundingBox();
  ok(!!box && box.x >= 0 && box.x + box.width <= 1280, 'the PlanLab parity group sits inside the 1280 px window (' + (box ? Math.round(box.x + box.width) : '-') + ' px)');
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal page scroll');
  const last = await pg.evaluate(() => { const g = [...document.querySelectorAll('[data-testid^="hdr-group-"]')]; return g[g.length - 1].getAttribute('data-testid'); });
  ok(last === 'hdr-group-addins', 'the Add-ins tab is the last group');

  // ---- the tab
  await openTab(pg, 'planlab'); await pg.waitForSelector(T('f90'));
  ok(await pg.getAttribute(T('hdr-group-planlab'), 'aria-selected') === 'true', 'the group is selected when the tab is open');
  ok(await count(T('kpi-strip')) === 0, 'no KPI strip over the tab');
  ok(await text(T('f90-count-total')) === C.total + ' features', 'total count: ' + C.total);
  for (const s of ['existing', 'partial', 'missing', 'added']) ok((await text(T('f90-count-' + s))).endsWith(String(C[s])), s + ' count: ' + C[s]);
  ok(await count('[data-testid^="f90-row-"]') === C.total, 'one row per feature');
  ok(await count('[data-testid^="f90-area-"]') === AREAS.length, 'grouped by area (' + AREAS.length + ')');
  ok(await count(T('f90-backlog')) === 1 && await count('[data-testid^="f90-backlog-"]') === C.missing, 'the backlog lists every missing feature');
  ok(/day-grid/.test(await text(T('f90-day-grid'))), 'the day-grid note is shown');
  await shot('all');

  // ---- the status filter
  for (const s of ['existing', 'partial', 'missing', 'added']) {
    await pg.click(T('f90-filter-' + s)); await pg.waitForTimeout(100);
    const rows = await pg.evaluate(() => [...document.querySelectorAll('[data-testid^="f90-row-"]')].map(r => r.getAttribute('data-status')));
    ok(rows.length === C[s] && rows.every(x => x === s), 'filter ' + s + ': ' + C[s] + ' rows, all ' + s);
  }
  ok(await count(T('f90-backlog')) === 0, 'the backlog hides under the Added filter');
  await pg.click(T('f90-filter-missing')); ok(await count(T('f90-backlog')) === 1, 'and shows under Missing');
  await pg.click(T('f90-filter-all')); ok(await count('[data-testid^="f90-row-"]') === C.total, 'All shows every row again');
  await pg.reload(); await pg.waitForSelector(T('f90'), { timeout: 30000 });
  ok(await count(T('f90')) === 1, 'a reload keeps the tab (#tab=planlab)');

  // ---- Open: a window, then a header tab
  const missing = FEATURES.find(r => r.status === 'missing');
  ok(await count(T('f90-open-' + missing.id)) === 0, 'a missing feature has no Open button');
  await pg.click(T('f90-open-workspace-home')); await pg.waitForSelector(T('f89'), { timeout: 15000 });
  ok(true, 'Open on a partial feature opens its workspace window (F89)');
  await pg.click(T('ws-close-F89')); await pg.waitForSelector(T('ws-win-F89'), { state: 'detached' });
  await pg.click(T('f90-open-view-state-url')); await pg.waitForSelector(T('gantt-scroll'), { timeout: 15000 });
  ok(true, 'Open on an existing feature goes to its header tab (Gantt)');
  await openTab(pg, 'planlab'); await pg.waitForSelector(T('f90'));

  // ---- the five runners
  await pg.click(T('f90-filter-added'));
  for (const id of ['decision-delay', 'reporting-age', 'scenario-rank', 'shift-advisor', 'mobilisation-cost']) {
    await pg.click(T('f90-try-' + id)); await pg.waitForSelector(T('f90-runner-' + id));
    await pg.click(T('f90-run-' + id));
    await pg.waitForSelector(T('f90-result-' + id), { timeout: 60000 });
    const res = await text(T('f90-result-' + id));
    const err = await count(T('f90-error-' + id));
    ok(res.length > 0 && !/\bws\.plp\./.test(res), id + ': a result with no raw i18n key' + (err ? ' (an error chip: ' + res.slice(0, 80) + ')' : ''));
    if (id === 'scenario-rank') ok(!err && (await count(T('f90-kpi-scenario-rank-best'))) === 1, 'scenario-rank: the best schedule is named');
    await shot('run-' + id);
  }
  ok(await count('[data-testid^="f90-row-"]') === 11, 'the Added filter still holds eleven rows after the runs');

  // ---- nothing was edited by the runs
  ok(await pg.getAttribute('[data-testid="ws-sb-dirty"]', 'data-dirty') === '0', 'the runs left the schedule alone (status bar: no unsaved changes)');

  ok(errors.length === 0, 'no page or console errors' + (errors.length ? ': ' + errors[0] : ''));
} catch (e) {
  console.log('  ✗ ' + (e && e.message ? e.message.split('\n')[0] : e)); fails++;
  try { await shot('fail'); } catch { /* no page */ }
} finally {
  await browser.close();
}
console.log(fails ? '\ntest-planlab-tab-ui: ' + fails + ' check(s) FAILED' : '\ntest-planlab-tab-ui: all passed');
process.exit(fails ? 1 : 0);
