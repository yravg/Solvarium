// P2 (docs/roadmap/skedy-principal-planner.md): the principal-planner checks, held to their
// acceptance. The three offshore references must score 100; six targeted mutations must each drop
// exactly the one check they were built to break; the sample-data builder (mockSpec, no model) must
// score below 50 on every scenario. The sequence check is also proved load-bearing for `groupBy`:
// with the tag removed from two-platforms, the per-platform pair order cannot hold.
// Run: node scripts/test-planner-checks.mjs
import * as E from '../src/engine/engine.js';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import { checkSpec, generate } from '../src/agent/scheduleBuilder.js';
import { plannerReview } from '../src/agent/plannerChecks.js';
import { OFFSHORE_SCENARIOS } from '../src/agent/samples/offshoreScenarios.js';

const TODAY = '2026-11-02';
const schedule = scheduleApi({ E });
const clone = (x) => JSON.parse(JSON.stringify(x));
const act = (spec, id) => spec.activities.find(a => a.id === id);

let fail = 0;
const check = (name, cond, got) => { if (!cond) fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${got !== undefined ? '  → ' + got : ''}`); };

/** checkSpec + plannerReview, exactly how the runner and the shelf will call them. */
function review(spec, answers = OFFSHORE_SCENARIOS[0].answers, planner = OFFSHORE_SCENARIOS[0].planner) {
  const r = checkSpec(schedule, spec, answers, TODAY);
  return plannerReview(planner, { spec, project: r.project, problems: r.problems, dates: r.dates });
}

// ---------- 1. every reference scores 100 ----------
console.log('references');
for (const s of OFFSHORE_SCENARIOS) {
  const rev = review(s.reference, s.answers, s.planner);
  check(`${s.id} reference scores 100`, rev.score === 100,
    rev.score === 100 ? rev.score : `${rev.score}: ${rev.checks.filter(c => !c.pass).map(c => c.id).join(', ')}`);
}

// ---------- 2. six targeted mutations, each drops exactly its own check ----------
// { check, what the mutation breaks } — one per isolatable check; concepts / critical / justInTime
// are held by the references above (a missing concept or a critical-list edit cannot be isolated
// from the other named checks).
const MUTATIONS = [
  ['sequences', 'platform preparation no longer waits for the donor shut-in', (m) => {
    act(m, 'O10').preds = ['E30'];
    act(m, 'P40').preds = ['P10', 'E30', 'S10'];
  }],
  ['milestones', 'Ready for start-up gets a one-day duration', (m) => { act(m, 'M30').dur = 1; }],
  ['vessels', 'the cargo barge demobilisation is deleted', (m) => {
    m.activities = m.activities.filter(a => a.id !== 'D30');
    act(m, 'M40').preds = ['M30', 'D10', 'D20'];
  }],
  ['exclusive', 'a second HLV task runs beside the topside lift (capacity raised to 2)', (m) => {
    m.caps = { HLV: 2 };
    act(m, 'M40').preds.push('X10');
    m.activities.splice(m.activities.findIndex(a => a.id === 'M40'), 0,
      { id: 'X10', name: 'Heavy lift vessel pre-lay support', wbs: 'Marine spread', dur: 10, preds: [{ id: 'O20', type: 'SS', lag: 0 }], resources: [{ name: 'HLV', qty: 1 }] });
  }],
  ['logic', 'an activity floats with no predecessor and no successor', (m) => {
    m.activities.splice(m.activities.findIndex(a => a.id === 'M40'), 0, { id: 'Z10', name: 'Extra survey', wbs: 'Engineering', dur: 1, preds: [] });
  }],
  ['calendar', 'the working week drops to five days', (m) => { m.workdays = 5; }],
];
console.log('\nmutations (reuse-total reference)');
for (const [target, what, mutate] of MUTATIONS) {
  const spec = clone(OFFSHORE_SCENARIOS[0].reference);
  mutate(spec);
  const rev = review(spec);
  const dropped = rev.checks.filter(c => !c.pass).map(c => c.id);
  check(`${target}: "${what}" drops exactly ${target}`, dropped.length === 1 && dropped[0] === target,
    dropped.length ? `${dropped.length} dropped: ${dropped.join(', ')}` : 'nothing dropped');
  check(`${target}: the other ${rev.checks.length - 1} checks stay full`, rev.checks.filter(c => c.pass).length === rev.checks.length - 1,
    rev.checks.filter(c => !c.pass).map(c => c.id).join(', ') || 'all full');
}

const two = OFFSHORE_SCENARIOS.find(s => s.id === 'two-platforms');
// ---------- 2b. the two remaining mutations of the P2 brief ----------
console.log('\nmutations (named in the P2 brief)');
const dropped = (rev) => rev.checks.filter(c => !c.pass).map(c => c.id);
{
  const m = clone(OFFSHORE_SCENARIOS[0].reference);
  act(m, 'V10').preds = ['M0']; // vessel mobilises from NTP only: it would idle for months
  const d = dropped(review(m));
  check('justInTime: "Mobilise heavy lift vessel starts from NTP only" drops exactly justInTime', d.length === 1 && d[0] === 'justInTime', d.join(', ') || 'nothing dropped');
}
{
  const m = clone(two.reference);
  const o = act(m, 'O20B'); o.preds = o.preds.filter(p => (p.id || p) !== 'I50A');
  delete m.caps;
  const d = dropped(review(m, two.answers, two.planner));
  check('exclusive: "no vessel link O20B <- I50A, no caps" drops exactly exclusive', d.length === 1 && d[0] === 'exclusive', d.join(', ') || 'nothing dropped');
}

// ---------- 3. groupBy is load-bearing for a two-platform campaign ----------
{
  const global = review(two.reference, two.answers, { ...two.planner, groupBy: undefined });
  check('two-platforms without groupBy fails sequences (the pair order is per platform)', !global.checks.find(c => c.id === 'sequences').pass,
    global.checks.find(c => c.id === 'sequences').detail.split(' | ')[0]);
  const tagged = review(two.reference, two.answers, two.planner);
  check('two-platforms with groupBy passes sequences', tagged.checks.find(c => c.id === 'sequences').pass);
}

// ---------- 4. the generic sample-data builder (no model, no industry match) scores below 50 everywhere ----------
// B4: with an industry in the answers the sample is the pack's reference (scored in test-skedy-b4.mjs), so the
// discrimination proof strips the industry fields and keeps the warehouse sample.
console.log('\nscenario          sample  reference');
let sampleBelow = true;
for (const s of OFFSHORE_SCENARIOS) {
  const got = await generate({ schedule, answers: { ...s.answers, describe: 'Project', type: '', location: '', milestones: '' }, lang: 'en', today: TODAY });
  const sample = plannerReview(s.planner, { spec: got.spec, project: got.project, problems: got.problems, dates: got.dates });
  const ref = review(s.reference, s.answers, s.planner);
  if (!(sample.score < 50)) sampleBelow = false;
  console.log(`${s.id.padEnd(16)}  ${String(sample.score).padStart(6)}  ${String(ref.score).padStart(9)}  ${sample.checks.filter(c => !c.pass).map(c => c.id).join(', ')}`);
}
check('the generic sample-data builder scores below 50 on every scenario', sampleBelow);

if (fail) { console.log(`\nFAILED ${fail} check(s)`); process.exit(1); }
console.log('\nprincipal-planner checks: all pass.');
