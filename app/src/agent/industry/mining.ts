// Skedy industry pack: greenfield mine development. Pure data, synthetic.
// A mining planner builds the pit, the haul roads, the tailings facility and the processing plant
// to one target: first ore through the crusher, then ramp-up to nameplate. The mill supply and the
// plant build usually drive the path; pre-strip and the tailings starter embankment must be ready
// so ore, water and tailings can actually be handled when commissioning starts.
import type { IndustryActivitySpec, IndustryPack } from './standards.ts';

const TODAY = '2026-11-02';
const answers = (describe: string, extra: Record<string, any> = {}) => ({
  describe, type: 'mining', location: 'remote greenfield mine site', start: TODAY,
  calendar: '7 days, 12-hour shifts', milestones: 'project approval, mechanical completion, first ore, commercial production',
  exclude: '', detail: 'resources', ...extra,
});
const R = (name: string, qty = 1) => [{ name, qty }];

const WBS = ['Engineering and permitting', 'Procurement', 'Site infrastructure', 'Mine pre-production', 'Tailings and water', 'Processing plant', 'Commissioning and ramp-up', 'Project milestones'];

const CONCEPTS: Record<string, RegExp> = {
  permits: /permits granted/i,
  approval: /project approval/i,
  design: /detailed design and construction-level permits/i,
  millProcurement: /mill procurement/i,
  fleetProcurement: /mining fleet procurement/i,
  plantProcurement: /process plant equipment procurement/i,
  clearing: /site clearing and camp/i,
  haulRoad: /haul road/i,
  power: /power supply and substation/i,
  preStrip: /pre-strip/i,
  stockpile: /run-of-mine stockpile/i,
  tailingsReview: /independent tailings design review/i,
  tsf: /tailings storage facility/i,
  tailingsPipeline: /tailings pipeline and process water/i,
  water: /water management/i,
  foundations: /plant earthworks and foundations/i,
  crusher: /crushing circuit/i,
  millInstall: /mill installation/i,
  steelPiping: /structural steel, tanks and piping/i,
  electrical: /electrical and instrumentation/i,
  mechCompletion: /^mechanical completion/i,
  dryComm: /dry commissioning/i,
  wetComm: /wet commissioning/i,
  firstOre: /first ore/i,
  rampUp: /ramp-up/i,
  commercial: /commercial production/i,
};
const SEQUENCES: Array<[string, string]> = [
  ['permits', 'approval'],
  ['clearing', 'haulRoad'],
  ['clearing', 'foundations'],
  ['haulRoad', 'preStrip'],
  ['fleetProcurement', 'preStrip'],
  ['preStrip', 'stockpile'],
  ['tailingsReview', 'tsf'],
  ['foundations', 'millInstall'],
  ['millProcurement', 'millInstall'],
  ['foundations', 'steelPiping'],
  ['steelPiping', 'mechCompletion'],
  ['electrical', 'mechCompletion'],
  ['mechCompletion', 'dryComm'],
  ['dryComm', 'wetComm'],
  ['water', 'wetComm'],
  ['wetComm', 'firstOre'],
  ['stockpile', 'firstOre'],
  ['tsf', 'firstOre'],
  ['tailingsPipeline', 'firstOre'],
  ['firstOre', 'rampUp'],
  ['rampUp', 'commercial'],
];
const MILESTONES = ['permits', 'approval', 'mechCompletion', 'firstOre', 'commercial'];

