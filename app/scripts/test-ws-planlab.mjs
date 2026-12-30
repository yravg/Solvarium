// PlanLab parity tab (F90): the feature matrix data module, the five features added with it and the tab registration.
// Hand-computed expectations on a 4-activity network; the engine's CPM is the cross-check. Run: npm run test:ws-planlab
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import * as DD from '../src/workspace/logic/decisionDelay.ts';
import * as RA from '../src/workspace/logic/reportingAge.ts';
import * as SR from '../src/workspace/logic/scenarioRank.ts';
import * as SA from '../src/workspace/logic/shiftAdvisor.ts';
import * as RN from '../src/workspace/logic/planlabRunners.ts';
import * as PF from '../src/workspace/logic/planlabFeatures.ts';
import * as HN from '../src/workspace/logic/headerNav.js';
import { TAB, TABS, tabLabelKey } from '../src/ids.ts';
import S from '../src/i18n/ws/plparity.ts';
import { loadFeatures, windowFile } from './lib-workspace.mjs';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const app = (p) => fileURLToPath(new URL('../' + p, import.meta.url));

// A(2) -> B(3) -> C(4) and A -> D(1) -> C: critical A B C = 9 wd, D has 2 wd of float. B needs 3 laborers (220/day), C one excavator (600/day).
const p0 = E.buildConstruction();
const act = (id, name, dur, preds, req = {}) => ({ id, name, dur, preds: preds.map(x => ({ id: x, type: 'FS', lag: 0 })), req, crash: null, cal: 'wd5', wbs: 'W' });
const P = { ...p0, activities: [act('A', 'Alpha', 2, []), act('B', 'Bravo', 3, ['A'], { LAB: 3 }), act('C', 'Charlie', 4, ['B', 'D'], { EXC: 1 }), act('D', 'Delta', 1, ['A'])] };
const wd = (p) => E.solveCPM(p).makespanWd;
ok(wd(P) === 9, 'fixture: critical path A B C is 9 working days');

// ---- decision delay: what waiting costs, and how long a decision can wait
const win = DD.decisionWindow(P);
eq(win.map(r => r.id), ['A', 'B', 'C', 'D'], 'decision window: zero-float work first, then by float, ties by id');
eq(win.map(r => r.floatWd), [0, 0, 0, 2], 'decision window: float in working days (D has 2)');
ok(win.find(r => r.id === 'D').critical === false && win.find(r => r.id === 'B').critical === true, 'decision window: critical flag');
ok(DD.decisionWindow(P, { limit: 2 }).length === 2, 'decision window: limit');
const d1 = DD.decisionDelay(P, 'D', 1);
ok(d1.ok && d1.dFinishWd === 0 && d1.absorbed === true && d1.floatWd === 2 && d1.dCost === 0, 'delay D by 1 (float 2): absorbed, no cost');
const d3 = DD.decisionDelay(P, 'D', 3);
ok(d3.ok && d3.dFinishWd === 1 && d3.absorbed === false, 'delay D by 3 (float 2): finish slips 1 wd');
const dB = DD.decisionDelay(P, 'B', 2);
ok(dB.dFinishWd === 2 && dB.dCost === 2 * p0.dayCost && dB.after.finishWd === 11 && dB.base.finishWd === 9, 'delay B by 2: finish +2 wd, cost +2 day costs');
const dA = DD.decisionDelay(P, 'A', 2);
ok(dA.ok && dA.dFinishWd === 2, 'delay a start activity (no predecessor): start no earlier than the delayed day');
ok(DD.decisionDelay(P, 'B', 0).dFinishWd === 0, 'delay 0 changes nothing');
ok(DD.decisionDelay(P, 'nope', 2).ok === false && DD.decisionDelay(P, 'B', -1).ok === false && DD.decisionDelay(P, 'B', NaN).ok === false, 'unknown activity or bad days are refused');
ok(P.activities[1].preds[0].lag === 0, 'delay never mutates the project');
const late = DD.decisionDelay({ ...P, deadlineWd: 9, penaltyPerDay: 1000 }, 'B', 2);
ok(late.dCost === 2 * p0.dayCost + 2 * 1000, 'delay past a deadline adds the penalty');

// ---- reporting age: how old is the status data
const Pst = { ...P, dataDate: 10, activities: P.activities.map(a => (a.id === 'A' ? { ...a, status: 'Complete', actStart: 0, actFinish: 2 }
  : a.id === 'B' ? { ...a, status: 'Active', actStart: 2, remain: 2, progDate: 4 }
    : a.id === 'D' ? { ...a, status: 'Active', actStart: 3, remain: 1 } : a)) };
