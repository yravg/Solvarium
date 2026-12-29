// Skedy industry pack: rail (track, signalling, overhead line, systems). Pure data, synthetic.
// A principal planner in rail builds the work around possessions: the line is handed over for a
// defined window, everything that touches the track must fit inside it, and the commissioning and
// safety authorisation chain decides entry into service.
import type { IndustryActivitySpec, IndustryPack } from './standards.ts';

const TODAY = '2026-11-02';
const answers = (describe: string, extra: Record<string, any> = {}) => ({
  describe, type: 'rail', location: 'operational railway corridor', start: TODAY,
  calendar: '7 days, possession windows at night and weekends', milestones: 'notice to proceed, track ready for testing, entry into service',
  exclude: '', detail: 'resources', ...extra,
});
const R = (name: string, qty = 1) => [{ name, qty }];

const WBS = ['Design and approvals', 'Procurement', 'Civil works', 'Permanent way', 'Overhead line', 'Signalling', 'Testing and commissioning', 'Project milestones'];

const CONCEPTS: Record<string, RegExp> = {
  ntp: /notice to proceed/i,
  design: /scheme design/i,
  possession: /possession strategy|isolation plan/i,
  earthworks: /earthwork|drainage/i,
  trackbed: /trackbed/i,
  bridge: /underbridge/i,
  procurement: /procurement/i,
  trackLaying: /ballast and track laying/i,
  points: /points and crossings/i,
  tamping: /tamping and alignment/i,
  oleMast: /overhead line masts/i,
  oleWiring: /overhead line wiring/i,
  oleEnergisation: /overhead line energisation/i,
  sigDesign: /signalling design|interlocking data/i,
  sigCables: /signalling cable routes/i,
  sigEquipment: /signalling equipment installation/i,
  sigPower: /signalling power supply/i,
  sigTest: /signalling static testing/i,
  cutover: /commissioning cutover/i,
  trackReady: /track ready for testing/i,
  testing: /dynamic testing|trial running/i,
  authorisation: /safety verification|authoris/i,
  handover: /entry into service|handover/i,
};
const SEQUENCES: Array<[string, string]> = [
  ['possession', 'trackLaying'],
  ['earthworks', 'trackbed'],
  ['trackbed', 'trackLaying'],
  ['bridge', 'trackLaying'],
  ['trackLaying', 'points'],
  ['points', 'tamping'],
  ['tamping', 'oleWiring'],
  ['tamping', 'trackReady'],
  ['oleMast', 'oleWiring'],
  ['oleWiring', 'oleEnergisation'],
  ['sigDesign', 'sigEquipment'],
  ['sigCables', 'sigEquipment'],
  ['points', 'sigEquipment'],
  ['sigEquipment', 'sigTest'],
  ['sigTest', 'cutover'],
  ['cutover', 'testing'],
  ['trackReady', 'testing'],
  ['oleEnergisation', 'testing'],
  ['testing', 'authorisation'],
  ['authorisation', 'handover'],
];
const MILESTONES = ['ntp', 'trackReady', 'handover'];

// Durations are elapsed days on a 7-day grid. Track and overhead line work is carried by extended
// blockades plus weekend possessions, so each duration is the elapsed window, not shifts of work.
const ACTS: IndustryActivitySpec[] = [
  { id: 'M0', name: 'Notice to proceed', wbs: 'Project milestones', dur: 0, preds: [] },
  { id: 'E10', name: 'Scheme design and approvals', wbs: 'Design and approvals', dur: 120, preds: ['M0'] },
  { id: 'E20', name: 'Possession strategy, booking and isolation plan', wbs: 'Design and approvals', dur: 180, preds: ['M0'] },
  { id: 'E30', name: 'Signalling design, interlocking data and assurance', wbs: 'Design and approvals', dur: 270, preds: ['E10'] },
  { id: 'P10', name: 'Long-lead signalling equipment procurement', wbs: 'Procurement', dur: 240, preds: ['E10'] },
  { id: 'P20', name: 'Rail, sleepers and switches procurement', wbs: 'Procurement', dur: 150, preds: ['E10'] },
  { id: 'C10', name: 'Earthworks and drainage', wbs: 'Civil works', dur: 40, preds: ['E10'] },
  { id: 'C20', name: 'Trackbed preparation', wbs: 'Civil works', dur: 25, preds: ['C10'] },
  { id: 'C30', name: 'Underbridge refurbishment', wbs: 'Civil works', dur: 45, preds: ['E10'] },
  { id: 'T10', name: 'Ballast and track laying', wbs: 'Permanent way', dur: 40, preds: ['C20', 'C30', 'P20', 'E20'], resources: R('Track possession') },
  { id: 'T20', name: 'Points and crossings installation', wbs: 'Permanent way', dur: 20, preds: ['T10'], resources: R('Track possession') },
  { id: 'T30', name: 'Track tamping and alignment', wbs: 'Permanent way', dur: 12, preds: ['T20'], resources: [{ name: 'Track possession', qty: 1 }, { name: 'Tamping machine', qty: 1 }] },
  { id: 'O10', name: 'Overhead line masts and foundations', wbs: 'Overhead line', dur: 45, preds: ['C10', 'E10'], resources: R('Track possession') },
  { id: 'O20', name: 'Overhead line wiring and registration', wbs: 'Overhead line', dur: 35, preds: ['O10', 'T30'], resources: R('Track possession') },
  { id: 'O30', name: 'Overhead line energisation and testing', wbs: 'Overhead line', dur: 8, preds: ['O20'], resources: R('Track possession') },
  { id: 'S20', name: 'Signalling cable routes and troughing', wbs: 'Signalling', dur: 30, preds: ['C20'] },
  { id: 'S10', name: 'Signalling equipment installation', wbs: 'Signalling', dur: 40, preds: ['E30', 'P10', 'S20', 'T20'] },
  { id: 'S30', name: 'Signalling power supply installation', wbs: 'Signalling', dur: 25, preds: ['S20'] },
  { id: 'S40', name: 'Signalling static testing', wbs: 'Signalling', dur: 30, preds: ['S10', 'S30'] },
  { id: 'S50', name: 'Signalling commissioning cutover', wbs: 'Signalling', dur: 14, preds: ['S40', 'T30'], resources: R('Track possession') },
  { id: 'M20', name: 'Track ready for testing', wbs: 'Project milestones', dur: 0, preds: ['T30'] },
  { id: 'X10', name: 'Dynamic testing and trial running', wbs: 'Testing and commissioning', dur: 25, preds: ['S50', 'O30', 'M20'] },
  { id: 'X20', name: 'Safety verification and authorisation', wbs: 'Testing and commissioning', dur: 40, preds: ['X10', 'C30'] },
  { id: 'M30', name: 'Entry into service and handover', wbs: 'Project milestones', dur: 0, preds: ['X20'] },
];

