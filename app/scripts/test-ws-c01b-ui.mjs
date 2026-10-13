// UI check of F01 part B on a SYNTHETIC Spider project (costs, materials, kit, user field imported through the Spider model):
// production events, cost entries + centres, materials / material sets, performance, references, float and duration display.
// Usage: dev server up (npm run dev, :33033), node scripts/test-ws-c01b-ui.mjs   (UI_URL for another port)
import { chromium } from 'playwright';
import { build, act, link } from './spider-synth.mjs';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 920 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource|ECONNREFUSED|ERR_CONNECTION/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const T = (sel) => pg.innerText(sel).then(s => s.replace(/\s+/g, ' ').trim());
const app = (fn, arg) => pg.evaluate(fn, arg);
const overlay = (on) => app((v) => { const el = document.querySelector('[data-ws-harness]'); if (el) el.style.display = v ? '' : 'none'; }, on);

const file = build({
  acts: [act('S', 0, { Name: 'Notice to proceed' }), act('A', 16, { Name: 'Bulk excavation' }), act('B', 20, { Name: 'Site clearing' }), act('C', 8, { Name: 'Piling works' })],
  links: [link('S', 'A'), link('S', 'B'), link('A', 'C'), link('B', 'C')],
  over: {
    assigns: [{ OperCode: 'A', ResCode: 'R1', Number: '1', Load: '100' }, { OperCode: 'B', ResCode: 'R2', Number: '1', Load: '100' }],
    costs: [{ Code: 'LAB', Name: 'Labour', Cost: '10' }, { Code: 'EQP', Name: 'Equipment', Cost: '5' }],
    costCenters: [{ Code: 'CC1', Name: 'Direct' }], costCentersCont: [{ CentCode: 'CC1', ObjCode: 'LAB', ObjType: 'C' }],
    activitiesCosts: [{ OperCode: 'A', CostCode: 'LAB', Fix: '100', Hour: '2' }],
    materials: [{ Code: 'CEM', Name: 'Cement', Unit: 'bag' }, { Code: 'SND', Name: 'Sand', Unit: 't' }],
    matSets: [{ Code: 'KIT', Name: 'Mix kit' }], matSetsCont: [{ SetCode: 'KIT', ObjCode: 'CEM' }, { SetCode: 'KIT', ObjCode: 'SND' }],
    activitiesMaterials: [{ OperCode: 'A', MatCode: 'CEM', Fix: '40' }],
    userFields: [{ Code: 'ZONE', Name: 'Zone', Type: 'Text' }], userFieldsValues: [{ Code: 'ZONE', ObjCode: 'A', ObjType: 'O', Value: 'North' }],
  },
});

