// Synthetic vessel profile library of row 15 (boards 71-76): stand-in vessels, fields, lines, files and tender only (PLB Kestrel, PLB Heron,
// HLV Albatross, HLV Condor, DSV Petrel, DSV Shearwater; Package 1 = PFBB, Package 3 = PFCC, tender T-07). No real name, no person.
// The numbers are the cards' "Done when" values (docs/plans/xlg-rates.prd.md); PLB Heron numbers are derived (PRD open point).
// The Kestrel daily series was searched so that its statistics give the board numbers under the stated percentile method; it is data,
// not a model. Read by the F140-F143 windows and by test-xlg-rates.mjs.
import { addDays } from './fieldUtil.ts';
import type { ActivityMapRule, RateCurveItem, RateLibrary, SeriesDayRow, VesselProfileVersion } from './rateProfile.ts';
import type { BenchmarkFactor, BenchmarkPair, TenderLesson } from './rateBench.ts';
import type { CloseOutDoc, ImportCheckItem, PdfProbeItem, RateTemplateDef } from './rateImport.ts';

// PLB Kestrel, Package 1: joints per report day, in campaign order; index 0 = start-up, last = laydown, PART = partial days
const KESTREL_LINES = [
  { id: 'PL-18', q: [5, 13, 12, 24, 29, 29, 24, 28, 45, 42, 5, 42, 42, 5, 43, 43, 62], part: [10, 13], gap: 1 },
  { id: 'PL-19', q: [5, 24, 24, 42, 40, 42, 42, 41, 56, 59, 46, 6, 46, 57, 57, 56, 57, 5, 59, 58, 57, 58, 58, 80], part: [11, 17], gap: 2 },
  { id: 'PL-17', q: [5, 42, 44, 57, 61, 58, 57, 45], part: [] as number[], gap: 3 },
  { id: 'PL-16', q: [6, 58, 57, 73, 71, 30, 61, 72, 80, 30, 80, 80], part: [5, 9], gap: 2 },
];
// close-out table 4.2 (per line) and 4.5 (repairs), DPR 10 DOWN-TIME (h by cause per line window)
export const KESTREL_LINE_TABLE = [
  { line: 'PL-18', order: 1, km: 6.07, layDays: 15, joints: 493, prodH: 307, repairs: 14, source: 'close-out tbl 4.2 · row 3' },
  { line: 'PL-19', order: 2, km: 13.23, layDays: 22, joints: 1075, prodH: 517, repairs: 19, source: 'close-out tbl 4.2 · row 4' },
  { line: 'PL-17', order: 3, km: 4.55, layDays: 7, joints: 369, prodH: 158, repairs: 6, source: 'close-out tbl 4.2 · row 5' },
  { line: 'PL-16', order: 4, km: 8.6, layDays: 11, joints: 698, prodH: 273.5, repairs: 8, source: 'close-out tbl 4.2 · row 6' },
];
export const DOWNTIME_CAUSES = ['weather', 'equipment', 'client', 'spread vessel', 'other'];
export const KESTREL_DOWNTIME = [
  { line: 'PL-18', h: [10, 52, 30, 20, 14] }, { line: 'PL-19', h: [14, 70, 38, 26, 18] },
  { line: 'PL-17', h: [4, 22, 10, 9, 6] }, { line: 'PL-16', h: [8, 38, 18, 16, 10] },
];

export function kestrelSeries(): SeriesDayRow[] {
  const out: SeriesDayRow[] = [];
  let day = 0;
  const push = (line: string | null, qty: number, flag: SeriesDayRow['flag'], prodMin: number): void => {
    out.push({ date: addDays('2025-03-01', day) as string, dpr: 'DPR-' + String(day + 1).padStart(3, '0'), line, qty, prodMin, flag, cell: 'Summary!C' + (4 + day) });
    day++;
  };
  for (const l of KESTREL_LINES) {
    for (let g = 0; g < l.gap; g++) push(null, 0, g === 1 ? 'wow' : 'transit', 0);
    const t = KESTREL_LINE_TABLE.find((x) => x.line === l.id)!, tot = l.q.reduce((a, b) => a + b, 0), minTot = Math.round(t.prodH * 60);
    let used = 0;
    l.q.forEach((q, i) => {
      const m = i === l.q.length - 1 ? minTot - used : Math.round(minTot * q / tot);
      used += m;
      push(l.id, q, i === 0 ? 'start-up' : i === l.q.length - 1 ? 'laydown' : l.part.includes(i) ? 'partial' : 'full', m);
    });
  }
  return out;
}

