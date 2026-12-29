// Offshore platform hook-up and commissioning: topside modules lifted onto a new jacket, hook-up module by module, then system-by-system
// commissioning to first gas. 7-day rotation, 12-hour day shift. Invented project, place and people (no client data).
import type { IndustrySpec } from '../build.ts';
const pad = (n: number): string => String(n).padStart(2, '0');
const modules = ['Wellhead module', 'Separation module', 'Compression module', 'Power generation module', 'Utilities module', 'Living quarters', 'Flare boom', 'Pipe rack and bridge'];
const systems = ['Fire and gas', 'Emergency shutdown', 'Power distribution', 'Instrument air', 'Fresh and service water', 'HVAC', 'Fuel gas', 'Produced water', 'Separation train', 'Gas compression', 'Export metering', 'Flare and vent'];
const spec: IndustrySpec = {
  id: 'offshore', file: 'Corvina_Alpha_HUC', code: 'CRA', name: 'Corvina Alpha Hook-up and Commissioning', industry: 'Offshore platform (hook-up and commissioning)', place: 'Corvina field, 140 km offshore', planner: 'R. Haldane',
  description: 'Topside module lift and hook-up on a new jacket, 12 commissioning systems, ready for first gas; bed-limited offshore crew.',
  start: '2025-05-05', calendar: { name: 'Offshore rotation 7 x 12 h', days: [0, 1, 2, 3, 4, 5, 6], shifts: [['6:00', '12:00'], ['13:00', '19:00']] },
  holidays: [['2025-06-18', 'Safety stand-down (crew change)'], ['2025-07-16', 'Safety stand-down (crew change)']],
  resources: [
    { code: 'MEC', name: 'Mechanical technician', kind: 'Labour', number: 24, rate: 95 }, { code: 'PIP', name: 'Pipefitter', kind: 'Labour', number: 20, rate: 92 },
    { code: 'WLD', name: 'Coded welder', kind: 'Labour', number: 12, rate: 110 }, { code: 'EIT', name: 'E&I technician', kind: 'Labour', number: 22, rate: 98 },
    { code: 'COM', name: 'Commissioning engineer', kind: 'Labour', number: 10, rate: 135 }, { code: 'SCF', name: 'Scaffolder / rope access', kind: 'Labour', number: 14, rate: 78 },
    { code: 'HLV', name: 'Heavy lift vessel', kind: 'Equipment', number: 1, rate: 21000 }, { code: 'FLO', name: 'Accommodation flotel', kind: 'Equipment', number: 1, rate: 5200 },
    { code: 'PCR', name: 'Platform crane', kind: 'Equipment', number: 2, rate: 260 }, { code: 'NDT', name: 'NDT inspection team', kind: 'Subcontract', number: 2, rate: 420 },
    { code: 'VEN', name: 'Vendor representative', kind: 'Subcontract', number: 4, rate: 240 },
  ],
  materials: [
    { code: 'SPL', name: 'Pipe spools', unit: 'nr', price: 3400 }, { code: 'CAB', name: 'Instrument and power cable', unit: 'm', price: 18 },
    { code: 'BLT', name: 'Bolting and gaskets', unit: 'set', price: 140 }, { code: 'N2', name: 'Nitrogen for leak test', unit: 'm3', price: 2.6 },
  ],
  crews: [{ code: 'HUC', name: 'Hook-up crew', members: [['PIP', 4], ['WLD', 2], ['SCF', 2]] }, { code: 'EIC', name: 'E&I crew', members: [['EIT', 4], ['SCF', 1]] }],
  pools: [{ code: 'CRN', name: 'Platform crane', members: ['PCR'] }],
  risk: { high: [0.82, 1.18, 1.7] },
  areas: [
    { code: 'MAR', name: 'Marine installation', risk: 'high', steps: [
      { code: 'SAIL', name: 'Sail-away from fabrication yard', milestone: true },
      { code: 'TRN', name: 'Tow and weather window', dur: 6, res: [['HLV', 1]], risk: 'high', notes: 'Significant wave height limit 2.0 m for lifts' },
      { code: 'LFT', name: 'Topside module lifts (8 lifts)', dur: 9, res: [['HLV', 1], ['MEC', 6]], risk: 'high' },
      { code: 'FLO', name: 'Flotel moored and gangway connected', dur: 3, res: [['FLO', 1]] },
    ] },
    { code: 'HUC', name: 'Hook-up by module', after: [['MAR']], units: { names: modules, code: 'M{nn}' }, flow: { type: 'SS', lag: 4 }, steps: [
      { code: 'SEA', name: 'Sea-fastening removal and set-down', dur: 3, res: [['MEC', 4]], pool: ['CRN', 1] },
      { code: 'MHU', name: 'Mechanical and piping hook-up', dur: 12, qty: [36, 'nr'], crew: ['HUC', 1], mats: [['SPL', 1], ['BLT', 4]], risk: 'high' },
      { code: 'EHU', name: 'Electrical and instrument hook-up', dur: 10, qty: [6800, 'm'], crew: ['EIC', 1], mats: [['CAB', 1]], after: [['SEA', 'FS', 2]] },
      { code: 'NDT', name: 'Weld NDT and punch list A', dur: 4, res: [['NDT', 1]], after: [['MHU']] },
      { code: 'MCC', name: 'Mechanical completion certificate', milestone: true, after: [['NDT'], ['EHU']] },
    ] },
    { code: 'COM', name: 'Commissioning by system', units: { names: systems, code: 'S{nn}' }, flow: { type: 'SS', lag: 3 }, steps: [
      { code: 'PRC', name: 'Pre-commissioning checks', dur: 5, res: [['EIT', 3], ['MEC', 2]] },
      { code: 'LKT', name: 'Leak test and reinstatement', dur: 4, qty: [1200, 'm3'], res: [['MEC', 3], ['PIP', 2]], mats: [['N2', 1]] },
      { code: 'FUN', name: 'Function test and loop checks', dur: 6, res: [['COM', 2], ['EIT', 2], ['VEN', 1]], risk: 'high' },
      { code: 'RFC', name: 'Ready for commissioning handover', milestone: true },
    ] },
    { code: 'SU', name: 'Start-up and first gas', risk: 'high', steps: [
      { code: 'INT', name: 'Integrated ESD and F&G test', dur: 5, res: [['COM', 4], ['EIT', 4]] },
      { code: 'HCI', name: 'Hydrocarbon introduction', dur: 3, res: [['COM', 4], ['MEC', 4]] },
      { code: 'WEL', name: 'Well clean-up and ramp-up', dur: 8, res: [['COM', 3], ['MEC', 4]], fix: 650000 },
      { code: 'FG', name: 'First gas', milestone: true },
    ] },
  ],
  ties: [
    ['MAR-FLO', 'HUC-M01-SEA', 'FS', 0],
    ...systems.map((_, i) => [`HUC-M${pad(Math.min(8, Math.floor(i * 8 / 12) + 1))}-MCC`, `COM-S${pad(i + 1)}-PRC`, 'FS', 0]),
    ['COM-S12-RFC', 'SU-INT', 'FS', 0], ['COM-S02-RFC', 'SU-INT', 'FS', 0],
  ],
};
export default spec;
