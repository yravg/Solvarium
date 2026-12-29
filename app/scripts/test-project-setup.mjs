// Project setup (F42 / T-37-05, T-37-12): schema, validation, completeness and the setup screen.
// Usage: npm run test:project-setup
import { build, transformSync } from 'esbuild';
import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { solveCPM } from '../src/engine/engine.js';
import { DEMO, demoInputs } from '../src/analysis/timecost/demo.ts';
import * as C from '../src/analysis/timecost/costs.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const withMoney = (m, extra = {}) => ({ ...C.emptyInputs(), ...extra, money: { ...C.emptyInputs().money, ...m } });

console.log('T-37-05 setup schema');
ok(C.SETUP_SCHEMA.every(f => f.unit && (f.section === 'contract' || f.section === 'cost')), 'every field has a unit and a section');
ok(C.SETUP_SCHEMA.some(f => f.section === 'contract') && C.SETUP_SCHEMA.some(f => f.section === 'cost'), 'two sections: Contract & time, Cost & crash');
ok(new Set(C.SETUP_SCHEMA.map(f => f.key)).size === C.SETUP_SCHEMA.length, 'field keys are unique');

console.log('T-37-05 validation rules');
ok(Object.keys(C.validateSetup(C.emptyInputs())).length === 0, 'empty inputs are not errors');
ok(Object.keys(C.validateSetup(demoInputs())).length === 0, 'demo inputs pass');
ok(C.validateSetup(withMoney({ ldRate: -5 }))['money.ldRate'] === 'min0', 'negative LD rate is refused');
ok(C.validateSetup(withMoney({ ldCap: -1 }))['money.ldCap'] === 'min0', 'LD cap below zero is refused');
ok(C.validateSetup(withMoney({ ldCap: 0 }))['money.ldCap'] === undefined, 'LD cap of zero is allowed');
ok(C.validateSetup(withMoney({ tdShare: 1.2 }))['money.tdShare'] === 'pct100' && C.validateSetup(withMoney({ tdShare: -0.1 }))['money.tdShare'] === 'pct100', 'time-dependent share outside 0–100 % is refused');
ok(C.validateSetup(withMoney({ tdShare: 1 }))['money.tdShare'] === undefined, 'time-dependent share of 100 % is allowed');
ok(C.validateSetup({ ...C.emptyInputs(), crashLimitPct: 150 }).crashLimitPct === 'pct100', 'a crash limit longer than the activity (over 100 %) is refused');
ok(C.validateSetup(withMoney({ sectional: { M040: -2 } }))['sec:M040'] === 'min0', 'negative sectional LD is refused');

console.log('T-37-05 completeness count');
{
  const e = C.setupCompleteness(C.emptyInputs());
  ok(e.total === C.SETUP_SCHEMA.length && e.filled === 1 && e.missing.length === e.total - 1, `empty inputs: only the default crash limit filled (${e.filled} of ${e.total})`);
  const d = C.setupCompleteness(demoInputs());
  ok(d.filled > e.filled && d.filled + d.missing.length === d.total, `demo inputs: ${d.filled} of ${d.total} filled`);
  ok(C.setupCompleteness(withMoney({ ldRate: 10 })).filled === e.filled + 1, 'entering one field adds one to the count');
}

// ------------------------------------------------------------------ T-37-12: round-trip, pinning, imports
const Mo = await import('../src/analysis/timecost/model.js');
const { writeXlsx } = await import('../src/analysis/forensics/xlsx.js');
const S = Mo.records();
const pr = await S.createProject({ project: DEMO.project, cutoff_date: '2031-01-06' });
const c1 = pr.cutoffs[0].id; S.setSession(pr.id, c1);
const at = (rev) => Mo.baseOf({ project: DEMO.project, startDate: DEMO.day0, meta: { name: 'PS-1', rev } });
const b1 = at('Update 1');
const aid = DEMO.project.activities.find(a => a.dur > 2 && a.status !== 'Complete').id;

