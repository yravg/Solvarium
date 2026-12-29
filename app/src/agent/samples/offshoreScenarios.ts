// Skedy principal-planner benchmark (docs/roadmap/skedy-principal-planner.md, step P1): offshore
// transportation and installation (T&I) scenarios for a wellhead platform REUSE campaign, written
// the way a senior / principal planning engineer builds and runs such a schedule. Synthetic: no
// client, contract, field or platform names, no real dates or numbers from any project.
//
// What a principal planner does, and what each scenario tests (stage names used by the runner):
//   scope   read the scope of work and contract type, fix the key dates        (brief + answers)
//   build   WBS by work package and campaign, activities, logic, calendar      (reference spec)
//   review  logic integrity, DCMA, vessel mob / demob, milestones, realism     (planner checks)
//   event   a delay, a weather loss, a change order arrives in plain words     (chat turns)
//   impact  what moves, by how much, what is critical now                      (CPM after Accept)
//   recover crash, parallel work, resequence, with the cost of each option     (crash advice)
//
// Spec shape is the builder's own (src/agent/scheduleBuilder.js checkSpec): { name, workdays, wbs,
// activities: [{ id, name, wbs, dur, preds: [id | { id, type, lag }], resources? }], caps? }.
// Durations are whole working days on a 7-day offshore calendar (the day grid has one calendar
// per project; the real practice of a 5-day engineering calendar beside a 24/7 marine calendar
// is a known gap, checked as `calendar` in plannerChecks.js and listed in the roadmap).
//
// `planner` is the principal planner's expectation, by NAME CONCEPTS (regex on activity names),
// never by id, so a generated schedule with other ids can be judged the same way:
//   concepts   { key: regex }    activities the planner expects to see
//   sequences  [[before, after]] concept keys that must run in this order (finish of the first
//                                 before the start of the second)
//   milestones [concept key]     must be zero-duration activities
//   vessels    [{ key, match }]  every vessel used needs a mobilise and a demobilise activity
//   exclusive  [resource]        one unit: its activities must never overlap (one HLV)
//   critical   [concept key]     a principal planner expects these on the critical path
//   groupBy    regex (optional) one capture group = the location tag (platform A / B): sequences are
//                                 checked per tag; an activity with no tag belongs to every tag
//
// `turns` are planner sentences on the BUILT reference (ids exist in it). Shape as evalset.js
// scoreCase uses it: { q, kind, value, ids, stage }. `pending` (a reason) marks a turn the rule
// parser fails today: counted, never failed, never deleted (same rule as evalset.realworld.js).

export interface OffshorePredObj {
  id: string;
  type: string;
  lag: number;
}

export interface OffshoreActivitySpec {
  id: string;
  name: string;
  wbs: string;
  dur: number;
  preds: Array<string | OffshorePredObj>;
  resources?: Array<{ name: string; qty: number }>;
}

export interface OffshoreScheduleSpec {
  name: string;
  workdays: number;
  wbs: string[];
  activities: OffshoreActivitySpec[];
  caps?: Record<string, number>;
}

export interface OffshoreVesselSpec {
  key: string;
  match: RegExp;
}

export interface OffshoreScenarioTurn {
  stage: string;
  q: string;
  kind: string;
  value: number;
  ids: string[];
  family?: string;
  pending?: string;
}

export interface OffshoreScenario {
  id: string;
  stage: string;
  name: string;
  brief: string;
  answers: Record<string, string>;
  contract: string;
  reference: OffshoreScheduleSpec;
  planner: {
    concepts: Record<string, RegExp>;
    sequences: Array<[string, string]>;
    groupBy?: RegExp;
    milestones: string[];
    vessels: OffshoreVesselSpec[];
    exclusive: string[];
    critical: string[];
  };
  turns: OffshoreScenarioTurn[];
}

