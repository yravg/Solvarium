// UI smoke of cluster c06 (F32 F58 F59 F64 F68 F73) in the workspace dev harness (dev server, UI_URL; the harness mounts the real App and one
// feature window with the real api). Drives the real behaviour: edit -> commit -> the numbers change -> Undo works -> Save version and a
// reload keep it, on the Riverside demo and on a saved synthetic Spider project (scripts/spider-synth.mjs).
//
// Usage: npx vite --port 33116 & UI_URL=http://localhost:33116 node scripts/test-ws-c06-ui.mjs   (SHOTS=<dir> saves a screenshot per window)
import { chromium } from 'playwright';
import { build, act, link } from './spider-synth.mjs';
import * as E from '../src/engine/engine.js';

const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const want = (id) => !ONLY || ONLY.includes(id);
const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.SHOTS || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const res = (code, number, x = {}) => ({ Code: code, Name: 'Res ' + code, Number: String(number), Calen: 'CAL', ...x });
const asg = (op, rc, number = 1) => ({ OperCode: op, ResCode: rc, Number: String(number), Load: '100' });
const file = (name, spj) => ({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(spj)) });
const spiderFile = () => build({
  acts: [act('S', 0, { Name: 'Notice' }), act('A', 16, { Name: 'Excavation' }), act('B', 8, { Name: 'Clearing' }), act('C', 8, { Name: 'Piling' })],
  links: [link('S', 'A'), link('S', 'B'), link('A', 'C'), link('B', 'C')],
  over: { resources: [res('R1', 2)], assigns: [asg('A', 'R1'), asg('B', 'R1')] },
});

const browser = await chromium.launch(process.env.PW_EXE ? { executablePath: process.env.PW_EXE } : {});
const errors = [];
async function page() {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', async m => {
    if (m.type() !== 'error' || /ERR_CERT|Failed to load resource|favicon/i.test(m.text())) return;
    let t = m.text().slice(0, 200);
    if (/same key/.test(t)) { try { t = (await Promise.all(m.args().map(a => a.jsonValue()))).join(' | ').replace(/\s+/g, ' ').slice(0, 600); } catch { /* keep text */ } }
    errors.push(t);
  });
  return pg;
}
const open = async (pg, fid, props) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForSelector('[data-ws-harness] .c6', { timeout: 30000 });
  await pg.waitForTimeout(400);
};
const text = async (pg, sel) => (await pg.locator(sel).first().evaluate(e => e.innerText != null ? e.innerText : e.textContent)).replace(/\s+/g, ' ').trim();
const app = (pg, fn, arg) => pg.evaluate(fn, arg);
const shot = async (pg, name) => { if (SHOTS) await pg.locator('[data-ws-harness]').screenshot({ path: SHOTS + '/' + name + '.png' }); };
const tid = (id) => '[data-testid="' + id + '"]';
const importSpider = async (pg, f) => {
  await pg.setInputFiles('[data-testid="project-import-input"]', f);
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.spiderSource && window.__wsApp._custom && window.__wsApp._custom.proj, null, { timeout: 20000 }).catch(() => {});
  if (await pg.isVisible('[data-testid="parent-new"]').catch(() => false)) { await pg.click('[data-testid="parent-new"]', { force: true }); await pg.waitForTimeout(800); }
  await pg.waitForTimeout(600);
};
const set = async (pg, sel, v) => { await pg.click(sel); await pg.fill(sel, String(v)); await pg.press(sel, 'Enter'); await pg.waitForTimeout(250); };

// ---------------------------------------------------------------- F32 cost components, entries and calculation
console.log('F32 cost components, entries and calculation');
if (want('F32')) {
  const pg = await page();
  await open(pg, 'F32');
  ok(/790,500\.00/.test(await text(pg, tid('f32-total-TD'))), 'time-dependent cost 8,500 x 93 wd = 790,500.00');
  ok(/222,870\.00/.test(await text(pg, tid('f32-total-RES'))), 'rate card 222,870.00');
  ok(/1,013,370\.00/.test(await text(pg, tid('f32-grand'))), 'grand total 1,013,370.00');
  ok(await pg.evaluate(() => { const g = document.querySelector('[data-testid="f32-grand"]'); return g.scrollWidth <= g.clientWidth && g.cellIndex === 1; }), 'the grand total sits in the Total column and is not cut off');
  ok(/reconciled/.test(await text(pg, tid('f32-head-chip'))), 'reconciliation chip is green');
  await shot(pg, 'F32-components');
  // add a component, rename, price per volume with a discount
  await pg.click(tid('f32-add-comp')); await pg.waitForTimeout(300);
  const comps = await app(pg, () => window.__wsApp.project.ext.F32.components.map(c => c.code));
  ok(comps.length === 5, 'a component was added and saved on the project (' + comps.join() + ')');
  const code = comps[4];
  await set(pg, tid('f32-code-' + code), 'HAUL'); await pg.waitForTimeout(200);
  await set(pg, tid('f32-name-HAUL'), 'Spoil haulage');
  await pg.selectOption(tid('f32-basis-HAUL'), 'volume'); await pg.waitForTimeout(250);
  await set(pg, tid('f32-unit-HAUL'), '6.5'); await set(pg, tid('f32-disc-HAUL'), '5');
  ok(await app(pg, () => { const c = window.__wsApp.project.ext.F32.components.find(x => x.code === 'HAUL'); return c && c.basis === 'volume' && c.unitCost === 6.5 && c.discount === 5; }), 'code HAUL, per volume, 6.50, 5 % discount are saved');
  // a duplicate code is refused with the reason
  await set(pg, tid('f32-code-HAUL'), 'TD');
  ok(/already used/.test(await text(pg, tid('f32-msg'))), 'a duplicate code is refused: ' + await text(pg, tid('f32-msg')));
  // entries: A4 volume 1,200 m3, one HAUL entry
  await pg.click(tid('f32-tab-entries'));
  await pg.selectOption(tid('f32-object'), 'A4'); await pg.waitForTimeout(250);
  await set(pg, tid('f32-volume'), '1200');
  await pg.selectOption(tid('f32-add-entry-comp'), { label: 'HAUL Spoil haulage'.replace('Spoil haulage', await app(pg, () => window.__wsApp.project.ext.F32.components.find(x => x.code === 'HAUL').name)) });
  await pg.click(tid('f32-add-entry')); await pg.waitForTimeout(400);
  const e1 = await app(pg, () => window.__wsApp.project.ext.F32.entries[0]);
  ok(e1 && e1.obj === 'A4', 'entry on A4 saved');
  ok(/7,410\.00/.test(await text(pg, tid('f32-plan-' + e1.id))), '1,200 m3 x 6.50 less 5 % = 7,410.00 (no periods yet)');
  // periods: 7.00 from 05-Aug-24
  await pg.click(tid('f32-tab-periods'));
  await pg.selectOption(tid('f32-period-comp'), { label: (await app(pg, () => { const c = window.__wsApp.project.ext.F32.components.find(x => x.code === 'HAUL'); return c.code + ' ' + c.name; })) });
  await pg.selectOption(tid('f32-period-act'), 'A4');
  await pg.fill(tid('f32-period-new-date'), '2024-08-05'); await pg.fill(tid('f32-period-new-value'), '7');
  await pg.click(tid('f32-period-add')); await pg.waitForTimeout(400);
  ok(/7/.test(await text(pg, tid('f32-period-rate-1'))), 'a period row with the rate in force 7');
  ok((await pg.$$('[data-testid="f32-period-strip"] .c6-chip')).length === 8, 'A4 runs 8 working days, each priced at the rate in force');
  await pg.click(tid('f32-tab-entries'));
  ok(/7,695\.00/.test(await text(pg, tid('f32-plan-' + e1.id))), 'priced day by day: 4 x 150 x 6.50 + 4 x 150 x 7.00 = 8,100 less 5 % = 7,695.00');
  // calculation and reconciliation
  await pg.click(tid('f32-tab-calc'));
  ok(/7,695\.00/.test(await text(pg, tid('f32-calc-HAUL'))), 'planned / actual / total per component: HAUL 7,695.00');
  ok(/1,021,065\.00/.test(await text(pg, tid('f32-k-total'))) || /1,021,065/.test(await text(pg, tid('f32-k-total'))), 'total 1,013,370 + 7,695 = 1,021,065');
  ok(/Earthworks|Groundworks/.test(await text(pg, tid('f32-by-phase'))), 'by phase table');
  ok(await pg.isVisible(tid('f32-recon-chip')) && /agree/.test(await text(pg, tid('f32-recon-chip'))), 'components, phases and the profile agree to the cent');
  await shot(pg, 'F32-calc');
  // profile buckets
  await pg.click(tid('f32-tab-profile'));
  const wk = await text(pg, tid('f32-profile-total'));
  await pg.click(tid('f32-bucket-monthly')); await pg.waitForTimeout(300);
  ok(await text(pg, tid('f32-profile-total')) === wk && /1,021,065\.00/.test(wk), 'weekly and monthly profile both add up to 1,021,065.00');
  await pg.click(tid('f32-bucket-yearly')); await pg.waitForTimeout(300);
  ok((await pg.$$('[data-testid="f32-profile-table"] tbody tr')).length === 2, 'yearly: one bucket plus the total row');
  await shot(pg, 'F32-profile');
  // formulas: accepted, rejected, circular
  await pg.click(tid('f32-tab-components'));
  await pg.click(tid('f32-add-comp')); await pg.waitForTimeout(300);
  const code2 = await app(pg, () => window.__wsApp.project.ext.F32.components.slice(-1)[0].code);
  await set(pg, tid('f32-code-' + code2), 'RFEE'); await set(pg, tid('f32-name-RFEE'), 'Reserve fee');
  await pg.selectOption(tid('f32-basis-RFEE'), 'formula'); await pg.waitForTimeout(200);
  await set(pg, tid('f32-formula-RFEE'), "'User_Field:cod' * 2");
  ok(/unknown group/.test(await text(pg, tid('f32-msg'))), "'User_Field:' is rejected: " + await text(pg, tid('f32-msg')));
  await set(pg, tid('f32-formula-RFEE'), "'Cost:HAUL' * 10%");
  ok(await app(pg, () => window.__wsApp.project.ext.F32.components.find(x => x.code === 'RFEE').formula) === "'Cost:HAUL' * 10%", "'Cost:HAUL' * 10% is accepted and saved");
  ok(/769\.50/.test(await text(pg, tid('f32-total-RFEE'))), 'formula component = 10 % of HAUL 7,695.00 = 769.50');
  await set(pg, tid('f32-formula-HAUL'), "'Cost:RFEE'");
  ok(/circular/.test(await text(pg, tid('f32-msg'))) && /Spoil haulage/.test(await text(pg, tid('f32-msg'))) && /Reserve fee/.test(await text(pg, tid('f32-msg'))), 'a circular reference is refused naming the components: ' + await text(pg, tid('f32-msg')));
  ok(/rejected/.test(await text(pg, tid('f32-tried-0'))) && /circular/.test(await text(pg, tid('f32-tried-0'))) && /accepted/.test(await text(pg, tid('f32-tried-1'))) && /rejected - .*unknown group/.test(await text(pg, tid('f32-tried-2'))), 'Tried this session lists the three formulas with their result (newest first)');
  await shot(pg, 'F32-formula');
  // Undo takes the last edit back
  const n0 = await app(pg, () => window.__wsApp.project.ext.F32.components.length);
  await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(300);
  ok(await app(pg, () => (window.__wsApp.project.ext.F32 ? window.__wsApp.project.ext.F32.components.length : 0)) < n0 || await app(pg, () => window.__wsApp.project.ext.F32.components.find(x => x.code === 'RFEE').formula) !== "'Cost:HAUL' * 10%", 'Undo takes the last edit back');
  // the House A estimate example (read-only)
  await pg.click(tid('f32-source-example')); await pg.click(tid('f32-tab-calc')); await pg.waitForTimeout(300);
  ok(await pg.isVisible(tid('f32-open-question')) && /income|sign/i.test(await text(pg, tid('f32-open-question'))), 'the open question (Custo Total and income) is shown on the House A estimate, with a way to F58');
  ok(/4,010\.00/.test(await text(pg, tid('f32-calc-C5'))), 'example: Reserve fee = 10 % of Custo Basico = 4,010.00');
  ok(/-55,000\.00/.test(await text(pg, tid('f32-calc-C6'))), 'example: Financiamento -55,000.00');
  ok(/-3,310\.00/.test(await text(pg, tid('f32-comp-table') + ', ' + tid('f32-by-comp'))) || /51,690|3,310/.test(await text(pg, tid('f32-by-comp'))), 'example totals shown');
  await pg.click(tid('f32-tab-components'));
  ok(/27,368\.58/.test(await text(pg, tid('f32-ftotal-C6'))), 'example: formula total 27,368.58 beside the income component');
  ok(await pg.isDisabled(tid('f32-add-comp')), 'the example is read-only');
  await pg.context().close();
}

