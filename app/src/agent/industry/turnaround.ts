// Skedy industry pack: shutdown / turnaround of a process unit. Pure data, synthetic.
// A turnaround planner works in two halves: months of frozen scope, planning, material and pre-work
// before the unit stops, then a short 24/7 shutdown where every day of the critical path costs
// lost production. Discovery work found by inspection is what usually breaks the shutdown plan.
import type { IndustryActivitySpec, IndustryPack } from './standards.ts';

const TODAY = '2026-11-02';
const answers = (describe: string, extra: Record<string, any> = {}) => ({
  describe, type: 'turnaround', location: 'operating refinery process unit', start: TODAY,
  calendar: '7 days, 24 hours during the shutdown', milestones: 'scope freeze, shutdown start, unit back on stream',
  exclude: '', detail: 'resources', ...extra,
});
const R = (name: string, qty = 1) => [{ name, qty }];

const WBS = ['Planning and scope', 'Procurement and pre-work', 'Shutdown: preparation', 'Shutdown: inspection and repair', 'Shutdown: reinstatement', 'Start-up and close-out', 'Project milestones'];

const CONCEPTS: Record<string, RegExp> = {
  scopeFreeze: /scope freeze/i,
  planning: /work package (preparation|planning)/i,
  procurement: /material and spares procurement/i,
  prefab: /pre-fabrication/i,
  scaffoldPre: /scaffold pre-erection/i,
  readiness: /shutdown readiness review/i,
  sdStart: /^shutdown start/i,
  shutdownDown: /unit shutdown and hydrocarbon freeing/i,
  decontam: /decontamination|gas freeing/i,
  isolation: /blinding/i,
  openUp: /open vessels|bundle pull/i,
  cleaning: /hydroblasting/i,
  inspection: /inspection of vessels/i,
  exchangerInspection: /inspection of exchanger bundles/i,
  discovery: /discovery work allowance/i,
  exchangerRework: /exchanger bundle rework/i,
  repair: /vessel repairs/i,
  valves: /valve overhaul/i,
  tieIns: /piping replacement and tie-ins/i,
  ndt: /ndt/i,
  boxUp: /box-up/i,
  leakTest: /leak and pressure test/i,
  startup: /start-up: purge/i,
  onStream: /unit back on stream/i,
  strike: /scaffold strike/i,
};
const SEQUENCES: Array<[string, string]> = [
  ['scopeFreeze', 'planning'],
  ['planning', 'prefab'],
  ['procurement', 'prefab'],
  ['prefab', 'readiness'],
  ['readiness', 'sdStart'],
  ['sdStart', 'shutdownDown'],
  ['shutdownDown', 'decontam'],
  ['decontam', 'isolation'],
  ['isolation', 'openUp'],
  ['openUp', 'cleaning'],
  ['cleaning', 'inspection'],
  ['inspection', 'discovery'],
  ['exchangerInspection', 'discovery'],
  ['discovery', 'repair'],
  ['discovery', 'exchangerRework'],
  ['isolation', 'tieIns'],
  ['tieIns', 'ndt'],
  ['repair', 'boxUp'],
  ['exchangerRework', 'boxUp'],
  ['ndt', 'boxUp'],
  ['valves', 'boxUp'],
  ['boxUp', 'leakTest'],
  ['leakTest', 'startup'],
  ['startup', 'onStream'],
  ['boxUp', 'strike'],
];

const MILESTONES = ['scopeFreeze', 'sdStart', 'onStream'];

