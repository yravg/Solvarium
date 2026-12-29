// The synthetic HLV book of canvas row 8 (boards 36-40): HLV Aurora, Package 1 (field PFBB, platforms PB-02..05), cut-off 01 Feb 2026 06:00,
// DPR-111. Every number of the boards comes out of the cores on this data (test-xlg-hlv.mjs). Synthetic names only; dates in minutes.
import { toMin, DAY } from './fieldTime.ts';
import type { LiftInput, PileInput } from './hlvLifts.ts';
import type { LegacyCell, LegacyRow } from './hlvHookup.ts';
import type { BargeInput, DivingMatrix, FuelLeg, SimopsShift, SimopsTask, VesselBooking } from './hlvSimops.ts';

const m = toMin, d = (s: string): number => toMin(s) / DAY;
export const CUTOFF = m('2026-02-01 06:00');

// Board 36 rows: [id, text, plan start, plan h, actual start | null, actual h | null, forecast start | null, forecast h | null, party]
const BOARD: Array<[string, string, string, number, string | null, number | null, string | null, number | null, string?]> = [
  ['P5-HUC', 'PB-05 · Hook-up and completion', '2026-01-29 06:00', 72, null, null, '2026-01-29 06:00', 96],
  ['P5-HUC-STR', 'Stairways and gratings 通道与平台', '2026-01-30 06:00', 24, '2026-01-30 06:00', 24, '2026-01-31 06:00', 6],
  ['P5-HUC-RSR', 'Export riser joints 1-3 外输立管接头 1-3', '2026-01-30 06:00', 36, '2026-01-30 06:00', 48, '2026-02-01 06:00', 18],
  ['P5-HUC-DECK', 'Upper deck hook-up 上层平台连接', '2026-01-30 12:00', 30, '2026-01-30 12:00', 42, '2026-02-01 06:00', 6],
  ['P5-HUC-PNT', 'Painting coats and touch-up 表面处理与修补', '2026-01-31 06:00', 30, '2026-01-31 06:00', 24, '2026-02-01 06:00', 24],
  ['P5-HUC-SCF', 'Dismantle scaffolding 拆除脚手架', '2026-02-01 18:00', 12, null, null, '2026-02-02 18:00', 12],
  ['P5-INT-DSV', 'Groutline cutting dives (DSV Petrel) 管线拆除作业', '2026-01-30 18:00', 24, '2026-01-30 18:00', 26, null, null, 'DSV Petrel'],
  ['P5-SRV-ROV', 'ROV survey: anodes, riser clamp, debris ROV 调查', '2026-02-02 06:00', 12, null, null, '2026-02-03 06:00', 12],
  ['P5-ANC-REC', 'Weigh anchors 1-8 收回定位', '2026-02-02 18:00', 12, null, null, '2026-02-03 18:00', 12],
  ['AUR-CLOSE', 'Campaign close-out', '2026-02-03 06:00', 54, null, null, '2026-02-04 06:00', 78],
  ['AUR-HOV', 'Handover walkdown PB-05 (milestone) 移交检查', '2026-02-03 06:00', 0, null, null, '2026-02-04 12:00', 0],
  ['AUR-RIGDN', 'Rig-down, crane sea-fastened 拆除索具', '2026-02-03 06:00', 12, null, null, '2026-02-04 06:00', 12],
  ['AUR-CREW', 'Crew demob, ~70 pax by crew boat CR-1 人员离开', '2026-02-03 18:00', 6, null, null, '2026-02-04 18:00', 6],
  ['AUR-DEMOB', 'Transit to home port, 1,620 nm at 9.0 kn 返回基地', '2026-02-04 12:00', 180, null, null, '2026-02-05 12:00', 180],
];

export interface HlvLegacyRow {
  row: number;
  id?: string;
  text: string;
  kind: string;
  start?: number;
  finish?: number;
  dur?: string;
  pred?: string;
  party?: string;
}