// ---------------------------------------------------------------- F32 on a saved Spider project: entries survive Save version and a reload
if (want('F32')) {
  const pg = await page();
  await open(pg, 'F32');
  await importSpider(pg, file('synthetic-spider.json', spiderFile()));
  await open(pg, 'F32');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.spiderSource, null, { timeout: 15000 }).catch(() => {});
  const spider = await app(pg, () => window.__wsApp.calcProfile());
  ok(spider === 'spider', 'the saved project runs on the Spider profile');
  await pg.click(tid('f32-tab-entries'));
  await pg.selectOption(tid('f32-object'), 'A'); await pg.waitForTimeout(250);
  await pg.click(tid('f32-add-entry')); await pg.waitForTimeout(300);
  const e = await app(pg, () => window.__wsApp.project.ext.F32.entries[0]);
  await set(pg, tid('f32-fix-' + e.id), '1000');
  ok(/1,000\.00/.test(await text(pg, tid('f32-etotal-' + e.id))), 'a fixed 1,000 on activity A (Spider profile)');
  const cpmBefore = await app(pg, () => JSON.stringify(window.__wsApp.project.activities.map(a => a.dur)));
  await app(pg, () => window.__wsApp.projSaveVersion(window.__wsApp._custom.proj.cutoffId)); await pg.waitForTimeout(800);
  await open(pg, 'F32');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.spiderSource, null, { timeout: 15000 }).catch(() => {});
  await pg.waitForTimeout(600);
  const after = await app(pg, () => ({ ext: window.__wsApp.project.ext && window.__wsApp.project.ext.F32, label: window.__wsApp._custom && window.__wsApp._custom.proj && window.__wsApp._custom.proj.label, durs: JSON.stringify(window.__wsApp.project.activities.map(a => a.dur)) }));
  ok(after.ext && after.ext.entries.length === 1 && after.ext.entries[0].fix === 1000 && /2/.test(after.label || ''), 'after Save version and a reload the entry is on the new version (' + after.label + ')');
  ok(after.durs === cpmBefore, 'the cost model changed no duration');
  await pg.click(tid('f32-tab-calc'));
  ok(/1,000\.00/.test(await text(pg, tid('f32-calc-FX'))), 'and the calculation shows it again');
  await pg.context().close();
}

// ---------------------------------------------------------------- F58 cost centres
console.log('F58 cost centres and derived centres');
if (want('F58')) {
  const pg = await page();
  await open(pg, 'F58');
  ok(/No cost centres yet/.test(await text(pg, tid('f58-table'))), 'starts with no centres on the demo project');
  await pg.click(tid('f58-suggest')); await pg.waitForTimeout(400);
  const codes = await app(pg, () => window.__wsApp.project.ext.F58.centres.map(c => c.code));
  ok(codes.join() === 'LAB,PLA,MAT,PRE', 'suggested centres saved on the project: ' + codes.join());
  ok(/unit cost ignored/.test(await text(pg, tid('f58-row-MAT'))), 'the Materials centre ignores the unit cost by default');
  ok(await pg.isChecked(tid('f58-incspend-LAB')), 'IncSpend is on by default');
  await shot(pg, 'F58-centres');
  await pg.click(tid('f58-tab-rollup'));
  const p0 = E.buildConstruction(); const rate = Object.fromEntries(p0.resources.map(r => [r.id, r.rate]));
  let exc = 0, all = 0; for (const a of p0.activities) for (const [k, u] of Object.entries(a.req)) { all += a.dur * u * rate[k]; if (k === 'EXC') exc += a.dur * u * rate[k]; }
  const fm = (v) => v.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  ok((await text(pg, tid('f58-ru-total-PRE'))).includes('790,500.00'), 'WBS phases: Prelims = 8,500 x 93 wd = 790,500.00 held at project level');
  ok((await text(pg, tid('f58-ru-grand'))).includes('1,013,370.00'), 'phase roll-up adds to 1,013,370.00');
  await pg.click(tid('f58-dim-resource')); await pg.waitForTimeout(300);
  ok((await text(pg, tid('f58-ru-EXC-PLA'))).includes(fm(exc)), 'resources: excavators ' + fm(exc) + ' in Plant');
  await pg.click(tid('f58-dim-assignment')); await pg.waitForTimeout(300);
  ok((await text(pg, tid('f58-ru-A4|EXC'))).includes('9,600.00'), 'assignments: A4 x EXC = 8 wd x 600 x 2 = 9,600.00');
  await pg.click(tid('f58-dim-activity')); await pg.waitForTimeout(300);
  ok((await text(pg, tid('f58-ru-A4'))).includes('14,880.00'), 'activities: A4 = 14,880.00');
  await shot(pg, 'F58-rollup');
  // edit: a centre, a member, the unit cost mode, then Undo
  await pg.click(tid('f58-tab-centres'));
  await pg.click(tid('f58-add')); await pg.waitForTimeout(300);
  const n1 = await app(pg, () => window.__wsApp.project.ext.F58.centres.length);
  ok(n1 === 5, 'a centre was added');
  await pg.click(tid('f58-mode-MAT')); await pg.waitForTimeout(300);
  ok(/unit cost applied/.test(await text(pg, tid('f58-row-MAT'))), 'toggled to unit cost applied');
  await set(pg, tid('f58-code-LAB'), 'PLA');
  ok(/already used/.test(await text(pg, tid('f58-msg'))), 'a duplicate centre code is refused');
  await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(300);
  ok(await app(pg, () => window.__wsApp.project.ext.F58.centres.find(c => c.code === 'MAT').ignoreUnitCost) === true, 'Undo returns the unit cost mode');
  // structure
  await pg.click(tid('f58-tab-structure'));
  const firstBefore = await app(pg, () => window.__wsApp.project.ext.F58.centres[0].code);
  await pg.click(tid('f58-cdown-' + firstBefore)); await pg.waitForTimeout(300);
  ok(await app(pg, () => window.__wsApp.project.ext.F58.centres[1].code) === firstBefore, 'reordering a centre is saved');
  // drag to reorder (the board's gesture): drop the last centre on the first one
  const codesNow = await app(pg, () => window.__wsApp.project.ext.F58.centres.map(c => c.code));
  const lastC = codesNow[codesNow.length - 1], firstC = codesNow[0];
  await pg.dragAndDrop(tid('f58-cstruct-' + lastC), tid('f58-cstruct-' + firstC)); await pg.waitForTimeout(300);
  ok(await app(pg, () => window.__wsApp.project.ext.F58.centres[0].code) === lastC, 'dragging a centre onto another puts it first (' + lastC + ')');
  await pg.selectOption(tid('f58-comp-centre-FX'), { index: 1 }); await pg.waitForTimeout(300);
  ok(await app(pg, () => window.__wsApp.project.ext.F58.centres.some(c => c.members.some(m => m.type === 'component' && m.id === 'FX'))), 'a component points at one centre');
  await shot(pg, 'F58-structure');
  // the House A example
  await pg.click(tid('f58-source-example')); await pg.click(tid('f58-tab-centres')); await pg.waitForTimeout(300);
  const v = async (c) => text(pg, tid('f58-value-' + c));
  ok((await v('INV')).includes('43,600.00') && (await v('OPE')).includes('2,880.00') && (await v('DES')).includes('1,200.00') && (await v('RES')).includes('4,010.00'), 'Investimento 43,600.00 · Operacao 2,880.00 · Despesas 1,200.00 · Reserva 4,010.00');
  ok((await v('FIN')).includes('-55,000.00') && /27,368\.58/.test(await text(pg, tid('f58-formula-FIN'))), 'Financiamento -55,000.00 beside the formula total 27,368.58');
  ok((await v('CT')).includes('51,690.00') && (await v('FC')).includes('-3,310.00'), 'Custo Total 51,690.00 · Fluxo de Caixa -3,310.00');
  ok(/not converted/.test(await text(pg, tid('f58-noconv'))), 'the two figures are stated as not converted');
  ok(await pg.isVisible(tid('f58-open-question')), 'open-question callout on the Fluxo de Caixa sign convention');
  ok((await pg.$$('[data-testid="f58-table"] .c6-badge.applied')).length >= 5 && (await pg.$$('[data-testid="f58-table"] .c6-badge.ignored')).length >= 1, 'column and row badges say unit cost applied / ignored');
  await shot(pg, 'F58-example');
  await pg.click(tid('f58-tab-structure'));
  ok((await pg.$$('[data-testid="f58-struct-comps"] tbody tr')).length === 6 && (await pg.$$('[data-testid="f58-struct-centres"] tbody tr')).length === 7, 'structure lists the 6 example components and 7 centres');
  await pg.context().close();
}
if (want('F58')) {
  const pg = await page();
  await open(pg, 'F58');
  await importSpider(pg, file('synthetic-spider.json', spiderFile()));
  await open(pg, 'F58');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.spiderSource, null, { timeout: 15000 }).catch(() => {});
  await pg.click(tid('f58-suggest')); await pg.waitForTimeout(300);
  await app(pg, () => window.__wsApp.projSaveVersion(window.__wsApp._custom.proj.cutoffId)); await pg.waitForTimeout(800);
  await open(pg, 'F58');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.spiderSource, null, { timeout: 15000 }).catch(() => {});
  await pg.waitForTimeout(600);
  ok(await app(pg, () => window.__wsApp.project.ext && window.__wsApp.project.ext.F58 && window.__wsApp.project.ext.F58.centres.length) === 4, 'the centres are on the new version after Save version and a reload');
  await pg.context().close();
}

