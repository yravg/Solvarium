// Demo data of the script screens (F30 F35 F71): a made-up four-activity "Riverside" Spider project that stands in for the House A tables, the scripts that run
// on it, and the golden table (what the verified House A runs gave, what the stand-in must give by hand). No client data: every number is made up and hand-computed.
//
// Stand-in (calendar CAL Mon-Fri 08-12 13-17, start Mon 2024-01-01 08:00): A 16 h, B 16 h, C 16 h, D 8 h; A>B, A>C, B>D, C>D; resource R2 (1 unit) on B and C.
//   CPM:  A d1-2, B and C d3-4, D d5          -> 5 working days, finish Fri 2024-01-05 17:00, peak R2 = 2 of 1
//   RSC:  B then C (one R2)                   -> 7 working days, finish Tue 2024-01-09 17:00
import { spiderJsonToTables } from './spiderTsv.ts';
import { memFs, createSession } from './cmdSession.js';

export interface GoldenCase {
  id: string;
  script: string;
  text: string;
  command: string;
  real: { makespan: number; finish: string; cost: number | null };
  standIn: { makespan: number; finish: string };
  key: string;
}

export interface GoldenReplayRow {
  id: string;
  script: string;
  command: string;
  expected: { makespan: number; finish: string; cost: number | null };
  standIn: { expected: { makespan: number; finish: string }; actual: { makespan: number; finish: string } | null; ok: boolean; exit: number };
  real: { status: 'skipped' | 'pass' | 'fail'; actual: { makespan: number; finish: string; cost: number | null } | null };
}

const p2 = (n: number): string => String(n).padStart(2, '0');
const sd = (y: number, m: number, d: number, h = 0, mi = 0): string => `${p2(m)}/${p2(d)}/${p2(y % 100)}  ${p2(h)}:${p2(mi)}:00`;
const WK5 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const hours = (days: string[], h: number): Record<string, string> => Object.fromEntries(days.map(d => [d, String(h)]));

/** the stand-in as Spider JSON (the tables of the Spider export) */
export function standInJson(): Record<string, any> {
  const act = (code: string, h: number) => ({ Code: code, Name: 'Riverside ' + code, Calen: 'CAL', DPH: 'Duration', DurPlan: String(h) });
  const link = (a: string, b: string) => ({ PredCode: a, SuccCode: b, TypeSF: 'Finish-Start', LagType: 'Time', LagTime: '0', LagUnit: 'Hour', LagCalen: 'CAL' });
  return {
    weeks: [{ Code: '0', Name: 'Blank week' }, { Code: 'W5', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...hours(WK5, 8) }],
    days: [2, 3, 4, 5, 6].flatMap(n => [{ WeekCode: 'W5', DayNumber: String(n), Start: '8:00', Fin: '12:00' }, { WeekCode: 'W5', DayNumber: String(n), Start: '13:00', Fin: '17:00' }]),
    calendars: [{ Code: 'CAL', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'W5', ...hours(WK5, 8) }],
    excepts: [], calendarsExcepts: [],
    resources: [{ Code: 'R2', Name: 'Crew', Number: '1', Calen: 'CAL' }],
    assigns: [{ OperCode: 'B', ResCode: 'R2', Number: '1', Load: '100' }, { OperCode: 'C', ResCode: 'R2', Number: '1', Load: '100' }],
    project: { Code: 'RIV', Name: 'Riverside block', CurTime: '1704096000' }, obsCont: [{ Calen: 'CAL', AsapStart: sd(2024, 1, 1, 8) }],
    activities: [act('A', 16), act('B', 16), act('C', 16), act('D', 8)], links: [link('A', 'B'), link('A', 'C'), link('B', 'D'), link('C', 'D')],
  };
}

/** the stand-in as a folder of Spider table files: { 'cf_s1/syn_oper.txt': text, ... } */
export function demoFiles(folder = 'cf_s1'): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [n, x] of Object.entries<any>(spiderJsonToTables(standInJson(), 'MDY'))) out[folder + '/syn_' + n + '.txt'] = [x.fields.join('\t'), ...x.rows.map((r: any[]) => r.join('\t'))].join('\r\n') + '\r\n';
  return out;
}

// ---------------------------------------------------------------- the scripts (the grammar of Spider's scripts; every command below runs in the session)
export const SCRIPT_1 = [
  '// House A script 1 (stand-in data): read the tables, calculate the schedule, costs and workload, save, export',
  'SETFILEEXPIMP (TEXT : cf_s1, DATEORDER : MDY);',
  'CREATEPROJFILE ();',
  'PROJCALCSCHED ();',
  'PROJCALCCOST ();',
  'PROJCALCRES ();',
  'PROJSAVEAS (CF, 001, storage);',
  'PROJFILEEXPORT (out/s1_);',
  'CLOSEALL ();', ''].join('\n');
