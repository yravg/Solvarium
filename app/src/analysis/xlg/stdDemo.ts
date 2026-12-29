// Synthetic report-standard data of boards 56-60 (DSV Petrel DPR-0113, DSV Shearwater SAT, HLV Aurora DPR-0042, HLV Condor 2025, PLB Kestrel
// DPR-0057 and campaign close, MOM-0113, POB, project P2). Read by test-xlg-std.mjs, golden-xlg-std.mjs and the F134 / F135 windows.
// Every name is synthetic; divers and persons are role IDs or refs, never names; no identity value exists anywhere in this file.
import { HSE_COUNTERS, type DprLogRow } from './stdCore.ts';
import type { MomAction } from './stdMomPob.ts';

export interface StdDemoLogRow extends DprLogRow {
  stream: string;
  from: string;
  to: string;
  code: string;
  [k: string]: unknown;
}

/** hours of one code as log rows of whole report days (06:00 - 06:00) and a remainder row */
export function hoursRows(code: string, hours: number, extra: Record<string, unknown> = {}): StdDemoLogRow[] {
  const out: StdDemoLogRow[] = [], full = Math.floor(hours / 24), rest = Math.round((hours - full * 24) * 60);
  for (let i = 0; i < full; i++) out.push({ stream: 'main', from: '06:00', to: '06:00', code, ...extra });
  if (rest) out.push({ stream: 'main', from: '06:00', to: String((6 + Math.floor(rest / 60)) % 24).padStart(2, '0') + ':' + String(rest % 60).padStart(2, '0'), code, ...extra });
  return out;
}

const counters = (lit: Record<string, number>): Record<string, number> => Object.fromEntries(HSE_COUNTERS.map((k) => [k, lit[k] || 0]));
const slots = (lat: number, lon: number, hs: number[]) => ['12:00', '18:00', '24:00', '06:00'].map((at, i) => ({ at, lat, lon, heading: 210, windDir: 200, wind: 12 + i, hs: hs[i], swell: 0.6, period: 7 }));
function record<T extends Record<string, unknown>>(header: { no: string; cutoff: string; vessel: string; type: string; depth: number; variant?: string | null }, rest: T) {
  return {
    header: { at: '06:00', tz: '+07:00', rev: 0, mode: 'execute', variant: null as string | null, ...header },
    weather: { slots: slots(6.52, 102.31, [1.1, 1.3, 1.4, 1.2]), limits: [{ op: 'main operation', hs: 1.8, wind: 25, curr: 1.0 }] },
    hse: { counters: counters({ NM: 1 }), ltiFree: 412, inductions: 3, briefings: 2, sorc: { act: 6, condition: 4, safe: 9 }, drills: [{ type: 'abandon ship', date: header.cutoff }],
      ptw: [{ owner: 'OCM', type: 'hot work', state: 'live' }, { owner: 'Master', type: 'confined space', state: 'closed' }], manhours: { in500: 936, out500: 0 } },
    consumables: { MGO: { opening: 412, received: 120, transferred: 15, used: 22, last7: [21, 22, 23, 22, 21, 22, 22] }, FW: { opening: 380, received: 60, transferred: 0, used: 41, last7: [40, 41, 42, 41, 40, 41, 41] } },
    endurance: { MGO: 22.6, FW: 9.8 }, pob: { count: 78, capacity: 80 }, movement: { yesterday: 76, in: 4, out: 2 },
    concerns: [{ text: 'WX standby hours of the day to agree', mom: true }],
    signoff: [{ role: 'prepared', method: 'digital', at: header.cutoff + ' 10:40' }],
    ...rest,
  };
}

