// Synthetic contract models for the Solvarium Contract windows (F130-F133, XLG-167..186) and their tests: PFCC (Phase E / F / G,
// CDs from NTPs) and the PFDD Exhibit C pack. Every name, code and number here is invented; the numbers are the design boards'
// (61-65) so the windows show what the boards show. A project carries its own model as `project.contract`; without one the
// windows open these and say so. Shape: see the header of cdRegister.ts (contract) and excChecks.ts (pack).
import type { CdContractInput } from './cdRegister.ts';
import type { ExcPack } from './excChecks.ts';

const p = (id: string, ...items: Array<[string, number]>) => ({ id, items: items.map(([code, qty]) => ({ code, qty })) });
const ho = (pc: string, p6 = 'A' + pc.slice(3) + '60') => ({ spider: 'HO-' + pc.replace('-', ''), p6 });

export interface DemoRiskAnchor {
  p50: string;
  p80: string;
  p90: string;
  meet: number;
}

export const PFCC = {
  id: 'PFCC', name: 'PFCC (Package 3)', standard: 'PFCC Contract v1.2', dataDate: '2026-09-14', basis: 'opt2',
  phases: [{ id: 'E', name: 'Phase E', months: 14 }, { id: 'F', name: 'Phase F', months: 19 }, { id: 'G', name: 'Phase G', months: 19 }],
  ld: { rate: 45000, currency: 'USD', ref: 'Art. 16.2', status: 'confirmed', cap: { pct: 10, of: 420000000, ref: 'company pack', status: 'draft' } },
  // sequence order of the continuous campaign (#1 #2 #4 #3 #5 #6, then Phase F and G); interval = days to the next NTP's effective date
  ntps: [
    { id: 'E#1', phase: 'E', issued: '2024-03-01', stated: '2024-03-08', interval: 110,
      platforms: [p('PC-01', ['P', 5], ['S', 1]), p('PC-02', ['O', 1], ['V', 1]), p('PC-03', ['O', 1], ['Q', 1]), p('PC-04', ['Q', 1]), p('PC-05', ['O', 1], ['P', 3], ['Q', 1], ['V', 1]), p('PC-06', ['O', 1])] },
    { id: 'E#2', phase: 'E', issued: '2024-06-14', stated: '2024-06-26', interval: 74,
      platforms: [p('PC-07', ['P', 2], ['S', 1]), p('PC-08', ['O', 1]), p('PC-09', ['O', 1]), p('PC-10', ['O', 1]), p('PC-11', ['O', 1], ['X', 1])] },
    { id: 'E#4', phase: 'E', issued: '2024-08-12', stated: '2024-08-23', interval: 68,
      platforms: [p('PC-17', ['P', 2]), p('PC-18', ['O', 1], ['V', 1]), p('PC-19', ['O', 1]), p('PC-20', ['O', 1], ['P', 5])] },
    { id: 'E#3', phase: 'E', issued: '2024-09-10', stated: '2024-09-22', interval: 103,
      platforms: [p('PC-12', ['P', 2], ['S', 1]), p('PC-13', ['O', 1]), p('PC-14', ['O', 1]), p('PC-15', ['O', 1]), p('PC-16', ['O', 1], ['T', 1])] },
    { id: 'E#5', phase: 'E', issued: '2024-09-16', stated: '2024-09-27', interval: 92,
      platforms: [p('PC-21', ['P', 5], ['S', 1]), p('PC-22', ['O', 1], ['P', 3]), p('PC-23', ['O', 1], ['V', 1]), p('PC-24', ['R', 1]), p('PC-25', ['O', 1], ['T', 1]), p('PC-26', ['O', 1], ['T', 1])] },
    { id: 'E#6', phase: 'E', issued: '2025-02-17', stated: '2025-02-28', interval: 45,
      platforms: [p('PC-27'), p('PC-28', ['O', 1], ['T', 1]), p('PC-29', ['O', 1])] },
    { id: 'F#1', phase: 'F', issued: '2025-07-01', stated: '2025-07-13', interval: 30, platforms: [p('PC-30', ['P', 5]), p('PC-31', ['O', 1], ['V', 1])] },
    { id: 'F#2', phase: 'F', issued: '2025-08-04', stated: '2025-08-12', interval: 30, platforms: [p('PC-32'), p('PC-33', ['O', 1], ['P', 4])] },
    { id: 'F#3', phase: 'F', issued: '2025-09-01', stated: '2025-09-11', interval: 30, platforms: [p('PC-34', ['S', 1]), p('PC-35', ['O', 1], ['V', 1])] },
    { id: 'G#1', phase: 'G', issued: null, stated: null, interval: 0, platforms: [] },
  ],
  // named bases: effective dates per NTP (an NTP not listed keeps its chain date); 'opt1' = the stated dates, 'opt2' = the chain
  bases: {
    initial: { label: 'Initial', effective: { 'E#4': '2024-12-15', 'E#3': '2024-09-28', 'E#5': '2025-01-10', 'E#6': '2025-04-26' } },
    ins12: { label: 'INS-12', effective: { 'E#4': '2024-08-31', 'E#3': '2024-11-01', 'E#5': '2025-01-18', 'E#6': '2025-05-15' } },
  },
  // extension lines: change orders and EoTs move the CD only when approved; an instruction strikes one adjustment item and keeps it visible
  lines: [
    { id: 'CO-02', days: 12, ntp: 'E#3', cd: 'CD1', reason: 'platform replaced', status: 'approved' },
    { id: 'CO-03', days: 7, ntp: 'E#2', cd: 'CD2', reason: '2nd WYE', status: 'approved' },
    { id: 'CO-15', days: 1, ntp: 'E#4', cd: 'CD1', reason: 'spool added', status: 'approved' },
    { id: 'CO-21', days: -9, ntp: 'F#2', cd: 'CD2', reason: 'scope cut', status: 'approved' },
    { id: 'CO-38', days: 14, ntp: 'F#3', cd: 'CD2', reason: 'current rev.', status: 'approved' },
    { id: 'EOT-11', days: 18, ntp: 'E#6', cd: 'CD2', reason: 'late shutdown', status: 'submitted' },
    { id: 'INS-29', ntp: 'E#1', cd: 'CD2', platform: 'PC-04', code: 'Q', reason: 'PC-04 WP4 out', status: 'instruction' },
    { id: 'INS-39', ntp: 'E#5', cd: 'CD2', platform: 'PC-25', code: 'T', reason: 'PC-25 riser out', status: 'instruction' },
  ],
  // per CD: actual handover, planned (baseline) handover, the milestone it maps to in each schedule
  cds: {
    'E#1/CD1': { actual: '2025-05-16', maps: ho('PC-01') }, 'E#1/CD2': { actual: '2025-08-08', maps: ho('PC-06') },
    'E#2/CD1': { actual: '2025-09-01', maps: ho('PC-07') }, 'E#2/CD2': { actual: '2025-11-12', maps: ho('PC-11') },
    'E#4/CD1': { actual: '2025-11-08', maps: ho('PC-17') }, 'E#4/CD2': { actual: '2026-01-02', maps: ho('PC-20') },
    'E#3/CD1': { actual: '2026-02-02', maps: ho('PC-12') }, 'E#3/CD2': { actual: '2026-04-06', maps: ho('PC-16') },
    'E#5/CD1': { actual: '2026-05-02', maps: ho('PC-21') }, 'E#5/CD2': { planned: '2026-07-31', maps: ho('PC-26', 'A2650') },
    'E#6/CD1': { actual: '2026-07-24', maps: ho('PC-27') }, 'E#6/CD2': { planned: '2026-09-01', maps: ho('PC-29') },
    'F#1/CD1': { planned: '2027-02-08', maps: ho('PC-30') }, 'F#1/CD2': { planned: '2027-03-01', maps: ho('PC-31') },
    'F#2/CD1': { planned: '2027-03-05', maps: ho('PC-32') }, 'F#2/CD2': { planned: '2027-03-18', maps: ho('PC-33') },
    'F#3/CD1': { planned: '2027-04-10', maps: ho('PC-34') }, 'F#3/CD2': { planned: '2027-05-06', maps: ho('PC-35') },
  },
  // the schedules that forecast the CDs; the driver defaults to the latest approved DWTS
  sources: [
    { id: 'p6', label: 'P6 R14', file: 'PFCC_DWTS_R14.xer', stamp: 'retained logic · longest path', status: 'approved DWTS', dataDate: '2026-09-14' },
    { id: 'spider', label: 'Spider', file: 'PFCC_PhEF.json', stamp: 'minute CPM · RSC levelled', status: 'working', dataDate: '2026-09-14' },
    { id: 'excel', label: 'Excel', file: 'P3-HLV_Condor_2WLA_260914_R0.xlsm', stamp: 'NTP sheet · XLG board 9', status: 'look-ahead', dataDate: '2026-09-14' },
    { id: 'airl', label: 'AIRL', file: 'AIRL levelled plan', stamp: 'levelled · seed 42', status: 'what-if', dataDate: '2026-09-14' },
  ],
  forecasts: {
    'E#5/CD2': { p6: '2026-09-22', spider: '2026-09-24', excel: '2026-09-20', airl: '2026-09-27' },
    'E#6/CD2': { p6: '2026-09-19', spider: '2026-09-21', excel: '2026-09-18', airl: '2026-09-23' },
    'F#1/CD1': { p6: '2027-02-12', spider: '2027-02-16', excel: '2027-02-10', airl: '2027-02-21' },
    'F#1/CD2': { p6: '2027-03-05', spider: '2027-03-09', excel: '2027-03-03', airl: '2027-03-12' },
    'F#2/CD1': { p6: '2027-03-10', spider: '2027-03-13', excel: '2027-03-08', airl: '2027-03-16' },
    'F#2/CD2': { p6: '2027-03-26', spider: '2027-03-28', excel: '2027-03-24', airl: '2027-04-01' },
    'F#3/CD1': { p6: '2027-04-15', spider: '2027-04-19', excel: '2027-04-14', airl: '2027-04-22' },
    'F#3/CD2': { p6: '2027-05-14', spider: '2027-05-17', excel: '2027-05-12', airl: '2027-05-21' },
  } as Record<string, Record<string, string>>,
  progress: { 'E#5/CD2': 0.93, 'E#6/CD2': 0.95, 'F#1/CD1': 0.58, 'F#1/CD2': 0.51, 'F#2/CD1': 0.49, 'F#2/CD2': 0.44, 'F#3/CD1': 0.41, 'F#3/CD2': 0.36 } as Record<string, number>,
  // key dates = NTP effective + months; no clause sets the offsets yet (draft)
  keyDates: [
    { id: 'KD1', ntp: 'F#1', label: 'vendor PO acceptance', months: 3, actual: '2025-10-08', draft: true },
    { id: 'KD4', ntp: 'F#1', label: 'first steel cut', months: 7, actual: '2026-02-09', draft: true },
    { id: 'KD5', ntp: 'F#1', label: 'upper deck lift', months: 13, actual: '2026-08-20', draft: true },
    { id: 'KD2', ntp: 'F#1', label: 'critical items delivered', months: 14, forecast: '2026-09-22', draft: true },
    { id: 'KD8', ntp: 'F#1', label: 'hook-up items', months: 15, forecast: '2026-10-06', draft: true },
  ],
  history: [
    { cd: 'E#5/CD2', date: '2024-09-16', source: 'NTP#5 letter OB-NTP-E5', change: 'stated effective 27 Sep 2024', effect: '03 Mar 2026' },
    { cd: 'E#5/CD2', date: '2024-11-12', source: 'INS-12 resequence', change: 'NTP#5 after NTP#3 in the chain', effect: '22 Jun 2026' },
    { cd: 'E#5/CD2', date: '2026-04-02', source: 'INS-39', change: 'PC-25 post-installed riser removed', effect: '-4 d' },
    { cd: 'E#5/CD2', date: '2026-09-10', source: 'CD book R1', change: 'Option 2 marked contract basis', effect: '31 Jul, +150' },
    { cd: 'E#5/CD2', date: '2026-09-14', source: 'Dispute D-02', change: 'PC-24 total reuse kept at 14 d (Operator B); 21 d reserved', effect: '07 Aug if 21 d' },
  ],
  disputes: [
    { id: 'D-02', ntp: 'E#5', cd: 'CD2', platform: 'PC-24', code: 'R', raised: '2026-06-03', letter: 'CA-OB-0412', status: 'open',
      readings: [{ party: 'Operator B', days: 14, book: true, note: '14 d replaces the 15 d further-platform term' }, { party: 'Contractor A', days: 21, note: '7 d topside reuse + 14 d total reuse' }] },
  ],
  eot: {
    notifyDays: 3, noticeDays: 14,
    events: [
      { id: 'EV-07', first: '2026-07-02', label: 'Free-issue PC-24', notified: '2026-07-05', noticed: '2026-07-24' },
      { id: 'EV-11', first: '2026-08-04', label: 'PC-28 shutdown', notified: '2026-08-06', noticed: '2026-08-14' },
      { id: 'EV-12', first: '2026-08-22', label: 'Weather 15 days', notified: '2026-08-26', noticed: '2026-09-03' },
      { id: 'EV-13', first: '2026-09-01', label: 'Geotech PC-31', notified: '2026-09-03', noticed: null as string | null },
    ],
  },
  payments: [
    { id: 'PM-3', label: 'Phase E handover 2 %', amount: 8400000 as number | null, phase: 'E', offset: 30 },
    { id: 'PM-4', label: 'Phase F handover 2 %', amount: 8400000 as number | null, phase: 'F', offset: 30 },
    { id: 'PA', label: 'Provisional acceptance F', amount: null as number | null, phase: 'F', offset: 90 },
  ],
  interfaces: {
    interchange: { label: 'PFDD CD1A / CD1B', ntp: '2025-09-24', months: 19, other: 'Contractor C', moor: '2027-04-30', rftDue: '2027-05-12', forecast: { p6: '2027-05-06', spider: '2027-05-08', excel: '2027-05-05', airl: '2027-05-11' } as Record<string, string> },
    storage: { item: 'PC-34 jacket', mc: '2026-06-20', required: '2026-07-30', freeDays: 120, loadOut: { p6: '2027-02-05', spider: '2027-02-07', excel: '2027-02-04', airl: '2027-02-10' } as Record<string, string> },
    seasonal: { from: '11-01', to: '02-28', clause: 'ExC4-20', status: 'draft' },
  },
  // Acumen Risk on each source: P-date anchors the demo samples are drawn through (contractDemo.demoSamples)
  risk: {
    iterations: 1000, seed: 42,
    anchors: {
      'E#5/CD2': { p50: '2026-09-25', p80: '2026-10-01', p90: '2026-10-05', meet: 0 },
      'E#6/CD2': { p50: '2026-09-21', p80: '2026-09-27', p90: '2026-09-30', meet: 0 },
      'F#1/CD1': { p50: '2027-02-17', p80: '2027-02-26', p90: '2027-03-04', meet: 0.54 },
      'F#1/CD2': { p50: '2027-03-10', p80: '2027-03-20', p90: '2027-03-27', meet: 0.44 },
      'F#2/CD1': { p50: '2027-03-14', p80: '2027-03-23', p90: '2027-03-29', meet: 0.41 },
      'F#2/CD2': { p50: '2027-03-30', p80: '2027-04-09', p90: '2027-04-15', meet: 0.21 },
      'F#3/CD1': { p50: '2027-04-19', p80: '2027-04-30', p90: '2027-05-06', meet: 0.47 },
      'F#3/CD2': { p50: '2027-05-18', p80: '2027-05-31', p90: '2027-06-07', meet: 0.56 },
    } as Record<string, DemoRiskAnchor>,
  },
  // the driver's longest path into each CD milestone (P6 R14), drag in days
  paths: {
    'F#2/CD2': [
      { id: 'A3360', name: 'HUC PC-33', finish: '2027-03-26', tf: -4, drag: 4, preds: ['A3340', 'A3350'] },
      { id: 'A3350', name: 'Piping PC-33', finish: '2027-03-01', tf: 2, drag: 0, preds: ['A3320'] },
      { id: 'A3340', name: 'Topside install PC-33', finish: '2027-03-07', tf: -4, drag: 3, preds: ['A3320'] },
      { id: 'A3320', name: 'Piling PC-33', finish: '2027-02-28', tf: -4, drag: 2, preds: ['V-C17'] },
      { id: 'V-C17', name: 'Condor transit PC-32 PC-33', finish: '2027-02-19', tf: -4, drag: 1, preds: ['A3240'] },
      { id: 'A3240', name: 'Topside install PC-32', finish: '2027-02-18', tf: -4, drag: 2, preds: ['A3220'] },
      { id: 'A3220', name: 'Load-out PC-32 topside', finish: '2027-02-04', tf: -4, drag: 1, preds: ['A3200'] },
      { id: 'A3200', name: 'Fabrication PC-32 topside', finish: '2027-01-29', tf: -4, drag: 3, preds: [] as string[] },
    ],
  },
} satisfies CdContractInput & Record<string, unknown>;

