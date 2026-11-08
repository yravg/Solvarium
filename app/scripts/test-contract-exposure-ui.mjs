// UI smoke of the Contract tab Exposure + Notices sections (CT-07) through the dev harness (ws-harness.html?f=F189), Riverside demo.
// Usage: dev server up (node node_modules/vite/bin/vite.js --port 33143), UI_URL=http://localhost:33143 [CT_SHOTS=dir] node scripts/test-contract-exposure-ui.mjs
// SKIPs (exit 0) without a browser or a server.
let chromium;
try { ({ chromium } = await import('playwright')); } catch { console.log('SKIP: playwright not installed'); process.exit(0); }
const BASE = process.env.UI_URL || 'http://localhost:33033', SHOTS = process.env.CT_SHOTS || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fails++; };
let browser;
try { browser = await chromium.launch(); await fetch(BASE + '/ws-harness.html'); } catch { console.log('SKIP: no browser or no server at ' + BASE); await (browser && browser.close()); process.exit(0); }
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage(), errors = [];
pg.on('pageerror', (e) => errors.push(e.message));
pg.on('console', (m) => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|ECONNREFUSED|ERR_CONNECTION/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const open = async (sec) => {
  await pg.addInitScript((s) => { try { localStorage.setItem('ct.sec', s); } catch { /* none */ } }, sec);
  await pg.goto(BASE + '/ws-harness.html?f=F189');
  await pg.waitForSelector('[data-testid="ct-sec-' + sec + '"]', { timeout: 30000 });
  await pg.evaluate(() => import('/src/design/ui/ui.css')).catch(() => {}); // main.jsx loads it; the harness does not
  if (await pg.evaluate(() => window.__wsApp.project.key !== 'construction')) {
    await pg.evaluate(() => window.__wsApp.initDataset('construction', false));
    await pg.waitForFunction(() => window.__wsApp.project.key === 'construction'); await pg.waitForTimeout(500);
  }
};
const T = (sel) => pg.innerText(sel).then((s) => s.replace(/\s+/g, ' ').trim());
const shots = async (name) => { if (!SHOTS) return; for (const w of [1440, 1024, 390]) { await pg.setViewportSize({ width: w, height: 900 }); await pg.waitForTimeout(250); await pg.screenshot({ path: `${SHOTS}/${name}-${w}.png`, fullPage: true }); } await pg.setViewportSize({ width: 1440, height: 900 }); };

await open('exposure');
await pg.waitForSelector('[data-testid="ct-exposure-kpis"]', { timeout: 20000 });
await pg.waitForTimeout(1500);
console.log(' exposure text:', (await T('[data-testid="ct-sec-exposure"]')).slice(0, 600));
ok(await pg.$('[data-testid="ct-exposure-basis"]') !== null, 'basis note shown');
ok(await pg.$('[data-testid="ct-exposure-error"]') === null, 'no error state on the demo');
ok(await pg.$('[data-testid="ct-exposure-periods"]') !== null && await pg.$('[data-testid="ct-exposure-scenarios"]') !== null, 'period and scenario sections present');
await shots('exposure');
// a saved scenario with the whole schedule pushed 20 working days must price higher than live (M060 is on time live)
await pg.evaluate(() => { const a = window.__wsApp, p = JSON.parse(JSON.stringify(a.project, (k, v) => (k === 'calendars' ? undefined : v))); p.calendars = a.project.calendars;
  const last = p.activities.reduce((b, x) => (a.baseline.F[x.id] > a.baseline.F[b.id] ? x : b)); last.dur += 20; a.scenarios = [{ id: 's1', name: 'Slip 20', project: p }]; });
await pg.click('[role="tab"]:has-text("ws.ct.s.notices"), [role="tab"]:has-text("Notices")'); await pg.click('[role="tab"]:has-text("ws.ct.s.exposure"), [role="tab"]:has-text("Exposure")');
await pg.waitForSelector('[data-testid="ct-exposure-scen-0"]', { timeout: 15000 });
const delta = await T('[data-testid="ct-exposure-scen-delta-0"]');
ok(delta.startsWith("+"), 'scenario slipping 20 wd costs more than live: ' + delta);
await pg.click('[data-testid="ct-exposure-pick-s0"]');
ok(/Slip 20/.test(await T('[data-testid="ct-exposure-ms"]')), 'picking the scenario shows its milestone table');

await open('notices');
await pg.waitForTimeout(800);
ok(await pg.$('[data-testid="ct-notices-error"]') === null, 'notices: no error');
await pg.fill('[data-testid="ct-notices-add-label"]', 'Late free-issue material');
await pg.fill('[data-testid="ct-notices-add-date"]', '2024-08-01');
await pg.click('[data-testid="ct-notices-add-go"]');
await pg.waitForSelector('[data-testid="ct-notice-N-01"]', { timeout: 8000 }).catch(() => {});
ok(await pg.$('[data-testid="ct-notice-N-01"]') !== null, 'typed event appears in the notice register');
console.log(' notices text:', (await T('[data-testid="ct-sec-notices"]')).slice(0, 700));
await shots('notices');

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? `${fails} FAILED` : 'contract exposure ui: all pass');
process.exit(fails ? 1 : 0);
