// Pipeline: a 48 km, 24-inch gas transmission line built by one main spread in 12 sections, with trenchless crossings, block valve stations and
// hydrotest by test section. Invented project, place and people (no client data). Durations in working days, quantities per activity.
import type { IndustrySpec } from '../build.ts';
const pad = (n: number): string => String(n).padStart(2, '0');
const sections = Array.from({ length: 12 }, (_, i) => `KP ${i * 4}-${i * 4 + 4}`);
const spec: IndustrySpec = {
  id: 'pipeline', file: 'Tamarind_Pipeline', code: 'TGP', name: 'Tamarind 48 km Gas Pipeline', industry: 'Pipeline', place: 'Tamarind plains', planner: 'L. Moreau',
  description: '48 km x 24-inch gas line: 12 spread sections (clear, string, weld, coat, lower, backfill), 4 HDD crossings, 3 valve stations, hydrotest in 3 sections.',
  durScale: 1.4, start: '2025-06-02', calendar: { name: 'Spread week 6 x 10 h', days: [1, 2, 3, 4, 5, 6], shifts: [['6:30', '12:00'], ['12:30', '17:00']] },
  holidays: [['2025-12-25'], ['2025-12-26'], ['2026-01-01']],
  resources: [
    { code: 'OPR', name: 'Equipment operator', kind: 'Labour', number: 30, rate: 52 }, { code: 'WLD', name: 'Pipeline welder', kind: 'Labour', number: 18, rate: 92 },
    { code: 'HLP', name: 'Welder helper', kind: 'Labour', number: 18, rate: 40 }, { code: 'LAB', name: 'Pipeline labourer', kind: 'Labour', number: 40, rate: 34 },
    { code: 'SDB', name: 'Sideboom 90 t', kind: 'Equipment', number: 6, rate: 210 }, { code: 'EXC', name: 'Excavator 45 t', kind: 'Equipment', number: 5, rate: 170 },
    { code: 'DOZ', name: 'Dozer D8', kind: 'Equipment', number: 3, rate: 190 }, { code: 'AUT', name: 'Automatic welding spread', kind: 'Equipment', number: 1, rate: 640 },
    { code: 'HDD', name: 'HDD contractor', kind: 'Subcontract', number: 1, rate: 1600 }, { code: 'NDT', name: 'AUT inspection contractor', kind: 'Subcontract', number: 1, rate: 520 },
  ],
  materials: [
    { code: 'LP', name: 'Line pipe 24 in x 12.7 mm', unit: 'm', price: 290 }, { code: 'CTG', name: 'Field joint coating kit', unit: 'nr', price: 165 },
    { code: 'PAD', name: 'Padding sand', unit: 'm3', price: 21 }, { code: 'VLV', name: 'Block valve 24 in', unit: 'nr', price: 145000 },
  ],
  crews: [{ code: 'WELD', name: 'Mainline welding crew', members: [['WLD', 6], ['HLP', 6], ['SDB', 2], ['AUT', 1]] }, { code: 'DITCH', name: 'Ditching crew', members: [['EXC', 2], ['OPR', 2], ['LAB', 4]] }],
  pools: [{ code: 'SIDE', name: 'Sideboom', members: ['SDB'] }],
  areas: [
    { code: 'PRE', name: 'Pre-construction', risk: 'low', steps: [
      { code: 'ROW', name: 'Right-of-way handed over', milestone: true },
      { code: 'MOB', name: 'Spread mobilisation and pipe yard', dur: 15, res: [['LAB', 10], ['OPR', 4]], fix: 520000 },
      { code: 'WPQ', name: 'Welding procedure qualification', dur: 10, res: [['WLD', 4], ['NDT', 1]], risk: 'high', after: [['MOB', 'SS', 3]] },
    ] },
    { code: 'SPR', name: 'Mainline spread', after: [['PRE']], units: { names: sections, code: 'K{nn}' }, flow: { type: 'FS', lag: 0 }, steps: [
      { code: 'CLR', name: 'Clear and grade', dur: 4, qty: [4000, 'm'], res: [['DOZ', 1], ['OPR', 2], ['LAB', 4]] },
      { code: 'STR', name: 'Stringing and bending', dur: 4, qty: [4000, 'm'], res: [['SDB', 1], ['OPR', 2], ['LAB', 4]], mats: [['LP', 1.002]], after: [['CLR', 'SS', 2]] },
      { code: 'WLD', name: 'Mainline welding and AUT', dur: 6, qty: [334, 'nr'], crew: ['WELD', 1], res: [['NDT', 1]], risk: 'high', after: [['STR', 'SS', 2]] },
      { code: 'CTG', name: 'Field joint coating', dur: 5, qty: [334, 'nr'], res: [['LAB', 6]], mats: [['CTG', 1]], after: [['WLD', 'SS', 2]] },
      { code: 'DCH', name: 'Ditching', dur: 5, qty: [4000, 'm'], crew: ['DITCH', 1], after: [['CLR', 'FS', 0]] },
      { code: 'LWR', name: 'Lowering-in and tie-ins', dur: 4, qty: [4000, 'm'], pool: ['SIDE', 3], res: [['OPR', 3], ['LAB', 4]], after: [['CTG', 'FS', 0], ['DCH', 'FS', 0]] },
      { code: 'BKF', name: 'Padding, backfill and reinstatement', dur: 4, qty: [4000, 'm'], res: [['EXC', 1], ['DOZ', 1], ['LAB', 4]], mats: [['PAD', 0.6]], after: [['LWR', 'SS', 2]] },
    ] },
    { code: 'HDD', name: 'Trenchless crossings', after: [['PRE']], units: { names: ['Kalin river', 'Highway N4', 'Rail line', 'Wetland'], code: 'X{n}' }, flow: { type: 'FS', lag: 2 }, risk: 'high', steps: [
      { code: 'PLT', name: 'Pilot hole and reaming', dur: 12, res: [['HDD', 1]], fix: 280000 },
      { code: 'PUL', name: 'String fabrication and pull-back', dur: 6, res: [['HDD', 1], ['WLD', 2]], mats: [['LP', 650]], qty: [1, 'nr'] },
    ] },
    { code: 'VS', name: 'Block valve stations', after: [['PRE', 'SS', 20]], units: { names: ['BVS-1 (KP 12)', 'BVS-2 (KP 24)', 'BVS-3 (KP 36)'], code: 'V{n}' }, flow: { type: 'SS', lag: 10 }, steps: [
      { code: 'CIV', name: 'Station civils and fence', dur: 12, res: [['LAB', 6], ['EXC', 1]], fix: 90000 },
      { code: 'MEC', name: 'Valve set and piping', dur: 10, qty: [1, 'nr'], res: [['WLD', 2], ['HLP', 2]], mats: [['VLV', 1]] },
      { code: 'EIC', name: 'Actuator, SCADA and cathodic protection', dur: 8, res: [['OPR', 2]], fix: 140000 },
    ] },
    { code: 'TST', name: 'Hydrotest and commissioning', risk: 'med', units: { names: ['Test section 1 (KP 0-16)', 'Test section 2 (KP 16-32)', 'Test section 3 (KP 32-48)'], code: 'T{n}' }, flow: { type: 'FS', lag: 0 }, steps: [
      { code: 'HYD', name: 'Fill, hydrotest and dewater', dur: 8, res: [['LAB', 6], ['OPR', 2]], fix: 160000 },
      { code: 'DRY', name: 'Drying and caliper pig', dur: 5, res: [['LAB', 4]], fix: 70000 },
    ] },
    { code: 'FIN', name: 'Handover', steps: [
      { code: 'GAS', name: 'Nitrogen packing and gas-in', dur: 4, res: [['OPR', 2]], fix: 60000 },
      { code: 'RFSU', name: 'Ready for start-up', milestone: true },
    ] },
  ],
  ties: [
    ['SPR-K04-BKF', 'TST-T1-HYD', 'FS', 0], ['SPR-K08-BKF', 'TST-T2-HYD', 'FS', 0], ['SPR-K12-BKF', 'TST-T3-HYD', 'FS', 0],
    ['HDD-X1-PUL', 'TST-T1-HYD', 'FS', 0], ['HDD-X2-PUL', 'TST-T2-HYD', 'FS', 0], ['HDD-X4-PUL', 'TST-T3-HYD', 'FS', 0],
    ['VS-V3-EIC', 'FIN-GAS', 'FS', 0], ['PRE-WPQ', 'SPR-K01-WLD', 'FS', 0],
    ...[3, 6, 9].map((k, i) => [`SPR-K${pad(k)}-LWR`, `VS-V${i + 1}-MEC`, 'FS', 0]),
  ],
};
export default spec;