// ---- DSV Petrel DPR-0113, cut-off 14 Feb 2026 06:00 (board 57)
const dive = (no: string, diver: string, standby: string, ls: string, rb: string, lb: string, rs: string, depth: number, task: string) => ({ no, diver, standby, ls, rb, lb, rs, depth, table: 'SurD-O2', task });
export const DIVES = [
  dive('D-0412', 'Diver 03', 'Diver 05', '06:40', '06:43', '07:13', '07:20', 46.2, 'SL-03 3-6 metrology'),
  dive('D-0413', 'Diver 05', 'Diver 08', '08:05', '08:08', '08:36', '08:43', 46.4, 'SL-03 3-6 metrology'),
  dive('D-0414', 'Diver 08', 'Diver 02', '10:20', '10:23', '10:51', '10:58', 45.9, 'SL-03 3-6 rigging'),
  dive('D-0415', 'Diver 02', 'Diver 06', '13:10', '13:13', '13:43', '13:50', 46.8, 'SL-03 3-6 flange A R70'),
  dive('D-0416', 'Diver 06', 'Diver 03', '15:00', '15:03', '15:33', '15:40', 46.8, 'SL-03 3-6 flange B R70'),
  dive('D-0417', 'Diver 03', 'Diver 05', '18:30', '18:33', '18:58', '19:05', 46.5, 'SL-03 3-6 bolt tension'),
  dive('D-0418', 'Diver 05', 'Diver 08', '21:10', '21:13', '21:43', '21:50', 44.1, 'SL-05 5-4 metrology'),
  dive('D-0419', 'Diver 08', 'Diver 02', '03:40', '03:43', '04:08', '04:15', 44.3, 'SL-05 5-4 metrology'),
];
export const SPOOLS = [
  { sl: 'SL-01', new: 6, installed: 6, removal: 0, removed: 0, cls: '900#', gasket: 'R70', weight: 16.0, pct: 100, punch: 0 },
  { sl: 'SL-02', new: 8, installed: 8, removal: 2, removed: 2, cls: '900#', gasket: 'R70', weight: 24.5, pct: 100, punch: 1 },
  { sl: 'SL-03', new: 7, installed: 5, removal: 2, removed: 2, cls: '900#', gasket: 'R70', weight: 22.0, pct: 74, punch: 2, today: 'spool 3-6 made up' },
  { sl: 'SL-04', new: 5, installed: 5, removal: 0, removed: 0, cls: '1500#', gasket: 'R71', weight: 15.5, pct: 100, punch: 0 },
  { sl: 'SL-05', new: 4, installed: 3, removal: 2, removed: 2, cls: '1500#', gasket: 'R71', weight: 14.5, pct: 81, punch: 2, today: 'spool 5-4 metrology' },
];
export const SIMOPS_RULES = [
  { zone: 'PB-04 riser zone', day: 'Petrel dive', night: 'Petrel dive', excludes: ['CSV Meridian'], rule: 'no ROV in water during a dive; Meridian outside 50 m' },
  { zone: 'SL-03 PLEM end', day: 'Petrel dive', night: '-', excludes: ['AHT Tern'], rule: 'no anchor handling within 500 m with divers in water' },
  { zone: 'PB-05 deck', day: 'platform crane', night: '-', excludes: ['PB-05 crew'], rule: 'no overside lift above the dive zone' },
];
export const O2_AIR = { opening: 1840, received: 0, used: 212, last7: [212, 208, 215, 210, 212, 211, 212] };
const petrelLog: DprLogRow[] = [
  { stream: 'main', from: '06:00', to: '13:00', code: 'OP.TIE.METRO', activity: 'SL03-TI-36', party: 'Contractor A' },
  { stream: 'main', from: '13:00', to: '18:00', code: 'OP.TIE.FLANGE', activity: 'SL03-TI-36', party: 'Contractor A' },
  { stream: 'main', from: '18:00', to: '21:00', code: 'WX.HS.AGREED', activity: 'SL03-TI-36', party: 'Operator B', critical: true, weather: 'agreed' },
  { stream: 'main', from: '21:00', to: '06:00', code: 'OP.TIE.METRO', activity: 'SL05-TI-54', party: 'Contractor A' },
];
export const DSV_DPR = record({ no: 'DPR-0113', cutoff: '2026-02-14', vessel: 'DSV Petrel', type: 'DSV', variant: 'air', depth: 46 }, {
  log: petrelLog, progress: [{ activity: 'SL03-TI-36', status: 'in progress', start: '2026-02-11', finish: null, pct: 74 }],
  profile: { dives: DIVES, spools: SPOOLS, simops: SIMOPS_RULES, gas: { O2: O2_AIR } },
  downtime: { WX: 3 }, spread: [{ vessel: 'CSV Meridian', role: 'ROV support', onHire: '2026-01-20', offHire: null, eta: null, passagePlan: 'PP-07' }],
  lookahead: { h24: ['SL05-TI-54'], h72: ['SL05-TI-54', 'SL03-PU-01'] },
});
export const DSV_KPI = { divesBefore: 411, forecast: '2026-02-28 10:00' };

