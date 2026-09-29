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

// Metrics.dc.html: values for rev 07 of the 20 metrics the artboard draws. Other library rows show "preview".
const V = (text, result, why) => ({ text, result, why });
export const METRICS = {
  values: {
    LG1: V('0.0% · 0/15', 'pass'), LG2: V('0 of 29 rels', 'pass'), LG3: V('10.3% · 3/29', 'warn'),
    CN1: V('26.7% · 4/15', 'fail'), CN2: V('3 activities', 'info'),
    FL1: V('6.7% · 1/15', 'fail'), FL2: V('3 · A1270 A1290 A1300', 'fail'),
    DU1: V('0.0% · 0/15', 'pass'), DU2: V('0', 'pass'),
    PR1: V('0.0% · 0/12', 'pass'), PR2: V('1.00 · 12/12', 'pass'),
    RC1: V('0.0% · 0/15', 'pass'), RC2: V('—', 'n/c', 'no cost loaded'), RC3: V('—', 'n/c', 'no cost loaded'),
    CP1: V('finish +600 wd', 'pass'), CP2: V('0.97 · vs LD 05/12', 'pass'), CP3: V('40.0% · 6/15', 'pass'),
    CA1: V('4 · 7-day cal', 'info'), BL1: V('100% · 30/30', 'pass'), BL2: V('+11 wd', 'fail'),
  },
  weights: { CN2: 0, CA1: 0 },
  scheme: { preset: 'DCMA', metrics: [['LG1', 10], ['LG2', 8], ['LG3', 5], ['CN1', 8], ['FL1', 6], ['FL2', 10], ['DU1', 5], ['PR1', 8], ['PR2', 8], ['RC1', 3], ['RC2', 4], ['RC3', 4], ['CP1', 10], ['CP2', 10], ['BL1', 3], ['BL2', 6]].map(([code, weight]) => ({ code, weight })), custom: [] },
  composite: '78.0', weightsSum: 100, excluded: 'RC2 · RC3 no cost', edited: ['edited · 3 bands,', '2 weights, 4 added'],
  selected: 'FL1', drill: 'A1280 Screed drying · TF 44d 09:00', drillN: 1, footer: 'weight 8 → 6 · composite 77.6 → 78.0',
  catNotes: { Logic: '3 of 9 shown', Progress: 'data date 15/10/2024 08:00 · vs rev 06 30/09/2024 08:00', 'Resources & cost': 'cost not loaded in rev 07', Baseline: 'baseline = rev 01' },
  shown: 20,
};

