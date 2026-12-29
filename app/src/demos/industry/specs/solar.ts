// Solar farm (power): 120 MWp single-axis tracker plant built in 12 power blocks, a 33/132 kV substation and the grid connection.
// Invented project, place and people (no client data). Durations in working days, quantities per activity, rates per hour.
import type { IndustrySpec } from '../build.ts';
const pad = (n: number): string => String(n).padStart(2, '0');
const blocks = Array.from({ length: 12 }, (_, i) => `Power block ${pad(i + 1)} (10 MWp)`);
const spec: IndustrySpec = {
  id: 'solar', file: 'Redgum_Solar', code: 'RGF', name: 'Redgum Flats Solar Farm 120 MWp', industry: 'Solar farm (power)', place: 'Redgum Flats', planner: 'A. Nkemelu',
  description: '120 MWp tracker plant, 12 power blocks with central inverter stations, 33/132 kV substation, 14 km overhead line connection.',
  start: '2025-04-07', calendar: { name: 'Field week 6 x 9.5 h', days: [1, 2, 3, 4, 5, 6], shifts: [['6:30', '11:30'], ['12:00', '16:30']] },
  holidays: [['2025-04-18'], ['2025-04-21'], ['2025-12-25'], ['2025-12-26']],
  resources: [
    { code: 'INS', name: 'Mechanical installer', kind: 'Labour', number: 60, rate: 36 }, { code: 'ELE', name: 'Electrician', kind: 'Labour', number: 28, rate: 55 },
    { code: 'CIV', name: 'Civil operative', kind: 'Labour', number: 20, rate: 38 }, { code: 'HVE', name: 'HV jointer', kind: 'Labour', number: 6, rate: 82 },
    { code: 'PDR', name: 'Pile driver', kind: 'Equipment', number: 4, rate: 160 }, { code: 'TEL', name: 'Telehandler', kind: 'Equipment', number: 6, rate: 58 },
    { code: 'TRN', name: 'Trencher', kind: 'Equipment', number: 2, rate: 120 }, { code: 'GRD', name: 'Grader', kind: 'Equipment', number: 1, rate: 130 },
    { code: 'SUB', name: 'Substation contractor', kind: 'Subcontract', number: 1, rate: 950 }, { code: 'OHL', name: 'Overhead line contractor', kind: 'Subcontract', number: 1, rate: 1100 },
  ],
  materials: [
    { code: 'PIL', name: 'Steel tracker piles', unit: 'nr', price: 62 }, { code: 'TRK', name: 'Tracker table', unit: 'nr', price: 1850 },
    { code: 'MOD', name: 'PV module 580 Wp', unit: 'nr', price: 118 }, { code: 'DCC', name: 'DC string cable', unit: 'm', price: 1.4 },
    { code: 'MVC', name: '33 kV cable', unit: 'm', price: 38 }, { code: 'INV', name: 'Inverter station 5 MVA', unit: 'nr', price: 410000 },
  ],
  crews: [{ code: 'PILE', name: 'Piling crew', members: [['PDR', 1], ['INS', 3]] }, { code: 'MODC', name: 'Module crew', members: [['INS', 8], ['TEL', 1]] }],
  pools: [{ code: 'TELE', name: 'Telehandler', members: ['TEL'] }],
  areas: [
    { code: 'PRE', name: 'Mobilisation and civils', risk: 'low', steps: [
      { code: 'FC', name: 'Financial close and notice to proceed', milestone: true },
      { code: 'MOB', name: 'Mobilisation, laydown and security fence', dur: 18, res: [['CIV', 6]], fix: 260000 },
      { code: 'RDS', name: 'Internal roads and drainage', dur: 30, qty: [11, 'km'], res: [['GRD', 1], ['CIV', 6]], fix: 380000, after: [['MOB', 'SS', 8]] },
      { code: 'GEO', name: 'Pile load tests', dur: 8, res: [['PDR', 1], ['CIV', 2]], fix: 45000, risk: 'high', after: [['MOB', 'SS', 4]] },
    ] },
    { code: 'PB', name: 'Power blocks', after: [['PRE', 'SS', 15]], units: { names: blocks, code: 'B{nn}' }, flow: { type: 'SS', lag: 8 }, steps: [
      { code: 'PIL', name: 'Pile driving', dur: 10, qty: [2400, 'nr'], crew: ['PILE', 2], mats: [['PIL', 1]], risk: 'high' },
      { code: 'TRK', name: 'Tracker assembly', dur: 12, qty: [290, 'nr'], res: [['INS', 12]], pool: ['TELE', 1], mats: [['TRK', 1]], after: [['PIL', 'SS', 4]] },
      { code: 'MOD', name: 'Module installation', dur: 12, qty: [17250, 'nr'], crew: ['MODC', 2], mats: [['MOD', 1]], after: [['TRK', 'SS', 5]] },
      { code: 'DCC', name: 'DC cabling and combiner boxes', dur: 10, qty: [52000, 'm'], res: [['ELE', 6]], mats: [['DCC', 1]], after: [['MOD', 'SS', 4]] },
      { code: 'INV', name: 'Inverter station set and terminate', dur: 6, qty: [2, 'nr'], res: [['ELE', 4], ['TEL', 1]], mats: [['INV', 1]], after: [['DCC', 'FF', 2]] },
      { code: 'MVC', name: '33 kV collector trench and cable', dur: 8, qty: [2600, 'm'], res: [['TRN', 1], ['HVE', 2], ['CIV', 4]], mats: [['MVC', 1]], after: [['PIL', 'FS', 0]] },
    ] },
    { code: 'SS', name: '132 kV substation', after: [['PRE']], risk: 'med', steps: [
      { code: 'CIV', name: 'Substation civils and earthing', dur: 35, res: [['SUB', 1], ['CIV', 6]] },
      { code: 'TRF', name: 'Main transformers delivered and dressed', dur: 15, res: [['SUB', 1]], fix: 2400000, risk: 'high', notes: 'Transformer delivery is the long-lead item (38 weeks)' },
      { code: 'HV', name: 'HV switchgear and protection', dur: 25, res: [['SUB', 1], ['HVE', 2]], fix: 1650000 },
      { code: 'SCD', name: 'SCADA and plant controller', dur: 15, res: [['ELE', 2]], fix: 420000, after: [['HV', 'SS', 10]] },
    ] },
    { code: 'GRD', name: 'Grid connection', after: [['PRE', 'SS', 20]], risk: 'high', steps: [
      { code: 'OHL', name: '132 kV overhead line (14 km)', dur: 60, qty: [14, 'km'], res: [['OHL', 1]], fix: 5600000 },
      { code: 'BAY', name: 'Utility bay works at grid substation', dur: 20, res: [['OHL', 1]], fix: 900000, after: [['OHL', 'SS', 30]] },
    ] },
    { code: 'COM', name: 'Testing, energisation and COD', risk: 'high', steps: [
      { code: 'BKF', name: 'Backfeed from grid', milestone: true },
      { code: 'HOT', name: 'Hot commissioning block by block', dur: 20, res: [['ELE', 6], ['HVE', 2]] },
      { code: 'PER', name: 'Performance ratio test', dur: 10, res: [['ELE', 2]], fix: 75000 },
      { code: 'COD', name: 'Commercial operation date', milestone: true },
    ] },
  ],
  ties: [
    ...blocks.map((_, i) => [`PB-B${pad(i + 1)}-INV`, 'COM-HOT', 'FS', 0]),
    ['SS-SCD', 'COM-BKF', 'FS', 0], ['GRD-BAY', 'COM-BKF', 'FS', 0], ['SS-TRF', 'COM-BKF', 'FS', 0],
  ],
};
export default spec;