const curve = (id: string, activity: string, basis: string, unit: string, norm: string, n: number | null, p10: number | null, p50: number | null, p90: number | null, cv: number | null, learn: number | null, trace: string): RateCurveItem =>
  ({ id, activity, basis, unit, normalisers: norm, n, p10, p50, p90, cv, learn, trace });
const KESTREL_CURVES: RateCurveItem[] = [
  curve('R-K01', 'Pipelay', 'calendar day', 'jts/day', 'all report days', 69, 0, 42, 68.3, 0.64, null, 'xlsb Summary!C4:C72'),
  curve('R-K02', 'Pipelay', 'calendar day', 'jts/day', 'full days only', 47, 24, 46, 70, 0.33, 1.9, 'DPR series 03.1 · 47 rows'),
  curve('R-K03', 'Pipelay', 'production h', 'jts/prod h', 'per line', 4, 1.61, 2.21, 2.55, 0.17, 1.6, 'DPR prod table · 4 lines'),
  curve('R-K04', 'Pipelay', 'calendar day', 'km/day', 'joint 12.2 m', 69, 0, 0.51, 0.83, 0.64, null, 'from R-K01 × 12.2 m'),
  curve('R-K05', 'Repair', 'calendar day', 'rep/joint', 'AUT, 4 lines', 2635, null, 1.8, null, null, null, 'xlsb REPAIR col · 47 rep'),
  curve('R-K06', 'Start-up', 'window', 'd/line', 'stab-in, 4 lines', 4, 0.4, 0.6, 0.9, 0.31, null, 'PROGRESS STATUS rows'),
  curve('R-K07', 'Laydown', 'window', 'd/line', 'A&R, 4 lines', 4, 0.3, 0.5, 0.8, 0.38, null, 'PROGRESS STATUS rows'),
  curve('R-K08', 'Downtime', 'window', 'h by cause', 'weather 8 %', null, null, 433, null, null, null, 'DPR 10 DOWN-TIME'),
];
const HERON_CURVES: RateCurveItem[] = [
  curve('R-H01', 'Line list', 'calendar day', 'joints', 'joint 12.387 m', 6, null, null, null, null, null, 'line list · Package 3'),
  curve('R-H02', 'Pipelay', 'calendar day', 'jts/day', 'all report days', 157, 0, 44, 66, 0.52, null, 'C2 DPR series · 157 days'),
  curve('R-H03', 'Pipelay', 'production h', 'jts/prod h', 'full days', 131, 1.7, 2.2, 2.6, 0.18, 1.7, 'C2 Pipe Lay Perf · 131 days'),
  curve('R-H04', 'Pipelay', 'calendar day', 'jts/day', 'full days only', 131, 31, 47, 61, 0.24, 1.7, 'C2 Pipe Lay Perf · 131 days'),
  curve('R-H05', 'Repair', 'calendar day', 'rep/joint', 'AUT', 4210, null, 1.4, null, null, null, 'C2 repair log'),
  curve('R-H06', 'Start-up', 'window', 'd/line', 'stab-in', 5, 0.4, 0.5, 0.8, 0.3, null, 'C1 + C2 PROGRESS'),
  curve('R-H07', 'Utilisation', 'production h', 'u', 'production h / 24', 131, 0.71, 0.89, 0.97, 0.12, null, 'C2 Pipe Lay Perf · prod min'),
  curve('R-H08', 'Downtime', 'window', 'h by cause', 'weather 11 %', null, null, 512, null, null, null, 'C2 downtime summary'),
  curve('R-H11', 'Crossing', 'calendar day', 'd/crossing', 'per crossing', 7, 0.6, 0.8, 1.2, 0.27, null, 'C1 + C2 crossing rows'),
];
const ALBATROSS_CURVES: RateCurveItem[] = ['Sea-fastening', 'Set-down', 'Scaffolding', 'Leg welding', 'Riser welding', 'Painting', 'Hook-up total', 'Transit', 'Lift'].map((a, i) =>
  curve('R-A0' + (i + 1), a, 'direct h', 'h/platform', '4 platforms', 4, null, [8.5, 5.5, 10.5, 22, 66.5, 113, 226, 7.5, 3.2][i], null, null, null, 'DOC-CO-01 tbl 6.' + (i + 1)));