/** The legacy 260201 book as rows of the old Plan / Actual / Forecast layout */
export function legacyRows(): HlvLegacyRow[] {
  const rows: HlvLegacyRow[] = []; let row = 5, prevPlan: number | null = null;
  const push = (r: Omit<HlvLegacyRow, 'row'>): number => { rows.push({ row: ++row, ...r }); return row; };
  const act = (id: string, text: string, ps: number, ph: number, as: number | null, ah: number | null, fs: number | null, fh: number | null, party?: string): void => {
    const p = push({ id, text, kind: 'Plan', start: ps, finish: ps + ph * 60, dur: `=${ph}/24`, pred: prevPlan ? `=Q${prevPlan}` : '', party });
    prevPlan = p;
    if (as != null && ah != null) push({ id: text === 'Move-out' ? '' : id, text, kind: 'Actual', start: as, finish: as + ah * 60, dur: `=${ah}/24` });
    if (fs != null && fh != null) push({ id, text, kind: 'Forecast', start: fs, finish: fs + fh * 60, dur: `=${fh}/24` });
  };
  push({ kind: '', text: 'Narrative 01 Feb: T-05 hook-up continues, riser joint 3 NDT carried to DPR-112.' });
  const t0 = m('2025-10-13 06:00'), plats = ['PB-02', 'PB-03', 'PB-04', 'PB-05'];
  for (let i = 0; i < 270; i++) {
    const s = t0 + i * 9 * 60, mov = i % 45 === 44, p = plats[Math.floor(i / 68)] || 'PB-05';
    act(mov ? 'MOV-' + (Math.floor(i / 45) + 1) : 'G-' + String(i + 1).padStart(4, '0'), mov ? 'Move-out' : `${p} step ${i % 68 + 1}`, s, 9, s, 9, null, null);
  }
  for (const [id, text, ps, ph, as, ah, fs, fh, party] of BOARD) act(id, text, m(ps), ph, as ? m(as) : null, ah, fs ? m(fs) : null, fh, party);
  const w0 = m('2026-01-30 06:00');
  for (let i = 0; i < 38; i++) { const s = w0 + (i % 8) * 6 * 60; act('W-' + String(i + 1).padStart(3, '0'), `PB-05 work pack ${i + 1}`, s, 6, s, 6, null, null); }
  for (let i = 0; i < 30; i++) { const s = m('2026-02-01 06:00') + (i % 12) * 12 * 60; act('O-' + String(i + 1).padStart(3, '0'), `PB-05 open item ${i + 1}`, s, 6, null, null, i < 16 ? s + 6 * 60 : null, 6); }
  for (let i = 0; i < 18; i++) { const s = t0 + i * DAY; push({ id: 'LOG-' + String(i + 1).padStart(2, '0'), text: 'Crew change by crew boat', kind: 'Actual', start: s, finish: s + 120, dur: '=2/24' }); }
  for (let i = 0; i < 18; i++) { const s = m('2026-02-02 06:00') + i * 6 * 60; push({ id: 'NEW-' + String(i + 1).padStart(2, '0'), text: `Punch item PB-05 ${i + 1}`, kind: 'Forecast', start: s, finish: s + 4 * 60, dur: '=4/24' }); }
  return rows;
}

// Legacy midnight files of the campaign's last 8 report days and the night Logbook rows that cover their 00:00-06:00 gap (2 not reported)
export const LEGACY_FILES = ['260125', '260126', '260127', '260128', '260129', '260130', '260131', '260201'].map((k) => ({ name: `P1-HLV_Aurora_2WLA_${k}_R0.xlsx`, dataEnd: m(`20${k.slice(0, 2)}-${k.slice(2, 4)}-${k.slice(4, 6)} 00:00`) }));
export const NIGHT_LOG = LEGACY_FILES.filter((_, i) => i !== 1 && i !== 4).map((f) => ({ start: f.dataEnd, end: f.dataEnd + 360 }));