const pack: IndustryPack = {
  id: 'rail',
  label: 'Rail (track, signalling, overhead line, systems)',
  summary: 'A rail planner sequences design, civil works, permanent way, overhead line and signalling around possession windows, then proves the railway safe through static and dynamic testing and an authorisation case. The critical path is usually the longest possession chain or the signalling commissioning chain, not the earthworks.',
  detect: /\b(rail|railway|rail line|track renewal|resignalling|signalling|overhead line|\bole\b|metro|tram|possession|blockade)\b/i,
  standards: ['aace-29r03', 'aace-49r06', 'dcma-14', 'en-50126', 'en-50129', 'en-50128'],
  contracts: ['nec4-ecc-a', 'nec4-ecc-c', 'fidic-yellow-2017'],
  scopes: [
    { id: 'track-renewal', label: 'Track renewal in possessions', wbs: ['Design and approvals', 'Procurement', 'Civil works', 'Permanent way', 'Project milestones'], milestones: ['Track ready for testing', 'Entry into service'] },
    { id: 'resignalling', label: 'Resignalling, overhead line and commissioning', wbs: ['Design and approvals', 'Procurement', 'Overhead line', 'Signalling', 'Testing and commissioning', 'Project milestones'], milestones: ['Entry into service'] },
  ],
  calendar: { workdays: 7, hoursPerDay: 8, note: 'the 7-day grid reflects the availability of the railway, not an office week; track and overhead line work is carried by extended blockades plus weekend and night possessions, and each duration is the elapsed window including possession booking, not shifts of work' },
  concepts: CONCEPTS,
  sequences: SEQUENCES,
  milestones: MILESTONES,
  resources: [
    { name: 'Track possession', kind: 'window', exclusive: true },
    { name: 'Tamping machine', kind: 'equipment', exclusive: true },
  ],
  shorthand: [
    { re: /\bblockade\b/i, concept: 'possession', note: 'a blockade is a long, continuous possession' },
    { re: /\bhandback\b/i, concept: 'handover', note: 'handing the line back to the operator after a possession or on completion' },
    { re: /\bEIS\b|entry into service/i, concept: 'handover', note: 'EIS is the date the railway carries passengers' },
    { re: /\bT&C\b|testing and commissioning/i, concept: 'testing', note: 'dynamic testing and trial running before authorisation' },
    { re: /\bOLE\b/i, concept: 'oleWiring', note: 'OLE is the overhead line equipment' },
  ],
  dcma: { highFloatDays: 60, note: 'pack heuristic, adjusted from DCMA default: off-path civil works such as the underbridge refurbishment can carry months of float before they threaten the possession sequence; critical density on a possession programme is read against the 0.5 default' },
  cadence: 'weekly',
  kpis: ['SPI', 'possession utilisation', 'track geometry quality on handback'],
  reference: {
    brief: 'Renew track, overhead line and signalling on a 20 km section of an operational single-track railway. Work is done inside night and weekend possessions; after static and dynamic testing the section enters service.',
    answers: answers('Renew track, overhead line and signalling on a 20 km operational single-track railway, works in night and weekend possessions'),
    spec: { name: 'Railway track, overhead line and signalling renewal', workdays: 7, wbs: WBS, activities: ACTS, caps: { 'Track possession': 1, 'Tamping machine': 1 } },
    planner: {
      concepts: CONCEPTS,
      sequences: SEQUENCES,
      milestones: MILESTONES,
      vessels: [],
      exclusive: ['Track possession'],
      critical: ['sigDesign', 'sigEquipment', 'sigTest', 'cutover', 'testing', 'authorisation'],
    },
  },
};
export default pack;