const CONDOR_CURVES: RateCurveItem[] = ['Jacket install', 'Topside install', 'Pile driving', 'Grouting', 'Infield transit', 'Mob', 'Riser install', 'Downtime'].map((a, i) =>
  curve('R-C0' + (i + 1), a, 'window', ['h/jacket', 'h/topside', 'h/pile', 'h/pile', 'd/move', 'd', 'h/riser', 'h by cause'][i], 'C1 + C2', [11, 9, 44, 44, 12, 2, 16, 396][i], null, [15.75, 21, 6.2, 3.1, 0.6, 6.69, 9.4, null][i], null, null, null, 'T3 PROGRESS STATUS'));
const PETREL_CURVES: RateCurveItem[] = [
  curve('R-P01', 'Dive', 'window', 'h/dive', 'saturation', 47, 6.1, 8.2, 11.4, 0.27, null, 'C2 PROGRESS STATUS'),
  curve('R-P02', 'Tie-in', 'window', 'h/spool', 'all spools', 32, 9, 14.1, 26.2, 0.41, 1.3, 'C2 PROGRESS STATUS'),
  curve('R-P03', 'Tie-in', 'direct h', 'h/spool', 'all spools, P1', 30, 6.2, 8.68, 13.1, 0.3, null, 'P1 dive logs'),
  curve('R-P04', 'Survey', 'window', 'h/location', 'as-found', 21, 2.1, 3.4, 5.6, 0.33, null, 'C2 PROGRESS STATUS'),
  curve('R-P05', 'Tie-in', 'window', 'h/spool', 'blind flange', 14, 8.5, 12, 16.4, 0.22, null, 'C2 PROGRESS STATUS'),
  curve('R-P06', 'Tie-in', 'window', 'h/spool', 'metrology spool', 9, 18.2, 25.8, 33.5, 0.21, null, 'C2 PROGRESS STATUS'),
  curve('R-P07', 'Downtime', 'window', 'h by cause', 'weather 14 %', null, null, 1451.6, null, null, null, 'C2 events · 1,475'),
];
const ver = (v: number, made: string, from: string, frozenFor: string | null, curves: RateCurveItem[], state?: string): VesselProfileVersion =>
  ({ v, made, from, frozenFor, state: state || (frozenFor ? 'frozen' : 'live'), curves });

