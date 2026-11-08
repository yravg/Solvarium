// Skedy industry pack: utility-scale renewables (offshore wind reference, solar and onshore wind
// shift the same building blocks). Pure data, synthetic. The planner works backwards from the
// commercial operation date through turbine supply, foundation and turbine installation in weather
// windows, cable works and energisation; the jack-up vessel is one place at a time.
const TODAY = '2026-11-02';
const answers = (describe, extra = {}) => ({
  describe, type: 'renewables', location: 'offshore wind farm site', start: TODAY,
  calendar: '7 days, 24-hour installation shifts in weather windows', milestones: 'notice to proceed, energisation, commercial operation date',
  exclude: '', detail: 'resources', ...extra,
});
const R = (name, qty = 1) => [{ name, qty }];

const WBS = ['Development and procurement', 'Foundations', 'Offshore installation', 'Electrical infrastructure', 'Commissioning', 'Project milestones'];

const CONCEPTS = {
  ntp: /notice to proceed/i,
  design: /wind farm design|certification/i,
  wtgProcurement: /wind turbine generator procurement/i,
  monopileFab: /monopile and transition piece fabrication/i,
  cableProcurement: /cable procurement/i,
  ossFab: /offshore substation fabrication/i,
  onshoreCivils: /onshore substation civils/i,
  onshoreElectrical: /onshore substation electrical/i,
  seabed: /seabed preparation|scour/i,
  jackUpMob: /jack-up vessel mobilisation/i,
  monopile: /monopile installation/i,
  transitionPiece: /transition piece installation/i,
  wtgInstall: /wind turbine installation/i,
  turbineCommissioning: /turbine commissioning/i,
  ossInstall: /offshore substation installation/i,
  arrayCable: /inter-array cable installation/i,
  exportCable: /export cable installation/i,
  cableTest: /cable termination/i,
  onshoreEnergisation: /onshore substation energisation/i,
  energisation: /wind farm energisation/i,
  reliability: /reliability run|performance test/i,
  jackUpDemob: /jack-up vessel demobilisation/i,
  cod: /commercial operation/i,
};
const SEQUENCES = [
  ['seabed', 'monopile'],
  ['monopileFab', 'monopile'],
  ['monopile', 'transitionPiece'],
  ['monopile', 'wtgInstall'],
  ['jackUpMob', 'wtgInstall'],
  ['wtgInstall', 'turbineCommissioning'],
  ['wtgInstall', 'jackUpDemob'],
  ['arrayCable', 'cableTest'],
  ['exportCable', 'cableTest'],
  ['ossInstall', 'cableTest'],
  ['turbineCommissioning', 'energisation'],
  ['cableTest', 'energisation'],
  ['onshoreEnergisation', 'energisation'],
  ['energisation', 'reliability'],
  ['reliability', 'cod'],
];

const MILESTONES = ['ntp', 'cod'];