// Elapsed days on a 7-day grid. Major mine permits (environmental approval, mining licence, water)
// take one to three years and sit before the schedule starts: the first milestone is their grant.
// Ramp-up to 80 percent of nameplate over a test period is what usually defines commercial production.
const ACTS: IndustryActivitySpec[] = [
  { id: 'M00', name: 'Mining licence and environmental permits granted', wbs: 'Project milestones', dur: 0, preds: [] },
  { id: 'M0', name: 'Project approval and notice to proceed', wbs: 'Project milestones', dur: 0, preds: ['M00'] },
  { id: 'E10', name: 'Detailed design and construction-level permits', wbs: 'Engineering and permitting', dur: 150, preds: ['M0'] },
  { id: 'E20', name: 'Independent tailings design review', wbs: 'Engineering and permitting', dur: 60, preds: ['E10'] },
  { id: 'P10', name: 'SAG and ball mill procurement', wbs: 'Procurement', dur: 550, preds: ['M0'] },
  { id: 'P20', name: 'Mining fleet procurement: trucks and excavators', wbs: 'Procurement', dur: 330, preds: ['M0'] },
  { id: 'P30', name: 'Process plant equipment procurement', wbs: 'Procurement', dur: 330, preds: ['E10'] },
  { id: 'C10', name: 'Site clearing and camp construction', wbs: 'Site infrastructure', dur: 90, preds: ['M0'] },
  { id: 'C20', name: 'Haul road and access road construction', wbs: 'Site infrastructure', dur: 120, preds: ['C10', 'E10'] },
  { id: 'C30', name: 'Power supply and substation', wbs: 'Site infrastructure', dur: 300, preds: ['E10'] },
  { id: 'D10', name: 'Pre-strip: overburden removal', wbs: 'Mine pre-production', dur: 240, preds: ['C20', 'P20'], resources: R('Mining fleet') },
  { id: 'D20', name: 'Run-of-mine stockpile build', wbs: 'Mine pre-production', dur: 90, preds: ['D10'], resources: R('Mining fleet') },
  { id: 'T10', name: 'Tailings storage facility starter embankment', wbs: 'Tailings and water', dur: 300, preds: ['C10', 'E20'] },
  { id: 'T20', name: 'Water management and diversion works', wbs: 'Tailings and water', dur: 150, preds: ['C20'] },
  { id: 'T30', name: 'Tailings pipeline and process water supply', wbs: 'Tailings and water', dur: 120, preds: ['T20', 'C30'] },
  { id: 'L10', name: 'Plant earthworks and foundations', wbs: 'Processing plant', dur: 180, preds: ['C10', 'E10'] },
  { id: 'L20', name: 'Crushing circuit installation', wbs: 'Processing plant', dur: 120, preds: ['L10', 'P30'], resources: R('Heavy lift crane') },
  { id: 'L30', name: 'Mill installation', wbs: 'Processing plant', dur: 120, preds: ['L10', 'P10'], resources: R('Heavy lift crane') },
  { id: 'L40', name: 'Structural steel, tanks and piping', wbs: 'Processing plant', dur: 240, preds: ['L10', 'P30', { id: 'L30', type: 'SS', lag: 30 }, { id: 'L30', type: 'FF', lag: 40 }] },
  { id: 'L50', name: 'Electrical and instrumentation', wbs: 'Processing plant', dur: 180, preds: [{ id: 'L30', type: 'SS', lag: 60 }, 'C30'] },
  { id: 'M10', name: 'Mechanical completion of plant', wbs: 'Project milestones', dur: 0, preds: ['L20', 'L40', 'L50'] },
  { id: 'X10', name: 'Dry commissioning', wbs: 'Commissioning and ramp-up', dur: 40, preds: ['M10'] },
  { id: 'X20', name: 'Wet commissioning with process water', wbs: 'Commissioning and ramp-up', dur: 30, preds: ['X10', 'T20'] },
  { id: 'X30', name: 'First ore through the crusher', wbs: 'Commissioning and ramp-up', dur: 0, preds: ['X20', 'D20', 'T10', 'T30'] },
  { id: 'X40', name: 'Ramp-up to 80 percent of nameplate capacity', wbs: 'Commissioning and ramp-up', dur: 200, preds: ['X30'] },
  { id: 'M20', name: 'Commercial production declared after the test period', wbs: 'Project milestones', dur: 0, preds: ['X40'] },
];

