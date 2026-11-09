// C5 + C6: Skedy explores what-if scenarios with solution clouds, time vs cost (src/agent/workflow/explore.js), at ALICE depth: every solution
// gives each activity its own crew count (exploreDeep.js labour-gang pool) and a sequence; the scenario editor is a pure reducer (scenarioEditor.js).
// Run: node scripts/test-skedy-explore.mjs   (npm run test:skedy-explore once wired)
import * as E from '../src/engine/engine.js';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import { checkSpec } from '../src/agent/scheduleBuilder.js';
import { OFFSHORE_SCENARIOS } from '../src/agent/samples/offshoreScenarios.js';
import { packById } from '../src/agent/industry/index.js';
import { planWhatIfs, whatIfFromText, findSolutions, solutionStream, exploreScenarios, compareSolutions, solutionProject, solutionDetail, applyLevers, savedPlan } from '../src/agent/workflow/explore.js';
import { LAB, crewDur, NOMINAL } from '../src/agent/workflow/exploreDeep.js';
import { editorFor, editorReduce, leversOf, rowsOf, isBase, scenarioTitle, describeFromSettings } from '../src/agent/workflow/scenarioEditor.js';

const schedule = scheduleApi({ E });
let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };
const TODAY = '2026-11-02';
const build = (spec, answers) => checkSpec(schedule, spec, answers, TODAY).project;
const sc = (id) => OFFSHORE_SCENARIOS.find(s => s.id === id);
const offshore = (id) => build(sc(id).reference, sc(id).answers);
const building = packById('building');
const tower = build(building.reference.spec, building.reference.answers);
const table = (title, r) => {
  console.log(`\n${title}\n  ${'what-if'.padEnd(30)} n   days (calendar)   cost range                best (wd, cost)`);
  for (const s of [r.base, ...r.scenarios]) console.log(`  ${s.name.padEnd(30)} ${String(s.solutions.length).padEnd(3)} ${s.range.days.join('-').padEnd(17)} ${s.range.cost.map(c => Math.round(c / 1000) + 'k').join(' - ').padEnd(25)} ${s.best.finish} wd, ${Math.round(s.best.cost / 1000)}k`);
};
const spread = (sols) => { const d = sols.map(x => x.calendarDays), c = sols.map(x => x.cost); return Math.max((Math.max(...d) - Math.min(...d)) / Math.min(...d), (Math.max(...c) - Math.min(...c)) / Math.min(...c)); };
const pct = (sols) => Math.round(spread(sols) * 100);

// ---- determinism and replay
const rt = offshore('reuse-total');
const lev = { caps: { [rt.resources.find(r => r.name === 'HLV').id]: 2 } };
const a = findSolutions(rt, lev, { seed: 3, n: 12 }), b = findSolutions(rt, lev, { seed: 3, n: 12 });
ok(JSON.stringify(a) === JSON.stringify(b), 'same seed, same cloud');
ok(a.length === 12, `12 distinct solutions asked, ${a.length} found`);
ok(findSolutions(rt, lev, { seed: 3 }).length === 24, 'the default is 24 solutions per scenario');
ok(JSON.stringify(a) !== JSON.stringify(findSolutions(rt, lev, { seed: 4, n: 12 })), 'another seed, another cloud');
let replayBad = 0;
for (const s of findSolutions(rt, lev, { seed: 3, n: 24 })) {
  const q = solutionProject(rt, lev, s), res = E.airl(q, s.order);
  if (!res.ok || res.makespanWd !== s.finish || res.makespan !== s.calendarDays || !E.auditSchedule(q, res).ok) replayBad++;
}
ok(replayBad === 0, 'every one of 24 solution orders replays identically through airl and passes the schedule audit');
const keys = findSolutions(rt, lev, { n: 24 }).map(s => s.calendarDays + '|' + s.cost);
ok(new Set(keys).size === 24, '24 solutions, all distinct by (calendar days, cost)');

// ---- one sentence -> levers
const hlv = rt.resources.find(r => r.name === 'HLV').id;
const cases = [
  [rt, 'Add a second heavy lift vessel', (w) => w.levers.caps[hlv] === 2],
  [rt, 'Add a second DSV', (w) => Object.values(w.levers.caps)[0] === 2],
  [rt, 'Pipelay barge 1 to 2', (w) => Object.values(w.levers.caps)[0] === 2],
  [rt, 'Saturate all resources', (w) => w.levers.saturate === true],
  [rt, 'Set workforce limit 3', (w) => w.levers.workforceLimit === 3],
  [tower, 'Tower crane works overtime', (w) => w.levers.overtime && w.levers.overtime.factor === 5 / 6],
  [rt, 'Add a second tunnel boring machine', null],
  [tower, 'Fly everyone to the moon', null],
];
for (const [p, text, check] of cases) {
  const w = whatIfFromText(p, text);
  if (check) ok(w.levers && check(w), `parses "${text}" -> ${w.name}`);
  else ok(w.levers === null && w.reason, `refuses "${text}": ${w.reason}`);
}
ok(whatIfFromText(rt, 'HLV works overtime').levers === null, 'a 7-day calendar offers no overtime, with a reason');

