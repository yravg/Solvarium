// Synthetic sample projects for the Projects catalog (eight project types). Made up here, never read from a real schedule: names, durations,
// crews and links are generic. buildSample(key) -> an engine project; the Spider ones are written as Spider-shaped JSON first and go through
// spiderToProject, so they carry project.spiderSource (minute CPM, resource-constrained scheduling) like an imported Spider file.
//   engine (AIRL levelling)  : offshore, road, hospital, software, harbour
//   Spider source (Spider RSC): refinery, tower, datacentre
import { makeCalendar } from '../engine/engine.js';
import { spiderToProject } from '../io/spider.js';
import { deriveChart, toF72, addChart } from '../analysis/tlchart/derive.ts';
import { enrichDemoProject } from './demoEnrich.ts';

type CalKey = 'wd5' | 'wd6' | 'all7';

interface SamplePred {
  id: string;
  type: string;
  lag: number;
}

interface SampleActivity {
  id: string;
  name: string;
  dur: number;
  wbs: string;
  preds: SamplePred[];
  req: Record<string, number>;
  crash: { maxCut: number; costPerDay: number } | null;
  cal: CalKey;
  uf?: Record<string, number>;
}

interface SampleResource {
  id: string;
  name: string;
  cap: number;
  rate: number;
}

export interface SampleSpec {
  name: string;
  cal: CalKey;
  acts: SampleActivity[];
  currency: string;
  dayCost: number;
  deadlineWd: number;
  penaltyPerDay: number;
  note: string;
  resources: SampleResource[];
}

export type SampleKey = keyof typeof SAMPLE_BUILDERS;

const WEEK: Record<CalKey, number[]> = { wd5: [1, 1, 1, 1, 1, 0, 0], wd6: [1, 1, 1, 1, 1, 1, 0], all7: [1, 1, 1, 1, 1, 1, 1] };
const CAL_NAME: Record<CalKey, string> = { wd5: '5-day week', wd6: '6-day week', all7: '7-day week' };
const SP: Record<CalKey, { code: string; days: number[] }> = { wd5: { code: 'CAL', days: [2, 3, 4, 5, 6] }, wd6: { code: 'C6', days: [2, 3, 4, 5, 6, 7] }, all7: { code: 'C7', days: [1, 2, 3, 4, 5, 6, 7] } };
const DAYNAME = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// a('ID', 'WBS', 'Name', days, 'PRED,PRED:SS+2,PRED:FF-1', { RES: n }, { crash: [maxCut, costPerDay], cal })
function plan(defaultCal: CalKey) {
  const acts: SampleActivity[] = [];
  const pred = (s: string): SamplePred[] => (s ? s.split(',').filter(Boolean).map(tok => { const m = tok.match(/^([A-Za-z0-9_]+)(?::(FS|SS|FF|SF))?([+-]\d+)?$/)!; return { id: m[1], type: m[2] || 'FS', lag: m[3] ? +m[3] : 0 }; }) : []);
  const a = (id: string, wbs: string, name: string, dur: number, preds = '', req: Record<string, number> = {}, x: { crash?: [number, number]; cal?: CalKey } = {}): string => {
    acts.push({ id, name, dur, wbs, preds: pred(preds), req, crash: x.crash ? { maxCut: x.crash[0], costPerDay: x.crash[1] } : null, cal: x.cal || defaultCal });
    return id;
  };
  return { acts, a };
}
const res = (id: string, name: string, cap: number, rate: number): SampleResource => ({ id, name, cap, rate });
const ids = <T,>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i + 1));

