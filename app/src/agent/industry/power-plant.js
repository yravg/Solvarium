// Skedy industry pack: combined-cycle gas turbine power plant. Pure data, synthetic.
// The planner runs an EPC programme from notice to proceed through first fire and synchronisation
// to the commercial operation date; the gas turbine and heat recovery steam generator procurement
// sits on the driving path, and the reliability run is the contractual proof of the COD.
const TODAY = '2026-11-02';
const answers = (describe, extra = {}) => ({
  describe, type: 'power-plant', location: 'greenfield power station site', start: TODAY,
  calendar: '6 days, 10-hour shifts', milestones: 'notice to proceed, mechanical completion, first fire, commercial operation date',
  exclude: '', detail: 'resources', ...extra,
});
const R = (name, qty = 1) => [{ name, qty }];

const WBS = ['Engineering', 'Procurement', 'Civil works', 'Mechanical erection', 'Electrical and instrumentation', 'Commissioning', 'Project milestones'];

const CONCEPTS = {
  ntp: /notice to proceed/i,
  engineering: /detailed design|supplier engineering/i,
  procurement: /procurement/i,
  gtProcurement: /gas turbine and generator procurement/i,
  hrsgProcurement: /hrsg procurement/i,
  civil: /site preparation|piling|foundations and civil|intake works/i,
  gtErection: /gas turbine and generator erection/i,
  hrsgErection: /hrsg erection/i,
  stErection: /steam turbine and condenser erection/i,
  stProcurement: /steam turbine and condenser procurement/i,
  bopErection: /balance of plant/i,
  pressureTest: /pressure testing/i,
  electricalInstall: /electrical and control system installation/i,
  loopChecking: /instrumentation and loop checking/i,
  mechCompletion: /mechanical completion/i,
  coldCommissioning: /cold commissioning|flushing|hydrotest/i,
  firstFire: /first fire/i,
  steamBlow: /steam blow/i,
  synchronisation: /synchronisation/i,
  reliabilityRun: /reliability run|performance test/i,
  cod: /commercial operation/i,
};
const SEQUENCES = [
  ['civil', 'gtErection'],
  ['gtProcurement', 'gtErection'],
  ['civil', 'hrsgErection'],
  ['hrsgProcurement', 'hrsgErection'],
  ['stProcurement', 'stErection'],
  ['firstFire', 'steamBlow'],
  ['hrsgErection', 'bopErection'],
  ['stErection', 'bopErection'],
  ['pressureTest', 'mechCompletion'],
  ['gtErection', 'mechCompletion'],
  ['electricalInstall', 'loopChecking'],
  ['mechCompletion', 'coldCommissioning'],
  ['coldCommissioning', 'firstFire'],
  ['steamBlow', 'synchronisation'],
  ['firstFire', 'synchronisation'],
  ['synchronisation', 'reliabilityRun'],
  ['reliabilityRun', 'cod'],
];

const MILESTONES = ['ntp', 'mechCompletion', 'cod'];

const ACTS = [
  { id: 'M0', name: 'Notice to proceed', wbs: 'Project milestones', dur: 0, preds: [] },
  { id: 'E10', name: 'Detailed design and permits', wbs: 'Engineering', dur: 50, preds: ['M0'] },
  { id: 'E20', name: 'HRSG and turbine supplier engineering', wbs: 'Engineering', dur: 60, preds: ['E10'] },
  { id: 'P10', name: 'Gas turbine and generator procurement', wbs: 'Procurement', dur: 280, preds: ['M0'] },
  { id: 'P20', name: 'HRSG procurement and fabrication', wbs: 'Procurement', dur: 200, preds: ['E20'] },
  { id: 'P25', name: 'Steam turbine and condenser procurement', wbs: 'Procurement', dur: 240, preds: ['E10'] },
  { id: 'P30', name: 'Transformers and switchgear procurement', wbs: 'Procurement', dur: 150, preds: ['M0'] },
  { id: 'C10', name: 'Site preparation and piling', wbs: 'Civil works', dur: 30, preds: ['E10'] },
  { id: 'C20', name: 'Foundations and civil works', wbs: 'Civil works', dur: 60, preds: ['C10'] },
  { id: 'C30', name: 'Cooling water and intake works', wbs: 'Civil works', dur: 70, preds: ['C10'] },
  { id: 'G10', name: 'Gas turbine and generator erection', wbs: 'Mechanical erection', dur: 45, preds: ['C20', 'P10'], resources: R('Heavy lift crane') },
  { id: 'G20', name: 'HRSG erection', wbs: 'Mechanical erection', dur: 90, preds: ['C20', 'P20', 'G10'], resources: R('Heavy lift crane') },
  { id: 'G30', name: 'Steam turbine and condenser erection', wbs: 'Mechanical erection', dur: 60, preds: ['C30', 'P25'], resources: R('Heavy lift crane') },
  { id: 'G40', name: 'Balance of plant and pipework erection', wbs: 'Mechanical erection', dur: 100, preds: ['G20', 'G30'] },
  { id: 'G50', name: 'Pipework and boiler pressure testing', wbs: 'Mechanical erection', dur: 25, preds: ['G40'] },
  { id: 'E30', name: 'Electrical and control system installation', wbs: 'Electrical and instrumentation', dur: 90, preds: ['C20', 'P30'] },
  { id: 'E40', name: 'Instrumentation and loop checking', wbs: 'Electrical and instrumentation', dur: 40, preds: ['E30', 'G50'] },
  { id: 'M20', name: 'Mechanical completion', wbs: 'Project milestones', dur: 0, preds: ['G50', 'G10', 'E40'] },
  { id: 'X10', name: 'Cold commissioning: flushing and hydrotest', wbs: 'Commissioning', dur: 20, preds: ['M20'] },
  { id: 'X20', name: 'DCS and electrical system testing', wbs: 'Commissioning', dur: 20, preds: ['E30', 'M20'] },
  { id: 'X30', name: 'First fire of gas turbine', wbs: 'Commissioning', dur: 8, preds: ['X10', 'X20'] },
  { id: 'X40', name: 'Steam blow and chemical cleaning', wbs: 'Commissioning', dur: 15, preds: ['G50', 'X30'] },
  { id: 'X50', name: 'Synchronisation to grid', wbs: 'Commissioning', dur: 5, preds: ['X30', 'X40', 'X20'] },
  { id: 'X60', name: 'Reliability run and performance test', wbs: 'Commissioning', dur: 30, preds: ['X50'] },
  { id: 'M30', name: 'Commercial operation date', wbs: 'Project milestones', dur: 0, preds: ['X60'] },
];

