// UI smoke of F01 Part A (Data, Resources, Switch / Trigger pages) on a SYNTHETIC Spider project through the dev harness (ws-harness.html?f=F01).
// Usage: dev server up on :33033 (or UI_URL), node scripts/test-f01-part-a-ui.mjs
import { chromium } from 'playwright';
import { build, act, link } from './spider-synth.mjs';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 920 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource|ECONNREFUSED|ERR_CONNECTION/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const T = (sel) => pg.innerText(sel).then(s => s.replace(/\s+/g, ' ').trim());
const val = (sel) => pg.inputValue(sel);
const app = (fn, arg) => pg.evaluate(fn, arg);
const row = (code) => app((c) => (window.__wsApp.project.spiderSource.activities || []).find(r => String(r.Code) === c), code);
const asg = (c, r) => app(([c0, r0]) => (window.__wsApp.project.spiderSource.assigns || []).find(x => String(x.OperCode) === c0 && String(x.ResCode) === r0), [c, r]);
const apply = async () => { await pg.click('[data-testid="f01-apply"]'); await pg.waitForTimeout(500); };

const file = build({
  acts: [act('P', 16, { Name: 'Prepare' }), act('Q', 8, { Name: 'Excavate' }), act('R', 8, { Name: 'Backfill' }), act('S', 8, { Name: 'Alternative' })],
  links: [link('P', 'Q'), link('P', 'R'), link('Q', 'S')],
  over: { resources: [{ Code: 'R1', Name: 'Excavator', Calen: 'CAL', Number: '4' }, { Code: 'R2', Name: 'Labour', Calen: 'CAL', Number: '6' }], assigns: [{ OperCode: 'Q', ResCode: 'R1', Number: '2', Load: '100' }] },
});

