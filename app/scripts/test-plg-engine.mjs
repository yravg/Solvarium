// PLG-030..032: the engine-rule host (deterministic shim, seeded RNG, time budget, output check, fallback) and the ten engine points, each
// with a hand-computed fixture. Rules run in a real worker (worker_threads stand-in, scripts/lib-rule-worker.mjs).
//   node scripts/test-plg-engine.mjs
import * as E from '../src/engine/engine.js';
import { runRule, runRuleOr, ruleHash, ruleRef, textHash } from '../src/plugins/engineHost.js';
import { scanRuleCode, shim, seededRng } from '../src/plugins/engineRuleCore.js';
import * as P from '../src/plugins/rulePoints.js';
import { ENGINE_POINTS } from '../src/plugins/manifest.js';
import { validateManifest } from '../src/plugins/manifest.js';
import { simulate } from '../src/analysis/risk/mc.js';
import { generateStrategies } from '../src/workspace/logic/generate.js';
import { levelWithOptions } from '../src/workspace/logic/engineOptions.js';
import { nodeRuleWorker } from './lib-rule-worker.mjs';
import { RULES, BAD, rulePackage, ALL_POINT_RULES } from './lib-plg-rules.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ' | got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b));
const spawn = nodeRuleWorker;
const run = (code, point, input, o = {}) => runRule({ code, point, input, seed: o.seed ?? 1, budgetMs: o.budgetMs ?? 4000 }, { spawn });

// ---- a synthetic net: A 5 (2 crew) -> B 4 (1 crew) -> C 3 (3 crew); D 25 alone (1 crew); day 0 = Monday 2024-07-15
const H = 120, wk5 = [1, 1, 1, 1, 1, 0, 0];
const NET = () => ({
  key: 'custom', name: 'Synthetic net', unit: 'wd', horizon: H, defaultCal: 'wd5', dataDate: 0,
  calendars: { wd5: E.makeCalendar('wd5', '5-day week', wk5, 0, H) },
  resources: [{ id: 'CREW', name: 'Crew', cap: 3, rate: 100 }],
  activities: [
    { id: 'A', name: 'Dig', dur: 5, wbs: 'W1', cal: 'wd5', preds: [], req: { CREW: 2 }, crash: null },
    { id: 'B', name: 'Pour', dur: 4, wbs: 'W1', cal: 'wd5', preds: [{ id: 'A', type: 'FS', lag: 0 }], req: { CREW: 1 }, crash: null },
    { id: 'C', name: 'Cure', dur: 3, wbs: 'W2', cal: 'wd5', preds: [{ id: 'B', type: 'FS', lag: 0 }], req: { CREW: 3 }, crash: null },
    { id: 'D', name: 'Fence', dur: 25, wbs: 'W2', cal: 'wd5', preds: [], req: { CREW: 1 }, crash: null },
  ],
  dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '',
});
const net = NET(), netCpm = E.solveCPM(net), netIn = P.scheduleInput(net, netCpm);