function offshore(): SampleSpec {
  const { acts, a } = plan('all7');
  a('M010', 'Mobilisation', 'Notice to proceed', 0);
  a('M020', 'Mobilisation', 'Fabrication yard readiness review', 3, 'M010', { YRD: 2 });
  a('M030', 'Mobilisation', 'Mobilise marine spread', 7, 'M010');
  a('M040', 'Mobilisation', 'Mobilise hook-up spread', 5, 'M010');
  for (const n of [1, 2, 3]) {
    const p = 'P' + n, J = 'Jacket platform ' + n, T = 'Topsides platform ' + n;
    a(p + 'J10', J, `Load out jacket ${n}`, 3 + n, 'M020', { YRD: 3 });
    a(p + 'J20', J, `Sea-fasten jacket ${n}`, 2, p + 'J10', { YRD: 2 });
    a(p + 'J30', J, `Tow jacket ${n} to field`, 4 + n, p + 'J20,M030', { AHT: 2 });
    a(p + 'J40', J, `Seabed survey and preparation platform ${n}`, 2, 'M030' + (n > 1 ? `,P${n - 1}J40` : ''), { DSV: 1 });
    a(p + 'J50', J, `Upend and launch jacket ${n}`, 2, `${p}J30,${p}J40`, { HLV: 1, AHT: 1 }, { crash: [1, 70000] });
    ids(4, k => a(`${p}J6${k}`, J, `Drive pile ${k} platform ${n}`, 2, k === 1 ? p + 'J50' : `${p}J6${k - 1}:SS+1`, { HLV: 1 }));
    a(p + 'J70', J, `Grout piles platform ${n}`, 3, p + 'J64', { DSV: 1 });
    a(p + 'J80', J, `As-built survey jacket ${n}`, 1, p + 'J70', { DSV: 1 });
    a(p + 'T10', T, `Load out topsides ${n}`, 5, 'M020', { YRD: 3 });
    a(p + 'T20', T, `Sea-fasten topsides ${n}`, 2, p + 'T10', { YRD: 2 });
    a(p + 'T30', T, `Transport topsides ${n} by barge`, 4, p + 'T20,M030', { AHT: 2 });
    a(p + 'T40', T, `Lift topsides ${n} onto jacket`, 2, `${p}T30,${p}J80`, { HLV: 1, AHT: 1 }, { crash: [1, 80000] });
    a(p + 'T50', T, `Bolt up and weld deck ${n}`, 4, p + 'T40', { HUC: 2 });
    a(p + 'T60', T, `Hook-up mechanical platform ${n}`, 8 + n, `${p}T50,M040`, { HUC: 2 }, { crash: [3, 14000] });
    a(p + 'T70', T, `Hook-up electrical and instruments platform ${n}`, 8, p + 'T50', { HUC: 2 });
    a(p + 'T80', T, `Pre-commissioning platform ${n}`, 5, `${p}T60,${p}T70`, { COM: 2 });
    a(p + 'T90', T, `Commissioning platform ${n}`, 6, p + 'T80', { COM: 2 }, { crash: [2, 11000] });
    a(p + 'T99', T, `Platform ${n} ready for first oil`, 0, p + 'T90');
  }
  const L = 'Pipelines and risers';
  a('L010', L, 'Pipeline route survey', 3, 'M030', { DSV: 1 });
  ids(4, k => a('L02' + k, L, `Lay pipeline section ${k}`, 4, k === 1 ? 'L010' : `L02${k - 1}`, { PLV: 1, AHT: 1 }, { crash: [1, 55000] }));
  ids(3, n => a('L03' + n, L, `Riser tie-in platform ${n}`, 3, `L02${n + 1},P${n}J80`, { DSV: 1 }));
  a('L040', L, 'Flood and hydrotest pipelines', 4, 'L024,L031,L032,L033', { PLV: 1 });
  a('L099', L, 'Pipelines ready', 0, 'L040');
  const D = 'Demobilisation and close-out';
  a('D010', D, 'Demobilise marine spread', 5, 'L099,P1T99,P2T99,P3T99', { AHT: 1 });
  a('D020', D, 'Compile as-built dossier', 6, 'L099,P3T90', {});
  a('D030', D, 'Handover to operations', 0, 'D010,D020');
  return {
    name: 'Offshore installation campaign (sample)', cal: 'all7', acts, currency: 'USD', dayCost: 40000, deadlineWd: 85, penaltyPerDay: 90000,
    note: 'Synthetic. Three jacket and topsides platforms, 4 pipeline sections, one heavy-lift vessel, tugs and a dive vessel on a 7-day calendar. Liquidated damages 90k per day past working day 85.',
    resources: [res('HLV', 'Heavy-lift vessel', 1, 195000), res('PLV', 'Pipelay vessel', 1, 160000), res('AHT', 'Anchor-handling tug', 3, 45000), res('DSV', 'Dive support vessel', 1, 70000),
      res('HUC', 'Hook-up crew', 6, 12000), res('COM', 'Commissioning team', 4, 9000), res('YRD', 'Fabrication yard crew', 6, 7000)],
  };
}

