// Industry pack: roads (earthworks, drainage, pavement layers, road furniture, traffic management).
// Pure data, synthetic reference: no client, road or project names. Schema: see index.js.
import type { IndustryActivitySpec, IndustryPack } from './standards.ts';

const R = (name: string, qty = 1) => [{ name, qty }];

const concepts: Record<string, RegExp> = {
  start: /start of works/i,
  mixDesign: /mix design/i,
  utilities: /utility/i,
  tmSetup: /traffic management stage 1/i,
  clearing: /clearing/i,
  drainage: /drainage and culverts/i,
  earthworks: /earthworks/i,
  subBase: /sub-?base/i,
  base: /base course/i,
  binder: /binder course/i,
  binderWidened: /binder course, widened side/i,
  tmSwitch: /traffic switch|stage 2/i,
  rehab: /rehabilitation/i,
  binderExisting: /binder course, existing side/i,
  wearing: /wearing course/i,
  shoulders: /shoulders/i,
  guardrail: /guardrail/i,
  markings: /road markings/i,
  testing: /pavement testing/i,
  tmEnd: /traffic management stage 3/i,
  takeOver: /taking-over/i,
};
const sequences: Array<[string, string]> = [
  ['mixDesign', 'binder'],            // no asphalt before the mix design and trial section are approved
  ['tmSetup', 'clearing'],
  ['clearing', 'earthworks'],
  ['earthworks', 'subBase'],
  ['drainage', 'subBase'],            // drains and culverts go in before the pavement layers cover them
  ['subBase', 'base'],
  ['base', 'binderWidened'],
  ['binderWidened', 'tmSwitch'],      // traffic moves onto the widened side only when it is surfaced
  ['tmSwitch', 'rehab'],
  ['rehab', 'binderExisting'],
  ['binderWidened', 'wearing'],
  ['binderExisting', 'wearing'],
  ['wearing', 'shoulders'],
  ['shoulders', 'guardrail'],
  ['wearing', 'markings'],
  ['markings', 'testing'],
  ['testing', 'tmEnd'],
  ['tmEnd', 'takeOver'],
];
const milestones = ['start', 'takeOver'];

