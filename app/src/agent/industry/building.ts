// Industry pack: buildings (residential, commercial, high-rise). Pure data, synthetic reference: no
// client, project or site names. Schema: see index.js and docs/roadmap/skedy-principal-planner.md.
import type { IndustryActivitySpec, IndustryPack } from './standards.ts';

const R = (name: string, qty = 1) => [{ name, qty }];

const concepts: Record<string, RegExp> = {
  start: /start on site/i,
  piling: /^(?!.*(cap|raft)).*piling/i,
  excavation: /excavation/i,
  pileCaps: /pile caps|raft slab/i,
  frame: /\bframe\b|\bpav(imento)?s?\.?\s*\d+/i,
  toppedOut: /topping out/i,
  curtainWall: /^(?!.*procurement).*curtain wall/i,
  roofWaterproofing: /roof waterproofing/i,
  watertight: /watertight/i,
  liftInstall: /lift installation/i,
  mepFirstFix: /mep first fix/i,
  partitions: /partitions/i,
  secondFix: /second fix/i,
  floorFinish: /floor finishes/i,
  mepTesting: /mep testing/i,
  fireTest: /fire and life-safety/i,
  snagging: /snagging/i,
  occupancy: /occupancy certificate/i,
  handover: /practical completion|handover/i,
};
const sequences: Array<[string, string]> = [
  ['piling', 'excavation'],           // piles go in from the working platform, then the bulk excavation
  ['excavation', 'pileCaps'],
  ['pileCaps', 'frame'],
  ['frame', 'roofWaterproofing'],
  ['frame', 'liftInstall'],           // lift shaft complete before the lift installers start
  ['curtainWall', 'watertight'],
  ['curtainWall', 'secondFix'],       // ceilings close and wet trades start in a zone only once its facade is closed
  ['mepFirstFix', 'partitions'],      // first fix is inspected before the partition closes it, per zone
  ['partitions', 'secondFix'],
  ['secondFix', 'floorFinish'],
  ['mepTesting', 'fireTest'],
  ['fireTest', 'snagging'],
  ['snagging', 'occupancy'],
];
const milestones = ['start', 'toppedOut', 'watertight', 'handover'];

