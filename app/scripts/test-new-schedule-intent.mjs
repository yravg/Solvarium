// New schedule wizard agent door (NS-09): the chat sentence parse and the wizard prefill. Pure, no model.
// Usage: node scripts/test-new-schedule-intent.mjs
import { newScheduleIntent, prefillWizard } from '../src/analysis/newschedule/intent.js';
import { validateAnswer, nextKey } from '../src/analysis/newschedule/questions.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' got ' + JSON.stringify(a)));

const i = newScheduleIntent('new schedule for a 12 km pipeline starting 5 Jan 2027');
eq([i.pack, i.start, i.km], ['pipeline', '2027-01-05', 12], 'pack, start date and km from the sentence');
const st = prefillWizard(i);
eq(st.answers.dates, { start: '2027-01-05', dataDate: '2027-01-05' }, 'start date fills Q3');
eq([st.answers.scope.km, st.given.scope, st.given.dates, st.answers.identity.pack], [12, 'user', 'user', 'pipeline'], 'km fills the scope answer; the pack is chosen');
ok(/^chat: "new schedule for a 12 km/.test(st.cites.dates), 'the cite quotes the sentence');
eq(nextKey(st), 'identity', 'name and code are still asked first');
ok(st.given.identity === undefined && st.answers.identity.name === '', 'nothing invents a name');

console.log('wordings');
const id = newScheduleIntent('Jadwal baru untuk jalur pipa 8,5 km mulai 3 Maret 2027');
eq([id.start, id.km], ['2027-03-03', 8.5], 'Indonesian month and decimal comma');
eq(newScheduleIntent('new schedule for a bridge starting January 5, 2027').start, '2027-01-05', 'month first');
eq(newScheduleIntent('new schedule for a building starting 2027-02-10').start, '2027-02-10', 'ISO date');
eq(newScheduleIntent('new schedule for a building starting 31 Feb 2027').start, null, 'an impossible date is not taken');
eq(newScheduleIntent('new schedule').pack, null, 'bare "new schedule" opens it blank');
eq(newScheduleIntent('new schedule for something odd').pack, null, 'no pack when the sentence names none');

console.log('not a request');
for (const m of ['add a new schedule view', 'delay B by 3 days', 'what is the critical path', 'create a schedule for a bridge', '', null]) eq(newScheduleIntent(m), null, 'ignored: ' + m);

console.log('validation');
eq(validateAnswer('scope', { scope: null, km: -3 }), { code: 'invalid', field: 'km' }, 'a negative km is refused');
const bad = prefillWizard({ pack: 'pipeline', start: null, km: -3, quote: 'q' });
ok(bad.given.scope === undefined, 'an invalid km leaves the scope unanswered (no partial write)');
eq(prefillWizard(null).answers.identity.pack, 'none', 'no intent gives the blank wizard');

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
