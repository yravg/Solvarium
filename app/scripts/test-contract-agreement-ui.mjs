import { seedReturningPlanner } from './lib/returning-planner.ts';
// UI smoke for the Contract tab Agreement and Milestones sections (CT-07). SKIPs (exit 0) without a browser or server.
// Usage: UI_URL=http://localhost:33141 SHOT_DIR=../docs/design/contract-canvas/shots node scripts/test-contract-agreement-ui.mjs
import { mkdirSync } from 'fs';
let chromium;
try { ({ chromium } = await import('playwright')); } catch { console.log('SKIP: playwright missing'); process.exit(0); }
const BASE = process.env.UI_URL || 'http://localhost:33141', SHOTS = process.env.SHOT_DIR || '';
let browser;
try { browser = await chromium.launch(); } catch { console.log('SKIP: no browser'); process.exit(0); }
const pg = await browser.newPage({ viewport: { width: 1440, height: 1000 } }), errors = [];
pg.on('pageerror', (e) => errors.push(e.message));
await seedReturningPlanner(pg);
try { await pg.goto(BASE, { timeout: 8000 }); } catch { console.log('SKIP: no server at ' + BASE); await browser.close(); process.exit(0); }
let fails = 0;
const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fails++; };
const T = (id) => `[data-testid="${id}"]`;
// a fresh page per width (resizing a loaded page keeps the docked panels of the first width); the record under test is copied over
const shot = async (name, sec) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  const rec = await pg.evaluate(() => window.__wsApp.project.ext && window.__wsApp.project.ext.F189 || null);
  for (const w of [1440, 1024, 390]) {
    const p2 = await (await browser.newContext({ viewport: { width: w, height: 1000 } })).newPage(); // own context: own localStorage
    try {
      await seedReturningPlanner(p2);
      await p2.goto(BASE); await p2.waitForSelector(T('ws-status'), { timeout: 30000 });
      await p2.evaluate(([r, s]) => { if (r) window.__wsApp.wsSetExt('F189', r, 'shot'); localStorage.setItem('ct.sec', s); window.__wsApp.setState({ tab: 'contract', menu: null }); }, [rec, sec]);
      await p2.waitForSelector(T('f189')); await p2.waitForTimeout(500);
      await p2.screenshot({ path: `${SHOTS}/${name}-${w}.png` });
    } finally { await p2.context().close(); }
  }
};
try {
  await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  const open = async (sec) => {
    await pg.evaluate(() => window.__wsApp.setState({ tab: 'gantt', menu: null }));
    await pg.evaluate((s) => { localStorage.setItem('ct.sec', s); window.__wsApp.setState({ tab: 'contract', menu: null }); }, sec);
    await pg.waitForSelector(T('f189'), { timeout: 15000 });
  };
  await pg.evaluate(() => window.__wsApp.wsSetExt('F189', null, 'test reset'));
  await open('agreement');
  ok(await pg.locator(T('ct-agreement-empty')).count() === 1, 'Agreement: empty state with no record');
  
  await pg.click(T('ct-sample'));
  await pg.waitForSelector(T('ct-agreement'));
  ok(await pg.locator(T('ct-sample-badge')).count() === 1, 'Agreement: sample badge');
  ok(await pg.locator('[data-testid^="ct-exhibit-"]:not([data-testid*="rm"]):not([data-testid*="add"])').count() === 3, 'Agreement: three exhibits listed');
  ok(await pg.locator(T('ct-ld-where')).count() === 1, 'Agreement: where LD live note');
  // edit a field: Save enables, bad date blocks it
  ok(await pg.locator(T('ct-save')).isDisabled(), 'Agreement: Save disabled while clean');
  await pg.fill('input[aria-label="Governing law"]', 'Sample law B');
  ok(await pg.locator(T('ct-save')).isEnabled(), 'Agreement: Save enabled after an edit');
  await pg.click(T('ct-exhibit-add'));
  await pg.click(T('ct-save'));
  await pg.waitForTimeout(200);
  const rec = await pg.evaluate(() => window.__wsApp.project.ext.F189);
  ok(rec.agreement.governingLaw === 'Sample law B' && rec.exhibits.length === 4, 'Agreement: Save writes agreement and exhibits to ext F189');
  await shot('agreement', 'agreement');
  // milestones
  await open('milestones');
  await pg.waitForSelector(T('ct-milestones'));
  ok(await pg.locator(T('ct-ms-row-M-COMP')).count() === 1, 'Milestones: sample completion row');
  await pg.click(T('ct-ms-edit-M-COMP'));
  await pg.waitForSelector(T('ct-ms-editor'));
  await pg.fill(T('ct-ms-name'), 'Completion (edited)');
  await pg.fill(T('ct-ms-rate'), '1000');
  await pg.click(T('ct-ms-save'));
  await pg.waitForTimeout(300);
  const ms = await pg.evaluate(() => window.__wsApp.project.ext.F189.milestones);
  ok(ms[0].name === 'Completion (edited)', 'Milestones: name saved in the CT01 record');
  const row = pg.locator(T('ct-ms-row-M-COMP'));
  ok((await row.textContent()).includes('DRAFT'), 'Milestones: rate without exhibit, clause, page shows DRAFT');
  ok(await pg.locator(T('ct-ms-drafts')).count() === 1, 'Milestones: left-out note');
  await pg.click(T('ct-ms-edit-M-COMP'));
  await pg.fill(T('ct-ms-exhibit'), 'Exhibit B'); await pg.fill(T('ct-ms-clause'), '8.8'); await pg.fill(T('ct-ms-page'), '12');
  await pg.click(T('ct-ms-save'));
  await pg.waitForTimeout(300);
  ok((await pg.locator(T('ct-ms-row-M-COMP')).textContent()).includes('LD active'), 'Milestones: with refs the row is LD active');
  await pg.click(T('ct-ms-add'));
  await pg.fill(T('ct-ms-id'), 'M-COMP');
  ok(await pg.locator(T('ct-ms-save')).isDisabled(), 'Milestones: duplicate id blocks Save');
  await pg.click(T('ct-ms-cancel'));
  await shot('milestones', 'milestones');
} catch (e) { console.log('  FAIL ' + e.message); fails++; }
ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
await browser.close();
process.exit(fails ? 1 : 0);