console.log('T-37-12 round-trip');
{
  const v = withMoney({ ldRate: 12, ldCap: 300, tdShare: 0.4, indirectRateWeek: 700, weatherAllowance: '5 d' }, { crashLimitPct: 15, activities: { [aid]: { normal: 500, slope: 20 } },
    contract: [{ id: 'M060', name: 'Handover', act: 'A1300', contractDate: '2024-11-29', eotWd: 0, ldDate: '2024-11-29', main: true }] });
  Mo.saveSetup(b1, v, { role: 'Planner', when: '2031-01-06T08:00' });
  const back = Mo.inputsFor(b1);
  ok(['ldRate', 'ldCap', 'tdShare', 'indirectRateWeek', 'weatherAllowance'].every(k => back.money[k] === v.money[k]) && back.crashLimitPct === 15
    && back.activities[aid].slope === 20 && back.activities[aid].normal === 500 && back.contract[0].main && back.contract[0].ldDate === '2024-11-29', 'every saved field reads back unchanged');
  ok(C.setupCompleteness(back).missing.join() === 'money.vesselDayRate,indirectEndMilestone', 'completeness after the round trip: only the two fields left empty are missing');
  ok(back.audit.some(r => r.field === 'LD rate' && r.old === null && r.new === 12 && r.role === 'Planner' && r.when === '2031-01-06T08:00'), 'audit row: field, old, new, who, when');
  ok(S.loadRecords(c1, 'setup').length === 1, 'one setup record on the version');
}

console.log('T-37-12 version pinning');
{
  Mo.saveScenario('PS-1', { id: 'sc1', name: 'Before change', inputs: Mo.inputsFor(b1), ops: [] }, c1);
  const v2 = await S.saveVersion(c1, {}); S.setSession(pr.id, v2.id);
  const b2 = at('Update 2');
  const i2 = Mo.inputsFor(b2);
  ok(i2.money.ldRate === 12 && i2.inherited === 'Update 1', 'a new version carries the inputs, marked as carried');
  Mo.saveSetup(b2, { ...i2, money: { ...i2.money, ldRate: 30 }, crashLimitPct: 10 }, { role: 'Planner', when: '2031-01-13T08:00' });
  ok(Mo.inputsFor(b2).money.ldRate === 30, 'the latest version reads its own change');
  S.setSession(pr.id, c1);
  const old = Mo.inputsFor(at('Update 1'));
  ok(old.money.ldRate === 12 && old.crashLimitPct === 15, 'the older version still shows the inputs it was saved with');
  const sc1 = Mo.listScenarios('PS-1', c1)[0];
  ok(sc1 && sc1.inputs.money.ldRate === 12 && sc1.inputs.crashLimitPct === 15, 'a saved scenario keeps the inputs it was saved with');
  S.setSession(pr.id, v2.id);
}

console.log('T-37-12 validation on saved values');
{
  const cur = Mo.inputsFor(at('Update 2'));
  ok(Object.keys(C.validateSetup(cur)).length === 0, 'saved inputs pass the rules');
  const broken = { ...cur, money: { ...cur.money, ldRate: -1, tdShare: 2 }, crashLimitPct: 101 };
  ok(Object.keys(C.validateSetup(broken)).sort().join() === 'crashLimitPct,money.ldRate,money.tdShare', 'each broken rule is named once, by field');
}

console.log('T-37-12 cost template import');
{
  const cur = Mo.inputsFor(at('Update 2'));
  const sheets = C.templateSheets({ ...cur, crashOptions: [{ optionId: 'O1', act: aid, label: 'Night shift', mode: 'LINEAR', daysSaved: 1, totalCost: 9, group: 'G1', minRem: 1 }] }, DEMO.project);
  const r = C.applyTemplate(C.emptyInputs(), C.readTemplate(writeXlsx(sheets)), DEMO.project);
  ok(r.errors.length === 0 && r.inputs.money.indirectRateWeek === 700 && r.inputs.crashOptions[0].optionId === 'O1', 'template written from setup imports back: indirect rate and crash options');
  Mo.saveSetup(at('Update 2'), { ...cur, ...r.inputs, audit: cur.audit, contract: cur.contract }, { role: 'Planner', when: '2031-01-14T08:00' });
  ok(Mo.inputsFor(at('Update 2')).crashOptions.length === 1, 'imported template values save into the version');
  const bad = C.templateSheets(cur, DEMO.project); bad[6].rows.push(['O9', aid, '', 'LINEAR', 99, 1, '', 1]);
  ok(C.applyTemplate(C.emptyInputs(), C.readTemplate(writeXlsx(bad)), DEMO.project).errors.length > 0, 'a template row saving more days than the crash limit is refused');
}