// ================= PLG-030: the host
console.log('— PLG-030 engine-rule host —');
for (const [k, code] of Object.entries({ random: BAD.random, date: BAD.date, newDate: BAD.newDate, timer: BAD.timer, fetch: BAD.fetch })) ok(!scanRuleCode(code).ok, 'scan refuses ' + k + ': ' + scanRuleCode(code).error);
ok(!scanRuleCode('return {}; // Intl').ok && !scanRuleCode('a.localeCompare(b)').ok && !scanRuleCode('x.toLocaleString()').ok, 'scan refuses locale-dependent text');
ok(!scanRuleCode('return ({}).constructor').ok && !scanRuleCode('import("x")').ok && !scanRuleCode('return globalThis').ok && !scanRuleCode('eval("1")').ok, 'scan refuses constructor, dynamic import, global object, eval');
ok(scanRuleCode(RULES.workFirst).ok && scanRuleCode(RULES.importCsv).ok, 'scan passes the sample rules');
for (const c of ['return import/**/("data:text/javascript,export default 7")', 'return import /*x*/ .meta', 'return import\n("x")']) ok(!scanRuleCode(c).ok, 'scan refuses import past a comment: ' + JSON.stringify(c));
{ // review: locale methods reached through a computed key
  const r = await run('return { order: input.activities.map(a => a.id), t: (1234.5)["toLoc" + "aleString"]("de-DE") };', 'priority.rule', netIn);
  ok(!r.ok && /locale/.test(r.error), 'toLocaleString through a computed key throws (shim): ' + r.error);
  const s = await run('return { order: input.activities.map(a => a.id), t: "a"["locale" + "Compare"]("b") };', 'priority.rule', netIn);
  ok(!s.ok && /locale/.test(s.error), 'localeCompare through a computed key throws (shim): ' + s.error);
}
{ // the shim on a stand-in global
  const g = { Math: { random: () => 0.5 }, Date, setTimeout, fetch: () => 1, performance: {} }; shim(g);
  let threw = 0; try { g.Math.random(); } catch { threw++; } try { new g.Date(); } catch { threw++; } try { g.Date.now(); } catch { threw++; }
  ok(threw === 3 && g.setTimeout === undefined && g.fetch === undefined && g.performance === undefined, 'shim: Math.random, Date, Date.now throw; timers, fetch, performance gone');
}
{ const a = seededRng(42), b = seededRng(42), c = seededRng(43); const xa = [a(), a(), a()], xb = [b(), b(), b()]; eq(xa, xb, 'seeded RNG: same seed, same draws'); ok(c() !== xa[0], 'seeded RNG: another seed, other draws'); }

{
  const r = await run(RULES.workFirst, 'priority.rule', netIn);
  ok(r.ok && r.status === 'done', 'a valid rule runs: ' + r.error);
  eq(r.output.keys, { A: -10, B: -4, C: -9, D: -25 }, 'work-first keys = -(dur x units), hand-computed');
  const r2 = await run(RULES.workFirst, 'priority.rule', netIn);
  eq(textHash(JSON.stringify(r2.output)), textHash(JSON.stringify(r.output)), 'determinism: the same input twice gives the same output hash');
}
for (const k of ['random', 'date', 'newDate', 'timer', 'fetch']) { const r = await run(BAD[k], 'priority.rule', netIn); ok(!r.ok && r.status === 'error' && /may not use/.test(r.error), k + ' refused in the worker: ' + r.error); }
{ const r = await run(BAD.hiddenRandom, 'priority.rule', netIn); ok(!r.ok && /Math\.random/.test(r.error), 'Math.random reached past the scan throws (shim): ' + r.error); }
{ const r = await run(BAD.hiddenCtor, 'priority.rule', netIn); ok(!r.ok && /Function/.test(r.error), 'the Function constructor reached past the scan throws (shim): ' + r.error); }
{ const r = await run(BAD.loop, 'priority.rule', netIn, { budgetMs: 300 }); ok(!r.ok && r.status === 'timeout' && r.ms < 2500, 'an endless rule stops at its budget: ' + r.status + ' ' + r.ms + ' ms'); }
{ const r = await run(BAD.schema, 'priority.rule', netIn); ok(!r.ok && r.status === 'invalid' && /every activity once/.test(r.error), 'output outside the schema refused: ' + r.error); }
{ const r = await run(BAD.notObject, 'priority.rule', netIn); ok(!r.ok && r.status === 'invalid', 'a non-object output refused'); }
{ const r = await run(BAD.throws, 'priority.rule', netIn); ok(!r.ok && /rule broke/.test(r.error), 'a throw is an error with its message'); }
{
  const lst = (inp) => ({ order: E.makeOrder(net, 'LST') });
  const f = await runRuleOr({ code: BAD.throws, point: 'priority.rule' }, netIn, lst, { spawn });
  ok(f.fallback === true && JSON.stringify(f.output.order) === JSON.stringify(E.makeOrder(net, 'LST')) && f.error, 'fallback: a failing rule gives the built-in LST order and the reason');
  const g = await runRuleOr({ code: RULES.workFirst, point: 'priority.rule' }, netIn, lst, { spawn });
  ok(g.fallback === false && g.output.keys, 'no fallback for a good rule');
  const none = await runRule({ code: RULES.workFirst, point: 'priority.rule', input: netIn }, { spawn: () => null });
  ok(!none.ok && /no Web Worker/.test(none.error), 'no worker = no run (never inline)');
}
{ const s1 = await run(RULES.seeded, 'priority.rule', netIn, { seed: 7 }), s2 = await run(RULES.seeded, 'priority.rule', netIn, { seed: 7 }), s3 = await run(RULES.seeded, 'priority.rule', netIn, { seed: 8 });
  eq(s1.output, s2.output, 'ctx.rng with the host seed: same seed, same keys'); ok(JSON.stringify(s1.output) !== JSON.stringify(s3.output), 'another seed, other keys'); }