const ACTS = [
  { id: 'M0', name: 'Notice to proceed', wbs: 'Project milestones', dur: 0, preds: [] },
  { id: 'E10', name: 'Wind farm design and certification', wbs: 'Development and procurement', dur: 90, preds: ['M0'] },
  { id: 'P10', name: 'Wind turbine generator procurement', wbs: 'Development and procurement', dur: 300, preds: ['M0'] },
  { id: 'P20', name: 'Monopile and transition piece fabrication', wbs: 'Development and procurement', dur: 200, preds: ['E10'] },
  { id: 'P30', name: 'Inter-array and export cable procurement', wbs: 'Development and procurement', dur: 180, preds: ['E10'] },
  { id: 'P40', name: 'Offshore substation fabrication', wbs: 'Development and procurement', dur: 300, preds: ['E10'] },
  { id: 'C10', name: 'Onshore substation civils', wbs: 'Electrical infrastructure', dur: 90, preds: ['E10'] },
  { id: 'C20', name: 'Onshore substation electrical works', wbs: 'Electrical infrastructure', dur: 60, preds: ['C10'] },
  { id: 'F10', name: 'Seabed preparation and scour protection', wbs: 'Foundations', dur: 30, preds: ['E10'] },
  { id: 'I10', name: 'Jack-up vessel mobilisation', wbs: 'Offshore installation', dur: 14, preds: ['P20'], resources: R('Jack-up installation vessel') },
  { id: 'F20', name: 'Monopile installation', wbs: 'Foundations', dur: 60, preds: ['F10', 'P20', 'I10'], resources: R('Jack-up installation vessel') },
  { id: 'F30', name: 'Transition piece installation', wbs: 'Foundations', dur: 30, preds: ['F20'], resources: R('Jack-up installation vessel') },
  { id: 'W10', name: 'Wind turbine installation', wbs: 'Offshore installation', dur: 80, preds: ['F20', 'F30', 'P10', 'I10'], resources: R('Jack-up installation vessel') },
  { id: 'W20', name: 'Turbine commissioning', wbs: 'Commissioning', dur: 30, preds: ['W10'] },
  { id: 'O10', name: 'Offshore substation installation', wbs: 'Offshore installation', dur: 14, preds: ['P40', 'I10'], resources: R('Heavy lift vessel') },
  { id: 'O20', name: 'Inter-array cable installation', wbs: 'Electrical infrastructure', dur: 45, preds: ['P30', 'F20'] },
  { id: 'O30', name: 'Export cable installation', wbs: 'Electrical infrastructure', dur: 40, preds: ['P30'] },
  { id: 'O40', name: 'Cable termination and testing', wbs: 'Electrical infrastructure', dur: 20, preds: ['O20', 'O30', 'O10'] },
  { id: 'E20', name: 'Onshore substation energisation', wbs: 'Electrical infrastructure', dur: 10, preds: ['C20', 'O30'] },
  { id: 'X10', name: 'Wind farm energisation and grid compliance', wbs: 'Commissioning', dur: 20, preds: ['W20', 'O40', 'E20'] },
  { id: 'X20', name: 'Reliability run and performance test', wbs: 'Commissioning', dur: 30, preds: ['X10'] },
  { id: 'D10', name: 'Jack-up vessel demobilisation', wbs: 'Offshore installation', dur: 7, preds: ['W10'], resources: R('Jack-up installation vessel') },
  { id: 'D20', name: 'Cable lay vessel demobilisation', wbs: 'Offshore installation', dur: 7, preds: ['O40'] },
  { id: 'M20', name: 'Commercial operation date', wbs: 'Project milestones', dur: 0, preds: ['X20', 'D10', 'D20'] },
];

export default {
  id: 'renewables',
  label: 'Renewables (utility solar, onshore and offshore wind)',
  summary: 'A renewables planner works back from the commercial operation date through turbine supply, foundation and turbine installation in weather windows, cable works and energisation. Offshore, the jack-up vessel and the weather limits on lifts drive the installation campaign; onshore, the tracker or turbine supply and the grid connection drive it.',
  detect: /\b(renewable|solar|photovoltaic|\bpv\b|wind farm|wind turbine|offshore wind|onshore wind|turbine|monopile|jack-up|jackup|energisation|energization)\b/i,
  standards: ['aace-29r03', 'aace-49r06', 'dcma-14', 'iec-61400-1', 'iec-61400-3-1'],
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
    { name: 'Jack-up installation vessel', kind: 'vessel', exclusive: true },
    { name: 'Heavy lift vessel', kind: 'vessel', exclusive: true },
  ],
  shorthand: [
    { re: /\bWTG\b/i, concept: 'wtgInstall', note: 'WTG is the wind turbine generator' },
    { re: /\bCOD\b/i, concept: 'cod', note: 'commercial operation date, after the reliability run' },
    { re: /\bweather window\b|weather limit/i, concept: 'wtgInstall', note: 'lifts stop above the limiting wind speed, so installation is planned in windows' },
    { re: /\benergi[sz]ation\b/i, concept: 'energisation', note: 'the wind farm is energised after turbine and cable commissioning' },
  ],
  dcma: { criticalDensityMax: 0.65, note: 'the installation campaign plus commissioning is one linear chain offshore and a principal planner expects most of it driving; turbine supply is ordered early and can carry high float, so the default high-float threshold is kept' },
  cadence: 'monthly',
  kpis: ['SPI', 'turbines installed per week', 'weather downtime percentage'],
  reference: {
    brief: 'Build a 500 MW offshore wind farm: monopile and transition piece foundations, turbine installation by jack-up vessel, offshore substation, array and export cables, energisation and a reliability run to commercial operation.',
    answers: answers('Build a 500 MW offshore wind farm with monopile foundations, jack-up turbine installation, array and export cables and energisation to commercial operation'),
    spec: { name: 'Offshore wind farm', workdays: 7, wbs: WBS, activities: ACTS, caps: { 'Jack-up installation vessel': 1, 'Heavy lift vessel': 1 } },
    planner: {
      concepts: CONCEPTS,
      sequences: SEQUENCES,
      milestones: MILESTONES,
      vessels: [{ key: 'Jack-up', match: /jack-?up/i }],
      exclusive: ['Jack-up installation vessel'],
      critical: ['monopile', 'transitionPiece', 'wtgInstall', 'turbineCommissioning', 'energisation', 'reliability', 'cod'],
    },
  },
};