console.log('T-37-12 contract register import');
{
  const reg = { milestones: [
    { id: 'M060', name: 'Handover', act: 'A1300', contract: '2024-11-29', claims: [{ ev: 'EV-01', claimed: 4, awarded: 4 }] },
    { id: 'M070', name: 'Close-out', contract: '2025-01-31', claims: [] },
  ] };
  const rows = Mo.contractRowsFromRegister(reg, 'A1300');
  ok(rows.length === 2 && rows[0].main && rows[0].ldDate > rows[0].contractDate, 'register rows: governing milestone is main, LD date moves by awarded EoT');
  const cur = Mo.inputsFor(at('Update 2'));
  const pv = Mo.contractImportPreview([...cur.contract, { id: 'M999', name: 'Old' }], rows);
  ok(pv.counts.new === 1 && pv.counts.changed === 1 && pv.counts.removed === 1 && pv.rows.find(x => x.id === 'M060').fields.includes('ldDate'), 'preview: M070 new, M060 changed (LD date), M999 removed');
  Mo.saveSetup(at('Update 2'), { ...cur, contract: pv.rows.filter(x => x.status !== 'removed').map(x => x.row) }, { role: 'Contract engineer', when: '2031-01-15T08:00' });
  const back = Mo.inputsFor(at('Update 2'));
  ok(back.contract.map(c => c.id).join() === 'M060,M070' && back.reviewed && back.reviewed.by === 'Contract engineer', 'applied import saves into the version (reviewed when the Contract engineer saves)');
  ok(Mo.contractImportPreview(back.contract, rows).counts.same === 2, 'importing the same register again changes nothing');
}

