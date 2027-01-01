// AUD2-A1 (decision #11, reverses the 14 Oct cold-start open): Risk on a cold start keeps the Riverside sample and offers Open demo, which opens
// 1km road #5 (demo choice 'spider'); the Demo project switch ('riverside') keeps Riverside with no button. Usage: node scripts/test-demoinputs-ui.mjs (UI_URL=http://127.0.0.1:<port>)
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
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
  await ctx.addInitScript(() => localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })));
  const pg = await ctx.newPage(); pg.on('dialog', d => d.dismiss().catch(() => {}));
  await pg.goto(BASE + '/#tab=projects', { waitUntil: 'domcontentloaded' });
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

const fixture = JSON.parse(readFileSync(new URL('../public/uploads/solvarium-demo/corridor_5.json', import.meta.url)));
const split = fixture.activitiesMaterials.find(r => r.OperCode === 'FND-S07-COL' && r.MatCode === 'C45');
const expected = value => Number(Number(value).toFixed(2));
console.log("Material Gantt: Pier P6 concrete shows Spider's Fact / Plan");
const tid = (id) => '[data-testid="' + id + '"]';
await openTab(pg, 'Gantt');
await pg.waitForSelector(tid('gantt-modes'), { timeout: 20000 });
await pg.click(tid('gantt-mode-mat'));
await pg.waitForSelector(tid('gantt-mat-root'), { timeout: 10000 });
const pier = pg.locator('[data-testid="gantt-mat-act"][data-rxrow="matk_sp_C45_FND-S07-COL"]');
const values = () => pier.locator('[data-gt-table] > span').allTextContents();
const num = t => Number(t.replace(/,/g, '').trim());
const row = await values();
ok(row.length >= 7 && num(row[3]) === expected(split.Plan) && num(row[6]) === expected(split.Fact), 'Pier P6 concrete: source remaining ' + expected(split.Plan) + ' and actual ' + expected(split.Fact) + ' (rendered: ' + row.join(' | ') + ')');
await pg.screenshot({ path: SHOTS + '/material-gantt-spider.png' });
await pg.click(tid('mat-split-switch'));
// Pier P6 concrete has imported Fact and Plan but no fixed or hourly consumption events.
await pier.waitFor({ state: 'detached' });
ok(await pier.count() === 0 && (await pg.locator(tid('mat-split-switch')).getAttribute('aria-checked')) === 'false', 'The data-date view omits the source-only Pier P6 concrete record');
await pg.screenshot({ path: SHOTS + '/material-gantt-date.png' });
await pg.click(tid('mat-split-switch'));
await pier.waitFor();
const restored = await values();
ok(num(restored[3]) === expected(split.Plan) && num(restored[6]) === expected(split.Fact), 'Switching back restores the exact source split');
await pg.context().close();

console.log("switch 'riverside': Risk keeps the Riverside sample");
pg = await fresh('riverside');
await openTab(pg, 'Risk'); await pg.waitForTimeout(2500);
ok(!(await pg.evaluate(isOpen)) && /Riverside/.test(await body()), 'Riverside sample, no project opened');
await pg.context().close();
await browser.close();
console.log(fails ? fails + ' FAILED' : 'all ok');
process.exit(fails ? 1 : 0);
