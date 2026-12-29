// Cluster c04 (calculation options, RCS, reports, performance): the pure logic behind F10 F18 F19 F23 F25 F41 F44.
// Hand-computed expectations on small synthetic projects (engine.js day grid, synthetic Spider JSON from scripts/spider-synth.mjs, 2024-01-01 is a
// Monday) and cross-checks against the engines themselves (never a second calculation). No client data.
//
// Usage: npm run test:ws-c04
import * as E from '../src/engine/engine.js';
import * as SP from '../src/io/spider.js';
import { networkFromSpider } from '../src/analysis/parity/network.ts';
import { build, act, link, sd, iso } from './spider-synth.mjs';
import { checkAborts, checkWarnings, overloadRows, snapshotRun, runDelta, resolvedKeys, createRunLog, ABORT_RULES, WARNING_RULES } from '../src/workspace/logic/calcReport.ts';
import { runCommand, runCommandAsync, evaluate, peaksOf, costsOf, planOnScreen } from '../src/workspace/logic/calcCommands.ts';
import { makeApi } from '../src/workspace/api.js';
import { workspaceActions } from '../src/state/workspace.ts';
import { loadKit } from './agent-harness.mjs';
import { startVariantSearch, searchOptions } from '../src/workspace/logic/rscSearch.ts';
import { bestOfDispatchVariants, readSpiderResourceModel } from '../src/analysis/parity/spiderRsc.ts';
import { runSpiderLevel, cpmForApp } from '../src/analysis/parity/spiderLevel.ts';
import { benchSpiderFile } from './spider-bench-synth.mjs';
import { effectivePriorities, phasePriorities, phaseValues, mapUrgencyToPrior } from '../src/workspace/logic/priorityModel.ts';
import { normalizeLimits, normalizeCalcOptions, normalizeRcsOptions, rcsMethod, rcsScriptLine, setResourceLevelling, levelledResources, p6Options, p6WhatIf, CALC_SUPPORT, RCS_SUPPORT, PROFILE_DIFFS } from '../src/workspace/logic/calcOptions.ts';
import { projectToXER } from '../src/io/xer.js';
import { startLevel } from '../src/workspace/logic/levelRun.ts';
import { setTeam, setTeamRule, teamsForEngine } from '../src/workspace/logic/crews.ts';
import { mainTree, MAIN } from '../src/workspace/logic/structures.ts';
import { limitsForEngine, limitPeriodsText } from '../src/workspace/logic/limitUse.ts';
import * as C from '../src/workspace/logic/costModel.js';
import * as M from '../src/workspace/logic/materials.js';
import { levelResults, withResourceLinks, withoutResourceLinks, storedResourceLinks, replayJ12051, storeSpiderResourceLinks, dropSpiderResourceLinks, spiderStoredLinks } from '../src/workspace/logic/levelResults.ts';
import { spiderAnalysis } from '../src/analysis/parity/api.ts';
import { limitStrip, LIMIT_STEPS, dcmaBands, timeUnits, rebandTable, portfolioView, normalizeProps, dayOf, isoOf, deadlineWdOf, finishDayOfWd, floatRows, criticalCount, thresholdCounts, riskClass, rebandRegister, newProjectPayload } from '../src/workspace/logic/projectProps.ts';
import { synthDayProject, runBench, BENCHES, hashRun, determinism, capacityRows, storageUsage, moneyCheck } from '../src/workspace/logic/perfMonitor.ts';
import { runBenchSearch, suiteChips } from '../src/workspace/logic/levelBench.ts';
import { levelFollowUps } from '../src/workspace/logic/levelRun.ts';
import { checkpointG1, referenceRows, SYNTHETIC_RSC, benchSynthetic, benchOpenProject, benchHouseA, benchPsplib, goalMeter, benchCsv, benchMarkdown } from '../src/workspace/logic/levelBench.ts';
import { thresholdCritical, reviewSettings, criticalSettings, applyReview, effectiveReview } from '../src/workspace/logic/critThreshold.ts';
import { scheduleOf } from '../src/analysis/quality/schedule.ts';
import { createCalcState, indicatorModel, staleNote } from '../src/workspace/logic/calcState.ts';
import { tr } from '../src/i18n/index.ts';
import { readFileSync, readdirSync } from 'node:fs';
import c04strings from '../src/i18n/ws/c04.json' with { type: 'json' };

// a headless App: the app's own state/*.js groups (scripts/agent-harness.mjs) plus the workspace commit path; one Undo step like the app
const kit = await loadKit();
const headless = (project, o) => {
  const app = kit.makeApp(project, o);
  for (const [k, f] of Object.entries(workspaceActions)) app[k] = f.bind(app);
  app.snapUndo = function (label) { this._undo = { label, project: this.project, baseline: this.baseline, leveled: this.leveled, before: this.span(this.curSchedule()) }; };
  return { app, api: makeApi(app) };
};

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };
const memStore = () => { const m = {}; return { get: (k, d) => (k in m ? JSON.parse(m[k]) : d), set: (k, v) => { m[k] = JSON.stringify(v); } }; };
const res = (code, number, x = {}) => ({ Code: code, Name: 'Res ' + code, Number: String(number), Calen: 'CAL', ...x });
const asg = (op, rc, number = 1, x = {}) => ({ OperCode: op, ResCode: rc, Number: String(number), Load: '100', ...x });

// a 5-day-week day-grid project: S (milestone) -> A 5 d (R x2) ; S -> B 5 d (R x2) ; A, B -> F (milestone). R capacity 3.
// CPM: A and B both days 0-4 -> R uses 4 > 3 on days 0,1,2,3,4 (5 res-days, peak 4, excess 1 a day), finish day 5 = 5 wd.
const H = 40, wk5 = [1, 1, 1, 1, 1, 0, 0];
const tiny = (over = {}) => ({
  key: 'custom', name: 'tiny', unit: 'wd', horizon: H, defaultCal: 'wd5', calendars: { wd5: E.makeCalendar('wd5', '5-day', wk5, 0, H) },
  resources: [{ id: 'R', name: 'Crew R', cap: 3, rate: 100 }],
  activities: [
    { id: 'S', name: 'Start', dur: 0, preds: [], req: {}, cal: 'wd5' },
    { id: 'A', name: 'Alpha', dur: 5, preds: [{ id: 'S', type: 'FS', lag: 0 }], req: { R: 2 }, cal: 'wd5' },
    { id: 'B', name: 'Beta', dur: 5, preds: [{ id: 'S', type: 'FS', lag: 0 }], req: { R: 2 }, cal: 'wd5' },
    { id: 'F', name: 'Finish', dur: 0, preds: [{ id: 'A', type: 'FS', lag: 0 }, { id: 'B', type: 'FS', lag: 0 }], req: {}, cal: 'wd5' },
  ],
  dayCost: 1000, deadlineWd: null, penaltyPerDay: 0, currency: '£', ...over,
});

// ================================================================ F10 calculation report
await t('F10 abort catalogue: a clean day-grid project passes every evaluated rule', () => {
  const r = checkAborts(tiny());
  eq(r.rules.map(x => x.id), ABORT_RULES, 'all nine abort rules are listed in catalogue order');
  eq(r.aborts.length, 0, 'no abort');
  eq(r.rules.filter(x => x.state === 'na').map(x => x.id), ['negProductivity', 'prodNoProductivity', 'hammockNoFinish', 'teamCalendar', 'prevVersionMissing'], 'rules the day grid cannot have are not evaluated, with a reason');
  ok(r.rules.filter(x => x.state === 'na').every(x => x.reason), 'every not-evaluated rule says why');
});
await t('F10 aborts: negative duration, negative quantity, link cycle name the objects', () => {
  const p = tiny();
  p.activities[1].dur = -2; p.activities[2].req = { R: -1 };
  p.activities[1].preds.push({ id: 'B', type: 'FS', lag: 0 }); p.activities[2].preds.push({ id: 'A', type: 'FS', lag: 0 });
  const r = checkAborts(p);
  const by = Object.fromEntries(r.rules.map(x => [x.id, x]));
  eq(by.negDuration.items.map(i => [i.ids, i.vals.dur]), [[['A'], -2]], 'A: negative duration -2');
  eq(by.negVolume.items.map(i => [i.ids, i.vals.what, i.vals.value]), [[['B'], 'R', -1]], 'B: negative quantity of R');
  eq(by.linkCycle.state, 'fail', 'the cycle is an abort');
  eq(by.linkCycle.items[0].ids.slice().sort(), ['A', 'B'], 'the loop names A and B');
  ok(/A → B → A|B → A → B/.test(by.linkCycle.items[0].vals.path), 'the loop path reads ' + by.linkCycle.items[0].vals.path);
  eq(r.aborts.length, 3, 'three aborts');
  const pf = checkAborts({ ...tiny(), ext: { F23: { portfolio: { member: true, name: '' } } } }).rules.find(x => x.id === 'portfolioNoPortfolio');
  eq(pf.state, 'fail', 'a portfolio member flag without a portfolio name (F23) is an abort');
  ok(!E.solveCPM(p).ok, 'cross-check: the engine itself refuses the cycle');
});
await t('F10 aborts on the Spider source: hammock without finish conditions, productivity without productivity, team calendar, negative workload', () => {
  const f = build({
    acts: [act('A', 16), act('B', 8), act('H', 0, { DPH: 'Hammock' }), act('P', 0, { DPH: 'Productivity', VolPlan: '120' }), act('Q', 0, { DPH: 'Productivity' }), act('D', 0, { DPH: 'Productivity', VolFact: '500', FactStart: '01/01/20  08:00:00', FactFin: '01/03/20  17:00:00', DurFact: '24' }), act('W', 8, { Calen: 'CAL' }), act('K', 8)],
    links: [link('A', 'B'), link('A', 'H'), link('B', 'H')],
    over: {
      calendars: [...build({ acts: [] }).calendars, { Code: 'WE', Name: 'Weekends only', WeekCode: 'WWE', Sat: '8', Sun: '8' }],
      weeks: [...build({ acts: [] }).weeks, { Code: 'WWE', Name: 'Weekends', Sat: '8', Sun: '8' }],
      resources: [res('R1', 1), res('RW', 1, { Calen: 'WE' })],
      assigns: [asg('W', 'RW'), asg('K', 'R1', 1, { WorkLoadPlan: '-4' })],
    },
  });
  const { project } = SP.spiderToProject(f);
  const by = Object.fromEntries(checkAborts(project).rules.map(x => [x.id, x]));
  eq(by.hammockNoFinish.items.map(i => i.ids[0]), ['H'], 'H has only start-side links (FS): no finish condition');
  eq(by.prodNoProductivity.items.map(i => [i.ids[0], i.vals.why]), [['P', 'assignment'], ['Q', 'volume']], 'P has volume but no assignment, Q has no volume; D is complete (FactFin), so it needs no plan volume (review F114)');
  eq(by.teamCalendar.items.map(i => [i.ids[0], i.vals.calendars]), [['W', 'CAL AND WE']], 'W: Mon-Fri activity calendar AND a weekend-only resource never work together');
  eq(by.negProductivity.items.map(i => [i.ids[0], i.vals.what, i.vals.value]), [['K', 'R1.WorkLoadPlan', -4]], 'K: negative workload');
  // cross-check with the minute engine: it detects the same empty calendar intersection (and falls back to the activity calendar)
  const net = networkFromSpider(f);
  ok(net.warnings.some(w => /never work at the same time/.test(w)), 'the minute CPM reports the same team calendar conflict');
});
await t('F10 warnings: overloads of the CPM, quantity above capacity, Spider notes', () => {
  const p = tiny(), cpm = E.solveCPM(p);
  const ov = overloadRows(p, cpm);
  eq(ov.map(o => [o.res, o.days, o.peak, o.excess, o.from, o.to]), [['R', 5, 4, 5, 0, 4]], 'R over capacity days 0..4: 5 res-days, peak 4 of 3, excess 5 unit-days');
  const w = checkWarnings(p, cpm, { cpm });
  const by = Object.fromEntries(w.rules.map(x => [x.id, x]));
  eq(by.overload.items[0].ids, ['A', 'B'], 'the overload names the activities that use R in that window');
  eq(by.overAssigned.state, 'pass', 'no single demand above capacity');
  const p2 = tiny(); p2.activities[1].req = { R: 5 };
  eq(checkWarnings(p2, E.solveCPM(p2), {}).rules.find(x => x.id === 'overAssigned').items.map(i => [i.ids[0], i.vals.need, i.vals.cap]), [['A', 5, 3]], 'A needs 5 of R, capacity 3');
  const lev = E.airl(p, E.makeOrder(p, 'LST'));
  eq(overloadRows(p, lev).length, 0, 'the AIRL levelled plan has no overload (B after A)');
  eq(lev.makespanWd, 10, 'cross-check: levelled finish 10 wd (A then B)');
});
await t('F10 run snapshot, delta, resolved warnings and the run log', () => {
  const p = tiny(), cpm = E.solveCPM(p);
  const w1 = checkWarnings(p, cpm, { cpm }).warnings;
  const s1 = snapshotRun(p, cpm, { kind: 'cpm', critical: cpm.critical, warnings: w1, ms: 0.42, at: 1 });
  eq([s1.finishWd, s1.critical, s1.overResDays, s1.cost], [5, 4, 5, 5000], 'CPM: 5 wd, 4 critical (S, A, B, F), 5 overloaded res-days, cost 5 wd x £1,000 + no idle = £5,000');
  const lev = E.airl(p, E.makeOrder(p, 'LST'));
  const s2 = snapshotRun(p, lev, { kind: 'level', critical: E.airlCritical(p, lev), warnings: checkWarnings(p, lev, {}).warnings, at: 2 });
  const c = E.computeCosts(p, lev);
  eq(s2.cost, Math.round(c.total * 100) / 100, 'levelled cost = engine computeCosts total');
  eq(runDelta(s1, s2), { finishWd: 5, cost: Math.round((c.total - 5000) * 100) / 100, critical: s2.critical - 4, overResDays: -5 }, 'delta vs the CPM run: +5 wd, cost difference, overloads -5');
  eq(resolvedKeys(s1, s2), w1.map(x => x.key), 'the overload warning is resolved by the levelled run');
  const log = createRunLog(memStore(), 'tiny', 3);
  for (let i = 0; i < 4; i++) log.push({ ...s1, at: i });
  eq(log.list().map(r => r.n), [2, 3, 4], 'the log keeps the last 3 runs and numbers them');
  log.push({ ...s1, status: 'aborted', at: 9 });
  eq([log.last().status, log.lastGood().n], ['aborted', 4], 'last = the aborted run, last good = run 4');
});

