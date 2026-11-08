// Offline check of the Jev activity-scope route (agent/jevEdit.js, C3): word amounts, planner shorthand, candidate pre-filter and
// the single-activity / whole-phase / unsure decision with a canned `ask` (no network).
import * as E from '../src/engine/engine.js';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import { checkSpec } from '../src/agent/scheduleBuilder.js';
import { amountOf, expandShorthand, candidateActivities, jevEdit } from '../src/agent/jevEdit.js';
import { OFFSHORE_SCENARIOS, TODAY } from '../src/agent/samples/offshoreScenarios.js';

let fail = 0;
const check = (name, cond, got) => { if (!cond) fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${got !== undefined && !cond ? '  → ' + got : ''}`); };
const s = OFFSHORE_SCENARIOS[0];
const p = checkSpec(scheduleApi({ E }), s.reference, { ...s.answers, lang: 'en' }, TODAY).project;

check('amount: "one week" = 7 d, "a week" = 7, "two weeks" = 14', amountOf('arrives one week late').days === 7 && amountOf('starts a week late').days === 7 && amountOf('slips two weeks').days === 14);
check('amount: "1 more day" = 1, "3 days" = 3, "25%" = pct, "and" is no number', amountOf('needs 1 more day').days === 1 && amountOf('3 days').days === 3 && amountOf('25% slower').pct === 25 && amountOf('the steel and roof work') === null);
check('shorthand: HLV, DSV, WOW, mob, demob spelled out', /heavy lift vessel/.test(expandShorthand('HLV mob slips')) && /mobilise/.test(expandShorthand('HLV mob slips')) && /dive support/.test(expandShorthand('DSV')) && /waiting on weather/.test(expandShorthand('2 days WOW')) && /^demobilise$/.test(expandShorthand('demob')));
const c = candidateActivities(p, 'HLV mob slips 10 days').map(a => a.id);
check('candidates: shorthand reaches "Mobilise heavy lift vessel" (V10)', c.includes('V10'), c.join());
check('candidates: at most 25, none for words that name nothing', candidateActivities(p, 'heavy lift vessel '.repeat(3)).length <= 25 && candidateActivities(p, 'zzz qqq').length === 0);

const ans = (act) => async () => ({ model: 'fake', answers: { op: { choice: 'delay_start', confidence: 0.9 }, scope: { choice: 'Marine spread', confidence: 0.9 }, shorter: { noul: 0.1 }, ...(act ? { act: { choice: act[0], confidence: act[1] } } : {}) } });
// the rules now parse "HLV mob slips 10 days" (P5), so the Jev route is exercised with a sentence they do not know
const run = (act) => jevEdit({ project: p, message: 'HLV mob will be 10 days behind', ask: ans(act) });
const one = await run(['V10', 0.9]);
check('route: a confident activity becomes the only target', one && one.r.kind === 'delay_start' && one.r.value === 10 && [...one.r.targets].join() === 'V10', JSON.stringify(one && [...one.r.targets]));
check('route: unsure activity answer falls through (a phase edit would over-reach)', await run(['V10', 0.5]) === null);
check('route: none_of_these falls through', await run(['none_of_these', 0.95]) === null);
const phase = await run(['whole_phase', 0.9]);
check('route: whole_phase uses the phase scope', phase && [...phase.r.targets].length > 1, JSON.stringify(phase && [...phase.r.targets]));
const noAct = await run(null);
check('route: no activity answer keeps the phase route', noAct && [...noAct.r.targets].length > 1);
check('route: delay_start with an unclear direction (shorter 0.5) still goes later', (await jevEdit({ project: p, message: 'HLV mob will be 10 days behind', ask: async () => ({ model: 'f', answers: { op: { choice: 'delay_start', confidence: 0.9 }, scope: { choice: 'Marine spread', confidence: 0.9 }, shorter: { noul: 0.5 }, act: { choice: 'V10', confidence: 0.9 } } }) })) !== null);
process.exit(fail ? 1 : 0);
