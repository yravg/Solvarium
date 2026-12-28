// Riverside · 30 forensic demo values, exactly as the Compare / Windows / TIA / Monthly artboards draw them.
// Screens show these while the demo project is open; real projects go through diff/history/windows/… instead.

export interface DemoCompareRow {
  cat: string;
  id: string;
  item: string;
  field: string;
  a: string;
  b: string;
  note: string;
  flag: string | null;
  acts: string[];
  dir?: number;
  bold?: boolean;
}

export interface DemoCompare {
  base: { label: string; dd: string };
  compare: { label: string; dd: string };
  total: number;
  counts: Record<string, number>;
  redFlags: number;
  changed: number;
  rows: DemoCompareRow[];
  changedIds: string[];
}

export type DemoHistoryRow = [string, string[], string, number, number, boolean?];

export interface DemoHistory {
  cols: string[];
  dd: string[];
  rows: DemoHistoryRow[];
}

export interface DemoMovement {
  id: string;
  name: string;
  was: string;
  now: string;
  dF: number;
  dTF: number;
  bold?: boolean;
  wasId?: string;
}

export interface DemoWindowRow {
  label: string;
  dF: number;
  pair: string;
  P: number;
  R: number;
  flags?: number;
}

export interface DemoPathCard {
  id: string;
  name: string;
  efTxt: string;
  cls: string;
  was?: string;
  up?: boolean;
}

export interface DemoHalfStepChange {
  kind: string;
  id: string;
  item: string;
  field: string;
  a: string;
  b: string;
  note: string;
}

export interface DemoHalfStepPastRecord {
  id: number;
  v: number;
  at: string;
  baseline: { cid: null; label: string; dataDate: string };
  current: { cid: null; label: string; dataDate: string };
  milestones: string[];
  finish: { id: string; name: string; a: string; s: string; b: string; progress: number; revision: number; total: number; finish: boolean };
  rows: Array<{ id: string; name: string; a: string; s: string; b: string; progress: number; revision: number; total: number; finish: boolean }>;
  optionsChanged: string[] | null;
  changes: DemoHalfStepChange[];
  counts: Record<string, number>;
}

export interface DemoMonthlyMetric {
  key: string;
  group: number;
  label: string;
  kind: string;
  v: number | string;
  ids: string[];
  tier?: string;
  good?: number;
  def?: string;
  level?: string;
  dv?: number;
  result?: string;
}

const R = (
  cat: string,
  id: string,
  item: string,
  field: string,
  a: string,
  b: string,
  note?: string,
  x?: Partial<DemoCompareRow>,
): DemoCompareRow => ({ cat, id, item, field, a, b, note: note || '', flag: null, acts: [], ...x });

export const COMPARE: DemoCompare = {
  base: { label: 'rev 06', dd: '30/09/2024' },
  compare: { label: 'rev 07', dd: '15/10/2024' },
  total: 41,
  counts: { rollup: 3, activities: 6, relationships: 9, calendars: 1, lags: 4, general: 2, inputs: 11, outputs: 5 },
  redFlags: 1,
  changed: 12,
  rows: [
    R('general', '—', 'Scheduling options', 'Progressed activities', 'Retained logic', 'Progress override', 'option changed between updates', { flag: 'red' }),
    R('general', '—', 'Project', 'Data date', '30/09/2024 08:00', '15/10/2024 08:00', '+11 wd'),
    R('activities', 'A1205 → A1210', 'Roof sheeting', 'Activity code', 'A1205', 'A1210', 'same name + WBS · not delete+add', { flag: 'renumbered' }),
    R('activities', 'A1280', 'Screed drying', 'Added', '—', '8 d', '24h calendar · no successor yet'),
    R('relationships', 'A1120 → A1200', 'Steel erection → Cladding', 'Type', 'FS', 'SS'),
    R('lags', 'A1160 → A1220', 'MEP first fix → MEP second fix', 'Lag', '0 d', '3 d'),
    R('inputs', 'A1200', 'Cladding', 'Original duration', '15 d', '20 d'),
    R('inputs', 'A1160', 'MEP first fix', 'Primary constraint', '—', 'FOB 31/10/2024 17:00', 'hard constraint'),
    R('calendars', 'CAL-02', '5-day × 8 h', 'Non-work days', '12', '13', '+ 25/10/2024'),
    R('outputs', 'A1260', 'Commissioning', 'Early finish', '18/11/2024 17:00', '22/11/2024 17:00', '+4 wd', { dir: 1 }),
    R('rollup', '—', 'Project', 'Finish', '29/11/2024 17:00', '06/12/2024 17:00', '+5 wd', { dir: 1, bold: true }),
  ],
  changedIds: ['A1210', 'A1280', 'A1120', 'A1200', 'A1160', 'A1220', 'A1260', 'A1300', 'A1150', 'A1290', 'A1270', 'A1250'],
};

