// Skedy industry pack: process plant EPC. Pure data, synthetic.
// The planner runs engineering, long-lead procurement, civil and structural works, mechanical and
// piping erection, electrical and instrumentation, mechanical completion, pre-commissioning and
// ready for start-up. The compressor package and the piping completion usually fix the critical path.
import type { IndustryActivitySpec, IndustryPack } from './standards.ts';

const TODAY = '2026-11-02';
const answers = (describe: string, extra: Record<string, any> = {}) => ({
  describe, type: 'process-plant', location: 'greenfield process plant site', start: TODAY,
  calendar: '6 days, 10-hour shifts', milestones: 'notice to proceed, mechanical completion, ready for start-up, provisional acceptance',
  exclude: '', detail: 'resources', ...extra,
});
const R = (name: string, qty = 1) => [{ name, qty }];

const WBS = ['Engineering', 'Procurement and fabrication', 'Civil and structural', 'Mechanical and piping', 'Electrical and instrumentation', 'Commissioning', 'Project milestones'];

const CONCEPTS: Record<string, RegExp> = {
  ntp: /notice to proceed/i,
  basicEngineering: /basic engineering/i,
  detailedEngineering: /detailed engineering/i,
  compressorProc: /compressor package procurement/i,
  vesselFab: /vessel and heat exchanger fabrication/i,
  spoolFab: /pipe spool fabrication/i,
  civil: /site preparation|piling|foundations and civil/i,
  structural: /structural steel/i,
  vesselInstall: /vessel and heat exchanger installation/i,
  compressorInstall: /compressor package installation/i,
  piping: /pipe spool installation/i,
  mechPiping: /hydrotest and mechanical completion of piping/i,
  insulation: /insulation, painting and fireproofing/i,
  electricalInstall: /electrical and instrumentation installation/i,
  calibration: /instrument calibration/i,
  loopChecking: /loop checking/i,
  mechCompletion: /mechanical completion$/i,
  utilities: /utilities commissioning/i,
  preCommissioning: /pre-commissioning/i,
  readiness: /operational readiness/i,
  rfsu: /ready for start-up/i,
  firstFeed: /first feed/i,
  performance: /performance test|reliability run/i,
  handover: /provisional acceptance|handover/i,
};
const SEQUENCES: Array<[string, string]> = [
  ['basicEngineering', 'compressorProc'],
  ['basicEngineering', 'vesselFab'],
  ['civil', 'structural'],
  ['structural', 'vesselInstall'],
  ['vesselFab', 'vesselInstall'],
  ['compressorProc', 'compressorInstall'],
  ['spoolFab', 'piping'],
  ['piping', 'mechPiping'],
  ['mechPiping', 'insulation'],
  ['vesselInstall', 'mechCompletion'],
  ['compressorInstall', 'mechCompletion'],
  ['insulation', 'mechCompletion'],
  ['electricalInstall', 'calibration'],
  ['calibration', 'loopChecking'],
  ['loopChecking', 'mechCompletion'],
  ['mechCompletion', 'preCommissioning'],
  ['utilities', 'preCommissioning'],
  ['preCommissioning', 'readiness'],
  ['readiness', 'rfsu'],
  ['rfsu', 'firstFeed'],
  ['firstFeed', 'performance'],
  ['performance', 'handover'],
];
const MILESTONES = ['ntp', 'mechCompletion', 'rfsu', 'handover'];

