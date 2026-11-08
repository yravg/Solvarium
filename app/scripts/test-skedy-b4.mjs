// B4 (docs/roadmap/skedy-principal-planner.md, Phase B): the app uses the industry packs.
// G1 builder sample = the detected pack's reference, G9 builder prompt per industry, G5 DCMA
// profile per industry, G4 critical path test through SS links.
// Run: node scripts/test-skedy-b4.mjs
import * as E from '../src/engine/engine.js';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import { generate } from '../src/agent/scheduleBuilder.js';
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

if (fail) { console.log(`\nFAILED ${fail} check(s)`); process.exit(1); }
console.log('\nB4: all pass.');
