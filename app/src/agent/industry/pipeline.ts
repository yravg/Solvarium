// Skedy industry pack: onshore pipelines and linear utilities. Pure data, synthetic.
// A pipeline planner builds a linear spread: clearing, grading, stringing, welding, testing of
// welds, coating, trenching, lowering-in and backfill run as overlapping crews that follow each
// other down the right-of-way (start-to-start with lags), so the spread rate sets the duration.
// Special crossings and the hydrotest then close the line. The sequences listed are the strict
// finish-to-start gates only; the spread itself is deliberately overlapped.
import type { IndustryActivityPred, IndustryActivitySpec, IndustryPack } from './standards.ts';

const TODAY = '2026-11-02';
const answers = (describe: string, extra: Record<string, any> = {}) => ({
  describe, type: 'pipeline', location: 'onshore rural right-of-way', start: TODAY,
  calendar: '6 days, 10-hour shifts', milestones: 'notice to proceed, mechanical completion, pipeline in service',
  exclude: '', detail: 'resources', ...extra,
});
const R = (name: string, qty = 1) => [{ name, qty }];
const SS = (id: string, lag: number): IndustryActivityPred => ({ id, type: 'SS', lag });
const FF = (id: string, lag: number): IndustryActivityPred => ({ id, type: 'FF', lag });

const WBS = ['Engineering and permits', 'Procurement', 'Right-of-way', 'Pipeline spread', 'Special crossings', 'Stations', 'Testing and commissioning', 'Project milestones'];

const CONCEPTS: Record<string, RegExp> = {
  ntp: /notice to proceed/i,
  permitting: /regulatory permits and environmental approvals/i,
  qualification: /welder qualification/i,
  pipeProcurement: /line pipe procurement/i,
  fittingsProcurement: /valves, fittings and pig trap procurement/i,
  scadaProcurement: /scada, telecoms and leak detection procurement/i,
  clearing: /right-of-way clearing/i,
  grading: /topsoil strip and grading/i,
  stringing: /stringing/i,
  welding: /bending and welding/i,
  ndt: /ndt of girth welds/i,
  coating: /field joint coating/i,
  trenching: /trenching/i,
  lowering: /lowering-in/i,
  backfill: /backfill/i,
  hddRoad: /road and rail crossings/i,
  pullString: /pull-string/i,
  hddRiver: /river crossing/i,
  station: /launcher and receiver station/i,
  hydrotest: /hydrostatic test/i,
  dewatering: /dewatering/i,
  tieIns: /tie-ins to existing network/i,
  tieInNdt: /ndt of tie-in/i,
  cp: /cathodic protection/i,
  scada: /scada, telecoms and leak detection commissioning/i,
  mechCompletion: /^mechanical completion/i,
  ili: /in-line inspection/i,
  reinstatement: /reinstatement/i,
  gasIn: /drying, nitrogen purge and gas-in/i,
  inService: /pipeline in service/i,
};
const SEQUENCES: Array<[string, string]> = [
  ['permitting', 'clearing'],
  ['qualification', 'welding'],
  ['pipeProcurement', 'stringing'],
  ['pullString', 'hddRiver'],
  ['hydrotest', 'dewatering'],
  ['hydrotest', 'tieIns'],
  ['tieIns', 'tieInNdt'],
  ['station', 'tieIns'],
  ['dewatering', 'mechCompletion'],
  ['tieInNdt', 'mechCompletion'],
  ['cp', 'mechCompletion'],
  ['mechCompletion', 'ili'],
  ['ili', 'gasIn'],
  ['scada', 'gasIn'],
  ['gasIn', 'inService'],
];

const MILESTONES = ['ntp', 'mechCompletion', 'inService'];