const TODAY = '2026-11-02';
const answers = (describe: string, extra: Record<string, string> = {}): Record<string, string> => ({
  describe, type: 'offshore', location: 'offshore, shallow water', start: TODAY, calendar: '7 days, 24/7 marine spread',
  milestones: 'notice to proceed, platform installed, ready for start-up, handover', exclude: '', detail: 'resources', ...extra,
});
const R = (name: string, qty = 1): Array<{ name: string; qty: number }> => [{ name, qty }];

// ---------- concepts every reuse scenario shares ----------
const CONCEPTS: Record<string, RegExp> = {
  ntp: /notice to proceed|contract award|\bntp\b/i,
  engineering: /engineering|reassessment|design/i,
  mws: /marine warranty|\bmws\b/i,
  shutIn: /shut-?in|well isolation|isolat/i,
  platformPrep: /platform preparation|gas free|scaffold|padeye/i,
  topsideRemoval: /(lift off|lift-off|remov\w*).*topside|topside.*(lift off|lift-off|remov)/i,
  // a concept never matches a neighbour: a topside lift onto a jacket is not jacket work, a vessel
  // mobilisation is not the work it serves, a fabrication is not the installation
  jacketRemoval: /^(?!.*topside).*((lift|remov\w*).*jacket|jacket.*(remov|lift and seafasten)|pile cutting|soil plug)/i,
  tow: /\btow\b|sail ?away/i,
  jacketInstall: /^(?!.*topside).*(jacket.*(upend|set-?down|install)|(upend|set-?down|install).*jacket)/i,
  piling: /pile installation|piling|grout/i,
  topsideInstall: /topside.*(set-?down|install)|(set-?down|install).*topside/i,
  pipelay: /^(?!.*mobili[sz]).*(pipeline lay|pipelay|pipe lay)/i,
  tieIn: /^(?!.*fabricat).*tie-?in/i,
  hydrotest: /hydrotest|flooding|pigging/i,
  hookUp: /hook-?up/i,
  commissioning: /commissioning/i,
  installed: /platform installed/i,
  rfsu: /ready for start-?up|first gas/i,
  handover: /handover|hand over|mechanical completion/i,
};
const VESSELS: OffshoreVesselSpec[] = [
  { key: 'HLV', match: /heavy lift vessel|\bhlv\b/i },
  { key: 'Cargo barge', match: /cargo barge/i },
  { key: 'DSV', match: /\bdsv\b|dive support/i },
  { key: 'Pipelay barge', match: /pipelay barge|pipe ?lay barge|\bplb\b/i },
];
const SEQUENCES: Array<[string, string]> = [
  ['mws', 'topsideRemoval'],          // no lift before the marine warranty surveyor approves the procedures
  ['shutIn', 'platformPrep'],          // the donor platform is made safe first
  ['topsideRemoval', 'jacketRemoval'], // topside comes off before the jacket can be lifted
  ['jacketRemoval', 'tow'],
  ['jacketInstall', 'piling'],         // jacket set down, then piles through the legs
  ['piling', 'topsideInstall'],        // topside only on a piled jacket
  ['pipelay', 'tieIn'],
  ['tieIn', 'hydrotest'],
  ['hydrotest', 'hookUp'],
  ['hookUp', 'commissioning'],
];