await t('F10/F19 commands: CPM, Level, Peaks, Costs on Riverside through the app engines', () => {
  const p = E.buildConstruction(), { app, api } = headless(p);
  const log = createRunLog(memStore(), 'riverside');
  const cpm = E.solveCPM(p);
  const r1 = runCommand(api, 'cpm', { chainPeaks: true, chainCosts: true }, { log });
  eq([r1.status, r1.kind, r1.finishWd], ['ok', 'cpm', cpm.makespanWd], 'CPM run: ok, finish = engine makespan ' + cpm.makespanWd + ' wd');
  ok(typeof r1.ms === 'number' && r1.ms >= 0, 'the run is timed (' + r1.ms + ' ms)');
  eq(r1.costs.total, Math.round(E.computeCosts(p, cpm).total * 100) / 100, 'chained costs = engine computeCosts on the CPM');
  eq(r1.peaks.map(x => x.res), ['LAB', 'EXC', 'PIL', 'CRP', 'STL', 'MEP'], 'chained peaks: one row per resource');
  const lab = r1.peaks.find(x => x.res === 'LAB');
  let pk = 0; for (let d = 0; d <= cpm.makespan; d++) pk = Math.max(pk, cpm.usage.LAB[d]);
  eq([lab.cap, lab.peakCpm], [8, pk], 'LAB capacity 8, CPM peak = the engine usage maximum ' + pk);
  ok(r1.overResDays > 0, 'the capacity-blind CPM overloads ' + r1.overResDays + ' res-days');
  const r2 = runCommand(api, 'level', {}, { log });
  const lev = E.airl(p, E.makeOrder(p, 'LST'));
  eq([r2.status, r2.kind, r2.finishWd, r2.overResDays], ['ok', 'level', lev.makespanWd, 0], 'Level: AIRL finish ' + lev.makespanWd + ' wd, no overload');
  eq(r2.critical, E.airlCritical(p, lev).size, 'levelled critical count = the engine airlCritical chain (' + r2.critical + ')');
  eq(runDelta(log.list()[0], log.list()[1]).finishWd, lev.makespanWd - cpm.makespanWd, 'delta vs the CPM run in wd');
  ok(resolvedKeys(log.list()[0], log.list()[1]).length > 0, 'levelling resolves the CPM overload warnings');
  const r3 = runCommand(api, 'cpm', { chainPeaks: false, chainCosts: false }, { log });
  eq([app.state.display, r3.finishWd, !!r3.peaks, !!r3.costs], ['cpm', cpm.makespanWd, false, false], 'CPM again: the CPM is displayed, chains off = no peaks / costs');
  eq(log.list().length, 3, 'three runs logged');
});
await t('review F114: demo with progress (.005) calculates; complete Productivity rows have no VolPlan', async () => {
  const { officialDemoFile } = await import('./fixtures.mjs');
  const sprjPath = officialDemoFile('spider/sprj/1km_road.005.sprj');
  const { readSchedule } = await import('../src/io/readSchedule.js');
  const buf = sprjPath ? readFileSync(sprjPath) : readFileSync(new URL('../public/uploads/solvarium-demo/corridor_5.json', import.meta.url));
  const { project } = await readSchedule(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), sprjPath ? '1km_road.005.sprj' : 'corridor_5.json', {});
  eq(checkAborts(project).aborts.length, 0, 'no abort on completed activities');
  const { api } = headless(project);
  const r1 = runCommand(api, 'cpm', {}, {}), r2 = runCommand(api, 'level', {}, {});
  ok(r1.status === 'ok' && r2.status === 'ok' && r1.finishWd > 0 && r2.finishWd >= r1.finishWd, 'CPM ' + r1.status + ' ' + r1.finishWd + ' wd, Level ' + r2.status + ' ' + r2.finishWd + ' wd');
});
await t('review F110: a crew whose make-up is above a resource Number is reported (overAssigned), not scheduled silently', () => {
  const f = build({ acts: [act('A', 8), act('B', 8)], over: { resources: [res('R1', 1)], resourcesMults: [{ Code: 'K', Name: 'Crew', ContentCodes: '2 R1 R 100' }], assignsResourcesMults: [{ OperCode: 'A', Code: 'K', Number: '1' }, { OperCode: 'B', Code: 'K', Number: '1' }] } });
  const { project } = SP.spiderToProject(f);
  const oa = checkWarnings(project, {}).rules.find(x => x.id === 'overAssigned');
  eq(oa.items.map(i => [i.ids[0], i.vals.res, i.vals.need, i.vals.cap]), [['A', 'R1', 2, 1], ['B', 'R1', 2, 1]], 'crew K = 2 x R1 on a 1-unit R1: both activities named');
  const fine = build({ acts: [act('A', 8)], over: { resources: [res('R1', 2)], resourcesMults: [{ Code: 'K', Name: 'Crew', ContentCodes: '2 R1 R 100' }], assignsResourcesMults: [{ OperCode: 'A', Code: 'K', Number: '1' }] } });
  eq(checkWarnings(SP.spiderToProject(fine).project, {}).rules.find(x => x.id === 'overAssigned').items.length, 0, 'R1 Number 2: no warning');
});
await t('F10/F19 commands: an abort stops the calculation and names the objects', () => {
  const p = E.buildConstruction(), { app, api } = headless(p);
  const bad = { ...p, activities: p.activities.map(a => (a.id === 'A14' ? { ...a, dur: -2 } : a)) };
  app.project = bad; // an imported version carrying a negative duration (a commit of this would be refused the same way)
  const before = app.baseline;
  const r = runCommand(api, 'cpm', {});
  eq([r.status, r.abortItems.map(a => [a.rule, a.ids[0], a.vals.dur])], ['aborted', [['negDuration', 'A14', -2]]], 'aborted: A14 negative duration -2');
  ok(app.baseline === before, 'nothing was recalculated');
  const rl = runCommand(api, 'level', {});
  ok(rl.status === 'aborted' && !app.leveled, 'Level is refused as well');
});
await t('F19 scope "Following date": the engine data-date floor, one Undo step', () => {
  const p = E.buildConstruction(), { app, api } = headless(p);
  const r = runCommand(api, 'cpm', { scope: 'afterDate', scopeDay: 10 });
  eq([r.status, app.project.dataDate], ['ok', 10], 'the project data date is day 10');
  ok(p.activities.every(a => app.baseline.S[a.id] >= 10), 'no activity starts before day 10 (engine data-date floor)');
  eq(app.baseline.makespan, E.solveCPM({ ...p, dataDate: 10 }).makespan, 'cross-check: the engine on the same project');
  ok(app._undo && app._undo.project === p, 'Undo returns to the project before the scope change');
});
await t('F10 progress: CPM, peaks and costs run in steps, report their progress and can be cancelled (SP-17-38)', async () => {
  const p = E.buildConstruction();
  // the same record as the one-go run
  for (const cmd of ['cpm', 'peaks', 'costs']) {
    const a = headless(p), b = headless(p);
    const sync = runCommand(a.api, cmd, {});
    const seen = [];
    const h = runCommandAsync(b.api, cmd, {}, { onProgress: (x) => seen.push(x) });
    const run = await h.promise;
    eq([run.status, run.finishWd, run.cmd, !!run.peaks, !!run.costs], [sync.status, sync.finishWd, sync.cmd, !!sync.peaks, !!sync.costs], cmd + ': the stepped run gives the record of the one-go run');
    ok(seen.length >= 2 && seen.every((x, i) => i === 0 || x.pct >= seen[i - 1].pct) && seen[seen.length - 1].pct <= 100, cmd + ': ' + seen.length + ' progress steps, rising');
  }
  // Cancel at the first step: nothing recorded, nothing changed
  const { app, api } = headless(p), log = createRunLog(memStore(), 'c');
  const h = runCommandAsync(api, 'cpm', {}, { log, onProgress: () => h.cancel() });
  const r = await h.promise;
  ok(r && r.cancelled === true && log.list().length === 0, 'Cancel: the run is discarded and not recorded');
  // Cancel after the scope commit puts the data date back (one Undo)
  const x = headless(p), dd0 = x.app.project.dataDate | 0;
  x.app.undo = function () { const u = this._undo; this.project = u.project; this.baseline = u.baseline; }; // the headless App has no history tracker: the snapshot the commit took is the Undo
  let n = 0; const h2 = runCommandAsync(x.api, 'cpm', { scope: 'afterDate', scopeDay: 10 }, { onProgress: () => { if (++n === 2) h2.cancel(); } });
  const r2 = await h2.promise;
  ok(r2.cancelled === true && (x.app.project.dataDate | 0) === dd0, 'Cancel after the scope step restores the data date (' + dd0 + ')');
  // an abort is reported without a cancel path
  const bad = { ...p, activities: p.activities.map(a => (a.id === 'A14' ? { ...a, dur: -2 } : a)) };
  const y = headless(p); y.app.project = bad;
  const r3 = await runCommandAsync(y.api, 'cpm', {}).promise;
  eq(r3.status, 'aborted', 'an abort still ends the stepped run with the aborted record');
});
await t('F25 footer calculation indicator: idle, calculating with Cancel, edited with auto-recalc', () => {
  let nowT = 1000;
  const cs = createCalcState({ now: () => nowT });
  const seen = []; const un = cs.subscribe(() => seen.push(cs.get().status));
  let m = indicatorModel(cs.get(), { autoRecalc: true, now: nowT });
  eq(m.kind, 'idle', 'nothing calculated yet: idle');
  cs.calculated({ kind: 'cpm', ms: 0.4, n: 30, at: 34867000 });
  m = indicatorModel(cs.get(), { autoRecalc: true, now: nowT });
  eq([m.kind, m.last.kind, m.last.ms, m.last.n, m.canCancel, m.dirty], ['idle', 'cpm', 0.4, 30, false, false], 'idle after a run: the last-run stamp (CPM 0.4 ms, 30 activities)');
  let cancelled = 0;
  cs.begin({ label: 'rcs', n: 5000, cancel: () => cancelled++ });
  nowT += 2700;
  m = indicatorModel(cs.get(), { autoRecalc: true, now: nowT });
  eq([m.kind, m.label, m.n, m.elapsedS, m.canCancel], ['calculating', 'rcs', 5000, 2.7, true], 'calculating: RCS, 5,000 activities, 2.7 s, Cancel available');
  cs.progress(40); eq(cs.get().pct, 40, 'progress is kept');
  cs.cancel(); eq(cancelled, 1, 'Cancel calls the run\'s cancel');
  cs.end(); eq(cs.get().status, 'idle', 'the run ended');
  // an edit with auto-recalc on is recalculated at once: no dirty flag; with it off the footer says edited
  cs.edited({ autoRecalc: true, ms: 0.3, n: 31, at: 1 });
  eq([cs.get().dirty, cs.get().last.ms, cs.get().last.n], [false, 0.3, 31], 'auto-recalc on: an edit re-runs the CPM and stamps it');
  cs.edited({ autoRecalc: false, ms: 0.3, n: 32, at: 2 });
  m = indicatorModel(cs.get(), { autoRecalc: false, now: nowT });
  eq([m.kind, m.dirty, m.last.n], ['edited', true, 31], 'auto-recalc off: edited, the stamp still shows the last calculation (31 activities)');
  cs.calculated({ kind: 'cpm', ms: 0.5, n: 32, at: 3 });
  eq(indicatorModel(cs.get(), { autoRecalc: false, now: nowT }).kind, 'idle', 'running the calculation clears the edited flag');
  eq(staleNote(cs.get(), tr), null, 'review stale-KPI: no note while nothing failed');
  cs.fail({ kind: 'level', error: 'link cycle A → B' });
  eq(staleNote(cs.get(), tr), 'Last calculation LEVEL aborted: link cycle A → B. The KPIs show the last good run until a calculation finishes.', 'an abort marks the KPIs as the last good run, with the reason');
  cs.calculated({ kind: 'cpm', ms: 0.5, n: 32, at: 4 });
  eq(staleNote(cs.get(), tr), null, 'the next finished calculation clears the note');
  eq(indicatorModel({ ...cs.get(), status: 'calculating', since: 0, label: 'cpm' }, { autoRecalc: true, now: 400 }).elapsedS, 0.4, 'elapsed seconds are read from the clock');
  ok(seen.length >= 6, 'listeners are told of every change (' + seen.length + ')');
  un(); cs.calculated({ kind: 'cpm', ms: 1, n: 1, at: 4 });
  ok(seen.length >= 6, 'a removed listener hears nothing more');
});
await t('F18 / F19: chained peaks and costs, output toggles, fill reason of delay, the G1 checkpoint and the reference table', () => {
  const p = E.buildConstruction();
  const a = headless(p), b = headless(p);
  const lv = runCommand(a.api, 'level', {});
  ok(lv.peaks && lv.costs && lv.costs.total > 0, 'Level: peaks and costs are chained by default (Calculate peaks / Calculate costs)');
  const lv2 = runCommand(b.api, 'level', { chainPeaks: false, chainCosts: false });
  ok(!lv2.peaks && !lv2.costs, 'Level with both switched off: no peaks, no costs recorded');
  const base = normalizeRcsOptions(null);
  eq(base.output, { detailed: false, compare: false }, 'RCS output toggles default off (peaks and costs are the F19 chain flags)');
  eq(normalizeRcsOptions({ output: { detailed: true, compare: 'x', split: true } }).output, { detailed: true, compare: false }, 'bad output values fall back; the unsupported split is never stored');
  eq(levelFollowUps(base, { fillDelay: true }), [{ do: 'gantt', key: 'whyCol', value: true }], 'Fill reason of delay: the Gantt reason column (F53) is switched on after a levelling');
  eq(levelFollowUps(base, { fillDelay: false }), [], 'without it nothing is switched on');
  eq(levelFollowUps(normalizeRcsOptions({ output: { detailed: true, compare: true } }), { fillDelay: false }), [{ do: 'open', id: 'F53', props: { tab: 'detail' } }, { do: 'gantt', key: 'showCompared', value: true }, { do: 'gantt', key: 'compareKey', value: 'baseline' }], 'Detailed schedule opens the F53 detail; Update comparison with baseline puts the CPM ghost on the Gantt');
  eq(CALC_SUPPORT.fillDelay, 'yes', 'Fill reason of delay is wired, not "always"');
  // G1: House A s1 82 wd / R$502,094.40
  const ok1 = checkpointG1({ wd: 82, cost: 502094.4 });
  eq([ok1.met, ok1.target.days, ok1.target.cost, ok1.dDays, ok1.dCost], [true, 82, 502094.4, 0, 0], 'G1: 82 wd and R$502,094.40 met');
  const bad = checkpointG1({ wd: 84, cost: 500000 });
  eq([bad.met, bad.dDays, bad.dCost], [false, 2, -2094.4], 'G1: 2 wd more and R$2,094.40 less is not met');
  // the six reference rows of the board, with the CHECK column
  const ref = referenceRows();
  eq(ref.map(r => [r.scen, r.method, r.days, r.check]), [['s2', 'standard', 124, 'bound'], ['s2', 'advanced', 124, 'bound'], ['s2', 'alapStart', 118, 'pct5'], ['s2', 'asapStartDesc', 129, 'pct5'], ['s3', 'optimization', 110, 'bound'], ['s3', 'optimizationPlus', 110, 'bound']], 'reference table: 6 House A rows with the tolerance of each');
});
await t('F18 priority page: effective priority = max(own, successors), phase priorities, ARCL urgency onto Prior', () => {
  const wk = [1, 1, 1, 1, 1, 0, 0], H = 40;
  const A = (id, preds, extra = {}) => ({ id, name: id, dur: 2, preds: preds.map(x => ({ id: x, type: 'FS', lag: 0 })), req: {}, cal: 'c', ...extra });
  const p = { key: 'x', name: 'x', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'c', wk, 0, H) }, resources: [], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '',
    activities: [A('A12', [], { priority: 20, wbs: 'Sup' }), A('A14', ['A12'], { priority: 10, wbs: 'Sup' }), A('A16', ['A14'], { priority: 90, wbs: 'Sup' }), A('B', ['A12'], { wbs: 'Env' })] };
  const ep = effectivePriorities(p);
  eq([ep.get('A12'), ep.get('A14'), ep.get('A16'), ep.get('B')].map(x => [x.own, x.eff]), [[20, 90], [10, 90], [90, 90], [0, 0]], 'effective = max(own, successors): A12 20 -> 90, A14 10 -> 90, A16 90, B none');
  const cyc = effectivePriorities({ ...p, activities: [A('X', ['Y'], { priority: 5 }), A('Y', ['X'], { priority: 7 })] });
  ok(cyc.get('X').eff >= 5 && cyc.get('Y').eff >= 7, 'a loop in the logic does not hang the table');
  eq(phasePriorities({ ...p, ext: { F21: { attrs: { struct_main: {} } } } }).every(x => x.priority == null), true, 'no phase priority set: none shown');
  // ARCL urgency (1 low .. 3 high) onto Prior
  eq(mapUrgencyToPrior(p), null, 'a project without urgency levels has nothing to map');
  const dom = { ...p, domain: { kind: 'surgery', urgency: { A12: 3, B: 1 } } };
  const m = mapUrgencyToPrior(dom);
  eq([m.n, m.edited.activities.find(a => a.id === 'A12').priority, m.edited.activities.find(a => a.id === 'B').priority, m.edited.activities.find(a => a.id === 'A14').priority], [2, 3, 1, 10], 'urgency 3 and 1 become Prior 3 and 1 on those two activities; the others are untouched');
});
await t('F19 commands on the Spider profile: Spider minute CPM and Spider RSC', () => {
  // S -> A 16 h (R1) -> C 8 h ; S -> B 8 h (R1) -> D 8 h ; R1 capacity 1 (scripts/test-spider-ui.mjs hand-computed: RSC finish Fri 17:00)
  const f = build({
    acts: [act('S', 0), act('A', 16), act('B', 8), act('C', 8), act('D', 8), act('E', 8)],
    links: [link('S', 'A'), link('S', 'B'), link('A', 'C'), link('B', 'D'), link('C', 'E'), link('D', 'E')],
    over: { resources: [res('R1', 1)], assigns: [asg('A', 'R1'), asg('B', 'R1')] },
  });
  const { project } = SP.spiderToProject(f);
  const { app, api } = headless(project, { custom: true });
  eq(app.calcProfile(), 'spider', 'the Spider profile is the default with a Spider source');
  const r1 = runCommand(api, 'cpm', {});
  ok(r1.status === 'ok' && /Spider minute CPM/.test(r1.engine), 'CPM run on the Spider minute CPM: ' + r1.engine);
  eq(r1.finishText, app.spiderHeadline('cpm').finishText, 'finish = the Spider CPM finish ' + r1.finishText);
  const r2 = runCommand(api, 'level', { level: { field: 'start', direction: 'asc', variant: 'advance' } });
  ok(r2.status === 'ok' && /Spider RSC/.test(r2.engine), 'Level runs Spider RSC: ' + r2.engine);
  const run = app.spiderRunOf(app.leveled);
  ok(!!run && r2.finishText === app.spiderHeadline('rsc').finishText, 'finish = the RSC run finish ' + r2.finishText);
  eq(r2.overResDays, 0, 'the levelled plan has no overload on the Spider capacities');
});