function refinery(): SampleSpec {
  const { acts, a } = plan('wd6');
  a('S010', 'Shutdown and isolation', 'Start of shutdown', 0);
  const sec = ['A', 'B', 'C'];
  for (const s of sec) {
    a(`S${s}1`, 'Shutdown and isolation', `Section ${s} depressure and drain`, 2, 'S010', { FIT: 2 });
    a(`S${s}2`, 'Shutdown and isolation', `Section ${s} purge and gas-free`, 3, `S${s}1`, { FIT: 2 });
    a(`S${s}3`, 'Shutdown and isolation', `Section ${s} blinding and isolation`, 2, `S${s}2`, { FIT: 4 });
    a(`SC${s}`, 'Scaffolding', `Erect scaffold section ${s}`, 4, `S${s}2:SS+1`, { SCF: 6 });
  }
  const secOf = (i: number): string => sec[i % 3];
  const vess = ['Fractionator column', 'Stripper column', 'Surge drum', 'Reactor'];
  vess.forEach((v, i) => {
    const q = 'V' + (i + 1), s = secOf(i), W = 'Columns and vessels';
    a(q + 'a', W, `${v}: open manways and ventilate`, 1, `S${s}3,SC${s}`, { FIT: 3 });
    a(q + 'b', W, `${v}: clean and gas-free`, 3, q + 'a', { HYD: 1 });
    a(q + 'c', W, `${v}: internal inspection`, 2, q + 'b', { INS: 1 });
    a(q + 'd', W, `${v}: repair trays and internals`, 5 + (i % 3) * 2, q + 'c', { WLD: 3, FIT: 3, CRN: 1 }, { crash: [2, 4800] });
    a(q + 'e', W, `${v}: box up and close`, 2, q + 'd', { FIT: 3, INS: 1 });
  });
  for (let i = 0; i < 6; i++) {
    const q = 'E' + (i + 1), s = secOf(i + 1), W = 'Heat exchangers';
    a(q + 'a', W, `Exchanger ${i + 1}: pull bundle`, 1, `S${s}3,SC${s}`, { RIG: 2, CRN: 1 });
    a(q + 'b', W, `Exchanger ${i + 1}: hydroblast clean`, 2, q + 'a', { HYD: 1 });
    a(q + 'c', W, `Exchanger ${i + 1}: inspect and pressure test`, 1, q + 'b', { INS: 1 });
    a(q + 'd', W, `Exchanger ${i + 1}: retube and repair`, 3 + (i % 3), q + 'c', { FIT: 2, WLD: 1 });
    a(q + 'e', W, `Exchanger ${i + 1}: reinstall bundle`, 1, q + 'd', { RIG: 2, CRN: 1 });
  }
  const F = 'Furnace';
  a('F10', F, 'Furnace decoke', 3, 'SB3,SCB', { FIT: 4 });
  a('F20', F, 'Furnace tube inspection', 2, 'F10', { INS: 2 });
  a('F30', F, 'Replace radiant tubes', 7, 'F20', { WLD: 4, FIT: 4, CRN: 1 }, { crash: [2, 6200] });
  a('F40', F, 'Refractory repair', 6, 'F20', { FIT: 4 });
  a('F50', F, 'Refractory dry-out', 3, 'F40', {});
  a('F60', F, 'Burner overhaul', 3, 'F10', { IEC: 2, FIT: 2 });
  for (let i = 0; i < 6; i++) {
    const q = 'PP' + (i + 1), s = secOf(i), W = 'Piping';
    a(q + 'a', W, `Spool ${i + 1}: prefabricate off site`, 6, 'S010', { WLD: 1 });
    a(q + 'b', W, `Spool ${i + 1}: cut out and remove`, 1, `S${s}3,SC${s}`, { FIT: 2 });
    a(q + 'c', W, `Spool ${i + 1}: fit and weld`, 2, `${q}a,${q}b`, { WLD: 2, FIT: 2 });
    a(q + 'd', W, `Spool ${i + 1}: NDT and release`, 1, q + 'c', { INS: 1 });
  }
  ['Charge pump', 'Reflux pump', 'Product compressor', 'Cooling water pump'].forEach((p, i) => {
    const q = 'R' + (i + 1), s = secOf(i + 2), W = 'Rotating equipment';
    a(q + 'a', W, `${p}: disconnect and remove`, 1, `S${s}3`, { FIT: 2, RIG: 1 });
    a(q + 'b', W, `${p}: overhaul`, 4 + i, q + 'a', { FIT: 3 }, { crash: i === 2 ? [2, 3600] : undefined });
    a(q + 'c', W, `${p}: align and reinstall`, 2, q + 'b', { FIT: 2, IEC: 1 });
  });
  const I = 'Instrumentation and electrical';
  a('IE10', I, 'Isolate and tag instruments', 2, 'S010', { IEC: 2 });
  a('IE20', I, 'Calibrate transmitters', 5, 'IE10', { IEC: 3 });
  a('IE30', I, 'Overhaul control valves', 5, 'IE10', { IEC: 2, FIT: 1 });
  a('IE40', I, 'Motor testing', 3, 'IE10', { IEC: 2 });
  a('IE50', I, 'Loop checks', 4, 'IE20,IE30,R4c,R3c', { IEC: 4 });
  const N = 'Insulation';
  a('IN10', N, 'Reinstate insulation on vessels', 5, 'V1e,V2e,V3e,V4e', { INL: 4 });
  a('IN20', N, 'Reinstate insulation on piping', 6, 'PP1d,PP2d,PP3d,PP4d,PP5d,PP6d', { INL: 4 });
  a('IN30', N, 'Reinstate insulation on exchangers', 3, 'E1e,E2e,E3e,E4e,E5e,E6e', { INL: 3 });
  const R = 'Restart';
  a('RS10', R, 'Boxed-up certificate', 0, 'V4e,F50,F60,F30,IE50,IE40,R1c,R2c');
  a('RS20', R, 'Strength and leak test', 3, 'RS10,IN10,IN20,IN30', { FIT: 3, INS: 1 }, { crash: [1, 5000] });
  a('RS30', R, 'Nitrogen purge and dry-out', 2, 'RS20', { FIT: 2 });
  a('RS40', R, 'Safety valve test', 2, 'RS20', { INS: 1, IEC: 1 });
  a('RS50', R, 'Dismantle scaffolding', 4, 'RS20', { SCF: 6 });
  a('RS60', R, 'Close permits and walk-down', 1, 'RS30,RS40,RS50', { INS: 2 });
  a('RS70', R, 'Light-off and heat-up', 3, 'RS60', {});
  a('RS99', R, 'Unit back on stream', 0, 'RS70');
  return {
    name: 'Refinery turnaround (sample)', cal: 'wd6', acts, currency: 'USD', dayCost: 180000, deadlineWd: 49, penaltyPerDay: 250000,
    note: 'Synthetic. Shutdown of a process unit: columns, exchangers, furnace, piping, pumps, instruments, restart. 6-day week, tight fitter and welder pools.',
    resources: [res('SCF', 'Scaffolders', 8, 420), res('FIT', 'Fitters', 12, 520), res('WLD', 'Welders', 8, 600), res('RIG', 'Riggers', 4, 500), res('CRN', 'Mobile cranes', 2, 1800),
      res('INS', 'Inspectors', 3, 650), res('IEC', 'Instrument and electrical technicians', 4, 560), res('INL', 'Insulators', 4, 400), res('HYD', 'Hydroblast units', 2, 900)],
  };
}

