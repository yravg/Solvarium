// Synthetic sample datasets for the F42 workflows (APP-012): small Spider-shaped JSON files (and a TSV table set) a user can download and load with the
// Import wizard (F16). No vendor text, no client data: names are generic, every number is hand-computed in scripts/test-sample-sets.mjs.
// All start Monday 15-Jul-2024 08:00 on a Mon-Fri 8-12 + 13-17 calendar (CAL); `cal` also has a Mon-Sat calendar (C6).
//
//   SAMPLES[key] = { files(): [{ name, text | bytes, mime }] }      SAMPLE_OF[workflow id] = key
import { spiderToProject } from '../../io/spider.js';
import { projectToTsv, tsvZip } from './spiderTsv.js';

const p2 = (n) => String(n).padStart(2, '0');
const sd = (y, m, d, h = 0) => `${p2(m)}/${p2(d)}/${p2(y % 100)}  ${p2(h)}:00:00`;
const START = sd(2024, 7, 15, 8), START_S = String(Date.UTC(2024, 6, 15, 8) / 1000);
const hrs = (days, h) => Object.fromEntries(days.map(d => [d, String(h)]));
const WK5 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], WK6 = [...WK5, 'Sat'];
const rows = (week, nums) => nums.flatMap(n => [['8:00', '12:00'], ['13:00', '17:00']].map(([s, f]) => ({ WeekCode: week, DayNumber: String(n), Start: s, Fin: f })));
const act = (code, name, days, x = {}) => ({ Code: code, Name: name, Calen: 'CAL', DPH: days ? 'Duration' : 'Milestone', ...(days ? { DurPlan: String(days * 8) } : {}), ...x });
const fs = (pred, succ) => ({ PredCode: pred, SuccCode: succ, TypeSF: 'Finish-Start', LagType: 'Time', Calen: 'CAL', f_UseInSched: 'Yes', f_ResourLink: 'No' });
const doc = (code, name, acts, links, { resources = [], assigns = [], six = false } = {}) => ({
  project: { Code: code, Name: name, CurTime: START_S },
  weeks: [{ Code: 'W5', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...hrs(WK5, 8) }, ...(six ? [{ Code: 'W6', Name: 'Mon-Sat with lunch', MeanWorkDay: '8', WorkDays: '6', WorkHours: '48', ...hrs(WK6, 8) }] : [])],
  days: [...rows('W5', [2, 3, 4, 5, 6]), ...(six ? rows('W6', [2, 3, 4, 5, 6, 7]) : [])],
  calendars: [{ Code: 'CAL', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'W5', ...hrs(WK5, 8) },
    ...(six ? [{ Code: 'C6', Name: 'Mon-Sat with lunch', MeanWorkDay: '8', WorkDays: '6', WorkHours: '48', WeekCode: 'W6', ...hrs(WK6, 8) }] : [])],
  excepts: [], calendarsExcepts: [], obsCont: [{ Calen: 'CAL', AsapStart: START }],
  activities: acts, links, resources, assigns,
});

// props (u1, batch, update pair): a three-step chain, 5 + 10 + 3 = 18 working days -> Wed 07-Aug-2024 17:00
const props = (bDays = 10) => doc('SAMPLE-PROPS', 'Sample project (properties)', [act('A', 'Mobilise', 5), act('B', 'Build', bDays), act('C', 'Hand over', 3), act('END', 'Completion', 0)], [fs('A', 'B'), fs('B', 'C'), fs('C', 'END')]);
// wbs (u3, tsv): a decision milestone D then two branches; critical A-D-B2-E = 4 + 8 + 2 = 14 wd -> Thu 01-Aug-2024 17:00; B1 has 2 wd of float
const wbs = () => doc('SAMPLE-WBS', 'Sample project (WBS, decision)', [act('A', 'Design', 4), act('D', 'Decision: option 1 or 2', 0), act('B1', 'Option 1 works', 6), act('B2', 'Option 2 works', 8), act('E', 'Close out', 2)],
  [fs('A', 'D'), fs('D', 'B1'), fs('D', 'B2'), fs('B1', 'E'), fs('B2', 'E')]);
// cal (u4): A 10 d on Mon-Fri ends Fri 26-Jul; B 6 d on Mon-Sat starts Sat 27-Jul and ends Fri 02-Aug; P (3 d, not before Mon 22-Jul 08:00) ends Wed 24-Jul and has 2 wd of float
const cal = () => doc('SAMPLE-CAL', 'Sample project (calendars, constraint, floats)', [act('A', 'Long run', 10), act('P', 'Parallel task', 3, { StartDir: sd(2024, 7, 22, 8) }), act('B', 'Saturday crew', 6, { Calen: 'C6' }), act('END', 'Completion', 0)],
  [fs('A', 'B'), fs('P', 'B'), fs('B', 'END')], { six: true });
// res (u5, u6, u7): three 5-day tasks that each need the single Crane (peak 3 against 1) and 2 of the 4 Crew; unlevelled 5 wd, levelled one after the other 15 wd
const res = () => doc('SAMPLE-RES', 'Sample project (resources)', [act('START', 'Start', 0), act('T1', 'Task 1', 5), act('T2', 'Task 2', 5), act('T3', 'Task 3', 5), act('END', 'Completion', 0)],
  ['T1', 'T2', 'T3'].flatMap(t => [fs('START', t), fs(t, 'END')]),
  { resources: [{ Code: 'CRANE', Name: 'Crane', Number: '1', Calen: 'CAL' }, { Code: 'CREW', Name: 'Crew', Number: '4', Calen: 'CAL' }], assigns: ['T1', 'T2', 'T3'].flatMap(t => [{ OperCode: t, ResCode: 'CRANE', Number: '1', Load: '100' }, { OperCode: t, ResCode: 'CREW', Number: '2', Load: '100' }]) });

const json = (name, d) => ({ name, text: JSON.stringify(d, null, 1), mime: 'application/json' });
export const SAMPLES = {
  props: { files: () => [json('sample-props.json', props())] },
  wbs: { files: () => [json('sample-wbs.json', wbs())] },
  cal: { files: () => [json('sample-cal.json', cal())] },
  res: { files: () => [json('sample-res.json', res())] },
  upd: { files: () => [json('sample-update-1.json', props(10)), json('sample-update-2.json', props(13))] }, // update 2: Build 3 d longer -> finish Mon 12-Aug
  tsv: { files: () => [{ name: 'sample-wbs-tables.zip', bytes: tsvZip(projectToTsv(spiderToProject(wbs()).project).files), mime: 'application/zip' }] },
};
export const SAMPLE_OF = { u1: 'props', u3: 'wbs', u4: 'cal', u5: 'res', u6: 'res', u7: 'res', u11: 'upd', batch: 'props', tsv: 'tsv' };