await pg.goto(BASE + '/ws-harness.html?f=F01&props=' + encodeURIComponent(JSON.stringify({ id: 'A' })));
await pg.waitForSelector('[data-ws-harness="F01"] .c01', { timeout: 30000 });
await overlay(false);
await openTab(pg, 'Projects');
await pg.setInputFiles('[data-testid="project-import-input"]', { name: 'synthetic-c01b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
await pg.waitForSelector('[data-testid="calc-chip"], [data-testid="parent-prompt"]');
if (await pg.isVisible('[data-testid="parent-prompt"]')) { await pg.click('[data-testid="parent-new"]'); await pg.waitForSelector('[data-testid="calc-chip"]'); }
await pg.waitForTimeout(400);
const panel = await pg.$('button[title="Close"]'); if (panel) await panel.click();
await overlay(true);
await pg.selectOption('[data-testid="f01-pick"]', 'A');
await pg.waitForTimeout(300);

const page = async (p) => { await pg.click('[data-testid="f01-page-' + p + '"]'); await pg.waitForTimeout(150); };
const apply = async () => { await pg.click('[data-testid="f01-apply"]'); await pg.waitForTimeout(500); };
const ext = (k) => app((k) => window.__wsApp.project.ext && window.__wsApp.project.ext[k], k);

console.log('pages from the imported models');
for (const p of ['production', 'costs', 'materials', 'materialSets', 'userFields', 'performance', 'references']) {
  ok(!(await pg.getAttribute('[data-testid="f01-page-' + p + '"]', 'class') || '').includes('off'), p + ' page is on');
}

console.log('float and duration display');
await page('calculated');
const tf = await T('[data-testid="f01-spider-tf"]'), ff = await T('[data-testid="f01-spider-ff"]');
ok(!/\d\.\d{3,}/.test(tf + ff), 'float cells carry no long decimals: ' + tf + ' / ' + ff);
await pg.click('[data-testid="f01-funit-d"]'); await pg.waitForTimeout(150);
ok(/d$/.test(await T('[data-testid="f01-spider-tf"]')), 'days toggle prints days');
await pg.selectOption('[data-testid="f01-pick"]', 'B'); await pg.waitForTimeout(200);
await page('data');
await pg.click('[data-testid="f01-hours"]').catch(() => {});
const hrs = await pg.inputValue('[data-testid="f01-dur-h"]').catch(() => '');
ok(hrs === '20', 'B (20 h) shows 20 h in the hours view, not 24 h: ' + hrs);
await pg.selectOption('[data-testid="f01-pick"]', 'A'); await pg.waitForTimeout(200);

console.log('production events');
await page('production');
await pg.click('[data-testid="f01-ev-add"]');
await pg.selectOption('[data-testid="f01-ev-kind-0"]', 'finish');
await pg.fill('[data-testid="f01-ev-delta-0"]', '5');
await apply();
const ev = await app(() => Object.values(window.__wsApp.project.ext.F57.events).flat());
ok(ev.length === 1 && ev[0].kind === 'finish' && ev[0].delta === 5 && ev[0].act === 'A', 'event saved in F57: ' + JSON.stringify(ev));
await pg.click('[data-testid="f01-ev-add"]');
await pg.fill('[data-testid="f01-ev-delta-1"]', 'x');
await pg.waitForTimeout(300);
ok(await pg.isVisible('[data-testid="f01-err-prodEvents"]') || await pg.isDisabled('[data-testid="f01-apply"]'), 'bad delta is reported');
await pg.click('[data-testid="f01-ev-del-1"]');

console.log('cost entries and centres');
await page('costs');
ok(await pg.isVisible('[data-testid="f01-ce-row-0"]'), 'imported entry LAB listed');
ok(/CC1/.test(await T('[data-testid="f01-centre-' + await app(() => window.__wsApp.project.ext.F32.entries[0].comp) + '"]')), 'cost centre badge shows CC1');
await pg.click('[data-testid="f01-cc-ignored"]');
ok(!(await pg.$('[data-testid="f01-ce-row-0"]')) && await pg.isVisible('[data-testid="f01-ce-empty"]'), 'T-08: the unit cost ignored view hides the applied entry');
await pg.click('[data-testid="f01-cc-applied"]');
ok(await pg.isVisible('[data-testid="f01-ce-row-0"]') && await pg.getAttribute('[data-testid="f01-cc-applied"]', 'aria-checked') === 'true', 'T-08: back on unit cost applied the entry is listed');
await pg.fill('[data-testid="f01-ce-fact-0"]', '250');
await apply();
ok((await ext('F32')).entries[0].fact === 250, 'actual cost saved in F32');
await pg.click('[data-testid="f01-ce-add"]');
const nEntries = (await ext('F32')).entries.length;
await apply();
ok((await ext('F32')).entries.length === nEntries + 1, 'new cost entry added');

console.log('materials and kits');
await page('materials');
ok(await pg.isVisible('[data-testid="f01-mat-row-0"]'), 'imported cement consumption listed');
await pg.fill('[data-testid="f01-mat-qty-0"]', '55');
await apply();
ok((await ext('F59')).entries.find(e => e.obj === 'A').qty === 55, 'quantity saved in F59');
await page('materialSets');
await pg.selectOption('[data-testid="f01-mat-addset"]', { index: 1 });
await apply();
ok(await app(() => window.__wsApp.project.ext.F59.entries.some(e => e.obj === 'A' && /^S/.test(e.mat))), 'kit assigned to the activity');

console.log('performance and references');
await page('performance');
await pg.fill('[data-testid="f01-perf-durSpentH"]', '6');
await apply();
ok(await app(() => JSON.stringify(window.__wsApp.project.ext).includes('"durSpentH":6')), 'duration spent saved');
ok(/6 h/.test(await T('[data-testid="f01-perf-spent-d"]')), 'duration spent shown as days and hours');
await page('references');
ok(/[1-9]/.test(await T('[data-testid="f01-ref-cost"]')) && /[1-9]/.test(await T('[data-testid="f01-ref-mat"]')), 'references count cost and material rows');

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' FAILED' : 'test-ws-c01b-ui: all passed');
process.exit(fails ? 1 : 0);