export const HISTORY: DemoHistory = {
  cols: ['rev 01', 'rev 02', 'rev 03', 'rev 04', 'rev 05', 'rev 06', 'rev 07'],
  dd: ['15/07', '31/07', '15/08', '30/08', '13/09', '30/09', '15/10'],
  // [id name, [cells: 'dd/mm' | 'dd/mmA' (actual)], moved mask, Δ vs rev 06, Δ vs rev 01]
  rows: [
    ['M010 Start', ['15/07A', '15/07A', '15/07A', '15/07A', '15/07A', '15/07A', '15/07A'], '0000000', 0, 0],
    ['M020 Piling complete', ['09/08', '09/08', '13/08A', '13/08A', '13/08A', '13/08A', '13/08A'], '0000000', 0, 2],
    ['M030 Frame topped out', ['13/09', '13/09', '17/09', '18/09', '19/09', '20/09A', '20/09A'], '0011100', 0, 5],
    ['M040 Structure complete', ['18/10', '18/10', '22/10', '23/10', '24/10', '25/10', '30/10'], '0011111', 3, 8],
    ['M050 Mechanical complete', ['08/11', '08/11', '12/11', '13/11', '15/11', '18/11', '22/11'], '0011111', 4, 10],
    ['M060 Handover', ['21/11', '21/11', '25/11', '26/11', '28/11', '29/11', '06/12'], '0011111', 5, 11, true],
  ],
};

export const MOVEMENTS: DemoMovement[] = [
  { id: 'A1200', name: 'Cladding', was: '01/11/24', now: '12/11/24', dF: 7, dTF: 2 },
  { id: 'M060', name: 'Handover', was: '29/11/24', now: '06/12/24', dF: 5, dTF: -5, bold: true },
  { id: 'A1160', name: 'MEP first fix', was: '25/10/24', now: '31/10/24', dF: 4, dTF: -4 },
  { id: 'A1220', name: 'MEP second fix', was: '08/11/24', now: '14/11/24', dF: 4, dTF: -4 },
  { id: 'A1260', name: 'Commissioning', was: '18/11/24', now: '22/11/24', dF: 4, dTF: -4 },
  { id: 'A1210', name: 'Roof sheeting', was: '11/10/24', now: '16/10/24', dF: 3, dTF: -3, wasId: 'A1205' },
];

