// Riverside · 30 demo view models, copied from the Assurance artboards (.checkpoints/design/project/*.dc.html).
// Real projects never read these; screens build the same shapes from the engine instead.

export interface DemoQualityRow {
  no: number;
  name: string;
  num: number | string;
  den: number | string;
  fmt: string;
  thr: string;
  over: string;
  result: string;
  ids: string[];
  overridden?: boolean;
  sheet?: string;
  drill?: Array<{ id: string; name: string; wbs: string; cal: string; ef: string; lf: string; value: string }>;
}

export interface DemoMetricValue {
  text: string;
  result: string;
  why?: string;
}

export interface DemoScorecardCard {
  no: number;
  lbl: string;
  value: string;
  result: string;
  sub: string;
  ids: string[];
}

export interface DemoRibbonCell {
  result: string;
  text: string;
}

export interface DemoBenchmarkRow {
  v: string;
  p: string;
  pos: number;
  quart: number;
}

const R = (
  no: number,
  name: string,
  num: number | string,
  den: number | string,
  fmt: string,
  thr: string,
  over: string,
  result: string,
  extra?: Partial<DemoQualityRow>,
): DemoQualityRow => ({ no, name, num, den, fmt, thr, over, result, ids: [], ...extra });

export const QUALITY = {
  guards: {
    blocked: null as string | null,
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
      drill: [{ id: 'A1280', name: 'Screed drying', wbs: '1.3', cal: 'Curing 24h · 8 d · new', ef: '23/10/24 08:00', lf: '06/12/24 17:00', value: '44d 09:00' }],
    }),
    R(7, 'Negative float · A1270, A1290, A1300 at −4 wd', 3, 15, '20.0%', '= 0%', 'incomplete normal + milestones', 'fail'),
    R(8, 'High duration · > 44 wd on own calendar', 0, 15, '0.0%', '≤ 5%', 'incomplete normal + milestones', 'pass'),
    R(9, 'Invalid dates', 0, 15, '0.0%', '= 0%', 'incomplete normal + milestones', 'pass'),
    R(10, 'Resources · work without resources', 0, 15, '0.0%', '≤ 5%', 'incomplete normal + milestones', 'pass'),
    R(11, 'Missed tasks', 0, 12, '0.0%', '≤ 5%', 'baseline finish ≤ data date', 'pass'),
    R(12, 'Critical path test · delay inserted, CPM re-run', '+600', '—', '+600', 'finish moves', 'wd, delay at A1220 · hour CPM', 'pass'),
    R(13, 'CPLI · vs LD date 05/12/24 (29/11 + EoT 4 wd)', 38, 39, '0.97', '≥ 0.95', 'critical path length plus finish float ÷ critical path length', 'pass'),
    R(14, 'BEI · baseline execution index', 12, 12, '1.00', '≥ 0.95', 'tasks finished ÷ tasks due by the data date', 'pass'),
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
const V = (text: string, result: string, why?: string): DemoMetricValue => ({ text, result, why });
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
  } as Record<string, DemoMetricValue>,
  weights: { CN2: 0, CA1: 0 } as Record<string, number>,
  scheme: {
    preset: 'DCMA',
    metrics: ([['LG1', 10], ['LG2', 8], ['LG3', 5], ['CN1', 8], ['FL1', 6], ['FL2', 10], ['DU1', 5], ['PR1', 8], ['PR2', 8], ['RC1', 3], ['RC2', 4], ['RC3', 4], ['CP1', 10], ['CP2', 10], ['BL1', 3], ['BL2', 6]] as Array<[string, number]>).map(([code, weight]) => ({ code, weight })),
    custom: [] as unknown[],
  },
  composite: '78.0', weightsSum: 100, excluded: 'RC2 · RC3 no cost', edited: ['edited · 3 bands,', '2 weights, 4 added'],
  selected: 'FL1', drill: 'A1280 Screed drying · TF 44d 09:00', drillN: 1, footer: 'weight 8 → 6 · composite 77.6 → 78.0',
  catNotes: { Logic: '3 of 9 shown', Progress: 'data date 15/10/2024 08:00 · vs rev 06 30/09/2024 08:00', 'Resources & cost': 'cost not loaded in rev 07', Baseline: 'baseline = rev 01' } as Record<string, string>,
  shown: 20,
};