const pack: IndustryPack = {
  id: 'mining',
  label: 'Mining (greenfield mine, pit, plant and tailings)',
  summary: 'Mines are usually procured as EPCM (engineering, procurement and construction management, a reimbursable management contract), with the owner holding the interfaces. A mining planner sequences engineering and permitting, long-lead mill and fleet procurement, haul roads, pre-strip, the tailings facility and the processing plant to first ore, then plans the ramp-up to nameplate. The mill supply and the plant erection usually drive; the tailings embankment and pre-strip are the common late surprises.',
  detect: /\b(mine|mining|open[- ]pit|pre-strip|overburden|haul road|haul truck|tailings|concentrator|processing plant|ore body|first ore)\b/i,
  standards: ['aace-29r03', 'aace-49r06', 'dcma-14', 'gistm'],
  contracts: ['reimbursable', 'epc-lstk', 'unit-rate'],
  scopes: [
    { id: 'greenfield-mine', label: 'Greenfield mine and concentrator', wbs: ['Engineering and permitting', 'Procurement', 'Site infrastructure', 'Mine pre-production', 'Tailings and water', 'Processing plant', 'Commissioning and ramp-up'], milestones: ['Mechanical completion', 'First ore', 'Commercial production'] },
    { id: 'plant-expansion', label: 'Processing plant expansion', wbs: ['Engineering and permitting', 'Procurement', 'Processing plant', 'Commissioning and ramp-up'], milestones: ['Mechanical completion', 'First ore'] },
  ],
  calendar: { workdays: 7, hoursPerDay: 12, note: 'mines run seven days on 12-hour shifts, often on a fly-in fly-out roster; weather seasons such as wet or winter seasons are held as calendar exceptions or as float in earthworks, not as separate activities' },
  concepts: CONCEPTS,
  sequences: SEQUENCES,
  milestones: MILESTONES,
  resources: [
    { name: 'Heavy lift crane', kind: 'equipment', exclusive: true },
    { name: 'Mining fleet', kind: 'equipment', exclusive: false },
  ],
  shorthand: [
    { re: /\bROM\b/i, concept: 'stockpile', note: 'run-of-mine ore is the ore stockpiled ahead of the crusher' },
    { re: /\bTSF\b/i, concept: 'tsf', note: 'tailings storage facility; its starter embankment must be ready before wet commissioning' },
    { re: /\bpre-?strip\b/i, concept: 'preStrip', note: 'overburden is removed to expose the first ore' },
    { re: /\bfirst ore\b|\bfirst concentrate\b/i, concept: 'firstOre', note: 'first ore through the crusher marks the start of commissioning with feed' },
    { re: /\bnameplate\b/i, concept: 'rampUp', note: 'nameplate capacity is the design throughput reached at the end of ramp-up' },
  ],
  dcma: { criticalDensityMax: 0.5, highFloatDays: 120, note: 'pack heuristic, adjusted from DCMA default: a mine is a set of parallel streams (pit, plant, tailings, power) that join at wet commissioning, so only the longest stream is critical; pre-production and infrastructure streams are expected to carry months of float' },
  cadence: 'monthly',
  kpis: ['SPI', 'plant mechanical completion percentage', 'tonnes pre-stripped', 'ramp-up percentage of nameplate'],
  reference: {
    brief: 'Develop a greenfield open-pit mine and concentrator: permitting, mill and mining fleet procurement, haul roads and pre-strip, tailings starter embankment, plant construction, commissioning, first ore and ramp-up to nameplate.',
    answers: answers('Develop a greenfield open-pit mine with a concentrator, tailings facility and haul roads, to first ore and ramp-up'),
    spec: { name: 'Greenfield mine and concentrator', workdays: 7, wbs: WBS, activities: ACTS, caps: { 'Heavy lift crane': 1 } },
    planner: {
      concepts: CONCEPTS,
      sequences: SEQUENCES,
      milestones: MILESTONES,
      vessels: [],
      exclusive: ['Heavy lift crane'],
      critical: ['millProcurement', 'millInstall', 'steelPiping', 'mechCompletion', 'dryComm', 'wetComm', 'firstOre', 'rampUp', 'commercial'],
    },
  },
};
export default pack;
