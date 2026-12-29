// Industry pack: offshore oil and gas (EPCI, hook-up and commissioning, decommissioning and reuse).
// Pure data, synthetic reference: no client, field, vessel or platform names. Schema: see index.js.
import type { IndustryActivitySpec, IndustryPack } from './standards.ts';

const R = (name: string, qty = 1) => [{ name, qty }];

const concepts: Record<string, RegExp> = {
  ntp: /notice to proceed|\bntp\b|contract award|effective date/i,
  tiEngineering: /^(?!.*(warranty|\bmws\b)).*(transportation|\bt&i\b|marine operations?|installation|load-?out|sea-?fasten\w*).*(engineering|procedures?)/i,
  mws: /marine warranty|warranty surveyor|\bmws\b/i,
  jacketFab: /^(?!.*(topside|spool|coating|pipe)).*(fabricat|prefab)/i,
  topsideFab: /^(?!.*(load-?out|sea-?fasten|tow|transport|transit|mobili|install|hook)).*(topside|deck module|module).*(fabricat|prefab|integration)|^(?!.*(load-?out|sea-?fasten|tow|transport|transit|mobili|install)).*(fabricat|prefab).*topside/i,
  jacketTow: /^(?!.*(mobili|install|upend|set-?down|engineering|topside)).*(jacket.*(\btow(ing)?\b|transport\w*|transit|sail-?away)|(\btow(ing)?\b|transport\w*|transit|sail-?away).*jacket)/i,
  topsideTow: /^(?!.*(mobili|install|lift|set-?down|engineering|jacket)).*(topside.*(\btow(ing)?\b|transport\w*|transit|sail-?away)|(\btow(ing)?\b|transport\w*|transit|sail-?away).*topside)/i,
  jacketInstall: /^(?!.*(tow|transport|transit|mobili|fabricat|prefab|engineering|pil(e|ing)|topside)).*jacket.*(upend|set-?down|install|launch)/i,
  piling: /pile installation|piling|pile driving|grouting/i,
  topsideInstall: /^(?!.*(installed|tow|transport|transit|mobili|engineering|hook|fabricat|load-?out)).*topside.*(lift|set-?down|install)/i,
  pipelay: /^(?!.*(mobili|procure|coating)).*(pipeline lay|pipe ?lay|pipeline installation)/i,
  tieIn: /^(?!.*(fabricat|prefab|procure)).*(tie-?in|metrology)/i,
  hydrotest: /hydro-?test|flooding|pigging/i,
  hookUp: /hook-?up/i,
  commissioning: /commi?ss?ion|pre-?comm\b/i,
  topsideInstalled: /(topside|platform|deck) installed|installation complete/i,
  rfsu: /^(?!.*handover).*(ready for (start-?up|operations?|production)|\brfsu\b|\brfo\b|first (oil|gas))/i,
  mechanicalCompletion: /mechanical completion/i,
  handover: /hand-?over|mechanical completion|final acceptance|punch ?list|taking-over/i,
  procurement: /procure|\bmto\b|material take-?off/i,
};
const sequences: Array<[string, string]> = [
  ['tiEngineering', 'mws'],               // no marine operation before the marine warranty surveyor approves the procedures
  ['mws', 'jacketInstall'],
  ['jacketFab', 'jacketTow'],
  ['jacketTow', 'jacketInstall'],
  ['jacketInstall', 'piling'],           // jacket set down, then piles through the legs
  ['piling', 'topsideInstall'],          // topside only on a piled jacket
  ['topsideFab', 'topsideTow'],
  ['topsideTow', 'topsideInstall'],
  ['pipelay', 'tieIn'],
  ['tieIn', 'hydrotest'],
  ['topsideInstall', 'hookUp'],
  ['hookUp', 'mechanicalCompletion'],    // mechanical completion follows hook-up and the pipeline hydrotest, then pre-commissioning and commissioning
  ['hydrotest', 'mechanicalCompletion'],
  ['mechanicalCompletion', 'commissioning'],
  ['commissioning', 'rfsu'],
  ['hydrotest', 'rfsu'],
];
const milestones = ['ntp', 'topsideInstalled', 'mechanicalCompletion', 'rfsu', 'handover'];
const vessels = [
  { key: 'HLV', match: /heavy lift vessel|\bhlv\b/i },
  { key: 'Cargo barge', match: /cargo barge/i },
  { key: 'DSV', match: /\bdsv\b|dive support/i },
  { key: 'Pipelay barge', match: /pipelay barge/i },
];

