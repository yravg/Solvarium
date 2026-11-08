// Skedy industry pack: process plant EPC. Pure data, synthetic.
// The planner runs engineering, long-lead procurement, civil and structural works, mechanical and
// piping erection, electrical and instrumentation, mechanical completion, pre-commissioning and
// ready for start-up. The compressor package and the piping completion usually fix the critical path.
const TODAY = '2026-11-02';
const answers = (describe, extra = {}) => ({
  describe, type: 'process-plant', location: 'greenfield process plant site', start: TODAY,
  calendar: '6 days, 10-hour shifts', milestones: 'notice to proceed, mechanical completion, ready for start-up, provisional acceptance',
  exclude: '', detail: 'resources', ...extra,
});
const R = (name, qty = 1) => [{ name, qty }];

const WBS = ['Engineering', 'Procurement and fabrication', 'Civil and structural', 'Mechanical and piping', 'Electrical and instrumentation', 'Commissioning', 'Project milestones'];

const CONCEPTS = {
  ntp: /notice to proceed/i,
  engineering: /basic engineering|hazop|detailed engineering/i,
  procurement: /procurement/i,
  vesselFab: /vessel and heat exchanger fabrication/i,
  spoolFab: /pipe spool fabrication/i,
  civil: /site preparation|piling|foundations and civil/i,
  structural: /structural steel/i,
  vesselInstall: /vessel and heat exchanger installation/i,
  compressorInstall: /compressor package installation/i,
  piping: /pipe spool installation/i,
  mechPiping: /mechanical completion of piping/i,
  electricalInstall: /electrical and instrumentation installation/i,
  loopChecking: /loop checking/i,
  mechCompletion: /mechanical completion$/i,
  preCommissioning: /pre-commissioning/i,
  rfsu: /ready for start-up/i,
  firstFeed: /first feed/i,
  performance: /performance test|reliability run/i,
  handover: /provisional acceptance|handover/i,
};
const SEQUENCES = [
  ['civil', 'structural'],
  ['structural', 'vesselInstall'],
  ['vesselFab', 'vesselInstall'],
  ['spoolFab', 'piping'],
  ['vesselInstall', 'mechCompletion'],
  ['compressorInstall', 'mechCompletion'],
  ['piping', 'mechCompletion'],
  ['mechPiping', 'mechCompletion'],
  ['electricalInstall', 'loopChecking'],
  ['mechCompletion', 'preCommissioning'],
  ['loopChecking', 'rfsu'],
  ['preCommissioning', 'rfsu'],
  ['rfsu', 'firstFeed'],
  ['firstFeed', 'performance'],
  ['performance', 'handover'],
];

const ACTS = [
  { id: 'M0', name: 'Notice to proceed', wbs: 'Project milestones', dur: 0, preds: [] },
  { id: 'E10', name: 'Basic engineering and HAZOP', wbs: 'Engineering', dur: 60, preds: ['M0'] },
  { id: 'E20', name: 'Detailed engineering', wbs: 'Engineering', dur: 90, preds: ['E10'] },
  { id: 'P10', name: 'Compressor package procurement', wbs: 'Procurement and fabrication', dur: 280, preds: ['E20'] },
  { id: 'P20', name: 'Pressure vessel and heat exchanger fabrication', wbs: 'Procurement and fabrication', dur: 180, preds: ['E10'] },
  { id: 'P30', name: 'Pipe spool fabrication', wbs: 'Procurement and fabrication', dur: 100, preds: ['E20'] },
  { id: 'P40', name: 'Instrument and control system procurement', wbs: 'Procurement and fabrication', dur: 150, preds: ['E20'] },
  { id: 'C10', name: 'Site preparation and piling', wbs: 'Civil and structural', dur: 30, preds: ['E10'] },
  { id: 'C20', name: 'Foundations and civil works', wbs: 'Civil and structural', dur: 60, preds: ['C10'] },
  { id: 'S10', name: 'Structural steel erection', wbs: 'Civil and structural', dur: 50, preds: ['C20'], resources: R('Heavy lift crane') },
  { id: 'M10', name: 'Vessel and heat exchanger installation', wbs: 'Mechanical and piping', dur: 50, preds: ['S10', 'P20'], resources: R('Heavy lift crane') },
  { id: 'M20', name: 'Compressor package installation', wbs: 'Mechanical and piping', dur: 35, preds: ['C20', 'P10'] },
  { id: 'M30', name: 'Pipe spool installation', wbs: 'Mechanical and piping', dur: 90, preds: ['M10', 'M20', 'P30'] },
  { id: 'M40', name: 'Mechanical completion of piping', wbs: 'Mechanical and piping', dur: 25, preds: ['M30'] },
  { id: 'E30', name: 'Electrical and instrumentation installation', wbs: 'Electrical and instrumentation', dur: 80, preds: ['S10', 'C20', 'P40'] },
  { id: 'E40', name: 'Loop checking and function testing', wbs: 'Electrical and instrumentation', dur: 30, preds: ['E30', 'M40'] },
  { id: 'M50', name: 'Mechanical completion', wbs: 'Project milestones', dur: 0, preds: ['M40', 'M20', 'M10', 'E40'] },
  { id: 'X10', name: 'Pre-commissioning: flushing, hydrotest and drying', wbs: 'Commissioning', dur: 30, preds: ['M50'] },
  { id: 'X20', name: 'Instrument calibration and DCS testing', wbs: 'Commissioning', dur: 20, preds: ['E40', 'M50'] },
  { id: 'X30', name: 'Ready for start-up', wbs: 'Project milestones', dur: 0, preds: ['X10', 'X20'] },
  { id: 'X40', name: 'First feed and commissioning', wbs: 'Commissioning', dur: 30, preds: ['X30'] },
  { id: 'X50', name: 'Performance test and reliability run', wbs: 'Commissioning', dur: 25, preds: ['X40'] },
  { id: 'M60', name: 'Provisional acceptance and handover', wbs: 'Project milestones', dur: 0, preds: ['X50'] },
];