ok(/^[0-9a-f]{8}$/.test(ruleHash(RULES.workFirst)) && ruleHash('a\r\nb') === ruleHash('a\nb'), 'rule hash: 8 hex digits, line endings do not change it');
eq(ruleRef({ key: 'acme.rules', id: 'work-first', version: '1.0.0', hash: 'deadbeef' }), 'x:acme.rules/work-first@1.0.0#deadbeef', 'rule reference key/id@version#hash');
eq([...P.POINTS].sort(), [...ENGINE_POINTS].sort(), 'every manifest engine point has a host point');
ok(validateManifest(rulePackage(ALL_POINT_RULES).manifest, { files: rulePackage(ALL_POINT_RULES).files }).ok, 'the sample rule package (all ten points) is a valid manifest');

// ================= PLG-031: priority.rule, check.pack, field.calc, calendar.pack
console.log('— PLG-031 priority / check / field / calendar —');
{
  const r = await run(RULES.workFirst, 'priority.rule', netIn), order = P.orderOf(netIn, r.output);
  eq(order, ['D', 'A', 'C', 'B'], 'keys -> order (lowest key first)');
  const lst = await run(RULES.lstOrder, 'priority.rule', netIn);
  eq(P.orderOf(netIn, lst.output), E.makeOrder(net, 'LST'), 'an order rule written as LST equals the built-in LST');
  const res = E.airl(net, order);
  ok(res.ok && res.makespanWd === E.airl(net, order).makespanWd, 'the order replays through plain airl');
}
{
  const j30 = E.buildJ30(), jc = E.solveCPM(j30), jin = P.scheduleInput(j30, jc);
  const r1 = await run(RULES.workFirst, 'priority.rule', jin), r2 = await run(RULES.workFirst, 'priority.rule', jin);
  const o1 = P.orderOf(jin, r1.output), o2 = P.orderOf(jin, r2.output);
  eq(o1, o2, 'j30: the rule gives the same order twice');
  const a = E.airl(j30, o1), b = levelWithOptions(E, j30, o1);
  ok(a.ok && a.makespan >= 43, 'j30: the rule plan never beats the proven optimum 43 (' + a.makespan + ')');
  eq([a.makespan, j30.activities.map(x => a.S[x.id])], [b.makespan, j30.activities.map(x => b.S[x.id])], 'j30: the app plan of the rule order equals plain airl(project, order)');
}
{
  const r = await run(RULES.checks, 'check.pack', netIn), rows = P.checkRows(r.output);
  eq(rows.map(x => [x.id, x.status, x.metric, x.ids]), [['long', 'fail', 1, ['D']], ['open-start', 'warn', 2, ['A', 'D']]], 'check.pack rows on the synthetic net (D is 25 d; A and D have no predecessor)');
  ok(P.checkOutput('check.pack', { checks: [{ id: 'x', name: 'X', status: 'maybe' }] }, netIn) !== '', 'check.pack: an unknown status refused');
  ok(P.checkOutput('check.pack', { checks: [{ id: 'x', name: 'X', status: 'pass', ids: ['ZZ'] }] }, netIn) !== '', 'check.pack: drill-down ids must be activities');
}
{
  const r = await run(RULES.work, 'field.calc', netIn), f = P.fieldValues(r.output);
  eq([f.name, f.type, f.values], ['Work content', 'number', { A: 10, B: 4, C: 9, D: 25 }], 'field.calc fills one value per row (dur x units)');
  ok(P.checkOutput('field.calc', { values: { A: 'ten' } }, netIn) !== '', 'field.calc: a text in a number column refused');
}
{
  const inp = P.inputOf('calendar.pack', net, { cpm: netCpm, day0: '2024-07-15' });
  const r = await run(RULES.holidays, 'calendar.pack', inp), { project: p2, ids } = P.calendarsOf(net, r.output, { day0: '2024-07-15', makeCalendar: E.makeCalendar });
  const c = p2.calendars.site5;
  eq([ids, c.isWork[2], c.isWork[9], c.isWork[3], c.isWork[5], c.exceptions], [['site5'], 0, 0, 1, 0, [2, 9]], 'calendar.pack: 17 and 24 July 2024 (days 2 and 9) are holidays, day 3 works, day 5 is a Saturday');
  const q = { ...p2, activities: p2.activities.map(a => (a.id === 'A' ? { ...a, cal: 'site5' } : a)) }, cq = E.solveCPM(q);
  eq([cq.EF.A, netCpm.EF.A], [8, 5], 'calendar.pack: A (5 wd from Monday 15 July) works days 0, 1, 3, 4, 7 over the 17 July holiday and the weekend: finish day 8 instead of 5, hand-computed');
  ok(net.calendars.site5 === undefined, 'calendar.pack never edits the open project (a new project is the proposal)');
}

