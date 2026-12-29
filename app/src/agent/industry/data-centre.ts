// Skedy industry pack: data centres (shell and core, MEP, commissioning levels, ready for service).
// A data centre planner knows that the building is the easy part: generators, switchgear, chillers
// and the utility power connection have the longest lead times, and the five commissioning levels
// (factory test, installation checks, start-up, systems tests under load, integrated systems test)
// are a fixed chain that cannot be compressed without risking the handover.
import type { IndustryActivityPred, IndustryActivitySpec, IndustryPack } from './standards.ts';

const TODAY = '2026-11-02';
const answers = (describe: string, extra: Record<string, any> = {}) => ({
  describe, type: 'data-centre', location: 'urban or campus data centre site', start: TODAY,
  calendar: '6 days, 10-hour shifts', milestones: 'notice to proceed, building watertight, power on, ready for service',
  exclude: '', detail: 'resources', ...extra,
});
const R = (name: string, qty = 1) => [{ name, qty }];
const SS = (id: string, lag: number): IndustryActivityPred => ({ id, type: 'SS', lag });

const WBS = ['Design and permits', 'Procurement', 'Shell and core', 'Mechanical, electrical and plumbing', 'Commissioning', 'Project milestones'];

const CONCEPTS: Record<string, RegExp> = {
  ntp: /notice to proceed/i,
  design: /design development and permits/i,
  generatorProcurement: /generator procurement/i,
  switchgearProcurement: /switchgear and transformer procurement/i,
  chillerProcurement: /chiller and cooling procurement/i,
  upsProcurement: /ups and battery procurement/i,
  utility: /utility power connection/i,
  piling: /site works and piling/i,
  foundations: /foundations and slab/i,
  frame: /structural frame/i,
  envelope: /roof and envelope/i,
  watertight: /building watertight/i,
  generatorFat: /generator factory acceptance/i,
  switchgearFat: /switchgear and transformer factory acceptance/i,
  chillerFat: /chiller factory acceptance/i,
  upsFat: /ups and battery factory acceptance/i,
  level1: /level 1/i,
  generatorInstall: /generator installation/i,
  switchgearInstall: /switchgear and transformer installation/i,
  coolingInstall: /chiller and cooling pipework installation/i,
  upsInstall: /ups and battery installation/i,
  busway: /busway, containment and cabling/i,
  fire: /fire detection and suppression/i,
  controls: /bms and epms/i,
  hallFitOut: /data hall fit-out/i,
  fibre: /carrier fibre/i,
  level2Power: /level 2 verification of the power chain/i,
  level2Cooling: /level 2 verification of cooling/i,
  powerOn: /power on/i,
  level3: /level 3/i,
  level4: /level 4/i,
  level5: /level 5/i,
  tier: /tier certification/i,
  ready: /ready for service/i,
};
const SEQUENCES: Array<[string, string]> = [
  ['piling', 'foundations'],
  ['foundations', 'frame'],
  ['frame', 'envelope'],
  ['envelope', 'watertight'],
  ['generatorFat', 'generatorInstall'],
  ['switchgearFat', 'switchgearInstall'],
  ['chillerFat', 'coolingInstall'],
  ['upsFat', 'upsInstall'],
  ['generatorInstall', 'level2Power'],
  ['switchgearInstall', 'level2Power'],
  ['upsInstall', 'level2Power'],
  ['busway', 'level2Power'],
  ['coolingInstall', 'level2Cooling'],
  ['fire', 'level2Cooling'],
  ['controls', 'level2Cooling'],
  ['level2Power', 'powerOn'],
  ['utility', 'powerOn'],
  ['powerOn', 'level3'],
  ['level3', 'level4'],
  ['level2Cooling', 'level4'],
  ['hallFitOut', 'level4'],
  ['level4', 'level5'],
  ['level5', 'tier'],
  ['tier', 'ready'],
  ['fibre', 'ready'],
];

const MILESTONES = ['ntp', 'watertight', 'powerOn', 'ready'];