console.log('LD rates with contract reference');
{
  const d = demoInputs(), rows = C.ldRows(d);
  ok(rows.map(r => r.id).join() === 'M060,M040,M050' && rows[0].whole && rows[0].rate === 12 && rows[1].rate === 3, 'demo: whole works first, then the sectional milestones, EV-03 (time-barred, no date) left out');
  ok(rows.every(r => r.ref && r.ref.exhibit && r.ref.clause && r.ref.page) && C.ldRefMissing(d).length === 0, 'demo: every sample LD rate carries a sample Exhibit, clause and page');
  ok(C.ldRefText(rows[0].ref) === 'Exhibit C (sample) · cl. 12.3 · p. 45' && C.ldRefOf(d, 'whole') === C.ldRefText(rows[0].ref) && C.ldRefText({}) === null, 'reference text: exhibit, clause, page; empty reads null');
  const e = C.setLd(C.emptyInputs(), 'main', { rate: 8 });
  ok(e.money.ldRate === 8 && C.ldRefMissing(e).join() === 'main', 'a rate without an exhibit is reported as missing its reference');
  const f = C.setLd(C.setLd(e, 'main', { exhibit: 'Exhibit D', clause: '7.1', page: '12' }), 'M040', { rate: 2, exhibit: 'Exhibit D', clause: '7.2', page: '13' });
  ok(C.ldRefMissing(f).length === 0 && f.money.sectional.M040 === 2 && C.ldRows(f).map(r => r.id).join() === 'main,M040', 'reference and a sectional rate for a milestone not in the contract list can be entered at any time');
  const g = C.setLd(f, 'main', { exhibit: '', clause: '', page: '' });
  ok(!g.ldRefs.main && g.ldRefs.M040.exhibit === 'Exhibit D', 'blank fields clear the reference');
  { const snap = JSON.stringify(e); C.setLd(e, 'main', { rate: 1, exhibit: 'X' }); ok(JSON.stringify(e) === snap, 'setLd never mutates its input'); }
  const rows2 = C.diffAudit(e, f, 'Contract engineer', '2031-02-01T08:00');
  ok(rows2.some(r => r.field === 'LD reference main' && r.old === null && /Exhibit D · cl\. 7\.1 · p\. 12/.test(r.new) && r.role === 'Contract engineer') && rows2.some(r => r.field === 'Sectional LD M040'), 'audit rows name the changed reference and rate');
  ok(C.diffAudit(f, C.setLd(f, 'M040', { page: '99' }), 'Planner', 'w')[0].text.includes('p. 99'), 'editing only the page writes an audit row');
  const cm = C.setLd({ ...C.emptyInputs(), contract: [{ id: 'M090', name: 'Handover', main: true, contractDate: '2025-01-01', ldDate: '2025-01-01' }, { id: 'M080', name: 'Phase 1', contractDate: '2024-12-01', ldDate: '2024-12-01' }] }, 'M090', { rate: 5, exhibit: 'Exhibit A' });
  ok(C.ldRows(cm).map(r => r.id).join() === 'M090,M080' && cm.money.ldRate === 5 && C.ldRefOf(cm, 'whole') === 'Exhibit A', 'the whole-works row is the main contract milestone');
  console.log('LD draft rule, caps, source');
  {
    const part = C.setLd(C.emptyInputs(), 'main', { rate: 8, exhibit: 'Exhibit D', clause: '7.1' });
    ok(C.ldRows(part)[0].status === 'draft' && C.ldMissingParts(part.ldRefs.main).join() === 'page' && C.ldRefMissing(part).join() === 'main', 'a rate with exhibit and clause but no page is a draft, page missing');
    ok(C.ldRows(f)[0].status === 'referenced' && C.ldRows(C.emptyInputs())[0].status === 'empty', 'complete reference = referenced; nothing entered = empty');
    const withCap = C.setLd(C.setLd(f, 'M040', { cap: 30 }), 'main', { cap: 250 });
    ok(withCap.money.sectionalCap.M040 === 30 && withCap.money.ldCap === 250 && C.ldRows(withCap).find(r => r.id === 'M040').cap === 30 && C.ldRows(withCap)[0].cap === 250, 'per-milestone cap: sectional caps in sectionalCap, whole-works cap in ldCap');
    ok(C.validateSetup(C.setLd(f, 'M040', { cap: -1 }))['seccap:M040'] === 'min0', 'a negative sectional cap is refused');
    ok(C.diffAudit(f, withCap, 'Planner', 'w').some(r => r.field === 'Sectional LD cap M040' && r.new === 30), 'a sectional cap change writes an audit row');
    const mixed = C.setLd(C.setLd({ ...part, money: { ...part.money, sectional: {}, sectionalCap: {} } }, 'M050', { rate: 3, exhibit: 'Exh. C', clause: '1', page: '2', cap: 45 }), 'M045', { rate: 0.6, cap: 18, exhibit: 'Exh. D', clause: '3.2(b)' });
    const R = C.ldReferenced(mixed);
    ok(R.money.ldRate === null && R.money.ldCap === null && R.money.sectional.M050 === 3 && R.money.sectionalCap.M050 === 45 && !('M045' in R.money.sectional) && !('M045' in R.money.sectionalCap), 'ldReferenced leaves draft rates and caps out and keeps referenced ones');
    ok(R.ldDrafts.map(d => d.id + ':' + d.missing.join('+')).join() === 'main:page,M045:page' && mixed.money.ldRate === 8 && mixed.money.sectional.M045 === 0.6, 'ldDrafts names each draft and its missing parts; the raw inputs keep the draft values');
    ok(C.ldReferenced(f) === f && C.ldReferenced(C.emptyInputs()).ldDrafts === undefined, 'nothing draft: same inputs back, no draft list');
    const dm = C.ldRows(demoInputs()), dd = demoInputs();
    ok(dm.every(r => r.source === 'demo' && r.status === 'referenced') && dd.money.sectionalCap.M040 === 30 && dm.find(r => r.id === 'M040').cap === 30, 'demo: rates and sectional caps are demo values, all referenced');
    const ed = C.setLd(dd, 'M050', { rate: 6 });
    ok(C.ldRows(ed).find(r => r.id === 'M050').source === 'manual' && C.ldRows(ed).find(r => r.id === 'M040').source === 'demo' && C.ldRows(ed)[0].source === 'demo', 'an edit marks only its own row manual; the other demo rows stay demo');
    ok(C.ldRows(C.setLd(C.emptyInputs(), 'main', { rate: 4 }))[0].source === 'manual' && C.ldRows(C.emptyInputs())[0].source === null, 'a typed rate is manual; an empty row has no source');
    const cv = C.ldCurves(C.ldReferenced(C.setLd(C.setLd(mixed, 'main', { page: '9' }), 'M045', { page: '4' })), 30);
    ok(cv && cv.series.map(x => x.id).join() === 'main,M050,M045' && cv.series.find(x => x.id === 'M050').values[10] === 30 && cv.series.find(x => x.id === 'M050').values[20] === 45 && cv.series.find(x => x.id === 'M050').capDay === 15, 'delay curves: each row capped at its own cap (3 per day, cap 45 reached at day 15)');
    ok(cv.combined[30] === cv.series.reduce((t, x) => t + x.values[30], 0) && cv.rowsLeftOut.length === 0, 'combined curve is the sum of the rows');
    ok(C.ldCurves(part, 30) === null && C.ldCurves(mixed, 30).series.map(x => x.id).join() === 'M050' && C.ldCurves(mixed, 30).rowsLeftOut.join() === 'main,M045', 'draft rows are not drawn, named as left out');
    const dcv = C.ldCurves(dd, 30);
    ok(dcv.series.find(x => x.id === 'M040').capDay === 10 && dcv.series.find(x => x.id === 'M060').capDay === 12.5, 'demo curves: sectional M040 cap bites at day 10, before the whole-works cap at day 12.5');
    console.log('T-42 LD starts');
    const sd = C.setLd(dd, 'M040', { start: 2 }), m40 = C.ldRows(sd).find(r => r.id === 'M040'), m50 = C.ldRows(sd).find(r => r.id === 'M050');
    ok(m40.start === 2 && m50.start === 0 && C.ldStartOn(m50) === '2024-11-15' && C.ldStartOn(m40) === '2024-10-29' && C.ldStartOn(C.ldRows(C.emptyInputs())[0]) === null, 'LD starts = LD date + start-day offset in working days (Fri 25/10 + 2 wd = Tue 29/10); 0 = the LD date itself; no LD date = none');
    ok(!('M040' in C.setLd(sd, 'M040', { start: 0 }).ldStart) && !('M040' in C.setLd(sd, 'M040', { start: -3 }).ldStart) && !('M040' in (dd.ldStart || {})) && C.diffAudit(dd, sd, 'Planner', 'w').some(r => r.field === 'LD start day M040' && r.new === 2), 'start day 0 or below clears it, setLd leaves its input alone, the change writes an audit row');
    const sc = C.ldCurves(sd, 30).series.find(x => x.id === 'M040');
    ok(sc.values[2] === 0 && sc.values[3] === 3 && sc.capDay === 12 && sc.start === 2, 'delay curve: no LD until the start day passes, cap reached start + cap / rate days late');
  }
  const sv = Mo.saveSetup(at('Update 2'), f, { role: 'Planner', when: '2031-02-02T08:00' });
  ok(Mo.inputsFor(at('Update 2')).ldRefs.main.exhibit === 'Exhibit D' && sv.audit.some(r => r.field === 'LD reference main'), 'references save into the version and read back with their audit rows');
}

