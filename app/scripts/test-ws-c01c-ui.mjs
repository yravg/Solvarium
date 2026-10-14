// UI check of F01 part C on a SYNTHETIC Spider project: Calculated data (float set, drag, EVA rows, "engine support off"), Links details,
// Additional (structures, interruptions), References (documents off).
// Usage: dev server up (npm run dev, :33033), node scripts/test-ws-c01c-ui.mjs   (UI_URL for another port)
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
  acts: [act('A', 16, { Name: 'Bulk excavation' }), act('B', 32, { Name: 'Site clearing' }), act('C', 8, { Name: 'Piling works' })],
  links: [link('A', 'C'), { ...link('B', 'C', 'SS', 4, 'Hour', 'RC'), f_Double: 'Yes', f_Lag2: '2', f_LagUnit2: 'Hour', f_Calen2: 'C24' }, { ...link('B', 'C', 'FF'), f_UseInSched: 'No' }],
});

await pg.goto(BASE + '/ws-harness.html?f=F01&props=' + encodeURIComponent(JSON.stringify({ id: 'A' })));
await pg.waitForSelector('[data-ws-harness="F01"] .c01', { timeout: 30000 });
await overlay(false);
await openTab(pg, 'Projects');
await pg.setInputFiles('[data-testid="project-import-input"]', { name: 'synthetic-c01c.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
await pg.waitForSelector('[data-testid="calc-chip"], [data-testid="parent-prompt"]');
if (await pg.isVisible('[data-testid="parent-prompt"]')) { await pg.click('[data-testid="parent-new"]'); await pg.waitForSelector('[data-testid="calc-chip"]'); }
await pg.waitForTimeout(400);
const panel = await pg.$('button[title="Close"]'); if (panel) await panel.click();
await overlay(true);
await pg.selectOption('[data-testid="f01-pick"]', 'A');
await pg.waitForTimeout(300);
const page = async (p) => { await pg.click('[data-testid="f01-page-' + p + '"]'); await pg.waitForTimeout(200); };

console.log('calculated data');
await page('calculated');
ok(/8h · 1d/.test(await T('[data-testid="f01-cm-tf"]')), 'A total float 8h · 1d: ' + await T('[data-testid="f01-cm-tf"]'));
ok(/\S/.test(await T('[data-testid="f01-spider-ls"]')) && /\S/.test(await T('[data-testid="f01-spider-lf"]')), 'ALAP dates shown beside the ASAP dates');
for (const k of ['finFloat', 'ff', 'super', 'flexStart', 'flexFin', 'critType']) ok((await T('[data-testid="f01-cm-' + k + '"]')).length > 0, k + ' row has a value');
await pg.waitForFunction(() => !/…/.test(document.querySelector('[data-testid="f01-cm-drag"]').textContent), null, { timeout: 20000 }).catch(() => {});
ok(/\d/.test(await T('[data-testid="f01-cm-drag"]')), 'drag shows hours and days: ' + await T('[data-testid="f01-cm-drag"]'));
for (const k of ['npv', 'irr', 'mirr', 'critIndex', 'prob', 'delay']) ok(/engine support off/.test(await T('[data-testid="f01-cm-' + k + '"]')), k + ' reads engine support off');
ok(!/\d/.test(await T('[data-testid="f01-cm-npv"]')), 'no invented number on NPV');
await pg.selectOption('[data-testid="f01-pick"]', 'B'); await pg.waitForTimeout(250);
ok(/0h · 0d/.test(await T('[data-testid="f01-cm-tf"]')), 'B (critical) total float 0h · 0d');

console.log('links');
await pg.selectOption('[data-testid="f01-pick"]', 'C'); await pg.waitForTimeout(250);
await page('links');
ok(/CAL/.test(await T('[data-testid="f01-lk-A-FS"]')) && /In the schedule/.test(await T('[data-testid="f01-lk-state-A-FS"]')), 'A->C: link calendar CAL, in the schedule');
const ss = await T('[data-testid="f01-lk-B-SS"]');
ok(/RC/.test(ss) && /Hour/.test(ss) && /2 Hour · C24/.test(ss), 'B->C: calendar RC, lag unit, second lag 2 Hour on C24: ' + ss);
ok(/Always/.test(await T('[data-testid="f01-lk-cond-A-FS"]')), 'condition Always');
ok(/Off the schedule/.test(await T('[data-testid="f01-lk-state-B-FF"]')), 'unused link listed as off the schedule');
ok(/engine support off/.test(await T('[data-testid="f01-off-remainingLag"]')), 'remaining lag: engine support off');
const drives = await pg.$$eval('[data-testid^="f01-lk-drive-"]', rs => rs.map(r => r.textContent.trim()));
ok(drives.some(d => /Yes/.test(d)), 'a driving link marked Yes: ' + drives.join(','));

console.log('additional and references');
await page('additional');
ok(await pg.isVisible('[data-testid="f01-ad-struct_main"]') && await pg.isVisible('[data-testid="f01-wbs"]'), 'WBS node listed as a select');
ok(/WBS node/i.test(await T('[data-testid="f01-ad-struct_main"] label')), 'labelled WBS node');
ok(await pg.isVisible('[data-testid="f01-mgr"]'), 'phase manager select shown');
ok(await pg.isVisible('[data-testid="f01-ad-intr-none"]'), 'no interruption data: stated');
await page('references');
ok(/engine support off/.test(await T('[data-testid="f01-off-documents"]')), 'documents: engine support off');

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' FAILED' : 'test-ws-c01c-ui: all passed');
process.exit(fails ? 1 : 0);