// Working days on a six-day week. Plant is set by mobile crane from the plant yard, each item waits
// only for its own factory acceptance test, and the electrical chain is verified and energised
// first so level 3 on the power chain overlaps the cooling installation. Large transformers and the
// utility connection are 2-3 year items in many markets; the figures here are illustrative.
const ACTS: IndustryActivitySpec[] = [
  { id: 'M0', name: 'Notice to proceed', wbs: 'Project milestones', dur: 0, preds: [] },
  { id: 'E10', name: 'Design development and permits', wbs: 'Design and permits', dur: 150, preds: ['M0'] },
  { id: 'P10', name: 'Generator procurement', wbs: 'Procurement', dur: 400, preds: ['E10'] },
  { id: 'P20', name: 'Switchgear and transformer procurement', wbs: 'Procurement', dur: 560, preds: ['E10'] },
  { id: 'P30', name: 'Chiller and cooling procurement', wbs: 'Procurement', dur: 260, preds: ['E10'] },
  { id: 'P40', name: 'UPS and battery procurement', wbs: 'Procurement', dur: 220, preds: ['E10'] },
  { id: 'U10', name: 'Utility power connection works', wbs: 'Shell and core', dur: 720, preds: ['E10'] },
  { id: 'C10', name: 'Site works and piling', wbs: 'Shell and core', dur: 45, preds: ['E10'] },
  { id: 'C20', name: 'Foundations and slab', wbs: 'Shell and core', dur: 50, preds: ['C10'] },
  { id: 'C30', name: 'Structural frame erection', wbs: 'Shell and core', dur: 80, preds: ['C20'], resources: R('Tower crane') },
  { id: 'C40', name: 'Roof and envelope cladding', wbs: 'Shell and core', dur: 50, preds: ['C30'], resources: R('Tower crane') },
  { id: 'M10', name: 'Building watertight', wbs: 'Project milestones', dur: 0, preds: ['C40'] },
  { id: 'F10', name: 'Level 1 generator factory acceptance testing', wbs: 'Commissioning', dur: 10, preds: ['P10'] },
  { id: 'F20', name: 'Level 1 switchgear and transformer factory acceptance testing', wbs: 'Commissioning', dur: 15, preds: ['P20'] },
  { id: 'F30', name: 'Level 1 chiller factory acceptance testing', wbs: 'Commissioning', dur: 10, preds: ['P30'] },
  { id: 'F40', name: 'Level 1 UPS and battery factory acceptance testing', wbs: 'Commissioning', dur: 10, preds: ['P40'] },
  { id: 'G10', name: 'Generator installation from the plant yard', wbs: 'Mechanical, electrical and plumbing', dur: 35, preds: ['C20', 'F10'], resources: R('Mobile crane') },
  { id: 'G20', name: 'Switchgear and transformer installation', wbs: 'Mechanical, electrical and plumbing', dur: 40, preds: ['C30', 'F20'], resources: R('Mobile crane') },
  { id: 'G30', name: 'Chiller and cooling pipework installation', wbs: 'Mechanical, electrical and plumbing', dur: 70, preds: ['C20', 'F30'], resources: R('Mobile crane') },
  { id: 'G40', name: 'UPS and battery installation', wbs: 'Mechanical, electrical and plumbing', dur: 30, preds: ['G20', 'F40'] },
  { id: 'G50', name: 'Busway, containment and cabling', wbs: 'Mechanical, electrical and plumbing', dur: 60, preds: [SS('G20', 20)] },
  { id: 'G60', name: 'Fire detection and suppression installation', wbs: 'Mechanical, electrical and plumbing', dur: 40, preds: ['M10'] },
  { id: 'G70', name: 'BMS and EPMS controls installation', wbs: 'Mechanical, electrical and plumbing', dur: 45, preds: ['G50', 'G30'] },
  { id: 'G80', name: 'Data hall fit-out: raised floor, containment and racks', wbs: 'Mechanical, electrical and plumbing', dur: 70, preds: ['M10'] },
  { id: 'N10', name: 'Carrier fibre connection and security systems', wbs: 'Mechanical, electrical and plumbing', dur: 120, preds: ['E10', 'M10'] },
  { id: 'X20', name: 'Level 2 verification of the power chain', wbs: 'Commissioning', dur: 25, preds: ['G10', 'G20', 'G40', 'G50'] },
  { id: 'X25', name: 'Level 2 verification of cooling, fire and controls', wbs: 'Commissioning', dur: 25, preds: ['G30', 'G60', 'G70'] },
  { id: 'M20', name: 'Power on: permanent supply energised', wbs: 'Project milestones', dur: 0, preds: ['X20', 'U10'] },
  { id: 'X30', name: 'Level 3 start-up of the power chain and component testing', wbs: 'Commissioning', dur: 25, preds: ['M20'] },
  { id: 'X35', name: 'Level 3 start-up of cooling and controls', wbs: 'Commissioning', dur: 20, preds: ['M20', 'X25'] },
  { id: 'X40', name: 'Level 4 systems functional testing under load', wbs: 'Commissioning', dur: 30, preds: ['X30', 'X35', 'G80'], resources: R('Load bank set') },
  { id: 'X50', name: 'Level 5 integrated systems test', wbs: 'Commissioning', dur: 15, preds: ['X40'], resources: R('Load bank set') },
  { id: 'X60', name: 'Tier certification site demonstration', wbs: 'Commissioning', dur: 7, preds: ['X50'] },
  { id: 'M30', name: 'Ready for service', wbs: 'Project milestones', dur: 0, preds: ['X60', 'N10'] },
];