// ---- Apply as new version: the saved plan carries the solution's crews and dates, not the explorer's labour-crew pool or doubled horizon
const top = offshore('reuse-topside');
for (const lv of [{}, { workforceLimit: 3 }]) {
  const sols = findSolutions(top, lv, { n: 8, budget: 20 }), s = sols[sols.length - 1], q = solutionProject(top, lv, s), want = E.airl(q, s.order);
  const sv = savedPlan(top, lv, s), cpm = E.solveCPM(sv), lvl = E.airl(sv, E.makeOrder(sv, 'LST'));
  const pool = sv.resources.some(r => r.id === LAB) || sv.activities.some(a => (a.req || {})[LAB] != null);
  ok(!pool && !('explore' in sv), `${JSON.stringify(lv)}: the saved plan has no labour-crew pool and no explorer state`);
  ok(sv.horizon < q.horizon && sv.horizon >= want.makespan, `${JSON.stringify(lv)}: horizon back to the project's own (${sv.horizon}, explorer ${q.horizon}, solution ends day ${want.makespan})`);
  ok(cpm.ok && cpm.makespan === want.makespan && lvl.ok && lvl.makespan === want.makespan && sv.activities.every(a => lvl.S[a.id] === want.S[a.id]),
    `${JSON.stringify(lv)}: the saved plan keeps the solution's dates (CPM and levelled both end day ${want.makespan})`);
}

// ---- the clouds
const costsOk = (r) => [r.base, ...r.scenarios].every(s => s.solutions.every(x => x.cost > 0 && Number.isFinite(x.cost) && x.finish > 0));
const same = (x, y) => JSON.stringify(x.solutions.map(s => [s.calendarDays, s.cost])) === JSON.stringify(y.solutions.map(s => [s.calendarDays, s.cost]));
// a what-if the planner can see: its best solution or its range differs from the base (a near copy of the base cloud is not offered)
const seen = (x, y) => x.best.finish !== y.best.finish || x.best.cost !== y.best.cost || JSON.stringify(x.range) !== JSON.stringify(y.range);
for (const id of ['reuse-total', 'reuse-topside', 'two-platforms']) {
  const p = offshore(id), r = exploreScenarios(p, planWhatIfs(p), { n: 24, budget: 60 });
  table(`${id} (${sc(id).name})`, r);
  ok(costsOk(r) && r.scenarios.every(s => s.solutions.length >= 5), `${id}: 5+ solutions per what-if, costs positive and finite`);
  ok(r.base.solutions.length === 24 && spread(r.base.solutions) >= 0.1, `${id}: 24 distinct solutions, the base cloud spans ${pct(r.base.solutions)} % (at least 10 %)`);
  ok(r.scenarios.length >= 3 && r.scenarios.every(s => !same(s, r.base)), `${id}: ${r.scenarios.length} what-ifs, none a copy of the base cloud`);
  const sat = r.scenarios.find(s => s.id === 'saturate');
  ok(!sat || sat.best.finish <= r.base.best.finish, `${id}: saturate (offered only when it binds) is not later than the base`);
}
// the two platforms queue for one HLV only through the planner's hard link (platform B lifts after A's topside set-down); that link stands in for
// the vessel, so freeing it shows what a second HLV buys
const two = sc('two-platforms'), freed = JSON.parse(JSON.stringify(two.reference));
for (const x of freed.activities) if (x.id === 'O20B') x.preds = x.preds.filter(q => (q.id || q) !== 'I50A');
const tp = build(freed, two.answers);
const rf = exploreScenarios(tp, planWhatIfs(tp), { n: 24, budget: 60 });
table('two-platforms, vessel link freed (one HLV by resource only)', rf);
const second = rf.scenarios.find(s => /hlv/i.test(s.name)), d = compareSolutions(rf.base.best, second.best);
ok(second.best.finish < rf.base.best.finish, `second HLV finishes earlier than the base: ${d.days} wd, ${d.calendarDays} calendar days, cost ${d.cost > 0 ? '+' : ''}${d.cost}`);