function road(): SampleSpec {
  const { acts, a } = plan('wd6');
  const M = 'Mobilisation and handover';
  a('M010', M, 'Notice to proceed', 0);
  a('M020', M, 'Site establishment and survey', 5, 'M010', { EXC: 1 });
  a('M030', M, 'Utilities relocation', 10, 'M020', { DRN: 1 });
  for (let s = 1; s <= 6; s++) {
    const p = 'S' + s, W = `Segment ${s}`, k = (s % 3);
    a(p + 'C', W, `Segment ${s}: clearing and grubbing`, 3, s === 1 ? 'M020' : `S${s - 1}C:SS+2`, { EXC: 1 });
    a(p + 'E', W, `Segment ${s}: earthworks cut and fill`, 8 + k, `${p}C${s === 1 ? ',M030' : `,S${s - 1}E:SS+4`}`, { EXC: 2, HAUL: 3 }, { crash: [2, 2600] });
    a(p + 'D', W, `Segment ${s}: drainage and culverts`, 5, `${p}C:SS+2`, { DRN: 2, EXC: 1 });
    a(p + 'S', W, `Segment ${s}: subgrade preparation`, 4, `${p}E,${p}D`, { CMP: 1, EXC: 1 });
    a(p + 'B', W, `Segment ${s}: base course`, 5, p + 'S', { HAUL: 2, CMP: 1 });
    a(p + 'A', W, `Segment ${s}: asphalt binder course`, 4, p + 'B', { PAV: 1, CMP: 1, HAUL: 2 }, { crash: [1, 3800] });
    a(p + 'W', W, `Segment ${s}: asphalt wearing course`, 4, p + 'A:FS+2', { PAV: 1, CMP: 1, HAUL: 2 });
    a(p + 'G', W, `Segment ${s}: guardrail and signage`, 4, p + 'A', { SGN: 2 });
    a(p + 'M', W, `Segment ${s}: line marking`, 2, p + 'W', { SGN: 1 });
  }
  [[1, 2], [2, 4]].forEach(([n, seg]) => {
    const p = 'BR' + n, W = `Bridge ${n}`;
    a(p + 'a', W, `Bridge ${n}: piling`, 6, `S${seg}C`, { STR: 2 });
    a(p + 'b', W, `Bridge ${n}: abutments and piers`, 8, p + 'a', { STR: 2 });
    a(p + 'c', W, `Bridge ${n}: girder erection`, 5, p + 'b', { STR: 2, CRN: 1 });
    a(p + 'd', W, `Bridge ${n}: deck slab`, 7, p + 'c', { STR: 2 });
    a(p + 'e', W, `Bridge ${n}: approach slabs`, 4, p + 'd', { STR: 1, HAUL: 1 });
  });
  // the bridge on a segment must be open before that segment's base course
  acts.find(x => x.id === 'S2B')!.preds.push({ id: 'BR1e', type: 'FS', lag: 0 });
  acts.find(x => x.id === 'S4B')!.preds.push({ id: 'BR2e', type: 'FS', lag: 0 });
  a('H010', M, 'Final inspection and snag list', 3, ids(6, n => `S${n}M`).concat(['BR1e', 'BR2e']).join(','), { SGN: 1 });
  a('H020', M, 'Handover to road authority', 0, 'H010');
  return {
    name: 'Highway upgrade (sample)', cal: 'wd6', acts, currency: 'USD', dayCost: 12000, deadlineWd: 85, penaltyPerDay: 20000,
    note: 'Synthetic. Six road segments and two bridges: earthworks, drainage, pavement layers, signage. One paving crew and a shared compactor pool.',
    resources: [res('EXC', 'Excavators', 6, 650), res('HAUL', 'Haul trucks', 12, 380), res('CMP', 'Compactors', 3, 520), res('PAV', 'Paver crew', 1, 2400), res('DRN', 'Drainage crew', 2, 900),
      res('STR', 'Structures crew', 4, 1500), res('SGN', 'Signage crew', 3, 700), res('CRN', 'Mobile crane', 1, 1700)],
  };
}

function tower(): SampleSpec {
  const { acts, a } = plan('wd5');
  const SUB = 'Substructure', FL = 16;
  a('SB10', SUB, 'Notice to proceed', 0);
  a('SB20', SUB, 'Excavation and shoring', 14, 'SB10', { CIV: 4 });
  a('SB30', SUB, 'Bored piling', 12, 'SB20:SS+4', { CIV: 2 }, { crash: [3, 5200] });
  a('SB40', SUB, 'Pile caps and raft reinforcement', 6, 'SB30', { RBR: 2 });
  a('SB50', SUB, 'Raft pour', 3, 'SB40', { CON: 2 });
  a('SB60', SUB, 'Basement walls and slabs', 12, 'SB50', { FWK: 2, RBR: 1, CON: 1, TWC: 1 });
  a('SB70', SUB, 'Core to ground level', 5, 'SB60', { FWK: 2, RBR: 1, TWC: 1 });
  for (let n = 1; n <= FL; n++) {
    const f = 'F' + String(n).padStart(2, '0'), W = `Floor ${n}`;
    a(f + 'W', W, `Floor ${n}: formwork`, 3, n === 1 ? 'SB70' : `F${String(n - 1).padStart(2, '0')}P`, { TWC: 1, FWK: 2 }, { crash: n % 4 === 0 ? [1, 2400] : undefined });
    a(f + 'R', W, `Floor ${n}: reinforcement`, 2, f + 'W:SS+2', { TWC: 1, RBR: 2 });
    a(f + 'P', W, `Floor ${n}: concrete pour and cure`, 2, `${f}R,${f}W`, { CON: 2 });
    a(f + 'M', W, `Floor ${n}: MEP rough-in`, 4, `F${String(Math.min(n + 2, FL)).padStart(2, '0')}P:FS+1`, { MEP: 2 });
    a(f + 'A', W, `Floor ${n}: facade panels`, 3, `F${String(Math.min(n + 3, FL)).padStart(2, '0')}P:FS+1`, { FAC: 1, TWC: 1 }, { cal: 'wd6' });
    a(f + 'D', W, `Floor ${n}: partitions and boards`, 3, f + 'M:SS+2', { DRY: 2 });
    a(f + 'X', W, `Floor ${n}: finishes and fit-out`, 5, `${f}D,${f}A`, { FIN: 3 });
  }
  const RF = 'Roof and plant', top = 'F' + FL;
  a('RF10', RF, 'Roof slab and plant room', 6, top + 'P', { FWK: 2, CON: 1, TWC: 1 });
  a('RF20', RF, 'Lifts installation', 15, top + 'P:FS+3', { MEP: 2 }, { crash: [4, 3600] });
  a('RF30', RF, 'Chillers and plant installation', 8, 'RF10', { MEP: 2, TWC: 1 });
  a('RF40', RF, 'BMS and fire alarm', 8, `RF30,${top}X`, { MEP: 2 });
  a('RF50', RF, 'Commissioning of building services', 10, 'RF40,RF20', { MEP: 2 });
  a('RF60', RF, 'Fire and life safety testing', 4, 'RF50', { MEP: 1 });
  a('RF70', RF, 'Authority inspection', 3, 'RF60', {});
  a('RF99', RF, 'Practical completion', 0, 'RF70');
  return {
    name: 'High-rise building (sample)', cal: 'wd5', acts, currency: 'USD', dayCost: 15000, deadlineWd: 200, penaltyPerDay: 40000,
    note: 'Synthetic. Sixteen-floor tower: substructure, a repeating floor cycle on one tower crane, facade, lifts, building services, commissioning.',
    resources: [res('TWC', 'Tower crane', 1, 1500), res('FWK', 'Formwork crews', 3, 900), res('RBR', 'Rebar crews', 2, 800), res('CON', 'Concrete gangs', 2, 950), res('MEP', 'MEP crews', 4, 700),
      res('DRY', 'Drywall crews', 3, 600), res('FAC', 'Facade crews', 2, 1100), res('FIN', 'Finishing crews', 4, 550), res('CIV', 'Civil crews', 4, 700)],
  };
}