// ---- DSV Shearwater, SAT variant, cut-off 14 Feb 2026
export const SAT = {
  date: '2026-02-14', rov: 3, maxDays: 28, storage: 72,
  bellRuns: [...Array.from({ length: 59 }, (_, i) => ({ date: i < 30 ? '2026-01-15' : '2026-02-01', lockOff: '07:00', lockOn: '15:00' })),
    { date: '2026-02-14', lockOff: '06:40', lockOn: '14:25' }, { date: '2026-02-14', lockOff: '18:10', lockOn: '02:05' }],
  teams: [{ team: 'A', size: 6, storedOn: '2026-01-26', decompFrom: null as string | null }, { team: 'B', size: 6, storedOn: '2026-02-04', decompFrom: null as string | null },
    { team: 'C', size: 6, storedOn: '2026-01-14', decompFrom: '2026-02-12', decompDays: 4 }],
  gas: {
    O2: { opening: 2400, received: 0, used: 180, last7: [180, 176, 182, 179, 181, 180, 182] },
    'Heliox 2 %': { opening: 18600, received: 0, used: 1200, last7: [1190, 1210, 1205, 1195, 1200, 1210, 1190] },
    'Heliox 5 %': { opening: 40500, received: 5100, used: 4400, last7: [4380, 4390, 4370, 4385, 4380, 4395, 4380] },
    'Heliox 13 %': { opening: 9200, received: 0, used: 410, last7: [400, 410, 420, 405, 415, 410, 410] },
    'Heliox 20 %': { opening: 6100, received: 0, used: 220, last7: [215, 220, 225, 220, 220, 220, 220] },
  },
};

// ---- DSV Petrel campaign log, 114 days = 2,736 h (board 56)
export const PETREL_CAMPAIGN: DprLogRow[] = [
  ...hoursRows('MD.MOB.TRANSIT', 72), ...hoursRows('OP.TIE.METRO', 610), ...hoursRows('WX.HS.AGREED', 200, { weather: 'agreed' }), ...hoursRows('OP.TIE.FLANGE', 820),
  ...hoursRows('SBO.PTW.WAIT', 236), ...hoursRows('OP.SURV.ROV', 460), ...hoursRows('SBC.EQP.SPREAD', 98), ...hoursRows('WX.CURR.AGREED', 112, { weather: 'agreed' }),
  ...hoursRows('BD.DIVE.LARS', 64), ...hoursRows('MD.DEMOB.TRANSIT', 64),
];
export const HLV_LOG_CLASSES: DprLogRow[] = [...hoursRows('OP.LIFT.SETDOWN', 18), ...hoursRows('WX.HS.AGREED', 4, { weather: 'agreed' }), ...hoursRows('BD.CRANE.AUX', 2)];
export const PLV_LOG_CLASSES: DprLogRow[] = [...hoursRows('OP.LAY.FJC', 20), ...hoursRows('SBC.PIPE.SUPPLY', 3), ...hoursRows('BD.TENS.T2', 1)];

