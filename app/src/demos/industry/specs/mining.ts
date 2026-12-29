// Mining (pit and plant): open-pit pre-strip by benches, haul roads, a 6 Mtpa concentrator built area by area, tailings storage and site
// infrastructure, then commissioning to first concentrate. Invented project, place and people (no client data).
import type { IndustrySpec } from '../build.ts';
const benches = Array.from({ length: 8 }, (_, i) => `Bench ${1100 - i * 10} mRL`);
const plant = ['Primary crusher', 'Stockpile and reclaim', 'Grinding (SAG and ball mill)', 'Flotation', 'Thickening', 'Concentrate filter and load-out', 'Reagents', 'Process water and air'];
const spec: IndustrySpec = {
  id: 'mining', file: 'Ironbark_Mine', code: 'IBR', name: 'Ironbark Ridge Pit and Concentrator', industry: 'Mining (pit and plant)', place: 'Ironbark Ridge', planner: 'T. Ishikawa',
  description: 'Open-pit pre-strip (8 benches), haul roads, 6 Mtpa copper concentrator in 8 areas, tailings starter embankment, power and camp.',
  durScale: 2.2, start: '2025-03-10', calendar: { name: 'Mine roster 7 x 11 h', days: [0, 1, 2, 3, 4, 5, 6], shifts: [['6:00', '11:30'], ['12:00', '17:30']] },
  holidays: [['2025-12-25']],
  resources: [
    { code: 'OPR', name: 'Mobile plant operator', kind: 'Labour', number: 40, rate: 58 }, { code: 'MEC', name: 'Mechanical fitter', kind: 'Labour', number: 36, rate: 70 },
    { code: 'ELE', name: 'Electrician', kind: 'Labour', number: 26, rate: 72 }, { code: 'STL', name: 'Structural erector', kind: 'Labour', number: 24, rate: 66 },
    { code: 'CIV', name: 'Civil operative', kind: 'Labour', number: 34, rate: 44 }, { code: 'TRK', name: 'Haul truck 180 t', kind: 'Equipment', number: 8, rate: 420 },
    { code: 'SHV', name: 'Hydraulic shovel', kind: 'Equipment', number: 2, rate: 980 }, { code: 'DRL', name: 'Blast-hole drill', kind: 'Equipment', number: 2, rate: 360 },
    { code: 'CRN', name: 'Crawler crane 300 t', kind: 'Equipment', number: 1, rate: 610 }, { code: 'DOZ', name: 'Dozer D10', kind: 'Equipment', number: 3, rate: 300 },
    { code: 'VND', name: 'Equipment vendor team', kind: 'Subcontract', number: 3, rate: 420 },
  ],
  materials: [
    { code: 'EXP', name: 'Bulk emulsion explosive', unit: 't', price: 1150 }, { code: 'C32', name: 'Concrete C32', unit: 'm3', price: 205 },
    { code: 'STE', name: 'Structural steel', unit: 't', price: 3900 }, { code: 'PIP', name: 'Process piping', unit: 'm', price: 160 },
    { code: 'CBL', name: 'Power cable', unit: 'm', price: 42 },
  ],
  crews: [{ code: 'LOAD', name: 'Load and haul fleet', members: [['SHV', 1], ['TRK', 4], ['OPR', 5]] }, { code: 'ERECT', name: 'Steel erection crew', members: [['STL', 6], ['CRN', 1]] }],
  pools: [{ code: 'DRILL', name: 'Blast-hole drill', members: ['DRL'] }],
  areas: [
    { code: 'PRE', name: 'Early works', risk: 'low', steps: [
      { code: 'MA', name: 'Mining approval granted', milestone: true },
      { code: 'CLR', name: 'Clearing and topsoil stockpiles', dur: 25, qty: [180, 'ha'], res: [['DOZ', 2], ['OPR', 2]] },
      { code: 'CMP', name: 'Construction camp (450 beds)', dur: 40, res: [['CIV', 8]], fix: 6400000, after: [['CLR', 'SS', 5]] },
      { code: 'PWR', name: 'Power line and main substation', dur: 70, qty: [22000, 'm'], res: [['ELE', 6]], mats: [['CBL', 1]], fix: 2100000, risk: 'high', after: [['CLR', 'SS', 10]] },
    ] },
    { code: 'PIT', name: 'Pit pre-strip', after: [['PRE', 'SS', 20]], units: { names: benches, code: 'B{n}' }, flow: { type: 'FS', lag: 0 }, steps: [
      { code: 'DRB', name: 'Drill and blast', dur: 8, qty: [410, 't'], pool: ['DRILL', 2], res: [['OPR', 2]], mats: [['EXP', 1]], risk: 'med' },
      { code: 'LAH', name: 'Load and haul waste', dur: 12, qty: [1.6, 'Mt'], crew: ['LOAD', 2], risk: 'high', after: [['DRB', 'SS', 4]] },
    ] },
    { code: 'HRD', name: 'Haul roads and ROM pad', after: [['PRE', 'SS', 25]], risk: 'med', steps: [
      { code: 'HR1', name: 'Pit-to-crusher haul road', dur: 30, qty: [3.2, 'km'], res: [['DOZ', 1], ['OPR', 3]], fix: 450000 },
      { code: 'ROM', name: 'ROM pad and crusher wall fill', dur: 25, res: [['DOZ', 1], ['TRK', 2], ['OPR', 4]], after: [['HR1', 'SS', 10]] },
      { code: 'HR2', name: 'Pit-to-waste dump road', dur: 20, qty: [2.1, 'km'], res: [['DOZ', 1], ['OPR', 2]], fix: 280000, after: [['HR1', 'FS', 0]] },
    ] },
    { code: 'PLT', name: 'Concentrator', after: [['PRE', 'SS', 30]], units: { names: plant, code: 'A{n}' }, flow: { type: 'SS', lag: 12 }, steps: [
      { code: 'CIV', name: 'Foundations and concrete', dur: 25, qty: [900, 'm3'], res: [['CIV', 8]], mats: [['C32', 1.03]] },
      { code: 'STL', name: 'Structural steel erection', dur: 22, qty: [380, 't'], crew: ['ERECT', 1], mats: [['STE', 1]], after: [['CIV', 'SS', 15]] },
      { code: 'MEC', name: 'Mechanical equipment installation', dur: 28, res: [['MEC', 8], ['VND', 1]], fix: 1800000, risk: 'high', after: [['STL', 'SS', 10]] },
      { code: 'PIP', name: 'Piping', dur: 20, qty: [2400, 'm'], res: [['MEC', 4]], mats: [['PIP', 1]], after: [['MEC', 'SS', 10]] },
      { code: 'ELE', name: 'Electrical and instrumentation', dur: 24, qty: [18000, 'm'], res: [['ELE', 6]], mats: [['CBL', 1]], after: [['MEC', 'SS', 12]] },
      { code: 'PCM', name: 'Pre-commissioning and punch list', dur: 8, res: [['MEC', 2], ['ELE', 2]], after: [['PIP'], ['ELE']] },
    ] },
    { code: 'TSF', name: 'Tailings storage facility', after: [['PRE', 'SS', 15]], risk: 'high', steps: [
      { code: 'FDN', name: 'Starter embankment foundation', dur: 30, res: [['DOZ', 1], ['OPR', 3], ['CIV', 4]] },
      { code: 'EMB', name: 'Starter embankment to RL 1060', dur: 60, qty: [1.1, 'Mm3'], res: [['TRK', 2], ['DOZ', 1], ['OPR', 4]], fix: 900000 },
      { code: 'LIN', name: 'Basin liner and decant', dur: 25, res: [['CIV', 8]], fix: 1700000, after: [['EMB', 'SS', 30]] },
    ] },
    { code: 'INF', name: 'Site infrastructure', after: [['PRE', 'SS', 30]], risk: 'low', steps: [
      { code: 'WTR', name: 'Raw water bore field and pipeline', dur: 35, qty: [9000, 'm'], res: [['CIV', 6]], mats: [['PIP', 1]] },
      { code: 'WSH', name: 'Mine workshop and warehouse', dur: 40, res: [['STL', 6], ['CIV', 4]], fix: 3200000, after: [] },
      { code: 'ADM', name: 'Administration and laboratory buildings', dur: 30, res: [['CIV', 6]], fix: 2100000, after: [['WSH', 'SS', 10]] },
      { code: 'FUE', name: 'Fuel farm and explosives magazine', dur: 25, res: [['MEC', 4]], fix: 1400000, after: [] },
      { code: 'COMMS', name: 'Site communications and fibre', dur: 20, qty: [16000, 'm'], res: [['ELE', 3]], mats: [['CBL', 1]], after: [] },
    ] },
    { code: 'COM', name: 'Commissioning', risk: 'high', steps: [
      { code: 'DRY', name: 'Dry commissioning', dur: 20, res: [['MEC', 8], ['ELE', 6]] },
      { code: 'WET', name: 'Wet commissioning on water', dur: 12, res: [['MEC', 6], ['ELE', 4]] },
      { code: 'ORE', name: 'First ore to crusher', milestone: true },
      { code: 'RMP', name: 'Ramp-up to 70 % nameplate', dur: 25, res: [['MEC', 6], ['OPR', 4]] },
      { code: 'FCC', name: 'First concentrate shipped', milestone: true },
    ] },
  ],
  ties: [
    ['PLT-A8-ELE', 'COM-DRY', 'FS', 0], ['PLT-A6-ELE', 'COM-DRY', 'FS', 0], ['PRE-PWR', 'COM-DRY', 'FS', 0], ['TSF-LIN', 'COM-WET', 'FS', 0],
    ['HRD-ROM', 'COM-ORE', 'FS', 0], ['PIT-B8-LAH', 'COM-ORE', 'FS', 0], ['PRE-CMP', 'PLT-A1-STL', 'FS', 0],
  ],
};
export default spec;