// ================================================================ F18 run control (sliced best of variants)
const pump = () => { const q = []; return { defer: (f) => q.push(f), run(max = 1e6) { let n = 0; while (q.length && n++ < max) q.shift()(); }, q }; };
await t('F18 sliced variant search = bestOfDispatchVariants; Cancel keeps the best so far; the time budget stops it', () => {
  const { project } = SP.spiderToProject(benchSpiderFile(48, 3));
  const net = networkFromSpider(project.spiderSource, { unit: 1000 }), model = readSpiderResourceModel(project.spiderSource);
  const ref = bestOfDispatchVariants(net, model, {});
  const P = pump(); let out = null, prog = 0;
  startVariantSearch(project, { defer: P.defer, onProgress: () => prog++, onDone: (o) => { out = o; } });
  P.run();
  eq([out.best.name, out.best.workingUnits], [ref.best.name, ref.best.workingUnits], 'full run: the same best variant ' + out.best.name + ' (' + out.best.hours.toFixed(2) + ' h)');
  eq(out.variants.map(v => [v.name, v.workingUnits]), ref.variants.map(v => [v.name, v.workingUnits]), 'every variant scores the same as the engine (10 variants)');
  eq([prog, out.cancelled, out.timedOut], [10, false, false], 'ten progress reports, not cancelled');
  const lv = runSpiderLevel(project, searchOptions(out.best));
  eq(lv.finish, ref.best.res.finish, 'applying the best variant as an Advance run reproduces its schedule');
  const P2 = pump(); let out2 = null;
  const h = startVariantSearch(project, { defer: P2.defer, onDone: (o) => { out2 = o; } });
  P2.run(3); h.cancel();
  const first3 = ref.variants.slice(0, 3).reduce((b, v) => (!b || v.workingUnits < b.workingUnits ? v : b), null);
  eq([out2.cancelled, out2.done, out2.best.name], [true, 3, first3.name], 'Cancel after 3 variants keeps the best of those 3: ' + first3.name);
  let clock = 0; const P3 = pump(); let out3 = null;
  startVariantSearch(project, { defer: P3.defer, budgetMs: 2500, clock: () => (clock += 1000), onDone: (o) => { out3 = o; } });
  P3.run();
  ok(out3.timedOut && out3.done < 10 && out3.best, 'a 2.5 s budget on a 1 s/variant clock stops after ' + out3.done + ' variants with a best kept');
  // RCS-011: Spider has no time budget; none (the default) means the clock never changes the result
  let clock0 = 0; const P4 = pump(); let out4 = null;
  startVariantSearch(project, { defer: P4.defer, budgetMs: 0, clock: () => (clock0 += 1e6), onDone: (o) => { out4 = o; } });
  P4.run();
  ok(!out4.timedOut && out4.done === 10 && out4.best.name === ref.best.name, 'no budget: all 10 variants run on any clock, the same best as bestOfDispatchVariants');
  eq([normalizeRcsOptions(null).budgetMs, normalizeRcsOptions({ budgetMs: 0 }).budgetMs, normalizeRcsOptions({ budgetMs: 5 }).budgetMs], [0, 0, 500], 'budget default 0 = none; a set budget is clamped to 0.5 s');
});

// ================================================================ F19 / F18 option records
await t('F19 options record: defaults, untrusted values, what SchedMate honours', () => {
  const d = normalizeCalcOptions(null);
  eq([d.scope, d.direction, d.chainPeaks, d.chainCosts, d.fillDelay, d.showBefore], ['afterDataDate', 'forward', true, true, true, false], 'defaults: following data date, forward, chain peaks + costs, fill reason of delay on');
  const n = normalizeCalcOptions({ scope: 'x', scopeDay: -3, direction: 'backward', p6: { lagCal: 'rcal_Successor', floatType: 'bad', criticalHours: 8 } });
  eq([n.scope, n.scopeDay, n.direction, n.p6], ['afterDataDate', null, 'backward', { lagCal: 'rcal_Successor', criticalHours: 8 }], 'bad values fall back, valid ones are kept');
  eq([CALC_SUPPORT.direction.backward, CALC_SUPPORT.adjustDurations, CALC_SUPPORT.fillDelay], ['yes', 'yes', 'yes'], 'backward scheduling is wired (Spider CPM, test above); duration adjustment is wired (test-adjust-mostlikely); fill reason of delay is wired (F53 column)');
});
await t('F18 options record, methods per profile, script line', () => {
  const r = normalizeRcsOptions({ method: 'optimization', field: 'alapStart', direction: 'desc', budgetMs: 5, levelRes: { R1: false, R2: true } });
  eq([r.method, r.field, r.direction, r.budgetMs, r.levelRes], ['optimization', 'alapStart', 'desc', 500, { R1: false }], 'budget clamped to 0.5 s, only unlevelled resources kept');
  eq([rcsMethod('standard', 'spider').run, rcsMethod('optimization', 'spider').run, rcsMethod('standard', 'day').run, rcsMethod('optimization', 'day').run, rcsMethod('advanced', 'day').run, rcsMethod('previous', 'spider').run],
    ['spider-advance', 'spider-variants', 'airl', 'airl-search', 'airl', null], 'Spider: Advance kernel / best of variants; day grid: AIRL pass / AIRL search / Advanced = the AIRL pass (test-prev-version.mjs); Previous version needs a version or a plan on screen');
  eq(rcsScriptLine({ method: 'optimization', field: 'alapStart', direction: 'asc' }), 'PROJSETSCHED(TYPE:OPTIM, DIRFORW:Y, PRIOR:AlapStart, ORDERASC:Y) ; PROJCALCSCHEDRES()', 'script equivalent line');
});
await t('F18 resources to level: Do not level = Spider f_UseInSched No, unlimited in the levelling', () => {
  // A 16 h and B 8 h both need R1 (capacity 1), from Mon 08:00: levelled B waits for A (or A for B); not levelled both start Mon 08:00
  const f = build({ acts: [act('A', 16), act('B', 8)], over: { resources: [res('R1', 1)], assigns: [asg('A', 'R1'), asg('B', 'R1')] } });
  const { project } = SP.spiderToProject(f);
  const lv = runSpiderLevel(project, {});
  eq(lv.links.length, 1, 'levelled: one generated resource dependency');
  const p2 = setResourceLevelling(project, { R1: false });
  ok(p2 !== project && p2.spiderSource.resources[0].f_UseInSched === 'No' && project.spiderSource.resources[0].f_UseInSched !== 'No', 'a new project, the original untouched');
  eq(levelledResources(p2), { R1: false }, 'levelledResources reads it back');
  const lv2 = runSpiderLevel(p2, {});
  eq([lv2.links.length, lv2.rows.get('A').S, lv2.rows.get('B').S], [0, Date.UTC(2024, 0, 1, 8), Date.UTC(2024, 0, 1, 8)], 'not levelled: no dependency, A and B both start Mon 08:00');
  ok(setResourceLevelling(p2, { R1: false }) === p2, 'no change returns the same project');
  eq(setResourceLevelling(p2, {}).spiderSource.resources[0].f_UseInSched, 'Yes', 'level again');
});
await t('F19 P6 options of an imported XER and the minute CPM with edited options', () => {
  const p = E.buildConstruction();
  const xer = projectToXER(p, E.solveCPM(p), { start: '2024-07-15' });
  const o = p6Options(xer);
  ok(o && o.rows.length >= 6, 'the file options are read (' + o.rows.map(r => r.key).join(', ') + ')');
  const w = p6WhatIf(xer, {});
  ok(w.file.ok && w.edited.finish === w.file.finish && w.edited.critical === w.file.critical, 'no edit: the same finish and critical count');
  const w2 = p6WhatIf(xer, { criticalHours: 100000 });
  eq([w2.edited.finish === w2.file.finish, w2.edited.critical], [true, p.activities.length], 'critical when float <= 100,000 h: every activity is critical, the finish does not move');
});