const acts: IndustryActivitySpec[] = [
  { id: 'M0', name: 'Start of works', wbs: 'Project milestones', dur: 0, preds: [] },
  { id: 'A10', name: 'Mobilisation, setting out and survey', wbs: 'Preliminaries', dur: 10, preds: ['M0'] },
  { id: 'A20', name: 'Aggregate sourcing and material testing', wbs: 'Preliminaries', dur: 20, preds: ['A10'] },
  { id: 'A30', name: 'Asphalt mix design and trial section approval', wbs: 'Preliminaries', dur: 25, preds: ['A20'] },
  { id: 'A40', name: 'Utility diversions', wbs: 'Preliminaries', dur: 35, preds: ['A10'] },
  { id: 'T10', name: 'Traffic management stage 1 set-up', wbs: 'Traffic management', dur: 4, preds: ['A10'] },
  { id: 'C10', name: 'Clearing and topsoil strip, widening strip (section A)', wbs: 'Earthworks and drainage', dur: 8, preds: ['T10'], resources: R('Earthworks spread') },
  { id: 'C11', name: 'Clearing and topsoil strip, widening strip (section B)', wbs: 'Earthworks and drainage', dur: 8, preds: ['C10'], resources: R('Earthworks spread') },
  { id: 'W10', name: 'Drainage and culverts (section A)', wbs: 'Earthworks and drainage', dur: 25, preds: ['C10', 'A40'] },
  { id: 'W11', name: 'Drainage and culverts (section B)', wbs: 'Earthworks and drainage', dur: 25, preds: ['C11', 'W10'] },
  // fill goes in over a culvert only after it is built: earthworks start once the drainage run is under way
  { id: 'W20', name: 'Widening earthworks: cut, fill and subgrade (section A)', wbs: 'Earthworks and drainage', dur: 30, preds: ['C11', { id: 'W10', type: 'SS', lag: 10 }], resources: R('Earthworks spread') },
  { id: 'W21', name: 'Widening earthworks: cut, fill and subgrade (section B)', wbs: 'Earthworks and drainage', dur: 30, preds: ['W20', { id: 'W11', type: 'SS', lag: 10 }], resources: R('Earthworks spread') },
  // proof-roll and hold-point approval of the subgrade before the first pavement layer
  { id: 'W25', name: 'Subgrade proof-roll and hold-point approval (section A)', wbs: 'Pavement', dur: 3, preds: ['W20'] },
  { id: 'W26', name: 'Subgrade proof-roll and hold-point approval (section B)', wbs: 'Pavement', dur: 3, preds: ['W21', 'W25'] },
  { id: 'W30', name: 'Sub-base (section A)', wbs: 'Pavement', dur: 10, preds: ['W25', 'W10'] },
  { id: 'W31', name: 'Sub-base (section B)', wbs: 'Pavement', dur: 10, preds: ['W26', 'W11', 'W30'] },
  { id: 'W40', name: 'Base course (section A)', wbs: 'Pavement', dur: 10, preds: ['W30'] },
  { id: 'W41', name: 'Base course (section B)', wbs: 'Pavement', dur: 10, preds: ['W31', 'W40'] },
  { id: 'W45', name: 'Prime coat and curing (section A)', wbs: 'Pavement', dur: 2, preds: ['W40'] },
  { id: 'W46', name: 'Prime coat and curing (section B)', wbs: 'Pavement', dur: 2, preds: ['W41', 'W45'] },
  { id: 'B10', name: 'Asphalt binder course, widened side (section A)', wbs: 'Pavement', dur: 6, preds: ['W45', 'A30'], resources: R('Asphalt paving crew') },
  { id: 'B11', name: 'Asphalt binder course, widened side (section B)', wbs: 'Pavement', dur: 6, preds: ['W46', 'B10'], resources: R('Asphalt paving crew') },
  // traffic is switched section by section, so section A rehabilitation does not wait for section B binder
  { id: 'T20', name: 'Traffic switch to widened carriageway, stage 2 (section A)', wbs: 'Traffic management', dur: 3, preds: ['B10'] },
  { id: 'T21', name: 'Traffic switch to widened carriageway, stage 2 (section B)', wbs: 'Traffic management', dur: 3, preds: ['B11', 'T20'] },
  { id: 'R10', name: 'Existing carriageway rehabilitation: milling and base repair (section A)', wbs: 'Pavement', dur: 12, preds: ['T20'] },
  { id: 'R11', name: 'Existing carriageway rehabilitation: milling and base repair (section B)', wbs: 'Pavement', dur: 12, preds: ['T21', 'R10'] },
  { id: 'R20', name: 'Asphalt binder course, existing side (section A)', wbs: 'Pavement', dur: 6, preds: ['R10'], resources: R('Asphalt paving crew') },
  { id: 'R21', name: 'Asphalt binder course, existing side (section B)', wbs: 'Pavement', dur: 6, preds: ['R11', 'R20'], resources: R('Asphalt paving crew') },
  { id: 'F10', name: 'Asphalt wearing course, full width (section A)', wbs: 'Pavement', dur: 8, preds: ['R20', 'B10'], resources: R('Asphalt paving crew') },
  { id: 'F11', name: 'Asphalt wearing course, full width (section B)', wbs: 'Pavement', dur: 8, preds: ['R21', 'B11', 'F10'], resources: R('Asphalt paving crew') },
  { id: 'K10', name: 'Shoulders and verge reinstatement', wbs: 'Road furniture', dur: 12, preds: ['F11'] },
  { id: 'K20', name: 'Guardrail and road signs', wbs: 'Road furniture', dur: 12, preds: ['K10'] },
  { id: 'K30', name: 'Road markings and studs', wbs: 'Road furniture', dur: 6, preds: ['F11', 'K10'] },
  { id: 'Q10', name: 'Pavement testing, as-built survey and snagging', wbs: 'Completion', dur: 12, preds: ['K20', 'K30'] },
  { id: 'T30', name: 'Traffic management stage 3: removal and reopening', wbs: 'Traffic management', dur: 2, preds: ['Q10'] },
  { id: 'M10', name: 'Taking-over certificate', wbs: 'Project milestones', dur: 0, preds: ['T30'] },
];