// ---------- S1 reference: one platform, total reuse (topside and jacket), relocated ----------
const S1_ACTS: OffshoreActivitySpec[] = [
  { id: 'M0', name: 'Notice to proceed', wbs: 'Project milestones', dur: 0, preds: [] },
  { id: 'E10', name: 'Reuse engineering and structural reassessment', wbs: 'Engineering', dur: 50, preds: ['M0'] },
  { id: 'E20', name: 'Transportation and installation engineering', wbs: 'Engineering', dur: 35, preds: [{ id: 'E10', type: 'SS', lag: 10 }] },
  { id: 'E30', name: 'Marine warranty surveyor approval of procedures', wbs: 'Engineering', dur: 10, preds: ['E20'] },
  { id: 'P10', name: 'New piles and boat landing fabrication', wbs: 'Procurement and fabrication', dur: 40, preds: [{ id: 'E10', type: 'SS', lag: 20 }] },
  { id: 'P20', name: 'Line pipe and flange procurement', wbs: 'Procurement and fabrication', dur: 60, preds: ['M0'] },
  { id: 'P30', name: 'Tie-in spool fabrication', wbs: 'Procurement and fabrication', dur: 20, preds: ['P20', 'E20'] },
  { id: 'P40', name: 'Load-out and seafastening of piles and boat landing', wbs: 'Procurement and fabrication', dur: 4, preds: ['P10', 'E30'] },
  { id: 'V10', name: 'Mobilise heavy lift vessel', wbs: 'Marine spread', dur: 6, preds: ['E30'], resources: R('HLV') },
  { id: 'V20', name: 'Mobilise cargo barge and tug', wbs: 'Marine spread', dur: 3, preds: ['E30'], resources: R('Cargo barge') },
  { id: 'V30', name: 'Mobilise DSV', wbs: 'Marine spread', dur: 4, preds: ['P30'], resources: R('DSV') },
  { id: 'V40', name: 'Mobilise pipelay barge', wbs: 'Marine spread', dur: 5, preds: ['P20', 'E20', { id: 'I20', type: 'SS', lag: 0 }], resources: R('Pipelay barge') },
  { id: 'S10', name: 'Donor platform shut-in and well isolation', wbs: 'Donor platform removal', dur: 3, preds: ['E30'] },
  { id: 'O10', name: 'Platform preparation: gas free, scaffolding and padeyes', wbs: 'Donor platform removal', dur: 5, preds: ['S10'] },
  { id: 'O20', name: 'Cut legs and lift off topside', wbs: 'Donor platform removal', dur: 2, preds: ['O10', 'V10'], resources: R('HLV') },
  { id: 'O30', name: 'Seafasten topside on cargo barge', wbs: 'Donor platform removal', dur: 2, preds: ['O20', 'V20'], resources: R('Cargo barge') },
  { id: 'O40', name: 'Soil plug removal and internal pile cutting', wbs: 'Donor platform removal', dur: 3, preds: ['O20'] },
  { id: 'O50', name: 'Lift jacket and seafasten', wbs: 'Donor platform removal', dur: 2, preds: ['O40', 'O30'], resources: R('HLV') },
  { id: 'T10', name: 'Tow topside and jacket to host location', wbs: 'Transportation', dur: 3, preds: ['O50'], resources: R('Cargo barge') },
  { id: 'T20', name: 'Transit piles and boat landing to site', wbs: 'Transportation', dur: 4, preds: ['P40'] },
  { id: 'I10', name: 'Pre-installation seabed survey at host location', wbs: 'Installation at host location', dur: 1, preds: ['E30'] },
  { id: 'I20', name: 'Jacket upending and set-down', wbs: 'Installation at host location', dur: 2, preds: ['T10', 'I10'], resources: R('HLV') },
  { id: 'I30', name: 'Pile installation and grouting', wbs: 'Installation at host location', dur: 6, preds: ['I20', 'T20'], resources: R('HLV') },
  { id: 'I40', name: 'Boat landing installation', wbs: 'Installation at host location', dur: 1, preds: ['I30'] },
  { id: 'I50', name: 'Topside lift and set-down on jacket', wbs: 'Installation at host location', dur: 1, preds: ['I30'], resources: R('HLV') },
  { id: 'I60', name: 'Leg welding and seafastening removal', wbs: 'Installation at host location', dur: 3, preds: ['I50'] },
  { id: 'M20', name: 'Platform installed', wbs: 'Project milestones', dur: 0, preds: ['I60', 'I40'] },
  { id: 'L10', name: 'Pipeline lay', wbs: 'Pipeline and tie-in', dur: 8, preds: ['V40', 'I30'], resources: R('Pipelay barge') },
  { id: 'L20', name: 'Post-lay survey', wbs: 'Pipeline and tie-in', dur: 1, preds: ['L10'] },
  { id: 'L30', name: 'Tie-in spool metrology and installation', wbs: 'Pipeline and tie-in', dur: 4, preds: ['L20', 'V30', 'I50'], resources: R('DSV') },
  { id: 'L40', name: 'Flooding, pigging and hydrotest', wbs: 'Pipeline and tie-in', dur: 3, preds: ['L30'], resources: R('DSV') },
  { id: 'L50', name: 'Reinstatement and as-built survey', wbs: 'Pipeline and tie-in', dur: 2, preds: ['L40'], resources: R('DSV') },
  { id: 'H10', name: 'Hook-up of piping, electrical and instrumentation', wbs: 'Hook-up and commissioning', dur: 12, preds: ['I60', 'L50'] },
  { id: 'H20', name: 'Pre-commissioning and commissioning', wbs: 'Hook-up and commissioning', dur: 8, preds: ['H10'] },
  { id: 'M30', name: 'Ready for start-up', wbs: 'Project milestones', dur: 0, preds: ['H20'] },
  { id: 'D10', name: 'Demobilise heavy lift vessel', wbs: 'Marine spread', dur: 3, preds: ['M20'], resources: R('HLV') },
  { id: 'D20', name: 'Demobilise DSV and pipelay barge', wbs: 'Marine spread', dur: 3, preds: ['L50'], resources: [{ name: 'DSV', qty: 1 }, { name: 'Pipelay barge', qty: 1 }] },
  { id: 'D30', name: 'Demobilise cargo barge and tug', wbs: 'Marine spread', dur: 1, preds: ['I50'], resources: R('Cargo barge') },
  { id: 'M40', name: 'Mechanical completion and handover', wbs: 'Project milestones', dur: 0, preds: ['M30', 'D10', 'D20', 'D30'] },
];
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const spec = (name: string, acts: OffshoreActivitySpec[], extra: Partial<OffshoreScheduleSpec> = {}): OffshoreScheduleSpec => ({ name, workdays: 7, wbs: [...new Set(acts.map((a) => a.wbs))], activities: clone(acts), ...extra });