await t('F18 Level command: methods per profile, resources to level through the commit path, Cancel keeps the best', () => {
  const p = E.buildConstruction(), { app, api } = headless(p);
  let run = null;
  startLevel(api, { method: 'standard' }, { onDone: (r) => { run = r; } });
  const lev = E.airl(p, E.makeOrder(p, 'LST'));
  eq([run.status, run.engineRun, run.finishWd, run.overResDays], ['ok', 'airl', lev.makespanWd, 0], 'day grid Standard = one AIRL pass, ' + lev.makespanWd + ' wd');
  let un = null; startLevel(api, { method: 'previous' }, { onDone: (r) => { un = r; } });
  eq([un.status, un.engineRun], ['ok', 'airl'], 'Previous version on the day grid replays the plan on screen (the Standard run above); with nothing to start from it is unsupported: test-prev-version.mjs');
  // Spider: A 16 h + B 8 h on R1 (capacity 1), C 8 h after A
  const f = build({ acts: [act('A', 16), act('B', 8), act('C', 8)], links: [link('A', 'C')], over: { resources: [res('R1', 1)], assigns: [asg('A', 'R1'), asg('B', 'R1')] } });
  const { project } = SP.spiderToProject(f);
  const h2 = headless(project, { custom: true });
  let r1 = null; startLevel(h2.api, { method: 'advanced', field: 'start', direction: 'asc' }, { onDone: (r) => { r1 = r; } });
  ok(r1.status === 'ok' && r1.engineRun === 'spider-advance' && !!h2.app.spiderRunOf(h2.app.leveled), 'Spider Advanced = the Spider RSC kernel');
  const ref = runSpiderLevel(project, { field: 'start', direction: 'asc' });
  eq(h2.app.spiderRunOf(h2.app.leveled).finish, ref.finish, 'same finish as runSpiderLevel');
  let r2 = null; startLevel(h2.api, { method: 'advanced', levelRes: { R1: false } }, { onDone: (r) => { r2 = r; } });
  eq(h2.app.project.spiderSource.resources[0].f_UseInSched, 'No', 'Do not level R1 is committed to the Spider source');
  const run2 = h2.app.spiderRunOf(h2.app.leveled);
  eq([run2.links.length, run2.rows.get('B').S], [0, Date.UTC(2024, 0, 1, 8)], 'R1 unlimited: no resource dependency, B starts Mon 08:00 with A');
  ok(h2.app.toasts.some(x => /Resources to level/.test(x)), 'the change went through the commit path (toast with one Undo step)');
  const P = pump(); let r3 = null, progress = [];
  const hd = startLevel(h2.api, { method: 'optimization', levelRes: {} }, { onProgress: (x) => progress.push(x.pct), onDone: (r) => { r3 = r; } }, { defer: P.defer });
  eq(hd.mode, 'slices', 'Optimization on the Spider profile runs the variants in slices');
  P.run(2); hd.cancel();
  ok(r3 && r3.status === 'ok' && r3.cancelled && r3.variantsDone === 2 && progress.length === 2, 'Cancel after 2 of 10 variants: the best so far (' + (r3 && r3.picked) + ') is applied');
  const P2 = pump(); let r4 = null;
  startLevel(h2.api, { method: 'optimizationPlus' }, { onDone: (r) => { r4 = r; } }, { defer: P2.defer }); P2.run();
  const run4 = h2.app.spiderRunOf(h2.app.leveled);
  ok(r4.status === 'ok' && !r4.cancelled && run4.picked, 'run to the end: the app plan is labelled best of variants (' + run4.picked.field + ' ' + run4.picked.direction + ')');
});

// ================================================================ F44 levelling results
await t('F44 AIRL plan: resource dependency, delay reason, RC float, RCP, assignment floats, unlimited copy, determinism', () => {
  const p = tiny(), { app, api } = headless(p);
  ok(levelResults(app) === null, 'no levelled plan: nothing to report');
  app.runLevel(false);
  const r = levelResults(app);
  eq([r.mode, r.finish.wd, r.cpm.wd], ['airl', 10, 5], 'AIRL 10 wd against CPM 5 wd');
  eq(r.links.map(l => [l.from, l.to, l.resource, l.gap]), [['A', 'B', 'R', 0]], 'one resource dependency A -> B on R, no gap');
  eq(r.delays.map(d => [d.id, d.delay, d.resource, d.blocker]), [['B', 5, 'R', 'A']], 'B delayed 5 wd by A on R');
  eq(r.rows.map(x => [x.id, x.cpmTf, x.rcTf, x.rcCritical]), [['S', 0, 0, true], ['A', 0, 0, true], ['B', 0, 0, true], ['F', 0, 0, true]], 'RC float 0 on the chain S-A-B-F (logic + the dependency)');
  eq(r.rcp, ['S', 'A', 'B', 'F'], 'Resource Critical Path in start order');
  eq(r.assign.map(x => [x.id, x.res, x.float]), [['A', 'R', 0], ['B', 'R', 0]], 'assignment floats: A is followed by B on R at once, B ends the chain');
  ok(r.unlimited.equal, 'unlimited copy: no dependency and its RCP equals the CPM critical path');
  ok(r.determinism.identical, 'the plan order replays identically through plain airl()');
  const linked = withResourceLinks(p, r.links);
  eq(E.solveCPM(linked).makespanWd, 10, 'as logic links the CPM reproduces the levelled 10 wd');
  eq(storedResourceLinks(linked), [{ from: 'A', to: 'B' }], 'the added link is flagged as a resource link');
  eq(E.solveCPM(withoutResourceLinks(linked, [{ from: 'A', to: 'B' }])).makespanWd, 5, 'Disable removes it: back to 5 wd');
  const c = api.commit(linked, 'Resource links'); ok(c.ok && storedResourceLinks(app.project).length === 1, 'committed through the one commit path');
});
await t('F44 resource links reach the XER as links (the XER column)', () => {
  const p = E.buildConstruction();
  const preds = (proj) => { const x = projectToXER(proj, E.solveCPM(proj), { start: '2024-07-15' }); const i = x.indexOf('TASKPRED'), rows = x.slice(i).replace(/\r/g, '').split('\n').slice(2); return rows.filter(l => l.startsWith('%R')).length; };
  const q = withResourceLinks(p, [{ from: 'A4', to: 'A5' }, { from: 'A7', to: 'A8' }]);
  eq(preds(q), preds(p) + 2, 'two stored resource links add two TASKPRED rows to the P6 export');
  eq(preds(withoutResourceLinks(q, [{ from: 'A4', to: 'A5' }])), preds(p) + 1, 'Disable takes its row out again');
});
await t('F44 Spider RSC plan: generated dependency, delay in hours, RC float, unlimited copy (scripts/test-spider-ui.mjs hand-computed plan)', () => {
  const f = build({
    acts: [act('S', 0), act('A', 16), act('B', 8), act('C', 8), act('D', 8), act('E', 8)],
    links: [link('S', 'A'), link('S', 'B'), link('A', 'C'), link('B', 'D'), link('C', 'E'), link('D', 'E')],
    over: { resources: [res('R1', 1)], assigns: [asg('A', 'R1'), asg('B', 'R1')] },
  });
  const { project } = SP.spiderToProject(f);
  const { app } = headless(project, { custom: true });
  app.spiderLevelRun({ field: 'start', direction: 'asc', variant: 'advance' });
  const r = levelResults(app);
  eq([r.mode, r.finish.h, r.cpm.h], ['spider-rsc', 40, 32], 'levelled 40 working hours (Mon 08:00 - Fri 17:00) against the CPM 32 h');
  eq(r.links.map(l => [l.from, l.to, l.resource]), [['B', 'A', 'R1']], 'generated dependency B -> A on R1');
  eq(r.delays.map(d => [d.id, d.delay, d.blocker]), [['A', 8, 'B']], 'A delayed 8 working hours, held by B');
  const tf = Object.fromEntries(r.rows.map(x => [x.id, x.rcTf]));
  eq([tf.A, tf.B, tf.C, tf.E, tf.D], [0, 0, 0, 0, 16], 'RC float 0 on B-A-C-E, D 16 h (Tue 17:00 to Fri 08:00)');
  ok(['A', 'C', 'E'].every(x => r.rcp.includes(x)) && r.rcp.indexOf('A') < r.rcp.indexOf('C') && !r.rcp.includes('D'), 'RCP ' + r.rcp.join(' ') + ' in start order, D not on it');
  eq(r.assign.map(x => [x.id, x.res, x.float]), [['A', 'R1', 0], ['B', 'R1', 0]], 'assignment floats on R1: B hands over to A at once');
  ok(r.unlimited.equal, 'R1 not levelled: no dependency, RCP = Spider CPM critical path (' + r.unlimited.cpm.join(' ') + ')');
  ok(r.determinism.identical, 'levelled again with the same options: identical dates');
  // store the generated dependency the way Spider does (f_ResourLink = Yes, not used in scheduling), through the commit path
  const cpmFinish = spiderAnalysis(app.project).finish;
  const stored = storeSpiderResourceLinks(app.project, r.links);
  eq(spiderStoredLinks(stored), [{ from: 'B', to: 'A' }], 'stored in the Spider source as a resource link');
  ok(storeSpiderResourceLinks(stored, r.links) === stored, 'storing twice adds nothing');
  const c = headless(project, { custom: true }); // a fresh app on the original project
  const res1 = c.api.commit(stored, 'Resource links');
  ok(res1.ok && spiderStoredLinks(c.app.project).length === 1, 'committed: the link is on the open project');
  const a2 = spiderAnalysis(c.app.project);
  eq([a2.finish, a2.stale], [cpmFinish, false], 'the Spider CPM ignores it (same finish) and the view is not stale');
  eq(networkFromSpider(c.app.project.spiderSource).resourceLinks.length, 1, 'the next levelling reads it (net.resourceLinks)');
  eq(spiderStoredLinks(dropSpiderResourceLinks(stored, [{ from: 'B', to: 'A' }])), [], 'Disable removes it again');
});
await t('F44 / F41 engine invariant: the stored order replays j12051_2 to 227 d through plain airl()', () => {
  const sm = readFileSync(new URL('../public/uploads/j12051_2.sm', import.meta.url), 'utf8');
  const bo = JSON.parse(readFileSync(new URL('../public/best-order-227.json', import.meta.url), 'utf8'));
  eq(replayJ12051(E, sm, bo.order), { mk: 227, ok: true }, '227 d, audit clean');
});

