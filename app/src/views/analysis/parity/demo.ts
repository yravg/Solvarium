// Riverside · 30 demo values for the Parity and Setup-units screens, as the artboards draw them
// (Parity.dc.html, Setup.dc.html section A). Real projects never read this file.

export interface ParityOptionItem {
  key: string;
  label: string;
  value: string;
  field: string;
}

export interface ParityPreconditionItem {
  key: string;
  label: string;
  note: string;
  ok: boolean;
}

export interface ParityRevisionCard {
  rev: string;
  date: string;
  res: string;
  title?: string;
  cur?: boolean;
}

export interface ParityDemoRow {
  id: string;
  name: string;
  cal: string;
  es: string;
  ef: string;
  ls: string;
  lf: string;
  tfh: string;
  tfwd: string;
  p6: string;
  neg: boolean;
  p6Fields?: string;
  off?: boolean;
}

export interface ParityMismatchItem {
  id: string;
  name: string;
  field: string;
  p6: string;
  ours: string;
  delta: string;
  cal: string;
  option: string;
}

export interface ParityDemoData {
  options: ParityOptionItem[];
  pre: ParityPreconditionItem[];
  rejected: { head: string; text: string };
  finish: string;
  finishNote: string;
  revs: ParityRevisionCard[];
  rows: ParityDemoRow[];
  mism: ParityMismatchItem[];
  cause: string;
}

export interface UnitsCalendarRow {
  name: string;
  shape: string;
  days: string;
  hpd: number;
  hours: string;
  brk: string;
}

export interface UnitsDemoData {
  sample: string;
  cals: UnitsCalendarRow[];
}

const ok = (key: string, label: string, note: string): ParityPreconditionItem => ({ key, label, note, ok: true });