// Calendar days on a 7-day grid. Assumes a small to mid-size unit: scope freeze about 7 months before
// shutdown (major turnarounds freeze 9 to 18 months ahead). One day for blinding assumes the unit is
// already gas-free and certified; re-certification after steam-out adds time. The discovery allowance
// is a placeholder a planner sizes from past findings on the same equipment.
const ACTS: IndustryActivitySpec[] = [
  { id: 'M0', name: 'Scope freeze', wbs: 'Project milestones', dur: 0, preds: [] },
  { id: 'E10', name: 'Work package preparation and planning', wbs: 'Planning and scope', dur: 150, preds: ['M0'] },
  { id: 'E20', name: 'Shutdown readiness review', wbs: 'Planning and scope', dur: 5, preds: ['P20', 'P30', 'P10'] },
  { id: 'P10', name: 'Long-lead material and spares procurement', wbs: 'Procurement and pre-work', dur: 180, preds: ['M0'] },
  { id: 'P20', name: 'Pre-fabrication of pipe spools and tie-in kits', wbs: 'Procurement and pre-work', dur: 45, preds: ['E10', 'P10'] },
  { id: 'P30', name: 'Scaffold pre-erection and logistics set-up', wbs: 'Procurement and pre-work', dur: 20, preds: ['E10'] },
  { id: 'M10', name: 'Shutdown start', wbs: 'Project milestones', dur: 0, preds: ['E20'] },
  { id: 'S10', name: 'Unit shutdown and hydrocarbon freeing', wbs: 'Shutdown: preparation', dur: 2, preds: ['M10'] },
  { id: 'S20', name: 'Purging, decontamination and gas freeing', wbs: 'Shutdown: preparation', dur: 3, preds: ['S10'] },
  { id: 'S30', name: 'Blinding and isolation of the work scope', wbs: 'Shutdown: preparation', dur: 1, preds: ['S20'] },
  { id: 'S40', name: 'Open vessels and pull exchanger bundles', wbs: 'Shutdown: inspection and repair', dur: 3, preds: ['S30'], resources: R('Mobile crane') },
  { id: 'S50', name: 'Hydroblasting and cleaning of equipment', wbs: 'Shutdown: inspection and repair', dur: 3, preds: ['S40'] },
  { id: 'S60', name: 'Inspection of vessels and internals', wbs: 'Shutdown: inspection and repair', dur: 5, preds: ['S50'] },
  { id: 'S61', name: 'Inspection of exchanger bundles and relief valves', wbs: 'Shutdown: inspection and repair', dur: 4, preds: ['S50'] },
  { id: 'S65', name: 'Discovery work allowance after inspection (tagged placeholder)', wbs: 'Shutdown: inspection and repair', dur: 3, preds: ['S60', 'S61'] },
  { id: 'S70', name: 'Vessel repairs', wbs: 'Shutdown: inspection and repair', dur: 10, preds: ['S65'], resources: R('Mobile crane') },
  { id: 'S71', name: 'Exchanger bundle rework and re-tube', wbs: 'Shutdown: inspection and repair', dur: 8, preds: ['S65'] },
  { id: 'S80', name: 'Control and isolation valve overhaul', wbs: 'Shutdown: inspection and repair', dur: 8, preds: ['S30'] },
  { id: 'S90', name: 'Piping replacement and tie-ins', wbs: 'Shutdown: inspection and repair', dur: 8, preds: ['S30', 'P20'] },
  { id: 'S95', name: 'NDT and weld testing of new joints', wbs: 'Shutdown: inspection and repair', dur: 4, preds: ['S90'] },
  { id: 'R10', name: 'Box-up: close vessels and refit bundles', wbs: 'Shutdown: reinstatement', dur: 4, preds: ['S70', 'S71', 'S95', 'S80'], resources: R('Mobile crane') },
  { id: 'R20', name: 'Leak and pressure test, removal of blinds', wbs: 'Shutdown: reinstatement', dur: 3, preds: ['R10'] },
  { id: 'R30', name: 'Scaffold strike and demobilisation', wbs: 'Shutdown: reinstatement', dur: 7, preds: ['R10'] },
  { id: 'T10', name: 'Start-up: purge, heat-up and feed in', wbs: 'Start-up and close-out', dur: 4, preds: ['R20'] },
  { id: 'M20', name: 'Unit back on stream', wbs: 'Project milestones', dur: 0, preds: ['T10', 'R30'] },
];