// ---- HLV Aurora DPR-0042, cut-off 01 Feb 2026 06:00 (board 58)
export const LIFTS = [
  { id: 'L-PB05-BL', item: 'PB-05 boatlanding', dry: 38, rig: 3, daf: 1.15, cont: 5, hook: 'aux', radius: 36, cap: 450, status: 'set', set: '2026-01-31 14:20', coa: 'SD-COA-058' },
  { id: 'L-PB06-P5', item: 'PB-06 pile P5 stab', dry: 148, rig: 12, daf: 1.10, cont: 3, hook: 'aux', radius: 50, cap: 400, status: 'set', set: '2026-01-31 22:40', coa: 'SD-COA-061' },
  { id: 'L-PB06-HM', item: 'hammer onto P5', dry: 140, rig: 8, daf: 1.10, cont: 3, hook: 'aux', radius: 48, cap: 420, status: 'set', set: '2026-02-01 01:30', coa: 'SD-COA-061' },
  { id: 'L-PB06-P6', item: 'PB-06 pile P6 stab', dry: 148, rig: 12, daf: 1.10, cont: 3, hook: 'aux', radius: 50, cap: 400, status: 'ready', set: null as string | null, coa: 'SD-COA-061' },
  { id: 'L-PB06-TS', item: 'PB-06 topside', dry: 2850, rig: 95, daf: 1.05, cont: 5, hook: 'main', radius: 28, cap: 3600, status: 'planned', set: null as string | null, coa: null as string | null, planned: '2026-02-04 05:00' },
];
const pile = (id: string, s: string, penetration: number | null, blows: number | null, refusal: boolean) => ({ id, steps: Object.fromEntries(['upend', 'stab', 'drive', 'restrike', 'grip', 'grout'].map((k, i) => [k, s[i]])), target: 98.0, penetration, blows, refusal });
export const PILES = [
  pile('P1', 'CCCCCL', 98.4, 2140, false), pile('P2', 'CCCCCL', 98.1, 2310, false), pile('P3', 'CCCLCL', 97.6, 2655, true), pile('P4', 'CCCLCL', 98.2, 2205, false),
  pile('P5', 'CCPLLL', 54.0, 1120, false), pile('P6', 'LLLLLL', null, null, false), pile('P7', 'LLLLLL', null, null, false), pile('P8', 'LLLLLL', null, null, false),
];
export const HOOKUP = [
  { platform: 'PB-04', items: 64, fitup: 64, weld: 62, visual: 60, ndt: 58, paint: 41, other: [12, 18], target: '2026-02-04' },
  { platform: 'PB-05', items: 58, fitup: 58, weld: 51, visual: 47, ndt: 40, paint: 18, other: [6, 14], target: '2026-02-09' },
];
const ALL_JACKET = ['positioning', 'presurvey', 'seafastening', 'launch', 'upend', 'levelling', 'grouting', 'other'];
export const PLATFORMS = [
  { id: 'PB-03', jacket: ALL_JACKET, piles: 8, topside: 0.056 }, { id: 'PB-04', jacket: ALL_JACKET, piles: 8, topside: 0.0485 },
  { id: 'PB-05', jacket: ALL_JACKET, piles: 8, topside: 0.031 }, { id: 'PB-06', jacket: ['positioning', 'presurvey', 'seafastening', 'launch', 'upend'], piles: 5, topside: 0 },
];
const fc = (at: string, hs: number, wind: number) => ({ at, hs, wind, curr: 0.6 });
export const FORECAST = [
  fc('2026-02-01 06:00', 1.9, 24), fc('2026-02-01 12:00', 2.1, 26), fc('2026-02-01 18:00', 2.0, 25), fc('2026-02-02 00:00', 1.8, 22),
  fc('2026-02-02 06:00', 1.7, 21), fc('2026-02-02 12:00', 1.6, 22), fc('2026-02-02 18:00', 1.6, 20), fc('2026-02-03 00:00', 1.7, 19),
  fc('2026-02-03 06:00', 1.6, 18), fc('2026-02-03 12:00', 1.5, 21), fc('2026-02-03 18:00', 1.4, 18), fc('2026-02-04 00:00', 1.2, 16),
  fc('2026-02-04 06:00', 1.1, 15), fc('2026-02-04 12:00', 1.2, 17), fc('2026-02-04 18:00', 1.3, 18), fc('2026-02-05 00:00', 1.5, 20),
  fc('2026-02-05 06:00', 1.7, 23), fc('2026-02-05 12:00', 1.9, 25), fc('2026-02-05 18:00', 2.0, 26), fc('2026-02-06 00:00', 2.2, 28),
];
export const HLV_LIMITS = [{ op: 'Topside lift', hs: 1.5, wind: 20, curr: 1.0, heading: '210 ± 15 deg' }, { op: 'Pile upend and stab', hs: 2.0, wind: 25, curr: 1.5 },
  { op: 'Hammer driving', hs: 2.5, wind: 30 }, { op: 'Diving SIMOPS', hs: 1.8, wind: 25, curr: 1.0 }];
