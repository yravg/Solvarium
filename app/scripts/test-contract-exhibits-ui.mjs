import { seedReturningPlanner } from './lib/returning-planner.ts';
// UI smoke for the Contract tab Exhibit A and Exhibit C sections (CT-07). SKIPs (exit 0) without a browser or server.
// Usage: UI_URL=http://localhost:33142 SHOT_DIR=../docs/design/contract-canvas/shots node scripts/test-contract-exhibits-ui.mjs
let chromium;
try { ({ chromium } = await import('playwright')); } catch { console.log('SKIP: playwright missing'); process.exit(0); }
const BASE = process.env.UI_URL || 'http://localhost:33142', SHOTS = process.env.SHOT_DIR || '';
let browser;
try { browser = await chromium.launch(); } catch { console.log('SKIP: no browser'); process.exit(0); }
const pg = await browser.newPage({ viewport: { width: 1440, height: 1000 } }), errors = [];
pg.on('pageerror', (e) => errors.push(e.message));
await seedReturningPlanner(pg);
try { await pg.goto(BASE, { timeout: 8000 }); } catch { console.log('SKIP: no server at ' + BASE); await browser.close(); process.exit(0); }
let fails = 0;
const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fails++; };
const T = (id) => `[data-testid="${id}"]`;
try {
  await pg.waitForSelector('[data-testid="ws-status"]', { timeout: 30000 });
  const open = async (sec) => {
    await pg.evaluate(() => window.__wsApp.setState({ tab: 'gantt', menu: null })); // remount: the section is read at mount
    await pg.evaluate((s) => { localStorage.setItem('ct.sec', s); window.__wsApp.setState({ tab: 'contract', menu: null }); }, sec);
    await pg.waitForSelector(T('f189'), { timeout: 15000 });
  };
  await pg.evaluate(() => window.__wsApp.wsSetExt('F189', null, 'test reset'));
  await open('exhibitA');
  ok(await pg.locator(T('ct-ea-norecord')).count() === 1, 'Exhibit A: empty state without a record');
  await pg.evaluate(() => window.__wsApp.wsSetExt('F189', { agreement: { form: 'epci-lstk', commencementDate: '2024-07-15' }, exhibits: [], milestones: [], ld: { rateUnit: 'day' }, noticePeriods: {}, scheduleReq: {} }, 'test'));
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'gantt' })); await open('exhibitA');
  ok(await pg.locator(T('ct-ea-empty')).count() === 1, 'Exhibit A: seed / blank choice');
  await pg.click(T('ct-ea-seed'));
  await pg.waitForSelector(T('ct-ea-table'));
  const n = await pg.locator('[data-testid^="ct-ea-row-"]').count();
  ok(n > 2, 'Exhibit A: template items listed (' + n + ')');
  ok((await pg.textContent(T('ct-ea-k-unlinked'))).includes(String(n)), 'Exhibit A: all items not linked');
  const first = await pg.locator('[data-testid^="ct-ea-wbs-"]').first();
  const opt = await first.locator('option').nth(1).getAttribute('value');
  await first.selectOption(opt);
  await pg.waitForTimeout(150);
  ok((await pg.textContent(T('ct-ea-k-linked'))).includes('1'), 'Exhibit A: linking one item counts 1 linked');
  await pg.selectOption(T('ct-ea-filter'), 'employer');
  ok(await pg.locator('[data-testid^="ct-ea-row-"]').count() < n, 'Exhibit A: filter narrows');
  await pg.selectOption(T('ct-ea-filter'), '');
  await pg.click(T('ct-ea-add'));
  ok(await pg.locator('[data-testid^="ct-ea-row-"]').count() === n + 1, 'Exhibit A: add item');
  if (SHOTS) for (const w of [1440, 1024, 390]) { await pg.setViewportSize({ width: w, height: 1000 }); await pg.screenshot({ path: `${SHOTS}/exhibits-a-${w}.png` }); }
  await pg.setViewportSize({ width: 1440, height: 1000 });

  await open('exhibitC');
  await pg.waitForSelector(T('ct-ec-kpis'));
  ok(await pg.locator(T('ct-ec-c-EC-01')).count() === 1, 'Exhibit C: automatic checks listed');
  ok(await pg.locator(T('ct-ec-c-EC-08')).textContent().then((s) => /Open/.test(s)), 'Exhibit C: unknown fact stays open');
  ok(await pg.locator(T('ct-ec-pass-EC-10')).isDisabled(), 'Exhibit C: pass disabled without evidence');
  await pg.setInputFiles(T('ct-ec-attach-EC-10'), { name: 'baseline.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') });
  await pg.waitForTimeout(200);
  await pg.click(T('ct-ec-pass-EC-10'));
  ok(/Pass/.test(await pg.locator(T('ct-ec-c-EC-10')).textContent()), 'Exhibit C: evidence + tick passes EC-10');
  await pg.fill(T('ct-ec-in-baselineDueDays'), '42'); await pg.press(T('ct-ec-in-baselineDueDays'), 'Tab');
  await pg.waitForTimeout(200);
  ok((await pg.locator(T('ct-ec-c-EC-10')).textContent()).includes('42 days'), 'Exhibit C: edited requirement reaches the check text');
  if (SHOTS) for (const w of [1440, 1024, 390]) { await pg.setViewportSize({ width: w, height: 1000 }); await pg.screenshot({ path: `${SHOTS}/exhibits-c-${w}.png`, fullPage: true }); }
  ok(errors.length === 0, 'no page errors ' + errors.slice(0, 2).join(' | '));
} catch (e) { ok(false, 'crashed: ' + (e && e.stack || e)); }
await browser.close();
console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