// Working days on a six-day week. Land access runs parcel by parcel: clearing starts on the first
// parcels (start-to-start) and cannot finish before the last one is secured (finish-to-finish).
// The spread crews overlap with start-to-start and finish-to-finish links; hydrotest runs in sections
// behind the backfill, and the river crossing is pretested as its own section.
const ACTS: IndustryActivitySpec[] = [
  { id: 'M0', name: 'Notice to proceed', wbs: 'Project milestones', dur: 0, preds: [] },
  { id: 'E10', name: 'Route survey and geotechnical investigation', wbs: 'Engineering and permits', dur: 90, preds: ['M0'] },
  { id: 'E15', name: 'Regulatory permits and environmental approvals', wbs: 'Engineering and permits', dur: 300, preds: ['E10'] },
  { id: 'E20', name: 'Land access by parcel: easements and landowner agreements', wbs: 'Engineering and permits', dur: 330, preds: ['E10'] },
  { id: 'E30', name: 'Welding procedure and welder qualification', wbs: 'Engineering and permits', dur: 70, preds: ['E10'] },
  { id: 'P10', name: 'Line pipe procurement and delivery', wbs: 'Procurement', dur: 320, preds: ['M0'] },
  { id: 'P20', name: 'Valves, fittings and pig trap procurement', wbs: 'Procurement', dur: 150, preds: ['E10'] },
  { id: 'P30', name: 'SCADA, telecoms and leak detection procurement', wbs: 'Procurement', dur: 200, preds: ['E10'] },
  { id: 'R05', name: 'Spread mobilisation and camp set-up', wbs: 'Right-of-way', dur: 40, preds: ['E15'] },
  { id: 'R10', name: 'Right-of-way clearing and fencing', wbs: 'Right-of-way', dur: 60, preds: ['R05', SS('E20', 60), FF('E20', 20)] },
  { id: 'R20', name: 'Topsoil strip and grading', wbs: 'Right-of-way', dur: 60, preds: [SS('R10', 10), FF('R10', 10)] },
  { id: 'L10', name: 'Pipe stringing along the right-of-way', wbs: 'Pipeline spread', dur: 55, preds: ['P10', SS('R20', 10)] },
  { id: 'L20', name: 'Bending and welding of pipe strings', wbs: 'Pipeline spread', dur: 70, preds: ['E30', SS('L10', 8), FF('L10', 8)] },
  { id: 'L30', name: 'NDT of girth welds', wbs: 'Pipeline spread', dur: 70, preds: [SS('L20', 4), FF('L20', 4)] },
  { id: 'L40', name: 'Field joint coating', wbs: 'Pipeline spread', dur: 70, preds: [SS('L30', 3), FF('L30', 3)] },
  { id: 'L50', name: 'Trenching', wbs: 'Pipeline spread', dur: 65, preds: [SS('R20', 20), FF('R20', 20)] },
  { id: 'L60', name: 'Lowering-in', wbs: 'Pipeline spread', dur: 65, preds: [SS('L40', 5), SS('L50', 5), FF('L40', 5), FF('L50', 5)] },
  { id: 'L70', name: 'Backfill and padding', wbs: 'Pipeline spread', dur: 60, preds: [SS('L60', 5), FF('L60', 5)] },
  { id: 'H05', name: 'Pull-string fabrication and pretest', wbs: 'Special crossings', dur: 60, preds: ['E15', SS('P10', 100)] },
  { id: 'H10', name: 'Directional drilling of road and rail crossings', wbs: 'Special crossings', dur: 35, preds: ['E15', 'R10'], resources: R('Drilling rig') },
  { id: 'H20', name: 'Directional drilling and pull of river crossing', wbs: 'Special crossings', dur: 45, preds: ['H10', 'H05'], resources: R('Drilling rig') },
  { id: 'S10', name: 'Launcher and receiver station construction', wbs: 'Stations', dur: 90, preds: ['E15', 'P20'] },
  { id: 'X10', name: 'Hydrostatic test, section 1 of 3', wbs: 'Testing and commissioning', dur: 20, preds: [SS('L70', 60)], resources: R('Hydrotest pump spread') },
  { id: 'X11', name: 'Hydrostatic test, section 2 of 3', wbs: 'Testing and commissioning', dur: 20, preds: ['X10'], resources: R('Hydrotest pump spread') },
  { id: 'X12', name: 'Hydrostatic test, section 3 of 3 with river crossing', wbs: 'Testing and commissioning', dur: 20, preds: ['X11', 'H20', FF('L70', 15)], resources: R('Hydrotest pump spread') },
  { id: 'X20', name: 'Dewatering, cleaning and drying of test sections', wbs: 'Testing and commissioning', dur: 10, preds: ['X12'] },
  { id: 'T10', name: 'Tie-ins to existing network', wbs: 'Testing and commissioning', dur: 15, preds: ['X12', 'S10'] },
  { id: 'T20', name: 'NDT of tie-in welds', wbs: 'Testing and commissioning', dur: 10, preds: ['T10'] },
  { id: 'CP10', name: 'Cathodic protection installation and commissioning', wbs: 'Testing and commissioning', dur: 40, preds: ['L70'] },
  { id: 'SC10', name: 'SCADA, telecoms and leak detection commissioning', wbs: 'Testing and commissioning', dur: 60, preds: ['P30', 'S10', 'L70'] },
  { id: 'M10', name: 'Mechanical completion', wbs: 'Project milestones', dur: 0, preds: ['X20', 'T20', 'CP10'] },
  { id: 'I10', name: 'Baseline in-line inspection: geometry and metal loss run', wbs: 'Testing and commissioning', dur: 30, preds: ['M10'] },
  { id: 'RE10', name: 'Right-of-way reinstatement and restoration', wbs: 'Right-of-way', dur: 40, preds: [SS('L70', 10), FF('L70', 20)] },
  { id: 'X30', name: 'Drying, nitrogen purge and gas-in', wbs: 'Testing and commissioning', dur: 10, preds: ['I10', 'SC10'] },
  { id: 'M20', name: 'Pipeline in service', wbs: 'Project milestones', dur: 0, preds: ['X30', 'RE10'] },
];

