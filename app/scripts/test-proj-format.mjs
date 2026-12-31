// Audit v2 B4 / B5 / B7: one formatter per project (money, day dates, duration unit) and the header budget (BAC) that equals the grid total.
// Built-in demos only: Riverside Depot 30 (E.buildConstruction) and 1km road #5 (public/uploads/solvarium-demo/corridor_5.json, SP-ROAD-5).
// The browser side (header, grid and WBS rows of one project in one look) is scripts/test-proj-format-ui.mjs. Usage: node scripts/test-proj-format.mjs
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { spiderToProject } from '../src/io/spider.js';
import { activityBac } from '../src/analysis/gantt/progress.ts';
import { asgTree, asgExpenses } from '../src/analysis/gantt/asgTree.ts';
import { readAssignments } from '../src/workspace/logic/resModel.js';
import { moneyShort, moneyFull, dayText, projectBac, durKpi, spiderKpiUnits, calcHelp } from '../src/util/projFmt.ts';
import { scheduleActions } from '../src/state/schedule.ts';
import { spiderActExpenses, spiderEvaPanel, spiderContractValue } from '../src/analysis/gantt/spiderPanes.ts';
import en from '../src/i18n/en.ts';
import id from '../src/i18n/id.ts';
import c02 from '../src/i18n/ws/c02.json' with { type: 'json' };

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;

console.log('moneyShort: one currency look');
ok(moneyShort(1123456, '£') === '£1.12m' && moneyShort(179400, '£') === '£179k' && moneyShort(950, '£') === '£950', 'a symbol sticks to the amount (£1.12m, £179k, £950): Riverside unchanged');
ok(moneyShort(1652697, 'USD') === 'USD 1.65m' && moneyShort(179000, 'USD') === 'USD 179k', 'a letter code gets a space (USD 1.65m, USD 179k)');
ok(moneyShort(-2500, '£') === '−£3k' && moneyShort(0, 'USD') === 'USD 0', 'negative with a true minus; zero');

console.log('dayText: one date look per project');
const d = Date.UTC(2020, 0, 1);
ok(dayText(d, { minute: false }) === '01-Jan-20', 'day grid: the P6 day look 01-Jan-20');
ok(dayText(d, { minute: true }) === '01/01/20', 'Spider minute view: the day part of its minute dates, 01/01/20 (same as 01/01/20 18:00 in the grid)');
ok(dayText(d, { minute: false, order: 'MDY' }) === '01/01/2020', 'the F50 date order still wins on the day grid');

console.log('the app formatters route through it');
const fake = (project, spider) => ({ project, state: { startDate: '2020-01-01' }, spiderOn: () => spider, startUTC: scheduleActions.startUTC, fmtDate: scheduleActions.fmtDate, fmtMoney: scheduleActions.fmtMoney });
const riv = E.buildConstruction();
const txt = readFileSync(new URL('../public/uploads/solvarium-demo/corridor_5.json', import.meta.url), 'utf8');
const road = spiderToProject(txt).project;
ok(fake(riv, false).fmtDate(0) === '01-Jan-20' && fake(riv, false).fmtMoney(1123456) === '£1.12m', 'Riverside: 01-Jan-20, £1.12m');
ok(fake(road, true).fmtDate(0) === '01/01/20' && fake(road, true).fmtMoney(2795219) === 'USD 2.80m', 'SP-ROAD-5 on the Spider profile: 01/01/20, USD 2.80m');
ok(fake(road, false).fmtDate(0) === '01-Jan-20', 'SP-ROAD-5 on the day grid profile: the day look');