const ra = RA.reportingAge(Pst, { today: 14, staleDays: 7 });
ok(ra.ok && ra.dataDay === 10 && ra.age === 4 && ra.level === 'fresh', 'project data is 4 days old: fresh');
eq(ra.active.map(r => [r.id, r.asOf, r.age, r.stale]), [['B', 4, 10, true], ['D', 10, 4, false]], 'running activities: own status date, oldest first, stale beyond the limit');
ok(ra.staleCount === 1, 'stale count');
ok(RA.reportingAge(Pst, { today: 30, staleDays: 7 }).level === 'overdue' && RA.reportingAge(Pst, { today: 21, staleDays: 7 }).level === 'stale', 'level: fresh up to the limit, stale to twice the limit, overdue beyond');
const cpm = E.solveCPM(Pst);
const raLate = RA.reportingAge(Pst, { today: 40, staleDays: 7 });
ok(raLate.missing.length === 1 && raLate.missing[0].id === 'C' && raLate.missing[0].lateBy === 40 - cpm.S.C, 'not started work that should have started: listed with days late');
ok(RA.reportingAge(Pst, { today: 10 }).missing.length === 0, 'nothing is late on the data date itself');
ok(RA.reportingAge(Pst, { today: 5 }).ok === false && RA.reportingAge(Pst, { today: NaN }).ok === false, 'a review day before the data date or not a number is refused');
ok(RA.reportingAge(P, { today: 3 }).dataDay === 0, 'no data date means day 0');

// ---- scenario rank: weighted, min-max normalised, best first
const fake = (f, c) => ({ f, c });
const list = [{ name: 'A', project: fake(10, 100) }, { name: 'B', project: fake(8, 140) }, { name: 'C', project: fake(12, 90) }];
const solve = (p) => ({ makespan: p.f }), cost = (p) => p.c;
eq(SR.rankScenarios(list, solve, cost).map(r => r.name), ['A', 'B', 'C'], 'equal weights: A 0.7, B 1.0 ties C 1.0, tie goes to the earlier finish');
eq(SR.rankScenarios(list, solve, cost, { finish: 1, cost: 0 }).map(r => r.name), ['B', 'A', 'C'], 'finish only');
eq(SR.rankScenarios(list, solve, cost, { finish: 0, cost: 1 }).map(r => r.name), ['C', 'A', 'B'], 'cost only');
const rk = SR.rankScenarios(list, solve, cost);
ok(Math.abs(rk[0].score - 0.7) < 1e-9 && rk[0].rank === 1 && rk[0].best === true && rk[1].best === false, 'score and rank');
ok(rk.find(r => r.name === 'A').base === true && rk.find(r => r.name === 'B').delta === -2 && rk.find(r => r.name === 'B').costDelta === 40, 'deltas are against the first entry of the list');
eq(SR.rankScenarios([list[0]], solve, cost).map(r => [r.rank, r.score]), [[1, 0]], 'one scenario: rank 1, score 0');
eq(SR.rankScenarios(list, solve, null).map(r => r.name), ['B', 'A', 'C'], 'no cost function: ranked on finish');
eq(SR.rankScenarios(list, solve, cost, { finish: -4, cost: 'x' }).map(r => r.name), SR.rankScenarios(list, solve, cost, { finish: 0, cost: 1 }).map(r => r.name), 'bad weights fall back: negative -> 0, junk -> 1');
eq(SR.rankScenarios([], solve, cost), [], 'empty list');

// ---- shift advisor: where a second shift buys the most
const sa = SA.shiftAdvisor(P, { factor: 2, premium: 0.5 });
ok(sa.ok, 'shift advisor runs');
eq(sa.rows.map(r => r.id), ['C', 'A', 'B'], 'ranked by net benefit; the float-carrying D is never a candidate');
const rowOf = (id) => sa.rows.find(r => r.id === id);
ok(rowOf('C').newDur === 2 && rowOf('C').gainWd === 2 && rowOf('C').extraCost === 600 && rowOf('C').saving === 2 * p0.dayCost && rowOf('C').net === 2 * p0.dayCost - 600, 'C: 4 -> 2 wd, 2 wd gained, extra 0.5 x 600 x 2 = 600');
ok(rowOf('B').newDur === 2 && rowOf('B').gainWd === 1 && rowOf('B').extraCost === 660 && rowOf('B').net === p0.dayCost - 660, 'B: 3 -> 2 wd, 1 wd gained, extra 0.5 x 660 x 2 = 660');
ok(rowOf('A').newDur === 1 && rowOf('A').gainWd === 1 && rowOf('A').extraCost === 0 && rowOf('A').net === p0.dayCost, 'A: no resources, no extra cost');
ok(SA.shiftAdvisor(P, { factor: 2, premium: 0.5, limit: 1 }).rows.length === 1, 'limit');
ok(SA.shiftAdvisor(P, { factor: 1 }).ok === false && SA.shiftAdvisor(P, { factor: 2, premium: -1 }).ok === false, 'factor must exceed 1, premium cannot be negative');
ok(SA.shiftAdvisor({ ...P, activities: P.activities.map(a => (a.id === 'C' ? { ...a, dur: 1 } : a)) }, { factor: 2 }).rows.every(r => r.id !== 'C'), 'a one-day activity cannot be shortened by a shift');

