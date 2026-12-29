// Skedy industry pack: utility-scale renewables (offshore wind reference, solar and onshore wind
// shift the same building blocks). Pure data, synthetic. The planner works backwards from the
// commercial operation date through turbine supply, foundation and turbine installation in weather
// windows, cable works and energisation; the jack-up vessel is one place at a time.
import type { IndustryActivitySpec, IndustryPack } from './standards.ts';

const TODAY = '2026-11-02';
const answers = (describe: string, extra: Record<string, any> = {}) => ({
  describe, type: 'renewables', location: 'offshore wind farm site', start: TODAY,
  calendar: '7 days, 24-hour installation shifts in weather windows', milestones: 'notice to proceed, energisation, commercial operation date',
  exclude: '', detail: 'resources', ...extra,
});
const R = (name: string, qty = 1) => [{ name, qty }];

const WBS = ['Development and procurement', 'Foundations', 'Offshore installation', 'Electrical infrastructure', 'Commissioning', 'Project milestones'];

const CONCEPTS: Record<string, RegExp> = {
  ntp: /notice to proceed/i,
  design: /wind farm design|certification/i,
  wtgProcurement: /wind turbine generator procurement/i,
  monopileFab: /monopile and transition piece fabrication/i,
  cableProcurement: /cable procurement/i,
  ossFab: /offshore substation topside fabrication/i,
  onshoreCivils: /onshore substation civils/i,
  onshoreElectrical: /onshore substation electrical/i,
  seabed: /seabed preparation|scour/i,
  foundationMob: /foundation installation vessel mobilisation/i,
  jackUpMob: /jack-up vessel mobilisation/i,
  cableMob: /cable lay vessel mobilisation/i,
  monopile: /monopile installation/i,
  transitionPiece: /transition piece installation/i,
  ossFoundation: /offshore substation foundation/i,
  ossInstall: /offshore substation topside installation/i,
  wtgInstall: /wind turbine installation/i,
  turbineCommissioning: /turbine commissioning/i,
  landfall: /landfall/i,
  arrayCable: /inter-array cable installation/i,
  exportCable: /export cable installation/i,
  cableTest: /cable termination/i,
  onshoreEnergisation: /onshore substation energisation/i,
  energisation: /wind farm energisation/i,
  reliability: /reliability run|performance test/i,
  cod: /commercial operation/i,
};
const SEQUENCES: Array<[string, string]> = [
  ['seabed', 'monopile'],
  ['monopileFab', 'monopile'],
  ['foundationMob', 'monopile'],
  ['jackUpMob', 'wtgInstall'],
  ['wtgProcurement', 'wtgInstall'],
  ['cableProcurement', 'arrayCable'],
  ['cableMob', 'arrayCable'],
  ['landfall', 'exportCable'],
  ['ossFoundation', 'ossInstall'],
  ['ossFab', 'ossInstall'],
  ['ossInstall', 'cableTest'],
  ['arrayCable', 'cableTest'],
  ['exportCable', 'cableTest'],
  ['turbineCommissioning', 'energisation'],
  ['cableTest', 'energisation'],
  ['onshoreEnergisation', 'energisation'],
  ['energisation', 'reliability'],
  ['reliability', 'cod'],
];
const MILESTONES = ['ntp', 'cod'];

