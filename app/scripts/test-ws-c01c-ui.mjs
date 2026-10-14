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
const pg = await ctx.newPage(); pg.setDefaultTimeout(90000);
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource|ECONNREFUSED|ERR_CONNECTION/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const T = (sel) => pg.innerText(sel).then(s => s.replace(/\s+/g, ' ').trim());
const app = (fn, arg) => pg.evaluate(fn, arg);
const overlay = (on) => app((v) => { const el = document.querySelector('[data-ws-harness]'); if (el) el.style.display = v ? '' : 'none'; }, on);

const file = build({
  acts: [act('A', 16, { Name: 'Bulk excavation' }), act('B', 32, { Name: 'Site clearing' }), act('C', 8, { Name: 'Piling works' }), act('D', 16, { VolPlan: '1000' }), act('E', 8)],
  links: [link('A', 'C'), { ...link('B', 'C', 'SS', 4, 'Hour', 'RC'), f_Double: 'Yes', f_Lag2: '2', f_LagUnit2: 'Hour', f_Calen2: 'C24' }, { ...link('B', 'C', 'FF'), f_UseInSched: 'No' }, { ...link('D', 'E', 'SS', 40, '% of volume'), LagType: 'Volume' }, { ...link('D', 'E', 'FF', 4000, 'Hour'), LagType: 'Volume' }],
});

await pg.goto(BASE + '/ws-harness.html?f=F01&props=' + encodeURIComponent(JSON.stringify({ id: 'A' })));
await pg.waitForSelector('[data-ws-harness="F01"] .c01', { timeout: 120000 });
await overlay(false);
await pg.waitForSelector('[data-testid="hdr-group-plan"], .gt-tabs', { timeout: 90000 });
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
const val = (id) => pg.$eval('[data-testid="' + id + '"]', e => e.value);
const ss = await T('[data-testid="f01-lk-B-SS"]');
ok(await val('f01-lk-cal-B-SS') === 'RC' && await val('f01-lk-unit-B-SS') === 'Hour' && await val('f01-lk-lag2-B-SS') === '2' && /Hour · C24/.test(ss), 'B->C: calendar RC, lag unit Hour, second lag 2 Hour on C24: ' + ss);
ok(/Always/.test(await T('[data-testid="f01-lk-cond-A-FS"]')), 'condition Always');
ok(/Off the schedule/.test(await T('[data-testid="f01-lk-state-B-FF"]')), 'unused link listed as off the schedule');
ok(!(await pg.$('[data-testid="f01-lk-cond-sel-A-FS"]')), 'a link from a plain activity shows its condition as text (only a Switch / Trigger link has one)');
// edit unit, calendar and 2nd lag in place, Apply, and the Spider source holds them
const srcLink = (p, s, ty) => app(([pr, su, t]) => { const l = window.__wsApp.project.spiderSource.links.find(x => x.PredCode === pr && x.SuccCode === su && x.TypeSF === t); return l ? { u: l.LagUnit, c: l.Calen, d: l.f_Double, l2: l.f_Lag2 } : null; }, [p, s, ty]);
await pg.selectOption('[data-testid="f01-lk-unit-A-FS"]', 'Day');
await pg.selectOption('[data-testid="f01-lk-cal-A-FS"]', 'C24');
await pg.fill('[data-testid="f01-lk-lag2-A-FS"]', '3');
await pg.waitForTimeout(200);
ok(!(await pg.isDisabled('[data-testid="f01-apply"]')), 'Apply is on after a cell edit');
await pg.click('[data-testid="f01-apply"]'); await pg.waitForTimeout(600);
const after = await srcLink('A', 'C', 'Finish-Start');
ok(after && after.u === 'Day' && after.c === 'C24' && after.d === 'Yes' && after.l2 === '3', 'Apply writes unit, calendar and 2nd lag on the Spider link: ' + JSON.stringify(after));
const stale = () => app(async () => { const { spiderAnalysis } = await import('/src/analysis/parity/api.js'); return spiderAnalysis(window.__wsApp.project).stale; });
ok(await stale() === false, 'the Spider view stays live (not stale)');
await pg.selectOption('[data-testid="f01-pick"]', 'A'); await pg.waitForTimeout(250);
await pg.fill('[data-testid="f01-sk-lag-C"]', '1'); await pg.selectOption('[data-testid="f01-sk-type-C"]', 'SS'); await pg.waitForTimeout(200);
await pg.click('[data-testid="f01-apply"]'); await pg.waitForTimeout(600);
ok(await srcLink('A', 'C', 'Start-Start') !== null && await srcLink('A', 'C', 'Finish-Start') === null, 'the successor type change reaches the Spider source (A > C is now Start-Start)');
ok(await stale() === false, 'and the Spider view is still live');
await pg.selectOption('[data-testid="f01-pick"]', 'C'); await pg.waitForTimeout(250);
ok(/engine support off/.test(await T('[data-testid="f01-off-remainingLag"]')), 'remaining lag: engine support off');
const drives = await pg.$$eval('[data-testid^="f01-lk-drive-"]', rs => rs.map(r => r.textContent.trim()));
ok(drives.some(d => /Yes/.test(d)), 'a driving link marked Yes: ' + drives.join(','));