export function demoLibrary(): RateLibrary {
  return {
    vessels: [
      { id: 'VSL-PLV-02', name: 'PLB Kestrel', type: 'PLV', project: 'Package 1', field: 'PFBB', spread: 'S1 pipe carrier · S2 AHT',
        capability: 'OD ≤ 36 in · 2 × 60 t · WD 15-80 m', jointM: 12.2, calendar: '24 h · two 12 h shifts', downtime: 'month × cause, 5 causes',
        sources: '3 files · 1,412 rows traced', lines: ['PL-16', 'PL-17', 'PL-18', 'PL-19'], sourceFiles: ['Kestrel close-out book.xlsb', 'DOC-CO-01.docx', 'Kestrel DPR series.xlsx'],
        versions: [ver(1, '2025-11-27', 'DPR to PL-19', null, KESTREL_CURVES.slice(0, 4), 'superseded'), ver(2, '2026-01-20', 'close-out DOC-CO-01', 'T-05', KESTREL_CURVES.slice(0, 7)),
          ver(3, '2026-09-13', 'v2 + partial-day flags', 'T-07', KESTREL_CURVES)] },
      { id: 'VSL-PLV-03', name: 'PLB Heron', type: 'PLV', project: 'Package 3', field: 'PFCC', spread: 'S1 pipe carrier · S2 AHT · S3 tug', capability: 'OD ≤ 24 in · 2 × 50 t · WD 10-70 m',
        jointM: 12.387, calendar: '24 h', downtime: 'month × cause, 5 causes', sources: '386 files · 4,210 rows traced', lines: ['L3-14'], sourceFiles: [],
        versions: [ver(1, '2025-12-15', 'C1 2025 DPRs', null, HERON_CURVES.slice(0, 6), 'superseded'), ver(2, '2026-09-14', 'C1 + C2 DPRs to DPR-157', null, HERON_CURVES)] },
      { id: 'VSL-HLV-01', name: 'HLV Albatross', type: 'HLV', project: 'Package 1', field: 'PFBB', spread: 'S1 AHT', capability: 'crane 2,500 t · DP2', jointM: null, calendar: '24 h',
        downtime: 'month × cause', sources: 'DOC-CO-01 · 9 tables', lines: [], sourceFiles: [], versions: [ver(1, '2026-01-20', 'close-out DOC-CO-01', null, ALBATROSS_CURVES, 'close-out')] },
      { id: 'VSL-HLV-02', name: 'HLV Condor', type: 'HLV', project: 'Package 3', field: 'PFCC', spread: 'S1 AHT · S2 tug', capability: 'crane 1,800 t · DP2', jointM: null, calendar: '24 h',
        downtime: '396 events', sources: '3 files · 506 rows traced', lines: [], sourceFiles: [],
        versions: [ver(1, '2025-12-20', 'C1 PROGRESS STATUS', null, CONDOR_CURVES.slice(0, 5), 'superseded'), ver(2, '2026-09-14', 'C1 + C2 PROGRESS STATUS', null, CONDOR_CURVES)] },
      { id: 'VSL-DSV-01', name: 'DSV Petrel', type: 'DSV', project: 'Package 1 + Package 3', field: 'PFBB, PFCC', spread: 'sat system 12 · 2 ROV', capability: 'sat 12 · 2 work-class ROV · DP2',
        jointM: null, calendar: '24 h · saturation', downtime: 'event log', sources: '37 files · 1,475 events', lines: [], sourceFiles: [],
        versions: [ver(1, '2026-01-20', 'P1 dive logs', null, PETREL_CURVES.slice(0, 3), 'superseded'), ver(2, '2026-09-14', 'P1 + C2 PROGRESS STATUS', null, PETREL_CURVES)] },
      { id: 'VSL-DSV-02', name: 'DSV Shearwater', type: 'DSV', project: 'Package 3', field: 'PFCC', spread: 'sat system 18', capability: 'sat 18 · 1 ROV · DP2', jointM: null,
        calendar: '24 h · saturation', downtime: 'not read yet', sources: '379 PDFs · 378 in the OCR queue', lines: [], sourceFiles: [], versions: [ver(0, '2026-09-14', 'C1 PDFs (OCR queue)', null, [], 'OCR')] },
    ],
  };
}

// taxonomy (board 71): PLV activity types from DPR free text; 6,412 lines of which 38 sit under 0.80
export const PLV_RULES: ActivityMapRule[] = [
  { type: 'Downtime · weather', words: ['wow'], conf: 0.99 },
  { type: 'Pipelay', words: ['pipe', 'laying'], conf: 0.97 },
  { type: 'Transit', words: ['transit'], conf: 0.95 },
  { type: 'Laydown', words: ['lay', 'down'], conf: 0.94 },
  { type: 'Repair', words: ['repair'], conf: 0.93 },
  { type: 'Crossing', words: ['crossing'], conf: 0.91 },
  { type: 'Downtime · equipment', words: ['tensioner'], conf: 0.9 },
  { type: 'Start-up', words: ['stab', 'in'], conf: 0.88 },
  { type: 'Downtime · client', words: ['waiting', 'barge'], conf: 0.86 },
  { type: 'Anchor handling', words: ['anchor'], conf: 0.72 },
];
export function plvDprLines(): string[] {
  const out: string[] = [];
  const kp = (i: number): string => (i % 150 / 10 + 0.1).toFixed(2);
  for (let i = 0; i < 4000; i++) out.push(`Pipe laying in progress KP ${kp(i)}`);
  for (let i = 0; i < 700; i++) out.push(`WOW, Hs ${(2.5 + (i % 8) / 10).toFixed(1)} m, line on hold`);
  for (let i = 0; i < 480; i++) out.push(`Tensioner fault, lay stopped ${i % 6 + 1} h`);
  for (let i = 0; i < 400; i++) out.push(`Transit to ${i % 2 ? 'PL-19' : 'PL-17'} start-up position`);
  for (let i = 0; i < 260; i++) out.push(`Field joint repair, cut out joint ${i + 1}`);
  for (let i = 0; i < 160; i++) out.push(`Waiting on pipe barge ${i % 3 + 1}`);
  for (let i = 0; i < 120; i++) out.push(`Crossing CR-0${i % 4 + 1} rock dump check`);
  for (let i = 0; i < 128; i++) out.push(`Stab-in, first joints over stinger ${i % 4 + 1}`);
  for (let i = 0; i < 126; i++) out.push(`Lay down pipe end, A&R wire on ${i % 4 + 1}`);
  for (let i = 0; i < 20; i++) out.push(`Anchor pattern moved, anchor ${i + 1} re-run`);
  for (let i = 0; i < 18; i++) out.push(`General deck works area ${i + 1}`);
  return out;
}