// ------------------------------------------------------------------ T-37-11: missing-input links land on their field
{
  const rf = (await import('fs')).readFileSync, src = rf(new URL('../src/views/analysis/timecost/SetupMoney.tsx', import.meta.url), 'utf8');
  const views = ['timecost/Crash.tsx', 'timecost/Acceleration.jsx', 'risk/Exposure.tsx', 'risk/CostRisk.jsx', 'risk/Weather.jsx']
    .map(f => rf(new URL('../src/views/analysis/' + f, import.meta.url), 'utf8')).join('\n');
  const money = [...src.matchAll(/\['([\w:]+)', '[^']+', '[^']+'\]/g)].map(m => m[1]).concat(['ldRate', 'ldCap', 'ld']); // the LD table owns ldRate, ldCap, sec:<id> and the panel id
  const targets = [...views.matchAll(/field="([\w:]+)"/g)].map(m => m[1]).concat(['costs', 'crashLimitPct']);
  const missing = [...new Set(targets)].filter(f => !src.includes('id="tc-f-' + f + '"') && !money.includes(f));
  ok(missing.length === 0, 'every "set in project setup" link has a field to land on' + (missing.length ? ': missing ' + missing.join(', ') : ''));
  const calls = [], el = { style: {}, attrs: {}, scrollIntoView: (o) => calls.push('scroll:' + o.block), focus: (o) => calls.push('focus:' + !!(o && o.preventScroll)), setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; } };
  const body = src.slice(src.indexOf('export function revealField'), src.indexOf('\nconst MONEY'));
  const fn = new Function('return ' + transformSync(body.replace('export ', ''), { loader: 'ts' }).code)();
  const got = fn('ldRate', { getElementById: (id) => (id === 'tc-f-ldRate' ? el : null) }, 0);
  ok(got === el && calls.join() === 'scroll:center,focus:true' && el.attrs['data-setup-highlight'] === '1' && /E0A43A/.test(el.style.outline), 'the link scrolls the field to the middle, focuses it and highlights it');
  ok(fn('nope', { getElementById: () => null }) === null, 'an unknown field changes nothing');
  await new Promise(r => setTimeout(r, 5));
  ok(!el.attrs['data-setup-highlight'] && el.style.outline === '', 'the highlight fades after a few seconds');
}