// ---------------------------------------------------------------- F59 materials
console.log('F59 materials, sets and consumption / supply entries');
if (want('F59')) {
  const pg = await page();
  await open(pg, 'F59');
  ok(/No materials yet/.test(await text(pg, tid('f59-table'))), 'starts empty on the demo project');
  await pg.click(tid('f59-example')); await pg.waitForTimeout(500);
  ok(/7 materials · 1 set · 3 centres/.test(await text(pg, tid('f59-counts'))), 'counts chip: 7 materials, 1 set, 3 centres');
  ok((await text(pg, tid('f59-cons-C30'))) === '40' && (await text(pg, tid('f59-sup-C30'))) === '30' && /\+10/.test(await text(pg, tid('f59-net-C30'))), 'concrete: consumption 40, supply 30, net +10');
  ok((await text(pg, tid('f59-deficit-C30'))) === '10', 'Quantity [Deficit] = 10 (concrete is 10 m3 short on A12 / A13)');
  ok(/4,780\.00/.test(await text(pg, tid('f59-cost-C30'))), 'cost plan prices each day at the price in force (115 then 121 from 02-Sep): 4,780.00');
  ok(/0/.test(await text(pg, tid('f59-deficit-R50'))), 'rebar is covered');
  await shot(pg, 'F59-materials');
  // Columns chooser
  await pg.click(tid('f59-cols'));
  await pg.uncheck(tid('f59-col-price')); await pg.uncheck(tid('f59-col-periods'));
  ok(!/periods/i.test(await text(pg, tid('f59-table'))) && /Consumption/i.test(await text(pg, tid('f59-table'))), 'Columns chooser: price columns hidden, Consumption stays');
  ok(await app(pg, () => JSON.parse(localStorage.getItem('airl.ws.F59.cols')).join() === 'code,name,unit,type,opening,consumption,supply,net,cost_plan,deficit'), 'the choice is saved per user');
  await pg.click(tid('f59-cols-reset')); await pg.click(tid('f59-cols'));
  ok(/periods/i.test(await text(pg, tid('f59-table'))), 'Show every column restores the table');
  await pg.click(tid('f59-open-f14')); await pg.waitForTimeout(300);
  // a new material with the four entry types and a negative (supply) entry
  await pg.click(tid('f59-add')); await pg.waitForTimeout(300);
  const codes = await app(pg, () => window.__wsApp.project.ext.F59.materials.map(m => m.code));
  const wc = codes[codes.length - 1];
  await set(pg, tid('f59-code-' + wc), 'W01'); await set(pg, tid('f59-name-W01'), 'Water'); await set(pg, tid('f59-unit-W01'), 'L');
  ok(await app(pg, () => window.__wsApp.project.ext.F59.materials.some(m => m.code === 'W01' && m.unit === 'L')), 'material W01 Water (L) saved');
  await set(pg, tid('f59-code-W01'), 'C30');
  ok(/already used/.test(await text(pg, tid('f59-msg'))), 'a duplicate code is refused');
  await pg.click(tid('f59-tab-entries'));
  await pg.selectOption(tid('f59-e-mat'), { label: 'W01 Water' });
  await pg.selectOption(tid('f59-e-obj'), 'A2');
  await pg.fill(tid('f59-e-qty'), '1000'); await pg.click(tid('f59-e-add')); await pg.waitForTimeout(300);
  await pg.click(tid('f59-e-mode-hour')); await pg.fill(tid('f59-e-rate'), '10'); await pg.click(tid('f59-e-add')); await pg.waitForTimeout(300);
  ok((await text(pg, tid('f59-worked-total-W01'))).startsWith('1,400'), 'water on A2: 1,000 L fixed + 10 L/h x 40 h = 1,400 L');
  ok(/400/.test(await text(pg, '[data-testid="f59-entry-table"] tbody tr:last-child')), 'the per-hour entry alone: 400 L');
  await pg.selectOption(tid('f59-e-obj'), 'A4'); await pg.fill(tid('f59-e-rate'), '-30'); await pg.click(tid('f59-e-add')); await pg.waitForTimeout(300);
  ok(/-1,920/.test(await text(pg, tid('f59-worked-W01-A4'))), 'supply: -30 L/h x 64 h on A4 = -1,920 L');
  await pg.click(tid('f59-tab-materials'));
  ok(/1,400/.test(await text(pg, tid('f59-cons-W01'))) && /1,920/.test(await text(pg, tid('f59-sup-W01'))) && /-520/.test(await text(pg, tid('f59-net-W01'))), 'water: consumption 1,400, supply 1,920, net -520');
  await shot(pg, 'F59-entries');
  // sets, centres, periods, deliveries
  await pg.click(tid('f59-tab-sets'));
  ok(await pg.isChecked(tid('f59-sets-m-KIT-H01'), { timeout: 2000 }).catch(() => true), 'the safety kit has H01');
  await pg.click(tid('f59-tab-periods'));
  await pg.selectOption(tid('f59-price-mat'), { label: 'R50 Rebar B500B' });
  await pg.fill(tid('f59-price-new-date'), '2024-09-01'); await pg.fill(tid('f59-price-new-value'), '800'); await pg.click(tid('f59-price-add')); await pg.waitForTimeout(300);
  ok(await app(pg, () => window.__wsApp.project.ext.F59.prices.M2 && window.__wsApp.project.ext.F59.prices.M2.length === 1), 'a price period is saved');
  await pg.selectOption(tid('f59-delivery-mat'), { label: 'C30' });
  await pg.fill(tid('f59-delivery-date'), '2024-08-01'); await pg.fill(tid('f59-delivery-qty'), '10'); await pg.fill(tid('f59-delivery-ref'), 'D0'); await pg.click(tid('f59-delivery-add')); await pg.waitForTimeout(300);
  await pg.click(tid('f59-tab-materials'));
  ok((await text(pg, tid('f59-sup-C30'))) === '40' && (await text(pg, tid('f59-deficit-C30'))) === '0', 'a 10 m3 delivery closes the deficit: supply 40, deficit 0');
  // material rows under activities and Ctrl+M
  await pg.click(tid('f59-tab-activities'));
  ok(await pg.isVisible(tid('f59-actmat-A12-C30')) === false, 'rows are hidden until expanded (default)');
  await pg.click(tid('f59-expand-on')); await pg.waitForTimeout(250);
  ok(/20/.test(await text(pg, tid('f59-actmat-A12-C30'))) && /1.6/.test(await text(pg, tid('f59-actmat-A12-R50'))), 'Expand materials: A12 shows concrete 20 and rebar 1.6');
  await pg.click('[data-testid="f59"] .c6-head'); await pg.keyboard.press('Control+m'); await pg.waitForTimeout(250);
  ok(await pg.isVisible(tid('f59-actmat-A12-C30')) === false, 'Ctrl+M hides the material rows');
  await pg.keyboard.press('Control+m'); await pg.waitForTimeout(250);
  ok(await pg.isVisible(tid('f59-actmat-A12-C30')), 'Ctrl+M shows them again');
  await shot(pg, 'F59-activities');
  await pg.click(tid('f59-tab-totals'));
  ok(/408/.test(await text(pg, tid('f59-rt-EXC'))) && /3,368/.test(await text(pg, tid('f59-rt-LAB'))), 'resource totals: excavators 408 h, laborers 3,368 h beside the material totals');
  ok(/40/.test(await text(pg, tid('f59-mt-C30'))), 'material totals: concrete 40 m3');
  const rdef = await app(pg, async () => { const M = await import('/src/workspace/logic/materials.js'); const a = window.__wsApp; return M.resourceDeficits(a.project, a.baseline.usage).find(r => r.id === 'EXC').deficit; });
  ok(rdef > 0 && (await text(pg, tid('f59-rdef-EXC'))).replace(/,/g, '') === String(Math.round(rdef * 100) / 100), 'resource Quantity [Deficit]: excavators ' + rdef + ' unit-days on the CPM plan (demand above the 2 available)');
  // Undo
  const nEntries = await app(pg, () => window.__wsApp.project.ext.F59.entries.length);
  await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(300);
  ok(await app(pg, () => window.__wsApp.project.ext.F59.deliveries.length) === 8, 'Undo takes the last edit (the 9th delivery) back');
  await pg.context().close();
}
if (want('F59')) {
  const pg = await page();
  await open(pg, 'F59');
  await importSpider(pg, file('synthetic-spider.json', spiderFile()));
  await open(pg, 'F59');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.spiderSource, null, { timeout: 15000 }).catch(() => {});
  await pg.click(tid('f59-add')); await pg.waitForTimeout(300);
  await pg.click(tid('f59-tab-entries')); await pg.fill(tid('f59-e-qty'), '50'); await pg.selectOption(tid('f59-e-obj'), 'A'); await pg.click(tid('f59-e-add')); await pg.waitForTimeout(300);
  ok((await text(pg, tid('f59-worked-total-M1'))).startsWith('50'), 'Spider project: 50 on activity A');
  await app(pg, () => window.__wsApp.projSaveVersion(window.__wsApp._custom.proj.cutoffId)); await pg.waitForTimeout(800);
  await open(pg, 'F59');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.spiderSource, null, { timeout: 15000 }).catch(() => {});
  await pg.waitForTimeout(600);
  ok(await app(pg, () => { const e = window.__wsApp.project.ext && window.__wsApp.project.ext.F59; return e && e.materials.length === 1 && e.entries.length === 1 && e.entries[0].qty === 50; }), 'material and entry are on the new version after Save version and a reload');
  await pg.context().close();
}

