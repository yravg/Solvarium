// Synthetic sample datasets for the F42 workflows (APP-012): small Spider-shaped JSON files (and a TSV table set) a user can download and load with the
// Import wizard (F16). No vendor text, no client data: names are generic, every number is hand-computed in scripts/test-sample-sets.mjs.
// All start Monday 15-Jul-2024 08:00 on a Mon-Fri 8-12 + 13-17 calendar (CAL); `cal` also has a Mon-Sat calendar (C6).
//
//   SAMPLES[key] = { files(): [{ name, text | bytes, mime }] }      SAMPLE_OF[workflow id] = key
import { spiderToProject } from '../../io/spider.js';
import { projectToTsv, tsvZip } from './spiderTsv.ts';

export interface SampleFile {
  name: string;
  text?: string;
  bytes?: Uint8Array;
  mime: string;
}

export interface SampleSet {
  names: string[];
  files: (on?: (name: string) => void) => SampleFile[];
}

const p2 = (n: number): string => String(n).padStart(2, '0');
const sd = (y: number, m: number, d: number, h = 0): string => `${p2(m)}/${p2(d)}/${p2(y % 100)}  ${p2(h)}:00:00`;
const START = sd(2024, 7, 15, 8), START_S = String(Date.UTC(2024, 6, 15, 8) / 1000);
const hrs = (days: string[], h: number): Record<string, string> => Object.fromEntries(days.map(d => [d, String(h)]));
const WK5 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], WK6 = [...WK5, 'Sat'];
const rows = (week: string, nums: number[]) => nums.flatMap(n => [['8:00', '12:00'], ['13:00', '17:00']].map(([s, f]) => ({ WeekCode: week, DayNumber: String(n), Start: s, Fin: f })));
const act = (code: string, name: string, days: number, x: Record<string, unknown> = {}): Record<string, any> => ({ Code: code, Name: name, Calen: 'CAL', DPH: days ? 'Duration' : 'Milestone', ...(days ? { DurPlan: String(days * 8) } : {}), ...x });
const fs = (pred: string, succ: string) => ({ PredCode: pred, SuccCode: succ, TypeSF: 'Finish-Start', LagType: 'Time', Calen: 'CAL', f_UseInSched: 'Yes', f_ResourLink: 'No' });
const doc = (code: string, name: string, acts: any[], links: any[], { resources = [], assigns = [], six = false }: { resources?: any[]; assigns?: any[]; six?: boolean } = {}): Record<string, any> => ({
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

// ctl (18.10, I-07): four updates m1..m4 of the props chain, Build 10, 11, 12, 13 wd -> 18, 19, 20, 21 wd -> finish Wed 07-Aug, Thu 08-Aug, Fri 09-Aug, Mon 12-Aug 17:00.
//   ASSUMED: Spider's control (EVA) sample is not documented; like the `upd` pair the updates differ in the Build duration only (no progress fields: the importer carries none).
const ctl = (k: number) => { const d = props(9 + k); d.project = { ...d.project, Code: 'SAMPLE-CTL', Name: 'Sample project (control, update m' + k + ')' }; return d; };
// sdpm (18.12, I-07): the wbs shape with a probabilistic branch after the decision D. Option 1 (p 0.7) is 6 wd, option 2 (p 0.3) is 8 wd: finish 14 wd with option 2, 12 wd without it.
//   ASSUMED: the Spider JSON has no probability field here, so the probability is written in the branch name.
const sdpm = () => { const d = wbs(); d.project = { ...d.project, Code: 'SAMPLE-SDPM', Name: 'Sample project (probabilistic branch)' }; d.activities.find((a: any) => a.Code === 'B1').Name = 'Option 1 works (p 0.7)'; d.activities.find((a: any) => a.Code === 'B2').Name = 'Option 2 works (p 0.3)'; return d; };
// finmat (18.13, I-07): a STAND-IN for the vendor workbook, never its data: 12 activities, 3 resources, 14 assignments. The code starts with STANDIN- so the FinMat check (tutorials.js finMatCheck)
//   compares it with these counts, not with the 54 / 9 / 137 of the real file. Counted like the vendor file (importCounts skips milestones): S and END are 1 wd tasks. Critical path S-T1-T2-T3-T4-T6-T7-T9-T10-END = 1+3+4+2+5+2+4+6+2+1 = 30 wd -> Fri 23-Aug-2024 17:00.
export const STANDIN_MP = { activities: 12, resources: 3, assigns: 14 };
export const isStandIn = (json: any): boolean => !!(json && json.project && /^STANDIN-/.test(String(json.project.Code || '')));
const finmat = () => {
  const dur = [3, 4, 2, 5, 3, 2, 4, 3, 6, 2], T = (i: number) => 'T' + (i + 1);
  const acts = [act('S', 'Mobilise', 1), ...dur.map((d, i) => act(T(i), 'Block ' + (i + 1), d)), act('END', 'Handover', 1)];
  const edges: Array<[string, string]> = [['S', 'T1'], ['T1', 'T2'], ['T2', 'T3'], ['T3', 'T4'], ['T3', 'T5'], ['T4', 'T6'], ['T5', 'T6'], ['T6', 'T7'], ['T7', 'T8'], ['T7', 'T9'], ['T8', 'T10'], ['T9', 'T10'], ['T10', 'END']];
  const as = (o: string, r: string, n: number) => ({ OperCode: o, ResCode: r, Number: String(n), Load: '100' });
  const d = doc('STANDIN-FINMAT', 'Stand-in for the FinMat workbook (not vendor data)', acts, edges.map(([a, b]) => fs(a, b)),
    { resources: [{ Code: 'CRANE', Name: 'Crane', Number: '1', Calen: 'CAL' }, { Code: 'CREW', Name: 'Crew', Number: '4', Calen: 'CAL' }, { Code: 'MIX', Name: 'Mixer', Number: '2', Calen: 'CAL' }],
      assigns: [...dur.map((_, i) => as(T(i), 'CREW', 2)), as('T2', 'CRANE', 1), as('T5', 'CRANE', 1), as('T7', 'MIX', 1), as('T9', 'MIX', 1)] });
  return d;
};

const json = (name: string, d: unknown): SampleFile => ({ name, text: JSON.stringify(d, null, 1), mime: 'application/json' });
// names = the file names, known before anything is built; files(on) builds them one by one and calls on(name) before each, so a throwing build can be named
const set = (names: string[], build: (i: number) => any, mime = 'application/json'): SampleSet => ({ names, files: (on) => names.map((n, i) => { if (on) on(n); const d = build(i); return d && d.bytes ? { name: n, bytes: d.bytes, mime } : json(n, d); }) });
const one = (name: string, build: () => any): SampleSet => set([name], () => build());
export const SAMPLES: Record<string, SampleSet> = {
  props: one('sample-props.json', props),
  wbs: one('sample-wbs.json', wbs),
  cal: one('sample-cal.json', cal),
  res: one('sample-res.json', res),
  ctl: set([1, 2, 3, 4].map(k => 'sample-ctl-m' + k + '.json'), i => ctl(i + 1)),
  sdpm: one('sample-sdpm.json', sdpm),
  finmat: one('sample-finmat.json', finmat),
  upd: set(['sample-update-1.json', 'sample-update-2.json'], i => props(i ? 13 : 10)), // update 2: Build 3 d longer -> finish Mon 12-Aug
  tsv: set(['sample-wbs-tables.zip'], () => ({ bytes: tsvZip(projectToTsv(spiderToProject(wbs()).project).files) }), 'application/zip'),
};
// the three cards APP-012 / I-07 added (they carry a NEW chip)
export const NEW_SAMPLES: readonly string[] = ['ctl', 'sdpm', 'finmat'];
// one file name for a set: the part that differs is shown as a range (sample-ctl-m1.json .. m4.json -> sample-ctl-m1…m4.json)
export const fileRange = (names: string[]): string => {
  if (names.length < 2) return names[0] || '';
  const a = names[0], b = names[names.length - 1];
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  let j = 0; while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  i = a.lastIndexOf('-', i - 1) + 1;   // back to the start of the differing token (m1, not 1)
  return a.slice(0, a.length - j) + '…' + b.slice(i, b.length - j) + a.slice(a.length - j);
};
export const SAMPLE_OF: Record<string, string> = { u1: 'props', u3: 'wbs', u4: 'cal', u5: 'res', u6: 'res', u7: 'res', u11: 'upd', batch: 'props', tsv: 'tsv', ctl: 'ctl', sdpm: 'sdpm', finmat: 'finmat' };