// Board 37: [id, item, dry, rig, daf, cont, hook, radius m, cap, limits, coa, status, done, bar, signOff?]
const LIFTS: Array<[string, string, number, number, number, number, string, number, number, string, string, string, string | null, string, string?]> = [
  ['JKT-UPN', 'Jacket upend', 1310, 48, 1.1, 0.05, 'Main', 36, 1700, '1.5/20', 'P5-019', 'Set', '2026-01-22 14:10', 'P5-JKT-UPN', 'ENG-114'],
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((k): [string, string, number, number, number, number, string, number, number, string, string, string, string | null, string] => [`PIL-P${k}`, `Pile P${k} stab (${['A1', 'A1', 'A2', 'A2', 'B1', 'B1', 'B2', 'B2'][k - 1]})`, k > 4 ? 196 : 188, 9, 1.15, 0.03, 'Aux', 46, 410, '1.5/20', 'P5-021', 'Closed',
    ['2026-01-23 02:40', '2026-01-23 16:15', '2026-01-24 06:30', '2026-01-24 20:05', '2026-01-25 09:50', '2026-01-25 23:20', '2026-01-26 12:35', '2026-01-27 01:10'][k - 1], `P5-PIL-P${k}`]),
  ['HMR-08', 'Hammer H-1200', 152, 6, 1.1, 0, 'Aux', 44, 430, '1.5/20', 'P5-021', 'Closed', '2026-01-27 01:40', 'P5-HMR'],
  ['BLD', 'Boatlanding', 64, 4, 1.1, 0.05, 'Aux', 52, 360, '2.0/25', 'P5-024', 'Set', '2026-01-27 11:30', 'P5-BLD'],
  ['TS-T05', 'Topside T-05', 1840, 62, 1.1, 0.05, 'Main', 32, 2600, '1.5/20', 'P5-027', 'Set', '2026-01-29 16:45', 'P5-TS-LIFT'],
  ['STR-09', 'Stairway No. 9', 6.2, 0.8, 1.3, 0.05, 'Whip', 40, 60, '2.0/25', 'memo', 'Closed', '2026-01-31 09:20', 'P5-STR-09'],
  ['GRT-03', 'Grating panels', 2.4, 0.4, 1.3, 0.05, 'Whip', 42, 58, '2.0/25', 'memo', 'Closed', '2026-01-31 14:05', 'P5-GRT-03'],
  ['HCV-01', 'Hatch covers', 1.8, 0.3, 1.3, 0.05, 'Whip', 38, 62, '2.0/25', 'memo', 'Closed', '2026-01-31 22:40', 'P5-HCV-01'],
  ['RGD-07', 'Riser guard', 8.6, 0.9, 1.3, 0.05, 'Whip', 38, 62, '2.0/25', 'P5-031', 'Ready', null, 'P5-RGD-07'],
  ['SCF-09', 'Scaffolding off', 3.6, 0.4, 1.3, 0.05, 'Whip', 40, 60, '2.0/25', 'none', 'Ready', null, 'P5-HUC-SCF'],
];
export const lifts = (): Array<LiftInput & { hook: string; limits: string }> =>
  LIFTS.map(([id, item, dry, rig, daf, cont, hook, radius, cap, limits, coa, status, , bar, signOff]) => ({ id, item, dry, rig, daf, cont, hook, radius, cap, limits, coa, status, bar, signOff: signOff || null }));
export const liftBars = (): Record<string, { actualFinish: number }> =>
  Object.fromEntries(LIFTS.filter((l) => l[12]).map((l) => [l[13], { actualFinish: m(l[12]!) }]));