// ================================================================ F41 levelling benchmark vs Spider
await t('F41 run controls: effort, seed, stop at bound, the suite chips and the on-demand search rows', () => {
  const j30 = E.buildJ30();
  const a = runBenchSearch(E, j30, { seed: 12, effort: 'quick', stopAt: 43 });
  eq([a.mk, a.stoppedAtBound], [43, true], 'j301_1: the search reaches the optimum 43 and stops at the bound');
  ok(a.evals <= a.total && a.evals > 0, 'it stopped early: ' + a.evals + ' of ' + a.total + ' evaluations');
  const b = runBenchSearch(E, j30, { seed: 12, effort: 'quick', stopAt: null, iters: 600 });
  eq([b.stoppedAtBound, b.evals], [false, b.total], 'without stop at bound it runs every evaluation of the effort');
  ok(b.mk >= 43, 'never below the proven optimum (' + b.mk + ')');
  const c = runBenchSearch(E, j30, { seed: 12, effort: 'quick', stopAt: null, iters: 600 });
  eq([c.mk, c.order.join()], [b.mk, b.order.join()], 'same seed, same effort: the identical best order');
  ok(runBenchSearch(E, j30, { seed: 12, effort: 'quick', stopAt: null, iters: 100 }).total < runBenchSearch(E, j30, { seed: 12, effort: 'deep', stopAt: 0, iters: null, budgetMs: 1 }).total, 'deep effort plans more evaluations than a short one');
  // the board rows and chips
  const rows = [
    ...benchSynthetic(), ...benchHouseA(null, null),
    ...benchPsplib({ tests: [{ name: 'Ordering search improves', pass: true, got: '43' }, { name: 'best order replays identically', pass: true, got: 'identical' }], j227: { mk: 227, ok: true }, runs: { j120w: { mk: 226, evals: 100, total: 100 } } }),
  ];
  const w = rows.find(r => r.id === 'j120w');
  eq([w.result, w.ours.days], ['pass', 226], 'the warm-started search row passes at 226 d (<= 227)');
  eq(benchPsplib({ tests: [], j227: null, runs: { j120w: { mk: 230, evals: 1, total: 1 } } }).find(r => r.id === 'j120w').result, 'fail', 'a search result worse than the stored order fails');
  eq(benchPsplib({ tests: [], j227: null }).find(r => r.id === 'j120w').result, 'skip', 'not run yet: skip');
  eq(benchPsplib({ tests: [], j227: null, runs: { j30: { mk: 43, evals: 5, total: 5 } } }).find(r => r.id === 'j30').result, 'pass', 'a j30 run that reaches 43 passes');
  const chips = suiteChips(rows);
  eq(chips.map(x => x.id), ['s1', 's2', 's3', 'ham', 'psplib'], 'the five suites of the board');
  eq(chips.find(x => x.id === 'psplib'), { id: 'psplib', pass: 4, total: 4, skip: 0 }, 'PSPLIB 4/4');
  eq(chips.find(x => x.id === 's2'), { id: 's2', pass: 0, total: 4, skip: 4 }, 'House A s2 4 rows, all skipped without the file');
});
await t('F41 synthetic Spider RSC exports: SchedMate reproduces the stored levelled dates (hand-computed)', () => {
  const rows = benchSynthetic();
  eq(rows.map(r => [r.id, r.result, r.ours.hours, r.spider.hours]), [['syn-a', 'pass', 32, 32], ['syn-b', 'pass', 16, 16]], 'both exports reproduced: 32 h and 16 h, every activity within 0.5 h');
  ok(/4 \/ 4/.test(rows[0].note) && /2 \/ 2/.test(rows[1].note), 'notes: ' + rows.map(r => r.note).join(' | '));
  // the Prior fixture is meaningful: without the priority the tie goes the other way and the stored dates are missed
  const j = JSON.parse(JSON.stringify(SYNTHETIC_RSC[1].json)); delete j.activities[1].Prior;
  const lv0 = runSpiderLevel(SP.spiderToProject(j).project, { field: 'start', direction: 'asc' });
  eq(lv0.rows.get('A').S, Date.UTC(2024, 0, 1, 8), 'without Prior = 10 on B the default levelling starts A first (the stored dates need the priority)');
  eq(benchOpenProject(SP.spiderToProject(SYNTHETIC_RSC[1].json).project).note.includes('alapFinish asc'), true, 'with it the default option (AlapFin ascending, least float) reproduces the file');
});
await t('F41 House A rows skip without the file; with a file they are levelled and scored with tolerances', () => {
  const ref = benchHouseA(null, 's2');
  ok(ref.length === 9 && ref.every(r => r.result === 'skip' && r.ours.days == null), 'nine reference rows, all SKIP without a fixture');
  const { project } = SP.spiderToProject(benchSpiderFile(40, 5)); // a stand-in file loaded as "s2": the mechanics, not House A numbers
  const rows = benchHouseA(project, 's2');
  const std = rows.find(r => r.id === 'cf-s2-std'), lv = runSpiderLevel(project, { field: 'start', direction: 'asc' });
  eq(std.ours.days, Math.round(lv.summary.durPlanD * 100) / 100, 'Standard row = Spider RSC (Start [ALAP] asc) project duration in days');
  eq(std.result, std.ours.days <= 124 ? 'pass' : 'fail', 'Standard is scored as a bound (<= 124 d)');
  ok(rows.find(r => r.id === 'cf-s3-opt').result === 'skip', 's3 rows stay SKIP when the loaded file is s2');
  ok(rows.filter(r => r.tol === 'cost2').every(r => r.result === 'skip') && rows.find(r => r.id === 'cf-s2-ham').note === 'cost', 'cost rows are never claimed (no Spider cost model)');
});
await t('F41 PSPLIB invariants, goal meter, CSV and Markdown', () => {
  const sm = readFileSync(new URL('../public/uploads/j12051_2.sm', import.meta.url), 'utf8');
  const bo = JSON.parse(readFileSync(new URL('../public/best-order-227.json', import.meta.url), 'utf8'));
  const ps = benchPsplib({ tests: E.runSelfTests(), j227: replayJ12051(E, sm, bo.order) });
  eq(ps.map(r => [r.id, r.result, r.ours.days]), [['j30', 'pass', 43], ['j120', 'pass', 227], ['j120w', 'skip', null], ['replay', 'pass', null]], 'j301_1 reaches 43, j12051_2 replays 227 d (Spider 249), the warm-started search waits to be run, the best order replays');
  const rows = [...benchSynthetic(), ...benchHouseA(null, 's2'), ...ps];
  const m = goalMeter(rows);
  eq([m.evaluated, m.pass, m.skip, m.pct, m.met], [5, 5, 10, 100, true], 'goal meter: 5 of 5 evaluated pass, 10 skipped, 100 %, met');
  eq(m.worst, { id: 'syn-a', pct: 0 }, 'worst against Spider: 0 % (the synthetic exports are matched; j12051_2 is 8.8 % shorter)');
  const fail = goalMeter([{ id: 'x', result: 'within', spider: { days: 100 }, ours: { days: 106 } }]);
  ok(!fail.met && fail.worst.pct === 6, 'a row 6 % longer than Spider misses the goal even when within its own tolerance');
  ok(benchCsv(rows).split('\n').length === rows.length + 2 && /"syn-a","synthetic"/.test(benchCsv(rows)), 'CSV: header + one line per row');
  ok(/Goal: 5 of 5 evaluated within tolerance \(100 %\), 10 skipped/.test(benchMarkdown(rows, m)), 'Markdown summary line');
});

// ================================================================ F23 project properties
await t('F23 properties record, dates, target finish and the live critical count', () => {
  const d = normalizeProps(null);
  eq([d.dataTime, d.critical, d.defaultDur, d.format.decimals, d.thresholds, d.risk.classes], ['08:00', { hours: 0, basis: 'finish' }, 5, 2, { highFloat: 44, upper: 20, average: 8 }, { vhigh: 80, high: 60, average: 40, low: 20 }], 'defaults: 08:00, critical if float <= 0 h (finish), 5 wd, 2 decimals, Upper 20 / Average 8, classes 80/60/40/20');
  eq(normalizeProps({ dataTime: '25:00', critical: { hours: -1, basis: 'start' }, format: { decimals: 9 } }).critical, { hours: 0, basis: 'start' }, 'bad values fall back');
  eq([dayOf('2024-07-22', '2024-07-15'), isoOf(7, '2024-07-15')], [7, '2024-07-22'], 'day index <-> date');
  const p = E.buildConstruction();
  // the deadline of Riverside is working day 105: 21 full weeks from Mon 15-Jul-24, the last working day is Fri 06-Dec-24 = day 144
  eq([finishDayOfWd(p, 105), isoOf(finishDayOfWd(p, 105), '2024-07-15'), deadlineWdOf(p, 144)], [144, '2024-12-06', 105], 'deadline 105 wd = Fri 06-Dec-24 and back');
  const cpm = E.solveCPM(p);
  eq(deadlineWdOf(p, cpm.makespan - 1), cpm.makespanWd, 'the CPM finish counts the same way as makespanWd (' + cpm.makespanWd + ' wd)');
  const { app } = headless(p);
  const rows = floatRows(app);
  eq(criticalCount(rows, { hours: 0, basis: 'finish' }), p.activities.filter(a => cpm.TF[a.id] <= 0).length, 'float <= 0 h: the engine critical count');
  eq(criticalCount(rows, { hours: 16, basis: 'finish' }), p.activities.filter(a => cpm.TF[a.id] <= 2).length, 'float <= 16 h = 2 wd of 8 h');
  const tc = thresholdCounts(rows, { highFloat: 44, upper: 20, average: 8 });
  eq(tc.upper, p.activities.filter(a => cpm.TF[a.id] > 20).length, 'activities above Upper 20 wd');
  eq([riskClass(85, d.risk.classes), riskClass(60, d.risk.classes), riskClass(10, d.risk.classes)], ['vhigh', 'high', 'vlow'], 'probability classes');
  eq(rebandRegister([{ prob: 10 }, { prob: 25 }, { prob: 45 }, { prob: 65 }, { prob: 85 }, { prob: 90, status: 'closed' }], d.risk.classes), { vhigh: 1, high: 1, average: 1, low: 1, vlow: 1 }, 'the register re-banded (closed risks left out)');
  eq(rebandRegister([{ prob: 45 }], { vhigh: 80, high: 40, average: 30, low: 20 }).high, 1, 'a class edit re-bands at once');
});
await t('F23 critical threshold is the one value the Gantt, DCMA and Dashboard read (F06 stays the fallback)', () => {
  const p = E.buildConstruction(), cpm = E.solveCPM(p);
  eq(normalizeProps(null).critical.basis, reviewSettings(null).basis, 'one default basis for the F23 dialog and the F06 review');
  ok(criticalSettings(p) === null, 'no record anywhere: the engine critical set stays in charge');
  const f23 = { ...p, ext: { F23: { critical: { hours: 8, basis: 'start' } } } };
  const s23 = thresholdCritical(f23, cpm);
  ok(s23 && s23.size === 16 && s23.has('A26'), 'F23 8 h widens the set to 16 (A26 has 1 wd of float)');
  const both = { ...p, ext: { F06: { thresholdH: 80, basis: 'start' }, F23: { critical: { hours: 8, basis: 'start' } } } };
  eq(thresholdCritical(both, cpm).size, 16, 'F23 wins over F06 when both are saved');
  const f06 = { ...p, ext: { F06: { thresholdH: 8, basis: 'start' } } };
  eq(thresholdCritical(f06, cpm).size, 16, 'F06 is the fallback when F23 has no critical value');
  eq(criticalSettings({ ...p, ext: { F23: { baseline: { version: '1' } }, F06: { thresholdH: 8 } } }).source, 'F06', 'an F23 record without a critical value (baseline only) does not hide F06');
  eq(scheduleOf(f23, cpm).acts.filter(a => a.crit).length, 16, 'DCMA: the quality schedule flags the same 16 critical activities');
  eq(scheduleOf(p, cpm).acts.filter(a => a.crit).length, cpm.critical.size, 'DCMA: no threshold = the engine set');
  const { app } = headless(f23);
  eq(app.critSet({ kind: 'cpm' }).size, 16, 'Gantt: critSet follows F23');
  // one writer for the threshold: the F06 window and the F19 Reserves page
  const w = applyReview(p, { thresholdH: 16, basis: 'start' });
  eq([w.ext.F06.thresholdH, w.ext.F23.critical, criticalSettings(w).source, effectiveReview(w).thresholdH], [16, { hours: 16, basis: 'start' }, 'F23', 16], 'applyReview writes the F06 record and the F23 critical value together');
  const u = applyReview(p, { unit: 'd' });
  eq([u.ext.F06.unit, u.ext.F23], ['d', undefined], 'a unit change leaves the project properties alone');
});
await t('F23 "if the limit were" strip, DCMA bands, time units, portfolio list and the per-risk re-band', () => {
  const p = E.buildConstruction(), cpm = E.solveCPM(p), { app } = headless(p), rows = floatRows(app);
  eq(LIMIT_STEPS, [0, 8, 16, 40, 80], 'the strip asks about 0, 8, 16, 40 and 80 hours');
  const strip = limitStrip(rows, 'start');
  eq(strip.map(x => x.n), [0, 8, 16, 40, 80].map(h => p.activities.filter(a => cpm.TF[a.id] * 8 <= h).length), 'each limit counts the activities whose float is at most that many hours (engine TF x 8 h)');
  eq(strip.map(x => x.n), [15, 16, 16, 22, 24], 'Riverside: 15 / 16 / 16 / 22 / 24, the numbers on the board');
  // DCMA bands: the metric set of the version with its pass and warn bands and where the project stands
  const bands = dcmaBands(p, cpm);
  ok(bands.length >= 8 && bands.every(b => b.name && ['pass', 'warn', 'fail', 'n/c', 'info'].includes(b.status)), 'DCMA bands: ' + bands.length + ' metrics, each with a name and a status');
  const share = bands.find(b => /critical path density/i.test(b.name)); // strict DCMA 14: #12 'Critical path test' has no bands
  ok(share && share.pass != null && share.warn != null, 'the critical path density row carries its pass and warn bands (' + (share && share.pass) + ' / ' + (share && share.warn) + ')');
  // time units: what the project says about hours per day, the contract and the money
  const tu = timeUnits(p);
  eq([tu.hpd, tu.deadline, tu.ld, tu.dayCost], [8, p.deadlineWd, p.penaltyPerDay, p.dayCost], 'time units: hours per day of the main calendar, deadline wd, LDs per wd, day cost');
  // the portfolio page lists the programme the project belongs to
  const pv0 = portfolioView(p);
  eq([pv0.members.length, pv0.name], [0, ''], 'no programme on the project: an empty list');
  const withProg = { ...p, ext: { F75: { name: 'Riverside programme', members: [{ id: 'm1', name: 'Quayside Annex', version: 'Update 1' }, { id: 'm2', name: 'Depot fit-out', version: 'Update 2' }], priority: { m1: 2, m2: 1 } } } };
  const pv = portfolioView(withProg);
  eq([pv.name, pv.members.map(m => m.name)], ['Riverside programme', ['Depot fit-out', 'Quayside Annex']], 'the programme members, ranked by their programme priority');
  // per-risk re-band: probability class %, impact coefficient, score = class % / 20 x coefficient, band with the limits (Upper 20, Average 8 -> 6)
  const rec = normalizeProps({ thresholds: { upper: 20, average: 6 } });
  const register = [
    { id: 'R6', name: 'Design change MEP', prob: 85, ml: 25 },
    { id: 'R3', name: 'Late steel delivery', prob: 80, ml: 12 },
    { id: 'R2', name: 'Piling rig breakdown', prob: 45, ml: 6 },
    { id: 'R4', name: 'Wet weather', prob: 62, weather: true },
    { id: 'R9', name: 'Closed', prob: 90, ml: 30, status: 'closed' },
  ];
  const rb = rebandTable(register, rec, { upper: 20, average: 8 });
  eq(rb.rows.map(r => [r.id, r.prob, r.coef, r.score, r.was, r.now]), [['R6', 80, 5, 20, 'upper', 'upper'], ['R3', 80, 4, 16, 'average', 'average'], ['R2', 40, 3, 6, 'low', 'average'], ['R4', 60, 2, 6, 'low', 'average']], 'per-risk table: P, I, score (class % / 20 x coefficient) and the band with the old and the new limits (closed risks left out)');
  eq(rb.changed, 2, '2 risks change band when Average goes from 8 to 6');
});
await t('F23 New project step: sw001 v1, data date 31/05/2010, target 01/07/2010, an empty plan with a root phase', () => {
  const p = newProjectPayload(E, { code: 'SW001', name: 'Teste de Marcos Decisorios', dataDate: '2010-05-31', targetDate: '2010-07-01' });
  eq([p.activities.length, p.activities[0].wbs, p.activities[0].dur], [1, 'Teste de Marcos Decisorios', 0], 'one root-phase milestone');
  eq(p.deadlineWd, 24, 'target finish Thu 01/07/2010 = working day 24 from Mon 31/05/2010 (5+5+5+5+4)');
  ok(E.solveCPM(p).ok, 'the engine solves it');
  const p7 = newProjectPayload(E, { code: 'SW002', name: 'Seven day', dataDate: '2010-05-31', targetDate: '2010-07-01', calendar: 'all7' });
  eq([p7.defaultCal, p7.deadlineWd, p7.activities[0].cal], ['all7', 32, 'all7'], 'main calendar 24/7: the target is counted in calendar days (31 days = working day 32 including the finish day), the root phase uses it');
  const q = newProjectPayload(E, { code: 'X', name: 'Wed start', dataDate: '2024-07-17' });
  eq([q.calendars.wd5.isWork[0], q.calendars.wd5.isWork[3], q.calendars.wd5.isWork[5]], [1, 0, 1], 'day 0 on a Wednesday: Saturday (day 3) off, Monday (day 5) working');
});

