// AUD2-D1..D4 UI smoke in the workspace harness (dev server, UI_URL): F110 Calculation options rows with their engine chip, F111 Out-of-sequence on a
// synthetic out-of-sequence edit committed through api.commit (count, click -> Gantt), F112 As-planned vs as-built and F113 TIA wizard render, the TIA
// wizard's Build button opens the TIA screen. No page errors. Synthetic data only.
// Usage: node node_modules/vite/bin/vite.js --port 33106 --strictPort &  UI_URL=http://localhost:33106 node scripts/test-aud2-forensic-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33106';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && got !== undefined ? '  [got ' + JSON.stringify(got) + ']' : '')); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const errors = [];

async function open(f) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(f + ': ' + e.message));
  await pg.goto(BASE + '/ws-harness.html?f=' + f);
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 30000 });
  await pg.waitForSelector(T(f.toLowerCase()), { timeout: 20000 });
  return pg;
}

try {
  console.log('F110 Calculation options');
  {
    const pg = await open('F110');
    ok(await pg.locator(T('f110-progress')).count() === 1 && await pg.locator(T('f110-critical')).count() === 1 && await pg.locator(T('f110-dataDate')).count() === 1, 'progress, critical and data date rows');
    const h = await pg.innerText(T('f110-h-progress'));
    ok(/Honoured|Display only|Not applicable/.test(h), 'the progress row says what the engine does', h);
    if (await pg.locator(T('f110-set-critical')).count()) {
      await pg.selectOption(T('f110-set-critical'), 'CT_DrivPath');
      await pg.waitForFunction(() => { const p = window.__wsApp.project; return p.ext && p.ext.F19 && p.ext.F19.p6 && p.ext.F19.p6.criticalType === 'CT_DrivPath'; }, null, { timeout: 5000 }).catch(() => {});
      ok(await pg.evaluate(() => window.__wsApp.project.ext.F19.p6.criticalType) === 'CT_DrivPath', 'the critical rule select commits CT_DrivPath on the record');
      ok(/Honoured/.test(await pg.innerText(T('f110-h-critical'))), 'longest path is honoured on the day grid');
    } else ok(false, 'the day grid demo shows the critical rule select');
  }
  console.log('F111 Out-of-sequence');
  {
    const pg = await open('F111');
    ok(await pg.locator(T('f111-none')).count() === 1, 'no progress: no out-of-sequence');
    const pair = await pg.evaluate(() => {
      const p = window.__wsApi.project(), b = p.activities.find(a => (a.preds || []).some(l => (l.type || 'FS') === 'FS'));
      const q = { ...p, activities: p.activities.map(a => (a.id === b.id ? { ...a, status: 'Active', actStart: 0 } : a)), dataDate: 1 };
      const r = window.__wsApi.commit(q, 'oos test');
      return { ok: r && r.ok !== false, to: b.id };
    });
    ok(pair.ok, 'the out-of-sequence edit is committed');
    await pg.waitForSelector(T('f111-row-' + pair.to), { timeout: 10000 });
    ok(+(await pg.innerText(T('f111-count'))).match(/\d+/)[0] >= 1, 'the count shows the out-of-sequence link');
    await pg.click(T('f111-row-' + pair.to));
    await pg.waitForFunction(() => window.__wsApp.state.tab === 'gantt', null, { timeout: 5000 }).catch(() => {});
    ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'gantt', 'a click opens the Gantt');
  }
  console.log('F112 As-planned vs as-built, F113 TIA wizard');
  {
    const pg = await open('F112');
    await pg.waitForFunction(() => !/Loading/.test(document.querySelector('[data-testid="f112"]').innerText), null, { timeout: 15000 });
    ok(await pg.locator(T('f112-need')).count() + await pg.locator(T('f112-rows')).count() === 1, 'either the two-versions note or the comparison table');
    const p2 = await open('F113');
    await p2.waitForSelector(T('f113-method'), { timeout: 15000 });
    ok((await p2.innerText(T('f113-method'))) === 'AACE 29R-03 MIP 3.6 / 3.7 (modelled, additive)', 'the method is named');
    await p2.click(T('f113-build'));
    await p2.waitForFunction(() => window.__wsApp.state.tab === 'forensics' && window.__wsApp.state.sub.forensics === 'tia', null, { timeout: 5000 }).catch(() => {});
    ok(await p2.evaluate(() => window.__wsApp.state.tab + '/' + window.__wsApp.state.sub.forensics) === 'forensics/tia', 'Build or edit a fragnet opens the TIA screen');
  }
} finally {
  ok(errors.length === 0, 'no page errors', errors.slice(0, 3));
  await browser.close();
}
console.log(fails ? `\naud2-forensic-ui: ${fails} failed` : '\naud2-forensic-ui: all passed');
process.exit(fails ? 1 : 0);
