// New schedule wizard build chain (NS-04): file adapter, PDF scan, answers -> solved project. Hand-computed cases, synthetic data.
// Usage: node scripts/test-new-schedule-build.mjs
import * as E from '../src/engine/engine.js';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import { packById } from '../src/agent/industry/index.js';
import { startWizard, setAnswer, fillFrom } from '../src/analysis/newschedule/questions.js';
import { fileToAnswers, parseDuration, parsePreds, parseDate } from '../src/analysis/newschedule/adapter.js';
import { pdfToAnswers } from '../src/analysis/newschedule/pdf.js';
import { buildProject } from '../src/analysis/newschedule/build.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' got ' + JSON.stringify(a)));
const schedule = scheduleApi({ E });
const TODAY = '2026-10-05', START = '2026-11-02'; // a Monday

const stateOf = (pack, extra = {}) => {
  let st = startWizard(pack);
  for (const [k, v] of Object.entries({ identity: { code: 'T1', name: 'Test build', pack }, dates: { start: START, dataDate: START }, ...extra })) {
    const r = setAnswer(st, k, v); if (r.error) throw new Error(k + ' ' + JSON.stringify(r.error)); st = r.state;
  }
  return st;
};

console.log('parsers');
eq(parseDuration('40h', 8), { wd: 5, rounded: false }, '40h at 8 h/day = 5 wd');
eq(parseDuration('40h', 10), { wd: 4, rounded: false }, '40h at 10 h/day = 4 wd');
eq(parseDuration('2w'), { wd: 10, rounded: false }, '2w = 10 wd');
eq(parseDuration('3.5d'), { wd: 4, rounded: true }, '3.5d rounds up and says so');
ok(parseDuration('soon') === null, 'text is not a duration');
eq(parsePreds('A10, A20FS+2, 30SS').preds, [{ id: 'A10', type: 'FS', lag: 0 }, { id: 'A20', type: 'FS', lag: 2 }, { id: '30', type: 'SS', lag: 0 }], 'predecessor grammar');
eq(parsePreds('A30 SS+2d; B1FF-1').preds, [{ id: 'A30', type: 'SS', lag: 2 }, { id: 'B1', type: 'FF', lag: -1 }], 'spaces, d unit, negative lag');
eq(parsePreds('A10, ??').bad, ['??'], 'a bad token is reported');
eq([parseDate('05/11/2026'), parseDate('05/11/2026', 'mm/dd/yyyy'), parseDate('5-Nov-26'), parseDate('2026-11-05'), parseDate(46331), parseDate('31/02/2026')],
  ['2026-11-05', '2026-05-11', '2026-11-05', '2026-11-05', '2026-11-05', null], 'dates by format, Excel serial, invalid day');

console.log('file adapter: rows');
const HEAD = ['Activity ID', 'Activity Name', 'Duration', 'Predecessors', 'WBS', 'Resource', 'Qty', 'Unit', 'Cost', 'Start', 'Notes'];
const ROWS = [
  ['A10', 'Start', 0, '', 'Prelim', '', '', '', '', '02/11/2026', ''],
  ['A20', 'Mobilise', '5d', 'A10', 'Prelim', 'Labour x4', '', '', '$1,500.50', '', ''],
  ['A30', 'Excavate', '40h', 'A20', 'Site', 'Excavator x2; Labour x4', 120, 'm3', '', '', ''],
  ['A40', 'Foundation', 4, 'A30 SS+2', 'Site', '', '', '', '', '', ''],
  ['A50', 'Structure', 6, 'A40', 'Site', '', '', '', '', '', ''],
  ['A60', 'Handover', 0, 'A50, A30FF', 'Close', '', '', '', '', '', ''],
];
const read = { kind: 'rows', headers: HEAD, rows: ROWS, sheet: 'Plan' };
const fa = fileToAnswers(read);
ok(fa.ok && fa.project.activities.length === 6, '6 activities read');
eq(fa.project.activities[2].dur, 5, 'A30 40h -> 5 wd');
eq(fa.project.activities[3].preds, [{ id: 'A30', type: 'SS', lag: 2 }], 'A40 SS+2 read');
eq(fa.unmapped, ['Notes'], 'unmapped header listed, not dropped');
eq(fa.partial.dates, { start: START, dataDate: START }, 'start date from the file');
eq(fa.partial.resources.resources, [{ name: 'Labour', cap: 4, rate: 0 }, { name: 'Excavator', cap: 2, rate: 0 }], 'resource roster with counts');
eq(fa.partial.materials.materials, [{ name: 'Excavate', unit: 'm3', qty: 120 }], 'qty + unit = material');
eq(fa.partial.units.currency, '$', 'currency symbol from cost');
eq(fa.partial.structure, { levels: 1, prefix: 'A', step: 10 }, 'id rule inferred: prefix A step 10');
ok(/Plan row 2 start/.test(fa.cites.dates), 'cite names sheet and row: ' + fa.cites.dates);
ok(fa.project.activities[1].cost === 1500.5, 'cost parsed');
const noCols = fileToAnswers({ kind: 'rows', headers: ['foo', 'bar'], rows: [[1, 2]] });
ok(!noCols.ok && noCols.warnings[0].kind === 'no_columns', 'no usable columns -> not ok, no throw');
ok(!fileToAnswers(null).ok && !fileToAnswers({ kind: 'rows' }).ok, 'junk input -> not ok, no throw');