// Elapsed days on a 7-day grid. Installation durations carry a weather allowance (offshore downtime
// of 20 to 40 percent in winter is common). The reference starts in November, so the foundation
// campaign opens in a winter window; a planner re-dates it when the real start differs.
// Foundations, turbines and cables use three separate vessels; turbines start on the first
// finished foundations (start-to-start links), not after the last one.
const ACTS: IndustryActivitySpec[] = [
  { id: 'M0', name: 'Notice to proceed', wbs: 'Project milestones', dur: 0, preds: [] },
  { id: 'E10', name: 'Wind farm design and certification', wbs: 'Development and procurement', dur: 150, preds: ['M0'] },
  { id: 'P10', name: 'Wind turbine generator procurement', wbs: 'Development and procurement', dur: 540, preds: ['M0'] },
  { id: 'P20', name: 'Monopile and transition piece fabrication', wbs: 'Development and procurement', dur: 420, preds: ['E10'] },
  { id: 'P30', name: 'Inter-array and export cable procurement', wbs: 'Development and procurement', dur: 450, preds: ['E10'] },
  { id: 'P40', name: 'Offshore substation topside fabrication', wbs: 'Development and procurement', dur: 480, preds: ['E10'] },
  { id: 'C10', name: 'Onshore substation civils', wbs: 'Electrical infrastructure', dur: 120, preds: ['E10'] },
  { id: 'C20', name: 'Onshore substation electrical works', wbs: 'Electrical infrastructure', dur: 90, preds: ['C10'] },
  { id: 'F10', name: 'Seabed preparation and scour protection', wbs: 'Foundations', dur: 40, preds: ['E10'] },
  { id: 'I10', name: 'Foundation installation vessel mobilisation', wbs: 'Offshore installation', dur: 14, preds: ['P20'], resources: R('Foundation installation vessel') },
  { id: 'F20', name: 'Monopile installation', wbs: 'Foundations', dur: 75, preds: ['F10', 'P20', 'I10'], resources: R('Foundation installation vessel') },
  { id: 'F30', name: 'Transition piece installation', wbs: 'Foundations', dur: 50, preds: [{ id: 'F20', type: 'SS', lag: 7 }, { id: 'F20', type: 'FF', lag: 5 }] },
  { id: 'F40', name: 'Offshore substation foundation installation', wbs: 'Foundations', dur: 30, preds: ['F20', 'P20'], resources: R('Foundation installation vessel') },
  { id: 'D20', name: 'Foundation installation vessel demobilisation', wbs: 'Offshore installation', dur: 7, preds: ['F30', 'F40'], resources: R('Foundation installation vessel') },
  { id: 'I20', name: 'Jack-up vessel mobilisation', wbs: 'Offshore installation', dur: 14, preds: ['P10', { id: 'F30', type: 'SS', lag: 6 }], resources: R('Turbine jack-up vessel') },
  { id: 'W10', name: 'Wind turbine installation', wbs: 'Offshore installation', dur: 200, preds: ['I20', { id: 'F30', type: 'SS', lag: 20 }, { id: 'F30', type: 'FF', lag: 14 }], resources: R('Turbine jack-up vessel') },
  { id: 'W20', name: 'Turbine commissioning of the last turbines', wbs: 'Commissioning', dur: 31, preds: ['W10'] },
  { id: 'D10', name: 'Jack-up vessel demobilisation', wbs: 'Offshore installation', dur: 7, preds: ['W10'], resources: R('Turbine jack-up vessel') },
  { id: 'O10', name: 'Offshore substation topside installation', wbs: 'Offshore installation', dur: 14, preds: ['P40', 'F40'], resources: R('Heavy lift vessel') },
  { id: 'I30', name: 'Cable lay vessel mobilisation', wbs: 'Offshore installation', dur: 14, preds: ['P30', { id: 'F30', type: 'SS', lag: 20 }], resources: R('Cable lay vessel') },
  { id: 'O15', name: 'Export cable landfall drilling and onshore duct', wbs: 'Electrical infrastructure', dur: 70, preds: ['E10'] },
  { id: 'O30', name: 'Export cable installation', wbs: 'Electrical infrastructure', dur: 45, preds: ['I30', 'O15'], resources: R('Cable lay vessel') },
  { id: 'O20', name: 'Inter-array cable installation', wbs: 'Electrical infrastructure', dur: 185, preds: ['I30', { id: 'F30', type: 'SS', lag: 30 }, { id: 'F30', type: 'FF', lag: 20 }], resources: R('Cable lay vessel') },
  { id: 'D30', name: 'Cable lay vessel demobilisation', wbs: 'Offshore installation', dur: 7, preds: ['O20', 'O30'], resources: R('Cable lay vessel') },
  { id: 'O40', name: 'Cable termination and testing', wbs: 'Electrical infrastructure', dur: 25, preds: ['O20', 'O30', 'O10'] },
  { id: 'E20', name: 'Onshore substation energisation', wbs: 'Electrical infrastructure', dur: 10, preds: ['C20', 'O30'] },
  { id: 'X10', name: 'Wind farm energisation and grid compliance', wbs: 'Commissioning', dur: 25, preds: ['W20', 'O40', 'E20'] },
  { id: 'X20', name: 'Reliability run and performance test', wbs: 'Commissioning', dur: 45, preds: ['X10'] },
  { id: 'M20', name: 'Commercial operation date', wbs: 'Project milestones', dur: 0, preds: ['X20', 'D10', 'D20', 'D30'] },
];

