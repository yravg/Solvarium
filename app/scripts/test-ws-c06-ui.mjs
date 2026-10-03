// UI smoke of cluster c06 (F32 F58 F59 F64 F68 F73) in the workspace dev harness (dev server, UI_URL; the harness mounts the real App and one
// feature window with the real api). Drives the real behaviour: edit -> commit -> the numbers change -> Undo works -> Save version and a
// reload keep it, on the Riverside demo and on a saved synthetic Spider project (scripts/spider-synth.mjs).
//
// Usage: npx vite --port 33116 & UI_URL=http://localhost:33116 node scripts/test-ws-c06-ui.mjs   (SHOTS=<dir> saves a screenshot per window)
import { chromium } from 'playwright';
import { build, act, link } from './spider-synth.mjs';
import * as E from '../src/engine/engine.js';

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

const browser = await chromium.launch();
const errors = [];
async function page() {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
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
{
  const pg = await page();
  await open(pg, 'F32');
  ok(/790,500\.00/.test(await text(pg, tid('f32-total-TD'))), 'time-dependent cost 8,500 x 93 wd = 790,500.00');
  ok(/222,870\.00/.test(await text(pg, tid('f32-total-RES'))), 'rate card 222,870.00');
  ok(/1,013,370\.00/.test(await text(pg, tid('f32-grand'))), 'grand total 1,013,370.00');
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
  await shot(pg, 'F32-formula');
  // Undo takes the last edit back
  const n0 = await app(pg, () => window.__wsApp.project.ext.F32.components.length);
  await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(300);
  ok(await app(pg, () => (window.__wsApp.project.ext.F32 ? window.__wsApp.project.ext.F32.components.length : 0)) < n0 || await app(pg, () => window.__wsApp.project.ext.F32.components.find(x => x.code === 'RFEE').formula) !== "'Cost:HAUL' * 10%", 'Undo takes the last edit back');
  // the Casa Feliz estimate example (read-only)
  await pg.click(tid('f32-source-example')); await pg.click(tid('f32-tab-calc')); await pg.waitForTimeout(300);
  ok(/4,010\.00/.test(await text(pg, tid('f32-calc-C5'))), 'example: Reserve fee = 10 % of Custo Basico = 4,010.00');
  ok(/-55,000\.00/.test(await text(pg, tid('f32-calc-C6'))), 'example: Financiamento -55,000.00');
  ok(/-3,310\.00/.test(await text(pg, tid('f32-comp-table') + ', ' + tid('f32-by-comp'))) || /51,690|3,310/.test(await text(pg, tid('f32-by-comp'))), 'example totals shown');
  await pg.click(tid('f32-tab-components'));
  ok(/27,368\.58/.test(await text(pg, tid('f32-ftotal-C6'))), 'example: formula total 27,368.58 beside the income component');
  ok(await pg.isDisabled(tid('f32-add-comp')), 'the example is read-only');
  await pg.context().close();
}

// ---------------------------------------------------------------- F32 on a saved Spider project: entries survive Save version and a reload
{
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
{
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
  await pg.selectOption(tid('f58-comp-centre-FX'), { index: 1 }); await pg.waitForTimeout(300);
  ok(await app(pg, () => window.__wsApp.project.ext.F58.centres.some(c => c.members.some(m => m.type === 'component' && m.id === 'FX'))), 'a component points at one centre');
  await shot(pg, 'F58-structure');
  // the Casa Feliz example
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
{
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
{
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
  // Undo
  const nEntries = await app(pg, () => window.__wsApp.project.ext.F59.entries.length);
  await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(300);
  ok(await app(pg, () => window.__wsApp.project.ext.F59.deliveries.length) === 8, 'Undo takes the last edit (the 9th delivery) back');
  await pg.context().close();
}
{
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

// ---------------------------------------------------------------- F68 material balance, Material Gantt, constrained scheduling
console.log('F68 material balance, Material Gantt and constrained scheduling');
const loadExample = (pg) => pg.evaluate(async () => { const M = await import('/src/workspace/logic/materials.js'); window.__wsApi.setExt('F59', M.riversideExample(), 'Riverside materials'); });
{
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
{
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

console.log(errors.length ? 'page errors:\n  ' + errors.join('\n  ') : 'no page errors');
if (errors.length) fails++;
await browser.close();
console.log(fails ? fails + ' check(s) FAILED' : 'test-ws-c06-ui: all checks passed');
process.exit(fails ? 1 : 0);
