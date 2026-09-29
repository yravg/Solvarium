// Riverside · 30 demo view models, copied from the Assurance artboards (.checkpoints/design/project/*.dc.html).
// Real projects never read these; screens build the same shapes from the engine instead.

const R = (no, name, num, den, fmt, thr, over, result, extra) => ({ no, name, num, den, fmt, thr, over, result, ids: [], ...extra });

export const QUALITY = {
  guards: {
    blocked: null,
    cards: [
      { lbl: 'Loops', n: 0, note: 'no circular logic', tone: 'ok' },
      { lbl: 'Reverse logic', n: 1, note: 'A1070 AF after A1080 AS · FS', tone: 'warn', id: 'A1080' },
      { lbl: 'Redundant links', n: 2, note: 'A1220→A1260 via A1250', tone: 'warn', id: 'A1260' },
      { lbl: 'Out of sequence', n: 1, note: 'A1230 began before A1220 done', tone: 'warn', id: 'A1230' },
      { lbl: 'Open ends', n: 2, note: 'start A1010 · finish A1300', tone: '', id: 'A1010' },
    ],
  },
  history: [
    { rev: 'rev 02', bold: 'Not scored: circular logic', rest: ' · A1130 → A1140 → A1150 → A1130 · 31/07/2024 08:00 · scored again from rev 04', hint: true },
    { rev: 'rev 05', bold: 'Parity failed · 4 mismatches', rest: ' (lag calendar) · 13/09/2024 08:00 · every rev 05 score keeps the stamp · rev 03 rejected, not scored' },
  ],
  title: 'DCMA 14-point · rev 07',
  counts: { pass: 9, warn: 2, fail: 3 },
  denomNote: 'denominators: 30 activities · 18 incomplete → 15 normal + milestones (LOE 2, WBS summary 1 excluded) · #2–4: 29 links · #11/#14: 12 with baseline finish ≤ data date',
  rows: [
    R(1, 'Logic · missing predecessor or successor', 0, 15, '0.0%', '≤ 5%', 'incomplete normal + milestones', 'pass'),
    R(2, 'Leads', 0, 29, '0.0%', '= 0%', 'links, successor incomplete', 'pass'),
    R(3, 'Lags', 3, 29, '10.3%', '≤ 10%', 'links, successor incomplete', 'warn', { overridden: true }),
    R(4, 'Relationship types · FS share', 26, 29, '89.7%', '≥ 90%', 'links, successor incomplete', 'warn'),
    R(5, 'Hard constraints · primary + secondary', 4, 15, '26.7%', '≤ 5%', 'incomplete normal + milestones', 'fail'),
    R(6, 'High float · TF > 44 wd on own calendar', 1, 15, '6.7%', '≤ 5%', 'incomplete normal + milestones', 'fail', {
      sheet: '06 High float',
      drill: [{ id: 'A1280', name: 'Screed drying', cal: 'Curing 24h · 8 d · new', ef: '23/10/24 08:00', lf: '06/12/24 17:00', value: '44d 09:00' }],
    }),
    R(7, 'Negative float · A1270, A1290, A1300 at −4 wd', 3, 15, '20.0%', '= 0%', 'incomplete normal + milestones', 'fail'),
    R(8, 'High duration · > 44 wd on own calendar', 0, 15, '0.0%', '≤ 5%', 'incomplete normal + milestones', 'pass'),
    R(9, 'Invalid dates', 0, 15, '0.0%', '= 0%', 'incomplete normal + milestones', 'pass'),
    R(10, 'Resources · work without resources', 0, 15, '0.0%', '= 0%', 'incomplete normal + milestones', 'pass'),
    R(11, 'Missed tasks', 0, 12, '0.0%', '≤ 5%', 'baseline finish ≤ data date', 'pass'),
    R(12, 'Critical path test · delay inserted, CPM re-run', '+600', '—', '+600', 'finish moves', 'wd, delay at A1220 · hour CPM', 'pass'),
    R(13, 'CPLI · vs LD date 05/12/24 (29/11 + EoT 4 wd)', 38, 39, '0.97', '≥ 0.95', 'CP wd + finish float ÷ CP wd', 'pass'),
    R(14, 'BEI · baseline execution index', 12, 12, '1.00', '≥ 0.95', 'done ÷ baseline finish ≤ data date', 'pass'),
  ],
  open: 6,
  thresholds: { lagsPct: 10 },
  thrNote: ['Saved with this project\'s version (v07). j30, j120 and other projects keep the defaults. On the default (≤ 5%), #3 would ', 'fail'],
  cmap: [
    { label: 'Start On · A1250', cls: 'hard', n: 1 }, { label: 'Finish On', cls: 'hard', n: 0 }, { label: 'Start On or Before', cls: 'hard', n: 0 },
    { label: 'Finish On or Before · A1160, A1300', cls: 'hard', n: 2, hi: true }, { label: 'Mandatory Start · A1260', cls: 'hard', n: 1 },
    { label: 'Mandatory Finish', cls: 'hard', n: 0 }, { label: 'Start On or After · A1210, A1240', cls: 'soft', n: 2 },
    { label: 'Finish On or After', cls: 'soft', n: 0 }, { label: 'As Late As Possible · A1280', cls: 'soft', n: 1 },
  ],
  cmapCap: 'both slots checked · 4 hard',
  cmapNote: 'Only hard constraints count in #5 (4 of 15). A1210 Roof sheeting (Start On or After) is not counted; A1160 MEP first fix (Finish On or Before 31/10/2024 17:00, new in rev 07) is.',
};