const pack: IndustryPack = {
  id: 'road',
  label: 'Roads and highways (earthworks, drainage, pavement, furniture)',
  summary: 'A planner schedules a linear job by sections and crews: clearing, earthworks and drainage, then pavement layers in order, with traffic management stages in between. The critical path is often a utility diversion or a drainage run, then the pavement layers section by section with one crew, then the paving crew.',
  detect: /\b(roads?|highways?|pavements?|asphalt|sub-?base|carriageway|earthworks|kerbs?|embankments?|culverts?|traffic management|guardrail|road markings)\b/i,
  standards: ['highway-spec', 'aace-37r06', 'aace-49r06', 'aace-52r06', 'dcma-14', 'scl-protocol'],
  contracts: ['fidic-red-2017', 'unit-rate', 'nec4-ecc-b', 'nec4-ecc-c', 'fidic-red-1999'],
  scopes: [
    { id: 'new-road', label: 'New road on a new alignment', wbs: ['Preliminaries', 'Earthworks and drainage', 'Pavement', 'Road furniture', 'Completion'],
      milestones: ['Start of works', 'Formation complete', 'Surfacing complete', 'Taking-over certificate'] },
    { id: 'widening-rehab', label: 'Widening and rehabilitation under traffic', wbs: ['Preliminaries', 'Traffic management', 'Earthworks and drainage', 'Pavement', 'Road furniture', 'Completion'],
      milestones: ['Start of works', 'Traffic switched to widened side', 'Surfacing complete', 'Taking-over certificate'] },
    { id: 'resurfacing', label: 'Resurfacing and maintenance', wbs: ['Traffic management', 'Milling and repair', 'Surfacing', 'Road markings'],
      milestones: ['Start of works', 'Surfacing complete', 'Reopening to traffic'] },
  ],
  calendar: { workdays: 6, hoursPerDay: 10, note: 'Civil spreads commonly work six days; weather days are an allowance, not a calendar change. Check the contract for the working week.' },
  concepts,
  sequences,
  milestones,
  resources: [
    { name: 'Earthworks spread', kind: 'equipment', exclusive: true },
    { name: 'Asphalt paving crew', kind: 'equipment', exclusive: true },
    { name: 'Compaction and grading crew', kind: 'labour', exclusive: false },
  ],
  shorthand: [
    { re: /\bsubgrade\b|\bformation\b/i, concept: 'earthworks', note: 'the prepared ground the pavement sits on' },
    { re: /\bcapping\b/i, concept: 'earthworks', note: 'a layer on weak subgrade, part of earthworks for programming' },
    { re: /\bsub-?base\b/i, concept: 'subBase', note: 'first unbound pavement layer on the subgrade' },
    { re: /\bbase\b/i, concept: 'base', note: 'unbound or bound base course under the asphalt' },
    { re: /\bbinder\b|\bbasecourse\b/i, concept: 'binder', note: 'lower asphalt layer' },
    { re: /\bwearing\b|\bsurfacing\b|\bsurface course\b/i, concept: 'wearing', note: 'top asphalt layer' },
    { re: /\btm\b|\btraffic management\b/i, concept: 'tmSetup', note: 'traffic management stages; each stage change is a milestone' },
    { re: /\btoc\b|\btaking over\b/i, concept: 'takeOver', note: 'taking-over certificate' },
  ],
  dcma: { highFloatDays: 60, note: 'High-float limit adjusted from 44 wd to 60 wd: utility diversions and material approvals run beside the main chain and carry long float; sections worked in sequence by one crew are not parallel.' },
  cadence: 'weekly',
  kpis: ['SPI', 'metres of pavement layer per day', 'asphalt tonnes per day', 'traffic management days'],
  reference: {
    brief: 'Widen and rehabilitate 12 km of a rural two-lane road in two sections of 6 km, keeping traffic open in three stages: widen one side under traffic, switch traffic to it, rehabilitate the existing carriageway, then lay the wearing course over the full width, reinstate shoulders, install guardrail and markings, test and take over. Unit rate contract.',
    answers: { describe: 'Widen and rehabilitate 12 km of a rural two-lane road in two sections, traffic kept open, unit rate', type: 'road', location: 'rural', start: '2026-11-02', calendar: '6 days', milestones: 'start of works, traffic switch, taking-over', exclude: '', detail: 'resources' },
    spec: { name: 'Road widening and rehabilitation, 12 km', workdays: 6, wbs: [...new Set(acts.map(a => a.wbs))], activities: acts, caps: { 'Earthworks spread': 1, 'Asphalt paving crew': 1 } },
    planner: { concepts, sequences, milestones, vessels: [], exclusive: ['Earthworks spread', 'Asphalt paving crew'], groupBy: /\(section ([AB])\)/,
      critical: ['utilities', 'drainage', 'subBase', 'base', 'binder', 'tmSwitch', 'rehab', 'wearing', 'shoulders', 'guardrail', 'testing', 'tmEnd'] },
  },
};
export default pack;