// ---- two industry packs
for (const id of ['building', 'road']) {
  const pk = packById(id), p = build(pk.reference.spec, pk.reference.answers), w = planWhatIfs(p, pk), r = exploreScenarios(p, w, { n: 24, budget: 60 });
  table(`pack ${id}`, r);
  ok(r.base.solutions.length === 24 && spread(r.base.solutions) >= 0.1, `${id}: 24 distinct solutions, the base cloud spans ${pct(r.base.solutions)} % (at least 10 %)`);
  ok(w.length >= 2 && costsOk(r) && r.scenarios.every(s => !same(s, r.base)), `${id}: ${w.length} what-ifs (${w.map(x => x.name).join('; ')}), none a copy of the base`);
  const blind = r.scenarios.filter(s => !seen(s, r.base)).map(s => s.name);
  ok(!blind.length, `${id}: every what-if moves the best solution or the range${blind.length ? ' (no change: ' + blind.join('; ') + ')' : ''}`);
}
ok(planWhatIfs(tower, building).some(w => w.id === 'overtime'), 'a 5-day building gets an overtime what-if');
ok(!planWhatIfs(rt).some(w => w.id === 'overtime'), 'a 7-day marine calendar gets none');

// ---- crew allocation (C6): the labour-gang pool
ok(crewDur(10, NOMINAL) === 10 && crewDur(10, 1) === 20 && crewDur(10, 4) < 10 && crewDur(1, 4) === 1, 'crewDur: nominal keeps the duration, one crew doubles it, four shorten it, never below a day');
const { project: pr0 } = applyLevers(tower, {});
const gang = pr0.resources.find(r => r.id === LAB);
ok(gang && gang.cap >= 4 && E.airl(pr0, E.makeOrder(pr0, 'LST')).makespanWd === E.airl(tower, E.makeOrder(tower, 'LST')).makespanWd, 'the nominal crew plan finishes exactly when the schedule itself does');
const sols = findSolutions(tower, {}, { n: 24 });
ok(new Set(sols.map(s => Object.values(s.crews || {}).join())).size > 8, 'solutions differ in their crew allocation, not only in their sequence');
ok(sols.every(s => s.peak >= 1) && Math.max(...sols.map(s => s.peak)) > Math.min(...sols.map(s => s.peak)), 'peak crews is reported and varies');
let streamed = 0; for (const s of solutionStream(tower, {}, {})) { if (s && ++streamed >= 5) break; }
ok(streamed === 5, 'solutionStream yields solutions one at a time');
const lim = findSolutions(tower, { workforceLimit: 3 }, { n: 12 });
ok(lim.length === 12 && lim.every(s => s.peak <= 3), 'a workforce limit of 3 holds on every solution (peak ' + Math.max(...lim.map(s => s.peak)) + ')');
const det = solutionDetail(tower, {}, sols[0], 12);
ok(det.hist.length === 12 && Math.max(...det.hist) === det.peak && Number.isFinite(det.S[tower.activities[1].id]), 'solutionDetail: histogram peak equals the reported peak, starts per activity');
const rated = findSolutions(tower, { resRate: { [LAB]: 3000 } }, { n: 6, seed: 1 }), plain = findSolutions(tower, {}, { n: 6, seed: 1 });
ok(rated[0].cost > plain[0].cost && rated[0].calendarDays === plain[0].calendarDays, 'a higher crew rate raises the cost and leaves the days');
ok(applyLevers(tower, { workforceLimit: 0 }).warnings.length === 1 && findSolutions(tower, { workforceLimit: 0 }, { n: 3 }).length >= 1, 'a workforce limit of 0 is refused with a warning, the plan still runs');

