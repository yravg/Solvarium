// C5: Skedy explores what-if scenarios with solution clouds, time vs cost (src/agent/workflow/explore.js).
// Run: node scripts/test-skedy-explore.mjs   (npm run test:skedy-explore once wired)
import * as E from '../src/engine/engine.js';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import { checkSpec } from '../src/agent/scheduleBuilder.js';
import { OFFSHORE_SCENARIOS } from '../src/agent/samples/offshoreScenarios.js';
import { packById } from '../src/agent/industry/index.js';
import { planWhatIfs, whatIfFromText, findSolutions, exploreScenarios, compareSolutions, solutionProject } from '../src/agent/workflow/explore.js';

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

// ---- determinism and replay
const rt = offshore('reuse-total');
const lev = { caps: { [rt.resources.find(r => r.name === 'HLV').id]: 2 } };
const a = findSolutions(rt, lev, { seed: 3, n: 12 }), b = findSolutions(rt, lev, { seed: 3, n: 12 });
ok(JSON.stringify(a) === JSON.stringify(b), 'same seed, same cloud');
ok(a.length === 12, `12 distinct solutions asked, ${a.length} found`);
ok(JSON.stringify(a) !== JSON.stringify(findSolutions(rt, lev, { seed: 4, n: 12 })), 'another seed, another cloud');
let replayBad = 0;
for (const s of a) {
  const q = solutionProject(rt, lev, s), res = E.airl(q, s.order);
  if (!res.ok || res.makespanWd !== s.finish || res.makespan !== s.calendarDays || !E.auditSchedule(q, res).ok) replayBad++;
}
ok(replayBad === 0, 'every solution order replays identically through airl and passes the schedule audit');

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

// ---- the clouds
const costsOk = (r) => [r.base, ...r.scenarios].every(s => s.solutions.every(x => x.cost > 0 && Number.isFinite(x.cost) && x.finish > 0));
for (const id of ['reuse-total', 'reuse-topside', 'two-platforms']) {
  const p = offshore(id), r = exploreScenarios(p, planWhatIfs(p), { n: 12, budget: 60 });
  table(`${id} (${sc(id).name})`, r);
  ok(costsOk(r) && r.scenarios.every(s => s.solutions.length >= 5), `${id}: 5+ solutions per what-if, costs positive and finite`);
  ok(r.scenarios.find(s => s.id === 'saturate').best.finish <= r.base.best.finish, `${id}: saturate is not later than the base`);
}
// the two platforms queue for one HLV only through the planner's hard link (platform B lifts after A's topside set-down); that link stands in for
// the vessel, so freeing it shows what a second HLV buys
const two = sc('two-platforms'), freed = JSON.parse(JSON.stringify(two.reference));
for (const x of freed.activities) if (x.id === 'O20B') x.preds = x.preds.filter(q => (q.id || q) !== 'I50A');
const tp = build(freed, two.answers);
const rf = exploreScenarios(tp, planWhatIfs(tp), { n: 10, budget: 60 });
table('two-platforms, vessel link freed (one HLV by resource only)', rf);
const second = rf.scenarios.find(s => /hlv/i.test(s.name)), d = compareSolutions(rf.base.best, second.best);
ok(second.best.finish < rf.base.best.finish, `second HLV finishes earlier than the base: ${d.days} wd, ${d.calendarDays} calendar days, cost ${d.cost > 0 ? '+' : ''}${d.cost}`);

// ---- two industry packs
for (const id of ['building', 'road']) {
  const pk = packById(id), p = build(pk.reference.spec, pk.reference.answers), w = planWhatIfs(p, pk), r = exploreScenarios(p, w, { n: 12, budget: 60 });
  table(`pack ${id}`, r);
  ok(w.length >= 2 && costsOk(r), `${id}: ${w.length} what-ifs (${w.map(x => x.name).join('; ')})`);
}
ok(planWhatIfs(tower, building).some(w => w.id === 'overtime'), 'a 5-day building gets an overtime what-if');
ok(!planWhatIfs(rt).some(w => w.id === 'overtime'), 'a 7-day marine calendar gets none');

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
