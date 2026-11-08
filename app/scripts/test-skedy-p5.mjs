// P5 (G2 shorthand, G3 head-word scope): the planner's sentences through the rule parser, plus guards that the
// same sentences on other projects never give a wrong confident edit. Run: node scripts/test-skedy-p5.mjs
import * as E from '../src/engine/engine.js';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import { checkSpec } from '../src/agent/scheduleBuilder.js';
import { resolveEditIntent, collectChips, chipsToFilter, filterIsEmpty, filterActivities } from '../src/agent/agent.js';
import { expandShorthand } from '../src/agent/shorthand.js';
import { OFFSHORE_SCENARIOS, TODAY } from '../src/agent/samples/offshoreScenarios.js';
import { INDUSTRY_PACKS } from '../src/agent/industry/index.js';

let fail = 0;
const check = (name, cond, got) => { if (!cond) fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${got !== undefined && !cond ? '  → ' + got : ''}`); };
const api = scheduleApi({ E });
const build = (sc) => checkSpec(api, sc.reference, { ...sc.answers, lang: 'en' }, TODAY).project;
const ask = (p, q) => { const r = resolveEditIntent(p, q); return { kind: r.kind, value: r.value, ids: r.proposal ? [...new Set(r.proposal.edits.map(e => e.activityId))].sort().join() : '' }; };
const show = (r) => `${r.kind} ${r.value} ${r.ids}`;

const MISSES = [ // scenario index, sentence, op, value, ids
  [0, 'Pile installation will be 25% slower', 'multiply_duration', 1.25, 'I30'],
  [0, 'Pipelay will take 3 days longer', 'add_duration_days', 3, 'L10'],
  [0, 'HLV mob slips 10 days', 'delay_start', 10, 'V10'],
  [0, 'The heavy lift vessel arrives one week late', 'delay_start', 7, 'V10'],
  [0, 'Allow 2 days WOW on the topside lift', 'add_duration_days', 2, 'I50'],
  [1, 'Jacket fabrication slips 2 weeks', 'add_duration_days', 14, 'P10'],
];
const projects = OFFSHORE_SCENARIOS.map(build);
for (const [i, q, kind, value, ids] of MISSES) {
  const r = ask(projects[i], q);
  check(`${q}: ${kind} ${value} on ${ids}`, r.kind === kind && Math.abs(r.value - value) < 1e-6 && r.ids === ids, show(r));
}

check('word numbers and shorthand expand', expandShorthand('DSV demob slips two weeks') === 'delay demobilise dive support vessel by 2 weeks', expandShorthand('DSV demob slips two weeks'));
check('#mention is left alone', expandShorthand('Delay #HLV by 3 days') === 'Delay #HLV by 3 days');
check('the plain sentence "Extend #P10 by 15 days" is unchanged', expandShorthand('Extend #P10 by 15 days') === 'Extend #P10 by 15 days');
check('an ID such as HLV-10 or MOB2 is not shorthand', expandShorthand('delay HLV-10 by 5 days') === 'delay HLV-10 by 5 days' && expandShorthand('delay MOB2 by 5 days') === 'delay MOB2 by 5 days');

// guards: the same sentences elsewhere give an unknown or a small, named edit, never a sweep over many rows
const others = [['construction demo', E.buildConstruction()], ...INDUSTRY_PACKS.filter(p => p.reference && p.reference.spec).map(p => [p.id, checkSpec(api, p.reference.spec, { ...p.reference.answers, lang: 'en' }, TODAY).project])];
for (const [name, p] of others) {
  const bad = MISSES.map(m => [m[1], ask(p, m[1])]).filter(([, r]) => r.kind !== 'unknown' && r.ids.split(',').length > 3);
  check(`guard ${name}: no planner sentence sweeps more than 3 activities`, !bad.length, bad.map(([q, r]) => q + ' ' + show(r)).join(' | '));
}
// questions keep the old per-word scope (the phrase rule is for edits only); expected ids recorded from the pre-P5 agent.js
const demo = E.buildConstruction();
const QUESTIONS = [['Show the critical path for the frame', 'A14,A15'], ['Which activities in the roof finish late?', 'A16,A17'], ['When does the Piling start?', 'A7,A8'],
  ['What is the duration of the steel frames?', 'A14,A15'], ['How many excavation activities are there?', 'A4,A5'], ['Why is the roof activity late?', 'A16,A17'],
  ['List the foundation concrete activities', ''], ['Show me the pile cap activities', 'A9,A10'], ['Which excavation works are critical?', ''], ['When does the pile installation finish?', 'A9,A10']];
for (const [q, want] of QUESTIONS) {
  const f = chipsToFilter(collectChips(demo, q)), got = filterIsEmpty(f) ? '' : filterActivities(demo, f).map(a => a.id).join();
  check('question scope unchanged: ' + q, got === want, got);
}
process.exit(fail ? 1 : 0);
