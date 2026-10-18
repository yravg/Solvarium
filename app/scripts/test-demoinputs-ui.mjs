// AUD2-A1 (decision #11, reverses the 14 Oct cold-start open): Risk on a cold start keeps the Riverside sample and offers Open demo, which opens
// 1km road #5 (demo choice 'spider'); the Demo project switch ('riverside') keeps Riverside with no button. Usage: node scripts/test-demoinputs-ui.mjs (UI_URL=http://127.0.0.1:<port>)
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { openTab as openTab0 } from './nav-lib.mjs';
const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.SHOTS || 'E:/orca/tmp/w8-demoinputs';
mkdirSync(SHOTS, { recursive: true });
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const openTab = async (p, n) => { const g = p.locator('[data-testid="login-submit"]'); if (await g.count()) await g.click(); return openTab0(p, n); };
const isOpen = () => !!document.querySelector('[data-testid="ws-sb-calc"]') && document.body.innerText.includes('SP-ROAD-5 [Update') && !document.querySelector('[data-testid="demo-loading"]');

const browser = await chromium.launch();
async function fresh(choice) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  if (choice) await ctx.addInitScript(c => { try { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('airl.demo.project.v1', c); sessionStorage.setItem('seeded', '1'); } } catch {} }, choice);
  const pg = await ctx.newPage(); pg.on('dialog', d => d.dismiss().catch(() => {}));
  await pg.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await pg.waitForSelector('[data-testid="demo-feature"]', { timeout: 30000 });
  return pg;
}

console.log('default choice: cold start, Risk keeps Riverside, Open demo opens 1km road #5');
let pg = await fresh();
await openTab(pg, 'Risk'); await pg.waitForTimeout(2500);
ok(!(await pg.evaluate(isOpen)), 'Risk alone opens no project');
await pg.click('[data-testid="an-open-demo"]');
await pg.waitForFunction(isOpen, null, { timeout: 120000 });
ok(true, 'Open demo opened SP-ROAD-5');
await pg.waitForTimeout(1500);
await pg.screenshot({ path: SHOTS + '/risk-inputs.png' });
const body = () => pg.evaluate(() => document.body.innerText);
ok(!/Riverside/.test(await body()), 'Risk inputs show no Riverside text');
for (const [name, shot] of [['Time–Cost', 'timecost'], ['Reports', 'reports']]) {
  await openTab(pg, name); await pg.waitForTimeout(1500);
  await pg.screenshot({ path: SHOTS + '/' + shot + '.png' });
  ok(!/Riverside/.test(await body()), name + ' shows no Riverside text');
}

console.log("Material Gantt: Actual / Remaining follow Spider's Fact / Plan (Trench Excavation Fuel: 1657.5 actual, 8415 remaining)");
const tid = (id) => '[data-testid="' + id + '"]';
await openTab(pg, 'Gantt');
await pg.waitForSelector(tid('gantt-modes'), { timeout: 20000 });
await pg.click(tid('gantt-mode-mat')); await pg.waitForSelector(tid('gantt-mat-root'), { timeout: 10000 });
const trench = async () => pg.locator(tid('gantt-mat-act')).evaluateAll(es => { const e = es.find(x => /Trench Excavation/.test(x.innerText)); return e ? [...e.querySelectorAll('[data-gt-table] > span')].map(s => s.textContent.trim()) : null; });
const num = (t) => parseFloat(String(t).replace(/[^0-9.\-]/g, ''));
let row = await trench();
// columns: Level, Name, Code, Consumption [Remaining], Unit cost, Cost [Remaining], Consumption [Actual], ...
ok(row && Math.abs(num(row[3]) - 8415) < 1 && Math.abs(num(row[6]) - 1657.5) < 1, 'Spider rule: Trench Excavation remaining 8,415 / actual 1,657.5 (got ' + (row && row[3] + ' / ' + row[6]) + ')');
await pg.screenshot({ path: SHOTS + '/material-gantt-spider.png' });
await pg.click(tid('mat-split-switch')); await pg.waitForTimeout(500);
row = await trench();
ok(row && num(row[6]) !== 1657.5 && (await pg.locator(tid('mat-split-switch')).getAttribute('aria-checked')) === 'false', "switch off: the data-date split (Trench Excavation actual " + (row && row[6]) + ")");
await pg.screenshot({ path: SHOTS + '/material-gantt-date.png' });
await pg.click(tid('mat-split-switch'));
await pg.context().close();

console.log("switch 'riverside': Risk keeps the Riverside sample");
pg = await fresh('riverside');
await openTab(pg, 'Risk'); await pg.waitForTimeout(2500);
ok(!(await pg.evaluate(isOpen)) && /Riverside/.test(await body()), 'Riverside sample, no project opened');
await pg.context().close();
await browser.close();
console.log(fails ? fails + ' FAILED' : 'all ok');
process.exit(fails ? 1 : 0);