// ================================================================ F25 performance, capacity and determinism
await t('F25 synthetic project, benchmarks against budgets (measured here), determinism, capacity, storage, money', () => {
  const p1 = synthDayProject(E, 2000), p2 = synthDayProject(E, 2000);
  const links = p1.activities.reduce((k, a) => k + a.preds.length, 0);
  ok(p1.activities.length === 2000 && links > 2000 && links < 3200, '2,000 activities, ' + links + ' links (about 1.5 per activity)');
  ok(JSON.stringify(p1.activities) === JSON.stringify(p2.activities), 'seeded: the same project every time');
  ok(E.solveCPM(p1).ok && E.solveCPM(p1).makespan < p1.horizon, 'the engine solves it inside its horizon');
  const rv = runBench(E, 'riverside');
  eq([rv.n, rv.status], [30, 'within'], 'Riverside CPM: 30 activities, ' + rv.ms.max + ' ms');
  const c10 = runBench(E, 'cpm10k');
  ok(c10.n === 10000 && c10.status === 'within', 'CPM on 10,000 activities / ' + c10.links + ' links: ' + c10.ms.min + '-' + c10.ms.max + ' ms (budget 1 s, ' + c10.pct + ' %)');
  const ed = runBench(E, 'edit5k');
  ok(ed.status !== 'error' && typeof ed.ms.median === 'number', 'single-edit recalculation at 5,000: ' + ed.ms.min + '-' + ed.ms.max + ' ms (budget 50 ms: ' + ed.status + ')');
  const mn = runBench(E, 'minute2k');
  ok(mn.status !== 'error', 'minute CPM on 2,000 activities: ' + mn.ms.max + ' ms');
  const rc = runBench(E, 'rcs5k6');
  ok(rc.status !== 'error', 'AIRL 5,000 x 6 resources: ' + rc.ms.max + ' ms (budget 5 s: ' + rc.status + ')');
  let fake = 0; const slow = runBench(E, 'riverside', { clock: () => (fake += 2000), reps: 1 });
  eq(slow.status, 'over', 'a run over its budget is reported as over');
  const rw = E.buildConstruction(), d = determinism(E, rw, { runs: 3, iters: 120 });
  eq(d.map(x => [x.id, x.identical]), [['cpm', true], ['airl', true], ['search', true]], 'CPM, AIRL and the seeded search give identical schedules on 3 runs');
  const cpm = E.solveCPM(rw), ids = rw.activities.map(a => a.id);
  ok(hashRun(cpm, ids) !== hashRun({ ...cpm, S: { ...cpm.S, A30: cpm.S.A30 + 1 } }, ids), 'one date changed = another hash');
  const caps = capacityRows({ project: rw, state: { projRows: [1, 2, 3] } }, { cpm100k: true });
  eq(caps.map(c => [c.id, c.now, c.state]).slice(0, 5), [['activities', 30, 'tested'], ['resources', 6, 'untested'], ['userFields', null, 'no-model'], ['structures', null, 'no-model'], ['portfolio', 3, 'untested']], 'capacity table: now and state');
  const store = { k: { 'airl.projects.v1': 'x'.repeat(100), 'airl.scenarios.v1:a': 'yy', other: 'z' }, get length() { return Object.keys(this.k).length; }, key(i) { return Object.keys(this.k)[i]; }, getItem(k) { return this.k[k]; } };
  const su = storageUsage(store);
  eq([su.bytes, su.groups[0].prefix, su.groups[0].bytes], [2 * (16 + 100 + 19 + 2 + 5 + 1), 'airl.projects', 2 * 116], 'storage: UTF-16 bytes per key group');
  const m = moneyCheck(E, rw, E.airl(rw, E.makeOrder(rw, 'LST')));
  ok(m.exact && m.sum === m.total, 'money: time + idle + damages = total to the cent (' + m.total + ')');
});