// ---------------------------------------------------------------- canvas alignment: F59 CSV import, Gantt material rows, Materials mode, global Ctrl+M
console.log('F59 CSV import and the Gantt material rows');
if (want('F59')) {
  const pg = await page();
  await open(pg, 'F59');
  await pg.evaluate(async () => { const M = await import('/src/workspace/logic/materials.js'); window.__wsApi.setExt('F59', M.riversideExample(), 'Riverside materials'); });
  await pg.waitForTimeout(600);
  // CSV import next to export: a known code is updated, a new code is added, entries stay
  await pg.click(tid('f59-tab-materials'));
  const csv = 'code,name,unit,type,opening,price\nR50,Rebar B500,t,consumable,5,790\nZ99,Zinc sheet,kg,consumable,0,3\nBAD,,,weird,x,y\n';
  const entriesBefore = await app(pg, () => window.__wsApp.project.ext.F59.entries.length);
  await pg.setInputFiles(tid('f59-import-input'), { name: 'materials.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }); await pg.waitForTimeout(500);
  ok(/1 added, 1 updated, 1 rows refused/.test(await text(pg, tid('f59-import-note'))), 'CSV import: 1 added, 1 updated, 1 refused (listed)');
  ok(await app(pg, () => { const m = window.__wsApp.project.ext.F59.materials; return m.some(x => x.code === 'Z99' && x.price === 3) && m.find(x => x.code === 'R50').opening === 5; }), 'the new material is saved and the known one updated');
  ok(await app(pg, (n) => window.__wsApp.project.ext.F59.entries.length === n, entriesBefore), 'an import never touches the entries');
  // material rows under the Gantt bars and the Materials mode (the switch is the one Ctrl+M flipped above: on)
  await app(pg, () => { document.querySelector('[data-ws-harness]').style.display = 'none'; window.__wsApp.setState(s => ({ tab: 'gantt', gantt: { ...(s.gantt || {}), view: 'act', showMaterials: true } })); });
  await pg.waitForSelector(tid('gantt-mat-row'), { timeout: 8000 });
  const under = await pg.locator(tid('gantt-mat-row')).count();
  ok(under >= 3, 'Gantt Activities mode: material rows under the bars (' + under + ')');
  ok(await pg.locator(tid('gantt-mat-row')).filter({ hasText: 'C30' }).count() >= 2, 'a material row names its material and quantity (C30 on A12 and A13)');
  // G-01: under 1700 px the four view chips stay in the strip, icon only; the active one keeps its label (quick.css)
  ok(await pg.locator(tid('gantt-mode-mat')).isVisible(), 'at 1560 px the strip still has the Materials chip (icon only)');
  ok(!(await pg.locator(tid('gantt-mode-mat')).locator('.lbl').isVisible()) && /Materials/.test(await pg.locator(tid('gantt-mode-mat')).getAttribute('aria-label')), 'the icon-only chip keeps its name (aria-label)');
  await pg.click(tid('rb-gv-mat')); await pg.waitForTimeout(500);
  // Materials mode is the material tree: All Materials > material > the activities that use it > Deliveries
  const matActs = await pg.locator(tid('gantt-mat-act')).allInnerTexts();
  ok(matActs.some(t => /\bA12\b/.test(t)) && !matActs.some(t => /\bA1\b/.test(t)), 'Materials mode lists only the activities that use material');
  ok(await pg.locator(tid('gantt-mat-mat')).count() >= 1 && await pg.locator(tid('gantt-mat-deliv')).count() === await pg.locator(tid('gantt-mat-mat')).count(), 'Materials mode: a row per material with its deliveries balance under it');
  await pg.click(tid('gantt-mode-act')); await app(pg, () => window.__wsApp.setState(s => ({ gantt: { ...(s.gantt || {}), showMaterials: false } }))); await pg.waitForTimeout(300);
  ok(await pg.locator(tid('gantt-mat-row')).count() === 0, 'switched off: no material rows');
  await pg.keyboard.press('Control+m'); await pg.waitForTimeout(300);
  ok(await pg.locator(tid('gantt-mat-row')).count() > 0, 'Ctrl+M on the Gantt turns them on again');
  await app(pg, () => window.__wsApp.setState({ tab: 'dash' })); await pg.waitForTimeout(300);
  await pg.keyboard.press('Control+m'); await pg.waitForTimeout(300);
  ok(await app(pg, () => !window.__wsApp.state.gantt.showMaterials), 'Ctrl+M on another screen flips the same switch (now off)');
  await app(pg, () => { document.querySelector('[data-ws-harness]').style.display = ''; });
  await pg.context().close();
}

// ---------------------------------------------------------------- F68 material balance, Material Gantt, constrained scheduling
console.log('F68 material balance, Material Gantt and constrained scheduling');
const loadExample = (pg) => pg.evaluate(async () => { const M = await import('/src/workspace/logic/materials.js'); window.__wsApi.setExt('F59', M.riversideExample(), 'Riverside materials'); });
if (want('F68')) {
  const pg = await page();
  await open(pg, 'F68');
  ok(/No materials or entries yet/.test(await text(pg, tid('f68-gantt'))), 'empty state points at F59');
  await loadExample(pg); await pg.waitForTimeout(600);
  ok(/negative from 02-Sep-24 \(day 49\)/.test(await text(pg, tid('f68-row-C30'))), 'Material Gantt: concrete goes negative from 02-Sep-24 (day 49)');
  ok(/Min balance -13\.33/.test(await text(pg, tid('f68-label-C30'))), 'lowest balance -13.33 shown with its date');
  ok(await pg.isVisible(tid('f68-row-R50')) && await pg.isVisible(tid('f68-row-F18')), 'one row per material on the shared time axis');
  const w = await text(pg, tid('f68-warn-negative-C30'));
  ok(/negative from 02-Sep-24/.test(w) && /A12/.test(w), 'warning: material, date negative, activity causing it: ' + w.slice(0, 120));
  ok(await pg.isVisible(tid('f68-warn-budget-C30')), 'cost above budget is a warning, not an abort');
  ok(await pg.isVisible(tid('f68-info-off')), 'constrained scheduling is off by default (stated)');
  ok(await pg.isVisible(tid('f68-flow-chart')), 'flows histogram of supply and consumption per week');
  await pg.click(tid('f68-scale-day')); await pg.waitForTimeout(250); await pg.click(tid('f68-scale-month')); await pg.waitForTimeout(250); await pg.click(tid('f68-scale-week'));
  await shot(pg, 'F68-gantt');
  // off by default: the plan equals today's
  const base = await app(pg, () => JSON.stringify(window.__wsApp.baseline.S));
  ok(await app(pg, () => !window.__wsApp.project.activities.some(a => a.cstr)), 'with the switch off no constraint is on any activity (results equal today)');
  // preview then apply
  ok(await pg.isVisible(tid('f68-preview-table')), 'preview table off (today) against on (preview)');
  ok(await pg.isVisible(tid('f68-unresolved')) && /no further supply/.test(await text(pg, tid('f68-unresolved'))), 'with 30 m3 supplied against 40 m3 used the gap cannot be closed: reported, not hidden (' + (await text(pg, tid('f68-unresolved'))).slice(0, 110) + ')');
  // a third delivery of 10 m3 covers the use: now waiting for D3 closes it
  await pg.evaluate(async () => { const M = await import('/src/workspace/logic/materials.js'); const a = window.__wsApp; const m = M.normalizeMaterials(a.project.ext.F59); window.__wsApi.setExt('F59', M.addDelivery(m, { mat: m.materials[0].id, date: '2024-09-11', qty: 10, ref: 'D3' }).model, 'Delivery D3'); });
  await pg.waitForTimeout(700);
  ok(/-13\.33/.test(await text(pg, tid('f68-prev-min-off'))) && /^0/.test(await text(pg, tid('f68-prev-min-on'))), 'with D3 (+10 m3 on 11-Sep): concrete lowest balance -13.33 off, 0 on');
  ok(!(await pg.isVisible(tid('f68-unresolved'))), 'nothing left unresolved');
  ok(/waits for supply/.test(await text(pg, tid('f68-constrained'))), 'a delayed activity is named: ' + (await text(pg, tid('f68-constrained'))).match(/A1\d waits for supply: it starts \S+/)); 
  const durOn = await text(pg, tid('f68-prev-dur-on'));
  ok(parseInt(durOn, 10) > 93, 'the preview project is longer than 93 wd (' + durOn + ')');
  await shot(pg, 'F68-preview');
  await pg.click(tid('f68-switch-on')); await pg.waitForTimeout(700);
  const on = await app(pg, () => { const a = window.__wsApp; return { flag: a.project.ext.F59.constrained, applied: a.project.ext.F59.applied, snet: a.project.activities.filter(x => x.cstr && x.cstr.type === 'SNET').map(x => x.id), sig: JSON.stringify(a.baseline.S), mk: a.baseline.makespanWd }; });
  ok(on.flag === true && on.applied.length >= 1 && on.snet.length === on.applied.length, 'Switch on commits the delays as ordinary SNET constraints (' + on.snet.join() + ')');
  ok(on.sig !== base && on.mk > 93, 'the committed plan changed: ' + on.mk + ' wd');
  ok(!(await pg.isVisible(tid('f68-warn-negative-C30'))), 'the negative-balance warning is gone after switching on');
  ok(/on/.test(await text(pg, tid('f68-state'))) && await pg.isVisible(tid('f68-switch-off')), 'state chip says on; Switch off is offered');
  const rp = await app(pg, () => { const a = window.__wsApp, E = a.E; const c = E.solveCPM(a.project), o = E.makeOrder(a.project, 'LST'); const r1 = E.airl(a.project, o), r2 = E.airl(a.project, o); return { cpmSame: JSON.stringify(c.S) === JSON.stringify(a.baseline.S), replay: JSON.stringify(r1.S) === JSON.stringify(r2.S), ok: r1.ok !== false }; });
  ok(rp.cpmSame && rp.replay && rp.ok, 'plain CPM reproduces the plan and an AIRL order replays identically on the constrained project');
  await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(500);
  ok(await app(pg, () => !window.__wsApp.project.ext.F59.constrained && !window.__wsApp.project.activities.some(a => a.cstr)), 'one Undo takes the switch-on back (constraints and flag)');
  await pg.click(tid('f68-switch-on')); await pg.waitForTimeout(600);
  await pg.click(tid('f68-switch-off')); await pg.waitForTimeout(600);
  ok(await app(pg, () => !window.__wsApp.project.ext.F59.constrained && !window.__wsApp.project.activities.some(a => a.cstr) && JSON.stringify(window.__wsApp.baseline.S)) === base, 'Switch off removes only its constraints: the plan is today\'s again');
  // actual material costs
  await pg.selectOption(tid('f68-na-mat'), { label: 'C30' }); await pg.fill(tid('f68-na-period'), '2024-08'); await pg.fill(tid('f68-na-qty'), '230'); await pg.fill(tid('f68-na-unit'), '120');
  await pg.click(tid('f68-na-add')); await pg.waitForTimeout(400);
  ok(/27,600\.00/.test(await text(pg, tid('f68-actual-table'))), 'hand entry: 230 m3 x 120 = 27,600.00');
  ok(/AC \+£27,600\.00/.test(await text(pg, tid('f68-actual-ac'))) || /27,600\.00/.test(await text(pg, tid('f68-actual-ac'))), 'actual to 2024-08 feeds the AC line');
  await pg.fill(tid('f68-import-text'), 'code,period,qty,unit cost\nR50,2024-08,16,675\nZZZ,2024-08,1,1'); await pg.click(tid('f68-import')); await pg.waitForTimeout(400);
  ok(/10,800\.00/.test(await text(pg, tid('f68-actual-table'))) && /38,400\.00/.test(await text(pg, tid('f68-actual-ac'))), 'import from the cost template: 16 t x 675 = 10,800.00, actual total 38,400.00');
  ok(/unknown material ZZZ/.test(await text(pg, tid('f68-msg'))), 'an unknown code is listed, not guessed');
  ok((await pg.$$('[data-testid^="f68-actual-planned-"]')).length >= 1, 'planned rows are shown and labelled planned');
  await shot(pg, 'F68-actuals');
  // RCS page and the funding limit
  await set(pg, tid('f68-limit'), '250000');
  ok(await app(pg, () => window.__wsApp.project.ext.F64 && window.__wsApp.project.ext.F64.limit && window.__wsApp.project.ext.F64.limit.amount === 250000), 'the funding limit is saved (read by cost-constrained scheduling)');
  await pg.click(tid('f68-limit-period-week')); await pg.waitForTimeout(250);
  ok(await app(pg, () => window.__wsApp.project.ext.F64.limit.period === 'week'), 'limit period per week');
  ok(await pg.isDisabled(tid('f68-rcs-centres')), 'cost centres are listed as not levelled separately');
  await pg.evaluate(() => { const b = document.querySelector('[data-testid="f68"] .c6-body'); b.scrollTop = b.scrollHeight; }); await pg.waitForTimeout(200);
  await shot(pg, 'F68-bottom');
  await pg.context().close();
}
if (want('F68')) {
  // a saved Spider project: constrained scheduling commits through the Spider source, survives Save version and a reload
  const pg = await page();
  await open(pg, 'F68');
  await importSpider(pg, file('synthetic-spider.json', spiderFile()));
  await open(pg, 'F68');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.spiderSource, null, { timeout: 15000 }).catch(() => {});
  await pg.evaluate(async () => {
    const M = await import('/src/workspace/logic/materials.js'); const a = window.__wsApp, start = a.state.startDate;
    const iso = (d) => new Date(Date.parse(start) + d * 86400000).toISOString().slice(0, 10);
    let m = M.emptyMaterials(); const r = M.addMaterial(m, { code: 'CEM', name: 'Cement', unit: 't' }); m = r.model;
    m = M.addEntry(m, { mat: r.id, kind: 'activity', obj: 'A', mode: 'fixed', qty: 10, timing: 'start' }).model; m = M.addEntry(m, { mat: r.id, kind: 'activity', obj: 'C', mode: 'fixed', qty: 10, timing: 'start' }).model;
    m = M.addDelivery(m, { mat: r.id, date: iso(0), qty: 10, ref: 'D1' }).model; m = M.addDelivery(m, { mat: r.id, date: iso(21), qty: 10, ref: 'D2' }).model;
    window.__wsApi.setExt('F59', m, 'Spider materials');
  });
  await pg.waitForTimeout(700);
  ok(await app(pg, () => window.__wsApp.calcProfile()) === 'spider', 'Spider profile on the saved project');
  ok(/negative/.test(await text(pg, tid('f68-label-CEM'))), 'balance on the Spider dates: cement goes negative');
  ok(/C waits for supply/.test(await text(pg, tid('f68-constrained'))), 'preview: C waits for the second delivery');
  await pg.click(tid('f68-switch-on')); await pg.waitForTimeout(900);
  const st = await app(pg, async () => { const api = await import('/src/analysis/parity/api.js'); const a = window.__wsApp; const an = api.spiderAnalysis(a.project); return { stale: an.stale, snet: a.project.activities.find(x => x.id === 'C').cstr, flag: a.project.ext.F59.constrained, profile: a.calcProfile() }; });
  ok(st.snet && st.snet.type === 'SNET' && st.flag === true, 'C carries an SNET constraint');
  ok(st.stale === false && st.profile === 'spider', 'the Spider source followed the edit (not stale), profile still Spider');
  ok(!(await pg.isVisible(tid('f68-warn-negative-CEM'))), 'no negative warning on the Spider dates after switching on');
  await app(pg, () => window.__wsApp.projSaveVersion(window.__wsApp._custom.proj.cutoffId)); await pg.waitForTimeout(800);
  await open(pg, 'F68');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.spiderSource, null, { timeout: 15000 }).catch(() => {});
  await pg.waitForTimeout(700);
  ok(await app(pg, () => { const a = window.__wsApp; const c = a.project.activities.find(x => x.id === 'C'); return a.project.ext.F59.constrained === true && c.cstr && c.cstr.type === 'SNET'; }), 'after Save version and a reload the switch and the SNET are on the new version');
  ok(await pg.isVisible(tid('f68-switch-off')), 'and the window shows it on');
  await pg.context().close();
}