// ---------- S2: topside-only reuse on a NEW jacket (donor jacket stays for later decommissioning) ----------
const S2_ACTS: OffshoreActivitySpec[] = (() => {
  const keep = S1_ACTS.filter((a) => !['O40', 'O50', 'T10'].includes(a.id)).map(clone);
  const by: Record<string, OffshoreActivitySpec> = Object.fromEntries(keep.map((a) => [a.id, a]));
  by.E10.name = 'Topside reuse engineering and new jacket design';
  by.P10.name = 'New jacket, piles and boat landing fabrication'; by.P10.dur = 90;
  by.P40.name = 'Load-out and seafastening of new jacket and piles';
  by.T20.name = 'Tow new jacket and piles to host location';
  by.O30.name = 'Seafasten topside on cargo barge';
  // the builder reads the first activity as the start and the last as the finish: insert before the handover
  keep.splice(keep.length - 1, 0, { id: 'T30', name: 'Tow topside to host location', wbs: 'Transportation', dur: 3, preds: ['O30'], resources: R('Cargo barge') });
  by.I20.preds = ['T20', 'I10'];             // the new jacket comes from the yard
  // keep the donor producing as long as possible: shut it in while the new jacket goes in, and lift the
  // topside only once the piles are done, so the HLV runs one continuous campaign (no idle spread)
  by.S10.preds = [{ id: 'I20', type: 'SS', lag: 0 }];
  by.O20.preds = ['O10', 'V10', 'I30'];
  // just-in-time mobilisation: no vessel sits on day rate waiting for the yard
  by.V10.preds = ['P40']; by.V20.preds = [{ id: 'I20', type: 'SS', lag: 0 }]; by.V30.preds = ['P30', { id: 'I30', type: 'SS', lag: 3 }]; by.V40.preds = ['P20', 'E20', 'P40'];
  by.I50.preds = ['I30', 'T30'];             // the reused topside comes from the donor site
  return keep;
})();