const auroraLog: StdDemoLogRow[] = [
  { stream: 'main', from: '06:00', to: '14:40', code: 'OP.LIFT.SETDOWN', activity: 'PB05-BL', party: 'Contractor A' },
  { stream: 'main', from: '14:40', to: '19:00', code: 'WX.HS.AGREED', activity: 'PB06-P5', party: 'Operator B', critical: true, weather: 'agreed' },
  { stream: 'main', from: '19:00', to: '06:00', code: 'OP.PILE.DRIVE', activity: 'PB06-P5', party: 'Contractor A' },
];
export const HLV_DAY = { from: '2026-01-31 06:00', to: '2026-02-01 06:00' };
export const HLV_CAMPAIGN = { driven: 28, piles: 32, pileHours: 436.8 };
export const HLV_DPR = record({ no: 'DPR-0042', cutoff: '2026-02-01', vessel: 'HLV Aurora', type: 'HLV', depth: 58 }, {
  log: auroraLog, progress: [{ activity: 'PB06-P5', status: 'in progress', start: '2026-01-31', finish: null, pct: 55 }],
  profile: { lifts: LIFTS, piles: PILES, hookup: HOOKUP, platforms: PLATFORMS, limits: HLV_LIMITS },
  downtime: { WX: 4.33 }, spread: [{ vessel: 'AHT Tern', role: 'anchor handling', onHire: '2026-02-02', offHire: null, eta: '2026-02-02 06:00', passagePlan: 'PP-11' }],
  lookahead: { h24: ['PB06-P6'], h72: ['PB06-P6', 'PB06-TS'] },
});
// HLV Condor 2025 campaign downtime with the 2026 flags
const cr = (code: string, h: number, critical: boolean, weather: string | null = null): StdDemoLogRow[] => hoursRows(code, h, { critical, weather });
export const CONDOR_2025: StdDemoLogRow[] = [
  ...cr('WX.HS.AGREED', 700, true, 'agreed'), ...cr('WX.HS.AGREED', 90, false, 'agreed'), ...cr('WX.WIND.NOTAGREED', 60, true, 'not agreed'), ...cr('WX.WIND.NOTAGREED', 20, false, 'not agreed'),
  ...cr('SBO.PTW.WAIT', 130, true), ...cr('SBO.PTW.WAIT', 20, false), ...cr('SBC.EQP.SPREAD', 40, true), ...cr('SBC.EQP.SPREAD', 20, false),
  ...cr('BD.CRANE.MAIN', 30, true), ...cr('BD.CRANE.AUX', 40, false), ...cr('OP.LIFT.SETDOWN', 400, true),
];

// ---- PLB Kestrel DPR-0057, cut-off 28 Nov 2025 06:00 (board 59)
export const PLV_SHIFTS = { line: 'L2', laidBefore: 534, shifts: [
  { shift: '06-18', joints: 41, fjc: 40, ndt: 41, accepted: 40, repairs: 1 }, { shift: '18-06', joints: 37, fjc: 38, ndt: 37, accepted: 36, repairs: 1 }] };