function hospital(): SampleSpec {
  const { acts, a } = plan('wd5');
  const H = 'Whole building';
  a('H010', H, 'Notice to proceed', 0);
  a('H020', H, 'Mobilise, hoarding and dust barriers', 4, 'H010', { DEM: 1 });
  a('H030', H, 'Temporary services and decant plan', 5, 'H020', { MEP: 2 });
  const zones = ['Emergency department', 'Operating theatres', 'Inpatient wards', 'Imaging and laboratory', 'Pharmacy and sterile services'];
  zones.forEach((zn, i) => {
    const z = 'Z' + (i + 1), W = zn;
    a(z + 'DM', W, `${zn}: strip-out`, 4, i === 0 ? 'H030' : `Z${i}MR`, { DEM: 3 });
    a(z + 'MR', W, `${zn}: MEP first fix`, 8 + (i % 2), z + 'DM', { MEP: 4 }, { crash: [2, 2200] });
    a(z + 'MG', W, `${zn}: medical gas pipework`, 5, `${z}DM,${z}MR:SS+2`, { MGS: 2 });
    a(z + 'DW', W, `${zn}: partitions and ceiling grid`, 6, z + 'MR:SS+4', { DRY: 3 });
    a(z + 'I1', W, `${zn}: infection-control inspection before closing ceilings`, 1, `${z}MR,${z}MG,${z}DW`, { ICO: 1 });
    a(z + 'CL', W, `${zn}: ceiling tiles and flooring`, 5, `${z}DW,${z}I1`, { CEI: 3 });
    a(z + 'PT', W, `${zn}: painting`, 4, z + 'CL:SS+2', { PNT: 3 });
    a(z + 'MS', W, `${zn}: MEP second fix`, 7, z + 'CL:SS+1', { MEP: 4 });
    a(z + 'EQ', W, `${zn}: medical equipment installation`, 6, `${z}PT,${z}MS`, { EQP: 3 });
    a(z + 'TC', W, `${zn}: test and commissioning`, 5, `${z}EQ,${z}MG`, { COM: 2 }, { crash: [1, 2600] });
    a(z + 'I2', W, `${zn}: final infection control and clinical sign-off`, 2, z + 'TC', { ICO: 1 });
  });
  a('H040', H, 'Fire alarm integration', 8, ids(5, n => `Z${n}MS`).join(','), { MEP: 2, COM: 1 });
  a('H050', H, 'Nurse call and IT cabling', 10, 'Z1MR,Z3MR', { MEP: 2 });
  a('H060', H, 'Whole-building commissioning', 6, ids(5, n => `Z${n}TC`).concat(['H040', 'H050']).join(','), { COM: 2 });
  a('H070', H, 'Regulatory inspection', 4, 'H060', {});
  a('H080', H, 'Staff training and familiarisation', 5, 'H060', { EQP: 1 });
  a('H099', H, 'Handover to the hospital', 0, ids(5, n => `Z${n}I2`).concat(['H070', 'H080']).join(','));
  return {
    name: 'Hospital fit-out (sample)', cal: 'wd5', acts, currency: 'USD', dayCost: 9000, deadlineWd: 120, penaltyPerDay: 22000,
    note: 'Synthetic. Five clinical zones fitted out in sequence with infection-control hold points, medical gas, equipment installation and commissioning.',
    resources: [res('DEM', 'Strip-out crew', 3, 480), res('MEP', 'MEP crews', 6, 650), res('MGS', 'Medical gas crew', 2, 900), res('DRY', 'Drywall crews', 4, 550), res('CEI', 'Ceiling and flooring crews', 4, 520),
      res('PNT', 'Painters', 3, 480), res('EQP', 'Equipment installers', 3, 800), res('ICO', 'Infection control officer', 1, 700), res('COM', 'Commissioning engineers', 2, 850)],
  };
}