// Board 37 Pile Log: PB-05 in full, PB-02..04 driven earlier; 32 piles, 467.2 h driving (14.6 h per pile)
const P5: Array<[string, string, number, number, number]> = [['P1', 'A1', 102.4, 4310, 38], ['P2', 'A1', 102.1, 4180, 41], ['P3', 'A2', 102.6, 4520, 36], ['P4', 'A2', 102.2, 4260, 44], ['P5', 'B1', 102.3, 4390, 40], ['P6', 'B1', 97.4, 3960, 250], ['P7', 'B2', 102, 4140, 39], ['P8', 'B2', 102.5, 4470, 37]];
export function piles(): Array<PileInput & { platform: string; target: number; blows: number; last: number; restrike: string | null; grouted: boolean }> {
  const out: Array<PileInput & { platform: string; target: number; blows: number; last: number; restrike: string | null; grouted: boolean }> =
    P5.map(([pile, leg, pen, blows, last], i) => ({ platform: 'PB-05', pile, leg, target: 102, pen, blows, last, refusal: last >= 250, restrike: last >= 250 ? '26 Jan set 4 mm' : null, signOff: last >= 250 ? 'ENG-117' : null, grouted: true, hours: [15.2, 14.8, 15, 14.4, 14.6, 13.6, 14.4, 14.8][i] }));
  for (const [k, p] of ['PB-02', 'PB-03', 'PB-04'].entries()) for (let j = 1; j <= 8; j++) out.push({ platform: p, pile: 'P' + j, leg: ['A1', 'A1', 'A2', 'A2', 'B1', 'B1', 'B2', 'B2'][j - 1], target: 96 + 2 * k, pen: 96.2 + 2 * k, blows: 3900 + 40 * j, last: 35, refusal: false, restrike: null, signOff: null, grouted: true, hours: 14.6 });
  return out;
}