// ---- runners: one per added row, each returns a table the tab shows
ok(Object.keys(RN.RUNNERS).sort().join() === 'alice-adjacency,alice-continuity,alice-cost,alice-crews,alice-materials,alice-ranked,decision-delay,mobilisation-cost,reporting-age,scenario-rank,shift-advisor', 'eleven runners (five PlanLab, six ALICE)');
for (const [id, r] of Object.entries(RN.RUNNERS)) {
  const vals = RN.inputDefaults(r, p0);
  const out = r.run(p0, vals, { scenarios: [{ name: 'Open', project: p0 }, { name: 'Copy', project: { ...p0, dayCost: 9000 } }] });
  ok(out.ok && Array.isArray(out.rows) && out.rows.length > 0 && Array.isArray(out.cols) && out.cols.length > 0, id + ': runs on the construction demo with its defaults');
  ok(out.rows.every(row => out.cols.every(c => c in row)), id + ': every row carries every column');
  for (const i of r.inputs) for (const l of ['in_' + i.key]) ok(S.en['ws.plp.r.' + id + '.' + l] && S.id['ws.plp.r.' + id + '.' + l], id + ': input label ' + l);
  for (const c of out.cols) ok(S.en['ws.plp.r.' + id + '.c_' + c] && S.id['ws.plp.r.' + id + '.c_' + c], id + ': column label ' + c);
  for (const k of out.kpis || []) ok(S.en['ws.plp.r.' + id + '.k_' + k.key] && S.id['ws.plp.r.' + id + '.k_' + k.key], id + ': kpi label ' + k.key);
  ok(S.en['ws.plp.r.' + id + '.about'] && S.id['ws.plp.r.' + id + '.about'], id + ': about text');
}
const bad = RN.RUNNERS['decision-delay'].run(p0, { act: 'nope', days: 3 }, {});
ok(bad.ok === false && S.en[bad.error] && S.id[bad.error], 'a runner error is an i18n key present in both languages');
ok(RN.RUNNERS['decision-delay'].run(p0, { ...RN.inputDefaults(RN.RUNNERS['decision-delay'], p0), days: 9999 }, {}).ok, 'inputs are clamped to their range');
const mob = RN.RUNNERS['mobilisation-cost'].run(p0, RN.inputDefaults(RN.RUNNERS['mobilisation-cost'], p0), {});
ok(mob.rows.length === 2 && mob.rows[1].score <= mob.rows[0].score && mob.rows.every(r => r.score === r.makespan + r.events * RN.inputDefaults(RN.RUNNERS['mobilisation-cost'], p0).weight), 'mobilisation runner: the weighted plan scores no worse than the time-only plan, score = makespan + weight x events');