export default {
  id: 'power-plant',
  label: 'Power plants (combined-cycle gas turbine)',
  summary: 'A power plant planner runs engineering, long-lead procurement, civil works, mechanical erection, electrical and instrumentation, then cold commissioning, first fire, synchronisation and the reliability run to commercial operation. The gas turbine and HRSG supply chain usually fixes the dates, and the testing sequence fixes the finish.',
  detect: /\b(power plant|power station|ccgt|combined[- ]cycle|gas turbine|steam turbine|hrsg|synchronisation|synchronization)\b/i,
  standards: ['aace-29r03', 'aace-49r06', 'dcma-14', 'asme-b31-1'],
  contracts: ['epc-lstk', 'fidic-silver-2017', 'fidic-yellow-2017'],
  scopes: [
    { id: 'ccgt', label: 'Combined-cycle gas turbine plant', wbs: ['Engineering', 'Procurement', 'Civil works', 'Mechanical erection', 'Electrical and instrumentation', 'Commissioning', 'Project milestones'], milestones: ['Mechanical completion', 'First fire', 'Commercial operation date'] },
    { id: 'open-cycle', label: 'Open-cycle gas turbine addition', wbs: ['Engineering', 'Procurement', 'Civil works', 'Mechanical erection', 'Commissioning', 'Project milestones'], milestones: ['First fire', 'Commercial operation date'] },
  ],
  calendar: { workdays: 6, hoursPerDay: 10, note: 'power plant construction runs six days of ten-hour shifts; night work is reserved for critical lifts and for commissioning once the plant is energised' },
  concepts: CONCEPTS,
  sequences: SEQUENCES,
  milestones: MILESTONES,
  resources: [
    { name: 'Heavy lift crane', kind: 'equipment', exclusive: true },
    { name: 'Commissioning team', kind: 'labour', exclusive: false },
  ],
  shorthand: [
    { re: /\bfirst fire\b/i, concept: 'firstFire', note: 'first ignition of the gas turbine, the start of hot commissioning' },
    { re: /\bsynchronis|\bsynchroniz/i, concept: 'synchronisation', note: 'the generator is paralleled with the grid' },
    { re: /\bCOD\b/i, concept: 'cod', note: 'commercial operation date, after the reliability run' },
    { re: /\bMC\b|mechanical completion/i, concept: 'mechCompletion', note: 'mechanical completion closes erection and opens commissioning' },
    { re: /\bsteam blow\b/i, concept: 'steamBlow', note: 'steam blow cleans the steam lines before synchronisation' },
  ],
  dcma: { criticalDensityMax: 0.65, highFloatDays: 60, note: 'erection and commissioning form one linear chain, so a principal planner expects well over half the activities driving; switchgear and electrical installation are deliberately early and carry two to three months of float before they threaten the sequence' },
  cadence: 'monthly',
  kpis: ['SPI', 'first fire date', 'equivalent forced outage rate at COD'],
  reference: {
    brief: 'Build a two-on-one combined-cycle gas turbine power station: civil works, gas turbine and HRSG erection, electrical and control systems, cold commissioning, first fire, synchronisation and a reliability run to commercial operation.',
    answers: answers('Build a two-on-one combined-cycle gas turbine power station with HRSG, first fire, synchronisation and reliability run to commercial operation'),
    spec: { name: 'Combined-cycle gas turbine power station', workdays: 6, wbs: WBS, activities: ACTS, caps: { 'Heavy lift crane': 1 } },
    planner: {
      concepts: CONCEPTS,
      sequences: SEQUENCES,
      milestones: MILESTONES,
      vessels: [],
      exclusive: ['Heavy lift crane'],
      critical: ['hrsgErection', 'bopErection', 'pressureTest', 'loopChecking', 'mechCompletion', 'coldCommissioning', 'firstFire', 'synchronisation', 'reliabilityRun'],
    },
  },
};