console.log('build: no template, file only (hand computed)');
let st = stateOf('none', {});
st = fillFrom(st, fa.partial, 'file', fa.cites).state;
const b = buildProject(st, { schedule, file: fa, today: TODAY });
ok(b.ok, 'builds without problems ' + JSON.stringify(b.problems));
eq(b.project.activities.map(a => a.id), ['A10', 'A20', 'A30', 'A40', 'A50', 'A60'], 'file is the base');
eq(b.dates.A30.finish, '2026-11-13', 'A30 5 wd from Mon 9 Nov ends Fri 13 Nov');
eq(b.dates.A40.finish, '2026-11-16', 'A40 SS+2 starts Wed 11 Nov, 4 wd ends Mon 16 Nov');
eq(b.dates.A50.finish, '2026-11-24', 'A50 6 wd from Tue 17 Nov ends Tue 24 Nov');
eq(b.project.activities[2].req, { R2: 2, R1: 4 }, 'resource names mapped to ids');
eq(b.project.resources.map(r => [r.id, r.name, r.cap]), [['R1', 'Labour', 4], ['R2', 'Excavator', 2]], 'roster in the project');
ok(b.project.horizon > 0 && b.project.calendars.main.hoursPerDay === 8, 'calendar built, hours kept');
const again = buildProject(st, { schedule, file: fileToAnswers(read), today: TODAY });
ok(JSON.stringify(b) === JSON.stringify(again), 'deterministic: byte-identical JSON');

console.log('build: answers change the calendar');
const hs = stateOf('none', { holidays: { holidays: ['2026-11-10'], extra: [{ id: 'night', workdays: 7 }] } });
const bh = buildProject(hs, { schedule, file: fa, today: TODAY });
eq(bh.dates.A30.finish, '2026-11-16', 'holiday Tue 10 Nov pushes A30 to Mon 16 Nov');
ok(bh.project.calendars.night && bh.project.calendars.night.week.every(x => x === 1), 'extra 7-day calendar added');
const six = buildProject(stateOf('none', { week: { workdays: 6, hoursPerDay: 10 } }), { schedule, file: fa, today: TODAY });
eq(six.dates.A30.finish, '2026-11-12', 'a 6-day week: A20 ends Fri 6 Nov, A30 runs Sat 7, Mon 9-Thu 12');
eq(six.project.calendars.main.hoursPerDay, 10, 'hours per day stored');

console.log('build: bad input gives problems, never throws');
ok(buildProject(stateOf('none'), { schedule, today: TODAY }).problems[0].kind === 'no_base', 'no pack and no file -> no_base');
ok(buildProject(stateOf('none'), { schedule, file: noCols, today: TODAY }).problems[0].kind === 'no_base', 'unreadable file -> no_base');
ok(buildProject(null, { schedule, today: TODAY }).problems[0].kind === 'bad_start', 'no state -> bad_start');
const cyc = fileToAnswers({ kind: 'rows', headers: ['ID', 'Name', 'Dur', 'Pred'], rows: [['A', 'One', 1, 'B'], ['B', 'Two', 1, 'A']] });
const bc = buildProject(stateOf('none'), { schedule, file: cyc, today: TODAY });
ok(!bc.ok && bc.problems.some(p => p.kind === 'loop') && bc.dates === null, 'cycle -> loop problem, no dates');
const miss = fileToAnswers({ kind: 'rows', headers: ['ID', 'Name', 'Dur', 'Pred'], rows: [['A', 'One', 1, ''], ['B', 'Two', 1, 'Z9']] });
const bm = buildProject(stateOf('none'), { schedule, file: miss, today: TODAY });
ok(bm.warnings.some(w => w.kind === 'missing_pred' && w.pred === 'Z9'), 'unknown predecessor reported, link dropped');
const capped = buildProject(stateOf('none', { resources: { resources: [{ name: 'Labour', cap: 1, rate: 0 }, { name: 'Excavator', cap: 2, rate: 0 }] } }), { schedule, file: fa, today: TODAY });
ok(capped.problems.some(p => p.kind === 'over_cap' && p.id === 'A20'), 'file demand 4 over answered cap 1 -> over_cap');