const pack: IndustryPack = {
  id: 'turnaround',
  label: 'Shutdowns and turnarounds (refineries, chemical and gas plants)',
  summary: 'A turnaround planner freezes the scope, plans the work packages and orders material months ahead, then runs a short round-the-clock shutdown where the critical path is the equipment that is opened, cleaned, inspected and repaired. Discovery work found at inspection and late material are the usual threats to the shutdown duration.',
  detect: /\b(turnaround|shutdown|shut-down|t&i|major outage|planned outage|plant outage|decontamination|hydroblasting|box-up)\b/i,
  standards: ['aace-29r03', 'aace-49r06', 'dcma-14', 'asme-b31-3', 'api-510', 'api-570', 'api-580'],
  contracts: ['reimbursable', 'unit-rate', 'alliance'],
  scopes: [
    { id: 'full-turnaround', label: 'Full unit turnaround', wbs: ['Planning and scope', 'Procurement and pre-work', 'Shutdown: preparation', 'Shutdown: inspection and repair', 'Shutdown: reinstatement', 'Start-up and close-out'], milestones: ['Scope freeze', 'Shutdown start', 'Unit back on stream'] },
    { id: 'short-outage', label: 'Short planned outage (a few days)', wbs: ['Planning and scope', 'Shutdown: inspection and repair', 'Shutdown: reinstatement', 'Start-up and close-out'], milestones: ['Shutdown start', 'Unit back on stream'] },
  ],
  calendar: { workdays: 7, hoursPerDay: 24, note: 'the shutdown runs 24 hours a day, seven days a week on two 12-hour shifts, because every shutdown day is lost production; pre-shutdown planning and procurement durations are read as calendar days on the same grid' },
  concepts: CONCEPTS,
  sequences: SEQUENCES,
  milestones: MILESTONES,
  resources: [
    { name: 'Mobile crane', kind: 'equipment', exclusive: true },
    { name: 'Hydroblasting crew', kind: 'labour', exclusive: false },
  ],
  shorthand: [
    { re: /\bSD\b|shutdown/i, concept: 'sdStart', note: 'the shutdown window starts when the unit is taken off feed' },
    { re: /\bscope freeze\b|\bscope lock\b/i, concept: 'scopeFreeze', note: 'after the freeze, new work is discovery or goes through change control' },
    { re: /\bbox-?up\b/i, concept: 'boxUp', note: 'closing and reinstating equipment before the leak test' },
    { re: /\bSOR\b|start of run/i, concept: 'onStream', note: 'the unit is back on stream and begins its next run' },
  ],
  dcma: { criticalDensityMax: 0.65, highFloatDays: 90, note: 'pack heuristic, adjusted from DCMA default: the shutdown is one tight chain so well over half the shutdown activities drive; procurement and pre-fabrication are allowed high float because they finish long before the shutdown start' },
  cadence: 'weekly',
  kpis: ['SPI', 'shutdown duration versus plan', 'discovery work percentage', 'lost-time injury rate'],
  reference: {
    brief: 'Plan a six-week turnaround of a gas treating unit: scope freeze, work packages and material ordered months ahead, then a round-the-clock shutdown to decontaminate, open, clean, inspect, repair, tie in, box up, pressure test and start the unit up.',
    answers: answers('Plan a gas treating unit turnaround with scope freeze, pre-fabrication, a round-the-clock shutdown for inspection and repair, box-up and start-up'),
    spec: { name: 'Process unit turnaround', workdays: 7, wbs: WBS, activities: ACTS, caps: { 'Mobile crane': 1 } },
    planner: {
      concepts: CONCEPTS,
      sequences: SEQUENCES,
      milestones: MILESTONES,
      vessels: [],
      exclusive: ['Mobile crane'],
      critical: ['shutdownDown', 'decontam', 'isolation', 'openUp', 'cleaning', 'inspection', 'discovery', 'repair', 'boxUp', 'leakTest', 'startup', 'onStream'],
    },
  },
};
export default pack;