// ---------- S3: two platforms in one campaign, one HLV shared ----------
const S3_ACTS: OffshoreActivitySpec[] = (() => {
  const offshore = ['V20', 'S10', 'O10', 'O20', 'O30', 'O40', 'O50', 'T10', 'I10', 'I20', 'I30', 'I40', 'I50', 'I60', 'M20', 'D30'];
  const base = S1_ACTS.filter((a) => !['L10', 'L20', 'L30', 'L40', 'L50', 'V30', 'V40', 'D20', 'P20', 'P30'].includes(a.id)).map(clone);
  const out: OffshoreActivitySpec[] = [];
  for (const a of base) {
    if (!offshore.includes(a.id)) { out.push(a); continue; }
    for (const s of ['A', 'B']) {
      const c = clone(a);
      c.id = a.id + s; c.name = `${a.name} (platform ${s})`;
      c.preds = a.preds.map((p) => (typeof p === 'object' ? { ...p, id: offshore.includes(p.id) ? p.id + s : p.id } : (offshore.includes(p) ? p + s : p)));
      out.push(c);
    }
  }
  const by: Record<string, OffshoreActivitySpec> = Object.fromEntries(out.map((a) => [a.id, a]));
  by.P10.name = 'New piles and boat landings fabrication (both platforms)';
  by.H10.preds = ['I60A', 'I60B']; by.H10.name = 'Hook-up of both platforms';
  by.D10.preds = ['M20A', 'M20B'];
  by.M40.preds = ['M30', 'D10', 'D30A', 'D30B'];
  by.I30A.preds = ['I20A', 'T20']; by.I30B.preds = ['I20B', 'T20'];
  // vessel-driven logic, as a planner hard-links it: the one HLV starts platform B only after it set A's topside down
  by.O20B.preds = [...by.O20B.preds, 'I50A'];
  by.V20B.preds = ['I20A'];                  // platform B's barge arrives when A's jacket goes in, not on day 55
  return out;
})();

