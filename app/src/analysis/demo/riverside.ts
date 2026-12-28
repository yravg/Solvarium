// "Riverside · 30" — the one demo project every analysis board draws (design note s4).
// Screens render from this first, then switch to real engine output when ctx.isDemo is false.
// Money is placeholder only: every amount is tagged "demo value"; rates show as ‹LD rate› etc.

export interface RiversideCalendar {
  id: string;
  name: string;
  hoursPerDay: number;
}

export interface RiversidePred {
  id: string;
  type: 'FS';
  lag: number;
}

export interface RiversideActivity {
  id: string;
  name: string;
  wbs: string;
  dur: number;
  preds: RiversidePred[];
  cal: string;
}

export interface RiversideMilestone {
  id: string;
  name: string;
  act: string;
}

export interface RiversideLdRate {
  id: string;
  whole?: boolean;
  rate: number;
  cap: number;
  exhibit: string;
  clause: string;
  page: string;
}

export interface RiversideDemoSpec {
  key: string;
  name: string;
  rev: string;
  revisions: string[];
  dataDate: string;
  dataDateIso: string;
  source: string;
  timeUnits: { default: string; options: string[] };
  calendars: RiversideCalendar[];
  activities: RiversideActivity[];
  milestones: RiversideMilestone[];
  m060History: string[];
  parity: { state: string; mismatches: number; rev: string };
  quality: { score: number; level: string; dcma: { pass: number; warn: number; fail: number } };
  contract: {
    milestone: string;
    contractDate: string;
    eotWd: number;
    ldFrom: string;
    forecast: string;
    remainingWd: number;
  };
  risk: { p50: string; p80: string; pContract: number; unmodelled: number };
  timeCost: { leastCost: string; leastDuration: string; crashCandidates: number };
  ldRates: RiversideLdRate[];
  money: { unit: string; demoValue: boolean; normal: number; direct: number; indirect: number; ldRate: number | null; ldCap: number | null };
  plan: { tier: string; activeLimit: number; archiveFreesPerWeek: number; weekResets: string };
}

type RawRiversideRow = [string, string, string, number, string[], string];

// id, name, WBS, duration (wd), predecessors (FS 0 unless noted), calendar
const ROWS: RawRiversideRow[] = [
  ['A1010', 'Site possession', 'Set-up & enabling', 0, [], 'Std'],
  ['A1020', 'Mobilise & site setup', 'Set-up & enabling', 5, ['A1010'], 'Std'],
  ['A1030', 'Site clearing', 'Set-up & enabling', 6, ['A1020'], 'Site'],
  ['A1040', 'Bulk excavation', 'Groundworks & foundations', 8, ['A1030'], 'Site'],
  ['A1050', 'Piling', 'Groundworks & foundations', 9, ['A1040'], 'Site'],
  ['A1060', 'Pile caps & beams', 'Groundworks & foundations', 7, ['A1050'], 'Site'],
  ['A1070', 'Drainage trenching', 'Groundworks & foundations', 6, ['A1040'], 'Site'],
  ['A1080', 'U/G drainage install', 'Groundworks & foundations', 5, ['A1070'], 'Site'],
  ['A1090', 'Ground slab', 'Groundworks & foundations', 6, ['A1060', 'A1080'], 'Site'],
  ['A1100', 'Slab curing', 'Groundworks & foundations', 7, ['A1090'], 'Curing'],
  ['A1110', 'Steel frame', 'Superstructure', 10, ['A1100'], 'Std'],
  ['A1120', 'Steel erection', 'Superstructure', 9, ['A1110'], 'Std'],
  ['A1130', 'Roof structure', 'Superstructure', 8, ['A1120'], 'Std'],
  ['A1140', 'Envelope — elevation A', 'Envelope', 9, ['A1120'], 'Std'],
  ['A1150', 'Roof drainage', 'Envelope', 4, ['A1130'], 'Std'],
  ['A1160', 'MEP first fix', 'Internals & MEP', 8, ['A1120'], 'Std'],
  ['A1170', 'Internal partitions', 'Internals & MEP', 8, ['A1160'], 'Std'],
  ['A1180', 'Windows & doors', 'Envelope', 6, ['A1140'], 'Std'],
  ['A1190', 'Plastering & linings', 'Internals & MEP', 7, ['A1170'], 'Std'],
  ['A1200', 'Cladding', 'Envelope', 9, ['A1140'], 'Site'],
  ['A1210', 'Roof sheeting', 'Envelope', 6, ['A1130'], 'Site'],
  ['A1220', 'MEP second fix', 'Internals & MEP', 7, ['A1190'], 'Std'],
  ['A1230', 'Fit-out', 'Internals & MEP', 8, ['A1220', 'A1180'], 'Std'],
  ['A1240', 'External works', 'Externals & handover', 9, ['A1200'], 'Site'],
  ['A1250', 'Testing', 'Externals & handover', 5, ['A1230'], 'Std'],
  ['A1260', 'Commissioning', 'Externals & handover', 6, ['A1250'], 'Std'],
  ['A1270', 'Snagging', 'Externals & handover', 4, ['A1260', 'A1240'], 'Std'],
  ['A1280', 'Screed drying', 'Internals & MEP', 5, ['A1190'], 'Curing'],
  ['A1290', 'Documentation', 'Externals & handover', 4, ['A1260'], 'Std'],
  ['A1300', 'Handover', 'Externals & handover', 0, ['A1270', 'A1290', 'A1280'], 'Std'],
];