console.log('build: pack template + file');
const pk = packById('road'), tmpl = pk.reference.spec.activities;
const t1 = tmpl[1];
const pf = fileToAnswers({ kind: 'rows', headers: ['ID', 'Name', 'Duration', 'Predecessors'], rows: [[t1.id, t1.name, t1.dur + 3, ''], ['ZZ1', 'Extra works', 4, t1.id]] });
const pb = buildProject(stateOf('road'), { schedule, file: pf, today: TODAY });
ok(pb.ok, 'road pack + 2 file rows builds ' + JSON.stringify(pb.problems));
eq(pb.plan.counts, { matched: 1, added: 1, kept: tmpl.length - 1, dropped: 0 }, 'plan counts');
eq(pb.project.activities.find(a => a.id === t1.id).dur, t1.dur + 3, 'file duration wins');
eq(pb.project.activities.length, tmpl.length + 1, 'template + 1 added');
const base = buildProject(stateOf('road'), { schedule, today: TODAY });
ok(base.ok && base.project.activities.length === tmpl.length && base.plan === null, 'pack alone builds');
ok(pb.finish >= base.finish, 'a longer activity never ends sooner');
const rn = buildProject(setAnswer(stateOf('road'), 'structure', { levels: 3, prefix: 'B', step: 5 }).state, { schedule, today: TODAY });
ok(rn.ok && rn.project.activities[0].id === 'B5' && rn.project.activities[1].id === 'B10', 'ID rule renumbers template ids');
ok(rn.project.activities.every(a => a.preds.every(p => rn.project.activities.some(x => x.id === p.id))), 'links follow the new ids');

console.log('structured project round trip');
const sa = fileToAnswers({ kind: 'project', project: bh.project, startDate: START }, { src: 'XER' });
ok(sa.ok, 'project read');
eq(sa.partial.week, { workdays: 5, hoursPerDay: 8 }, 'week and hours');
eq(sa.partial.holidays.holidays, ['2026-11-10'], 'holiday back to its date');
eq(sa.partial.holidays.extra, [{ id: 'night', workdays: 7 }], 'extra calendar read');
eq(sa.partial.dates, { start: START, dataDate: START }, 'start and data date');
ok(sa.partial.resources.resources.length === 2 && /XER/.test(sa.cites.week), 'resources, cite names the source');

console.log('milestone constraint');
const ms = buildProject(stateOf('none', { contract: { milestones: [{ id: 'Handover', date: '2026-12-01' }, { id: 'Nowhere', date: '2026-12-02' }], form: null } }), { schedule, file: fa, today: TODAY });
eq(ms.project.activities.find(a => a.id === 'A60').cstr, { type: 'FNLT', day: 30 }, 'Handover FNLT 1 Dec = day 29 + 1');
ok(ms.warnings.some(w => w.kind === 'milestone_unmatched' && w.id === 'Nowhere'), 'unmatched milestone reported');

console.log('pdf');
const TXT = '[page 1] Scope of Works. The Contractor shall commence the works on 4 January 2027. Phase 1: Site preparation and access. Piling and foundations are excluded from this package.\n'
  + '[page 3] Key milestone: mechanical completion on 15 June 2027. Final completion shall be achieved by 30 September 2027. The Contractor shall mobilise two piling crews and 1 barge.\n';
const pr = pdfToAnswers(TXT);
eq(pr.partial.dates, { start: '2027-01-04', dataDate: '2027-01-04', target: '2027-09-30' }, 'start and target dates');
eq(pr.items.find(i => i.kind === 'start').cite.page, 1, 'start cites page 1');
ok(/commence the works/.test(pr.items.find(i => i.kind === 'start').cite.quote), 'quote is the source sentence');
eq(pr.partial.contract.milestones, [{ id: 'mechanical completion', date: '2027-06-15' }].map(m => ({ id: pr.partial.contract.milestones[0].id, date: m.date })), 'milestone date');
eq(pr.partial.resources.resources, [{ name: 'Piling crew', cap: 2, rate: 0 }, { name: 'Barge', cap: 1, rate: 0 }], 'crew and vessel counts');
ok(pr.found.phases.length === 1 && pr.found.exclusions.length === 1, 'phase line and exclusion found');
ok(pr.cites.dates.startsWith('page 1:'), 'cite text for the summary');
const un = pdfToAnswers('   ');
ok(!un.ok && un.status === 'unreadable' && !Object.keys(un.partial).length, 'empty text -> unreadable');
const none = pdfToAnswers('[page 1] Lorem ipsum dolor sit amet.');
ok(none.ok && !Object.keys(none.partial).length, 'text with nothing to read invents nothing');
const fl = fillFrom(startWizard('none'), pr.partial, 'pdf', pr.cites);
ok(fl.rejected.length === 0 && fl.state.given.dates === 'pdf', 'PDF answers pass questions.js validation');

console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