console.log('projectBac = the grid total (B5)');
const rates = (p) => Object.fromEntries(p.resources.map(r => [r.id, +r.rate || 0]));
const rivGrid = riv.activities.reduce((t, a) => t + activityBac(a, rates(riv)), 0);
ok(rivGrid > 0 && near(projectBac(riv), rivGrid), 'Riverside: BAC = the sum of the activity budgets (units x rate x duration) = ' + projectBac(riv));
// SP-ROAD-5: the file's Expenses cost center (activitiesCenters, CentCode E) totals 2,795,219.12; the assignment rows alone are 1,652,696.92
// (they leave out activity materials and activity costs, e.g. snb 115,190 of 311,390). Header, grid cell and BCWS read one map: spiderActExpenses.
const spExp = spiderActExpenses(road), gridCol = [...spExp.values()].reduce((t, e) => t + e, 0);
const S0 = {}, F1 = {}; for (const a of road.activities) { S0[a.id] = 0; F1[a.id] = 1; }
const bcws = spiderEvaPanel(road, S0, F1, 0).series.find(x => /BCWS/.test(x.name)), bcwsEnd = bcws.pts[bcws.pts.length - 1].v;
ok(gridCol > 0 && near(projectBac(road), gridCol) && near(bcwsEnd, gridCol), 'SP-ROAD-5: header BAC = grid Expenses total = BCWS at completion (BAC ' + projectBac(road).toFixed(2) + ', BCWS ' + bcwsEnd.toFixed(2) + ')');
ok(moneyShort(projectBac(road), road.currency).startsWith(road.currency + ' '), 'SP-ROAD-5 header text formatted with currency: ' + moneyShort(projectBac(road), road.currency));
{
  const { officialDemoFile } = await import('./fixtures.mjs');
  const off = officialDemoFile('spider/1km_road_json/1km_road_5.json');
  if (off) {
    const offTxt = readFileSync(off, 'utf8'), offRoad = spiderToProject(offTxt).project;
    const offA = readAssignments(offRoad), offAsgOnly = offRoad.activities.reduce((t, a) => t + asgExpenses(asgTree(offRoad, a.id, offA)), 0);
    const offExp = spiderActExpenses(offRoad), offGridCol = [...offExp.values()].reduce((t, e) => t + e, 0);
    ok(near(offExp.get('snb'), 311390, 1) && near(offAsgOnly, 1652696.92), 'official 1km_road_5 cost center adds materials/activity costs');
    const raw = JSON.parse(offTxt), byOp = new Map();
    for (const r of raw.activitiesCenters) byOp.set(r.OperCode, (byOp.get(r.OperCode) || 0) + (parseFloat(r.Total) || 0));
    ok(raw.activities.every(a => near(parseFloat(a.CostTotal) || 0, byOp.get(a.Code) || 0, 0.01)), "Spider's stored CostTotal = Expenses + Contract center rows");
    ok(near(spiderContractValue(offRoad), 3295000) && near(raw.activities.reduce((t, a) => t + (parseFloat(a.CostTotal) || 0), 0), offGridCol + 3295000), 'Contract center stays out of BAC');
  }
}
const rivCpm = E.solveCPM(riv), costs = E.computeCosts(riv, rivCpm);
ok(costs.timeCost === riv.dayCost * rivCpm.makespanWd && near(costs.timeCost, 790500), 'Riverside time cost = dayCost 8,500 x 93 wd = 790,500: overhead per working day, no resource rate in it, so the activity budgets are not inside it');
ok(moneyFull(790500, '£') === '£790,500.00' && moneyFull(3295000, 'USD') === 'USD 3,295,000.00', 'moneyFull: the exact amount for the tooltips (MONEY-01: the one notation - code labelled with a space, grouped digits, fixed 2 decimals)');
ok(moneyFull(-2512200, 'USD') === '\u2212USD 2,512,200.00' && moneyFull(950) === '£950.00', 'the exact-amount look shares the sign/code rules: true minus first, house default symbol when no code is set');
ok(!near(costs.total, rivGrid),'the engine schedule cost (time + idle + LDs) is a different number: it stays in the tooltip, not the BAC chip');
ok(projectBac({ activities: [], resources: [] }) === 0, 'no activities: 0 (the chip shows —)');