const acts: IndustryActivitySpec[] = [
  { id: 'M0', name: 'Start on site', wbs: 'Project milestones', dur: 0, preds: [] },
  { id: 'D10', name: 'Shop drawings and approvals', wbs: 'Design and procurement', dur: 60, preds: ['M0'] },
  { id: 'P10', name: 'Curtain wall procurement and fabrication (own design, mock-up testing and fabrication)', wbs: 'Design and procurement', dur: 150, preds: ['M0'] },
  { id: 'P20', name: 'Lift procurement and delivery', wbs: 'Design and procurement', dur: 150, preds: ['D10'] },
  { id: 'P30', name: 'MEP main equipment procurement', wbs: 'Design and procurement', dur: 100, preds: ['D10'] },
  { id: 'S10', name: 'Site mobilisation and hoarding', wbs: 'Substructure', dur: 10, preds: ['M0'] },
  { id: 'S20', name: 'Bored piling', wbs: 'Substructure', dur: 30, preds: ['S10'] },
  { id: 'S30', name: 'Excavation and shoring', wbs: 'Substructure', dur: 20, preds: ['S20'] },
  { id: 'S40', name: 'Pile caps and raft slab', wbs: 'Substructure', dur: 25, preds: ['S30'] },
  { id: 'S60', name: 'Tower crane erection', wbs: 'Substructure', dur: 5, preds: ['S40'], resources: R('Tower crane') },
  // the crane goes up on the raft before the basement walls, which it serves
  { id: 'S50', name: 'Basement walls and slab', wbs: 'Substructure', dur: 30, preds: ['S40', 'S60'], resources: R('Tower crane') },
  { id: 'F10', name: 'Frame levels 1 to 4', wbs: 'Superstructure', dur: 28, preds: ['S50'], resources: R('Tower crane') },
  { id: 'F20', name: 'Frame levels 5 to 8', wbs: 'Superstructure', dur: 28, preds: ['F10'], resources: R('Tower crane') },
  { id: 'F30', name: 'Frame levels 9 to 12', wbs: 'Superstructure', dur: 28, preds: ['F20'], resources: R('Tower crane') },
  { id: 'F40', name: 'Frame roof slab and plant room', wbs: 'Superstructure', dur: 15, preds: ['F30'], resources: R('Tower crane') },
  { id: 'M10', name: 'Topping out', wbs: 'Project milestones', dur: 0, preds: ['F40'] },
  { id: 'F50', name: 'Tower crane dismantling', wbs: 'Superstructure', dur: 5, preds: ['F40'], resources: R('Tower crane') },
  { id: 'E10', name: 'Curtain wall levels 1 to 6 (zone A)', wbs: 'Envelope', dur: 40, preds: [{ id: 'F20', type: 'SS', lag: 14 }, 'P10'] },
  // cladding follows the frame up and finishes shortly after the roof slab
  { id: 'E20', name: 'Curtain wall levels 7 to 12 (zone B)', wbs: 'Envelope', dur: 40, preds: [{ id: 'F30', type: 'SS', lag: 14 }, { id: 'F40', type: 'FF', lag: 5 }, 'E10'] },
  { id: 'E30', name: 'Roof waterproofing and plant platform', wbs: 'Envelope', dur: 12, preds: ['F40'] },
  { id: 'M20', name: 'Building watertight', wbs: 'Project milestones', dur: 0, preds: ['E20', 'E30'] },
  { id: 'I10', name: 'MEP first fix (zone A)', wbs: 'Services and finishes', dur: 25, preds: [{ id: 'F20', type: 'SS', lag: 14 }] },
  { id: 'I11', name: 'MEP first fix (zone B)', wbs: 'Services and finishes', dur: 25, preds: [{ id: 'F30', type: 'SS', lag: 14 }, 'I10'] },
  { id: 'I20', name: 'Lift installation', wbs: 'Services and finishes', dur: 60, preds: ['M10', 'P20'] },
  { id: 'I30', name: 'Partitions and drylining (zone A)', wbs: 'Services and finishes', dur: 25, preds: ['I10', 'E10'] },
  { id: 'I31', name: 'Partitions and drylining (zone B)', wbs: 'Services and finishes', dur: 25, preds: ['I11', 'E20', 'I30'] },
  { id: 'I40', name: 'MEP second fix and ceilings (zone A)', wbs: 'Services and finishes', dur: 25, preds: ['I30', 'E10'] },
  { id: 'I41', name: 'MEP second fix and ceilings (zone B)', wbs: 'Services and finishes', dur: 25, preds: ['I31', 'I40', 'E20', 'E30'] },
  { id: 'I50', name: 'Floor finishes and joinery (zone A)', wbs: 'Services and finishes', dur: 20, preds: ['I40'] },
  { id: 'I51', name: 'Floor finishes and joinery (zone B)', wbs: 'Services and finishes', dur: 20, preds: ['I41', 'I50'] },
  { id: 'I60', name: 'MEP plant installation', wbs: 'Services and finishes', dur: 30, preds: ['M20', 'P30'] },
  { id: 'X10', name: 'External works and landscaping', wbs: 'External works', dur: 30, preds: ['F50', 'M20'] },
  { id: 'C10', name: 'Lift commissioning and certification', wbs: 'Commissioning and completion', dur: 15, preds: ['I20', 'I41'] },
  { id: 'C20', name: 'MEP testing and commissioning', wbs: 'Commissioning and completion', dur: 30, preds: ['I60', 'I41'] },
  { id: 'C30', name: 'Fire and life-safety integrated testing', wbs: 'Commissioning and completion', dur: 10, preds: ['C20', 'C10'] },
  { id: 'C40', name: 'Snagging and defects clearance', wbs: 'Commissioning and completion', dur: 20, preds: ['I51', 'C30', 'X10'] },
  { id: 'C45', name: 'Authority inspections and approvals', wbs: 'Commissioning and completion', dur: 15, preds: ['C30'] },
  { id: 'C50', name: 'Occupancy certificate issue by the authority', wbs: 'Commissioning and completion', dur: 20, preds: ['C40', 'C45'] },
  { id: 'M30', name: 'Practical completion and handover', wbs: 'Project milestones', dur: 0, preds: ['C50'] },
];