// ---- the data module (what the tab reads)
const ids = PF.FEATURES.map(f => f.id);
ok(new Set(ids).size === ids.length && ids.every(i => /^[a-z0-9-]+$/.test(i)), 'feature ids are unique kebab-case');
ok(PF.FEATURES.length >= 80, 'the matrix lists at least 80 PlanLab features (' + PF.FEATURES.length + ')');
ok(PF.STATUSES.join() === 'existing,partial,missing,added', 'statuses');
const pkg = JSON.parse(readFileSync(app('package.json'), 'utf8'));
const features = await loadFeatures();
const featureIds = new Set(features.map(f => f.d.id));
for (const f of PF.FEATURES) {
  ok(PF.AREAS.includes(f.area), f.id + ': area ' + f.area + ' is listed');
  ok(PF.STATUSES.includes(f.status), f.id + ': status');
  ok(f.title && f.titleId, f.id + ': title in English and Indonesian');
  ok(Array.isArray(f.evidence) && f.evidence.length > 0 || f.status === 'missing', f.id + ': evidence for anything that exists');
  for (const e of f.evidence || []) ok(existsSync(app(e)) || existsSync(app(e.replace(/\.js$/, '.ts'))) || existsSync(app(e.replace(/\.jsx$/, '.tsx'))), f.id + ': evidence file exists ' + e);
  if (f.suite) ok(pkg.scripts[f.suite], f.id + ': suite ' + f.suite + ' is an npm script');
  if (f.status === 'existing' || f.status === 'partial') ok(f.where && (f.where.tab ? [...HN.MAIN_TABS, ...HN.LAB_TABS].includes(f.where.tab) : featureIds.has(f.where.feature)), f.id + ': where points at a screen that exists');
  if (f.status === 'missing') ok(['S', 'M', 'L'].includes(f.effort) && f.why, f.id + ': missing rows carry an effort and a reason');
  if (f.status === 'added') ok(RN.RUNNERS[f.id] && f.suite, f.id + ': added rows have a runner and a test suite');
  ok(S.en['ws.plp.t.' + f.id] === f.title && S.id['ws.plp.t.' + f.id] === f.titleId, f.id + ': title string registered');
}
for (const a of PF.AREAS) ok(S.en['ws.plp.a.' + a] && S.id['ws.plp.a.' + a] && PF.FEATURES.some(f => f.area === a), 'area ' + a + ' has a label and at least one row');
for (const st of PF.STATUSES) ok(S.en['ws.plp.s.' + st] && S.id['ws.plp.s.' + st], 'status label ' + st);
for (const id of Object.keys(RN.RUNNERS)) ok(PF.FEATURES.find(f => f.id === id).status === 'added', id + ' is marked Added now');
const c = PF.counts(PF.FEATURES);
ok(c.total === PF.FEATURES.length && c.existing + c.partial + c.missing + c.added === c.total && c.added === 11, 'counts add up, eleven added');
eq(PF.filterRows(PF.FEATURES, 'all'), PF.FEATURES, 'filter all');
ok(PF.filterRows(PF.FEATURES, 'missing').every(f => f.status === 'missing') && PF.filterRows(PF.FEATURES, 'missing').length === c.missing, 'filter by status');
const g = PF.groupByArea(PF.filterRows(PF.FEATURES, 'added'));
ok(g.every(x => x.rows.length > 0) && g.reduce((s, x) => s + x.rows.length, 0) === 11, 'grouping drops empty areas');
ok(PF.FEATURES.filter(f => f.status === 'missing').length >= 8 && PF.backlog(PF.FEATURES).length === c.missing, 'a prioritised backlog covers every missing row');
ok(PF.backlog(PF.FEATURES).every((f, i, a) => !i || a[i - 1].value > f.value || (a[i - 1].value === f.value && 'SML'.indexOf(a[i - 1].effort) <= 'SML'.indexOf(f.effort))), 'backlog: high value first, then small effort');
ok(PF.FEATURES.filter(f => f.status === 'missing').every(f => [1, 2, 3].includes(f.value)), 'missing rows carry a value 1 to 3');
ok(PF.openTarget(PF.FEATURES.find(f => f.status === 'existing')) !== null && PF.openTarget(PF.FEATURES.find(f => f.status === 'missing')) === null, 'open target: only for screens that exist');

// ---- strings: both languages carry the same keys
eq(Object.keys(S.en).sort(), Object.keys(S.id).sort(), 'plparity: English and Indonesian carry the same keys');
ok(Object.values(S.en).every(v => typeof v === 'string' && v.length) && Object.values(S.id).every(v => typeof v === 'string' && v.length), 'no empty string');
ok(!Object.values({ ...S.en, ...S.id }).some(v => /[\u{1F300}-\u{1FAFF}☀-➿]/u.test(v)), 'no emoji in UI text');

// ---- the tab: registered through headerNav / ids without Header.tsx, one window descriptor
ok(TAB.planlab === 'planlab' && TABS.includes('planlab') && tabLabelKey('planlab') === 'ws.tab.planlab', 'ids: planlab tab');
ok(HN.MAIN_TABS.includes('planlab') && HN.groupOf('planlab') === 'analyse' && !HN.GROUPS.some(g => g.id === 'planlab'), 'headerNav: PlanLab parity is a screen of Analyse, not a group of its own (owner, 2026-11-07)');
ok(HN.GO_KEYS.planlab && HN.goTab(HN.GO_KEYS.planlab) === 'planlab', 'headerNav: G then a letter opens it');
ok(HN.mappingTable().missing.length === 0, 'headerNav: every tab still has a group');
const f90 = features.find(f => f.d.id === 'F90');
ok(f90 && f90.d.category === 'workspace' && f90.d.name === 'PlanLab parity' && typeof f90.d.load === 'function', 'F90 descriptor');
ok(existsSync(windowFile('F90Window.tsx')), 'F90Window.tsx exists');
const appSrc = readFileSync(app('src/App.tsx'), 'utf8');
ok(/state\.tab === 'planlab'/.test(appSrc) && /F90Window/.test(appSrc), 'App.jsx renders the planlab tab body from F90Window');
const header = readFileSync(app('src/views/Header.tsx'), 'utf8');
ok(!/planlab/i.test(header), 'Header.jsx is not touched by this tab');

console.log('test-ws-planlab: ' + n + ' checks passed');