await app(() => { window.__wsApp._spLevelJob = {}; window.__wsApp.setState({}); }); await pg.waitForTimeout(300);
ok(await pg.isVisible('[data-testid="f01-resolving"]'), 'a resource-constrained re-run in flight: the page says it is re-solving');
await app(() => { delete window.__wsApp._spLevelJob; window.__wsApp.setState({}); }); await pg.waitForTimeout(300);
ok(!(await pg.$('[data-testid="f01-resolving"]')), 'and the note is gone when the run ends');

console.log('links: two links to one successor, volume lag value and unit');
await pg.selectOption('[data-testid="f01-pick"]', 'D'); await pg.waitForTimeout(250);
await page('links');
ok(/Successors · 2/i.test(await T('.c01-lbl:has-text("Successors")')) && (await pg.$$('[data-testid^="f01-sk-E-"]')).length >= 2 && await pg.isVisible('[data-testid="f01-sk-E-SS"]') && await pg.isVisible('[data-testid="f01-sk-E-FF"]'), 'D has two successor rows to E (SS and FF), not one');
ok(/Links\s*2/.test(await T('[data-testid="f01-page-links"]')), 'page tree Links tag counts both links: ' + await T('[data-testid="f01-page-links"]'));
ok(await val('f01-sk-lagraw-D-SS') === '40' && await val('f01-sk-unit-D-SS') === '% of volume' && await val('f01-sk-lagraw-D-FF') === '4000' && await val('f01-sk-unit-D-FF') === 'Unit of volume', 'successor rows: Lag 40 + % of volume, Lag 4000 + Unit of volume');
await pg.selectOption('[data-testid="f01-pick"]', 'E'); await pg.waitForTimeout(250);
ok(await val('f01-lk-lagraw-D-SS') === '40' && await val('f01-lk-unit-D-SS') === '% of volume', 'predecessor row: Lag 40, unit % of volume');
await pg.fill('[data-testid="f01-lk-lagraw-D-SS"]', '60'); await pg.selectOption('[data-testid="f01-lk-unit-D-FF"]', '% of volume'); await pg.waitForTimeout(200);
await pg.click('[data-testid="f01-apply"]'); await pg.waitForTimeout(600);
const dl = (t) => app((t) => { const l = window.__wsApp.project.spiderSource.links.find(x => x.PredCode === 'D' && x.SuccCode === 'E' && x.TypeSF === t); return l ? { lag: l.Lag, unit: l.LagUnit } : null; }, t);
const d1 = await dl('Start-Start'), d2 = await dl('Finish-Finish');
ok(d1 && d1.lag === '60' && d2 && d2.unit === '% of volume', 'Apply writes the volume lag value and unit on the Spider links: ' + JSON.stringify([d1, d2]));
ok(await stale() === false, 'and the Spider view stays live');
const critId = await app(async () => { const { spiderAnalysis } = await import('/src/analysis/parity/api.js'); const r = spiderAnalysis(window.__wsApp.project).rows.find(x => x.critType === 'P'); return r ? r.code : null; });
ok(!!critId, 'a critical activity exists: ' + critId);
await pg.selectOption('[data-testid="f01-pick"]', critId); await pg.waitForTimeout(250);
await page('calculated');
ok(/^Critical$/.test(await T('[data-testid="f01-cm-critType"]')), 'critical type reads Critical, not the Spider code: ' + await T('[data-testid="f01-cm-critType"]'));
ok(!(await pg.$('[data-testid="f01-calc"]')) || !/Total float|Early start/.test(await T('[data-testid="f01-calc"]')), 'the day-grid block does not repeat the dates and floats of the Spider block');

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