// Board 38: the legacy "Remaining Hook-up Works" sheet, Rev.1 (rows 8-27 items, 30-35 coats).
const X = (s: string, f?: string | null, red?: boolean): LegacyCell => ({ v: d(`2026-${s}`), checked: true, f: f || undefined, red: !!red });
const O = (s: string, f?: string | null, red?: boolean): LegacyCell => ({ v: d(`2026-${s}`), checked: false, f: f || undefined, red: !!red });
const ITEMS: Array<[number, string, string, Record<string, LegacyCell>]> = [
  [1, 'Grating, intermediate platform 中间平台面板', 'P5-HUC-STR', { C: X('01-27'), D: X('01-28'), E: X('01-28'), G: X('01-30') }],
  [2, 'Stairway No. 9 handrail 9号通道边框', 'P5-HUC-STR', { C: X('01-29'), D: X('01-30'), E: X('01-30'), G: O('02-02', '=E9+3') }],
  [3, 'Stairway No. 8 half pipe 8号通道半管', 'P5-HUC-STR', { C: X('01-28'), D: X('01-29'), E: X('01-29'), F: X('01-30'), G: O('02-01', '=F10+2') }],
  [4, 'Stairway No. 8 handrail top 8号通道边框上段', 'P5-HUC-STR', { C: X('01-29'), D: X('01-30'), E: X('01-31'), G: O('02-02') }],
  [5, 'Stairway No. 8 grating top 8号通道面板上段', 'P5-HUC-STR', { C: X('01-30'), E: X('01-30'), H: X('01-31') }],
  [6, 'Stairway No. 8 joints 1 & 2 bottom 8号通道底部接头', 'P5-HUC-STR', { C: X('01-30'), D: X('01-31'), E: X('01-31'), F: O('01-31', null, true), G: O('02-02', '=F13+2') }],
  [7, 'Bolt tightening, pipe drain 排放管紧固', 'P5-HUC-DECK', { E: X('01-29'), H: X('01-29') }],
  [8, 'Export riser joint 1 外输立管接头 1', 'P5-HUC-RSR', { C: X('01-28'), D: X('01-29'), E: X('01-30'), F: X('01-31'), G: O('02-01') }],
  [9, 'Export riser joint 2 外输立管接头 2', 'P5-HUC-RSR', { C: X('01-28'), D: X('01-30'), E: X('01-30'), F: X('01-31'), G: O('02-01') }],
  [10, 'Export riser joint 3 外输立管接头 3', 'P5-HUC-RSR', { C: X('01-29'), D: X('01-30'), E: X('01-31'), F: O('01-31'), G: O('02-02', '=F17+2') }],
  [11, 'Upper deck hook-up 上层平台连接', 'P5-HUC-DECK', { C: X('01-27'), D: X('01-29'), E: X('01-30'), F: X('01-31'), G: O('02-02'), H: O('02-02') }],
  [12, 'Vertical ladders 上下通道', 'P5-HUC-STR', { C: X('01-30'), D: X('01-31'), E: O('02-01'), G: O('02-02') }],
  [13, 'Grating on jacket top 导管架顶部面板', 'P5-HUC-STR', { C: X('01-29'), E: X('01-30'), H: X('01-30') }],
  [14, 'Install signboard 安装标识牌', 'P5-HUC-DECK', { H: O('02-02') }],
  [15, 'Install life buoy 安装安全设备', 'P5-HUC-DECK', { H: X('01-31') }],
  [16, 'Hatch cover & silicone 盖板与密封', 'P5-HUC-DECK', { C: X('01-30'), H: O('02-01') }],
  [17, 'Wire swing rope rectification 线路整改', 'P5-HUC-DECK', { H: O('01-31', null, true) }],
  [18, 'Dismantle scaffolding & touch-up 拆除脚手架与修补', 'P5-HUC-SCF', { G: O('02-03'), H: O('02-03') }],
  [19, 'Handrail touch-up paint, overall area 边框修补 全区域', 'P5-HUC-PNT', { G: O('02-03') }],
  [20, 'Deck washdown, upper / mezzanine / lower 平台清理', 'P5-HUC-PNT', { H: O('02-03') }],
];
const COAT_ROWS: Array<[string, string, Record<string, LegacyCell>]> = [
  ['C1', 'Deck leg columns A1 / B1 / A2 / B2', { C: X('01-29'), D: X('01-30'), E: X('01-31'), F: O('02-01'), G: O('02-03') }],
  ['C2', 'Hatch covers A1 .. B2', { C: X('01-30'), D: X('01-31'), E: O('02-01'), F: O('02-02') }],
  ['C3', 'Groutline supports A1 .. B2', { C: X('01-29'), D: X('01-30'), E: O('01-31'), F: O('02-01') }],
  ['C4', 'Export riser joints 1-3', { C: O('02-01', '=F17+1'), D: O('02-01'), E: O('02-02'), F: O('02-02') }],
  ['C5', 'Handrails, overall', { F: O('02-03') }],
  ['C6', 'Jacket top and sump deck', { G: O('02-03') }],
];
export const remainingWorks = (): { rows: LegacyRow[]; coatRows: LegacyRow[] } => ({
  rows: ITEMS.map(([no, text, bar, cells], i) => ({ row: 8 + i, no, text, bar, cells })),
  coatRows: COAT_ROWS.map(([no, text, cells], i) => ({ row: 30 + i, no, text, bar: 'P5-HUC-PNT', cells })),
});