// board 72: report folder as read (Package 3), Heron C2 files, L3-14 daily rows, checks, OCR queue, close-out tables, remark
export const P3_SOURCES = [
  { source: 'PLB Heron C1 2025', files: 175, kind: 'xlsx', labels: ['DAILY PROGRESS REPORT', '03.1 PIPELAY'], method: 'cell reads', rows: 175, result: '175 days' },
  { source: 'PLB Heron C2 2026', files: 211, kind: 'xlsx', labels: ['Pipe Lay Performance', 'DPR No'], method: 'cell reads', rows: 157, result: '157 days · 54 skipped' },
  { source: 'PLB Heron signed', files: 290, kind: 'pdf', labels: [], method: 'native wins', rows: 0, result: 'not read' },
  { source: 'HLV Condor C1 + C2', files: 2, kind: 'xlsx', labels: ['HLV PROGRESS STATUS'], method: 'cell reads', rows: 110, result: '110 phase windows' },
  { source: 'HLV Condor downtime', files: 1, kind: 'xlsx', labels: ['DOWNTIME SUMMARY', 'Event'], method: 'cell reads', rows: 396, result: '396 events' },
  { source: 'DSV Petrel C2 2026', files: 36, kind: 'xlsx', labels: ['DSV PROGRESS STATUS', 'Dive No'], method: 'cell reads', rows: 21, result: '21 phases · 36 / 47 dives' },
  { source: 'DSV Shearwater C1', files: 379, kind: 'pdf', labels: [], method: 'PDF text + OCR', rows: 1, result: '378 in OCR queue' },
  { source: 'DOC-CO-01 (Package 1)', files: 1, kind: 'docx', labels: [], method: 'table reads', rows: 34, result: '4 lines + 30 lessons' },
];
export const DPR_TEMPLATES: RateTemplateDef[] = [
  { id: 'T1', name: 'Operator B layout · 03.1 pipelay table', marker: '03.1 pipelay' },
  { id: 'T2', name: 'coded data-table twin · Pipe Lay Performance', marker: 'pipe lay performance' },
  { id: 'T3', name: 'PROGRESS STATUS (HLV / DSV)', marker: 'progress status' },
  { id: 'T4', name: 'diving log', marker: 'daily diving log' },
  { id: 'T5', name: 'downtime summary', marker: 'downtime summary' },
];
// 211 files: 157 report days (DPR-001..157), 31 old revisions under old/, 23 duplicates (latest/ copies, Rev.0 next to Rev01, (2) copies)
export function heronC2Files(): Array<{ path: string; time: string }> {
  const out: Array<{ path: string; time: string }> = [];
  for (let d = 1; d <= 157; d++) {
    const n = 'DPR-' + String(d).padStart(3, '0'), dup = d % 7 === 1 && d <= 155, old = d % 5 === 2 && d < 157;
    out.push({ path: `C2 2026/${n} Rev01.xlsx`, time: `2026-${d < 100 ? '05' : '08'}-01T08:10` });
    if (old) out.push({ path: `C2 2026/old/${n} R0.xlsx`, time: '2026-04-30T06:55' });
    if (dup) out.push({ path: `C2 2026/${n} Rev.0.xlsx`, time: '2026-04-30T06:50' });
  }
  return out;
}
export const L314_DAYS = [
  { date: '2026-09-04', dpr: 'DPR-148', qty: 21, prodMin: 640, downMin: 800, cause: 'start-up', flag: 'start-up' },
  { date: '2026-09-05', dpr: 'DPR-149', qty: 47, prodMin: 1290, downMin: 150, cause: 'repair', flag: 'full' },
  { date: '2026-09-06', dpr: 'DPR-150', qty: 57, prodMin: 1350, downMin: 90, cause: '—', flag: 'full' },
  { date: '2026-09-07', dpr: 'DPR-151', qty: 38, prodMin: 1012, downMin: 428, cause: 'weather', flag: 'full' },
  { date: '2026-09-08', dpr: 'DPR-152', qty: 52, prodMin: 1265, downMin: 175, cause: 'tensioner', flag: 'full' },
  { date: '2026-09-09', dpr: 'DPR-153', qty: 12, prodMin: 325, downMin: 1115, cause: 'weather', flag: 'partial', remark: true },
  { date: '2026-09-10', dpr: 'DPR-154', qty: 0, prodMin: 0, downMin: 1440, cause: 'weather', flag: 'wow' },
  { date: '2026-09-11', dpr: 'DPR-155', qty: 54, prodMin: 1290, downMin: 150, cause: 'repair', flag: 'full' },
  { date: '2026-09-12', dpr: 'DPR-156', qty: 63, prodMin: 1335, downMin: 105, cause: '—', flag: 'full' },
  { date: '2026-09-13', dpr: 'DPR-157', qty: 68, prodMin: 1380, downMin: 60, cause: '—', flag: 'full', dprKm: 5.12 },
].map((d, i) => ({ ...d, line: 'L3-14', cell: 'T2 · Pipe Lay Perf!F' + (11 + i) }));
export const IMPORT_CHECKS: ImportCheckItem[] = [
  { id: 'D-01', sev: 'high', vessel: 'HLV Albatross', item: 'WP-18 riser welding + painting dated Nov-2026', action: 'year typo → 2025', curves: ['R-A05', 'R-A06'] },
  { id: 'D-02', sev: 'high', vessel: 'HLV Albatross', item: 'WP-19 painting 228 h / riser 163 h, swapped in DOC-CO-01', action: 'hold · ask site', curves: ['R-A05', 'R-A06'] },
  { id: 'D-03', sev: 'medium', vessel: 'DSV Petrel', item: 'spools 32 close-out / 41 dashboard / 44 keys', action: 'key = loc + WH + spool', curves: [] },
  { id: 'D-04', sev: 'medium', vessel: 'PLB Kestrel', item: 'PL-19 joints 1,075 (close-out) vs 1,067 (xlsb)', action: 'close-out wins', curves: [] },
  { id: 'D-05', sev: 'medium', vessel: 'HLV Condor', item: 'infield transit max 6.69 d is the mob "Sailing"', action: 'reclass to Mob', curves: [] },
  { id: 'D-06', sev: 'medium', vessel: 'PLB Heron', item: 'DPR km is the KP, not joints × 12.387 m', action: 'km from joints', curves: [] },
  { id: 'D-07', sev: 'low', vessel: 'PLB Kestrel', item: 'PL-16 u 1.04: lay days rounded to whole days', action: 'store minutes', curves: [] },
  { id: 'D-08', sev: 'low', vessel: 'DSV Petrel', item: 'C2 downtime accumulative reads 0 in DPR-043', action: 'use daily DPRs', curves: [] },
  { id: 'D-09', sev: 'low', vessel: 'PLB Heron', item: '"Previous" rolled from the wrong column, DPR-112', action: 're-total from daily', curves: [] },
];
export function shearwaterPdfs(): PdfProbeItem[] {
  return Array.from({ length: 379 }, (_, i) => ({ name: `DSV Shearwater C1 DPR-${String(i + 1).padStart(3, '0')}.pdf`, textPages: i === 0 ? 2 : 0, pages: 2 }));
}
export const DOC_CO_01: CloseOutDoc = {
  file: 'DOC-CO-01.docx',
  tables: [
    { id: '4.2', title: 'pipelay per line', header: ['Line', 'km', 'Lay days', 'Joints', 'Prod h'],
      rows: KESTREL_LINE_TABLE.map((l) => [l.line, String(l.km), String(l.layDays), String(l.joints), String(l.prodH)]) },
    { id: '4.5', title: 'repairs per line', header: ['Line', 'Joints', 'Repairs'], rows: KESTREL_LINE_TABLE.map((l) => [l.line, String(l.joints), String(l.repairs)]) },
    { id: '9.1', title: 'lessons learnt', header: ['Went well', 'Went badly', 'Do next time'],
      rows: Array.from({ length: 10 }, (_, i) => [`Lesson W${i + 1}`, `Lesson B${i + 1}`, `Lesson N${i + 1}`]) },
  ],
};
export const REMARK_DPR153 = { cell: 'K16', dpr: 'DPR-153', date: '2026-09-09', text: 'Partial day: lay stopped 11:25 at Hs 2.6 m, line on hold over the stinger. Flag keeps the day out of the P50.', author: 'Planner P3', at: '2026-09-10 07:12' };
export const IMPORT_LOG_DROPPED = { pob: 2940, divers: 0, signature: 303, email: 41 };