// ================= PLG-032: duration, risk, cost, objective, import, export
console.log('— PLG-032 duration / risk / cost / objective / import / export —');
{
  const r = await run(RULES.weather, 'duration.model', netIn), pr = P.durationProposal(net, r.output);
  eq(pr.rows.map(x => [x.id, x.before, x.after]), [['A', 5, 6], ['B', 4, 5], ['C', 3, 4], ['D', 25, 30]], 'duration.model: ceil(1.2 x dur) = 6, 5, 4, 30, hand-computed');
  ok(net.activities[0].dur === 5 && pr.project !== net, 'duration.model is a proposal: the open project keeps its durations');
  eq(E.solveCPM(pr.project).makespanWd, 30, 'duration.model: the proposal CPM is D 30 wd (A-B-C is 15)');
  ok(P.checkOutput('duration.model', { durations: { A: 2.5 } }, netIn) !== '', 'duration.model: a fractional duration refused');
}
{
  const fx = await run(RULES.ranges, 'risk.model', { ...netIn, fixed: true }), cfgF = P.riskConfig(fx.output);
  const sF = P.riskSummary(simulate(net, cfgF, { iterations: 500, seed: 7 }));
  eq([sF.p50Wd, sF.p80Wd], [25, 25], 'risk.model: o = ml = p gives P50 = P80 = the CPM finish (D, 25 wd), hand-computed');
  const rr = await run(RULES.ranges, 'risk.model', netIn), cfg = P.riskConfig(rr.output);
  eq(cfg.inputs.A, { o: 4.5, ml: 5, p: 7.5, dist: 'tri' }, 'risk.model: the rule ranges reach the Monte Carlo inputs');
  const s1 = P.riskSummary(simulate(net, cfg, { iterations: 1000, seed: 7 })), s2 = P.riskSummary(simulate(net, cfg, { iterations: 1000, seed: 7 }));
  eq([s1.p50, s1.p80, s1.fingerprint], [s2.p50, s2.p80, s2.fingerprint], 'risk.model: P50 / P80 equal for a seed');
  ok(s1.p80Wd >= s1.p50Wd && s1.p50Wd >= 23 && s1.p80Wd <= 38, 'risk.model: 23 (D at -10 %) <= P50 <= P80 <= 38 (D at +50 %): ' + s1.p50Wd + ' / ' + s1.p80Wd);
  ok(P.checkOutput('risk.model', { inputs: { A: { o: 6, ml: 5, p: 7 } } }, netIn) !== '', 'risk.model: o > ml refused');
}
{
  const r = await run(RULES.cost, 'cost.rule', netIn), c = P.costRollup(net, r.output);
  eq(r.output.costs, { A: 1000, B: 400, C: 900, D: 2500 }, 'cost.rule: dur x units x 100 per activity');
  eq([c.total, c.byWbs], [4800, [{ wbs: 'W1', total: 1400 }, { wbs: 'W2', total: 3400 }]], 'cost.rule: total 4,800, W1 1,400, W2 3,400, hand-computed');
}
{
  const strategies = [{ id: 'baseline', finish: 20, cost: 100, peakSum: 3 }, { id: 's2', finish: 18, cost: 130, peakSum: 4 }, { id: 's3', finish: 19, cost: 105, peakSum: 3 }];
  const inp = P.inputOf('objective', net, { cpm: netCpm, strategies }), r = await run(RULES.objective, 'objective', inp);
  eq(P.rankStrategies(strategies, r.output).map(s => [s.id, s.score]), [['s2', 193], ['s3', 200.5], ['baseline', 210]], 'objective: 10 x finish + cost / 10 ranks s2 193, s3 200.5, baseline 210, hand-computed');
  const con = E.buildConstruction(), cc = E.solveCPM(con);
  const front = async () => { const g = generateStrategies(con, { seed: 12, maxCombos: 40 }); const i = P.inputOf('objective', con, { cpm: cc, strategies: g.strategies }); const o = await run(RULES.objective, 'objective', i); return P.rankStrategies(g.strategies, o.output).map(s => [s.id, s.finish, s.cost, s.score]); };
  eq(await front(), await front(), 'objective: the ranked front is equal for a seed (construction demo)');
}
{
  const text = 'id;name;dur;preds\nA1;Survey;3;\nA2;Clear;5;A1\nA3;Grade;4;A1\nA4;Pave;6;A2+A3\n';
  const r = await run(RULES.importCsv, 'import.format', P.inputOf('import.format', null, { name: 'road.acme.txt', text }));
  ok(r.ok, 'import.format runs: ' + r.error);
  const p = P.projectOf(r.output, { makeCalendar: E.makeCalendar }), cp = E.solveCPM(p);
  eq([p.name, p.activities.length, cp.ok, cp.makespanWd], ['road.acme', 4, true, 14], 'import.format: 4 activities, CPM 3 + 5 + 6 = 14 wd, hand-computed');
  const out = await run(RULES.exportCsv, 'export.format', P.scheduleInput(p, cp)), file = P.exportFileOf(out.output);
  eq([file.name, file.mime], ['plan.acme.txt', 'text/plain'], 'export.format: the file name and type');
  eq(file.text, text, 'export.format then import.format: the round trip equals the source text');
  const back = await run(RULES.importCsv, 'import.format', { name: 'road.acme.txt', text: file.text }), p2 = P.projectOf(back.output, { makeCalendar: E.makeCalendar });
  eq(p2.activities.map(a => [a.id, a.dur, a.preds]), p.activities.map(a => [a.id, a.dur, a.preds]), 'round trip: the project equals');
  ok(P.checkOutput('import.format', { project: { activities: [{ id: 'A', dur: 1, preds: [{ id: 'Z' }] }] } }, {}) !== '', 'import.format: a link to a missing activity refused');
  ok(P.checkOutput('export.format', { name: '../x.txt', text: '' }, {}) !== '', 'export.format: a path in the file name refused');
}

console.log(`\n${fail ? 'FAILED' : 'OK'}: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