console.log('durKpi: the header duration in the grid unit');
const sum = { durPlanH: 113.5432, durPlanD: 11.354 };
ok(JSON.stringify(durKpi(sum, 'h')) === JSON.stringify({ value: '113.54', unit: 'h' }), 'grid in hours: 113.54 h (the project row shows 113.54h)');
ok(JSON.stringify(durKpi(sum, 'd')) === JSON.stringify({ value: '11.35', unit: 'd' }), 'grid in days: 11.35 d');
{
  const mk = () => [{ key: 'dur', value: '11.4', unit: 'wd' }, { key: 'cpm', value: '+2.5', unit: 'wd' }];
  const rsc = { run: { summary: sum, workingH: 133.5432, cpmWorkingH: 113.5432 } }, k1 = mk(), k2 = mk(), k3 = mk();
  spiderKpiUnits(k1, rsc, 'h'); spiderKpiUnits(k2, rsc, 'd'); spiderKpiUnits(k3, { a: { project: sum } }, 'h');
  ok(k1.map(k => k.value + ' ' + k.unit).join() === '113.54 h,+20 h', 'levelled plan, hours: DUR 113.54 h, Δ CPM +20 h');
  ok(k2.map(k => k.value + ' ' + k.unit).join() === '11.35 d,+2.5 d', 'levelled plan, days: DUR 11.35 d, Δ CPM +2.5 d (no wd next to d)');
  ok(k3.map(k => k.value + ' ' + k.unit).join() === '113.54 h,+0 h', 'Spider CPM: Δ CPM +0 h');
}

console.log('calcHelp: what each calculation profile is (B7)');
const h = calcHelp('day', riv);
ok(/whole working days/.test(h) && /5 working days a week/.test(h) && /8 h/.test(h) && /P6/.test(h), 'day grid: whole working days, the work week and hours a day of the project calendar, and how it relates to P6: ' + h);
ok(/7 working days a week/.test(calcHelp('day', { defaultCal: 'c7', calendars: { c7: { name: '7-day', week: [1, 1, 1, 1, 1, 1, 1] } } })), 'a 7-day calendar says so');
ok(/minute/.test(calcHelp('spider', road)) && /minute/.test(calcHelp('p6', riv)), 'Spider and P6 profiles are minute calculations');
console.log('tooltips: Level now / Optimize (F4), negative drag, RC float, volume lags (B8 / F8)');
const both = (k, re) => re.test(en[k]) && !!id[k] && id[k] !== en[k];
ok(both('ws.kpi.level_tip', /capacity/) && both('ws.kpi.optimize_tip', /activity orders/), 'Level now and Optimize tips say what they do, in en and id');
ok(readFileSync(new URL('../src/views/Header.tsx', import.meta.url), 'utf8').includes("(nextLevel ? levelNow + ': ' + tr('ws.rb.next_step') + ' · ' : '') + tr('ws.kpi.level_tip')"), 'the Level now title keeps its tip when it is the next step');
ok(both('spider.col_drag_title', /Negative drag is reverse-path \/ logic drag/) && /SS \/ FF links/.test(en['spider.col_drag_title']) && /resource drag/.test(en['spider.col_drag_title']), 'DRAG column title explains negative drag as logic (reverse path), not resources');
ok(both('spider.col_rcf_title', /RSC run/), 'RC FLT column title says when it shows and what a smaller value means');
ok(/share of the volume/.test(c02.en['ws.links.vol_tip']) && c02.id['ws.links.vol_tip'] && /share of the volume/.test(c02.en['ws.atype.vol_lags_sub']) && /title=\{T\('vol_tip'\)\}/.test(readFileSync(new URL('../src/workspace/windows/F15Window.tsx', import.meta.url), 'utf8')), 'volume lag type has a tooltip in the Links window');
console.log('benchmark figures (B9): only what a test reproduces');
// test:engine replays the stored j12051_2 order to 227 d (and j301_1 to 43); the P6 / Spider / MS Project makespans
// on j12051_2 and the old annealer's 267 d come from published comparisons no suite reproduces
const B9 = ['App.tsx', 'state/validView.ts', 'views/ValidationTab.tsx', 'projects/store.ts', 'workspace/windows/F41Window.tsx', 'workspace/logic/levelBench.ts'];
const uncited = /\b(312|249|248|275|286|267)\s?w?d\b|P6 312|Spider 249|', (312|249),|\+(9|21|26) ?%/;
for (const f of B9) { const s = readFileSync(new URL('../src/' + f, import.meta.url), 'utf8'); const m = s.match(uncited); ok(!m, f + ' shows no uncited benchmark figure' + (m ? ' (found "' + m[0] + '")' : '')); }
const keys = Object.keys(en).filter(k => k.startsWith('fmt.'));
ok(keys.length >= 4 && keys.every(k => id[k]), 'every fmt.* string has an Indonesian twin (' + keys.length + ')');

console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