function datacentre(): SampleSpec {
  const { acts, a } = plan('wd5');
  const S = 'Site and shell';
  a('DC10', S, 'Notice to proceed', 0);
  a('DC20', S, 'Site preparation and earthworks', 15, 'DC10', { CIV: 6 }, { cal: 'wd6' });
  a('DC30', S, 'Foundations and slab', 18, 'DC20', { CIV: 6 }, { cal: 'wd6', crash: [4, 5200] });
  a('DC40', S, 'Structural steel halls 1 and 2', 20, 'DC30:SS+8', { STL: 3, CRN: 1 });
  a('DC50', S, 'Structural steel halls 3 and 4', 20, 'DC40:SS+10', { STL: 3, CRN: 1 });
  a('DC60', S, 'Roof deck and envelope', 18, 'DC40:FS+2', { ROOF: 2, CRN: 1 });
  a('DC70', S, 'High-voltage utility connection', 40, 'DC20:SS+3', { ELE: 2 });
  a('DC80', S, 'Water and fibre entries', 15, 'DC30', { CIV: 2 });
  const C = 'Central plant';
  a('CP10', C, 'Generators set on pads', 10, 'DC30', { CRN: 1, ELE: 4 });
  a('CP20', C, 'High-voltage switchgear installation', 10, 'DC60,DC70:FF-10', { ELE: 4 });
  a('CP30', C, 'Chiller plant installation', 12, 'DC60', { MEC: 4, CRN: 1 });
  a('CP40', C, 'Fuel system installation', 8, 'CP10', { MEC: 2 });
  a('CP50', C, 'Power monitoring and building management backbone', 10, 'CP20,CP30', { ELE: 2, CAB: 2 });
  for (let h = 1; h <= 4; h++) {
    const q = 'H' + h, W = 'Data hall ' + h;
    a(q + 'F', W, `Hall ${h}: raised floor and containment`, 10, h === 1 ? 'DC60' : `H${h - 1}F:SS+8`, { CIV: 3 });
    a(q + 'U', W, `Hall ${h}: UPS and battery installation`, 8, `${q}F,CP20`, { ELE: 4 });
    a(q + 'P', W, `Hall ${h}: PDU and busway`, 8, q + 'U:SS+2', { ELE: 4 });
    a(q + 'K', W, `Hall ${h}: cooling units and piping`, 10, `${q}F,CP30`, { MEC: 4 });
    a(q + 'C', W, `Hall ${h}: structured cabling`, 8, q + 'F:FS+3', { CAB: 3 });
    a(q + 'T3', W, `Hall ${h}: level 3 testing`, 4, `${q}U,${q}K`, { CXA: 2 });
    a(q + 'T4', W, `Hall ${h}: level 4 functional testing`, 5, `${q}T3,${q}P,${q}C`, { CXA: 2 });
    a(q + 'T5', W, `Hall ${h}: level 5 integrated systems test`, 6, q + 'T4', { CXA: 3, ELE: 2 }, { crash: [2, 3800] });
    a(q + 'R', W, `Hall ${h} ready for service`, 0, q + 'T5');
  }
  const G = 'Commissioning and handover';
  a('CM10', G, 'Generator load bank test', 4, 'CP10,CP40,H1T4', { CXA: 2 });
  a('CM20', G, 'Utility failover test', 3, 'CM10,DC70', { CXA: 2 });
  a('CM30', G, 'Security and building management integration', 10, 'CP50', { CAB: 2, ELE: 2 });
  a('CM40', G, 'Client acceptance', 5, 'CM20,CM30,H1R,H2R,H3R,H4R', { CXA: 2 });
  a('CM99', G, 'Ready for service', 0, 'CM40');
  return {
    name: 'Data-centre build (sample)', cal: 'wd5', acts, currency: 'USD', dayCost: 22000, deadlineWd: 140, penaltyPerDay: 60000,
    note: 'Synthetic. Shell, central plant, four data halls with a five-level commissioning ladder, utility connection with a long lead.',
    resources: [res('CIV', 'Civil crews', 8, 700), res('STL', 'Steel erectors', 3, 900), res('CRN', 'Cranes', 2, 1700), res('ROOF', 'Roofing crews', 2, 700), res('ELE', 'Electricians', 10, 650),
      res('MEC', 'Mechanical fitters', 6, 650), res('CAB', 'Cabling crews', 4, 600), res('CXA', 'Commissioning agents', 3, 950)],
  };
}

function software(): SampleSpec {
  const { acts, a } = plan('wd5');
  const P = 'Programme';
  a('M010', P, 'Release kickoff', 0);
  a('I10', P, 'CI/CD pipeline upgrade', 8, 'M010', { OPS: 2 });
  a('I20', P, 'Infrastructure as code for the new environment', 6, 'M010', { OPS: 1 });
  a('I30', P, 'Data migration scripts', 7, 'M010', { BE: 1 });
  const epics = ['Single sign-on', 'Billing', 'Reporting', 'Mobile app', 'Partner API', 'Admin console'];
  epics.forEach((ep, i) => {
    const e = 'E' + (i + 1), W = 'Epic: ' + ep;
    a(e + 'D', W, `${ep}: design and specification`, 5, i === 0 ? 'M010' : `E${i}D:SS+3`, { DES: 1 });
    a(e + 'B', W, `${ep}: backend implementation`, 10 + (i % 3), e + 'D', { BE: 2 }, { crash: i % 2 ? [3, 1800] : undefined });
    a(e + 'F', W, `${ep}: frontend implementation`, 8, `${e}D:FS+1,${e}B:SS+4`, { FE: 2 });
    a(e + 'U', W, `${ep}: unit and integration tests`, 4, e + 'B', { BE: 1, QA: 1 });
    a(e + 'Q', W, `${ep}: QA test cycle`, 5, `${e}F,${e}U`, { QA: 2 });
    a(e + 'X', W, `${ep}: bug fixing`, 4, e + 'Q', { BE: 1, FE: 1 });
    a(e + 'T', W, `${ep}: documentation`, 3, e + 'Q:SS+2', { DOC: 1 });
  });
  const R = 'Release train', fix = ids(6, n => `E${n}X`).join(',');
  a('R10', R, 'Feature freeze', 0, fix);
  a('R20', R, 'Regression test', 6, 'R10', { QA: 3 });
  a('R30', R, 'Performance and load test', 4, 'R10,I10', { QA: 1, OPS: 1 });
  a('R40', R, 'Security review and penetration test', 5, 'R10', { SEC: 1 });
  a('R50', R, 'Staging deployment and smoke test', 2, 'R20,I20,I30', { OPS: 2 });
  a('R55', R, 'Migration dry run', 3, 'R50', { OPS: 1, BE: 1 });
  a('R60', R, 'User acceptance with pilot customers', 6, 'R50,R30', { QA: 2 }, { crash: [2, 1500] });
  a('R70', R, 'Release candidate fixes', 3, 'R60,R40,R55', { BE: 2, FE: 1 });
  a('R80', R, 'Go / no-go decision', 0, 'R70');
  a('R90', R, 'Production release', 1, 'R80', { OPS: 2 });
  a('R95', R, 'Hypercare', 10, 'R90', { BE: 1, FE: 1, OPS: 1 });
  return {
    name: 'Software release (sample)', cal: 'wd5', acts, currency: 'USD', dayCost: 6000, deadlineWd: 85, penaltyPerDay: 8000,
    note: 'Synthetic. Six feature epics through design, build, QA and bug fixing into one release train with a go / no-go gate and hypercare.',
    resources: [res('BE', 'Backend engineers', 5, 600), res('FE', 'Frontend engineers', 4, 550), res('QA', 'QA engineers', 3, 450), res('OPS', 'DevOps engineers', 2, 650),
      res('DES', 'Designers', 2, 500), res('SEC', 'Security reviewer', 1, 700), res('DOC', 'Technical writer', 1, 400)],
  };
}