export const RIVERSIDE: RiversideDemoSpec = {
  key: 'riverside-30',
  name: 'Riverside · 30',
  rev: 'rev 07',
  revisions: ['rev 01', 'rev 02', 'rev 03', 'rev 04', 'rev 05', 'rev 06', 'rev 07'],
  dataDate: '15/10/2024 08:00',
  dataDateIso: '2024-10-15T08:00',
  source: 'P6 XER',
  timeUnits: { default: 'h:mm', options: ['d', 'h:mm', 'h:mm:ss'] }, // CPM to the minute, seconds optional
  calendars: [
    { id: 'Std', name: 'Standard', hoursPerDay: 8 },
    { id: 'Site', name: 'Site', hoursPerDay: 10 },
    { id: 'Curing', name: 'Curing', hoursPerDay: 24 },
  ],
  activities: ROWS.map(([id, name, wbs, dur, preds, cal]) => ({ id, name, wbs, dur, preds: preds.map(p => ({ id: p, type: 'FS' as const, lag: 0 })), cal })),
  milestones: [
    { id: 'M010', name: 'Start', act: 'A1010' },
    { id: 'M020', name: 'Piling complete', act: 'A1050' },
    { id: 'M030', name: 'Frame topped out', act: 'A1120' },
    { id: 'M040', name: 'Structure complete', act: 'A1130' },
    { id: 'M050', name: 'Mechanical complete', act: 'A1260' },
    { id: 'M060', name: 'Handover', act: 'A1300' },
  ],
  // M060 finish per revision (rev 01 → rev 07)
  m060History: ['21/11', '21/11', '25/11', '26/11', '28/11', '29/11', '06/12'],
  parity: { state: 'passed', mismatches: 0, rev: 'rev 07' },
  quality: { score: 78.0, level: 'L3', dcma: { pass: 9, warn: 2, fail: 3 } },
  contract: {
    milestone: 'M060',
    contractDate: '29/11/2024',
    eotWd: 4,
    ldFrom: '05/12/2024',
    forecast: '06/12/2024 17:00',
    remainingWd: 39,
  },
  risk: { p50: '09/12/2024', p80: '12/12/2024', pContract: 0.08, unmodelled: 12 },
  timeCost: { leastCost: '02/12/2024', leastDuration: '27/11/2024', crashCandidates: 7 },
  // Sample LD terms per contract milestone with a sample contract reference (exhibit, clause, page). Demo values only.
  ldRates: [
    { id: 'M060', whole: true, rate: 12.0, cap: 150.0, exhibit: 'Exhibit C (sample)', clause: '12.3', page: '45' },
    { id: 'M040', rate: 3.0, cap: 30.0, exhibit: 'Exhibit C (sample)', clause: '12.4', page: '46' },
    { id: 'M050', rate: 5.0, cap: 45.0, exhibit: 'Exhibit C (sample)', clause: '12.5', page: '46' },
  ],
  // Placeholder money, units "k (demo)". Never real rates.
  money: { unit: 'k', demoValue: true, normal: 546.5, direct: 410.0, indirect: 136.5, ldRate: null, ldCap: null },
  plan: { tier: 'free', activeLimit: 20, archiveFreesPerWeek: 2, weekResets: 'Monday 00:00' },
};