// Scorecard.dc.html
const C = (no: number, lbl: string, value: string, result: string, sub: string): DemoScorecardCard => ({ no, lbl, value, result, sub, ids: [] });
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
  weights: { 1: 12, 2: 6, 3: 6, 4: 6, 5: 4, 6: 6, 7: 6, 8: 6, 9: 4, 11: 14, 13: 14, 14: 16 } as Record<number, number>,
  changed: [{ lbl: 'High float', from: 10, to: 6 }, { lbl: 'BEI', from: 12, to: 16 }],
  narrative: {
    head: 'Sound logic, late forecast: M060 Handover now finishes 06/12/2024 17:00, 5 wd past the contract date and 1 wd past the LD date.',
    lines: [
      { text: 'The network is complete and scoreable: no loops, no missing logic and no leads.', cites: [{ text: 'Loops 0' }, { no: 1, text: '#1 Logic 0/15' }, { no: 2, text: '#2 Leads 0/29' }] },
      { text: 'Progress to date matches the baseline: all 12 baseline-due activities are done, so the slip sits in the remaining work.', cites: [{ no: 11, text: '#11 Missed 0/12' }, { no: 14, text: '#14 BEI 1.00' }] },
      { text: "On Solvarium's minute-level dates the finish is 06/12/2024 17:00; the Contract/EoT register gives 29/11/2024 + EoT 4 wd = LD date 05/12/2024.", cites: [{ no: 13, text: '#13 CPLI 0.97' }, { text: 'Parity 0 mismatches' }] },
      { text: 'The critical path runs MEP second fix → Testing → Commissioning → Snagging → Documentation → Handover; the last three sit at −4 wd.', cites: [{ text: 'Critical 6' }, { no: 7, text: '#7 Neg. float 3/15' }] },
      { text: 'Fix first: 4 hard constraints and one high-float activity, A1280 Screed drying.', cites: [{ no: 5, text: '#5 Hard 4/15' }, { no: 6, text: '#6 High float 1/15' }] },
    ],
  },
};

// Ribbon.dc.html (F11): Riverside rev 07, WBS axis, the CN1 × 1.5 cell open.
const RES_MAP: Record<string, string> = { p: 'pass', w: 'warn', f: 'fail', n: 'n/c' };
const rc = (s: string): DemoRibbonCell[] => s.split(' ').map((t) => (t === '—' ? { result: 'empty', text: '—' } : { result: RES_MAP[t[0]], text: t.slice(2).replace(/_/g, ' ') }));
export const RIBBON = {
  caption: 'scheme DCMA preset (edited) · rev 07 · data date 15/10/2024 08:00 · vs rev 06 30/09/2024 08:00 · 12 scored, 1 not computable',
  cols: [['1.1 Site preparation', '4 acts · all done'], ['1.2 Substructure', '6 acts · all done'], ['1.3 Superstructure', '6 acts · 4 open'], ['1.4 Envelope', '4 acts · 4 open'],
    ['1.5 Services & commissioning', '6 acts · 6 open'], ['1.6 External works & handover', '4 acts · 4 open']].map(([lbl, sub], i) => ({ key: 'c' + i, lbl, sub, ids: [] as string[] })),
  totalSub: '30 acts · 18 open',
  rows: [
    ['LG1', 'Missing logic', '— — p:0% p:0% p:0% p:0%', 'p:0.0%'], ['LG2', 'Leads', '— — p:0 p:0 p:0 p:0', 'p:0'],
    ['LG3', 'Lags', '— — f:14.3% p:0% f:20.0% p:0%', 'w:10.3%'], ['CN1', 'Hard constraints', '— — p:0% p:0% f:50% f:25%', 'f:26.7%'],
    ['FL1', 'High float', '— — f:25% p:0% p:0% p:0%', 'f:6.7%'], ['FL2', 'Negative float', '— — p:0 p:0 p:0 f:3', 'f:3'],
    ['DU1', 'High duration', '— — p:0% p:0% p:0% p:0%', 'p:0.0%'], ['DU2', 'Zero-duration tasks', 'p:0 p:0 p:0 p:0 p:0 p:0', 'p:0'],
    ['PR1', 'Missed tasks', 'p:0% p:0% p:0% — — —', 'p:0.0%'], ['PR2', 'BEI', 'p:1.00 p:1.00 p:1.00 — — —', 'p:1.00'],
    ['RC1', 'Unassigned work', '— — p:0% p:0% p:0% p:0%', 'p:0.0%'], ['BL2', 'Finish variance vs BL', 'p:0 p:0 w:+4 w:+6 w:+9 f:+11', 'f:+11_wd'],
    ['RC2', 'Cost-loaded activities', 'n:n/c n:n/c n:n/c n:n/c n:n/c n:n/c', 'n:n/c_·_no_cost'],
  ].map(([code, name, cells, total]) => ({ def: { code, name }, cells: rc(cells), total: rc(total)[0] })),
  scores: ([[4, 0, 0, 100, '4 scored · rest —'], [4, 0, 0, 100, '4 scored · rest —'], [9, 1, 2, 75, '12 scored'], [9, 1, 0, 90, '10 scored'], [7, 1, 2, 70, '10 scored'], [7, 0, 3, 70, '10 scored']] as Array<[number, number, number, number, string]>)
    .map(([pass, warn, fail, score, note]) => ({ pass, warn, fail, score, note })),
  total: { pass: 7, warn: 1, fail: 4, score: 58, note: '12 scored · 1 n/c' },
  open: { row: 3, col: 4 },
  cell: {
    title: 'CN1 Hard constraints × 1.5 Services & commissioning', chip: 'fail · 50%', note: '3 of 6 activities · list count = cell count',
    acts: [
      { id: 'A1160', name: 'MEP first fix', tag: 'new in rev 07', wbs: '1.5 Services & comm.', value: 'FOB 31/10/2024 17:00', start: '30/09/24 08:00', finish: '29/10/24 17:00', tf: 2 },
      { id: 'A1250', name: 'Testing', wbs: '1.5 Services & comm.', value: 'SO 11/11/2024 08:00', start: '11/11/24 08:00', finish: '15/11/24 17:00', tf: 0 },
      { id: 'A1260', name: 'Commissioning', wbs: '1.5 Services & comm.', value: 'MSO 18/11/2024 08:00', start: '18/11/24 08:00', finish: '26/11/24 17:00', tf: 0 },
    ],
    other: ['Period Oct 2024 · 4 of 15', 'Revision rev 07 · 4 of 15 (rev 06 · 3)'],
  },
  reading: {
    across: 'Hard constraints fail in 2 of 6 WBS nodes; the heaviest is 1.5 Services & commissioning (3 of 6).',
    down: '1.5 and 1.6 score lowest (70); 1.6 holds all 3 negative-float activities (−4 wd).',
  },
};

