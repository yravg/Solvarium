// Skedy industry pack: onshore pipelines and linear utilities. Pure data, synthetic.
// A pipeline planner builds a linear spread: clearing, grading, stringing, welding, testing of
// welds, coating, trenching, lowering-in and backfill run as overlapping crews that follow each
// other down the right-of-way (start-to-start with lags), so the spread rate sets the duration.
// Special crossings and the hydrotest then close the line. The sequences listed are the strict
// finish-to-start gates only; the spread itself is deliberately overlapped.
const TODAY = '2026-11-02';
const answers = (describe, extra = {}) => ({
  describe, type: 'pipeline', location: 'onshore rural right-of-way', start: TODAY,
  calendar: '6 days, 10-hour shifts', milestones: 'notice to proceed, mechanical completion, pipeline in service',
  exclude: '', detail: 'resources', ...extra,
});
const R = (name, qty = 1) => [{ name, qty }];
const SS = (id, lag) => ({ id, type: 'SS', lag });
const FF = (id, lag) => ({ id, type: 'FF', lag });

const WBS = ['Engineering and permits', 'Procurement', 'Right-of-way', 'Pipeline spread', 'Special crossings', 'Stations', 'Testing and commissioning', 'Project milestones'];

const CONCEPTS = {
  ntp: /notice to proceed/i,
  permitting: /route survey, permits and land access/i,
  pipeProcurement: /line pipe procurement/i,
  fittingsProcurement: /valves, fittings and pig trap procurement/i,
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
  hddRiver: /river crossing/i,
  station: /launcher and receiver station/i,
  hydrotest: /hydrostatic test/i,
  dewatering: /dewatering/i,
  tieIns: /tie-ins to existing network/i,
  tieInNdt: /ndt of tie-in/i,
  mechCompletion: /^mechanical completion/i,
  reinstatement: /reinstatement/i,
  gasIn: /drying, nitrogen purge and gas-in/i,
  inService: /pipeline in service/i,
};
const SEQUENCES = [
  ['permitting', 'clearing'],
  ['pipeProcurement', 'stringing'],
  ['backfill', 'hydrotest'],
  ['hddRiver', 'hydrotest'],
  ['hydrotest', 'dewatering'],
  ['hydrotest', 'tieIns'],
  ['tieIns', 'tieInNdt'],
  ['station', 'tieIns'],
  ['dewatering', 'mechCompletion'],
  ['tieInNdt', 'mechCompletion'],
  ['mechCompletion', 'gasIn'],
  ['gasIn', 'inService'],
];

const MILESTONES = ['ntp', 'mechCompletion', 'inService'];

