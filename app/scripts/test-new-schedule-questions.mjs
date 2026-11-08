// New schedule wizard question set (NS-04): defaults from packs, validation, answer state, drop-in fill. Usage: node scripts/test-new-schedule-questions.mjs
import { QUESTIONS, defaultsFor, validateAnswer, startWizard, setAnswer, skipQuestion, fillFrom, nextKey, summaryRows } from '../src/analysis/newschedule/questions.js';
import { INDUSTRY_PACKS } from '../src/agent/industry/index.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

console.log('set and defaults');
ok(QUESTIONS.length === 11 && QUESTIONS[0].id === 'Q1' && QUESTIONS.filter(q => q.required).map(q => q.id).join() === 'Q1,Q3,Q4', '11 questions, Q1 Q3 Q4 required');
for (const p of INDUSTRY_PACKS) {
  const d = defaultsFor(p.id);
  const bads = Object.keys(d).filter(k => k !== 'identity' && k !== 'dates' && validateAnswer(k, d[k]));
  ok(!bads.length, p.id + ': every pack default (except the ones that need the planner) validates ' + bads.join());
}
ok(defaultsFor('road').week.workdays === 6 && defaultsFor('road').week.hoursPerDay === 10, 'road pack: 6 days x 10 h');
ok(defaultsFor('nope').week.workdays === 5 && defaultsFor('nope').identity.pack === 'none', 'unknown pack: neutral defaults');

console.log('validation');
ok(validateAnswer('week', { workdays: 4, hoursPerDay: 8 })?.field === 'workdays', 'workdays 4 refused');
ok(validateAnswer('week', { workdays: 6, hoursPerDay: 25 })?.field === 'hoursPerDay', 'hours 25 refused');
ok(validateAnswer('dates', { start: '2026-02-30', dataDate: '2026-03-01' })?.field === 'start', 'impossible date refused');
ok(validateAnswer('dates', { start: '2026-03-02', dataDate: '2026-03-01' })?.field === 'dataDate', 'data date before start refused');
ok(validateAnswer('dates', { start: '2026-03-02', dataDate: '2026-03-02', target: '2026-01-01' })?.field === 'target', 'target before start refused');
ok(validateAnswer('dates', { start: '2026-03-02', dataDate: '2026-03-02' }) === null, 'good dates pass');
ok(validateAnswer('identity', { code: 'bad code!', name: 'X', pack: 'road' })?.field === 'code', 'code with space refused');
ok(validateAnswer('identity', { code: 'P1', name: 'X', pack: 'zzz' })?.field === 'pack', 'unknown pack refused');
ok(validateAnswer('resources', { resources: [{ name: 'A', cap: 1 }, { name: 'A', cap: 2 }] })?.field === 'resources', 'duplicate resource refused');
ok(validateAnswer('holidays', { holidays: [], extra: [1, 2, 3, 4].map(i => ({ id: 'c' + i, workdays: 5 })) })?.field === 'extra', 'more than 3 extra calendars refused');
ok(validateAnswer('quality', { dcma: true, baseline: true, highFloat: 0 })?.field === 'highFloat', 'highFloat 0 refused');
ok(validateAnswer('nothing', {})?.code === 'unknown_question' && validateAnswer('week', null) !== null, 'unknown key and null do not throw');

console.log('state, skip, order');
let st = startWizard('road');
ok(nextKey(st) === 'identity', 'asks identity first');
let r = setAnswer(st, 'identity', { code: 'RD1', name: 'Road', pack: 'road' });
ok(!r.error && r.state.given.identity === 'user' && nextKey(r.state) === 'scope', 'answer moves on');
const keep = r.state; r = setAnswer(keep, 'week', { workdays: 3, hoursPerDay: 8 });
ok(r.error && r.state === keep, 'invalid answer leaves state unchanged');
ok(skipQuestion(keep, 'dates') === keep, 'required question cannot be skipped');
st = skipQuestion(keep, 'scope');
ok(st.given.scope === 'default' && nextKey(st) === 'dates', 'skip keeps the pack default');
st = setAnswer(st, 'identity', { code: 'RD1', name: 'Road', pack: 'building' }).state;
ok(st.answers.week.workdays === defaultsFor('building').week.workdays && st.answers.scope === keep.answers.scope, 'new pack re-bases only unanswered questions');

console.log('drop-in fill');
const f = fillFrom(startWizard('building'), { identity: { code: 'X1', name: 'From file', pack: 'building' }, week: { workdays: 6, hoursPerDay: 9 }, dates: { start: 'bad', dataDate: 'bad' }, units: { currency: 'Rp', dateFormat: 'yyyy-mm-dd' } }, 'file', { week: 'Calendar sheet row 3' });
ok(f.state.given.week === 'file' && f.state.cites.week === 'Calendar sheet row 3', 'filled from file with its source cite');
ok(f.rejected.length === 1 && f.rejected[0].key === 'dates', 'bad value rejected and named');
ok(nextKey(f.state) === 'scope' && !('identity' in {}) && f.state.given.identity === 'file' && f.state.given.units === 'file', 'asks only what is missing: answered questions are not asked again');
let u = setAnswer(startWizard('building'), 'week', { workdays: 5, hoursPerDay: 8 }).state;
u = fillFrom(u, { week: { workdays: 7, hoursPerDay: 24 } }, 'pdf').state;
ok(u.answers.week.workdays === 5, 'a file never overwrites a user answer');
const rows = summaryRows(f.state);
ok(rows.length === 11 && rows.find(x => x.key === 'week').source === 'file' && rows.find(x => x.key === 'scope').source === 'default', 'summary shows the source of every row');

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