const START_MS = Date.UTC(2027, 0, 4, 8); // Monday
const sd = (ms: number): string => { const d = new Date(ms), p = (n: number) => String(n).padStart(2, '0'); return `${p(d.getUTCMonth() + 1)}/${p(d.getUTCDate())}/${p(d.getUTCFullYear() % 100)}  ${p(d.getUTCHours())}:00:00`; };

// the same plan as a Spider-shaped JSON (8 h days, lags in days, resources with Number = capacity, a WBS of one level)
function spiderDoc(s: SampleSpec): Record<string, any> {
  const cals: CalKey[] = [...new Set([s.cal, ...s.acts.map(x => x.cal)])];
  const hrs = (days: number[]): Record<string, string> => Object.fromEntries(days.map(d => [DAYNAME[d - 1], '8']));
  const rows = (code: string, days: number[]) => days.flatMap(n => [['8:00', '12:00'], ['13:00', '17:00']].map(([st, f]) => ({ WeekCode: code, DayNumber: String(n), Start: st, Fin: f })));
  const wbs = [...new Set(s.acts.map(x => x.wbs))], wcode = new Map(wbs.map((w, i) => [w, 'W' + (i + 1)]));
  const code = (c: CalKey): string => SP[c].code, calc = new Map(s.acts.map(x => [x.id, code(x.cal)]));
  const TYPE_SF: Record<string, string> = { FS: 'Finish-Start', SS: 'Start-Start', FF: 'Finish-Finish', SF: 'Start-Finish' };
  return {
    project: { Code: 'SAMPLE', Name: s.name, CurTime: String(START_MS / 1000) },
    weeks: cals.map(c => ({ Code: 'W' + code(c), Name: CAL_NAME[c], MeanWorkDay: '8', WorkDays: String(SP[c].days.length), WorkHours: String(8 * SP[c].days.length), ...hrs(SP[c].days) })),
    days: cals.flatMap(c => rows('W' + code(c), SP[c].days)),
    calendars: cals.map(c => ({ Code: code(c), Name: CAL_NAME[c], MeanWorkDay: '8', WorkDays: String(SP[c].days.length), WorkHours: String(8 * SP[c].days.length), ...(c === s.cal ? { Main: 'Main' } : {}), WeekCode: 'W' + code(c), ...hrs(SP[c].days) })),
    excepts: [], calendarsExcepts: [], obsCont: [{ Calen: code(s.cal), AsapStart: sd(START_MS) }],
    activities: s.acts.map(x => ({ Code: x.id, Name: x.name, Calen: code(x.cal), DPH: x.dur ? 'Duration' : 'Milestone', ...(x.dur ? { DurPlan: String(x.dur * 8) } : {}) })),
    links: s.acts.flatMap(x => x.preds.map(p => ({ PredCode: p.id, SuccCode: x.id, TypeSF: TYPE_SF[p.type], LagType: 'Time', ...(p.lag ? { Lag: String(p.lag), LagUnit: 'Day' } : {}), Calen: calc.get(p.id), f_UseInSched: 'Yes', f_ResourLink: 'No' }))),
    resources: s.resources.map(r => ({ Code: r.id, Name: r.name, Number: String(r.cap), Calen: code(s.cal) })),
    resourcesCosts: s.resources.map(r => ({ ResCode: r.id, Hour: String(r.rate / 8) })),
    assigns: s.acts.flatMap(x => Object.entries(x.req).map(([r, n]) => ({ OperCode: x.id, ResCode: r, Number: String(n), Load: '100' }))),
    wbs: [{ Code: 'WBS' }], wbsCont: wbs.map(w => ({ StructCode: 'WBS', Code: wcode.get(w), Name: w, Level: '1' })), wbsObjects: s.acts.map(x => ({ StructCode: 'WBS', ObjCode: x.id, ParentCode: wcode.get(x.wbs) })),
  };
}

function engineProject(s: SampleSpec): Record<string, any> {
  const sum = s.acts.reduce((t, x) => t + x.dur + x.preds.reduce((q, p) => q + Math.max(0, p.lag), 0), 0), horizon = Math.ceil(sum * 1.5) + 60;
  const used: CalKey[] = [...new Set([s.cal, ...s.acts.map(x => x.cal)])];
  return {
    key: 'custom', name: s.name, unit: 'wd', horizon, defaultCal: s.cal,
    calendars: Object.fromEntries(used.map(c => [c, makeCalendar(c, CAL_NAME[c], WEEK[c], 0, horizon)])),
    resources: s.resources.map((r, i) => ({ ...r, color: ['#3E7CB1', '#2F6B4F', '#C88A2D', '#7D5BA6', '#B5473A', '#3A8F8A', '#8A6D3B', '#5B6FA6', '#B04A5A'][i % 9] })),
    activities: s.acts.map(x => ({ ...x, preds: x.preds.map(p => ({ ...p })) })),
  };
}