const kestrelLog: StdDemoLogRow[] = [
  { stream: 'main', from: '06:00', to: '06:30', code: 'SBC.PIPE.SUPPLY', line: 'L2', activity: 'L2-LAY', party: 'Contractor A' },
  { stream: 'main', from: '06:30', to: '17:00', code: 'OP.LAY.WELD', line: 'L2', activity: 'L2-LAY', party: 'Contractor A' },
  { stream: 'main', from: '17:00', to: '17:18', code: 'BD.TENS.T2', line: 'L2', party: 'Contractor A' },
  { stream: 'main', from: '17:18', to: '18:00', code: 'OP.LAY.FJC', line: 'L2', activity: 'L2-LAY', party: 'Contractor A' },
  { stream: 'main', from: '18:00', to: '04:36', code: 'OP.LAY.WELD', line: 'L2', activity: 'L2-LAY', party: 'Contractor A' },
  { stream: 'main', from: '04:36', to: '06:00', code: 'OP.ANCH.MOVE', line: 'L2', party: 'Contractor A' },
  { stream: 'anchor', from: '06:00', to: '03:10', code: 'OP.ANCH.HOLD', party: 'AHT Tern' },
  { stream: 'anchor', from: '03:10', to: '04:40', code: 'OP.ANCH.A3', party: 'AHT Tern' },
  { stream: 'anchor', from: '04:40', to: '06:00', code: 'OP.ANCH.A4', party: 'AHT Tern' },
];
export const LINE_VERSIONS = [
  { line: 'L1', size: '18 in', joints: 484, note: 'issued' }, { line: 'L2', size: '18 in', joints: 1060, note: 'issued' }, { line: 'L3', size: '12 in', joints: 369, note: 'issued' },
  { line: 'L4', size: '18 in', joints: 692, note: 'issued' }, { line: 'L2', size: '18 in', joints: 1057, note: 'as-built route, 3 joints less' },
];
export const LAID_0057 = { L1: { joints: 484, repairs: 13, layMin: 384 * 60 }, L2: { joints: 612, repairs: 9, layMin: 312 * 60 } };
export const PLV_AVG7 = 61;
export const REPAIRS = [
  { joint: 'J-L2-0571', shift: 'day', method: 'AUT', defect: 'root lack of fusion', hours: 1.6, cutout: false, result: 'repaired, accepted' },
  { joint: 'J-L2-0598', shift: 'night', method: 'AUT', defect: 'porosity cluster', hours: 2.9, cutout: true, result: 'cut out, re-welded, accepted' },
];
export const SPECIAL_OPS = [
  { type: 'start-up', id: 'SU-L2', kp: 0, line: 'L2', status: 'done', detail: 'initiation anchor at PB-03; witnessed by Surveyor D' },
  { type: 'A&R', id: 'AR-L2-01', kp: 4.21, line: 'L2', status: 'closed', abandon: '2025-11-14 02:10', recover: '2025-11-15 09:40', detail: 'weather abandon and recover' },
  { type: 'crossing', id: 'X-L2-02', kp: 8.35, line: 'L2', status: 'sleepers set', detail: 'over SL-01, 2 sleepers, separation 300 mm minimum' },
  { type: 'crossing', id: 'X-L4-01', kp: 3.12, line: 'L4', status: 'planned', detail: 'over SL-04, mattress + sleeper, MWS approval open' },
  { type: 'lay-down', id: 'LD-L2', kp: 12.895, line: 'L2', status: 'fc 05 Dec', detail: 'laydown head at PB-06, ROV touchdown check' },
  { type: 'riser', id: 'RS-L2', kp: 12.895, line: 'L2', status: 'interface', detail: 'DSV Petrel tie-in spool after lay-down' },
];
export const ANCHORS = [[1, 25], [2, 65], [3, 135], [4, 160], [5, 205], [6, 245], [7, 315], [8, 340]].map(([i, brg]) => ({ id: 'A' + i, brg, dist: i === 3 ? 900 : 950 }));
export const PLV_DPR = record({ no: 'DPR-0057', cutoff: '2025-11-28', vessel: 'PLB Kestrel', type: 'PLV', depth: 52 }, {
  log: kestrelLog, progress: [{ activity: 'L2-LAY', status: 'in progress', start: '2025-11-10', finish: null, pct: 58 }],
  profile: { production: PLV_SHIFTS, lines: LINE_VERSIONS, repairs: REPAIRS, special: SPECIAL_OPS, anchors: ANCHORS },
  downtime: { SBC: 0.5, BD: 0.3 }, spread: [{ vessel: 'AHT Tern', role: 'anchor handling', onHire: '2025-11-08', offHire: null, eta: null, passagePlan: 'PP-04' }],
  lookahead: { h24: ['L2-LAY'], h72: ['L2-LAY'] },
});
// campaign close: 101 DPRs = 2,424 calendar h
export const LAID_CLOSE = { L1: { joints: 484, repairs: 13, layMin: 384 * 60 }, L2: { joints: 1057, repairs: 16, layMin: 540 * 60 },
  L3: { joints: 369, repairs: 8, layMin: 201.6 * 60 }, L4: { joints: 692, repairs: 10, layMin: 319.2 * 60 } };
export const KESTREL_CLOSE_LOG: StdDemoLogRow[] = [...hoursRows('OP.LAY.WELD', 1863), ...hoursRows('MD.MOB.TRANSIT', 120), ...hoursRows('WX.HS.AGREED', 39, { weather: 'agreed' }),
  ...hoursRows('BD.TENS.T2', 110), ...hoursRows('BD.ANCH.W4', 90), ...hoursRows('BD.REP.CUT', 60), ...hoursRows('SBO.PTW.WAIT', 92), ...hoursRows('SBC.PIPE.SUPPLY', 50)];