const pack: IndustryPack = {
  id: 'pipeline',
  label: 'Pipelines and linear utilities (onshore)',
  summary: 'A pipeline planner builds the line as an overlapping spread down the right-of-way, driven by line pipe delivery and the spread rate, then closes it with special crossings, the hydrotest and tie-ins to the existing network. Land access, permits and crossings by drilling are the usual late surprises.',
  detect: /\b(pipeline|pipe ?line|right[- ]of[- ]way|\brow\b|girth weld|stringing|hydrotest|hydrostatic test|lowering-in|pig launcher|flowline|water main|gas main)\b/i,
  standards: ['aace-29r03', 'aace-49r06', 'dcma-14', 'asme-b31-8', 'api-1104', 'iso-13623'],
  contracts: ['unit-rate', 'epc-lstk', 'fidic-red-2017'],
  scopes: [
    { id: 'trunk-pipeline', label: 'Onshore trunk pipeline', wbs: ['Engineering and permits', 'Procurement', 'Right-of-way', 'Pipeline spread', 'Special crossings', 'Stations', 'Testing and commissioning'], milestones: ['Mechanical completion', 'Pipeline in service'] },
    { id: 'utility-main', label: 'Water or gas utility main in an urban corridor', wbs: ['Engineering and permits', 'Procurement', 'Pipeline spread', 'Testing and commissioning'], milestones: ['Pipeline in service'] },
  ],
  calendar: { workdays: 6, hoursPerDay: 10, note: 'pipeline spreads work six days of ten-hour shifts; wet season and landowner restrictions are held as calendar exceptions, and the spread rate in kilometres per day sets the durations of the linear crews' },
  concepts: CONCEPTS,
  sequences: SEQUENCES,
  milestones: MILESTONES,
  resources: [
    { name: 'Drilling rig', kind: 'equipment', exclusive: true },
    { name: 'Hydrotest pump spread', kind: 'equipment', exclusive: true },
  ],
  shorthand: [
    { re: /\bROW\b|right[- ]of[- ]way/i, concept: 'clearing', note: 'the right-of-way is the working corridor; clearing needs permits and land access first' },
    { re: /\bHDD\b|directional drill/i, concept: 'hddRiver', note: 'horizontal directional drilling is used for rivers, roads and rail crossings' },
    { re: /\bhydro-?test\b/i, concept: 'hydrotest', note: 'hydrostatic strength and leak test of each pipeline section' },
    { re: /\btie-?in\b/i, concept: 'tieIns', note: 'the new line is welded into the existing network after the hydrotest' },
    { re: /\bgas-?in\b|\bfirst gas\b/i, concept: 'gasIn', note: 'drying and purging, then the line is filled with gas' },
  ],
  dcma: { criticalDensityMax: 0.6, highFloatDays: 90, note: 'pack heuristic, adjusted from DCMA default: a linear spread is driven by start-to-start and finish-to-finish links with lags, so a low finish-to-start share and many positive lags are normal here and not a logic defect; stations and fittings procurement carry months of float' },
  cadence: 'weekly',
  kpis: ['SPI', 'weld repair rate', 'kilometres lowered-in per week', 'crossings completed'],
  reference: {
    brief: 'Build a 60 km onshore gas pipeline: permits and land access, right-of-way clearing and grading, stringing, welding, NDT, coating, trenching, lowering-in and backfill, a river and road crossing by drilling, launcher and receiver stations, hydrotest, tie-ins and gas-in.',
    answers: answers('Build a 60 km onshore gas pipeline with a river crossing by directional drilling, hydrotest, tie-ins and gas-in'),
    spec: { name: 'Onshore gas pipeline', workdays: 6, wbs: WBS, activities: ACTS, caps: { 'Drilling rig': 1, 'Hydrotest pump spread': 1 } },
    planner: {
      concepts: CONCEPTS,
      sequences: SEQUENCES,
      milestones: MILESTONES,
      vessels: [],
      exclusive: ['Drilling rig', 'Hydrotest pump spread'],
      critical: ['permitting', 'stringing', 'welding', 'ndt', 'coating', 'lowering', 'backfill', 'hydrotest', 'mechCompletion', 'ili', 'gasIn', 'inService'],
    },
  },
};
export default pack;