export default {
  id: 'process-plant',
  label: 'Process plants (EPC, oil and gas, chemicals)',
  summary: 'A process plant planner runs engineering and long-lead procurement in parallel with civil works, then erection, piping, electrical and instrumentation, mechanical completion and pre-commissioning to ready for start-up. The compressor package and the piping completion chain usually decide the finish.',
  detect: /\b(process plant|process unit|refinery|chemical plant|gas plant|gas processing|lng|compressor|pressure vessel|heat exchanger|pipe spool|hazop|pre-commissioning|ready for start-up)\b/i,
  standards: ['aace-29r03', 'aace-49r06', 'dcma-14', 'asme-b31-3'],
  contracts: ['epc-lstk', 'fidic-silver-2017', 'reimbursable'],
  scopes: [
    { id: 'greenfield-epc', label: 'Greenfield process unit EPC', wbs: ['Engineering', 'Procurement and fabrication', 'Civil and structural', 'Mechanical and piping', 'Electrical and instrumentation', 'Commissioning', 'Project milestones'], milestones: ['Mechanical completion', 'Ready for start-up', 'Provisional acceptance'] },
    { id: 'brownfield-tie-in', label: 'Brownfield tie-in and debottleneck', wbs: ['Engineering', 'Procurement and fabrication', 'Mechanical and piping', 'Commissioning', 'Project milestones'], milestones: ['Mechanical completion', 'Ready for start-up'] },
  ],
  calendar: { workdays: 6, hoursPerDay: 10, note: 'site construction runs six days of ten-hour shifts; commissioning moves to continuous shifts only for the start-up window' },
  concepts: CONCEPTS,
  sequences: SEQUENCES,
  milestones: ['ntp', 'mechCompletion', 'rfsu', 'handover'],
  resources: [
    { name: 'Heavy lift crane', kind: 'equipment', exclusive: true },
  ],
  shorthand: [
    { re: /\bMC\b|mechanical completion/i, concept: 'mechCompletion', note: 'mechanical completion closes construction and opens pre-commissioning' },
    { re: /\bRFSU\b|ready for start-up/i, concept: 'rfsu', note: 'ready for start-up is the handover from commissioning to operations' },
    { re: /\bpre-?comm\b/i, concept: 'preCommissioning', note: 'flushing, hydrotest, drying and system checks before first feed' },
    { re: /\bfirst feed\b/i, concept: 'firstFeed', note: 'first hydrocarbon or process feed into the unit' },
    { re: /\blong[- ]lead\b/i, concept: 'procurement', note: 'long-lead items such as compressors and vessels drive early engineering' },
  ],
  dcma: { criticalDensityMax: 0.6, note: 'engineering, procurement and one erection and commissioning chain make a largely linear programme, so a principal planner expects over half the activities driving; early procurement and electrical works are allowed high float' },
  cadence: 'monthly',
  kpis: ['SPI', 'mechanical completion date', 'punch list close-out rate'],
  reference: {
    brief: 'Build a greenfield gas processing unit: engineering and HAZOP, compressor and vessel procurement, civil and structural works, piping, electrical and instrumentation, mechanical completion, pre-commissioning and ready for start-up.',
    answers: answers('Build a greenfield gas processing unit with a compressor package, vessels, piping, electrical and instrumentation to ready for start-up'),
    spec: { name: 'Gas processing unit', workdays: 6, wbs: WBS, activities: ACTS, caps: { 'Heavy lift crane': 1 } },
    planner: {
      concepts: CONCEPTS,
      sequences: SEQUENCES,
      milestones: ['ntp', 'mechCompletion', 'rfsu', 'handover'],
      vessels: [],
      exclusive: ['Heavy lift crane'],
      critical: ['compressorInstall', 'mechPiping', 'mechCompletion', 'preCommissioning', 'rfsu', 'firstFeed', 'performance', 'handover'],
    },
  },
};