// Cleanse.dc.html (F19): Riverside rev 07 → rev 08 draft, 2 accepted · 1 rejected · 3 pending.
const DC_MAP: Record<string, string> = { p: 'pass', w: 'warn', f: 'fail' };
const dc = (s: string): Array<{ result: string; fmt: string }> => s.split(' ').map((t) => ({ result: DC_MAP[t[0]], fmt: t.slice(2) }));
export const CLEANSE = {
  caption: 'Proposal-only · rev 07 15/10/2024 08:00 → rev 08 draft · Accept or Reject per row',
  draft: 'rev 08 draft', src: 'rev 07', dataDate: '15/10/2024 08:00',
  before: 78.0, accepted: 78.0, after: 90.0,
  found: { open: 0, leads: 0, lags: 2, hard: 3, float: 1, dur: 0, neg: 3 },
  ruleGain: { lags: '+6.0', hard: '0.0', float: '+6.0' },
  ruleDesc: { hard: 'SO · MSO → SNET · FOB → target line · A1300 handover kept' },
  note: 'Gains move only when a check changes band: the constraint changes leave #5 failing while A1300 keeps its FOB, and SNET lets negative float reach further upstream. Solvarium never invents logic.',
  props: [
    { id: 'd1', rule: 'lags', tag: 'lag', title: 'A1220 MEP second fix → A1250 Testing', detail: 'FS+12 → insert A1245 Flush & pressure hold · 12 wd, FS 0 both sides', gain: 6 },
    { id: 'd2', rule: 'lags', tag: 'lag', title: 'A1260 Commissioning → A1270 Snagging', detail: 'FS+2 → insert A1265 Commissioning report · 2 wd · planner: genuine wait', gain: 0 },
    { id: 'd3', rule: 'hard', tag: 'constraint', title: 'A1250 Testing', detail: 'SO 11/11/2024 08:00 → SNET 11/11/2024 08:00', gain: 0 },
    { id: 'd4', rule: 'hard', tag: 'constraint', title: 'A1260 Commissioning', detail: 'MSO 18/11/2024 08:00 → SNET 18/11/2024 08:00', gain: 0 },
    { id: 'd5', rule: 'hard', tag: 'constraint', title: 'A1160 MEP first fix · new in rev 07', detail: 'FOB 31/10/2024 17:00 → none · date kept as a target line', gain: 0 },
    { id: 'd6', rule: 'float', tag: 'high float', title: 'A1280 Screed drying · TF 44d 09:00', detail: 'flag: missing successor → link to A1230 Fit-out, FS 0', gain: 6 },
  ],
  decisions: { d2: { st: 'rejected' }, d3: { st: 'accepted', at: '16/10 10:42' }, d4: { st: 'accepted', at: '16/10 10:44' } } as Record<string, { st: string; at?: string }>,
  excluded: [{ id: 'A1300', name: 'Handover M060', text: 'FOB 02/12/2024 17:00', why: 'kept · handover target' }, { id: 'A1010', name: 'Site possession', text: 'MSO 15/07/2024 08:00', why: 'complete · not counted' }],
  neg: { title: 'A1270 · A1290 · A1300 at TF −4 wd', detail: 'driving constraint: FOB 02/12/2024 17:00 on A1300 Handover (planner target; contract 29/11, LD date 05/12) · reported only, not relaxed' },
  dcmaNames: ['Logic', 'Leads', 'Lags', 'Relationship types (FS)', 'Hard constraints', 'High float', 'Negative float', 'High duration', 'Invalid dates', 'Resources', 'Missed tasks', 'Critical path test', 'CPLI', 'BEI'],
  dcmaBefore: dc('p:0.0% p:0 w:10.3% w:89.7% f:26.7% f:6.7% f:3 p:0.0% p:0 p:0.0% p:0.0% p:pass p:0.97 p:1.00'),
  dcmaAfter: dc('p:0.0% p:0 p:6.7% p:90.0% f:6.3% p:0.0% f:7 p:0.0% p:0 p:0.0% p:0.0% p:pass p:0.97 p:1.00'),
  worseNote: ['Check 7 gets worse.', 'SNET on A1260 no longer cuts the path to A1300, so A1220, A1230, A1250 and A1260 also show TF −4 wd. Reported for review.'],
  log: [{ rule: 'constr.', id: 'A1250', after: 'SO → SNET 11/11/2024 08:00', by: 'SM', at: '16/10 10:42' }, { rule: 'constr.', id: 'A1260', after: 'MSO → SNET 18/11/2024 08:00', by: 'SM', at: '16/10 10:44' }],
};