const pack: IndustryPack = {
  id: 'data-centre',
  label: 'Data centres (shell and core, MEP, commissioning)',
  summary: 'A data centre planner is driven by long-lead generators, switchgear and chillers and the utility power connection, builds the shell and core around them, and then runs the fixed chain of commissioning levels to an integrated systems test and ready for service. Data centres are usually let as design and build (FIDIC Yellow Book form first). The permanent power date is the usual make-or-break milestone.',
  detect: /\b(data cent(re|er)|datacent(re|er)|hyperscale|colocation|server hall|data hall|ups|pue|integrated systems test|tier iii|tier iv)\b/i,
  standards: ['aace-29r03', 'aace-49r06', 'dcma-14', 'uptime-tier', 'ashrae-guideline-0', 'iso-19650'],
  contracts: ['fidic-yellow-2017', 'aia-a201-2017', 'nec4-ecc-c'],
  scopes: [
    { id: 'new-build', label: 'New-build data centre hall', wbs: ['Design and permits', 'Procurement', 'Shell and core', 'Mechanical, electrical and plumbing', 'Commissioning'], milestones: ['Building watertight', 'Power on', 'Ready for service'] },
    { id: 'fit-out', label: 'Fit-out of a data hall in an existing building', wbs: ['Design and permits', 'Procurement', 'Mechanical, electrical and plumbing', 'Commissioning'], milestones: ['Power on', 'Ready for service'] },
  ],
  calendar: { workdays: 6, hoursPerDay: 10, note: 'construction runs six days of ten-hour shifts; commissioning levels 4 and 5 run extended hours with load banks and can run through weekends when the permanent power is on' },
  concepts: CONCEPTS,
  sequences: SEQUENCES,
  milestones: MILESTONES,
  resources: [
    { name: 'Tower crane', kind: 'equipment', exclusive: true },
    { name: 'Mobile crane', kind: 'equipment', exclusive: true },
    { name: 'Load bank set', kind: 'equipment', exclusive: true },
  ],
  shorthand: [
    { re: /\bL1\b|level 1|\bFAT\b/i, concept: 'level1', note: 'level 1 is the factory acceptance test of generators, switchgear, UPS and chillers' },
    { re: /\bL2\b|level 2/i, concept: 'level2Power', note: 'level 2 verifies the delivered and installed equipment against design' },
    { re: /\bL3\b|level 3/i, concept: 'level3', note: 'level 3 is start-up and component functional testing once the supply is permanent' },
    { re: /\bL4\b|level 4/i, concept: 'level4', note: 'level 4 tests each system under load with load banks' },
    { re: /\bL5\b|\bIST\b|integrated systems test/i, concept: 'level5', note: 'level 5 is the integrated systems test with simulated failures' },
    { re: /\bRFS\b|ready for service/i, concept: 'ready', note: 'ready for service is the handover to the operator or tenant' },
  ],
  dcma: { criticalDensityMax: 0.55, highFloatDays: 90, note: 'pack heuristic, adjusted from DCMA default: the procurement streams join at the factory test and the commissioning levels are one linear chain, so about half the activities drive; the shell, fire and controls work carry months of float' },
  cadence: 'weekly',
  kpis: ['SPI', 'permanent power date', 'commissioning level pass rate', 'open punch items at ready for service'],
  reference: {
    brief: 'Build a 20 MW data centre hall: design and permits, generators, switchgear, chillers and UPS ordered early, shell and core, MEP installation, utility power connection, commissioning levels 1 to 5 and ready for service.',
    answers: answers('Build a 20 MW data centre with shell and core, generators, switchgear, chillers and UPS, commissioning levels 1 to 5 and ready for service'),
    spec: { name: 'Data centre hall', workdays: 6, wbs: WBS, activities: ACTS, caps: { 'Tower crane': 1, 'Mobile crane': 1, 'Load bank set': 1 } },
    planner: {
      concepts: CONCEPTS,
      sequences: SEQUENCES,
      milestones: MILESTONES,
      vessels: [],
      exclusive: ['Tower crane', 'Mobile crane', 'Load bank set'],
      critical: ['utility', 'powerOn', 'level3', 'level4', 'level5', 'tier', 'ready'],
    },
  },
};
export default pack;
