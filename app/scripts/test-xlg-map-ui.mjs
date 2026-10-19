// XLG-9 Vessel movement (F117) UI smoke in the workspace harness (dev server, UI_URL): the empty state without field coordinates, then a
// synthetic field (PF-01..PF-04, lat / lon) on the demo project with activities renamed to those platforms: map, markers, day slider,
// legend, time-location chart, speed / zone inputs and the refusal shown as an alert. No page errors. Synthetic data only.
// Usage: node node_modules/vite/bin/vite.js --port 33119 --strictPort &  UI_URL=http://localhost:33119 node scripts/test-xlg-map-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33119';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && got !== undefined ? '  [got ' + JSON.stringify(got) + ']' : '')); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const errors = [];

try {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  await pg.goto(BASE + '/ws-harness.html?f=F117');
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 30000 });
  await pg.waitForSelector(T('f117'), { timeout: 20000 });
  ok(await pg.locator(T('f117-empty')).count() === 1, 'no field coordinates: the empty state');

  const n = await pg.evaluate(() => {
    const p = window.__wsApi.project(), codes = ['PF-01', 'PF-02', 'PF-03', 'PF-04'];
    let k = 0;
    const q = { ...p, activities: p.activities.map(a => (Object.keys(a.req || {}).length === 1 ? { ...a, name: codes[k++ % 4] + ' ' + a.name } : a)), fieldCoords: [
      { code: 'PF-01', lat: 7.70, lon: 104.10 }, { code: 'PF-02', lat: 7.95, lon: 104.30 }, { code: 'PF-03', lat: 8.40, lon: 104.05 }, { code: 'PF-04', lat: 8.10, lon: 104.60 }] };
    window.__wsApi.commit(q, 'synthetic field');
    return k;
  });
  await pg.waitForSelector(T('f117-map'), { timeout: 10000 });
  ok(n > 0, 'activities on one resource renamed to platforms', n);
  ok(await pg.locator(T('f117-platforms') + ' b').innerText() === '4', 'four platforms on the map');
  ok(await pg.locator(T('f117-map') + ' svg[role="img"][aria-label]').count() === 1 && await pg.locator(T('f117-chart') + ' svg[role="img"][aria-label]').count() === 1, 'map and chart are labelled images');
  ok(await pg.locator(T('f117-marker')).count() > 0, 'vessel markers on the first day');
  const d1 = await pg.innerText(T('f117-date'));
  await pg.click(T('f117-next'));
  ok(await pg.innerText(T('f117-date')) !== d1, 'Next day moves the slider date', d1);
  await pg.locator(T('f117-day')).fill('5');
  ok(await pg.locator(T('f117-day')).inputValue() === '5', 'the day slider takes a value');
  ok(await pg.locator(T('f117-legend') + ' tbody tr').count() === await pg.evaluate(() => window.__wsApi.project().resources.length), 'one legend row per vessel');
  ok(await pg.locator(T('f117-chart') + ' polyline').count() > 0, 'time-location tracks drawn');
  ok(await pg.locator(T('f117-standby')).count() === 1 && /standing by/.test(await pg.innerText(T('f117-idle-rule'))), 'standby SIMOPS KPI and the standby rule in the legend');
  await pg.fill(T('f117-speed'), '0');
  ok(/speedKn must be a positive number/.test(await pg.innerText(T('f117-error'))), 'speed 0 is refused with a visible alert');
  await pg.fill(T('f117-speed'), '10');
  await pg.fill(T('f117-zone'), '48');
  ok(await pg.locator(T('f117-error')).count() === 0 && await pg.locator(T('f117-map')).count() === 1, 'speed 10 and zone 48 accepted (lat / lon coordinates do not depend on the zone)');
  ok(await pg.evaluate(() => localStorage.getItem('airl.ws.F117.speed')) === '10', 'speed kept in the per-user prefs');
} catch (e) {
  fails++; console.log('  FAIL ' + e.message);
} finally {
  await browser.close();
}
ok(errors.length === 0, 'no page errors', errors);
console.log(fails ? `\nxlg-map-ui: ${fails} failed` : '\nxlg-map-ui: all passed');
process.exit(fails ? 1 : 0);