// Scorecard.dc.html
const C = (no, lbl, value, result, sub) => ({ no, lbl, value, result, sub, ids: [] });
export const SCORECARD = {
  facts: [['Format', 'XER · v23.12'], ['Project ID', 'RVS-30'], ['Data date', '15/10/24 08:00'], ['Activities', '30', '18 open · 2 LOE'], ['Relationships', '41'],
    ['Calendars', '3', '8h·10h·24h'], ['WBS nodes', '8', '6 at L1'], ['Resources', '6 loaded'], ['Scheme', 'DCMA + core · 12']],
  cards: [
    C(1, 'Logic', '0.0%', 'pass', '≤ 5% · 0 acts →'), C(2, 'Leads', '0.0%', 'pass', '= 0% · 0 links →'), C(3, 'Lags', '10.3%', 'warn', '≤ 10% · 3 links →'),
    C(4, 'FS share', '89.7%', 'warn', '≥ 90% · 3 non-FS →'), C(5, 'Hard constr.', '26.7%', 'fail', '≤ 5% · 4 acts →'), C(6, 'High float', '6.7%', 'fail', '≤ 5% · 1 act →'),
    C(7, 'Neg. float', '20.0%', 'fail', '= 0% · 3 acts →'), C(8, 'High duration', '0.0%', 'pass', '≤ 5% · 0 acts →'), C(9, 'Invalid dates', '0', 'pass', '= 0 · 0 acts →'),
    C(11, 'Missed tasks', '0.0%', 'pass', '≤ 5% · 0 of 12 →'), C(13, 'CPLI', '0.97', 'pass', '≥ 0.95 · vs LD 05/12 →'), C(14, 'BEI', '1.00', 'pass', '≥ 0.95 · 12 of 12 →'),
  ],
  counts: { pass: 7, warn: 2, fail: 3, 'n/c': 0 },
  wbs: [
    { code: '1.1', name: 'Site preparation', n: 4, done: 4, crit: 0, flags: 0, window: '15/07 – 02/08/24' },
    { code: '1.2', name: 'Substructure', n: 6, done: 6, crit: 0, flags: 0, window: '29/07 – 13/09/24' },
    { code: '1.3', name: 'Superstructure', n: 6, done: 2, crit: 0, flags: 1, window: '26/08 – 18/10/24' },
    { code: '1.4', name: 'Envelope', n: 4, done: 0, crit: 0, flags: 0, window: '15/10 – 01/11/24' },
    { code: '1.5', name: 'Services & commissioning', n: 6, done: 0, crit: 3, flags: 3, window: '30/09 – 26/11/24' },
    { code: '1.6', name: 'External works & handover', n: 4, done: 0, crit: 3, flags: 3, window: '21/10 – 06/12/24' },
  ],
  total: { n: 30, done: 12, crit: 6, flags: 7, window: '15/07 – 06/12/24' },
  floatBins: [{ lbl: '< 0', n: 3, red: true }, { lbl: '0', n: 3, red: true }, { lbl: '0–5', n: 5 }, { lbl: '5–10', n: 4 }, { lbl: '10–20', n: 2 }, { lbl: '20–44', n: 0 }, { lbl: '> 44', n: 1, red: true }],
  incN: 18, L: 41, fsPop: 26, linkPop: 29,
  types: [{ t: 'FS', n: 36 }, { t: 'SS', n: 3 }, { t: 'FF', n: 2 }, { t: 'SF', n: 0 }],
  cstr: [{ lbl: 'Hard · Finish On or Before', n: 2, hard: true }, { lbl: 'Hard · Start On · Mand. Start', n: 2, hard: true }, { lbl: 'Soft · On or After · ALAP', n: 3 }, { lbl: 'None', n: 23, none: true }],
  score: 78.0, scoreDefault: 74.0, maturity: { level: 3, code: 'L3', name: 'Defined' },
  weights: { 1: 12, 2: 6, 3: 6, 4: 6, 5: 4, 6: 6, 7: 6, 8: 6, 9: 4, 11: 14, 13: 14, 14: 16 },
  changed: [{ lbl: 'High float', from: 10, to: 6 }, { lbl: 'BEI', from: 12, to: 16 }],
  narrative: {
    head: 'Sound logic, late forecast: M060 Handover now finishes 06/12/2024 17:00, 5 wd past the contract date and 1 wd past the LD date.',
    lines: [
      { text: 'The network is complete and scoreable: no loops, no missing logic and no leads.', cites: [{ text: 'Loops 0' }, { no: 1, text: '#1 Logic 0/15' }, { no: 2, text: '#2 Leads 0/29' }] },
      { text: 'Progress to date matches the baseline: all 12 baseline-due activities are done, so the slip sits in the remaining work.', cites: [{ no: 11, text: '#11 Missed 0/12' }, { no: 14, text: '#14 BEI 1.00' }] },
      { text: "On SchedMate's minute-level dates the finish is 06/12/2024 17:00; the Contract/EoT register gives 29/11/2024 + EoT 4 wd = LD date 05/12/2024.", cites: [{ no: 13, text: '#13 CPLI 0.97' }, { text: 'Parity 0 mismatches' }] },
      { text: 'The critical path runs MEP second fix → Testing → Commissioning → Snagging → Documentation → Handover; the last three sit at −4 wd.', cites: [{ text: 'Critical 6' }, { no: 7, text: '#7 Neg. float 3/15' }] },
      { text: 'Fix first: 4 hard constraints and one high-float activity, A1280 Screed drying.', cites: [{ no: 5, text: '#5 Hard 4/15' }, { no: 6, text: '#6 High float 1/15' }] },
    ],
  },
};