const pack: IndustryPack = {
  id: 'building',
  label: 'Buildings (residential, commercial, high-rise)',
  summary: 'A planner schedules substructure, the repeating frame cycle, the envelope, services and finishes by zone, then testing and handover. The critical path usually runs through the foundations and frame cycle, then the long-lead envelope, lifts and commissioning.',
  detect: /\b(building|tower|apartments?|office block|high-rise|storeys?|storey|floors?|facade|façade|curtain wall|fit-?out|basement|residential|mixed-use)\b/i,
  standards: ['csi-masterformat', 'uniformat-ii', 'iso-19650', 'aace-37r06', 'aace-27r03', 'aace-29r03', 'dcma-14', 'gao-16-89g', 'scl-protocol'],
  contracts: ['jct-sbc-2016', 'nec4-ecc-a', 'fidic-yellow-2017', 'aia-a201-2017', 'fidic-red-2017'],
  scopes: [
    { id: 'new-build', label: 'New build', wbs: ['Preliminaries', 'Substructure', 'Superstructure', 'Envelope', 'Services and finishes', 'External works', 'Commissioning and completion'],
      milestones: ['Start on site', 'Topping out', 'Building watertight', 'Practical completion'] },
    { id: 'refurbishment', label: 'Refurbishment and fit-out', wbs: ['Strip-out', 'Structural alterations', 'Services', 'Finishes', 'Commissioning and completion'],
      milestones: ['Possession', 'Strip-out complete', 'Practical completion'] },
    { id: 'tenant-fit-out', label: 'Tenant fit-out (shell and core handed over)', wbs: ['Design and approvals', 'Partitions and ceilings', 'Services', 'Finishes', 'Handover'],
      milestones: ['Access to floor', 'Fit-out complete', 'Handover'] },
  ],
  calendar: { workdays: 5, hoursPerDay: 8, note: 'Building sites in many regions work five days; check the contract and local rules, many sites add Saturdays.' },
  concepts,
  sequences,
  milestones,
  resources: [
    { name: 'Tower crane', kind: 'equipment', exclusive: true },
    { name: 'Formwork crew', kind: 'labour', exclusive: false },
    { name: 'Curtain wall installers', kind: 'labour', exclusive: false },
  ],
  shorthand: [
    { re: /\bwatertight\b|\bweathertight\b/i, concept: 'watertight', note: 'envelope closed so ceilings and wet trades can start' },
    { re: /\btopped out\b|\btop out\b/i, concept: 'toppedOut', note: 'structure complete to the roof slab' },
    { re: /\bcore and shell\b|\bshell\b/i, concept: 'frame', note: 'structure and envelope without fit-out' },
    { re: /\bfirst fix\b/i, concept: 'mepFirstFix', note: 'concealed services installed before the walls and ceilings close' },
    { re: /\bsecond fix\b/i, concept: 'secondFix', note: 'visible fittings after closing' },
    { re: /\bpav(imento)?s?\.?\s*\d+|\blaje\b/i, concept: 'frame', note: 'Portuguese-origin floor words: pavimento (Pav 3 = level 3) and laje (slab)' },
    { re: /\balvenaria\b/i, concept: 'partitions', note: 'masonry walling' },
    { re: /\bestacas?\b/i, concept: 'piling', note: 'piles' },
    { re: /\bsnagging\b|\bpunch list\b/i, concept: 'snagging', note: 'defects list worked off before handover' },
    { re: /\bpc\b|\bpractical completion\b/i, concept: 'handover', note: 'the contract date the owner takes the building' },
    { re: /\bcof?o\b|\boccupancy\b/i, concept: 'occupancy', note: 'authority certificate to occupy' },
  ],
  dcma: { longDurationDays: 150, note: 'Long-duration limit adjusted from 44 wd to 150 wd. Procurement and approval packages (curtain wall, lifts) run 100 days or more by nature; judge the 44 day rule on site activities only.' },
  cadence: 'monthly',
  kpis: ['SPI', 'floors per month', 'frame cycle days per floor', 'shop drawing approvals outstanding'],
  reference: {
    brief: 'Build a twelve-storey residential tower with one basement: bored piling, raft, concrete frame on a tower crane, curtain wall facade, lifts, mechanical and electrical services, finishes in two zones, testing, and handover after the occupancy certificate. Lump sum building contract.',
    answers: { describe: 'Twelve-storey residential tower with one basement, concrete frame, curtain wall, lifts, lump sum', type: 'building', location: 'urban site', start: '2026-11-02', calendar: '5 days', milestones: 'start on site, topping out, watertight, practical completion', exclude: '', detail: 'resources' },
    spec: { name: 'Twelve-storey residential tower', workdays: 5, wbs: [...new Set(acts.map(a => a.wbs))], activities: acts, caps: { 'Tower crane': 1 } },
    planner: { concepts, sequences, milestones, vessels: [], exclusive: ['Tower crane'], groupBy: /\(zone ([AB])\)/,
      critical: ['piling', 'excavation', 'pileCaps', 'frame', 'curtainWall', 'secondFix', 'mepTesting', 'fireTest', 'snagging', 'occupancy'] },
  },
};
export default pack;