// board 73: DSV Petrel events (histogram, Pareto) and the HLV Albatross matrix
export const EVENT_BINS = [30, 60, 120, 240, 480]; // upper bounds in minutes: <= 0.5 h, 0.5-1, 1-2, 2-4, 4-8, > 8 h
const MID = [15, 45, 90, 180, 360, 600];
const PETREL_ROWS = [
  { cat: 'Spool', kind: 'support', min: 26952, n: [0, 20, 60, 70, 20, 4] },
  { cat: 'FCG', kind: 'support', min: 23064, n: [0, 10, 60, 60, 18, 3] },
  { cat: 'Metrology', kind: 'support', min: 12720, n: [0, 0, 20, 30, 10, 2] },
  { cat: 'Survey', kind: 'support', min: 9060, n: [10, 20, 30, 20, 2, 0] },
  { cat: 'Other', kind: 'support', min: 8580, n: [30, 30, 30, 15, 2, 1] },
  { cat: 'Vessel', kind: 'support', min: 4080, n: [20, 10, 10, 8, 1, 0] },
  { cat: 'Standby', kind: 'support', min: 2640, n: [40, 20, 5, 4, 0, 0] },
  { cat: 'Tie-in work', kind: 'direct', min: null as number | null, n: [431, 203, 140, 0, 4, 2] },
];
export function petrelEvents(): Array<{ cat: string; kind: string; min: number }> {
  const out: Array<{ cat: string; kind: string; min: number }> = [];
  for (const r of PETREL_ROWS) {
    const ev: Array<{ b: number; min: number }> = [];
    r.n.forEach((k, b) => { for (let i = 0; i < k; i++) ev.push({ b, min: MID[b] }); });
    let rest = r.min == null ? 0 : r.min - ev.reduce((s, e) => s + e.min, 0);
    for (const e of ev) {
      if (!rest) break;
      const lo = (b: number): number => (b === 0 ? 1 : EVENT_BINS[b - 1] + 1), hi = (b: number): number => (b === 5 ? 1440 : EVENT_BINS[b]);
      const step = rest > 0 ? Math.min(rest, hi(e.b) - e.min) : Math.max(rest, lo(e.b) - e.min);
      e.min += step; rest -= step;
    }
    ev.forEach((e) => out.push({ cat: r.cat, kind: r.kind, min: e.min }));
  }
  return out;
}
export const ALBATROSS_MATRIX = {
  locations: ['WP-16', 'WP-17', 'WP-18', 'WP-19'], basis: 'direct h',
  rows: [
    { activity: 'Sea-fastening', h: [9, 8, 7, 10] }, { activity: 'Set-down', h: [6, 5, 4, 7] }, { activity: 'Scaffolding', h: [14, 12, 9, 6] },
    { activity: 'Leg welding', h: [26, 32, 18, 15] }, { activity: 'Riser welding', h: [61, 18, 72, 163] }, { activity: 'Painting', h: [98, 67, 128, 228] },
  ],
  held: [{ activity: 'Riser welding', location: 'WP-19', check: 'D-02' }, { activity: 'Painting', location: 'WP-19', check: 'D-02' }],
};