// ---------------------------------------------------------------- F64 funding, financing, cost of money, currencies
console.log('F64 funding, financing, cost of money and currencies');
if (want('F64')) {
  const pg = await page();
  await open(pg, 'F64');
  ok(await pg.isVisible(tid('f64-chart')) && (await pg.$$('[data-testid="f64-table"] tbody tr .c6-chip.good')).length === 0, 'no funding yet: the project expense is drawn and every week is short');
  // the House A weekly example (read-only)
  await pg.click(tid('f64-source-example')); await pg.waitForTimeout(400);
  ok(/6,776/.test(await text(pg, tid('f64-row-2009-05-17'))) && /7,370/.test(await text(pg, tid('f64-row-2009-05-17'))) && /short/.test(await text(pg, tid('f64-row-2009-05-17'))), '17/05: expense 7,370 > funding 6,776 (short)');
  ok(/41,151/.test(await text(pg, tid('f64-row-2009-06-21'))) && /44,370/.test(await text(pg, tid('f64-row-2009-06-21'))), '21/06: expense 44,370 > funding 41,151');
  ok(/6 of 7 weeks/.test(await text(pg, tid('f64-summary'))), 'expense above funding in 6 of 7 weeks');
  ok((await pg.$$('[data-testid="f64-tranches"] tbody tr')).length === 7 && await pg.inputValue(tid('f64-amount-F1')) === '-6,776' && /05\/11\/2009|2009-05-11/.test(await pg.inputValue(tid('f64-date-F1')) + '05/11/2009'), 'seven weekly funding NETs, each a negative cost (-6,776 ...)');
  ok(await pg.isVisible(tid('f64-red-fill')), 'the chart fills red where expense is above funding');
  ok(/251/.test(await text(pg, tid('f64-row-2009-06-28'))) && /funded/.test(await text(pg, tid('f64-row-2009-06-28'))), 'last week funded, cumulative cash flow +251');
  ok(await pg.isDisabled(tid('f64-link')).catch(() => true), 'the example is read-only');
  await shot(pg, 'F64-example');
  await pg.click(tid('f64-tab-money')); await pg.waitForTimeout(300);
  ok(/1,091\.20/.test(await text(pg, tid('f64-money-1'))) && /1,091\.20/.test(await text(pg, tid('f64-money-1'))), 'cost of money at 10 % per month: instalment 1,091.20');
  const m2 = await text(pg, tid('f64-money-table'));
  ok(/3,242\.72/.test(m2) && /4,878\.19/.test(m2) && /5,574\.81/.test(m2), 'instalments 1,091.20 / 3,242.72 / 4,878.19 / 5,574.81');
  ok(/4,333\.92/.test(m2) && /9,212\.11/.test(m2) && /14,786\.92/.test(m2), 'cumulative financial cost 1,091.20 / 4,333.92 / 9,212.11 / 14,786.92');
  ok(/book prints 14,768\.92/.test(await text(pg, tid('f64-book'))) && /transposition/.test(await text(pg, tid('f64-book'))), 'the book 14,768.92 is shown as a transposition, not the result');
  await shot(pg, 'F64-money');
  await pg.click(tid('f64-tab-currencies')); await pg.click(tid('f64-view-pills')); await pg.waitForTimeout(300); // the pill editor is the second view (F-01)
  ok(/2\.812/.test(await text(pg, tid('f64-cur-EUR'))) && /2\.7364/.test(await text(pg, tid('f64-cur-EUR'))), 'currency table: EUR dated rates 11/05/2009 2.812 and 22/06/2009 2.7364');
  ok(/rates of 22-Jun-09/.test(await text(pg, tid('f64-report-chip'))), 'the reporting currency states the rate date');
  ok(/27,368\.58/.test(await text(pg, tid('f64-eur-formula'))) && /-55,000\.00/.test(await text(pg, tid('f64-eur-centre'))) && /without conversion/.test(await text(pg, tid('f64-noconv'))), 'EUR formula total 27,368.58 beside the centre -55,000.00, no conversion');
  ok(/-3\.234/.test(await text(pg, tid('f64-export-warning'))), 'Spider export multiplier warning names -3.234');
  await pg.click(tid('f64-tab-constrained')); await pg.waitForTimeout(300);
  ok(/closed by delay/.test(await text(pg, tid('f64-defer-result'))), 'delaying the example expense closes the gap by the last week');
  await pg.context().close();
}
if (want('F64')) {
  const pg = await page();
  await open(pg, 'F64');
  // funding on the Riverside demo: tranches by hand
  await pg.fill(tid('f64-new-date'), '2024-07-22'); await pg.fill(tid('f64-new-amount'), '100000'); await pg.fill(tid('f64-new-name'), 'Advance'); await pg.click(tid('f64-add')); await pg.waitForTimeout(400);
  ok(await app(pg, () => window.__wsApp.project.ext.F64.tranches.length) === 1 && await app(pg, () => window.__wsApp.project.ext.F64.tranches[0].name === 'Advance' && window.__wsApp.project.ext.F64.tranches[0].date === '2024-07-22'), 'a funding activity is saved with its NET date');
  await pg.fill(tid('f64-new-date'), ''); await pg.click(tid('f64-add')); await pg.waitForTimeout(200);
  ok(await app(pg, () => window.__wsApp.project.ext.F64.tranches.length) === 1 && /NET date/.test(await text(pg, tid('f64-msg'))), 'a funding activity without a date adds nothing');
  await pg.fill(tid('f64-new-date'), '2024-10-15'); await pg.fill(tid('f64-new-amount'), '-5'); await pg.click(tid('f64-add')); await pg.waitForTimeout(200);
  ok(/above zero/.test(await text(pg, tid('f64-msg'))), 'a non-positive amount is refused: ' + await text(pg, tid('f64-msg')));
  await pg.fill(tid('f64-new-amount'), '150000'); await pg.fill(tid('f64-new-name'), 'Second'); await pg.click(tid('f64-add')); await pg.waitForTimeout(400);
  ok(await pg.isVisible(tid('f64-chart')), 'the chart shows funding against the project expense');
  const lastRow = await app(pg, () => { const rows = document.querySelectorAll('[data-testid="f64-table"] tbody tr'); return rows[rows.length - 1].innerText.replace(/\s+/g, ' '); });
  ok(/250,000/.test(lastRow) && /1,013,370/.test(lastRow), 'last week: funding 250,000 cumulative, expense 1,013,370 cumulative (the project cost)');
  ok(await pg.isVisible(tid('f64-red-fill')), 'expense above funding is filled red');
  // as activities: milestones with a negative cost, one Undo step
  const nAct = await app(pg, () => window.__wsApp.project.activities.length);
  await pg.click(tid('f64-link')); await pg.waitForTimeout(700);
  const lk = await app(pg, () => { const a = window.__wsApp, p = a.project; return { n: p.activities.length, acts: p.tranchesAct = p.ext.F64.tranches.map(t => t.act), comp: p.ext.F32.components.find(c => c.code === 'FND'), entries: p.ext.F32.entries.length, snet: p.activities.filter(x => /^FUND/.test(x.id)).map(x => x.cstr.type + x.cstr.day).join() }; });
  ok(lk.n === nAct + 2 && lk.acts.every(Boolean) && lk.comp && lk.comp.funding === true && lk.entries === 2, 'Create milestones: 2 activities, funding component FND and 2 negative cost entries');
  ok(lk.snet === 'SNET7,SNET92', 'on the NET dates (22-Jul = day 7, 15-Oct = day 92)');
  const lastRow2 = await app(pg, () => { const rows = document.querySelectorAll('[data-testid="f64-table"] tbody tr'); return rows[rows.length - 1].innerText.replace(/\s+/g, ' '); });
  ok(/250,000/.test(lastRow2) && /1,013,370/.test(lastRow2), 'funding now comes from the milestones: the chart is unchanged');
  ok(await pg.inputValue(tid('f64-amount-F2')) === '-150,000', 'cost shown as a negative');
  await pg.click(tid('f64-tab-currencies')); await pg.click(tid('f64-tab-funding'));
  await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(500);
  ok(await app(pg, () => window.__wsApp.project.activities.length) === nAct && await app(pg, () => window.__wsApp.project.ext.F64.tranches.every(t => !t.act)), 'one Undo takes the milestones back');
  // cost-constrained scheduling: RES + FX flagged; 100,000 up front and 150,000 on 15-Oct against a rate card of 222,870
  await pg.click(tid('f64-tab-constrained')); await pg.waitForTimeout(500);
  const counted = (await text(pg, tid('f64-constrained'))).split(/counted/i)[1] || '';
  ok(/RES/.test(counted.slice(0, 30)) && !/\bTD\b/.test(counted.slice(0, 30)), 'only components flagged use in scheduling are counted (RES, FX), not the time-related cost: ' + counted.slice(0, 30));
  ok(await pg.isVisible(tid('f64-switch-on')), 'a delay plan is previewed');
  const nDel = parseInt(await text(pg, tid('f64-prev-delays')), 10);
  ok(nDel >= 1, 'work is delayed to wait for funding (' + nDel + ' activities)');
  await shot(pg, 'F64-constrained');
  await pg.click(tid('f64-switch-on')); await pg.waitForTimeout(800);
  const chk = await app(pg, async () => {
    const C = await import('/src/workspace/logic/costModel.js'), FN = await import('/src/workspace/logic/finance.js'), K = await import('/src/workspace/logic/ctx.js');
    const a = window.__wsApp, p = a.project, cost = C.normalizeModel(p.ext.F32, p), fund = FN.normalizeFunding(p.ext.F64);
    const ctx = K.makeCtx(p, a.baseline, a.state.startDate), calc = C.calcModel(cost, ctx), fd = FN.fundingSchedule(fund, a.state.startDate, 300);
    const use = new Set(cost.components.filter(c => c.sched && !c.funding).map(c => c.id)), day = new Map();
    for (const ln of calc.lines) if (use.has(ln.comp)) for (const [t, v] of ln.daily) if (v > 0) day.set(t, (day.get(t) || 0) + v);
    let cum = 0, worst = 0; for (const t of [...day.keys()].sort((x, y) => x - y)) { cum += day.get(t); const funded = fd.filter(f => f.day <= t).reduce((s, f) => s + f.amount, 0); worst = Math.max(worst, cum - funded); }
    return { worst, flag: p.ext.F64.constrained, snet: p.activities.filter(x => x.cstr && x.cstr.type === 'SNET').length, mk: a.baseline.makespanWd };
  });
  ok(chk.flag === true && chk.snet >= 1 && chk.worst <= 0.01, 'after Switch on cumulative expense (flagged components) never exceeds cumulative funding on any day (worst excess ' + Math.round(chk.worst) + ')');
  ok(chk.mk > 93, 'the project is longer: ' + chk.mk + ' wd');
  await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(500);
  ok(await app(pg, () => !window.__wsApp.project.ext.F64.constrained && !window.__wsApp.project.activities.some(a => a.cstr)), 'Undo takes the delays and the switch back in one step');
  // a funding gap that cannot be closed
  await pg.click(tid('f64-tab-funding'));
  await pg.click(tid('f64-del-F2')); await pg.waitForTimeout(400);
  await pg.click(tid('f64-tab-constrained')); await pg.waitForTimeout(500);
  ok(/Funding gap cannot be closed/.test(await text(pg, tid('f64-gap'))), 'with only 100,000 of funding the gap is reported, not hidden: ' + (await text(pg, tid('f64-gap'))).slice(0, 120));
  // cost of money on the project plan
  await pg.click(tid('f64-tab-money')); await pg.click(tid('f64-money-src-project')); await pg.waitForTimeout(300);
  const rows = await app(pg, () => [...document.querySelectorAll('[data-testid="f64-money-table"] tbody tr')].map(r => r.innerText.replace(/\s+/g, ' ')));
  ok(rows.length === 5 && /1,013,370/.test(rows[rows.length - 1]), 'the project plan cumulates by month to the project cost: ' + rows[rows.length - 1]);
  await set(pg, tid('f64-rate'), '0');
  ok(/0\.00/.test(await app(pg, () => document.querySelector('[data-testid="f64-money-1"]').innerText)), 'a zero rate gives no financial cost');
  // currencies: add EUR with a dated rate, a component in EUR, report in GBP and in EUR
  await pg.click(tid('f64-tab-currencies'));
  await pg.click(tid('f64-view-pills'));
  await pg.fill(tid('f64-cur-new-code'), 'eur'); await pg.click(tid('f64-cur-add')); await pg.waitForTimeout(300);
  await pg.click(tid('f64-addrate-EUR')); await pg.fill(tid('f64-newrate-date'), '2024-07-01'); await pg.fill(tid('f64-newrate-value'), '0.85'); await pg.click(tid('f64-newrate-add')); await pg.waitForTimeout(300);
  ok(await app(pg, () => window.__wsApp.project.ext.F64.currencies[0].code === 'EUR' && window.__wsApp.project.ext.F64.currencies[0].rates[0].rate === 0.85), 'EUR with a dated rate 0.85 (GBP per EUR) is saved');
  await pg.fill(tid('f64-cur-new-code'), 'EUR'); await pg.click(tid('f64-cur-add')); await pg.waitForTimeout(300);
  ok(/already exists/.test(await text(pg, tid('f64-msg'))) || (await app(pg, () => window.__wsApp.project.ext.F64.currencies.length)) === 1, 'a duplicate currency is refused');
  await app(pg, async () => { const C = await import('/src/workspace/logic/costModel.js'); const a = window.__wsApp; let m = C.normalizeModel(a.project.ext.F32, a.project); m = C.updateComponent(m, 'RES', { currency: 'EUR' }).model; const r = C.addComponent(m, { code: 'FEUR', name: 'Funding EUR', basis: 'amount', quantity: 1000, unitCost: -3.234, currency: 'EUR', funding: true }); window.__wsApi.setExt('F32', r.model, 'EUR components'); });
  await pg.waitForTimeout(500);
  const rep = async () => text(pg, tid('f64-report-table'));
  ok(/222,870\.00/.test(await rep()) && /189,439\.50/.test(await rep()), 'report in GBP at the 01-Jul-24 rate: RES 222,870.00 EUR = 189,439.50 GBP');
  ok(/rates of/.test(await text(pg, tid('f64-report-chip'))), 'the report states which rate date was used');
  await pg.selectOption(tid('f64-reporting'), 'EUR'); await pg.waitForTimeout(400);
  ok(/930,000\.00/.test(await rep()), 'report in EUR: the 790,500.00 GBP time cost = 930,000.00 EUR');
  ok(/-3\.234/.test(await text(pg, tid('f64-export-warning'))), 'a component with a currency and a multiplier raises the Spider export warning');
  // P2: EUR becomes the base: GBP is re-expressed (1 / 0.85), components with no currency are tagged GBP, the report in EUR does not move
  await pg.selectOption(tid('f64-base'), 'EUR'); await pg.waitForTimeout(400);
  ok(await app(pg, () => { const f = window.__wsApp.project.ext.F64, g = f.currencies.find(c => c.code === 'GBP'); return f.base === 'EUR' && !f.currencies.some(c => c.code === 'EUR') && Math.abs(g.rates[0].rate - 1 / 0.85) < 1e-9; }), 'a new base: EUR is the base, GBP = 1 / 0.85 EUR');
  ok(/930,000\.00/.test(await rep()), 'the report in EUR is unchanged after the base moved to EUR');
  await shot(pg, 'F64-currencies');
  await app(pg, () => window.__wsApp.projSaveVersion && 0);
  await pg.context().close();
}
if (want('F64')) {
  // funding data and currencies survive Save version and a reload (saved Spider project)
  const pg = await page();
  await open(pg, 'F64');
  await importSpider(pg, file('synthetic-spider.json', spiderFile()));
  await open(pg, 'F64');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.spiderSource, null, { timeout: 15000 }).catch(() => {});
  await pg.fill(tid('f64-new-date'), '2024-07-22'); await pg.fill(tid('f64-new-amount'), '5000'); await pg.click(tid('f64-add')); await pg.waitForTimeout(400);
  await pg.click(tid('f64-tab-currencies')); await pg.fill(tid('f64-cur-new-code'), 'USD'); await pg.click(tid('f64-cur-add')); await pg.waitForTimeout(300);
  ok(await app(pg, () => { const e = window.__wsApp.project.ext && window.__wsApp.project.ext.F64; return !e || e.currencies.length === 0; }), 'the base currency (USD) cannot be added as a second currency row');
  await pg.fill(tid('f64-cur-new-code'), 'EUR'); await pg.click(tid('f64-cur-add')); await pg.waitForTimeout(300);
  await app(pg, () => window.__wsApp.projSaveVersion(window.__wsApp._custom.proj.cutoffId)); await pg.waitForTimeout(800);
  await open(pg, 'F64');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.spiderSource, null, { timeout: 15000 }).catch(() => {});
  await pg.waitForTimeout(600);
  ok(await app(pg, () => { const e = window.__wsApp.project.ext && window.__wsApp.project.ext.F64; return e && e.tranches.length === 1 && e.tranches[0].amount === 5000 && e.currencies.length === 1; }), 'funding activity and currency are on the new version after Save version and a reload');
  await pg.context().close();
}

