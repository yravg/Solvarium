import data from './offshoreScenarios.json' with { type: 'json' };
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

function hydrate(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(hydrate);
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (Array.isArray(o.__re) && o.__re.length === 2 && Object.keys(o).length === 1) {
      return new RegExp(String(o.__re[0]), String(o.__re[1]));
    }
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(o)) out[k] = hydrate(val);
    return out;
  }
  return v;
}
const rawData = hydrate(data) as any;
const TODAY: string = rawData.TODAY;
const CONCEPTS: Record<string, RegExp> = rawData.CONCEPTS;
const SEQUENCES: Array<[string, string]> = rawData.SEQUENCES;
const VESSELS: OffshoreVesselSpec[] = rawData.VESSELS;
export const OFFSHORE_SCENARIOS: OffshoreScenario[] = rawData.OFFSHORE_SCENARIOS;

export const scenarioById = (id: string): OffshoreScenario | null => OFFSHORE_SCENARIOS.find((s) => s.id === id) || null;
export { CONCEPTS, VESSELS, SEQUENCES, TODAY };