// boards 74 and 75: PLB Heron on L3-14 (derived profile numbers, PRD open point)
export const HERON = { name: 'PLB Heron', profile: 'PLB Heron v2', jointM: 12.387, u: 0.89, uWeatherFree: 0.94, perProdH: 2.2, p10: 31, p50: 47, p90: 61, learn: 1.7, days: 131 };
export const L314 = { line: 'L3-14', from: 'PC-32', to: 'PC-33', km: 14.6, odIn: 18, joints: 1179, crossings: [{ id: 'CR-01', kp: 4.2 }, { id: 'CR-02', kp: 9.7 }] };
export const R14 = { rate: 56, durationD: 21, planStart: '2026-09-04', milestone: { id: 'HO-PC33', r14: '2027-03-26', required: '2027-03-22', start: '2025-08-08' } };
export const P3_TEMPLATE = {
  codePrefix: 'F2-PL14-',
  steps: [
    { kind: 'fixed', name: 'Start-up and initiation', days: 0.5, logic: 'start', code: '10', source: 'template fixed' },
    { kind: 'lay', name: 'Lay {line}', logic: 'FS', code: '20', source: 'row 7' },
    { kind: 'crossing', name: 'Crossing {id} · KP {kp}', days: 0.8, logic: 'FS', code: '30', source: 'crossing rate R-H11' },
    { kind: 'fixed', name: 'Laydown at {to}', days: 0.5, logic: 'FS', code: '50', source: 'template fixed' },
  ],
};
export const WEEK37_DSV = { vessel: 'DSV Petrel C2 · tie-ins', week: '3 spools', rate: 14.1, p50: 12, basis: 'window', note: 'metrology spool PC-29' };
export const RISK_MODEL_ROW13 = 'P50 30 Mar · P80 09 Apr · P90 15 Apr 2027 · P(22 Mar) 21 %';