// Board 39
export const DEPTHS = ['0 m', '-2 m', '-4 m', '-6 m', '-8 m', '-10 m', '-12 m', '-14 m', '-16 m', 'Horiz.'];
const rep = (a: string, n: number): string[] => Array(n).fill(a);
export const matrix = (): DivingMatrix => ({ depths: DEPTHS, legs: [
  { leg: 'A1', cells: [...rep('S1', 5), ...rep('S2', 4), 'S1'] }, { leg: 'B2', cells: [...rep('S1', 4), ...rep('S2', 5), 'S2'] },
  { leg: 'A2', cells: [...rep('S3', 7), ...rep('S4', 2), 'S3'] }, { leg: 'B1', cells: [...rep('S3', 2), ...rep('S4', 7), 'S4'] },
] });
export const shifts = (): SimopsShift[] => ['2026-01-30 18:00', '2026-01-31 06:00', '2026-01-31 18:00', '2026-02-01 06:00'].map((s, i) => ({ id: 'S' + (i + 1), start: m(s), aH: 7, bH: 5, lars: 1.5, bottom: 4, recover: 1.5 }));
export const tasks = (): Array<SimopsTask & { text: string; party: string; cond: string; status: string }> => (
  [
    ['P5-Jkt-01', 'Remove upending rigging platform', 'Deck crew', 6, 'Before', 'Main', 'Done', '2026-01-23 08:00'],
    ['P5-Jkt-02', 'Flooding valve hoses', 'Subcon E', 4, 'Before', 'Meanwhile', 'Done', '2026-01-23 14:00'],
    ['P5-Jkt-03', 'Cut groutline supports above water', 'Subcon E', 5, 'During', 'Meanwhile', 'Done', '2026-01-26 10:00'],
    ['P5-Jkt-05', 'Install boatlanding', 'Deck crew', 6, 'After', 'Main', 'Done', '2026-01-27 06:00'],
    ['P5-Jkt-06', 'Remove mudmat stoppers', 'Diving team', 3, 'After', '--', 'Done', '2026-01-30 18:00'],
    ['P5-Jkt-04', 'Recover pile guides', 'Deck crew', 8, 'After', 'Main', 'Done', '2026-01-30 20:00'],
    ['P5-Jkt-08', 'Touch-up cut areas', 'Subcon E', 6, 'After', 'Meanwhile', 'Open', '2026-01-31 20:00'],
    ['P5-Jkt-07', 'Riser guard', 'Deck crew', 4, 'After', 'Main', 'Ready', '2026-02-01 13:00'],
    ['P5-Jkt-09', 'Lift scaffolding off jacket top', 'Deck crew', 6, 'After', 'Main', 'Planned', '2026-02-03 06:00'],
  ] as Array<[string, string, string, number, string, string, string, string]>
).map(([id, text, party, h, cond, cls, status, start]) => ({ id, text, party, h, cond, cls, status, start: m(start) }));
export const barges = (): Array<BargeInput & { cargo: string }> => (
  [
    ['LB-1', 'launch', 'Jacket PB-05', 48, 48, true, '2026-01-21 12:00'], ['PX-1', 'pile', 'Piles P1-P8', 32, 32, true, '2026-01-26 18:30'],
    ['TB-1', 'topside', 'T-05', 36, 36, true, '2026-01-29 21:00'], ['CB-1', 'cargo', 'Boatlanding, spools, stairways', 22, 18, false, null],
    ['CB-2', 'cargo', 'Back-load', 12, 0, false, '2026-02-04 06:00'], ['CB-3', 'cargo', 'Spare deck space', 0, 0, false, '2026-01-27 12:00'], ['DB-1', 'dumb', 'Pile guides', 6, 0, false, null],
  ] as Array<[string, string, string, number, number, boolean, string | null]>
).map(([id, kind, cargo, sfTotal, sfCut, released, lastUse]) => ({ id, kind, cargo, sfTotal, sfCut, released, lastUse: lastUse ? m(lastUse) : null }));
export const CAMPAIGN_END = m('2026-02-05 12:00');
export const bookings = (): VesselBooking[] => [
  { vessel: 'HLV Aurora', project: 'Package 1', start: m('2025-10-13 06:00'), end: CAMPAIGN_END },
  { vessel: 'HLV Aurora', project: 'Package 3', start: m('2026-02-02 06:00'), end: m('2026-03-20 06:00') },
  { vessel: 'HLV Condor', project: 'Package 3', start: m('2026-01-10 06:00'), end: m('2026-02-28 06:00') },
];
export const fuel = (): { capacity: number; rob: number; rates: Record<string, number>; legs: FuelLeg[] } => ({ capacity: 2000, rob: 700, rates: { transit: 38, dp: 22, anchored: 8 }, legs: [{ mode: 'anchored', start: CUTOFF, hours: 102 }, { mode: 'transit', start: CAMPAIGN_END, hours: 180 }] });

