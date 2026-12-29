// Hospital fit-out (MEP heavy): the shell of a new east wing fitted out zone by zone (six floors, two zones each) with medical gases, clinical
// ventilation, nurse call and a new plant room, then commissioning, validation and clinical handover. Invented project, place and people.
import type { IndustrySpec } from '../build.ts';
const pad = (n: number): string => String(n).padStart(2, '0');
const zones = Array.from({ length: 12 }, (_, i) => `Floor ${Math.floor(i / 2) + 1} ${i % 2 ? 'south' : 'north'}`);
const spec: IndustrySpec = {
  id: 'hospital', file: 'St_Aldric_Hospital', code: 'SAH', name: 'St Aldric Hospital East Wing Fit-out', industry: 'Hospital fit-out (MEP heavy)', place: 'St Aldric', planner: 'P. Lindqvist',
  description: 'Six-floor clinical fit-out in 12 zones: ventilation, medical gases, nurse call and BMS, new energy centre, commissioning and clinical validation.',
  start: '2025-01-13', calendar: { name: 'Fit-out week 5 x 8.5 h', days: [1, 2, 3, 4, 5], shifts: [['7:30', '12:00'], ['12:30', '16:30']] },
  holidays: [['2025-04-18'], ['2025-04-21'], ['2025-05-05'], ['2025-05-26'], ['2025-08-25'], ['2025-12-25'], ['2025-12-26'], ['2026-01-01']],
  resources: [
    { code: 'SET', name: 'Setting-out engineer', kind: 'Labour', number: 3, rate: 64 }, { code: 'DUC', name: 'Ductwork installer', kind: 'Labour', number: 16, rate: 57 },
    { code: 'PLM', name: 'Plumber / pipefitter', kind: 'Labour', number: 18, rate: 59 }, { code: 'MGS', name: 'Medical gas engineer', kind: 'Labour', number: 6, rate: 78 },
    { code: 'ELE', name: 'Electrician', kind: 'Labour', number: 24, rate: 61 }, { code: 'DRY', name: 'Drylining fixer', kind: 'Labour', number: 20, rate: 46 },
    { code: 'DEC', name: 'Decorator / floor layer', kind: 'Labour', number: 12, rate: 42 }, { code: 'BMS', name: 'BMS and controls engineer', kind: 'Labour', number: 4, rate: 85 },
    { code: 'MEW', name: 'Scissor lift', kind: 'Equipment', number: 10, rate: 18 }, { code: 'VAL', name: 'Validation specialist', kind: 'Subcontract', number: 2, rate: 260 },
    { code: 'ECC', name: 'Energy centre contractor', kind: 'Subcontract', number: 1, rate: 720 },
  ],
  materials: [
    { code: 'DCT', name: 'Ductwork (clinical grade)', unit: 'm2', price: 58 }, { code: 'CU', name: 'Medical copper pipe', unit: 'm', price: 26 },
    { code: 'CBL', name: 'LSZH cable', unit: 'm', price: 3.2 }, { code: 'PLB', name: 'Plasterboard and studs', unit: 'm2', price: 14 },
    { code: 'VNL', name: 'Safety vinyl flooring', unit: 'm2', price: 31 },
  ],
  crews: [{ code: 'MEP1', name: 'Mechanical first fix crew', members: [['DUC', 4], ['PLM', 2], ['MEW', 2]] }, { code: 'ELEC', name: 'Electrical crew', members: [['ELE', 4], ['MEW', 1]] }],
  pools: [{ code: 'LIFT', name: 'Scissor lift', members: ['MEW'] }],
  areas: [
    { code: 'PRE', name: 'Enabling and energy centre', risk: 'med', steps: [
      { code: 'SA', name: 'Shell and core accepted', milestone: true },
      { code: 'HRD', name: 'Hoarding, infection control and logistics', dur: 10, res: [['DEC', 2]], fix: 85000 },
      { code: 'ECP', name: 'Energy centre plant (chillers, boilers, AHUs)', dur: 55, res: [['ECC', 1], ['PLM', 2]], fix: 3900000, risk: 'high', after: [['HRD', 'SS', 5]] },
      { code: 'RIS', name: 'Main risers (LTHW, CHW, med gas, power)', dur: 30, res: [['PLM', 4], ['ELE', 4]], mats: [['CU', 900]], qty: [1, 'ls'], after: [['HRD', 'FS', 0]] },
    ] },
    { code: 'ZN', name: 'Zone fit-out', after: [['PRE', 'SS', 15]], units: { names: zones, code: 'Z{nn}' }, flow: { type: 'SS', lag: 6 }, steps: [
      { code: 'SET', name: 'Setting out and coordination', dur: 2, res: [['SET', 1]] },
      { code: 'DCT', name: 'Clinical ventilation ductwork', dur: 9, qty: [820, 'm2'], crew: ['MEP1', 1], mats: [['DCT', 1.05]] },
      { code: 'PIP', name: 'LTHW, CHW and water services', dur: 8, res: [['PLM', 3]], fix: 48000, after: [['SET', 'FS', 0], ['DCT', 'SS', 3]] },
      { code: 'MGS', name: 'Medical gas pipework', dur: 6, qty: [640, 'm'], res: [['MGS', 2]], mats: [['CU', 1]], risk: 'high', after: [['DCT', 'SS', 4]] },
      { code: 'ELE', name: 'Containment, power and data', dur: 9, qty: [9800, 'm'], crew: ['ELEC', 1], mats: [['CBL', 1]], after: [['DCT', 'SS', 2]] },
      { code: 'NCB', name: 'Nurse call and fire alarm', dur: 5, res: [['ELE', 2]], fix: 36000, after: [['ELE', 'SS', 4]] },
      { code: 'PRT', name: 'Partitions, boarding and ceilings', dur: 10, qty: [2100, 'm2'], res: [['DRY', 6]], pool: ['LIFT', 1], mats: [['PLB', 1]], after: [['PIP', 'FS', 0], ['MGS', 'FS', 0], ['NCB', 'SS', 2]] },
      { code: 'SFX', name: 'Second fix and medical pendants', dur: 6, res: [['ELE', 3], ['MGS', 1], ['PLM', 2]], fix: 120000 },
      { code: 'FIN', name: 'Flooring, decoration and doors', dur: 7, qty: [1400, 'm2'], res: [['DEC', 4]], mats: [['VNL', 1.05]] },
    ] },
    { code: 'COM', name: 'Commissioning and clinical handover', risk: 'high', steps: [
      { code: 'BMS', name: 'BMS integration and point-to-point', dur: 25, res: [['BMS', 2]], fix: 210000 },
      { code: 'AIR', name: 'Air balance and pressure regimes', dur: 15, res: [['DUC', 2], ['BMS', 1]] },
      { code: 'MGV', name: 'Medical gas verification', dur: 8, res: [['VAL', 1], ['MGS', 1]] },
      { code: 'VAL', name: 'Theatre and isolation room validation', dur: 10, res: [['VAL', 2]], fix: 95000 },
      { code: 'CLN', name: 'Deep clean and equipment move-in', dur: 8, res: [['DEC', 4]] },
      { code: 'HO', name: 'Clinical handover', milestone: true },
    ] },
  ],
  ties: [
    ['PRE-RIS', 'ZN-Z01-PIP', 'FS', 0], ['PRE-ECP', 'COM-BMS', 'FS', 0], ['ZN-Z12-SFX', 'COM-BMS', 'FS', 0], ['ZN-Z12-FIN', 'COM-CLN', 'FS', 0],
    ['ZN-Z06-MGS', 'COM-MGV', 'FS', 0], ...[4, 8, 12].map((z) => [`ZN-Z${pad(z)}-FIN`, 'COM-VAL', 'FS', 0]),
  ],
};
export default spec;