// board 76: weather-adjusted month table (production h per calendar day, Package 3 report days, derived), pairs, tender T-07, lessons
export const PROD_H_BY_MONTH: Record<string, number> = { Jan: 20.2, Feb: 21.1, Mar: 22.1, Apr: 22.57, May: 21.8, Jun: 20.4, Jul: 19.6, Aug: 20.3, Sep: 21.43, Oct: 21.9, Nov: 18.7, Dec: 18.1 };
export const FACTORS: BenchmarkFactor[] = [{ from: 'direct h', to: 'window', activity: 'Tie-in', factor: 1.4, status: 'inferred', source: 'C2 window vs P1 direct' }];
export const BENCH_PAIRS: BenchmarkPair[] = [
  { a: { name: 'PLB Kestrel', activity: 'Pipelay', value: 42, basis: 'calendar day', unit: 'jts/day' }, b: { name: 'PLB Heron', activity: 'Pipelay', value: 47, basis: 'calendar day', unit: 'jts/day' } },
  { a: { name: 'PLB Kestrel', activity: 'Pipelay', value: 2.1, basis: 'production h', unit: 'jts/prod h' }, b: { name: 'PLB Heron', activity: 'Pipelay', value: 2.2, basis: 'production h', unit: 'jts/prod h' } },
  { a: { name: 'DSV Petrel P1', activity: 'Tie-in', value: 8.68, basis: 'direct h', unit: 'h/spool' }, b: { name: 'DSV Petrel C2', activity: 'Tie-in', value: 12, basis: 'window', unit: 'h/spool' } },
  { a: { name: 'HLV Albatross', activity: 'Hook-up', value: 1023, basis: 'direct h', unit: 'h' }, b: { name: 'HLV Condor', activity: 'Install', value: 15.75, basis: 'window', unit: 'h/jacket' } },
];
export const TENDER_T07 = {
  id: 'T-07', field: 'PFDD', profile: 'PLB Kestrel v3', frozen: '2026-09-13', jointM: 12.2, perProdH: 2.1, learn: 1.9, firstN: 3, startEndD: 1, dayRateK: 165, p50: 42,
  lines: [{ id: 'PL-D1', km: 26.1, month: 'Mar' }, { id: 'PL-D2', km: 9.4, month: 'Apr' }, { id: 'PL-D3', km: 4.2, month: 'May' }],
};
export const LESSONS: TenderLesson[] = [
  { id: 'LL-04', text: 'Anchor pattern pre-laid at crossings', rate: 'crossing days', evidence: '0.8 → 0.5 d per crossing', state: 'applied', from: 0.8, to: 0.5 },
  { id: 'LL-07', text: 'Second AUT crawler on the firing line', rate: 'repair rate', evidence: '2.8 → 1.1 % repairs', state: 'in the rate' },
  { id: 'LL-12', text: 'Tensioner spares kept on board', rate: 'equipment downtime', evidence: '61 of 182 h tensioner', state: 'not applied' },
  { id: 'LL-15', text: 'Pipe barge every 3 days, not 4', rate: 'client downtime', evidence: '96 h client, 22 h pipe', state: 'not applied' },
];