export const PARITY_DEMO: ParityDemoData = {
  options: [
    { key: 'progress', label: 'Progress logic', value: 'Retained logic', field: 'retained_logic Y' },
    { key: 'lagCal', label: 'Lag calendar', value: 'Predecessor calendar', field: 'rcal_Predecessor' },
    { key: 'float', label: 'Total float', value: 'Finish float (LF − EF)', field: 'FT_FF' },
    { key: 'critical', label: 'Critical when', value: 'Total float ≤ 0h', field: 'CT_TotFloat · 0h' },
    { key: 'open', label: 'Open ends', value: 'Not critical · 2 found', field: 'open_critical N' },
    { key: 'outer', label: 'External links', value: 'Ignored · 0 in file', field: 'outer_depend N' },
    { key: 'multi', label: 'Float paths', value: 'Multiple paths off', field: 'multi_path N' },
    { key: 'level', label: 'Levelling', value: 'Not applied · unlevelled', field: 'level_flag N' },
    { key: 'cals', label: 'Calendars', value: '3 · Std · Site · Curing', field: '8h · 10h · 24h/day' },
  ],
  pre: [
    ok('resched', 'Exported right after a reschedule', 'scheduled 15/10/24 08:00 = data date'),
    ok('dd', 'Same data date both sides', '15/10/2024 08:00'),
    ok('level', 'Unlevelled dates compared', 'no levelling in file'),
    ok('multi', 'Multiple-float-path setting honoured', 'off'),
    ok('loe', 'LOE and WBS-summary rules applied', '2 LOE · 0 WBS summary'),
    ok('hours', "Hours converted on each activity's calendar", 'no global h/day'),
  ],
  rejected: { head: 'REV 03 · REJECTED, NOT SCORED', text: 'Exported without a reschedule: last scheduled 13/08/24 17:00, data date 15/08/24 08:00.' },
  finish: '06/12/24 17:00', finishNote: 'M060 · 39 wd left · P6 same',
  revs: [
    { rev: 'rev 01', date: '15/07', res: 'pass' },
    { rev: 'rev 02', date: '31/07', res: 'loop', title: 'not scored · circular logic A1130 → A1140 → A1150' },
    { rev: 'rev 03', date: '15/08', res: 'reject' },
    { rev: 'rev 04', date: '30/08', res: 'pass' },
    { rev: 'rev 05', date: '13/09', res: '4 off' },
    { rev: 'rev 06', date: '30/09', res: 'pass' },
    { rev: 'rev 07', date: '15/10', res: 'pass', cur: true },
  ],
  rows: ([
    ['A1200', 'Cladding', 'Site 6d×10h', '15/10/24 08:00', '30/10/24 17:00', '17/10/24 07:00', '01/11/24 17:00', '20', '2.0'],
    ['A1220', 'MEP second fix', 'Std 5d×8h', '15/10/24 08:00', '08/11/24 17:00', '15/10/24 08:00', '08/11/24 17:00', '0', '0.0'],
    ['A1240', 'External works', 'Std 5d×8h', '21/10/24 08:00', '22/11/24 17:00', '28/10/24 08:00', '29/11/24 17:00', '40', '5.0'],
    ['A1250', 'Testing', 'Std 5d×8h', '11/11/24 08:00', '15/11/24 17:00', '11/11/24 08:00', '15/11/24 17:00', '0', '0.0'],
    ['A1260', 'Commissioning', 'Std 5d×8h', '18/11/24 08:00', '26/11/24 17:00', '18/11/24 08:00', '26/11/24 17:00', '0', '0.0'],
    ['A1270', 'Snagging', 'Std 5d×8h', '27/11/24 08:00', '03/12/24 17:00', '21/11/24 08:00', '27/11/24 17:00', '−32', '−4.0'],
    ['A1290', 'Documentation', 'Std 5d×8h', '04/12/24 08:00', '06/12/24 17:00', '28/11/24 08:00', '02/12/24 17:00', '−32', '−4.0'],
    ['A1300', 'Handover ◆ M060', 'Std 5d×8h', '06/12/24 17:00', '06/12/24 17:00', '02/12/24 17:00', '02/12/24 17:00', '−32', '−4.0'],
  ] as const).map(([id, name, cal, es, ef, ls, lf, tfh, tfwd]) => ({ id, name, cal, es, ef, ls, lf, tfh, tfwd, p6: '5/5', neg: tfh === '0' || tfh.startsWith('−') })),
  mism: [
    { id: 'A1090', name: 'Ground-floor slab', field: 'EF', p6: '13/09/24 12:00', ours: '13/09/24 17:00', delta: '+5h', cal: 'Std 5d×8h', option: 'Lag calendar · FS +4h lag read as 1 d' },
    { id: 'A1100', name: 'Slab curing', field: 'ES', p6: '13/09/24 12:00', ours: '13/09/24 17:00', delta: '+5h', cal: 'Curing 24h', option: 'Lag calendar = predecessor (Std)' },
    { id: 'A1100', name: 'Slab curing', field: 'TF', p6: '26h · 1.1 wd', ours: '21h · 0.9 wd', delta: '−5h', cal: 'Curing 24h', option: 'Total float = finish float' },
    { id: 'A1120', name: 'Steel erection', field: 'ES', p6: '16/09/24 07:00', ours: '14/09/24 07:00', delta: '−10h', cal: 'Site 6d×10h', option: 'Retained logic · A1110 out of sequence' },
  ],
  cause: 'Hour lags were rounded to whole days and out-of-sequence progress skipped the retained-logic pass; fixed from rev 06. Every rev 05 metric, diff and simulation keeps its',
};

export const UNITS_DEMO: UnitsDemoData = {
  sample: '15/10/2024 08:00 · 3d 04:30',
  cals: [
    { name: 'Standard', shape: '5d×8h', days: 'Mon–Fri', hpd: 8, hours: '08:00–17:00', brk: '12:00–13:00' },
    { name: 'Site', shape: '6d×10h', days: 'Mon–Sat', hpd: 10, hours: '07:00–18:00', brk: '12:00–13:00' },
    { name: '24/7', shape: '', days: 'all', hpd: 24, hours: '00:00–24:00', brk: 'none' },
  ],
};