// ================================================================ F19 / F18 wiring of the opt-in Spider engine options (wire-f19-f18)
// Hand calculation (CAL Mon-Fri 08:00-12:00 + 13:00-17:00; Monday 2024-01-01; data date Mon 08:00): A 16 h -> C 8 h, B 8 h with no successor.
//  ASAP: A Mon 08:00-Tue 17:00, C Wed 08:00-17:00 (finish Wed 17:00), B Mon 08:00-17:00.
//  ALAP (F19 asap = alap, no target): placed against the forward finish: B Wed 08:00 (it ends with the project), A and C as ASAP (critical).
//  Backward + DirTime Fri 2024-01-05 17:00 (Spider backward CPM, probes MODE02 / RSC33): the project starts at the earliest late start, Wed, and the forward pass runs from there:
//   A Wed 08:00-Thu 17:00, C Fri 08:00-17:00, and the parallel B at the project start Wed 08:00-17:00 (not at its late start).
const wireProj = (dirTime) => {
  const f = build({ acts: [act('A', 16), act('B', 8), act('C', 8)], links: [link('A', 'C')] });
  if (dirTime != null) f.project.DirTime = String(Math.floor(dirTime / 1000));
  return SP.spiderToProject(f).project;
};
const withF19 = (p, rec) => ({ ...p, ext: { ...(p.ext || {}), F19: rec } });
const pl = (a, c) => { const i = a.net.tasks.findIndex(x => x.code === c); return iso(a.res.placed.ES[i]) + ' > ' + iso(a.res.placed.EF[i]); };
await t('F19 -> Spider CPM: asap alap / backward + DirTime / restore broken reach net.options; absent or default = byte for byte', () => {
  const base = spiderAnalysis(wireProj());
  ok(!base.res.placed && base.net.options.direction === undefined && base.net.options.asap === undefined && base.net.options.restoreBroken === undefined, 'no F19 record: no placed dates, no option set');
  const dflt = spiderAnalysis(withF19(wireProj(), normalizeCalcOptions(null)));
  eq(JSON.stringify(dflt.rows), JSON.stringify(base.rows), 'the default F19 record (forward, ASAP, none) gives the same rows as no record');
  const alap = spiderAnalysis(withF19(wireProj(), { asap: 'alap' }));
  eq(pl(alap, 'B') + ' | ' + pl(alap, 'A') + ' | ' + pl(alap, 'C'), '2024-01-03 08:00 > 2024-01-03 17:00 | 2024-01-01 08:00 > 2024-01-02 17:00 | 2024-01-03 08:00 > 2024-01-03 17:00', 'ALAP: B slides to Wed, the critical chain stays');
  eq(iso(alap.byCode.get('B').ES), '2024-01-01 08:00', 'the CPM rows keep the ASAP dates (Spider float = ALAP start - ASAP start)');
  eq([alap.byCode.get('B').placedES, alap.byCode.get('A').placedES], [alap.res.placed.ES[1], alap.res.placed.ES[0]], 'rows carry placedES for the views');
  const target = Date.UTC(2024, 0, 5, 17);
  const back = spiderAnalysis(withF19(wireProj(target), { direction: 'backward' }));
  eq(pl(back, 'A') + ' | ' + pl(back, 'C') + ' | ' + pl(back, 'B'), '2024-01-03 08:00 > 2024-01-04 17:00 | 2024-01-05 08:00 > 2024-01-05 17:00 | 2024-01-03 08:00 > 2024-01-03 17:00', 'backward from DirTime Fri 17:00: the project starts Wed, B (parallel) starts with it');
  eq(pl(spiderAnalysis(withF19(wireProj(), { direction: 'backward' })), 'B'), '2024-01-01 08:00 > 2024-01-01 17:00', 'backward without a DirTime: the forward finish is the target, the project start stays at the data date');
  eq(spiderAnalysis(withF19(wireProj(target), { direction: 'forward' })).res.placed, undefined, 'forward with a DirTime ignores it');
  // the Gantt bars (cpmForApp) follow the placed dates, in days from day0
  const day0 = Date.UTC(2024, 0, 1), c1 = cpmForApp(wireProj(), base, { day0 }), c2 = cpmForApp(wireProj(), alap, { day0 });
  eq([c1.S.B, c2.S.B, c2.S.A], [0, 2, 0], 'bars: B at day 0 without the option, day 2 (Wed) with ALAP');
  // restore broken dependencies (LNK-005): B started Tue, before A (Wed) even began
  const prog = (rec) => withF19(SP.spiderToProject(build({ start: sd(2024, 1, 3, 8), acts: [act('A', 8), act('B', 8, { FactStart: sd(2024, 1, 2, 8) })], links: [link('A', 'B')] })).project, rec);
  eq(iso(spiderAnalysis(prog({ restoreBroken: 'none' })).byCode.get('B').ES), '2024-01-03 08:00', "restoreBroken 'none': the link stays broken, B restarts at the data date");
  eq(iso(spiderAnalysis(prog({ restoreBroken: 'inProgress' })).byCode.get('B').ES), '2024-01-04 08:00', "restoreBroken 'inProgress': B waits for A's finish");
  const p0 = wireProj(), a1 = spiderAnalysis(withF19(p0, { asap: 'alap' })), a2 = spiderAnalysis(withF19(p0, { asap: 'asap' }));
  ok(a1 !== a2 && !a2.res.placed, 'the option is part of the cache key: changing it recomputes');
  eq([CALC_SUPPORT.restoreBroken.inProgress, CALC_SUPPORT.direction.backward, CALC_SUPPORT.asap.alap], ['yes', 'yes', 'yes'], 'wired and proven above: flags are yes');
});
const RXP = (cs) => SP.spiderToProject(build({ acts: cs.acts, links: cs.links || [], over: { resources: [res('RX', 1)], assigns: cs.assigns } })).project;
const MPP = () => RXP({ acts: [act('P', 24, { Prior: '9' }), act('A', 16), act('B', 16), act('C', 8)], links: [link('P', 'A')], assigns: [asg('A', 'RX'), { ...asg('B', 'RX'), Variable: 'Yes' }, { ...asg('C', 'RX'), Variable: 'Yes' }] }); // B and C variable: minimize parallel acts on those only
const PRIP = () => RXP({ acts: [act('A', 8, { Prior: '1' }), act('B', 8, { Prior: '9' }), act('C', 8), act('D', 8, { Prior: '5' })], links: [link('A', 'B'), link('B', 'C')], assigns: [asg('A', 'RX'), asg('D', 'RX')] });
const levelWith = (project, rcs) => { const h = headless(project, { custom: true }); let r = null; startLevel(h.api, rcs, { onDone: (x) => { r = x; } }); return { h, r, run: h.app.spiderRunOf(h.app.leveled) }; };
const sfl = (run, c) => iso(run.rows.get(c).S) + ' > ' + iso(run.rows.get(c).F);
const allSF = (run) => JSON.stringify([...run.rows.values()].map(r => [r.S, r.F]));
await t('F18 -> Spider RSC: minimize parallel and effective priority reach the leveller from the window record; off = unchanged', () => {
  const n = normalizeRcsOptions({ minimizeParallel: 'x', effectivePriority: true });
  eq([n.minimizeParallel, n.effectivePriority, normalizeRcsOptions(null).minimizeParallel, normalizeRcsOptions(null).effectivePriority], [false, true, false, false], 'booleans only; both off by default');
  const O = { method: 'standard', field: 'asapStart', direction: 'desc' };
  const off = levelWith(MPP(), O), on = levelWith(MPP(), { ...O, minimizeParallel: true });
  eq(sfl(off.run, 'C') + ' | ' + sfl(off.run, 'B'), '2024-01-01 08:00 > 2024-01-01 17:00 | 2024-01-02 08:00 > 2024-01-03 17:00', 'OFF: C Mon, B Tue-Wed (the hole before A)');
  eq(sfl(on.run, 'C') + ' | ' + sfl(on.run, 'B'), '2024-01-08 08:00 > 2024-01-08 17:00 | 2024-01-09 08:00 > 2024-01-10 17:00', 'ON: C and B wait behind A (hand calculation of test-spider-rsc 6e)');
  eq(on.h.app.calcState().level.minimizeParallel, true, 'the option is kept with the version record, so an auto re-level and a re-open repeat it');
  eq(allSF(levelWith(MPP(), { ...O, minimizeParallel: false }).run), allSF(off.run), 'minimizeParallel false = absent: identical plan');
  const d0 = levelWith(PRIP(), { method: 'standard', field: 'start' }), e1 = levelWith(PRIP(), { method: 'standard', field: 'start', effectivePriority: true });
  eq(sfl(d0.run, 'D') + ' | ' + sfl(d0.run, 'A'), '2024-01-01 08:00 > 2024-01-01 17:00 | 2024-01-02 08:00 > 2024-01-02 17:00', 'start asc: D (Prior 5) before A (1)');
  eq(sfl(e1.run, 'A') + ' | ' + sfl(e1.run, 'D'), '2024-01-01 08:00 > 2024-01-01 17:00 | 2024-01-02 08:00 > 2024-01-02 17:00', 'effective priority: A inherits 9 from B and goes first');
  eq(e1.h.app.calcState().level.priorityModel, { effective: true }, 'kept with the version record');
  // a run without the option after a run with it clears it (the record is explicit, not sticky)
  const h = headless(MPP(), { custom: true });
  startLevel(h.api, { ...O, minimizeParallel: true }, {}); startLevel(h.api, O, {});
  eq(sfl(h.app.spiderRunOf(h.app.leveled), 'C'), sfl(off.run, 'C'), 'turning it off and levelling again undoes it');
  const best = { h: headless(MPP(), { custom: true }), r: null }; startLevel(best.h.api, { method: 'optimization', minimizeParallel: true }, { onDone: (x) => { best.r = x; } }, { defer: (f) => f() });
  ok(best.r.status === 'ok' && best.h.app.calcState().level.minimizeParallel === true, 'Optimization (best of variants) keeps it');
  eq([RCS_SUPPORT.minimizeParallel, RCS_SUPPORT.effectivePriority, RCS_SUPPORT.relativePriority, RCS_SUPPORT.phasePriority, RCS_SUPPORT.variableLoad, RCS_SUPPORT.teams], ['yes', 'yes', 'yes', 'yes', 'partial', 'yes'], 'flags: yes only for what the window can set and a test proves (variableLoad partial: test-spider-varload covers a plain Duration assignment)');
});
await t('F18 -> Spider RSC: the hammock minimum reaches the leveller, is reported on the run and shown as an overload; off = unchanged (RCS-012)', () => {
  // RX capacity 1, A 8 h uses it Mon; hammock H (SS and FF from A, 1 unit of RX): free 0. zero: takes 0; quantity: the whole quantity (no NumberMin) = 1, over by 1
  const HMP = () => RXP({ acts: [act('A', 8), act('H', 100, { DPH: 'Hammock' })], links: [link('A', 'H', 'SS'), link('A', 'H', 'FF')], assigns: [asg('A', 'RX'), asg('H', 'RX')] });
  const off = levelWith(HMP(), { method: 'standard' }), on = levelWith(HMP(), { method: 'standard', hammockMin: 'quantity' }), zero = levelWith(HMP(), { method: 'standard', hammockMin: 'zero' });
  eq(off.run.res.hammocks, undefined, 'off: nothing booked, as before');
  eq(on.run.res.hammocks.map(h => [h.code, h.use[0].units, h.use[0].over]), [['H', 1, 1]], 'quantity: H books the whole quantity, over by 1');
  eq(zero.run.res.hammocks.map(h => [h.code, h.use[0].units, h.use[0].over]), [['H', 0, 0]], 'zero: H takes what is free = 0');
  eq(allSF(on.run), allSF(off.run), 'a hammock stays non-driving: same dates');
  eq([off.h.app.leveled.overloads.length, zero.h.app.leveled.overloads.length, on.h.app.leveled.overloads.length], [0, 0, 1], 'the plan on screen shows the minimum as an overload of RX');
  eq(on.h.app.calcState().level.hammockMin, 'quantity', 'kept with the version record');
  const h = headless(HMP(), { custom: true });
  startLevel(h.api, { method: 'standard', hammockMin: 'quantity' }, {}); startLevel(h.api, { method: 'standard' }, {});
  eq(h.app.spiderRunOf(h.app.leveled).res.hammocks, undefined, 'a run without it clears it (the record is explicit)');
});
await t('F18 Previous version: levels from the plan on screen; without one it stays unsupported, nothing runs', () => {
  eq(rcsMethod('previous', 'spider').run, null, 'no plan to start from: not available');
  eq(rcsMethod('previous', 'spider', { previous: true }), { run: 'spider-advance', note: 'previous-run' }, 'with a plan on screen: the Spider kernel from its starts');
  eq(rcsMethod('previous', 'day', { previous: true }).run, 'airl', 'the day grid levels from a previous version too (test-prev-version.mjs)');
  const p = () => RXP({ acts: [act('P', 8), act('A', 8), act('B', 8), act('C', 8)], links: [link('P', 'A')], assigns: [asg('A', 'RX'), asg('B', 'RX'), asg('C', 'RX')] });
  const h = headless(p(), { custom: true });
  let un = null; startLevel(h.api, { method: 'previous' }, { onDone: (r) => { un = r; } });
  eq([un.status, un.note, !!h.app.leveled], ['unsupported', 'no-previous', false], 'no plan yet: reported, nothing runs');
  startLevel(h.api, { method: 'standard', field: 'start', direction: 'desc' }, {});
  const ref = runSpiderLevel(p(), { field: 'start', direction: 'desc' }), asc = runSpiderLevel(p(), { field: 'start', direction: 'asc' });
  eq(allSF(h.app.spiderRunOf(h.app.leveled)), allSF(ref), 'the plan on screen is the descending levelling');
  ok(allSF(asc) !== allSF(ref), 'and it differs from the ascending one');
  let pv = null; startLevel(h.api, { method: 'previous', field: 'start', direction: 'asc' }, { onDone: (r) => { pv = r; } });
  eq([pv.status, pv.engineRun, allSF(h.app.spiderRunOf(h.app.leveled))], ['ok', 'spider-advance', allSF(ref)], 'Previous: the order of the plan on screen wins over the ascending field (replay)');
  ok(!('previous' in h.app.calcState().level), 'the starts are not saved with the version (a reopened version levels with its field and direction)');
  eq(RCS_SUPPORT.previousVersion, 'yes', 'previous version: wired, flag yes');
});

// ---- RCS-015 in the window: funding / material limits from the F18 record reach the leveller (hand calculation: test-spider-rsc.mjs 6i)
const FDP = () => {
  const p = SP.spiderToProject(build({ acts: [act('A', 8), act('B', 8), act('C', 8)], links: [] })).project;
  let cm = C.seedModel(p); for (const [a, v] of [['A', 60], ['B', 50], ['C', 30]]) cm = C.addEntry(cm, { kind: 'activity', comp: 'FX', obj: a, fix: v }).model;
  let mm = M.emptyMaterials(); mm = M.addMaterial(mm, { code: 'CEM', name: 'Cement' }).model;
  for (const [a, q] of [['A', 60], ['B', 50], ['C', 30]]) mm = M.addEntry(mm, { mat: mm.materials[0].id, kind: 'activity', obj: a, mode: 'fixed', qty: q }).model;
  return { ...p, ext: { ...(p.ext || {}), F32: cm, F59: mm } };
};
const LW = [{ from: '2024-01-01', to: '2024-01-08', cap: 100 }, { from: '2024-01-08', to: '2024-01-15', cap: 100 }];
const FUNDL = { id: 'fund', kind: 'funding', cumulative: false, periods: LW };
const abc = (run) => ['A', 'B', 'C'].map(c => sfl(run, c).slice(0, 10)).join(' ');
await t('F18 limits: validated at the boundary, amounts read from the F32 / F59 data, the plan moves through the UI path, kept with the version', () => {
  const n = normalizeLimits([FUNDL, { id: 'fund', kind: 'funding', periods: LW }, { id: '', kind: 'funding', periods: LW }, { id: 'x', kind: 'gold', periods: LW }, { id: 'm', kind: 'material', periods: LW },
    { id: 'bad', kind: 'funding', periods: [{ from: '2024-01-08', to: '2024-01-01', cap: 5 }, { from: '2024-01-01', to: '2024-01-08', cap: -1 }, { from: '2024-13-01', to: '2024-01-08', cap: 1 }, { from: '2024-01-01', to: '2024-01-08', cap: 'x' }] }, 'junk']);
  eq(n.map(x => x.id), ['fund'], 'duplicate id, empty id, unknown kind, material without material, no valid period and junk are dropped');
  eq(normalizeLimits([{ id: 'ok', kind: 'funding', periods: [{ from: '2024-01-01', to: '2024-01-08', cap: 0 }, { from: '2024-01-01', to: '2024-01-08', cap: '7.5' }] }])[0].periods.map(p => p.cap), [0, 7.5], 'cap 0 and numeric strings pass');
  eq([normalizeRcsOptions(null).limits, normalizeRcsOptions({ limits: [FUNDL] }).limits.length], [[], 1], 'F18 record: none by default');
  const p = FDP(), h0 = headless(p, { custom: true }), eng = limitsForEngine([FUNDL, { id: 'cem', kind: 'material', mat: p.ext.F59.materials[0].id, cumulative: true, periods: LW }], h0.api);
  eq([eng[0].use, eng[1].use, eng[0].periods[0], eng[1].cumulative], [{ A: 60, B: 50, C: 30 }, { A: 60, B: 50, C: 30 }, { from: Date.UTC(2024, 0, 1), to: Date.UTC(2024, 0, 8), cap: 100 }, true], 'F32 sched components and F59 consumption per activity; dates as UTC instants');
  const O = { method: 'standard' }, off = levelWith(FDP(), O), none = levelWith(FDP(), { ...O, limits: [] }), on = levelWith(FDP(), { ...O, limits: [FUNDL] });
  eq(abc(off.run), '2024-01-01 2024-01-01 2024-01-01', 'OFF: A, B, C all Monday 1 Jan');
  eq(allSF(none.run), allSF(off.run), 'no limits = byte for byte');
  eq(abc(on.run), '2024-01-01 2024-01-08 2024-01-01', 'ON: B (60+50 > 100) moves to Mon 8, C fills week 1 (60+30)');
  eq([on.run.rows.get('B').delay.kind, on.run.rows.get('B').delay.resource], ['limit', 'fund'], 'delay reason kind limit, names the limit');
  eq(on.h.app.spiderDelayText(on.run.rows.get('B')), 'limit fund reached: waits 7 d', 'the delay text names the limit');
  eq(on.h.app.calcState().level.limits.map(l => l.id), ['fund'], 'the limits travel with the version record (engine form)');
  on.h.app.spiderLevelRun({}); eq(abc(on.h.app.spiderRunOf(on.h.app.leveled)), '2024-01-01 2024-01-08 2024-01-01', 're-run from the saved record (a reopened version) repeats it');
  const h = headless(FDP(), { custom: true }); startLevel(h.api, { ...O, limits: [FUNDL] }, {}); startLevel(h.api, O, {});
  eq(abc(h.app.spiderRunOf(h.app.leveled)), '2024-01-01 2024-01-01 2024-01-01', 'a run without limits clears them');
  const mat = levelWith(FDP(), { ...O, limits: [{ id: 'cem', kind: 'material', mat: FDP().ext.F59.materials[0].id, cumulative: true, periods: [{ ...LW[0], cap: 100 }, { ...LW[1], cap: 150 }] }] });
  eq(abc(mat.run), '2024-01-01 2024-01-08 2024-01-01', 'material stock (cumulative 100 / 150): same plan');
  const best = { r: null, h: headless(FDP(), { custom: true }) }; startLevel(best.h.api, { method: 'optimization', limits: [FUNDL] }, { onDone: (x) => { best.r = x; } }, { defer: (f) => f() });
  ok(best.r.status === 'ok' && abc(best.h.app.spiderRunOf(best.h.app.leveled)) === '2024-01-01 2024-01-08 2024-01-01', 'Optimization (best of variants) keeps them');
  eq(RCS_SUPPORT.limits, 'yes', 'flag yes: proven above through startLevel');
});