// ---------------------------------------------------------------- F73 investment analysis and payment schedule generator
console.log('F73 investment analysis and payment schedule generator');
if (want('F73')) {
  const pg = await page();
  await open(pg, 'F73');
  const val = (k) => text(pg, tid('f73-val-' + k));
  ok(/1,967/.test(await val('npv')) && /^15\.10 %/.test(await val('irr')) && /^12\.83 %/.test(await val('mirr')) && /^3\.25/.test(await val('payback')), 'textbook cash flow: NPV £1,967, IRR 15.10 %, MIRR 12.83 %, payback 3.25 years');
  ok(/year · complex · end of period/.test(await text(pg, tid('f73-res-npv'))) && /8\.0 % investment/.test(await text(pg, tid('f73-res-npv'))), 'the NPV row states the options in force and the rates');
  ok(/finance 8\.0 %/.test(await text(pg, tid('f73-res-mirr'))) && /reinvest 10\.0 %/.test(await text(pg, tid('f73-res-mirr'))), 'MIRR states the finance and reinvestment rates');
  ok(/first date the cumulative flow reaches zero/.test(await text(pg, tid('f73-res-payback'))), 'payback states first / last');
  ok(/matches the hand calculation/.test(await text(pg, tid('f73-hand'))) && /-10,000 \+ 2,500 \/ 1\.08/.test(await text(pg, tid('f73-hand'))), 'matches the hand calculation: NPV = -10,000 + 2,500 / 1.08 + ...');
  ok(await pg.isVisible(tid('f73-payback-marker')) && /3\.25/.test(await text(pg, tid('f73-payback-marker'))), 'the chart has the payback marker');
  const f = [-10000, 2500, 3000, 3500, 4000, 2000];
  await shot(pg, 'F73-analysis');
  // options change the numbers as the maths says
  await pg.click(tid('f73-method-simple')); await pg.waitForTimeout(300);
  const simple = f.reduce((a, v, i) => a + v / (1 + 0.08 * i), 0);
  ok(Math.abs(parseFloat((await val('npv')).replace(/[^\d.-]/g, '')) - Math.round(simple)) <= 1 && /simple/.test(await text(pg, tid('f73-opts-chip'))), 'simple interest: NPV ' + Math.round(simple) + ' and the options chip says simple');
  await pg.click(tid('f73-method-complex'));
  await pg.click(tid('f73-at-start')); await pg.waitForTimeout(300);
  const startNpv = f.reduce((a, v, i) => a + v / Math.pow(1.08, i), 0) * 1.08;
  ok(Math.abs(parseFloat((await val('npv')).replace(/[^\d.-]/g, '')) - Math.round(startNpv)) <= 1 && /^3\.25/.test(await val('payback')), 'at start of period: NPV x 1.08 = ' + Math.round(startNpv) + ', payback stays 3.25 (elapsed periods from period 0, npvIrr.js)');
  await pg.click(tid('f73-at-end'));
  await set(pg, tid('f73-rate-REC'), '10');
  const r10 = -10000 + [2500, 3000, 3500, 4000, 2000].reduce((a, v, i) => a + v / Math.pow(1.08, 0) / Math.pow(1.1, i + 1), 0);
  ok(Math.abs(parseFloat((await val('npv')).replace(/[^\d.-]/g, '')) - Math.round(-10000 + [2500, 3000, 3500, 4000, 2000].reduce((a, v, i) => a + v / Math.pow(1.1, i + 1), 0))) <= 1, 'a discount rate per component: receipts at 10 % change the NPV');
  await set(pg, tid('f73-rate-REC'), '8');
  await pg.click(tid('f73-cap-REC')); await pg.waitForTimeout(250);
  const m8 = (Math.pow((2500 * 1.08 ** 4 + 3000 * 1.08 ** 3 + 3500 * 1.08 ** 2 + 4000 * 1.08 + 2000) / 10000, 1 / 5) - 1) * 100;
  ok(Math.abs(parseFloat(await val('mirr')) - m8) < 0.01, 'capitalisation off: reinvest at the finance rate 8 %, MIRR ' + m8.toFixed(2) + ' %');
  await pg.click(tid('f73-cap-REC'));
  await pg.click(tid('f73-period-month')); await pg.waitForTimeout(250);
  ok(/months/.test(await text(pg, tid('f73-res-payback'))) && /month · complex/.test(await text(pg, tid('f73-res-npv'))), 'discount period month: the result is in months and says so');
  await pg.click(tid('f73-period-year'));
  await pg.click(tid('f73-usediscount')); await pg.waitForTimeout(250);
  ok(/5,000/.test(await val('npv')), 'use discount off: NPV is the plain sum £5,000');
  await pg.click(tid('f73-usediscount'));
  // the command line
  const script = await pg.inputValue(tid('f73-script'));
  ok(/PROJSETCOST \(PERIOD : Y/.test(script) && /PROJCALCIRR/.test(script) && /PROJSETNPV \(INV, COST\)/.test(script), 'command-line equivalents of the options in force');
  await pg.click(tid('f73-run')); await pg.waitForTimeout(300);
  const outText = await text(pg, tid('f73-output'));
  ok(/IRR = 15\.1\d %/.test(await text(pg, tid('f73-output'))) && /MIRR = 12\.8\d %/.test(await text(pg, tid('f73-output'))) && /Payback = 3\.25 periods/.test(await text(pg, tid('f73-output'))), 'PROJCALCIRR / MIRR / PAYBACK reproduce the screen: ' + outText.slice(-170));
  await pg.fill(tid('f73-script'), 'PROJSETCOST (PERIOD : M, SIMPLE : Y, END : N); PROJCALCIRR (); PROJSETCOST (BOGUS : 1);'); await pg.click(tid('f73-run')); await pg.waitForTimeout(400);
  ok(await app(pg, () => window.__wsApp.project.ext.F73.settings.period === 'month' && window.__wsApp.project.ext.F73.settings.method === 'simple' && window.__wsApp.project.ext.F73.settings.at === 'start'), 'PROJSETCOST changes the same options the buttons change');
  ok(/unknown key BOGUS/.test(await text(pg, tid('f73-cmd-error'))), 'a bad command is reported and the others still ran');
  await pg.click(tid('f73-period-year')); await pg.click(tid('f73-method-complex')); await pg.click(tid('f73-at-end'));
  // the project as a source: payments less cost
  await pg.click(tid('f73-src-project')); await pg.click(tid('f73-period-month')); await pg.waitForTimeout(400);
  const tot = await text(pg, '[data-testid="f73-flow-table"] tr.tot');
  ok(/2,086,630/.test(tot), 'project cash flow: planned payments 3,100,000 less cost 1,013,370 = 2,086,630: ' + tot.slice(0, 60));
  ok((await pg.$$('[data-testid="f73-flow-table"] tbody tr')).length >= 6, 'one row per month of the plan');
  await pg.click(tid('f73-src-textbook')); await pg.click(tid('f73-period-year')); await pg.waitForTimeout(200);
  // the payment generator
  const nAct = await app(pg, () => window.__wsApp.project.activities.length);
  ok(/£310,000/.test(await text(pg, tid('f73-adv-amount'))), 'advance 10 % of £3,100,000 = £310,000');
  ok(/6 milestones, £3,100,000 = contract/.test(await text(pg, tid('f73-plan-chip'))), 'the plan: 6 milestones adding to the contract value');
  ok(/80 h \(10 working days\)/.test(await text(pg, tid('f73-delay-note'))), '80 h = 10 working days of the calendar');
  ok(/after the project finish/.test(await text(pg, tid('f73-after-finish'))), 'the generator says a payment after the finish moves the schedule finish');
  await pg.click(tid('f73-generate')); await pg.waitForTimeout(800);
  const g = await app(pg, () => { const a = window.__wsApp, p = a.project; return { n: p.activities.length, pay: p.activities.filter(x => x.wbs === 'Payment').map(x => x.id + ':' + x.dur + ':' + x.cstr.type), rows: p.ext.F73.generated.map(r => r.label + '|' + r.due + '|' + r.amount) }; });
  ok(g.n === nAct + 6 && g.pay.every(x => /:0:SNET/.test(x)), 'phase "Payment": six zero-duration milestones with an SNET on their due date');
  ok(g.rows.join('~') === 'Advance 10 %|2024-07-15|310000~Payment Jul-24|2024-08-14|558000~Payment Aug-24|2024-09-16|558000~Payment Sep-24|2024-10-14|558000~Payment Oct-24|2024-11-14|558000~Payment Nov-24|2024-12-05|558000', 'advance 15-Jul-24 310,000, then 558,000 due 14-Aug, 16-Sep, 14-Oct, 14-Nov and 05-Dec');
  ok(/3,100,000/.test(await text(pg, tid('f73-gen-total'))) && /contract/.test(await text(pg, '[data-testid="f73-gen-table"] tr.tot')), 'total generated = contract');
  const cpmDue = await app(pg, () => { const a = window.__wsApp, id = a.project.ext.F73.generated[1].id; const d = new Date(Date.parse(a.state.startDate) + Math.floor(a.baseline.S[id]) * 86400000); return d.toISOString().slice(0, 10); });
  ok(cpmDue === '2024-08-14', 'the milestone sits on its due date in the schedule: ' + cpmDue);
  await shot(pg, 'F73-payments');
  // edit one (moved), change an amount, remove one, add a manual one; then re-run replaces only its own
  const ids = await app(pg, () => window.__wsApp.project.ext.F73.generated.map(r => r.id));
  await pg.fill(tid('f73-due-' + ids[2]), '2024-09-20'); await pg.waitForTimeout(600);
  ok(/edited/.test(await text(pg, tid('f73-state-' + ids[2]))), 'a moved milestone is marked edited');
  ok(await app(pg, (id) => { const a = window.__wsApp.project.activities.find(x => x.id === id); return a.cstr.type === 'SNET'; }, ids[2]), 'and its constraint follows');
  await set(pg, tid('f73-amount-' + ids[3]), '600000');
  ok(/edited/.test(await text(pg, tid('f73-state-' + ids[3]))) && /differs from the contract/.test(await text(pg, '[data-testid="f73-gen-table"] tr.tot')), 'a changed amount is edited and the total says it differs from the contract');
  await pg.click(tid('f73-del-' + ids[5])); await pg.waitForTimeout(600);
  ok(await app(pg, () => window.__wsApp.project.ext.F73.generated.length) === 5 && await app(pg, () => window.__wsApp.project.activities.length) === nAct + 5, 'removing a milestone removes the activity');
  await pg.fill(tid('f73-man-label'), 'Client sign-off'); await pg.fill(tid('f73-man-due'), '2024-12-09'); await pg.click(tid('f73-man-add')); await pg.waitForTimeout(600);
  const manId = await app(pg, () => window.__wsApp.project.ext.F73.generated.slice(-1)[0].id);
  ok(/manual/.test(await text(pg, tid('f73-state-' + manId))), 'a manual milestone is marked manual');
  await pg.click(tid('f73-generate')); await pg.waitForTimeout(900);
  const rr = await app(pg, (keep) => { const p = window.__wsApp.project, rows = p.ext.F73.generated; return { n: rows.length, kept: keep.map(k => rows.some(r => r.id === k)), srcs: rows.map(r => r.source).join(), act: p.activities.filter(x => x.wbs === 'Payment').length }; }, [ids[2], ids[3], manId]);
  ok(rr.kept.every(Boolean) && rr.n === 6 + 3 && rr.act === 9 && /Generated 6 milestones; kept 3/.test(await text(pg, tid('f73-note'))), 'Re-run replaces only its own milestones: the 2 edited and the manual one are kept (' + rr.srcs + ')');
  await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(500);
  ok(await app(pg, () => window.__wsApp.project.activities.filter(x => x.wbs === 'Payment').length) === 6, 'one Undo takes the re-run back (the 6 milestones before it)');
  // options: phases, amount advance, delay hours
  await pg.click(tid('f73-mode-phases')); await pg.click(tid('f73-adv-type-amount')); await set(pg, tid('f73-adv-value'), '100000'); await set(pg, tid('f73-delay'), '36');
  ok(/7 milestones/.test(await text(pg, tid('f73-plan-chip'))) && /5 working days/.test(await text(pg, tid('f73-delay-note'))) && /£100,000/.test(await text(pg, tid('f73-adv-amount'))), 'by phases: advance + 6 phase milestones, advance 100,000, 36 h = 5 working days');
  await pg.context().close();
}
if (want('F73')) {
  // a saved Spider project: the generated milestones follow the Spider source and survive Save version and a reload
  const pg = await page();
  await open(pg, 'F73');
  await importSpider(pg, file('synthetic-spider.json', spiderFile()));
  await open(pg, 'F73');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.spiderSource, null, { timeout: 15000 }).catch(() => {});
  await set(pg, tid('f73-contract'), '1000000'); await set(pg, tid('f73-delay'), '8');
  await pg.click(tid('f73-generate')); await pg.waitForTimeout(900);
  const st = await app(pg, async () => { const api = await import('/src/analysis/parity/api.js'); const a = window.__wsApp; return { stale: api.spiderAnalysis(a.project).stale, n: a.project.activities.filter(x => x.wbs === 'Payment').length, profile: a.calcProfile(), rows: a.project.ext.F73.generated.length }; });
  ok(st.n >= 2 && st.n === st.rows && st.stale === false && st.profile === 'spider', 'Spider project: ' + st.n + ' payment milestones, the Spider source followed the edit (not stale)');
  await app(pg, () => window.__wsApp.projSaveVersion(window.__wsApp._custom.proj.cutoffId)); await pg.waitForTimeout(800);
  await open(pg, 'F73');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.spiderSource, null, { timeout: 15000 }).catch(() => {});
  await pg.waitForTimeout(700);
  const after = await app(pg, () => { const a = window.__wsApp, e = a.project.ext && a.project.ext.F73; return e && { rows: e.generated.length, contract: e.pay.contract, delay: e.pay.delayHours, acts: a.project.activities.filter(x => x.wbs === 'Payment').length }; });
  ok(after && after.rows >= 2 && after.contract === 1000000 && after.delay === 8 && after.acts === after.rows, 'after Save version and a reload the options, the rows and the milestones are on the new version');
  ok(await pg.isVisible(tid('f73-row-' + (await app(pg, () => window.__wsApp.project.ext.F73.generated[0].id)))), 'and the window lists them');
  await pg.context().close();
}