// ------------------------------------------------------------------ screen (render)
const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(here, '../node_modules/.an-setup-'));
const entry = join(tmp, 'entry.jsx');
const p = (f) => JSON.stringify(join(here, f).split(String.fromCharCode(92)).join('/'));
writeFileSync(entry, `export { default as SetupMoney } from ${p('../src/views/analysis/timecost/SetupMoney.tsx')};
export { makeAnalysisContext } from ${p('../src/analysis/context.js')};
export * as costs from ${p('../src/analysis/timecost/costs.js')};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
const out = join(tmp, 'bundle.mjs');
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
const M = await import(pathToFileURL(out).href);
rmSync(tmp, { recursive: true, force: true });
const P = DEMO.project, cpm = solveCPM(P);
const real = (name) => M.makeAnalysisContext({ tab: 'projects', subState: { projects: 'setup' }, go: () => {}, project: P, cpm, startDate: DEMO.day0, datasetKey: 'custom', realMeta: { name, rev: 'U1' }, an: {}, setAn: () => {} });
const html = (c) => { try { return M.renderToString(M.createElement(M.SetupMoney, { ctx: c })).replace(/<!-- -->/g, ''); } catch (e) { return 'THROW ' + e.stack; } };

console.log('T-37-05 setup screen');
{
  const h = html(real('Setup-empty'));
  ok(/data-testid="tc-completeness"[^>]*>.*?1 of 9 setup fields filled/.test(h), 'banner shows the completeness count');
  ok(!h.includes('tc-field-error'), 'no field errors on an empty setup');
  M.costs.saveInputs('Setup-bad', 'U1', withMoney({ ldRate: -5, tdShare: 1.5 }), { when: '2030-01-01T08:00' });
  const b = html(real('Setup-bad'));
  ok(b.includes('LD rate · per day must be zero or more.') && b.includes('must be between 0 and 100 %.'), 'invalid values show a red message under the field');
  ok(/id="tc-f-ldRate" style="[^"]*border-color:var\(--bad\)/.test(b), 'the invalid field is outlined red');
  const ldm = C.setLd(C.setLd(withMoney({ ldRate: 9 }), 'main', { exhibit: 'Exhibit Q', clause: '4.2', page: '31' }), 'M070', { rate: 2 });
  M.costs.saveInputs('Setup-ld', 'U1', ldm, { when: '2030-01-01T08:00' });
  const l = html(real('Setup-ld'));
  ok(l.includes('data-testid="tc-ld-rates"') && l.includes('value="Exhibit Q"') && l.includes('value="4.2"') && l.includes('value="31"'), 'LD table shows the entered rate with its exhibit, clause and page');
  ok(/data-testid="tc-ld-ref-missing"[^>]*>.*?1 LD rate\(s\) are drafts/.test(l) && l.includes('id="tc-f-sec:M070"'), 'a sectional rate without a reference is flagged, its row is editable');
  ok(l.includes('data-testid="tc-ld-draft-M070"') && /tc-ld-draft-M070[^>]*>.*?Exhibit, Clause, Page missing/.test(l) && !l.includes('data-testid="tc-ld-draft-main"'), 'a draft row shows which parts are missing; a complete row shows none');
  ok(l.includes('id="tc-f-ldCap"') && l.includes('data-testid="tc-ld-cap-M070"'), 'the cap is a column of the LD table, one input per milestone incl. whole works');
  ok(/data-testid="tc-ld-source-main"[^>]*>manual</.test(l) && /data-testid="tc-ld-source-M070"[^>]*>manual</.test(l), 'typed rows show source manual');
  ok(/data-testid="tc-ld-chart-label-main"/.test(l) && !l.includes('tc-ld-chart-label-M070') && l.includes('M070') && /left out.*M070|M070.*left out/.test(l.slice(l.indexOf('data-testid="tc-ld-chart"'))), 'the delay chart draws the referenced row and names the draft one as left out');
  const dm = html(real('Setup-demo-src'));
  M.costs.saveInputs('Setup-demo-src', 'U1', { ...demoInputs(), audit: [] }, { when: '2030-01-01T08:00' });
  const dh = html(real('Setup-demo-src'));
  ok(/data-testid="tc-ld-source-M040"[^>]*>demo value</.test(dh) && /data-testid="tc-ld-cap-M040"[^>]*value="30"/.test(dh) && dh.includes('tc-ld-chart-label-M040') && !dh.includes('tc-ld-draft-'), 'demo rows show source demo value, sectional cap, a chart line each and no draft');
  M.costs.saveInputs('Setup-demo-src', 'U1', { ...C.setLd({ ...demoInputs(), audit: [] }, 'M040', { start: 2 }) }, { when: '2030-01-01T08:00' });
  const sh = html(real('Setup-demo-src'));
  ok(/data-testid="tc-ld-starts-M040"[^>]*>29\/10\/2024 17:00</.test(sh) && /data-testid="tc-ld-starts-M050"[^>]*>15\/11\/2024 17:00</.test(sh) && /data-testid="tc-ld-start-M040"[^>]*value="2"/.test(sh) && sh.includes('start day = days after the milestone date; 0 = the next working day') && /data-testid="tc-ld-starts-M060"[^>]*>05\/12\/2024 17:00</.test(sh), 'LD table: LD starts column with the date, a start-day input per row, and the note');
  ok(l.includes('data-testid="tc-ld-audit"') && /tc-ld-audit.*?Sectional LD M070|tc-ld-audit.*?LD/.test(l), 'the LD audit panel lists the LD changes of the saved version');
  void dm;
}

console.log('US-CC02 crash options editor');
{
  const open = P.activities.filter(a => a.status !== 'Complete' && (a.status === 'Active' ? a.remain : a.dur) > 3), a1 = open[0], a2 = open[1];
  const e0 = html(real('Setup-co-empty'));
  ok(e0.includes('data-testid="tc-crash-options"') && e0.includes('data-testid="tc-co-empty"') && e0.includes('data-testid="tc-co-add"'), 'the panel shows an empty state and an add row on a setup without options');
  const opts = [{ optionId: 'O1', act: a1.id, label: 'O1', mode: 'LINEAR', daysSaved: 2, totalCost: 3, group: 'G1', minRem: 1, measure: 'Night shift', risk: 'Noise permit' },
    { optionId: 'O2', act: a2.id, label: 'O2', mode: 'STEP', daysSaved: 99, totalCost: 9, group: null, minRem: 1 }];
  M.costs.saveInputs('Setup-co', 'U1', { ...C.emptyInputs(), crashOptions: opts }, { when: '2030-01-01T08:00' });
  const h = html(real('Setup-co'));
  ok(!h.includes('tc-co-empty') && /data-testid="tc-co-0-measure"[^>]*value="Night shift"/.test(h) && /data-testid="tc-co-0-risk"[^>]*value="Noise permit"/.test(h) && /data-testid="tc-co-0-group"[^>]*value="G1"/.test(h), 'saved options come back with measure, group and risk note');
  ok(/data-testid="tc-co-0-cost"[^>]*value="1.5"/.test(h) && /data-testid="tc-co-1-cost"[^>]*value="9"/.test(h), 'a per-day option shows its slope (total / days), a step option its total price');
  ok(/data-testid="tc-co-1-error"[^>]*>O2: days saved leave less than the floor/.test(h) && !h.includes('tc-co-0-error'), 'a row saving more than remaining less the floor is named in red, a good row is not');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