export const SCRIPT_2 = [
  '// House A script 2 (stand-in data): the Standard resource-constrained schedule',
  'SETFILEEXPIMP (TEXT : cf_s1, DATEORDER : MDY);',
  'CREATEPROJFILE ();',
  'PROJSETSCHED (TYPE : STANDARD, DIRFORW : Y, PRIOR : AsapStart);',
  'PROJCALCSCHEDRES ();',
  'PROJCALCCOST ();',
  'PROJSAVEAS (<<CODE>>, 002, storage);',
  'CLOSEALL ();', ''].join('\n');
export const SCRIPT_3 = SCRIPT_2.replace('TYPE : STANDARD', 'TYPE : OPTIM').replace('script 2', 'script 3').replace('the Standard', 'the Optimization');
/** the nightly run of the Riverside project: two shortened or unmodelled settings, so it ends with exit 1 and two warnings (what the demo shows) */
export const NIGHTLY = [
  '// nightly run, Riverside (stand-in data)',
  'SETFILEEXPIMP (TEXT : cf_s1, DATEORDER : MDY);',
  'CREATEPROJFILE ();',
  'PROJSETSCHED (TYPE : OPTIM, DIRFORW : N, PRIOR : AsapStart);   // backward scheduling is not modelled: warning 1',
  'PROJCALCSCHEDRES ();',
  'PROJCALCCOST ();',
  'SETCOPYPROJ (CMULT : 2);   // only the copy multiplier and prefix / suffix are modelled: a shortened version, warning 2',
  'CLOSEALL ();', ''].join('\n');
/** the monthly control: baseline, progress from the monitoring file, recalculation, trend */
export const MONTHLY = [
  '// monthly control, Riverside (stand-in data)',
  'SETFILEEXPIMP (TEXT : cf_s1, DATEORDER : MDY);',
  'CREATEPROJFILE ();',
  'PROJSAVEAS (RIV, 001, storage);',
  'PROJSETBASEPROJ (RIV, 001, storage);',
  'PROJCALCSCHED ();',
  'PROJMONITORINCLUDE (START : 01/01/2024, FINISH : 15/01/2024);',
  'PROJMONITORFILEEXPORT (mon/);',
  'CLOSEALL ();', ''].join('\n');
export const SITE_MACROS = 'CODE = CF\n// site.pmac\n';

/** a memFs holding the stand-in tables (and the macro file), what the F30 / F71 consoles run on when no real folder is chosen */
export function demoFs(extra: Record<string, string> = {}): any { return memFs({ ...demoFiles('cf_s1'), 'site.pmac': SITE_MACROS, 'nightly.pscript': NIGHTLY, 'monthly.pscript': MONTHLY, ...extra }); }

// ---------------------------------------------------------------- the golden table
/** what the verified House A runs gave (PRD) and what the stand-in gives by hand: one row per script result */
export const GOLDEN: GoldenCase[] = [
  { id: 's1', script: 'script 1', text: SCRIPT_1, command: 'PROJCALCSCHED', real: { makespan: 82, finish: '2009-09-22 17:00', cost: 502094.4 }, standIn: { makespan: 5, finish: '2024-01-05 17:00' }, key: 'cf-s1' },
  { id: 's2', script: 'script 2 Standard', text: SCRIPT_2, command: 'PROJCALCSCHEDRES', real: { makespan: 124, finish: '2009-11-19 17:00', cost: 579234.4 }, standIn: { makespan: 7, finish: '2024-01-09 17:00' }, key: 'cf-s2' },
  { id: 's3', script: 'script 2 Optimization', text: SCRIPT_3, command: 'PROJCALCSCHEDRES', real: { makespan: 110, finish: '2009-10-30 17:00', cost: null }, standIn: { makespan: 7, finish: '2024-01-09 17:00' }, key: 'cf-s2' },
];

const calc = (E: any, text: string, fs: any, o: Record<string, any> = {}): any => createSession({ E, fs, macros: { CODE: 'CF' }, user: 'golden', ...o }).run(text);
/** replay every golden script on the stand-in; `real[key]` = { fs, text? } replays the owner's real folder (the keys cf-s1 / cf-s2), else that column is 'skipped' */
export function goldenReplay(E: any, real: Record<string, { fs: any; text?: string }> = {}): GoldenReplayRow[] {
  return GOLDEN.map(g => {
    const r = calc(E, g.text, demoFs()), rep = r.reports.find((x: any) => x.command === g.command);
    const got = rep ? { makespan: rep.makespan, finish: rep.finish } : null;
    const row: GoldenReplayRow = { id: g.id, script: g.script, command: g.command, expected: g.real, standIn: { expected: g.standIn, actual: got, ok: !!got && got.makespan === g.standIn.makespan && got.finish === g.standIn.finish, exit: r.exit }, real: { status: 'skipped', actual: null } };
    const rf = real[g.key];
    if (rf) {
      const rr = calc(E, rf.text || g.text, rf.fs), rrep = rr.reports.find((x: any) => x.command === g.command);
      const cost = rr.reports.find((x: any) => x.cost != null);
      row.real = { status: rrep && rrep.makespan === g.real.makespan && rrep.finish === g.real.finish ? 'pass' : 'fail', actual: rrep ? { makespan: rrep.makespan, finish: rrep.finish, cost: cost ? cost.cost : null } : null };
    }
    return row;
  });
}