export const KESTREL_DAY_JOINTS = [52, 61, 64, 70, 78, 58, 66];

// ---- MOM-0113 of DSV Petrel and the POB (board 60)
export const MOM_REGISTER: MomAction[] = [
  { id: 'A-0109-03', item: 8, text: 'MWS approval of the SL-04 lift plan', owner: 'Contractor A', due: '2026-02-15', status: 'open', from: 'MOM-0109' },
  { id: 'A-0110-01', item: 6, text: 'close the diving PTW of SL-02', owner: 'OCM', due: '2026-02-11', status: 'closed', from: 'MOM-0110' },
  { id: 'A-0111-02', item: 5, text: 'close SL-02 punch items', owner: 'QA / QC lead', due: '2026-02-14', status: 'open', from: 'MOM-0111' },
];
export const MOM_CHANGES = { close: ['A-0111-02'], add: [
  { item: 1, text: 'review SORC trend of the diving team', owner: 'OCM', due: '2026-02-16' },
  { item: 2, text: 'agree WX.HS standby hours of 13 Feb', owner: 'Planner', due: '2026-02-15' },
  { item: 4, text: 'update the SL-05 metrology report', owner: '', due: '2026-02-16' }] };
export const POB_ROSTER = Array.from({ length: 78 }, (_, i) => ({ ref: 'P-' + String(400 + i).padStart(4, '0'), cert: i === 7 ? 'expiring' : 'valid', arrived: i < 40 ? '2026-01-30' : '2026-02-07', departed: null as string | null }));
export const POB_TEMPLATES = [
  { name: 'POB roster', columns: ['Person ref', 'Role', 'Company', 'Group', 'Nationality', 'Cabin', 'Shift', 'Arrival', 'Transport', 'Planned departure', 'Days on board', 'Cert status'] },
  { name: 'DPR section 9', columns: ['Group', 'Count', 'Capacity', 'Free bunks'] },
];
export const OLD_DPR_SHEETS = [
  { name: 'DPR', hidden: false, vessel: 'PLB Kestrel', header: ['Item'], rows: [] as unknown[][] },
  { name: 'POB', hidden: false, vessel: 'PLB Kestrel', header: ['Person ref', 'Role', 'Company', 'Arrival date', 'Cabin'], rows: [['P-0412', 'Rigger', 'Contractor A', '2025-11-20', 'C-12'], ['P-0413', 'Welder', 'Contractor A', '2025-11-22', 'C-14']] },
  { name: 'Embarkation POB', hidden: true, vessel: 'PLB Kestrel', header: ['Person ref', 'Name', 'Passport No'], rows: [] as unknown[][] },
];
export const NEW_BOOK = { prj: 'P2', name: 'Offshore Package 2', operator: 'Operator B', contractor: 'Contractor A', tz: '+07:00', cutoff: '06:00', first: '2027-03-01',
  vessels: [{ name: 'HLV Aurora', profile: 'HLV' }, { name: 'DSV Petrel', profile: 'DSV air' }, { name: 'PLB Kestrel', profile: 'PLV' },
    { name: 'CSV Meridian', profile: null }, { name: 'AHT Tern', profile: null }] };