// ---- Windows artboard (F14 / F15)
export const WINDOWS: DemoWindowRow[] = [
  { label: 'W1', dF: 0, pair: 'rev 01 → 02 · 31/07', P: 0, R: 0 },
  { label: 'W2', dF: 2, pair: 'rev 02 → 03 · 15/08', P: 1, R: 1 },
  { label: 'W3', dF: 1, pair: 'rev 03 → 04 · 30/08', P: 1, R: 0 },
  { label: 'W4', dF: 2, pair: 'rev 04 → 05 · 13/09', P: 0, R: 2 },
  { label: 'W5', dF: 1, pair: 'rev 05 → 06 · 30/09', P: 1, R: 0 },
  { label: 'W6', dF: 5, pair: 'rev 06 → 07 · 15/10', P: 2, R: 3, flags: 1 },
];
const C = (id: string, name: string, ef: string, cls?: string, x?: Partial<DemoPathCard>): DemoPathCard => ({ id, name, efTxt: ef, cls: cls || '', ...x });
export const PATHS = {
  A: { label: 'rev 06', dd: '30/09/2024' }, B: { label: 'rev 07', dd: '15/10/2024' },
  before: [C('A1120', 'Steel erection', 'EF 04/10 · TF 0', 'done'), C('A1205', 'Roof sheeting', 'EF 11/10 · TF 0'), C('A1160', 'MEP first fix', 'EF 25/10 · TF 0'),
    C('A1200', 'Cladding', 'EF 01/11 · TF 0', 'out'), C('A1260', 'Commissioning', 'EF 18/11 · TF 0'), C('A1290', 'Documentation', 'EF 29/11 · TF 0'), C('M060', 'Handover', '29/11/2024 17:00', 'end')],
  after: [C('A1210', 'Roof sheeting', 'EF 16/10 · TF 0', 'ren', { was: 'A1205' }), C('A1150', 'Roof drainage', 'EF 21/10 · TF 0', 'in'), C('A1160', 'MEP first fix', 'EF 31/10 · TF 0'),
    C('A1220', 'MEP second fix', 'EF 14/11 · TF 0', 'in'), C('A1260', 'Commissioning', 'EF 22/11 · TF 0'), C('A1290', 'Documentation', 'EF 06/12 · TF 0'), C('M060', 'Handover', '06/12/2024 17:00', 'end', { up: true })],
  summary: { entered: 'A1150, A1220', left: 'A1200 Cladding, TF now +2', completed: 'A1120', renumbered: 'A1205 → A1210', counts: [2, 1, 1, 1], volatility: '3 / 7' },
};
export const EROSION = [
  { name: 'M040 Structure complete', contract: '25/10/2024 17:00', finA: '25/10/2024 17:00', tfA: 0, finB: '30/10/2024 17:00', tfB: -3, erosion: -3 },
  { name: 'M050 Mechanical complete', contract: '15/11/2024 17:00', finA: '18/11/2024 17:00', tfA: -1, finB: '22/11/2024 17:00', tfB: -5, erosion: -4 },
  { name: 'M060 Handover', contract: '29/11/2024 17:00', finA: '29/11/2024 17:00', tfA: 0, finB: '06/12/2024 17:00', tfB: -5, erosion: -5, bold: true },
];
export const CONCURRENCY = {
  cap: 'W6 · two tagged events reach the longest path, 07/10 – 11/10/2024',
  events: [
    { id: 'EV-04', title: 'Instructed change · roof plant platform', line: 'tag: employer · via A1210 Roof sheeting · 01/10 – 15/10' },
    { id: 'EV-05', title: 'Roof drainage crew shortfall', line: 'tag: contractor · via A1150 Roof drainage · 07/10 – 11/10' },
  ],
};
// Half-step rev 06 → rev 07: plan edits between A* and rev 07 (the revision effect's make-up)
export const HALFSTEP_CHANGES: { counts: Record<string, number>; changes: DemoHalfStepChange[] } = {
  counts: { added: 1, deleted: 0, logic: 2, duration: 1, constraint: 0, calendar: 0 },
  changes: [
    { kind: 'added', id: 'A1305', item: 'Roof plant rework', field: 'Added', a: '—', b: '3 d', note: '' },
    { kind: 'logic', id: 'A1305 → A1270', item: 'Roof plant rework → Snagging', field: 'Added', a: '—', b: 'FS', note: '' },
    { kind: 'logic', id: 'A1260 → A1270', item: 'Landscaping → Snagging', field: 'Type', a: 'SS', b: 'FS', note: '' },
    { kind: 'duration', id: 'A1270', item: 'Snagging', field: 'Duration', a: '4 d', b: '6 d', note: '' },
  ],
};
// Past half-step analyses (records as saved by saveHalfStep), newest first
const hsRec = (
  id: number,
  at: string,
  A: string,
  dA: string,
  B: string,
  dB: string,
  fin: [string, string, string],
  P: number,
  R: number,
  changes: DemoHalfStepChange[],
): DemoHalfStepPastRecord => ({
  id, v: 1, at, baseline: { cid: null, label: A, dataDate: dA }, current: { cid: null, label: B, dataDate: dB }, milestones: ['A1300'],
  finish: { id: 'A1300', name: 'Handover', a: fin[0], s: fin[1], b: fin[2], progress: P, revision: R, total: P + R, finish: true },
  rows: [{ id: 'A1300', name: 'Handover', a: fin[0], s: fin[1], b: fin[2], progress: P, revision: R, total: P + R, finish: true }], optionsChanged: null, changes,
  counts: { added: 0, deleted: 0, logic: 0, duration: 0, constraint: 0, calendar: 0, ...Object.fromEntries(changes.map(c => [c.kind, changes.filter(x => x.kind === c.kind).length])) },
});
export const HALFSTEP_PAST: DemoHalfStepPastRecord[] = [
  hsRec(2, '2024-10-16T09:12:00Z', 'rev 06', '2024-09-30', 'rev 07', '2024-10-15', ['2024-11-29', '2024-12-03', '2024-12-06'], 2, 3, HALFSTEP_CHANGES.changes),
  hsRec(1, '2024-10-01T08:40:00Z', 'rev 05', '2024-09-13', 'rev 06', '2024-09-30', ['2024-11-28', '2024-11-28', '2024-11-29'], 0, 1, [{ kind: 'duration', id: 'A1260', item: 'Landscaping', field: 'Duration', a: '6 d', b: '7 d', note: '' }]),
];
export const HALFSTEP = {
  w: 'W6', A: 'rev 06', B: 'rev 07', ref: 'rev 01 finish 21/11/2024',
  bars: { a: 6, p: 2, r: 3, b: 11 }, aFin: '29/11/2024', sFin: '03/12/2024', bFin: '06/12/2024', progress: 2, revision: 3, total: 5,
  rows: [
    { name: 'M040 Structure', a: '25/10', s: '28/10', b: '30/10', progress: 1, revision: 2, total: 3 },
    { name: 'M050 Mech. complete', a: '18/11', s: '20/11', b: '22/11', progress: 2, revision: 2, total: 4 },
    { name: 'M060 Handover', a: '29/11', s: '03/12', b: '06/12', progress: 2, revision: 3, total: 5, bold: true },
  ],
  options: 'revision effect includes 1 scheduling-option change · retained logic → progress override · see Compare',
};

