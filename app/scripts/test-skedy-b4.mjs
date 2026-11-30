// B4 (docs/roadmap/skedy-principal-planner.md, Phase B): the app uses the industry packs.
// G1 builder sample = the detected pack's reference, G9 builder prompt per industry, G5 DCMA
// profile per industry, G4 critical path test through SS links.
// Run: node scripts/test-skedy-b4.mjs
import * as E from '../src/engine/engine.js';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import { runHealth } from '../src/agent/dcma.js';
import { industryScheme } from '../src/agent/industryScheme.js';
import { DEFAULT_SCHEME } from '../src/analysis/quality/metrics.js';
import { generate, builderPrompt, parseReply, checkSpec } from '../src/agent/scheduleBuilder.js';
import { plannerReview } from '../src/agent/plannerChecks.js';
import { INDUSTRY_PACKS } from '../src/agent/industry/index.js';
import { OFFSHORE_SCENARIOS } from '../src/agent/samples/offshoreScenarios.js';

const TODAY = '2026-11-02';
const schedule = scheduleApi({ E });
let fail = 0;
const check = (name, cond, got) => { if (!cond) fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${got !== undefined ? '  → ' + got : ''}`); };
const score = (planner, got) => plannerReview(planner, { spec: got.spec, project: got.project, problems: got.problems, dates: got.dates }).score;

// ---------- G1: the builder without a model gives the industry schedule ----------
console.log('G1 builder sample per pack');
for (const p of INDUSTRY_PACKS) {
  const got = await generate({ schedule, answers: p.reference.answers, lang: 'en', today: TODAY });
  const s = score(p.reference.planner, got);
  check(`${p.id}: sample scores > 80 on its own review, no problems, ${p.calendar.workdays}-day week`,
    s > 80 && !got.problems.length && got.spec.workdays === p.calendar.workdays, `score ${s}, ${got.problems.length} problems`);
}
for (const s of OFFSHORE_SCENARIOS) {
  const got = await generate({ schedule, answers: s.answers, lang: 'en', today: TODAY });
  const sc = score(s.planner, got);
  check(`offshore ${s.id}: sample rises above 44`, sc > 44, sc);
}
{
  const got = await generate({ schedule, answers: { describe: 'Warehouse for a logistics firm', detail: 'resources' }, lang: 'en', today: TODAY });
  check('no pack matches: the warehouse sample, unchanged', got.spec.activities.length === 12 && got.spec.workdays === 5);
}

// ---------- G9: the builder prompt is industry-aware ----------
console.log('\nG9 builder prompt');
for (const p of INDUSTRY_PACKS) {
  const { system } = builderPrompt(p.reference.answers, 'en');
  check(`${p.id}: prompt names "${p.label.split(' (')[0]}" and workdays ${p.calendar.workdays}`, system.includes(p.label.split(' (')[0].toLowerCase()) && system.includes('"workdays":' + p.calendar.workdays));
}
{
  const { system } = builderPrompt({ describe: 'Warehouse', detail: 'activities' }, 'en');
  check('no pack: construction, workdays 5', system.includes('construction project schedules') && system.includes('"workdays":5'));
  check('prompt allows SS and FF links with a lag, reply format stays strict', /"type":"SS"|"FF"/.test(system) && /ONE JSON object/.test(system));
  const spec = parseReply({ text: JSON.stringify({ name: 'x', activities: [{ id: 'A', name: 'a', dur: 1, preds: [] }, { id: 'B', name: 'b', dur: 1, preds: [{ id: 'A', type: 'SS', lag: 2 }] }] }) });
  const r = (await generate({ schedule, answers: { describe: 'Warehouse', start: TODAY, detail: 'activities' }, lang: 'en', chat: async () => ({ toolArgs: spec }), modelId: 'ss', today: TODAY }));
  const b = r.project.activities.find(a => a.id === 'B');
  check('parseReply and checkSpec accept an SS pred with a lag', !r.problems.length && JSON.stringify(b.preds).includes('SS'), JSON.stringify(b.preds));
}

// ---------- G5: DCMA thresholds per industry ----------
console.log('\nG5 DCMA profile');
{
  const st = (fs, code) => fs.find(x => x.code === code).status;
  for (const sc of OFFSHORE_SCENARIOS) {
    const r = checkSpec(schedule, sc.reference, sc.answers, TODAY), cpm = E.solveCPM(r.project);
    const def = runHealth(r.project, cpm), off = runHealth(r.project, cpm, industryScheme('offshore-oil-gas'));
    check(`offshore ${sc.id}: critical density passes with the offshore scheme, not with the default`, st(off, 'EX2') === 'pass' && st(def, 'EX2') !== 'pass', `${st(def, 'EX2')} -> ${st(off, 'EX2')}`);
    check(`offshore ${sc.id}: long duration no worse with the offshore scheme`, ['pass', 'warn', 'fail'].indexOf(st(off, 'DU1')) <= ['pass', 'warn', 'fail'].indexOf(st(def, 'DU1')), `${st(def, 'DU1')} -> ${st(off, 'DU1')}`);
  }
  check('no pack, no scheme change', industryScheme(null) === DEFAULT_SCHEME && industryScheme('nope', DEFAULT_SCHEME) === DEFAULT_SCHEME);
  const road = industryScheme('road'), fl1 = road.metrics.find(m => m.code === 'FL1');
  check('road: high float threshold 60 on the real FL1 filter, base untouched', /tf_wd > 60/.test(fl1.filter) && !/tf_wd > 60/.test(DEFAULT_SCHEME.metrics.find(m => m.code === 'FL1').filter || ''));
  const bld = industryScheme('building'), du = bld.metrics.find(m => m.code === 'DU1');
  check('building: long duration threshold 150 on DU1', /rem > 150/.test(du.filter));
}

// ---------- G4: the critical path test skips activities that drive their successors from the start ----------
console.log('\nG4 critical path test through SS links');
{
  const sc = OFFSHORE_SCENARIOS[0], r = checkSpec(schedule, sc.reference, sc.answers, TODAY), cpm = E.solveCPM(r.project);
  const cp1 = runHealth(r.project, cpm).find(x => x.code === 'CP1');
  check('reuse-total: CP1 tests an activity whose finish drives the project and passes', cp1.status === 'pass' && !/at E10 /.test(cp1.text), cp1.text);
}

{
  // critical by float, but C is held by a fixed start date: delaying A moves nothing. That is a finding (the path is held by a date, not by logic), so the test keeps failing
  const spec = { name: 'held', workdays: 5, wbs: ['W'], activities: [
    { id: 'S', name: 'Start', wbs: 'W', dur: 0, preds: [] },
    { id: 'A', name: 'Prepare', wbs: 'W', dur: 5, preds: ['S'] },
    { id: 'B', name: 'Procure', wbs: 'W', dur: 5, preds: ['S'] },
    { id: 'C', name: 'Install', wbs: 'W', dur: 5, preds: ['A', 'B'], constraint: { type: 'MSO', date: '2026-11-09' } },
    { id: 'F', name: 'Finish', wbs: 'W', dur: 0, preds: ['C'] }] };
  const r = checkSpec(schedule, spec, { start: TODAY }, TODAY), cpm = E.solveCPM(r.project);
  const cp1 = runHealth(r.project, cpm).find(x => x.code === 'CP1');
  check('critical only through a fixed date: CP1 still FAILS on the first critical activity (by design, a constraint-driven path)', !r.problems.length && /at A /.test(cp1.text) && cp1.status === 'fail', r.problems.length ? JSON.stringify(r.problems) : cp1.text);
}
if (fail) { console.log(`\nFAILED ${fail} check(s)`); process.exit(1); }
console.log('\nB4: all pass.');