// Benchmark.dc.html (F33): Riverside rev 07 against 14 commercial · main-contractor schedules of 22.
const bq = (v: string, p: string, pos: number, quart: number): DemoBenchmarkRow => ({ v, p, pos, quart });
export const BENCHMARK = {
  kpis: { rev: 'rev 07', sub: 'Riverside · DD 15/10/2024 08:00', n: 14, set: 'commercial · main contractor', bottom: 3, bottomSub: 'hard constr · neg float · lags', top: 1, topSub: 'missing logic', score: '78.0', scoreSub: 'L3 · set P50 76 · second quartile' },
  rows: {
    logic: bq('0.0%', '1.2 · 2.8 · 5.1 %', 3, 0), hard: bq('26.7%', '0.0 · 1.5 · 3.9 %', 97, 3), neg: bq('20.0%', '0.0 · 0.8 · 3.2 %', 97, 3), float: bq('6.7%', '2.1 · 4.4 · 8.6 %', 63, 2),
    lags: bq('10.3%', '1.8 · 3.5 · 5.4 %', 94, 3), nonfs: bq('10.3%', '4.0 · 7.9 · 11.5 %', 67, 2), dur: bq('3.3%', '1.0 · 3.8 · 7.2 %', 45, 1), density: bq('1.63', '1.42 · 1.71 · 1.94', 43, 2), score: bq('78.0', '69 · 76 · 84', 56, 1),
  } as Record<string, DemoBenchmarkRow>,
  notes: { hard: '4 of 15 incomplete', neg: '3 of 15 incomplete', float: '1 of 15 · TF > 44 wd' } as Record<string, string>,
  narrative: {
    head: '3 of 9 in bottom quartile',
    lines: ['3 of 9 metrics sit in the bottom quartile: hard constraints (26.7% vs P75 3.9%), negative float (20.0% vs 3.2%) and lags (10.3% vs 5.4%), each over 15 incomplete activities or 29 links.',
      'Missing logic is top quartile; the overall score of 78.0 (L3) sits above the set median of 76.'],
    cite: 'Benchmark · rev 07', foot: 'Quartiles describe position among 14 past schedules. They are not contract thresholds and do not pass or fail a submission.',
  },
  bands: { n: [4, 3, 4, 3], lbl: ['≥ 84', '76–84', '69–76', '< 69'], total: 14 },
  nNote: 'every metric n = 14 except negative float n = 12 (2 entries have no data date)',
  filter: { sector: 'Commercial', contractor: 'Main contractor' },
};
