// Browser proof of the Gantt grid rows of PlanLab wave 3 (pl3-gantt), in the workspace dev harness. Synthetic schedules only, built in the page.
// Usage: npx vite --port 33195 & UI_URL=http://localhost:33195 node scripts/test-pl3-gantt-ui.mjs   (one browser script at a time: .checkpoints/locks/browser)
// BIG=50000,200000 sets the sizes of the large-schedule run (default below).
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33195';
const SIZES = (process.env.BIG || '10000,100000').split(',').map(Number);
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const open = async (f, suffix = '') => {
  await pg.goto(BASE + '/ws-harness.html?f=' + f + suffix);
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 60000 });
  await pg.waitForTimeout(500);
};

console.log('GNT-017 / IMP-007 / NFR-001 a large synthetic schedule in the main Gantt');
await open('none'); // no feature window: the harness only mounts the app and exposes it
await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = 'none'; });
for (const N of SIZES) {
  // the open demo copied in parallel until it holds N activities (as benchmark.js stressProject does)
  const r = await pg.evaluate(async (N) => {
    const app = window.__wsApp, P = app._pl3Base || (app._pl3Base = JSON.parse(JSON.stringify({ ...app.project, calendars: undefined }))), cal = app.project.calendars, acts = [];
    for (let c = 0; acts.length < N; c++) for (const a of P.activities) if (acts.length < N) acts.push({ ...a, id: c + '-' + a.id, preds: a.preds.map(p => ({ ...p, id: c + '-' + p.id })) });
    const t0 = performance.now();
    app.setCustom('PRJ', 'Synthetic ' + N, { ...P, calendars: cal, name: 'Synthetic ' + N, activities: acts }, {});
    app.initDataset('custom', false);
    app.setState({ tab: 'gantt' });
    await new Promise(res => { const tick = () => (document.querySelector('[data-testid=gantt-scroll] [data-rowkey]') && app.project.activities.length === N ? requestAnimationFrame(() => res()) : setTimeout(tick, 20)); tick(); });
    return { openMs: performance.now() - t0, acts: app.project.activities.length };
  }, N);
  const dom = await pg.evaluate(() => { const sc = document.querySelector('[data-testid=gantt-scroll]'); return { rows: sc.querySelectorAll('[data-rowkey]').length, h: sc.scrollHeight, nodes: sc.querySelectorAll('*').length }; });
  ok(r.acts === N, N.toLocaleString('en-GB') + ' activities open in the Gantt in ' + (r.openMs / 1000).toFixed(2) + ' s');
  ok(dom.rows > 0 && dom.rows < 120, 'only the rows in view are in the DOM (' + dom.rows + ' rows, ' + dom.nodes + ' nodes) while the scroll height is that of all rows (' + dom.h.toLocaleString('en-GB') + ' px)');
  // scroll through the whole schedule in 60 steps, one per frame, and time every frame
  const sc = await pg.evaluate(async () => {
    const el = document.querySelector('[data-testid=gantt-scroll]'), max = el.scrollHeight - el.clientHeight, dts = [];
    let last = performance.now(), maxRows = 0;
    for (let i = 1; i <= 60; i++) {
      el.scrollTop = (max * i) / 60;
      await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
      const now = performance.now(); dts.push((now - last) / 2); last = now;
      maxRows = Math.max(maxRows, el.querySelectorAll('[data-rowkey]').length);
    }
    dts.sort((a, b) => a - b);
    const lastKey = [...el.querySelectorAll('[data-rowkey]')].pop().dataset.rowkey;
    return { median: dts[30], p95: dts[56], worst: dts[59], maxRows, lastKey, atEnd: el.scrollTop >= el.scrollHeight - el.clientHeight - 2 };
  });
  ok(sc.atEnd && sc.maxRows < 120, 'scrolled top to bottom: never more than ' + sc.maxRows + ' rows drawn, the last row is ' + sc.lastKey);
  ok(sc.median <= 17, 'scroll frame time: median ' + sc.median.toFixed(1) + ' ms, p95 ' + sc.p95.toFixed(1) + ' ms, worst ' + sc.worst.toFixed(1) + ' ms (60 fps = 16.7 ms)');
  console.log('  measured ' + N + ': open ' + Math.round(r.openMs) + ' ms, frame median ' + sc.median.toFixed(1) + ' ms p95 ' + sc.p95.toFixed(1) + ' ms');
}

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? '\nFAILED ' + fails : '\nOK');
process.exit(fails ? 1 : 0);