export const OFFSHORE_SCENARIOS: readonly OffshoreScenario[] = [
  {
    id: 'reuse-total', stage: 'build',
    name: 'Platform relocation, total reuse',
    brief: 'Relocate an existing wellhead platform (topside and jacket) to a new location: reuse engineering, remove it with a heavy lift vessel, tow it, install it on new piles, lay a pipeline with tie-in spools, hook-up and commission. EPCI lump sum.',
    answers: answers('Relocate an existing wellhead platform, topside and jacket, to a new location with a heavy lift vessel, new piles, a new pipeline and tie-in spools'),
    contract: 'EPCI lump sum, marine spread at day rates for weather standby',
    reference: spec('Platform relocation, total reuse', S1_ACTS, { caps: { HLV: 1 } }),
    planner: { concepts: CONCEPTS, sequences: SEQUENCES, milestones: ['ntp', 'installed', 'rfsu', 'handover'], vessels: VESSELS, exclusive: ['HLV'],
      // the pipeline and hook-up chain drives the finish; the topside set-down keeps 8 d float
      critical: ['topsideRemoval', 'jacketInstall', 'piling', 'pipelay', 'hookUp', 'commissioning'] },
    turns: [
      { stage: 'event', q: 'Delay #V10 by 10 days', kind: 'delay_start', value: 10, ids: ['V10'] },
      { stage: 'event', q: 'Pile installation will be 25% slower', kind: 'multiply_duration', value: 1.25, ids: ['I30'] },
      { stage: 'event', q: 'Add 3 days to #I20 for waiting on weather', kind: 'add_duration_days', value: 3, ids: ['I20'] },
      { stage: 'event', q: 'Set the duration of #L10 to 10 days', kind: 'set_duration', value: 10, ids: ['L10'] },
      { stage: 'event', q: 'Put a 2 day gap after #L40', kind: 'add_lag_after', value: 2, ids: ['L40'] },
      { stage: 'recover', q: 'Crash #H10 by 3 days', kind: 'add_duration_days', value: -3, ids: ['H10'] },
      { stage: 'recover', q: 'Shorten #H20 by 2 days', kind: 'add_duration_days', value: -2, ids: ['H20'] },
      // planner shorthand: how a senior planner really says it on a vessel campaign
      { stage: 'event', q: 'HLV mob slips 10 days', kind: 'delay_start', value: 10, ids: ['V10'], family: 'shorthand' },
      { stage: 'event', q: 'The heavy lift vessel arrives one week late', kind: 'delay_start', value: 7, ids: ['V10'], family: 'shorthand' },
      { stage: 'event', q: 'Allow 2 days WOW on the topside lift', kind: 'add_duration_days', value: 2, ids: ['I50'], family: 'shorthand' },
      { stage: 'event', q: 'Pipelay will take 3 days longer', kind: 'add_duration_days', value: 3, ids: ['L10'], family: 'shorthand' },
      { stage: 'event', q: 'Hydrotest needs 1 more day', kind: 'add_duration_days', value: 1, ids: ['L40'], family: 'shorthand' },
    ],
  },
  {
    id: 'reuse-topside', stage: 'build',
    name: 'Topside reuse on a new jacket',
    brief: 'Reuse an existing wellhead topside on a new jacket: fabricate the new jacket and piles in the yard, install them at the new location, then remove the topside from the donor platform with a heavy lift vessel and set it on the new jacket. The donor jacket stays for later decommissioning.',
    answers: answers('Reuse an existing wellhead topside on a new jacket and piles at a new location, heavy lift vessel', { exclude: 'donor jacket removal' }),
    contract: 'EPCI lump sum',
    reference: spec('Topside reuse on a new jacket', S2_ACTS, { caps: { HLV: 1 } }),
    planner: { concepts: { ...CONCEPTS, jacketFab: /jacket.*fabricat|fabricat.*jacket/i }, sequences: [...SEQUENCES.filter(([a, b]) => b !== 'jacketRemoval' && a !== 'jacketRemoval'), ['jacketFab', 'jacketInstall'] as [string, string]],
      milestones: ['ntp', 'installed', 'rfsu', 'handover'], vessels: VESSELS, exclusive: ['HLV'], critical: ['jacketFab', 'jacketInstall', 'piling', 'hookUp'] },
    turns: [
      { stage: 'event', q: 'Extend #P10 by 15 days', kind: 'add_duration_days', value: 15, ids: ['P10'] },
      { stage: 'event', q: 'Jacket fabrication slips 2 weeks', kind: 'add_duration_days', value: 14, ids: ['P10'], family: 'shorthand' },
    ],
  },
  {
    id: 'two-platforms', stage: 'build',
    name: 'Two-platform campaign, one heavy lift vessel',
    brief: 'Relocate two wellhead platforms in one campaign with a single heavy lift vessel: both are removed, towed and installed on new piles; the vessel can only work at one platform at a time.',
    answers: answers('Relocate two wellhead platforms in one campaign, one heavy lift vessel shared, new piles'),
    contract: 'EPCI lump sum, one marine spread',
    reference: spec('Two-platform campaign, one heavy lift vessel', S3_ACTS, { caps: { HLV: 1 } }),
    planner: { concepts: CONCEPTS, sequences: SEQUENCES.filter(([a, b]) => ![a, b].some((k) => ['pipelay', 'tieIn', 'hydrotest'].includes(k))),
      groupBy: /\(platform ([AB])\)/, // sequences hold per platform; an activity with no platform tag belongs to every platform
      milestones: ['ntp', 'installed', 'rfsu', 'handover'], vessels: VESSELS.filter((v) => ['HLV', 'Cargo barge'].includes(v.key)), exclusive: ['HLV'],
      critical: ['topsideRemoval', 'jacketInstall', 'piling', 'topsideInstall'] },
    turns: [
      { stage: 'event', q: 'Delay #V10 by 5 days', kind: 'delay_start', value: 5, ids: ['V10'] },
    ],
  },
];

/** The scenario by id. */
export const scenarioById = (id: string): OffshoreScenario | null => OFFSHORE_SCENARIOS.find((s) => s.id === id) || null;
export { CONCEPTS, VESSELS, SEQUENCES, TODAY };