// Board 40: Logbook time rows from mobilisation (13 Oct 06:00) to the cut-off, 2,664 h; the last report day as on the board
export function timeRows(): Array<{ cls: string; start: number; end: number }> {
  const total: Record<string, number> = { Productive: 1692.5, 'Standby Operator': 140.5, 'Standby Contractor': 64, WOW: 389, Equipment: 98 }, rows: Array<{ cls: string; start: number; end: number }> = [];
  let t = m('2025-10-13 06:00');
  const add = (cls: string, h: number): void => { const e = t + Math.round(h * 60); rows.push({ cls, start: t, end: e }); t = e; };
  add('Mob / Demob', 88); add('Transit', 168);
  const parts = 20, cls = Object.keys(total);
  for (let k = 0; k < parts; k++) for (const c of cls) { const u = Math.round(total[c] * 2), a = Math.floor(u * k / parts), b = Math.floor(u * (k + 1) / parts); if (b > a) add(c, (b - a) / 2); }
  add('Productive', 12); add('Standby Operator', 1.5); add('WOW', 3); add('Productive', 7.5);
  return rows;
}

// Board 40 change log: the 8 legacy issues of the campaign (content trimmed to what the log compares) and their cut-off cells
const A = (id: string, finish: string, actual: number) => ({ id, finish: m(finish), actual: !!actual });
export function issues() {
  const base = [A('P5-JKT', '2026-01-27 06:00', 1), A('P5-TS', '2026-01-29 18:00', 0), A('P5-HUC', '2026-02-01 06:00', 0), A('AUR-DEMOB', '2026-02-12 18:00', 0)];
  const items = (n: number) => Array.from({ length: n }, (_, i) => ({ no: i + 1 }));
  const v: Array<[string, number, { acts: typeof base; items: Array<{ no: number; ticked?: boolean }> } | null, string]> = [
    ['260126', 0, { acts: base, items: [] }, '2026-01-26 06:00'],
    ['260127', 0, { acts: base.map((a) => a.id === 'P5-TS' ? { ...a, actual: false } : a), items: items(4) }, '2026-01-27 06:00'],
    ['260127', 1, null, '2026-01-27 06:00'],
    ['260128', 0, { acts: base, items: items(21) }, '2026-01-28 06:00'],
    ['260129', 0, { acts: base, items: items(27) }, '2026-01-30 06:00'],
    ['260130', 0, { acts: base.map((a) => a.id === 'P5-TS' ? { ...a, actual: true } : a.id === 'AUR-DEMOB' ? { ...a, finish: m('2026-02-13 18:00') } : a), items: items(27) }, '2026-01-30 06:00'],
    ['260131', 0, { acts: base.map((a) => a.id === 'P5-TS' ? { ...a, actual: true } : a), items: items(28) }, '2026-01-31 06:00'],
    ['260201', 0, { acts: base.map((a) => a.id === 'P5-TS' ? { ...a, actual: true } : a), items: items(28).map((x) => ({ ...x, ticked: true })) }, '2026-02-01 06:00'],
  ];
  return v.map(([k, rev, content, cell], i) => ({ name: `P1-HLV_Aurora_2WLA_${k}_R${rev}.xlsx`, sheet: `Aurora-Sch. ${k.slice(4, 6)}-${['JAN', 'FEB'][+k.slice(2, 4) - 1]}`, cutoffCell: m(cell), content: content || v[i - 1][2]! }));
}

// PB-05 template steps at the cut-off for the weighted progress (board 40) and the dashboard's finish and punch tiles
const STEPS_DONE = ['Launch', 'Upend', 'Set-down', 'Pile stab', 'Piling', 'Grouting', 'Pile cut', 'Boatlanding', 'Jacket survey', 'Lift'];
export const PB05_ACTUAL: Record<string, number> = Object.fromEntries(STEPS_DONE.map((s) => [s, 1]));
export const PB05_PLAN: Record<string, number> = Object.fromEntries([...STEPS_DONE, 'Hook-up', 'Post-survey'].map((s) => [s, 1]));
export const FINISH = { varDays: 1, forecast: '05 Feb 12:00', base: '04 Feb 12:00' };
export const PUNCH = { open: 7, a: 2, b: 5 };
