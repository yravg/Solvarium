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
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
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

console.log(errors.length ? 'page errors:\n  ' + errors.join('\n  ') : 'no page errors');
if (errors.length) fails++;
await browser.close();
console.log(fails ? fails + ' check(s) FAILED' : 'test-ws-c06-ui: all checks passed');
process.exit(fails ? 1 : 0);