const acts: IndustryActivitySpec[] = [
  { id: 'M0', name: 'Notice to proceed', wbs: 'Project milestones', dur: 0, preds: [] },
  { id: 'E10', name: 'Basic and detailed engineering', wbs: 'Engineering', dur: 150, preds: ['M0'] },
  { id: 'E20', name: 'Transportation and installation engineering', wbs: 'Engineering', dur: 60, preds: [{ id: 'E10', type: 'SS', lag: 40 }] },
  { id: 'E30', name: 'Marine warranty surveyor approval of procedures', wbs: 'Engineering', dur: 30, preds: ['E20'] },
  { id: 'P10', name: 'Jacket steel and pile procurement', wbs: 'Procurement and fabrication', dur: 45, preds: [{ id: 'E10', type: 'SS', lag: 15 }] },
  { id: 'P20', name: 'Topside equipment procurement', wbs: 'Procurement and fabrication', dur: 150, preds: [{ id: 'E10', type: 'SS', lag: 25 }] },
  { id: 'P30', name: 'Line pipe procurement', wbs: 'Procurement and fabrication', dur: 60, preds: [{ id: 'E10', type: 'SS', lag: 20 }] },
  { id: 'F10', name: 'Jacket and pile fabrication', wbs: 'Procurement and fabrication', dur: 90, preds: [{ id: 'P10', type: 'SS', lag: 25 }] },
  { id: 'F20', name: 'Topside fabrication and integration', wbs: 'Procurement and fabrication', dur: 120, preds: [{ id: 'P20', type: 'SS', lag: 40 }] },
  { id: 'F30', name: 'Pipeline coating', wbs: 'Procurement and fabrication', dur: 30, preds: ['P30'] },
  { id: 'F40', name: 'Jacket load-out and seafastening', wbs: 'Procurement and fabrication', dur: 4, preds: ['F10', 'E30'] },
  { id: 'F50', name: 'Topside load-out and seafastening', wbs: 'Procurement and fabrication', dur: 5, preds: ['F20', 'E30'] },
  // one continuous heavy lift campaign: the jacket waits in the yard so the vessel is not paid to wait for the topside
  { id: 'V10', name: 'Mobilise heavy lift vessel', wbs: 'Marine spread', dur: 6, preds: [{ id: 'F50', type: 'SS', lag: 0 }], resources: R('HLV') },
  { id: 'V20', name: 'Mobilise cargo barges and tug', wbs: 'Marine spread', dur: 3, preds: [{ id: 'F50', type: 'SS', lag: 0 }], resources: R('Cargo barge') },
  { id: 'T10', name: 'Tow jacket and piles to location', wbs: 'Transportation', dur: 3, preds: ['F40', 'V20'], resources: R('Cargo barge') },
  { id: 'T20', name: 'Tow topside to location', wbs: 'Transportation', dur: 3, preds: ['F50', 'V20'], resources: R('Cargo barge') },
  { id: 'S10', name: 'Pre-installation seabed survey', wbs: 'Installation', dur: 2, preds: ['E30'] },
  { id: 'I10', name: 'Jacket lift, upending and set-down', wbs: 'Installation', dur: 2, preds: ['T10', 'V10', 'S10'], resources: R('HLV') },
  { id: 'I20', name: 'Pile installation and grouting', wbs: 'Installation', dur: 8, preds: ['I10'], resources: R('HLV') },
  // DNV-ST-N001: a weather-restricted operation carries an operation reference period and a waiting-on-weather allowance; the vessel stays on hire through it
  { id: 'W10', name: 'Waiting on weather allowance for the marine lifts', wbs: 'Installation', dur: 6, preds: ['I20'], resources: R('HLV') },
  { id: 'I30', name: 'Topside lift and set-down on jacket', wbs: 'Installation', dur: 2, preds: ['T20', 'W10'], resources: R('HLV') },
  { id: 'M20', name: 'Topside installed', wbs: 'Project milestones', dur: 0, preds: ['I30'] },
  { id: 'D10', name: 'Demobilise heavy lift vessel', wbs: 'Marine spread', dur: 3, preds: ['I30'], resources: R('HLV') },
  { id: 'D20', name: 'Demobilise cargo barges and tug', wbs: 'Marine spread', dur: 1, preds: ['I30'], resources: R('Cargo barge') },
  { id: 'V30', name: 'Mobilise pipelay barge', wbs: 'Marine spread', dur: 5, preds: ['F30', 'E30', { id: 'I20', type: 'SS', lag: 3 }], resources: R('Pipelay barge') },
  { id: 'L10', name: 'Pipeline lay and riser pull-in', wbs: 'Pipeline and tie-in', dur: 14, preds: ['V30', 'I20'], resources: R('Pipelay barge') },
  // spools are fabricated to the as-built dimensions, so metrology comes first; the DSV mobilises to arrive as the spools are ready
  { id: 'L15', name: 'Tie-in metrology survey', wbs: 'Pipeline and tie-in', dur: 3, preds: ['L10'] },
  { id: 'L17', name: 'Tie-in spool fabrication to as-built dimensions', wbs: 'Pipeline and tie-in', dur: 15, preds: ['L15'] },
  { id: 'V40', name: 'Mobilise DSV', wbs: 'Marine spread', dur: 4, preds: [{ id: 'L17', type: 'SS', lag: 11 }], resources: R('DSV') },
  { id: 'L20', name: 'Tie-in spool installation', wbs: 'Pipeline and tie-in', dur: 5, preds: ['L17', 'V40'], resources: R('DSV') },
  { id: 'L30', name: 'Flooding, pigging and hydrotest', wbs: 'Pipeline and tie-in', dur: 5, preds: ['L20'], resources: R('DSV') },
  { id: 'D30', name: 'Demobilise DSV and pipelay barge', wbs: 'Marine spread', dur: 3, preds: ['L30'], resources: [{ name: 'DSV', qty: 1 }, { name: 'Pipelay barge', qty: 1 }] },
  { id: 'H10', name: 'Offshore hook-up', wbs: 'Hook-up and commissioning', dur: 36, preds: ['M20'] },
  { id: 'M25', name: 'Mechanical completion', wbs: 'Project milestones', dur: 0, preds: ['H10', 'L30'] },
  { id: 'H20', name: 'Pre-commissioning and commissioning', wbs: 'Hook-up and commissioning', dur: 20, preds: ['M25'] },
  { id: 'M30', name: 'Ready for start-up', wbs: 'Project milestones', dur: 0, preds: ['H20'] },
  { id: 'M40', name: 'Handover to operations', wbs: 'Project milestones', dur: 0, preds: ['M30', 'D10', 'D20', 'D30'] },
];