// XLG-160..164 (stdReports.ts): the HLV Aurora report set of campaign C1, the spread and asset table, the previous day's HSE, the MOM
// carry-over and the DSV Petrel equipment-on-board register
export const REPORT_SET = Array.from({ length: 8 }, (_, i) => {
  const no = 'DPR-00' + (35 + i), at = '2026-01-' + (20 + i) + ' 11:40', rev = (k: number, final: string | null) => ({ rev: k, issuedAt: at, final });
  return { vessel: 'HLV Aurora', campaign: 'C1', no, revs: no === 'DPR-0038' ? [rev(0, null), rev(1, null)] : [rev(0, 'P1-HLV_Aurora_' + no + '_260' + (120 + i) + '_R0.pdf')] };
});
export const SPREAD = [
  { name: 'AHT Tern', role: 'Anchor handling', onHire: '2026-02-02', offHire: null as string | null, status: 'Mobilising', eta: '06:00' as string | null },
  { name: 'CSV Meridian', role: 'Construction support', onHire: '2026-01-10', offHire: '2026-02-20', status: 'In field', eta: null as string | null },
  { name: 'HELI-1', role: 'Crew change helicopter', onHire: '2026-01-05', offHire: '2026-01-31', status: 'Off hire', eta: null as string | null },
];
export const ASSET_TABLE = [{ prefix: 'PB-04', field: 'PFBB' }, { prefix: 'PB-05', field: 'PFCC' }, { prefix: 'PB-0', field: 'PF field' }, { prefix: 'SL-', field: 'Sealine' }];
export const PREV_HSE = { sorc: { act: 9, condition: 14, safe: 7 }, manhours: { in500: 8664, out500: 456 },
  health: { drugAlcohol: { tests: 12, positive: 0 }, medical: { cases: 2, medevac: 0 }, hygiene: { inspections: 1, findings: 1 }, water: { samples: 2, failed: 0 } },
  ptw: [{ owner: 'Contractor A', type: 'hot', state: 'open' }, { owner: 'Contractor A', type: 'cold', state: 'open' }, { owner: 'Operator B', type: 'lifting', state: 'closed' }] };
export const MOM_CARRY = { permits: { open: 12, new: 4, closed: 5, handback: 2 },
  spread: [{ vessel: 'DSV Petrel', mgo: { rob: 412, perDay: 18.5 }, fw: { rob: 260, perDay: 22 }, food: { rob: 21, perDay: 1 } }, { vessel: 'AHT Tern', mgo: { rob: 180, perDay: 0 }, fw: null, food: { rob: 9, perDay: 1 } }],
  stock: [{ item: 'Ring gasket R70', stock: 40, used: [4, 2, 6] }, { item: 'Anode 50 kg', stock: 12, used: [0, 3] }] };
export const EQUIPMENT = [
  { tag: 'ROV-1', name: 'Work-class ROV and TMS', arrive: '2026-02-01', depart: null as string | null },
  { tag: 'ROV-2', name: 'Observation ROV', arrive: '2026-02-01', depart: null as string | null },
  { tag: 'SAT-CH', name: 'Saturation chamber', arrive: '2026-01-20', depart: '2026-02-12' },
  { tag: 'LARS-2', name: 'Air diving LARS', arrive: '2026-02-15', depart: null as string | null },
];
export const PETREL_DPRS = ['DPR-0110', 'DPR-0111', 'DPR-0112', 'DPR-0113'];

// round 2 (XLG-162, 163): the forecast paste for 15 Feb, the operation limits, cargo moved, subcontractor lines and the AOB carried from the last MOM
export const FORECAST_TEXT = ['date time hs wind', '2026-02-15 06:00 1.2 15', '2026-02-15 12:00 1.6 20', '2026-02-15 18:00 2.1 27', '2026-02-16 00:00 1.7 22'].join('\n');
export const WX_LIMITS = [{ op: 'main operation', hs: 1.8, wind: 25 }, { op: 'lift', hs: 1.5, wind: 20 }];
export const CARGO = [
  { date: '2026-02-13', dir: 'in', item: 'Old spool', qty: 1, t: 5 },
  { date: '2026-02-14', dir: 'in', item: 'Spool SL-03', qty: 2, t: 8.4 },
  { date: '2026-02-14', dir: 'out', item: 'Empty baskets', qty: 3, t: 1.5 },
  { date: '2026-02-15', dir: 'in', item: 'Ring gaskets', qty: 1, t: 0.2 },
  { date: '2026-02-15', dir: 'in', item: 'Diesel drums', qty: 6, t: 1.2 },
  { date: '2026-02-15', dir: '', item: 'Hose', qty: 1, t: 0.1 },
];
export const SUBCON = [{ party: 'Contractor A', text: 'Spool SL-03 fit-up done' }, { party: 'Surveyor D', text: 'As-built survey PB-04' }, { party: 'Contractor A', text: 'NDT on 4 welds' },
  { party: 'Contractor A', text: 'Spool SL-03 fit-up done' }, { party: 'Surveyor D', text: '  ' }];
export const AOB_CARRIED = [{ text: 'Crane 2 certificate renewal', closed: false }, { text: 'Gangway inspection', closed: true }];