const DAY = 86400000;
const dayOf = (iso: string): number => Math.round(Date.parse(iso + 'T00:00:00Z') / DAY);
// 1,000 iteration finishes (days since 1970-01-01, sorted) whose Acumen P50 / P80 / P90 and share on or before the required date are the anchors.
export function demoSamples(anchorInput: DemoRiskAnchor | unknown, required: string | number, n = 1000): number[] {
  const anchor = anchorInput as DemoRiskAnchor;
  const pts: Array<[number, number]> = [[0, dayOf(anchor.p50) - 12], [0.5, dayOf(anchor.p50)], [0.8, dayOf(anchor.p80)], [0.9, dayOf(anchor.p90)], [1, dayOf(anchor.p90) + 10]];
  if (anchor.meet > 0 && anchor.meet < 1) pts.push([anchor.meet, dayOf(String(required)) + 0.49]);
  pts.sort((a, b) => a[0] - b[0]);
  const out: number[] = [];
  for (let i = 1; i <= n; i++) {
    const q = i / n, k = pts.findIndex((pt) => pt[0] >= q), [q0, v0] = pts[Math.max(0, k - 1)], [q1, v1] = pts[k];
    out.push(Math.round(q1 === q0 ? v1 : v0 + ((q - q0) / (q1 - q0)) * (v1 - v0)));
  }
  return out;
}