const pack: IndustryPack = {
  id: 'offshore-oil-gas',
  label: 'Offshore oil and gas (EPCI, hook-up and commissioning, decommissioning and reuse)',
  summary: 'A planner schedules fabrication yards, a marine spread (heavy lift vessel, barges, dive support, pipelay) and offshore hook-up. The critical path usually runs through topside fabrication, the weather-restricted installation window and commissioning.',
  detect: /\b(offshore|jacket|topsides?|platform|heavy lift|hlv|dsv|pipelay|epci|fpso|subsea|first oil|hook-?up|wellhead)\b/gi,
  standards: ['dnv-st-n001', 'iso-19901-6', 'iso-19902', 'api-rp-2a-wsd', 'iso-19008', 'norsok-z-014', 'aace-29r03', 'aace-52r06', 'dcma-14'],
  contracts: ['epci-lstk', 'marine-charter', 'fidic-silver-2017', 'reimbursable', 'nec4-ecc-c'],
  scopes: [
    { id: 'epci-new', label: 'New platform (EPCI)', wbs: ['Engineering', 'Procurement and fabrication', 'Marine spread', 'Transportation', 'Installation', 'Pipeline and tie-in', 'Hook-up and commissioning', 'Project milestones'],
      milestones: ['Notice to proceed', 'Topside installed', 'Mechanical completion', 'Ready for start-up', 'Handover to operations'] },
    { id: 'hookup-commissioning', label: 'Hook-up and commissioning', wbs: ['Hook-up', 'Pre-commissioning', 'Commissioning', 'Start-up'],
      milestones: ['Mechanical completion', 'Ready for start-up', 'First oil'] },
    { id: 'decommissioning', label: 'Decommissioning and platform reuse', wbs: ['Engineering and approvals', 'Well plug and abandonment', 'Topside removal', 'Jacket removal', 'Transport and disposal or reuse'],
      milestones: ['Cessation of production', 'Topside removed', 'Jacket removed', 'Site clearance verified'] },
  ],
  calendar: { workdays: 7, hoursPerDay: 24, note: 'The marine spread works every day, round the clock on two 12 h shifts; yard and engineering calendars differ, a known gap since the engine holds one calendar per project.' },
  concepts,
  sequences,
  milestones,
  resources: [
    { name: 'HLV', kind: 'equipment', exclusive: true },
    { name: 'Pipelay barge', kind: 'equipment', exclusive: true },
    { name: 'DSV', kind: 'equipment', exclusive: true },
    { name: 'Cargo barge', kind: 'equipment', exclusive: false },
  ],
  shorthand: [
    { re: /\bhlv\b/i, concept: 'jacketInstall', note: 'heavy lift vessel, the crane vessel for jacket and topside lifts' },
    { re: /\bdsv\b/i, concept: 'tieIn', note: 'dive support vessel, used for tie-in, hydrotest and survey' },
    { re: /\bwow\b/i, concept: 'topsideInstall', note: 'waiting on weather, a standby allowance on a weather-restricted marine operation' },
    { re: /\bmob\b|\bdemob\b/i, concept: 'jacketTow', note: 'mobilise / demobilise a vessel; each campaign needs both' },
    { re: /\bsail-?away\b/i, concept: 'jacketTow', note: 'the departure of a structure from the yard on a barge or under tow' },
    { re: /\bmc\b/i, concept: 'mechanicalCompletion', note: 'mechanical completion' },
    { re: /\bmto\b|material take-?off/i, concept: 'procurement', note: 'material take-off, the quantity list procurement orders from' },
    { re: /\bwps\b|\bpqr\b|welding procedure/i, concept: 'jacketFab', note: 'welding procedure specification / qualification record, approved before structural welding' },
    { re: /\bboat landing\b|\bgangway\b/i, concept: 'jacketInstall', note: 'jacket appurtenances installed with or after the jacket' },
    { re: /\bsurvey\b/i, concept: 'jacketInstall', note: 'pre-installation and as-built surveys bracket the marine work' },
    { re: /\bprefab\b/i, concept: 'jacketFab', note: 'prefabrication in the yard' },
    { re: /\bload-?out\b|\bsea-?fasten\w*/i, concept: 'jacketTow', note: 'load-out and seafastening immediately precede the tow or transit' },
    { re: /\bpunch ?list\b/i, concept: 'handover', note: 'defects list worked off before mechanical completion or handover' },
    { re: /\brfsu\b/i, concept: 'rfsu', note: 'ready for start-up' },
    { re: /\bfirst oil\b/i, concept: 'rfsu', note: 'first production follows ready for start-up by the start-up duration' },
  ],
  dcma: { criticalDensityMax: 0.6, longDurationDays: 90, note: 'Fabrication, procurement and commissioning packages are single long activities by nature; vessel work stays short. Judge long-duration findings by the yard activities only. Long-duration limit adjusted from 44 wd to 90 wd. A campaign on one vessel spread is a serial chain: up to 60% of the open work is critical.' },
  cadence: 'weekly',
  kpis: ['SPI', 'fabrication percent complete', 'weather standby days', 'vessel days against plan'],
  reference: {
    brief: 'Build and install a new wellhead platform in shallow water: engineer, procure and fabricate the jacket, piles and topside in a yard, tow them to location, install them with a heavy lift vessel, lay and tie in an infield pipeline with a dive support vessel, then hook up and commission offshore. EPCI lump sum.',
    answers: { describe: 'New wellhead platform, jacket and topside from a yard, heavy lift vessel, pipeline with tie-in spools, EPCI', type: 'offshore', location: 'offshore, shallow water', start: '2026-11-02', calendar: '7 days, 24/7 marine spread', milestones: 'notice to proceed, topside installed, ready for start-up, handover', exclude: '', detail: 'resources' },
    spec: { name: 'New wellhead platform, EPCI', workdays: 7, wbs: [...new Set(acts.map(a => a.wbs))], activities: acts, caps: { HLV: 1, 'Pipelay barge': 1, DSV: 1 } },
    planner: { concepts, sequences, milestones, vessels, exclusive: ['HLV'], critical: ['topsideFab', 'jacketInstall', 'piling', 'topsideInstall', 'hookUp', 'commissioning'] },
  },
};
export default pack;