// Working days on a six-day week. Long-lead orders (compressor, vessels) are placed at the end of
// basic engineering; piping starts on the first structure and equipment and finishes behind them
// (start-to-start and finish-to-finish links); piping pressure tests belong to mechanical completion.
const ACTS: IndustryActivitySpec[] = [
  { id: 'M0', name: 'Notice to proceed', wbs: 'Project milestones', dur: 0, preds: [] },
  { id: 'E10', name: 'Basic engineering and HAZOP', wbs: 'Engineering', dur: 130, preds: ['M0'] },
  { id: 'E20', name: 'Detailed engineering', wbs: 'Engineering', dur: 240, preds: ['E10'] },
  { id: 'P10', name: 'Compressor package procurement', wbs: 'Procurement and fabrication', dur: 480, preds: ['E10'] },
  { id: 'P20', name: 'Pressure vessel and heat exchanger fabrication', wbs: 'Procurement and fabrication', dur: 330, preds: ['E10'] },
  { id: 'P30', name: 'Pipe spool fabrication', wbs: 'Procurement and fabrication', dur: 150, preds: [{ id: 'E20', type: 'SS', lag: 120 }] },
  { id: 'P40', name: 'Instrument and control system procurement', wbs: 'Procurement and fabrication', dur: 250, preds: [{ id: 'E20', type: 'SS', lag: 60 }] },
  { id: 'C10', name: 'Site preparation and piling', wbs: 'Civil and structural', dur: 60, preds: ['E10'] },
  { id: 'C20', name: 'Foundations and civil works', wbs: 'Civil and structural', dur: 120, preds: ['C10', { id: 'E20', type: 'SS', lag: 80 }] },
  { id: 'C30', name: 'Underground piping, drainage and firewater ring main', wbs: 'Civil and structural', dur: 90, preds: ['C10', { id: 'E20', type: 'SS', lag: 80 }] },
  { id: 'S10', name: 'Structural steel erection', wbs: 'Civil and structural', dur: 100, preds: ['C20'], resources: R('Heavy lift crane') },
  { id: 'M10', name: 'Vessel and heat exchanger installation', wbs: 'Mechanical and piping', dur: 90, preds: ['S10', 'P20'], resources: R('Heavy lift crane') },
  { id: 'M20', name: 'Compressor package installation', wbs: 'Mechanical and piping', dur: 50, preds: ['C20', 'P10'], resources: R('Heavy lift crane') },
  { id: 'M30', name: 'Pipe spool installation', wbs: 'Mechanical and piping', dur: 200, preds: ['P30', { id: 'S10', type: 'SS', lag: 30 }, { id: 'M10', type: 'FF', lag: 40 }, { id: 'M20', type: 'FF', lag: 40 }] },
  { id: 'M40', name: 'Piping hydrotest and mechanical completion of piping', wbs: 'Mechanical and piping', dur: 45, preds: ['M30'] },
  { id: 'M45', name: 'Insulation, painting and fireproofing', wbs: 'Mechanical and piping', dur: 80, preds: ['M40'] },
  { id: 'E30', name: 'Electrical and instrumentation installation', wbs: 'Electrical and instrumentation', dur: 140, preds: ['S10', 'C20', 'P40'] },
  { id: 'E35', name: 'Instrument calibration and DCS site testing', wbs: 'Electrical and instrumentation', dur: 40, preds: ['E30'] },
  { id: 'E40', name: 'Loop checking and function testing', wbs: 'Electrical and instrumentation', dur: 50, preds: ['E35'] },
  { id: 'M50', name: 'Mechanical completion', wbs: 'Project milestones', dur: 0, preds: ['M45', 'M20', 'M10', 'E40'] },
  { id: 'U10', name: 'Utilities commissioning: power, instrument air, nitrogen and firewater', wbs: 'Commissioning', dur: 45, preds: ['E30', 'C30'] },
  { id: 'X10', name: 'Pre-commissioning: flushing, cleaning, leak tests and drying', wbs: 'Commissioning', dur: 40, preds: ['M50', 'U10'] },
  { id: 'X20', name: 'Pre-start-up safety review and operational readiness', wbs: 'Commissioning', dur: 20, preds: ['X10'] },
  { id: 'X30', name: 'Ready for start-up', wbs: 'Project milestones', dur: 0, preds: ['X20'] },
  { id: 'X40', name: 'First feed and commissioning', wbs: 'Commissioning', dur: 60, preds: ['X30'] },
  { id: 'X50', name: 'Performance test and reliability run', wbs: 'Commissioning', dur: 40, preds: ['X40'] },
  { id: 'M60', name: 'Provisional acceptance and handover', wbs: 'Project milestones', dur: 0, preds: ['X50'] },
];

const pack: IndustryPack = {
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
  milestones: MILESTONES,
  resources: [
    { name: 'Heavy lift crane', kind: 'equipment', exclusive: true },
  ],
  shorthand: [
    { re: /\bMC\b|mechanical completion/i, concept: 'mechCompletion', note: 'mechanical completion closes construction and opens pre-commissioning' },
    { re: /\bRFSU\b|ready for start-up/i, concept: 'rfsu', note: 'ready for start-up is the handover from commissioning to operations' },
    { re: /\bpre-?comm\b/i, concept: 'preCommissioning', note: 'flushing, hydrotest, drying and system checks before first feed' },
    { re: /\bfirst feed\b/i, concept: 'firstFeed', note: 'first hydrocarbon or process feed into the unit' },
    { re: /\blong[- ]lead\b/i, concept: 'compressorProc', note: 'long-lead items such as compressors and vessels drive early engineering' },
  ],
  dcma: { criticalDensityMax: 0.6, note: 'pack heuristic, adjusted from DCMA default: engineering, procurement and one erection and commissioning chain make a largely linear programme, so a principal planner expects over half the activities driving; early procurement and electrical works are allowed high float' },
  cadence: 'monthly',
  kpis: ['SPI', 'mechanical completion date', 'punch list close-out rate'],
  reference: {
    brief: 'Build a greenfield gas processing unit: engineering and HAZOP, compressor and vessel procurement, civil and structural works, piping, electrical and instrumentation, mechanical completion, pre-commissioning and ready for start-up.',
    answers: answers('Build a greenfield gas processing unit with a compressor package, vessels, piping, electrical and instrumentation to ready for start-up'),
    spec: { name: 'Gas processing unit', workdays: 6, wbs: WBS, activities: ACTS, caps: { 'Heavy lift crane': 1 } },
    planner: {
      concepts: CONCEPTS,
      sequences: SEQUENCES,
      milestones: MILESTONES,
      vessels: [],
      exclusive: ['Heavy lift crane'],
      critical: ['compressorProc', 'compressorInstall', 'mechCompletion', 'preCommissioning', 'readiness', 'rfsu', 'firstFeed', 'performance', 'handover'],
    },
  },
};
export default pack;