// PFDD Exhibit C pack (board 65): the facts the automatic checks read from the driver schedule, the manual checks with their evidence,
// the submission calendar anchors and the 60-day look-ahead rows.
export const PFDD: ExcPack & { id: string; standard: string; schedule: string } = {
  id: 'PFDD', standard: 'PFDD Contract v0.9', schedule: 'PFDD_DWTS_R03.xer', dataDate: '2026-09-14',
  anchors: { ED: '2025-09-01', NTP1: '2025-09-24', NTP2: '2026-08-10' },
  facts: {
    wbs: { levels: 4, withoutL4: 0 }, rollup: { coded: 1842, of: 1842 }, calendars: [{ name: 'yard', days: 6 }, { name: 'offshore', days: 7 }],
    floats: { free: true, total: true }, critical: { count: 212, method: 'longest path' }, openEnds: { noSucc: 9, noPred: 5 },
    timeBasis: { unit: 'day', hourOnly: 0 }, file: { name: 'PFDD_DWTS_R03.xer', format: 'xer' }, lookAhead: { rev: '53', issued: '2026-09-14' },
    keyDates: { required: ['KD1', 'KD2', 'KD3', 'KD4', 'KD5', 'KD6', 'KD7', 'KD8', 'KD9a', 'KD9b', 'KD10', 'KD11', 'KD12', 'KD13'], mapped: ['KD1', 'KD2', 'KD3', 'KD4', 'KD5', 'KD6', 'KD7', 'KD8', 'KD9a', 'KD10', 'KD11', 'KD12', 'KD13'] },
    settlement: [{ id: 'PD-02', piles: '2027-03-20', handover: '2027-04-28' }, { id: 'PD-03', piles: '2027-04-18', handover: '2027-05-10' }],
    firstOffshore: '2027-03-02', cds: [{ id: 'CD1', date: '2027-07-24' }, { id: 'CD2', date: '2027-08-23' }],
    lastBay: { id: 'PD-02', date: '2026-10-02' }, spreads: [{ id: 'T1', float: 5 }, { id: 'T2', float: 1 }],
  },
  // the standard's automatic checks: one per ExC4 requirement, evaluated by kind (excChecks.ts)
  auto: [
    { id: 'C-01', clause: '26', req: 'WBS to level 4 (Exhibit G Annex-5)', kind: 'wbsLevel', min: 4, severity: 'fail' },
    { id: 'C-02', clause: '31', req: 'Levels 3 / 2 / 1 aggregate from level 4', kind: 'rollup', severity: 'fail' },
    { id: 'C-03', clause: '30', req: 'Project calendar in the DWTS', kind: 'calendars', severity: 'fail' },
    { id: 'C-04', clause: '30', req: 'Free and total float reported', kind: 'floats', severity: 'fail' },
    { id: 'C-05', clause: '30', req: 'Critical activities report', kind: 'critical', severity: 'fail' },
    { id: 'C-06', clause: '36', req: 'Logic links on every activity', kind: 'openEnds', max: 0, severity: 'fail' },
    { id: 'C-07', clause: '36', req: 'Daily time basis', kind: 'timeBasis', severity: 'fail' },
    { id: 'C-08', clause: '34', req: 'Native P6 file supplied', kind: 'native', format: 'xer', severity: 'fail' },
    { id: 'C-09', clause: '27, 28', req: 'Look-ahead updated weekly', kind: 'lookAheadAge', maxDays: 7, severity: 'fail' },
    { id: 'C-10', clause: '41', req: 'Key dates KD1-KD13 on activities', kind: 'keyDates', severity: 'warn' },
    { id: 'C-11', clause: '09, 49', req: 'Jacket + piles ≥ 30 d before handover', kind: 'settlement', minDays: 30, severity: 'fail' },
    { id: 'C-12', clause: '46', req: 'Offshore installation starts in March', kind: 'startMonth', month: 3, severity: 'fail' },
    { id: 'C-13', clause: '20', req: 'No CD in 01 Nov-28 Feb; year order', kind: 'seasonalCd', from: '11-01', to: '02-28', severity: 'fail' },
    { id: 'C-14', clause: '45', req: 'Last jacket bay ≥ NTP + 12 months', kind: 'lastBay', anchor: 'NTP1', months: 12, severity: 'fail' },
    { id: 'C-15', clause: '52', req: '≥ 3 d float on each transport spread', kind: 'spreadFloat', minDays: 3, severity: 'warn' },
  ],
  manual: [
    { id: 'C-16', clause: '39', req: 'Resource histograms planned vs actual', evidence: [], note: 'per discipline and trade' },
    { id: 'C-17', clause: '40', req: 'S-curves ES / LF / actual / forecast', evidence: [{ name: 'DWTS-R03_S-curves.pdf', by: 'planner', at: '2026-09-11' }], ticked: { by: 'planner', at: '2026-09-11' } },
    { id: 'C-18', clause: '38', req: 'Drawing and job-card registers', evidence: [{ name: 'MDDR rev 4', by: 'document control', at: '2026-09-11' }, { name: 'job cards JC-R2', by: 'document control', at: '2026-09-11' }], ticked: { by: 'planner', at: '2026-09-11' } },
    { id: 'C-19', clause: '32', req: 'Interchange contractors aligned', evidence: [], note: 'alignment MoM not yet attached' },
    { id: 'C-20', clause: '56', req: 'Interface items in both DWTSs', evidence: [{ name: 'IR-PFDD-02 interface register rev 3', by: 'planner', at: '2026-09-12' }, { name: 'Contractor C DWTS R02 activity list', by: 'interface lead', at: '2026-09-12' }], matched: { n: 31, of: 34, missing: ['IF-08', 'IF-19', 'IF-27'] } },
    { id: 'C-21', clause: '57', req: 'Vendor schedules integrated, identified', evidence: [{ name: 'vendor list VS-07 · 9 schedules', by: 'planner', at: '2026-09-10' }], ticked: { by: 'planner', at: '2026-09-10' } },
    { id: 'C-22', clause: '35', req: 'Level 1 summary on 1-2 pages', evidence: [{ name: 'DWTS-R03_L1.pdf', by: 'planner', at: '2026-09-10' }], ticked: { by: 'planner', at: '2026-09-10' } },
  ],
  submissions: [
    { id: 'LA-R53', label: 'Look-ahead R53', basis: 'ED', every: 7, submitted: '2026-09-14' },
    { id: 'EPS-P2', label: 'E/P/S DWTS Ph 2', basis: 'NTP2', offset: 30 },
    { id: 'IR-P2', label: 'Interface reg. Ph 2', basis: 'NTP2', offset: 30 },
    { id: 'DWTS-P2', label: 'Full DWTS Ph 2', basis: 'NTP2', offset: 60 },
    { id: 'LA-P2', label: 'Look-ahead Ph 2', basis: 'NTP2', offset: 7, submitted: '2026-08-17', approved: '2026-08-20' },
    { id: 'DWTS-P1', label: 'Full DWTS Ph 1', basis: 'NTP1', offset: 60, submitted: '2025-11-21', approved: '2025-12-05' },
    { id: 'WBS-L4', label: 'WBS L4', basis: 'ED', offset: 30, submitted: '2025-09-29', approved: '2025-10-06' },
  ],
  lookAhead: [
    { cat: 'a', activity: 'Mobilise Phase 2 project team', start: '2026-08-10', finish: '2026-08-24', done: true, early: true },
    { cat: 'b', activity: 'Phase 2 kick-off meeting', start: '2026-08-17', finish: '2026-08-17', done: true, early: true, remarks: 'MoM-P2-01' },
    { cat: 'c', activity: 'EDMS access Phase 2', start: '2026-08-17', finish: '2026-08-31', done: true, early: true },
    { cat: 'd', activity: 'SSHE plan yard PD-05', start: '2026-09-01', finish: '2026-09-30', remarks: 'ExC4-44 before yard work' },
    { cat: 'e', activity: 'Risk workshop Phase 2', start: '2026-09-22', finish: '2026-09-23' },
    { cat: 'f', activity: 'PEP update Phase 2', start: '2026-09-01', finish: '2026-09-09', done: true, early: true },
    { cat: 'g', activity: 'Interface register Phase 2', start: '2026-08-10', finish: '2026-09-09', remarks: 'IF-08, 19, 27 open' },
    { cat: 'h', activity: 'MDDR rev 5', start: '2026-09-14', finish: '2026-10-05' },
    { cat: 'i', activity: 'E/P/S DWTS Phase 2', start: '2026-08-10', finish: '2026-09-09', remarks: 'R0 in review, to 16 Sep' },
    { cat: 'i', activity: 'Full DWTS Phase 2', start: '2026-08-10', finish: '2026-10-09', remarks: 'ExC4-29' },
    { cat: 'j', activity: 'Long-lead POs jackets PD-05..07', start: '2026-09-01', finish: '2026-11-10', remarks: 'KD1 NTP2 + 3 m' },
    { cat: 'h', activity: 'MDDR rev 4', start: '2026-07-01', finish: '2026-07-20', done: true },
    { cat: 'j', activity: 'Jacket PD-05 fabrication start', start: '2026-11-20', finish: '2027-01-15' },
  ],
};