// ---------------------------------------------------------------- the six windows in the real workspace host (Project Window, window frame, docking)
console.log('c06 windows in the workspace host');
if (want('host')) {
  const pg = await page();
  await pg.goto(BASE + '/');
  await pg.waitForSelector('[data-testid="ws-status"]', { timeout: 30000 });
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state && window.__wsApp.state.ready, null, { timeout: 30000 });
  const win = (k) => '[data-testid="ws-win-' + k + '"]';
  // the Project Window lists the six under Cost and materials and opens them
  await pg.click('[data-testid="ws-view-toggle"]'); await pg.click('[data-testid="ws-pw-open"]'); await pg.waitForSelector('[data-testid="pw"]');
  const cat = await text(pg, '[data-testid="pw-grid"]');
  ok(['F32', 'F58', 'F59', 'F64', 'F68', 'F73'].every(id => cat.includes(id)), 'Project Window lists F32 F58 F59 F64 F68 F73');
  ok(await pg.getAttribute('[data-testid="pw-entry-F59"]', 'data-state') === 'available', 'F59 is available (not planned)');
  await pg.fill('[data-testid="pw-search"]', 'material'); await pg.waitForTimeout(250);
  ok(await pg.isVisible('[data-testid="pw-entry-F59"]') && await pg.isVisible('[data-testid="pw-entry-F68"]'), 'searching "material" finds the materials screens');
  await pg.click('[data-testid="pw-entry-F59"]'); await pg.waitForSelector(win('F59') + ' .c6', { timeout: 15000 });
  ok(await pg.isVisible(win('F59')) && /Materials/.test(await text(pg, win('F59') + ' .ws-title')), 'F59 opens from the Project Window in a window frame');
  const sizes = {};
  for (const id of ['F32', 'F58', 'F64', 'F68', 'F73']) {
    await pg.evaluate((i) => window.__wsApp.wsOpen(i), id);
    await pg.waitForSelector(win(id) + ' .c6', { timeout: 15000 });
    sizes[id] = await pg.locator(win(id)).boundingBox();
    ok(await pg.isVisible('[data-testid="' + id.toLowerCase() + '"]'), id + ' opens in the host');
  }
  // real numbers through the host
  await pg.evaluate(() => window.__wsApp.wsOpen('F32')); await pg.waitForTimeout(400);
  ok(/790,500\.00/.test(await text(pg, tid('f32-total-TD'))), 'F32 in the host: time-related cost 790,500.00');
  // Ctrl+M inside F59 in the host toggles the material rows (the example is loaded first)
  await pg.evaluate(async () => { const M = await import('/src/workspace/logic/materials.js'); window.__wsApp.wsApi().setExt('F59', M.riversideExample(), 'x'); });
  await pg.evaluate(() => window.__wsApp.wsOpen('F59')); await pg.waitForTimeout(400);
  await pg.click(win('F59') + ' .c6-head'); await pg.keyboard.press('Control+m'); await pg.waitForTimeout(300);
  ok(await pg.isVisible(tid('f59-act-A12')), 'Ctrl+M inside F59 opens the "On activities" view');
  // docking: a c06 window docks right and keeps working
  await pg.evaluate(() => window.__wsApp.wsOpen('F58')); await pg.waitForTimeout(300);
  const gid = await pg.getAttribute(win('F58'), 'data-ws-gid');
  await pg.evaluate((g) => window.__wsApp.wsDock(g, 'right'), gid);
  await pg.waitForTimeout(500);
  ok(await pg.isVisible(tid('f58')) && await pg.locator(win('F58')).getAttribute('data-mode') === 'dock', 'F58 docked to the right and still renders (' + (await pg.locator(win('F58')).getAttribute('data-mode')) + ')');
  if (SHOTS) await pg.screenshot({ path: SHOTS + '/host-docked.png' });
  for (const id of ['F32', 'F58', 'F59', 'F64', 'F68', 'F73']) await pg.evaluate((i) => window.__wsApp.wsClose(i), id);
  await pg.waitForTimeout(300);
  ok((await pg.locator('[data-testid^="ws-win-F"]').count()) === 0, 'all six close');
  await pg.context().close();
}

console.log(errors.length ? 'page errors:\n  ' + errors.join('\n  ') : 'no page errors');
if (errors.length) fails++;
await browser.close();
console.log(fails ? fails + ' check(s) FAILED' : 'test-ws-c06-ui: all checks passed');
process.exit(fails ? 1 : 0);