// ---- TIA artboard (F16 / F18)
export const TIA_EVENT = {
  id: 'EV-04', title: 'Roof plant platform', date: '2024-10-01', time: '09:30', source: 'SI-014 · site instruction · 01/10/2024', tag: 'employer', into: 'rev 06 · DD 30/09/2024 08:00 · W6',
  fragnet: {
    acts: [{ id: 'F-01', name: 'Design plant platform', dur: 4, cal: 'CAL-01 · 5d × 8h' }, { id: 'F-02', name: 'Fabricate platform steel', dur: 6, cal: 'CAL-01 · 5d × 8h' }, { id: 'F-03', name: 'Install platform', dur: 3, cal: 'CAL-02 · 5d × 8h' }],
    links: [{ from: 'F-01', to: 'F-02', type: 'FS', lag: 0 }, { from: 'F-02', to: 'F-03', type: 'FS', lag: 0 }],
    ties: [{ from: 'A1120', fromName: 'Steel erection', to: 'F-03', type: 'FS', lag: 0 }, { from: 'F-03', to: 'A1205', toName: 'Roof sheeting', type: 'FS', lag: 0 }],
    snet: { act: 'F-01', iso: '2024-10-01' },
  },
};
export const TIA_ROWS = [
  { w: 'W2 · rev 02 → 03', ev: 'EV-01', title: 'Late access to north bay', into: 'rev 02', d: [2, 2, 2], sum: 2, saved: 'rev 02 · TIA EV-01' },
  { w: 'W4 · rev 04 → 05', ev: 'EV-02', title: 'Late approval of cladding samples', into: 'rev 04', d: [1, 2, 2], sum: 4, saved: 'rev 04 · TIA EV-02' },
  { w: 'W5 · rev 05 → 06', ev: 'EV-03', title: 'Utility diversion on access road', into: 'rev 05', d: [0, 1, 1], sum: 5, saved: 'rev 05 · TIA EV-03' },
  { w: 'W6 · rev 06 → 07', ev: 'EV-04', title: 'Roof plant platform · SI-014', into: 'rev 06', d: [3, 4, 4], sum: 9, saved: 'rev 06 · TIA EV-04', cur: true },
];
export const TIA_FOOT = { observed: 11, explained: 9 };
export const EOT_REGISTER = {
  milestones: [
    { id: 'M040', name: 'Structure', act: '', contract: '2024-10-25', ld: 'sectional LD', claims: [
      { ev: 'EV-01', claimed: 2, awarded: 2, notice: 'N-002' }, { ev: 'EV-02', claimed: 1, awarded: 1, notice: 'N-004' }, { ev: 'EV-04', claimed: 3, awarded: null, notice: 'N-009' }] },
    { id: 'M050', name: 'Mech. compl.', act: '', contract: '2024-11-15', ld: 'no LD · no claims', claims: [] },
    { id: 'M060', name: 'Handover', act: '', contract: '2024-11-29', ld: 'whole-works LD', claims: [
      { ev: 'EV-01', claimed: 2, awarded: 2, notice: 'N-002' }, { ev: 'EV-02', claimed: 2, awarded: 2, notice: 'N-004' },
      { ev: 'EV-03', claimed: 1, awarded: 0, notice: 'N-007', noticeDays: 41, limitDays: 28 }, { ev: 'EV-04', claimed: 4, awarded: null, notice: 'N-009' }] },
  ],
  forecast: { M060: '2024-12-06', M040: '2024-10-30' },
};