const ZONE_M = 170;
// The design canvas's demo: 13 zones, 258 activities, 4 crews on a 6-day week. Piers 9 to 12 run longer, so the critical path crosses them and the deck pours.
function harbour(): SampleSpec {
  const { acts, a } = plan('wd6');
  const G = 'Site and procurement';
  a('A0010', G, 'Notice to proceed', 0);
  a('A0020', G, 'Mobilise site compound', 8, 'A0010');
  a('A0030', G, 'Traffic management approval', 12, 'A0010');
  a('A0040', G, 'Repair method statement review', 10, 'A0010');
  a('A0050', G, 'Order bearings batch 1', 5, 'A0040');
  a('A0060', G, 'Order bearings batch 2', 5, 'A0040');
  a('A0070', G, 'Bearing delivery batch 1', 30, 'A0050');
  a('A0080', G, 'Bearing delivery batch 2', 45, 'A0060');
  for (let z = 1; z <= 13; z++) {
    const Z = 'Zone ' + z, id = (n: string) => 'A' + z + n, long = z >= 9 && z <= 12 ? 2 : 0, prev = z > 1 ? 'A' + (z - 1) + '010' : 'A0020,A0030';
    a(id('010'), Z, `Clear ground · Zone ${z}`, z === 1 ? 14 : 4, prev);
    a(id('020'), Z, `Access handover zone ${z}`, 0, id('010'));
    a(id('030'), Z, `Erect scaffold pier ${z}`, 6 + long, id('020'), { SCF: 1 }, { crash: [2, 3500] });
    a(id('040'), Z, `Core sampling pier ${z}`, 2, id('030'));
    a(id('050'), Z, `Pile cap rework after cores pier ${z}`, 5 + long, id('040'), { CON: 1 });
    a(id('060'), Z, `Pile cap formwork pier ${z}`, 4, id('050'), { CON: 1 });
    a(id('070'), Z, `Pile cap pour pier ${z}`, 2, id('060'), { CON: 1 });
    a(id('080'), Z, `Cure pile cap pier ${z}`, 7, id('070'), { CUR: 1 });
    a(id('090'), Z, `Concrete repair span ${z}`, 8 + long, id('080'), { CON: 1 }, { crash: [2, 6000] });
    a(id('100'), Z, 'Deck pour, stage 1', 3, id('090'), { CON: 1 });
    a(id('110'), Z, 'Deck pour, stage 2', 3, id('100') + ':SS+2', { CON: 1 });
    a(id('120'), Z, `Cure deck zone ${z}`, 10, id('110'), { CUR: 1 });
    a(id('410'), Z, `Jack deck pier ${z}`, 2, `${id('120')},${z <= 6 ? 'A0070' : 'A0080'}`, { BRG: 1 });
    a(id('420'), Z, `Remove old bearings pier ${z}`, 2, id('410'), { BRG: 1 });
    a(id('430'), Z, `Prepare bearing plinth pier ${z}`, 2, id('420'), { BRG: 1 });
    a(id('440'), Z, 'Bearing replacement', 3, id('430'), { BRG: 1 }, { crash: [1, 9000] });
    a(id('450'), Z, `Lower deck pier ${z}`, 1, id('440'), { BRG: 1 });
    a(id('460'), Z, `Strike scaffold pier ${z}`, 3, id('450'), { SCF: 1 });
    a(id('470'), Z, `Zone ${z} complete`, 0, id('460'));
  }
  // S10: chainage from and to, as a P6 file carries them in UDFs. Each zone is one span of 170 m; milestones in a zone keep theirs, the chart leaves them off by duration
  for (const x of acts) { const z = /^Zone (\d+)$/.exec(x.wbs); if (z) x.uf = { TC_START: (+z[1] - 1) * ZONE_M, TC_FINISH: +z[1] * ZONE_M }; }
  const all = Array.from({ length: 13 }, (_, i) => 'A' + (i + 1) + '470').join(',');
  a('A0090', G, 'Demobilise site compound', 6, all);
  a('A0100', G, 'As-built records', 8, all);
  a('A0110', G, 'Practical completion', 0, 'A0090,A0100');
  return {
    name: 'Harbour Viaduct (sample)', cal: 'wd6', acts, currency: 'USD', dayCost: 28000, deadlineWd: 320, penaltyPerDay: 45000,
    note: 'Synthetic. A 13-zone viaduct refurbishment: pile caps, concrete repair, deck pours and two bearing batches, shared by scaffold, concrete, curing and bearing crews on a 6-day week.',
    resources: [res('SCF', 'Scaffold crew', 3, 6500), res('CON', 'Concrete crew', 3, 8200), res('CUR', 'Curing crew', 4, 2800), res('BRG', 'Bearing crew', 1, 9400)],
  };
}

export const SAMPLE_BUILDERS: Record<string, () => SampleSpec> = { offshore, refinery, road, tower, hospital, datacentre, software, harbour };
export const SPIDER_SAMPLES: string[] = ['refinery', 'tower', 'datacentre'];

/** key -> a fresh engine project; the Spider samples carry project.spiderSource. Throws on an unknown key. */
export function buildSample(key: string, opts: { enrich?: boolean } = {}): Record<string, any> {
  const make = SAMPLE_BUILDERS[key];
  if (!make) throw new Error('Unknown sample project: ' + key);
  const s = make();
  let project: Record<string, any>;
  if (SPIDER_SAMPLES.includes(key)) {
    ({ project } = spiderToProject(spiderDoc(s), {}));
    const by = new Map(s.acts.map(x => [x.id, x]));
    for (const a of project.activities) a.crash = by.get(a.id)?.crash ?? null;
  } else project = engineProject(s);
  Object.assign(project, { name: s.name, currency: s.currency, dayCost: s.dayCost, deadlineWd: s.deadlineWd, penaltyPerDay: s.penaltyPerDay, note: s.note });
  if (key === 'harbour') { // the chart opens drawn: series by crew, like the board's legend by trade
    const chart = deriveChart(project, { name: 'Harbour Viaduct, time-chainage', keys: { start: 'TC_START', finish: 'TC_FINISH' } });
    project.ext = { F72: { ...toF72(chart), series: 'res', seriesStyle: {} }, TLC: addChart({ charts: [] }, chart).lib };
  }
  return opts.enrich ? enrichDemoProject(project, key, { chartName: s.name + ' — Time x Location', locUnit: key === 'tower' ? 'floor' : 'zone', stepSpan: key === 'tower' ? 1 : 100 }) : project;
}