// ---- the scenario editor reducer
const ed0 = editorFor(tower, { name: 'x' });
ok(isBase(tower, ed0) && Object.keys(leversOf(tower, ed0)).length === 0, 'a fresh editor is the base plan: no levers');
const crane = tower.resources.find(r => r.name === 'Tower crane');
let ed = editorReduce(tower, ed0, { type: 'avail', id: crane.id, value: 2 });
ed = editorReduce(tower, ed, { type: 'rate', id: LAB, value: 120 });
ed = editorReduce(tower, ed, { type: 'limit', value: 6 });
ed = editorReduce(tower, ed, { type: 'saturate', value: true });
ed = editorReduce(tower, ed, { type: 'overtime', value: '*' });
const lv = leversOf(tower, ed);
ok(lv.caps[crane.id] === 2 && lv.workforceLimit === 6 && lv.saturate && lv.overtime.factor === 5 / 6 && lv.resRate[LAB] === 960, 'avail, rate ($/crew/hr x 8), workforce limit, saturate, overtime become levers');
ok(describeFromSettings(tower, editorReduce(tower, editorFor(tower), { type: 'avail', id: crane.id, value: 2 })) === 'Tower crane available 2 (base 1).', 'Describe from settings: one crew lever names the difference from the base');
const refused = [{ type: 'avail', id: crane.id, value: 0 }, { type: 'avail', id: crane.id, value: 2.5 }, { type: 'limit', value: 'x' }, { type: 'rate', id: LAB, value: -1 }];
ok(refused.every(x => editorReduce(tower, ed, x).error), 'bad values are refused with a reason');
ok(editorReduce(tower, ed, refused[0]).avail[crane.id] === 2, 'a refused value keeps the old state');
ok(leversOf(tower, editorReduce(tower, ed, { type: 'avail', id: crane.id, value: crane.cap })).caps === undefined, 'putting a value back to the base drops that lever');
ok(editorReduce(rt, editorFor(rt), { type: 'overtime', value: '*' }).error, 'overtime is refused on a 7-day calendar');
const back = editorReduce(tower, ed, { type: 'reset' });
ok(isBase(tower, back) && back.name === 'x', 'Reset goes back to the base and keeps the name');
const rows = rowsOf(tower);
ok(rows.labor[0].pool && rows.labor[0].rate > 0 && rows.equipment.some(r => r.id === crane.id && r.avail === 1 && r.rate > 0), 'rows: the labour pool first with a $/crew/hr, the tower crane under equipment with # available');
const viaText = editorReduce(tower, editorFor(tower), { type: 'text', value: 'rate of labour crews 120' });
ok(leversOf(tower, viaText).resRate[LAB] === 960 && viaText.name, 'a sentence fills the editor');
ok(editorReduce(tower, editorFor(tower), { type: 'text', value: 'gibberish' }).error, 'a sentence that is no scenario sets an error');
const sentences = [
  [tower, 'workforce limit 40', (w) => w.levers.workforceLimit === 40],
  [tower, 'Saturate', (w) => w.levers.saturate === true],
  [tower, 'Overtime on Tower crane', (w) => w.levers.overtime && w.levers.overtime.res === crane.id],
  [tower, 'Tower crane crews 1 to 3', (w) => w.levers.caps[crane.id] === 3],
  [tower, 'rate of Tower crane 300', (w) => w.levers.resRate[crane.id] === 2400],
  [tower, 'rate of crews to 95.5', (w) => w.levers.resRate[LAB] === 764],
];
for (const [p, text, check] of sentences) { const w = whatIfFromText(p, text); ok(w.levers && check(w), 'parses "' + text + '" -> ' + w.name); }
ok(whatIfFromText(tower, 'workforce limit 0').levers === null, 'workforce limit 0 is refused');
ok(whatIfFromText(tower, 'rate of the moon 300').levers === null, 'a rate for a resource that does not exist is refused');

// G35: Saturate raises every cap to total demand, except resources the planner locked at their current count.
function bore() {
  const H = 80, act = (id) => ({ id, name: id, dur: 3, preds: [], req: { TBM: 1, crew: 2 }, cal: 'wd5', crash: null, wbs: id });
  return { key: 'custom', name: 'bore', unit: 'd', horizon: H, defaultCal: 'wd5',
    calendars: { wd5: E.makeCalendar('wd5', 'Mon-Fri', [1, 1, 1, 1, 1, 0, 0], 0, H) },
    resources: [{ id: 'TBM', name: 'TBM', cap: 1, rate: 0 }, { id: 'crew', name: 'Crew', cap: 2, rate: 0 }],
    activities: [act('A'), act('B')], dayCost: 0, deadlineWd: null, penaltyPerDay: 0 };
}
const boreP = bore();
const boreCap = (lv, id) => applyLevers(boreP, lv).project.resources.find(r => r.id === id).cap;
const boreFin = (lv) => { const q = applyLevers(boreP, lv).project; return E.airl(q, E.makeOrder(q, 'LST')).makespanWd; };
ok(boreCap({ saturate: true, locked: ['TBM'] }, 'TBM') === 1, 'a locked resource keeps its cap');
ok(boreCap({ saturate: true, locked: ['TBM'] }, 'crew') === 4, 'the other resources rise to total demand');
ok(boreCap({ saturate: true }, 'TBM') === 2 && boreCap({ saturate: true }, 'crew') === 4, 'saturate with no locks still raises every cap');
ok(applyLevers(boreP, { saturate: true, locked: ['ghost'] }).warnings.some(w => /no resource ghost/.test(w)), 'a locked id that is not a resource warns');
ok(boreFin({ saturate: true, locked: ['TBM', 'crew'] }) === boreFin({}), 'all locked equals the base finish (' + boreFin({}) + ')');
let lockEd = editorReduce(boreP, editorFor(boreP), { type: 'saturate', value: true });
lockEd = editorReduce(boreP, lockEd, { type: 'lock', id: 'TBM' });
ok(leversOf(boreP, lockEd).locked.join() === 'TBM' && scenarioTitle(boreP, lockEd) === 'Saturate all resources except TBM', 'the scenario names the locked resource');
ok(!('locked' in leversOf(boreP, editorReduce(boreP, lockEd, { type: 'saturate', value: false }))), 'locks stay off the lever while Saturate is off');

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