await pg.goto(BASE + '/ws-harness.html?f=F01&props=' + encodeURIComponent(JSON.stringify({ id: 'A4' })));
await pg.waitForSelector('[data-ws-harness="F01"] .c01', { timeout: 30000 });
await app(() => { const el = document.querySelector('[data-ws-harness]'); if (el) el.style.display = 'none'; });
await openTab(pg, 'Projects');
await pg.setInputFiles('[data-testid="project-import-input"]', { name: 'synthetic-f01a.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
await pg.waitForSelector('[data-testid="calc-chip"], [data-testid="parent-prompt"]');
if (await pg.isVisible('[data-testid="parent-prompt"]')) { await pg.click('[data-testid="parent-new"]'); await pg.waitForSelector('[data-testid="calc-chip"]'); }
await pg.waitForTimeout(400);
const panel = await pg.$('button[title="Close"]'); if (panel) await panel.click();
await app(() => { const el = document.querySelector('[data-ws-harness]'); if (el) el.style.display = ''; });

console.log('F01 Part A: Data page');
await pg.selectOption('[data-testid="f01-pick"]', 'Q');
await pg.waitForTimeout(300);
const types = await pg.$$eval('[data-testid^="f01-dph-"]', os => os.map(o => o.getAttribute('data-testid').slice(8)));
ok(types.includes('Switch') && types.includes('Trigger'), 'Type list has Switch and Trigger');
const gated = await T('[data-testid="f01-gated"]');
ok(['Split', 'Continuous work', 'Adjustable duration', 'Relative priority'].every(w => gated.includes(w)) && (gated.match(/engine support off/g) || []).length >= 4, 'four engine-gated fields show "engine support off"');
await pg.fill('[data-testid="f01-volume"]', '100');
await pg.fill('[data-testid="f01-volDone"]', '40');
ok((await pg.inputValue('[data-testid="f01-volRem"]')) === '60', 'Volume [Remaining] = 60');
await app(() => window.__wsApp.wsSetExt('F13', { tables: { risks: { fields: ['Code', 'Name'], rows: [['H1', 'High']] } } }, 'test risks'));
await pg.waitForTimeout(400);
await pg.selectOption('[data-testid="f01-riskCode"]', 'H1');
await pg.fill('[data-testid="f01-targetStart"]', '2024-07-16');
await apply();
const q = await row('Q');
ok(String(q.VolPlan) === '100' && String(q.VolDone) === '40', 'VolPlan 100 / VolDone 40 written to the Spider source');
ok(await app(() => { const a = window.__wsApp.project.activities.find(x => x.id === 'Q'); return a.riskCode === 'H1' && a.targetStart != null; }), 'risk code and target start stored on the day grid');
ok(/riskCode|targetStart/.test(await T('[data-testid="f01-note"]')), 'footer names what the Spider source does not carry');

console.log('F01 Part A: Resources page');
await pg.click('[data-testid="f01-page-resources"]');
await pg.waitForSelector('[data-testid="f01-asgrow-R1"]');
await pg.fill('[data-testid="f01-asg-prod-R1"]', '5');
await pg.fill('[data-testid="f01-asg-load-R1"]', '60');
await pg.fill('[data-testid="f01-asg-loadMin-R1"]', '30');
await pg.check('[data-testid="f01-asg-variable-R1"]');
ok(await pg.isVisible('[data-testid="f01-var-warn"]'), 'variable load warning shown');
await apply();
const g = await asg('Q', 'R1');
ok(g && Number(g.Load) === 60 && Number(g.LoadMin) === 30 && String(g.Variable) === 'Yes', 'Load 60 / LoadMin 30 / Variable Yes in the Spider assigns');
await pg.click('[data-testid="f01-ressel-R1"]');
await pg.click('[data-testid="f01-calc-workload"]');
ok(/workload R1 =/.test(await T('[data-testid="f01-calc-msg"]')) || /Cannot calculate/.test(await T('[data-testid="f01-calc-msg"]')), 'Calculate workload answers (value or the missing input)');
await pg.click('[data-testid="f01-add-asg"]');
await pg.selectOption('[data-testid="f01-addres"]', 'R2');
await pg.waitForSelector('[data-testid="f01-asgrow-R2"]');
await apply();
ok(!!(await asg('Q', 'R2')), 'assignment R2 added');
await pg.click('[data-testid="f01-ressel-R2"]');
await pg.click('[data-testid="f01-asg-remove"]');
await apply();
ok(!(await asg('Q', 'R2')), 'assignment R2 removed');

console.log('F01 Part A: Switch / Trigger page');
await pg.click('[data-testid="f01-page-data"]');
await pg.click('[data-testid="f01-dph-Switch"]');
await apply();
ok((await row('Q')).DPH === 'Switch', 'Type Switch written to the Spider source (DPH)');
await pg.click('[data-testid="f01-page-switch"]');
await pg.waitForSelector('[data-testid="f01-sw-links"]');
ok(/S/.test(await T('[data-testid="f01-sw-links"]')), 'outgoing link Q -> S listed');
await pg.click('[data-testid="f01-swState-No"]');
await pg.selectOption('[data-testid="f01-cond-S-FS"]', 'Yes');
await apply();
ok((await row('Q')).f_SwitchState === 'No', 'Switch state No in the Spider source');
await pg.click('[data-testid="f01-page-data"]');
await pg.click('[data-testid="f01-dph-Trigger"]');
await apply();
await pg.click('[data-testid="f01-page-switch"]');
await pg.fill('[data-testid="f01-trigProb"]', '45');
await apply();
ok(Number((await row('Q')).f_TriggerProb) === 45, 'Trigger probability 45 % in the Spider source');
await pg.fill('[data-testid="f01-trigProb"]', '150');
ok(await pg.isDisabled('[data-testid="f01-apply"]') || /0 and 100|between/.test(await T('[data-testid="f01-dialog"]')), 'probability above 100 is refused');

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
await browser.close();
console.log(fails ? 'test-f01-part-a-ui: ' + fails + ' check(s) FAILED' : 'test-f01-part-a-ui: all checks passed');
process.exit(fails ? 1 : 0);