const pack: IndustryPack = {
  id: 'renewables',
  label: 'Renewables (utility solar, onshore and offshore wind)',
  summary: 'A renewables planner works back from the commercial operation date through turbine supply, foundation and turbine installation in weather windows, cable works and energisation. Offshore, the jack-up vessel and the weather limits on lifts drive the installation campaign; onshore, the tracker or turbine supply and the grid connection drive it.',
  detect: /\b(renewable|solar|photovoltaic|\bpv\b|wind farm|wind turbine|offshore wind|onshore wind|turbine|monopile|jack-up|jackup|energisation|energization)\b/i,
  standards: ['aace-29r03', 'aace-49r06', 'dcma-14', 'iec-61400-1', 'iec-61400-3-1', 'dnv-st-n001', 'iec-62446-1'],
  contracts: ['epc-lstk', 'fidic-yellow-2017', 'marine-charter'],
  scopes: [
    { id: 'offshore-wind', label: 'Offshore wind farm', wbs: ['Development and procurement', 'Foundations', 'Offshore installation', 'Electrical infrastructure', 'Commissioning', 'Project milestones'], milestones: ['Notice to proceed', 'Energisation', 'Commercial operation date'] },
    { id: 'onshore-wind', label: 'Onshore wind farm', wbs: ['Development and procurement', 'Civil works', 'Turbine installation', 'Electrical infrastructure', 'Commissioning', 'Project milestones'], milestones: ['Notice to proceed', 'Energisation', 'Commercial operation date'] },
    { id: 'utility-solar', label: 'Utility-scale solar', wbs: ['Development and procurement', 'Civil works', 'Mounting and modules', 'Electrical infrastructure', 'Commissioning', 'Project milestones'], milestones: ['Notice to proceed', 'Energisation', 'Commercial operation date'] },
  ],
  calendar: { workdays: 7, hoursPerDay: 24, note: 'jack-up and cable vessels run 24 hours inside weather windows; the 7-day grid keeps the installation campaign continuous and the wave and wind limits on lifts (the turbine manufacturer and the marine warranty surveyor set them) are held as weather allowance inside each installation duration, not as a separate calendar' },
  concepts: CONCEPTS,
  sequences: SEQUENCES,
  milestones: MILESTONES,
  resources: [
    { name: 'Foundation installation vessel', kind: 'vessel', exclusive: true },
    { name: 'Turbine jack-up vessel', kind: 'vessel', exclusive: true },
    { name: 'Cable lay vessel', kind: 'vessel', exclusive: true },
    { name: 'Heavy lift vessel', kind: 'vessel', exclusive: true },
  ],
  shorthand: [
    { re: /\bWTG\b/i, concept: 'wtgInstall', note: 'WTG is the wind turbine generator' },
    { re: /\bCOD\b/i, concept: 'cod', note: 'commercial operation date, after the reliability run' },
    { re: /\bweather window\b|weather limit/i, concept: 'wtgInstall', note: 'lifts stop above the limiting wind speed, so installation is planned in windows' },
    { re: /\benergi[sz]ation\b/i, concept: 'energisation', note: 'the wind farm is energised after turbine and cable commissioning' },
  ],
  dcma: { criticalDensityMax: 0.65, note: 'pack heuristic, adjusted from DCMA default: the installation campaign plus commissioning is one linear chain offshore and a principal planner expects most of it driving; turbine supply is ordered early and can carry high float, so the default high-float threshold is kept' },
  cadence: 'monthly',
  kpis: ['SPI', 'turbines installed per week', 'weather downtime percentage'],
  reference: {
    brief: 'Build a 500 MW offshore wind farm: monopile and transition piece foundations, turbine installation by jack-up vessel, offshore substation, array and export cables, energisation and a reliability run to commercial operation.',
    answers: answers('Build a 500 MW offshore wind farm with monopile foundations, jack-up turbine installation, array and export cables and energisation to commercial operation'),
    spec: { name: 'Offshore wind farm', workdays: 7, wbs: WBS, activities: ACTS, caps: { 'Foundation installation vessel': 1, 'Turbine jack-up vessel': 1, 'Cable lay vessel': 1, 'Heavy lift vessel': 1 } },
    planner: {
      concepts: CONCEPTS,
      sequences: SEQUENCES,
      milestones: MILESTONES,
      vessels: [{ key: 'Jack-up', match: /jack-?up/i }, { key: 'Foundation vessel', match: /foundation installation vessel/i }, { key: 'Cable lay vessel', match: /cable lay vessel/i }],
      exclusive: ['Foundation installation vessel', 'Turbine jack-up vessel', 'Cable lay vessel'],
      critical: ['monopile', 'transitionPiece', 'wtgInstall', 'turbineCommissioning', 'energisation', 'reliability', 'cod'],
    },
  },
};
export default pack;
