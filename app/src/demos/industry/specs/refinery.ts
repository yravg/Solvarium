// Refinery turnaround / shutdown: crude distillation unit shutdown, equipment opened, cleaned, inspected, repaired and boxed up, then start-up.
// Round-the-clock calendar (two 12-hour shifts, 7 days); durations are in shift-days. Invented project, place and people (no client data).
import type { IndustrySpec } from '../build.ts';
const exchangers = Array.from({ length: 10 }, (_, i) => `Exchanger E-${101 + i}`);
const vessels = ['Atmospheric column C-101', 'Stripper C-102', 'Desalter V-103', 'Overhead drum V-104', 'Flash drum V-105', 'Vacuum column C-201'];
const spec: IndustrySpec = {
  id: 'refinery', file: 'Saltmarsh_CDU2_TAR', code: 'SRT', name: 'Saltmarsh Refinery CDU-2 Turnaround', industry: 'Refinery turnaround / shutdown', place: 'Saltmarsh refinery', planner: 'D. Ferreira',
  description: '28-day crude unit turnaround: 10 exchangers, 6 columns and drums, fired heater re-tube, piping replacements, then start-up.',
  start: '2025-09-01', calendar: { name: 'Turnaround 7 x 24 h', days: [0, 1, 2, 3, 4, 5, 6], shifts: [['0:00', '12:00'], ['12:00', '24:00']] },
  holidays: [['2025-09-14', 'Permit system audit stand-down']],
  updates: [0, 0.2, 0.4, 0.6, 0.8],
  resources: [
    { code: 'FIT', name: 'Mechanical fitter', kind: 'Labour', number: 40, rate: 88 }, { code: 'WLD', name: 'Welder', kind: 'Labour', number: 24, rate: 96 },
    { code: 'RIG', name: 'Rigger', kind: 'Labour', number: 16, rate: 80 }, { code: 'SCF', name: 'Scaffolder', kind: 'Labour', number: 30, rate: 70 },
    { code: 'OPS', name: 'Unit operator', kind: 'Labour', number: 12, rate: 85 }, { code: 'INS', name: 'Inspector', kind: 'Labour', number: 6, rate: 120 },
    { code: 'HYD', name: 'Hydro-jetting unit', kind: 'Equipment', number: 4, rate: 260 }, { code: 'MCR', name: 'Mobile crane 100 t', kind: 'Equipment', number: 2, rate: 380 },
    { code: 'BND', name: 'Bundle extractor', kind: 'Equipment', number: 1, rate: 310 }, { code: 'HTR', name: 'Heater re-tube contractor', kind: 'Subcontract', number: 1, rate: 1400 },
    { code: 'CAT', name: 'Catalyst and chemical cleaning contractor', kind: 'Subcontract', number: 1, rate: 680 },
  ],
  materials: [
    { code: 'GSK', name: 'Spiral wound gaskets', unit: 'nr', price: 85 }, { code: 'TUB', name: 'Heater tubes 9Cr', unit: 'm', price: 410 },
    { code: 'PIP', name: 'Replacement pipe spools', unit: 'nr', price: 5200 }, { code: 'TRY', name: 'Column trays and valves', unit: 'nr', price: 1900 },
  ],
  crews: [{ code: 'BOX', name: 'Open / box-up crew', members: [['FIT', 4], ['RIG', 1]] }, { code: 'SCAF', name: 'Scaffold gang', members: [['SCF', 4]] }],
  pools: [{ code: 'CRANE', name: 'Mobile crane', members: ['MCR'] }],
  perf: { med: [0.95, 1.25], high: [1.0, 1.45] }, risk: { high: [0.8, 1.2, 1.8] },
  areas: [
    { code: 'SD', name: 'Shutdown', risk: 'low', steps: [
      { code: 'FEED', name: 'Feed out', milestone: true },
      { code: 'CIR', name: 'Cool-down and circulation', dur: 2, res: [['OPS', 6]] },
      { code: 'STM', name: 'Steam-out and purge', dur: 3, res: [['OPS', 6]] },
      { code: 'ISO', name: 'Positive isolation (blinds)', dur: 2, res: [['FIT', 8], ['OPS', 2]], mats: [['GSK', 60]], qty: [1, 'ls'] },
      { code: 'GAS', name: 'Gas-free certificate', milestone: true },
    ] },
    { code: 'EXC', name: 'Heat exchangers', after: [['SD']], units: { names: exchangers, code: 'E{nn}' }, flow: { type: 'SS', lag: 1 }, steps: [
      { code: 'SCF', name: 'Scaffold and open channels', dur: 1, crew: ['SCAF', 1] },
      { code: 'PUL', name: 'Pull bundle', dur: 1, res: [['BND', 1], ['RIG', 2]], pool: ['CRANE', 1] },
      { code: 'CLN', name: 'Hydro-jet clean', dur: 2, res: [['HYD', 1], ['FIT', 2]], risk: 'high' },
      { code: 'INS', name: 'Inspect and retube where needed', dur: 2, res: [['INS', 1], ['WLD', 2]], risk: 'high', notes: 'Retube scope found at inspection' },
      { code: 'BOX', name: 'Re-bundle, box-up and test', dur: 2, crew: ['BOX', 1], mats: [['GSK', 4]], qty: [4, 'nr'] },
    ] },
    { code: 'VSL', name: 'Columns and drums', after: [['SD']], units: { names: vessels, code: 'V{nn}' }, flow: { type: 'SS', lag: 2 }, steps: [
      { code: 'MWY', name: 'Open manways and ventilate', dur: 1, crew: ['BOX', 1] },
      { code: 'CLN', name: 'Internal cleaning', dur: 3, res: [['CAT', 1], ['FIT', 2]] },
      { code: 'INS', name: 'Internal inspection', dur: 2, res: [['INS', 1]], risk: 'high' },
      { code: 'REP', name: 'Tray and internals repairs', dur: 4, qty: [24, 'nr'], res: [['FIT', 4], ['WLD', 2]], mats: [['TRY', 1]], risk: 'high' },
      { code: 'BOX', name: 'Box-up', dur: 1, crew: ['BOX', 1], mats: [['GSK', 6]], qty: [6, 'nr'] },
    ] },
    { code: 'HTR', name: 'Fired heater H-101', after: [['SD']], risk: 'high', steps: [
      { code: 'SCF', name: 'Firebox scaffold', dur: 2, crew: ['SCAF', 2] },
      { code: 'CUT', name: 'Cut out convection tubes', dur: 3, res: [['HTR', 1]] },
      { code: 'TUB', name: 'Install and weld new tubes', dur: 6, qty: [640, 'm'], res: [['HTR', 1], ['WLD', 4]], mats: [['TUB', 1]] },
      { code: 'NDT', name: 'Radiography and PWHT', dur: 3, res: [['INS', 2]] },
      { code: 'REF', name: 'Refractory repairs and dry-out', dur: 3, res: [['HTR', 1]] },
    ] },
    { code: 'PIP', name: 'Piping replacements', after: [['SD']], steps: [
      { code: 'P01', name: 'Overhead line replacement', dur: 5, qty: [12, 'nr'], res: [['WLD', 4], ['FIT', 4]], mats: [['PIP', 1]], pool: ['CRANE', 1] },
      { code: 'P02', name: 'Desalter outlet piping', dur: 4, qty: [6, 'nr'], res: [['WLD', 2], ['FIT', 2]], mats: [['PIP', 1]], after: [['P01', 'SS', 1]] },
      { code: 'P03', name: 'Safety valve overhaul (42 PSVs)', dur: 6, res: [['FIT', 4]], fix: 95000, after: [] },
      { code: 'HYT', name: 'Hydrotest of new piping', dur: 2, res: [['FIT', 4], ['INS', 1]], after: [['P01'], ['P02']] },
    ] },
    { code: 'SU', name: 'Start-up', risk: 'med', steps: [
      { code: 'BLR', name: 'Blind removal and line-up', dur: 2, res: [['FIT', 8], ['OPS', 2]] },
      { code: 'LKT', name: 'Leak test and inerting', dur: 2, res: [['OPS', 6]] },
      { code: 'HTU', name: 'Heater light-off and heat-up', dur: 2, res: [['OPS', 6]] },
      { code: 'FEED', name: 'Feed in, unit on spec', milestone: true },
    ] },
  ],
  ties: [['EXC-E10-BOX', 'SU-BLR', 'FS', 0], ['VSL-V06-BOX', 'SU-BLR', 'FS', 0], ['HTR-REF', 'SU-BLR', 'FS', 0], ['PIP-HYT', 'SU-BLR', 'FS', 0], ['PIP-P03', 'SU-BLR', 'FS', 0]],
};
export default spec;