const ACTS = [
  { id: 'M0', name: 'Notice to proceed', wbs: 'Project milestones', dur: 0, preds: [] },
  { id: 'E10', name: 'Route survey, permits and land access', wbs: 'Engineering and permits', dur: 90, preds: ['M0'] },
  { id: 'P10', name: 'Line pipe procurement and delivery', wbs: 'Procurement', dur: 150, preds: ['M0'] },
  { id: 'P20', name: 'Valves, fittings and pig trap procurement', wbs: 'Procurement', dur: 120, preds: ['M0'] },
  { id: 'R10', name: 'Right-of-way clearing and fencing', wbs: 'Right-of-way', dur: 60, preds: ['E10'] },
  { id: 'R20', name: 'Topsoil strip and grading', wbs: 'Right-of-way', dur: 60, preds: [SS('R10', 10)] },
  { id: 'L10', name: 'Pipe stringing along the right-of-way', wbs: 'Pipeline spread', dur: 55, preds: ['P10', SS('R20', 10)] },
  { id: 'L20', name: 'Bending and welding of pipe strings', wbs: 'Pipeline spread', dur: 70, preds: [SS('L10', 8)] },
  { id: 'L30', name: 'NDT of girth welds', wbs: 'Pipeline spread', dur: 70, preds: [SS('L20', 4)] },
  { id: 'L40', name: 'Field joint coating', wbs: 'Pipeline spread', dur: 70, preds: [SS('L30', 3)] },
  { id: 'L50', name: 'Trenching', wbs: 'Pipeline spread', dur: 65, preds: [SS('R20', 20)] },
  { id: 'L60', name: 'Lowering-in', wbs: 'Pipeline spread', dur: 65, preds: [SS('L40', 5), SS('L50', 5)] },
  { id: 'L70', name: 'Backfill and padding', wbs: 'Pipeline spread', dur: 60, preds: [SS('L60', 5)] },
  { id: 'H10', name: 'Directional drilling of road and rail crossings', wbs: 'Special crossings', dur: 35, preds: ['E10', 'R10'], resources: R('Drilling rig') },
  { id: 'H20', name: 'Directional drilling of river crossing', wbs: 'Special crossings', dur: 45, preds: ['H10', 'P10'], resources: R('Drilling rig') },
  { id: 'S10', name: 'Launcher and receiver station construction', wbs: 'Stations', dur: 90, preds: ['E10', 'P20'] },
  { id: 'X10', name: 'Hydrostatic test of pipeline sections', wbs: 'Testing and commissioning', dur: 25, preds: ['L70', 'H20'] },
  { id: 'X20', name: 'Dewatering, cleaning and gauging', wbs: 'Testing and commissioning', dur: 10, preds: ['X10'] },
  { id: 'T10', name: 'Tie-ins to existing network', wbs: 'Testing and commissioning', dur: 15, preds: ['X10', 'S10'] },
  { id: 'T20', name: 'NDT of tie-in welds', wbs: 'Testing and commissioning', dur: 5, preds: ['T10'] },
  { id: 'M10', name: 'Mechanical completion', wbs: 'Project milestones', dur: 0, preds: ['X20', 'T20'] },
  { id: 'RE10', name: 'Right-of-way reinstatement and restoration', wbs: 'Right-of-way', dur: 40, preds: [SS('L70', 10), FF('L70', 20)] },
  { id: 'X30', name: 'Drying, nitrogen purge and gas-in', wbs: 'Testing and commissioning', dur: 10, preds: ['M10'] },
  { id: 'M20', name: 'Pipeline in service', wbs: 'Project milestones', dur: 0, preds: ['X30', 'RE10'] },
];

export default {
  id: 'pipeline',
  label: 'Pipelines and linear utilities (onshore)',
  summary: 'A pipeline planner builds the line as an overlapping spread down the right-of-way, driven by line pipe delivery and the spread rate, then closes it with special crossings, the hydrotest and tie-ins to the existing network. Land access, permits and crossings by drilling are the usual late surprises.',
  detect: /\b(pipeline|pipe ?line|right[- ]of[- ]way|\brow\b|girth weld|stringing|hydrotest|hydrostatic test|lowering-in|pig launcher|flowline|water main|gas main)\b/i,
  standards: ['aace-29r03', 'aace-49r06', 'dcma-14', 'asme-b31-8', 'iso-13623'],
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
  dcma: { criticalDensityMax: 0.6, highFloatDays: 90, note: 'a linear spread is driven by start-to-start and finish-to-finish links with lags, so a low finish-to-start share and many positive lags are normal here and not a logic defect; stations and fittings procurement carry months of float' },
  cadence: 'weekly',
  kpis: ['SPI', 'weld repair rate', 'kilometres lowered-in per week', 'crossings completed'],
  reference: {
    brief: 'Build a 60 km onshore gas pipeline: permits and land access, right-of-way clearing and grading, stringing, welding, NDT, coating, trenching, lowering-in and backfill, a river and road crossing by drilling, launcher and receiver stations, hydrotest, tie-ins and gas-in.',
    answers: answers('Build a 60 km onshore gas pipeline with a river crossing by directional drilling, hydrotest, tie-ins and gas-in'),
    spec: { name: 'Onshore gas pipeline', workdays: 6, wbs: WBS, activities: ACTS, caps: { 'Drilling rig': 1 } },
    planner: {
      concepts: CONCEPTS,
      sequences: SEQUENCES,
      milestones: MILESTONES,
      vessels: [],
      exclusive: ['Drilling rig'],
      critical: ['pipeProcurement', 'stringing', 'welding', 'ndt', 'coating', 'lowering', 'backfill', 'hydrotest', 'tieIns', 'mechCompletion', 'gasIn', 'inService'],
    },
  },
};