// ---- Trend (F17): rev 01..07, activity-count basis, contract M060 29/11 (TF +6 → −5, SPI(t) → 0.89)
const TK: Array<[number, number]> = [[0, 0], [16, 3], [31, 6], [46, 9], [60, 12], [77, 16], [92, 19], [110, 25], [129, 30]];
const tcurve: Array<{ t: number; n: number }> = [];
for (let k = 1; k < TK.length; k++) for (let n = TK[k - 1][1] + 1; n <= TK[k][1]; n++) tcurve.push({ t: Math.round(TK[k - 1][0] + (TK[k][0] - TK[k - 1][0]) * (n - TK[k - 1][1]) / (TK[k][1] - TK[k - 1][1])), n });
type TrendTuple = [string, string, number, number, number | null, number, number, string, number, number, number | null];
const TP: TrendTuple[] = [ // label, dd, planned, actual, SPI(t), CPL wd, TF wd, finish, Δ finish, critical, volatility
  ['rev 01', '2024-07-15', 0, 0, null, 94, 6, '2024-11-21', 0, 9, null],
  ['rev 02', '2024-07-31', 3, 3, 1.00, 82, 6, '2024-11-21', 0, 9, 0],
  ['rev 03', '2024-08-15', 6, 5, 0.94, 73, 4, '2024-11-25', 2, 10, 0.18],
  ['rev 04', '2024-08-30', 9, 8, 0.93, 63, 3, '2024-11-26', 3, 10, 0.09],
  ['rev 05', '2024-09-13', 12, 10, 0.92, 55, 1, '2024-11-28', 5, 11, 0.17],
  ['rev 06', '2024-09-30', 16, 13, 0.90, 44, 0, '2024-11-29', 6, 11, 0.08],
  ['rev 07', '2024-10-15', 19, 15, 0.89, 38, -5, '2024-12-06', 11, 12, 0.31],
];
// open activities per float band (<0, 0, 1–10, 11–20, 21–44, >44 wd), and float losers vs the previous revision
const TB: number[][] = [[0, 9, 8, 7, 6, 0], [0, 9, 7, 6, 5, 0], [0, 10, 7, 5, 3, 0], [0, 10, 6, 4, 2, 0], [0, 11, 5, 3, 1, 0], [0, 11, 4, 2, 0, 0], [3, 9, 2, 1, 0, 0]];
const TL = (i: number) => (i === 0 ? [] : TP[i][6] < TP[i - 1][6] ? ['A1270 Snagging', 'A1290 Documentation', 'A1300 Handover'].slice(0, i === 6 ? 3 : 1).map(x => ({ id: x.slice(0, 5), name: x.slice(6), from: TP[i - 1][6], to: TP[i][6], loss: TP[i - 1][6] - TP[i][6] })) : []);
export const TREND = {
  basis: 'activity-count basis', baseline: 'rev 01', blStart: '2024-07-15', blFin: '2024-11-21', contract: '2024-11-29', contractFromRegister: true, finishId: 'M060', total: 30, curve: tcurve,
  points: TP.map(([label, dd, planned, actual, spit, cpl, tf, finish, dFinish, critical, volatility], i) => {
    const at = Math.round((Date.parse(dd) - Date.parse('2024-07-15')) / 864e5);
    return { i, label, dd, planned, actual, total: 30, bei: planned ? actual / planned : null, es: spit == null ? 0 : spit * at, at, spit, finish, dFinish, tf, cpli: (cpl + tf) / cpl, critical, volatility, bands: TB[i], losers: TL(i) };
  }),
};