// ---- L-08 cost-centre budget limit: the money booked to one F58 centre per activity, capped per period (same mechanics as the funding limit; the cap source is ASSUMED, limitUse.js)
await t('F18 cost-centre limit: kind costcentre needs a centre; the use is the activity cost booked to that centre; the plan moves like the funding limit', () => {
  const withCentres = (centres) => { const p = FDP(); return { ...p, ext: { ...p.ext, F58: { v: 1, seq: centres.length, centres } } }; };
  const centre = (id, comps) => ({ id, code: 'CC-' + id, name: 'Centre ' + id, members: comps.map(c => ({ type: 'component', id: c })) });
  const CCL = { id: 'cc', kind: 'costcentre', cc: 'G1', cumulative: false, periods: LW };
  eq(normalizeLimits([CCL, { id: 'no', kind: 'costcentre', periods: LW }, { id: 'blank', kind: 'costcentre', cc: '', periods: LW }]).map(x => [x.id, x.cc]), [['cc', 'G1']], 'a cost-centre limit keeps its centre; one without a centre is dropped');
  const p = withCentres([centre('G1', ['FX']), centre('G2', ['NOPE'])]), h = headless(p, { custom: true });
  eq(limitsForEngine([CCL], h.api)[0].use, { A: 60, B: 50, C: 30 }, 'use = the cost of the activities booked to the centre');
  eq(limitsForEngine([{ ...CCL, cc: 'G2' }], h.api)[0].use, {}, 'a centre that books nothing: no use');
  eq(limitsForEngine([{ ...CCL, cc: 'GONE' }], h.api)[0].use, {}, 'a centre that no longer exists: no use, no crash');
  eq(limitsForEngine([CCL], headless(FDP(), { custom: true }).api)[0].use, {}, 'no centres in the project: no use');
  const on = levelWith(withCentres([centre('G1', ['FX'])]), { method: 'standard', limits: [CCL] });
  eq(abc(on.run), '2024-01-01 2024-01-08 2024-01-01', 'B (60+50 > 100) moves to Mon 8, C fills week 1, like the funding limit');
  eq([on.run.rows.get('B').delay.kind, on.run.rows.get('B').delay.resource], ['limit', 'cc'], 'delay reason names the cost-centre limit');
});

await t('F18 limit row text: money caps carry the project currency and thousands separators, a material cap stays a plain number, dates read from – to', () => {
  const P = [{ from: '2024-07-15', to: '2024-07-31', cap: 45000 }, { from: '2024-08-01', to: '2024-08-31', cap: 60000 }];
  eq(limitPeriodsText({ kind: 'costcentre', periods: P }, '£'), '2024-07-15 – 2024-07-31: £45,000 | 2024-08-01 – 2024-08-31: £60,000', 'cost-centre budget: currency and separators, periods joined with |');
  eq(limitPeriodsText({ kind: 'funding', periods: [P[0]] }, ''), '2024-07-15 – 2024-07-31: 45,000', 'no project currency: separators only');
  eq(limitPeriodsText({ kind: 'funding', periods: [P[0]] }, 'USD'), '2024-07-15 – 2024-07-31: USD 45,000', 'a currency code is spaced from the number');
  eq(limitPeriodsText({ kind: 'material', periods: [{ from: '2024-07-15', to: '2024-09-30', cap: 400 }] }, '£'), '2024-07-15 – 2024-09-30: 400', 'material: plain number, never a money symbol');
});

// ---- RCS-002 phase priority and ASG-003 teams in the window (hand calculations: test-spider-rsc.mjs 6d and 6g; Monday 2024-01-01, 8 h days)
const PHP = () => {
  const p = RXP({ acts: [act('A', 8), act('B', 8), act('C', 8)], assigns: [asg('A', 'RX'), asg('B', 'RX'), asg('C', 'RX')] });
  const q = { ...p, activities: p.activities.map(a => ({ ...a, wbs: { A: 'Ph1', B: 'Ph2', C: 'Ph2 / Sub' }[a.id] })), ext: { ...(p.ext || {}), F21: { empty: ['Ph2'] } } };
  const ph2 = mainTree(q).nodes.find(n => n.path === 'Ph2').code;
  return { ...q, ext: { ...q.ext, F21: { empty: ['Ph2'], attrs: { [MAIN]: { [ph2]: { priority: 5 } } } } } };
};
const TMP = (x = {}) => SP.spiderToProject(build({ acts: [act('Y', 8, { Prior: '9' }), act('X', 16)], links: [], over: { resources: [res('RX', 1), res('RW', 1), res('RY', 1)],
  assigns: [asg('Y', 'RY'), asg('X', 'RX', 1, { TeamCode: 'T1' }), asg('X', 'RW', 1, x.free ? {} : { TeamCode: 'T1' }), asg('X', 'RY', 1, { TeamCode: 'T2' })], teams: [{ OperCode: 'X', Code: 'T1', Name: 'T1' }, { OperCode: 'X', Code: 'T2', Name: 'T2' }] } })).project;
const xres = (r) => JSON.stringify(r.res.assigned[r.net.tasks.findIndex(x => x.code === 'X')].map(m => m.res));
await t('F18 phase priority: the WBS phase value outranks the field; nearest phase wins; off or absent = unchanged; kept with the version', () => {
  eq(phaseValues(PHP()), { B: 5, C: 5 }, 'B takes its phase value, C (in the child phase with none) the parent one; A has none');
  eq(phaseValues(RXP({ acts: [act('A', 8)], assigns: [] })), null, 'no phase priority anywhere: null');
  eq([normalizeRcsOptions(null).phasePriority, normalizeRcsOptions({ phasePriority: 'x' }).phasePriority, normalizeRcsOptions({ phasePriority: true }).phasePriority], [false, false, true], 'boolean, off by default');
  const O = { method: 'standard' }, off = levelWith(PHP(), O), none = levelWith(PHP(), { ...O, phasePriority: false }), on = levelWith(PHP(), { ...O, phasePriority: true });
  eq([sfl(off.run, 'A'), sfl(off.run, 'B'), sfl(off.run, 'C')].map(x => x.slice(0, 10)), ['2024-01-01', '2024-01-02', '2024-01-03'], 'OFF: A Mon, B Tue, C Wed (ties by order)');
  eq(allSF(none.run), allSF(off.run), 'false = absent: byte for byte');
  eq([sfl(on.run, 'B'), sfl(on.run, 'C'), sfl(on.run, 'A')].map(x => x.slice(0, 10)), ['2024-01-01', '2024-01-02', '2024-01-03'], 'ON: B Mon, C Tue (inherits 5), A Wed');
  eq(on.h.app.calcState().level.priorityModel, { effective: false, phase: { B: 5, C: 5 } }, 'kept with the version record (engine form)');
  on.h.app.spiderLevelRun({}); eq(sfl(on.h.app.spiderRunOf(on.h.app.leveled), 'B').slice(0, 10), '2024-01-01', 're-run from the saved record repeats it');
  eq(levelWith(RXP({ acts: [act('A', 8), act('B', 8)], assigns: [asg('A', 'RX'), asg('B', 'RX')] }), { ...O, phasePriority: true }).h.app.calcState().level.priorityModel, { effective: false }, 'a project with no phase value saves no phase (effective stays explicit: off)');
  const both = levelWith(PHP(), { ...O, phasePriority: true, effectivePriority: true });
  eq(both.h.app.calcState().level.priorityModel, { effective: true, phase: { B: 5, C: 5 } }, 'effective + phase travel together');
  const h = headless(PHP(), { custom: true }); startLevel(h.api, { ...O, phasePriority: true }, {}); startLevel(h.api, O, {});
  eq(sfl(h.app.spiderRunOf(h.app.leveled), 'A').slice(0, 10), '2024-01-01', 'a run without it clears it');
  eq(RCS_SUPPORT.phasePriority, 'yes', 'flag yes: proven above through startLevel');
});
await t('F18 teams: F51 / F11 teams reach the leveller (lag, priority, cap); an activity with an unlabelled assignment is left flat; off = unchanged', () => {
  const lagged = () => setTeam(TMP(), 'X', 'T2', { lag: 8 }).project;
  eq(JSON.stringify(teamsForEngine(lagged())), JSON.stringify({ X: { teams: [{ id: 'T1', lag: 0, priority: -1, members: [{ res: 'RX', units: 1 }, { res: 'RW', units: 1 }] }, { id: 'T2', lag: 28800, priority: -2, members: [{ res: 'RY', units: 1 }] }] } }), 'hours to engine units (3600 per hour), lower F51 number = higher engine priority');
  eq(teamsForEngine(TMP({ free: true })), null, 'RW has no team: the engine would drop it, so the activity stays flat');
  eq([normalizeRcsOptions(null).teams, normalizeRcsOptions({ teams: 1 }).teams, normalizeRcsOptions({ teams: true }).teams], [false, false, true], 'boolean, off by default');
  const O = { method: 'standard' }, off = levelWith(lagged(), O), none = levelWith(lagged(), { ...O, teams: false }), on = levelWith(lagged(), { ...O, teams: true });
  eq(sfl(off.run, 'X'), '2024-01-02 08:00 > 2024-01-03 17:00', 'OFF: flat, X waits for RY on Monday');
  eq(allSF(none.run), allSF(off.run), 'false = absent: byte for byte');
  eq([sfl(on.run, 'X'), xres(on.run), sfl(on.run, 'Y')], ['2024-01-01 08:00 > 2024-01-02 17:00', '["RX","RW","RY"]', '2024-01-01 08:00 > 2024-01-01 17:00'], 'ON: T2 starts a day later, RY is free (6g)');
  eq(Object.keys(on.h.app.calcState().level.teams), ['X'], 'kept with the version record');
  on.h.app.spiderLevelRun({}); eq(sfl(on.h.app.spiderRunOf(on.h.app.leveled), 'X'), '2024-01-01 08:00 > 2024-01-02 17:00', 're-run from the saved record repeats it');
  eq(allSF(levelWith(TMP({ free: true }), { ...O, teams: true }).run), allSF(levelWith(TMP({ free: true }), O).run), 'an unlabelled assignment: no change');
  const cap = setTeamRule(setTeam(setTeam(TMP(), 'X', 'T1', { prio: 2 }).project, 'X', 'T2', { prio: 1 }).project, 'X', { maxTeams: 1 }).project, c1 = levelWith(cap, { ...O, teams: true });
  eq([xres(c1.run), sfl(c1.run, 'X')], ['["RY"]', '2024-01-02 08:00 > 2024-01-03 17:00'], 'maxTeams 1 keeps the team with the lowest F51 priority number (T2); RY is busy Monday');
  const h = headless(lagged(), { custom: true }); startLevel(h.api, { ...O, teams: true }, {}); startLevel(h.api, O, {});
  eq(sfl(h.app.spiderRunOf(h.app.leveled), 'X'), '2024-01-02 08:00 > 2024-01-03 17:00', 'a run without it clears it');
  eq(RCS_SUPPORT.teams, 'yes', 'flag yes: proven above through startLevel');
});
eq(RCS_SUPPORT.variableLoad, 'partial', 'variable load: partial, the range of a plain Duration assignment is read from the file and levelled (test-spider-varload)');
eq(RCS_SUPPORT.relativePriority, 'yes', 'relative priority is proven in test-rcs-relprio.mjs');

// ================================================================ strings
await t('i18n: every static ws key the c04 windows use exists in English and Indonesian, and the dynamic families are complete', () => {
  const dir = new URL('../src/workspace/windows/', import.meta.url);
  const files = readdirSync(dir).filter(f => /^(F10|F18|F19|F23|F25|F41|F44)Window\.[jt]sx$|^c04kit\.tsx$/.test(f));
  eq(files.length, 8, 'eight c04 window files');
  const missing = [];
  for (const f of files) for (const m of readFileSync(new URL(f, dir), 'utf8').matchAll(/t\('(ws\.[a-z0-9_]+\.[a-z0-9_]+)'/g)) if (!m[1].endsWith('_') && (!(m[1] in c04strings.en) || !(m[1] in c04strings.id))) missing.push(f + ': ' + m[1]);
  eq(missing, [], 'no missing static key');
  const fam = (prefix, ids) => ids.map(x => prefix + String(x).toLowerCase().replace(/-/g, '_')).filter(k => !(k in c04strings.en));
  const { ABORT_RULES: AR, WARNING_RULES: WR } = { ABORT_RULES, WARNING_RULES };
  eq([...fam('ws.calc.rule_', [...AR, ...WR]), ...fam('ws.calc.item_', [...AR.filter(x => x !== 'prevVersionMissing' || true), ...WR])], [], 'a label and an item text for every rule');
  eq(fam('ws.opts.diff_', PROFILE_DIFFS), [], 'every profile difference has a label');
  eq(fam('ws.perf.b_', BENCHES.map(b => b.id)), [], 'every benchmark has a label');
  const runs = ['standard', 'advanced', 'optimization', 'optimizationPlus', 'previous'].flatMap(k => ['day', 'spider'].map(p => rcsMethod(k, p, { previous: true }).run)).filter(Boolean);
  eq([...new Set(runs)].flatMap(r => { const k = 'ws.rcs.run_' + r.replace(/-/g, '_'); return k in c04strings.en && k in c04strings.id ? [] : [k]; }), [], 'F18: every engine run id has a friendly label in en and id (L-06)');
});

console.log(`\ntest-ws-c04: ${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