// ---- Monthly artboard (F43): Oct 2024 = rev 07 measured against rev 06
const MONTH_NUM: Record<string, string> = { Jul: '07', Aug: '08', Sep: '09', Oct: '10' };
const LG = (
  period: string,
  rev: string,
  dd: string,
  same: boolean | string | null,
  parity: string,
  pcls: string,
  measured: boolean,
  bl: string[] = [],
) => ({
  blRev: bl[0] || null, blFile: bl[0] ? 'riverside30_' + bl[0].replace(' ', '') + '.xer' : null, blDd: bl[1] || null, blStatus: bl[2] || 'Unknown',
  ym: '2024-' + MONTH_NUM[period], period, rev, file: 'riverside30_' + rev.replace(' ', '') + '.xer', dd, acts: 30, same,
  baseline: rev === 'rev 01' ? 'BL1 set' : 'BL1 unchanged', parity, pcls, measured,
});
const MT = (key: string, group: number, label: string, kind: string, v: number | string, x?: Partial<DemoMonthlyMetric>): DemoMonthlyMetric =>
  ({ key, group, label, kind, v, ids: [], ...x });
type MonthlyTuple = [number, number, [number, number], [number, number], number, number, number, number, number, number, number, number, string, number, number, number];
// t = [planned starts, planned finishes, [started, planned starts], [finished, planned finishes], SPI(t), avg float, avg near-critical float,
//      near count, negative count, critical planned starts, critical planned finishes, critical activities, finish, finish Δ, score, high float %]
const monthlyMetrics = (t: MonthlyTuple): DemoMonthlyMetric[] => {
  const started = t[2][0], finished = t[3][0], cps = t[9], cpf = t[10], cpss = Math.min(cps, started), cpff = Math.min(cpf, finished);
  const P = (key: string, group: number, label: string, v: number, x?: Partial<DemoMonthlyMetric>): DemoMonthlyMetric => MT(key, group, label, 'n', v, { tier: 'primary', ...x });
  return [
    P('ps', 1, 'Planned Starts', t[0], { good: 0 }), P('pss', 1, 'Planned Starts · started', started, { good: 1 }), P('psn', 1, 'Planned Starts · not started', t[2][1] - started, { good: -1 }),
    P('pf', 1, 'Planned Finishes', t[1], { good: 0 }), P('pff', 1, 'Planned Finishes · finished', finished, { good: 1 }), P('pfn', 1, 'Planned Finishes · not finished', t[3][1] - finished, { good: -1 }),
    MT('spit', 1, 'SPI(t)', 'x2', t[4], { tier: 'primary', good: 1, def: 'SPI(t) · Monthly PMR: Σ baseline duration ÷ Σ (actual + remaining duration)' }),
    MT('avgf', 2, 'Average Float', 'float', t[5], { tier: 'primary', good: 1 }),
    P('cps', 3, 'Critical Planned Starts', cps, { good: 0 }), P('cpss', 3, 'Critical Planned Starts · started', cpss, { good: 1 }), P('cpsn', 3, 'Critical Planned Starts · not started', cps - cpss, { good: -1 }),
    P('cpf', 3, 'Critical Planned Finishes', cpf, { good: 0 }), P('cpff', 3, 'Critical Planned Finishes · finished', cpff, { good: 1 }), P('cpfn', 3, 'Critical Planned Finishes · not finished', cpf - cpff, { good: -1 }),
    MT('avgn', 2, 'Average Near-Critical Float', 'float', t[6], { tier: 'primary', good: 1 }),
    P('near', 2, 'Near-Critical Count (TF ≤ 30 d)', t[7], { good: -1 }),
    P('neg', 2, 'Negative Float Count', t[8], { good: -1, ids: t[8] ? ['A1270', 'A1290', 'A1300'] : [] }),
    MT('score', 4, 'Score', 'score', t[14], { tier: 'primary', level: 'L3', good: 1 }),
    MT('pnear', 2, '% Near-Critical', 'pct', t[7] / 30, { tier: 'secondary', good: -1 }), MT('pneg', 2, '% Negative Float', 'pct', t[8] / 30, { tier: 'secondary', good: -1 }),
    P('crit', 3, 'Critical Activities', t[11], { good: -1, tier: 'context' }), MT('fin', 3, 'M060 forecast finish', 'date', t[12], { tier: 'context', dv: t[13], good: -1 }),
    MT('hf', 4, 'High Float % (>44 wd)', 'pct', t[15], { tier: 'context', result: t[15] > 0.05 ? 'fail' : 'pass', good: -1 }),
    P('hard', 4, 'Hard constraints', 4, { good: -1, tier: 'context' }),
  ];
};
type MonthlyTrendTuple = [string, string, number, number, number, number, number, number, number, number];
const MONTHLY_TREND_ROWS: MonthlyTrendTuple[] = [// label, rev, SPI(t), neg, score, near, avg float, crit, planned starts, planned finishes
  ['Jul 2024', 'rev 01', 1.00, 0, 71.5, 5, 12.9, 5, 5, 2], ['Aug 2024', 'rev 04', 0.97, 0, 74.0, 5, 12.1, 5, 5, 3],
  ['Sep 2024', 'rev 06', 0.94, 0, 76.0, 6, 11.3, 5, 4, 3], ['Oct 2024', 'rev 07', 0.89, 3, 78.0, 7, 9.4, 6, 3, 3],
];
export const MONTHLY = {
  log: [
    LG('Jul', 'rev 01', '2024-07-15', null, 'passed', 'ok', true), LG('Jul', 'rev 02', '2024-07-31', true, 'not scored · loop', 'warn', false),
    LG('Aug', 'rev 03', '2024-08-15', 'no · exported without reschedule', 'rejected', 'bad', false, ['rev 01', '2024-07-15', 'Confirmed']), LG('Aug', 'rev 04', '2024-08-30', true, 'passed', 'ok', true, ['rev 01', '2024-07-15', 'Confirmed']),
    LG('Sep', 'rev 05', '2024-09-13', true, 'failed · 4 mismatches', 'bad', false, ['rev 04', '2024-08-30', 'Confirmed']), LG('Sep', 'rev 06', '2024-09-30', true, 'passed', 'ok', true, ['rev 04', '2024-08-30', 'Confirmed']),
    LG('Oct', 'rev 07', '2024-10-15', true, 'passed · 0 mismatches', 'ok', true, ['rev 06', '2024-09-30', 'Confirmed']),
  ],
  note: 'Jul falls back to rev 01: rev 02 has circular logic (A1130 → A1140 → A1150 → A1130). Rev 03 is kept in the log but never measured.',
  periods: [{ ym: '2024-07', label: 'Jul 2024' }, { ym: '2024-08', label: 'Aug 2024' }, { ym: '2024-09', label: 'Sep 2024' }, { ym: '2024-10', label: 'Oct 2024' }],
  at: 3,
  this: { from: '2024-09-30', to: '2024-10-15', cur: 'rev 07', base: 'rev 06', finishId: 'M060', spit: { bl: 93, cur: 104 }, metrics: monthlyMetrics([3, 3, [2, 3], [2, 3], 0.89, 9 + 3.5 / 8, 14 + 6 / 8, 7, 3, 1, 1, 6, '2024-12-06', 5, 78.0, 2 / 30]) },
  last: { from: '2024-08-30', to: '2024-09-30', cur: 'rev 06', base: 'rev 04', metrics: monthlyMetrics([4, 3, [4, 4], [3, 3], 0.94, 11 + 10 / 8, 17 + 2 / 8, 6, 0, 2, 1, 5, '2024-11-29', 3, 76.0, 3 / 30]) },
  drill: { A1270: ['Snagging', -4, '2024-12-04'] as [string, number, string], A1290: ['Documentation', -4, '2024-12-05'] as [string, number, string], A1300: ['Handover (M060)', -4, '2024-12-06'] as [string, number, string] },
  trends: MONTHLY_TREND_ROWS.map(([label, rev, spit, neg, score, near, avgf, crit, ps, pf]) => ({ label, rev, spit, neg, score, vals: { spit, neg, score, near, avgf, pnear: near / 30, crit, ps, pf } })),
};
