// Broad accuracy benchmark for the scheduling agent on the "Riverside Depot" construction demo
// (E.buildConstruction). It extends evalset.js (37 core cases, held at 100 % by test:agent) with
// wording the core set does not cover. Scored separately by autoresearch/prepare.mjs and the
// Models tab; it may sit below 100 % and is the target of the autoresearch loop.
//
// Case shape: { q, kind, value, ids, family } as in evalset.js, plus
//   kind 'clarify'   — the agent must NOT propose an edit (asks instead); value/ids unused
//   generative kinds — expected is the intent object (see src/agent/intents.js); `pending: true`
//                      marks a kind the rule parser does not produce yet: counted, not failed.
// Every id below comes from the demo: A1..A30, WBS 'Set-up & enabling' (A1-A3), 'Groundworks &
// foundations' (A4-A13), 'Superstructure' (A14-A17), 'Envelope' (A18-A20), 'Internals & MEP'
// (A21-A27), 'Externals & handover' (A28-A30); resources LAB 8, EXC 2, PIL 1, CRP 4, STL 3, MEP 3.
import { resolveEditIntent } from './agent.js';
import * as Agent from './agent.js';
import { CLARIFY_KIND, GENERATIVE_KINDS, GENERATIVE_FIELDS } from './intents.ts';
import { scoreCase as scoreCore } from './evalset.ts';

const PILING = ['A7', 'A8'];
const SUPER = ['A14', 'A15', 'A16', 'A17'];
const ENVELOPE = ['A18', 'A19', 'A20'];
const GROUND = ['A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'A11', 'A12', 'A13'];
const MEP_RES = ['A21', 'A22', 'A25', 'A29'];           // activities using the MEP crew
const STL_RES = ['A14', 'A15', 'A16'];                  // Steel crew
const EXC_RES = ['A3', 'A4', 'A5', 'A6', 'A28'];        // Excavators
const CRP_RES = ['A9', 'A10', 'A12', 'A13', 'A16', 'A17', 'A18', 'A19', 'A20', 'A23', 'A26'];

export interface BroadEvalCase {
  family?: string;
  q?: string;
  kind?: string;
  value?: number;
  ids?: string[];
  intent?: Record<string, any>;
  pending?: string | boolean;
  [k: string]: unknown;
}

export interface BroadScoreResult {
  pass: boolean;
  why: string;
  pending?: string | boolean;
}

export interface BroadFamilyStats {
  pass: number;
  total: number;
  pending: number;
  implemented: number;
}

export interface BroadRunRow {
  q: string;
  family: string;
  kind: string;
  pass: boolean;
  why: string;
  got: any;
  pending: boolean;
}

export interface BroadRunSummary {
  pass: number;
  total: number;
  pct: number;
  rows: BroadRunRow[];
  families: Record<string, BroadFamilyStats>;
  cases: number;
  pendingCount: number;
}

const fam = (family: string, cases: Array<Record<string, any>>): BroadEvalCase[] => cases.map((c) => ({ family, ...c } as BroadEvalCase));

export const BROAD_CASES: BroadEvalCase[] = [
  // Offshore T&I wording (vessel standby, mob/demob, weather downtime, hook-up, pipelay, HLV lift, shutdown tie-in),
  // mapped onto the kinds the engine supports: standby / downtime / tie-in windows = delay_start, work-content words = duration.
  ...fam('offshore', [
    { q: 'Vessel standby: hold #A7 for 3 days', kind: 'delay_start', value: 3, ids: ['A7'] },
    { q: 'Weather standby of 4 days before #A16', kind: 'delay_start', value: 4, ids: ['A16'] },
    { q: 'Weather downtime of 4 days on #A16', kind: 'delay_start', value: 4, ids: ['A16'] },
    { q: 'Mob/demob adds 2 days to #A2', kind: 'add_duration_days', value: 2, ids: ['A2'] },
    { q: 'Mobilisation of #A2 takes 3 days longer', kind: 'add_duration_days', value: 3, ids: ['A2'] },
    { q: 'Hook-up of #A25 takes 10 days', kind: 'set_duration', value: 10, ids: ['A25'] },
    { q: 'HLV lift: #A16 needs 2 more days', kind: 'add_duration_days', value: 2, ids: ['A16'] },
    { q: 'Heavy lift window slips #A16 by 1 week', kind: 'delay_start', value: 7, ids: ['A16'] },
    { q: 'Shutdown tie-in: delay #A29 by 1 week', kind: 'delay_start', value: 7, ids: ['A29'] },
    { q: 'Pipelay productivity down 20% on #A28', kind: 'multiply_duration', value: 1.25, ids: ['A28'] }, // UX-03: duration / (1 - 0.2)
    { q: 'Lay rate on #A28 improves 10%', kind: 'multiply_duration', value: 0.9, ids: ['A28'] },
    { q: 'Allow 2 days WOW after #A7', kind: 'add_lag_after', value: 2, ids: ['A7'] },
    { q: 'Demob the piling rig 3 days later: extend #Piling by 3 days', kind: 'add_duration_days', value: 3, ids: PILING },
    // FEAT-13: calendar dates (day 0 = 15 Jul 2024, the default start date)
    { q: 'Set #A16 to start no earlier than 2 Sep 2024', kind: 'set_constraint', value: 49, ids: ['A16'] },
    { q: '#A29 must finish on 2024-10-01', kind: 'set_constraint', value: 78, ids: ['A29'] },
  ]),
  // Indonesian paraphrases (the app is EN + ID)
  ...fam('indonesian', [
    { q: 'Tambah 3 hari ke #A3', kind: 'add_duration_days', value: 3, ids: ['A3'] },
    { q: 'Tambahkan 2 hari pada durasi #A13', kind: 'add_duration_days', value: 2, ids: ['A13'] },
    { q: 'Perpanjang #A7 3 hari', kind: 'add_duration_days', value: 3, ids: ['A7'] },
    { q: 'Perpanjang #A2 1 minggu', kind: 'add_duration_days', value: 7, ids: ['A2'] },
    { q: 'Tunda #A18 5 hari', kind: 'delay_start', value: 5, ids: ['A18'] },
    { q: '#A18 mulai tidak lebih awal dari 02/09/2024', kind: 'set_constraint', value: 49, ids: ['A18'] }, // FEAT-13
    { q: '#A20 harus selesai pada 1 Oktober 2024', kind: 'set_constraint', value: 78, ids: ['A20'] },
    { q: 'Undur #Superstructure 10 hari', kind: 'delay_start', value: 10, ids: SUPER },
    { q: 'Kurangi durasi #A14 20%', kind: 'multiply_duration', value: 0.8, ids: ['A14'] },
    { q: 'Naikkan durasi #Envelope 20%', kind: 'multiply_duration', value: 1.2, ids: ENVELOPE },
    { q: 'Durasi #A20 jadi 4 hari', kind: 'set_duration', value: 4, ids: ['A20'] },
    { q: 'Ubah durasi #A26 menjadi 4 hari', kind: 'set_duration', value: 4, ids: ['A26'] },
    { q: 'Percepat #A24 1 hari', kind: 'add_duration_days', value: -1, ids: ['A24'] },
    { q: 'Potong 2 hari dari #A4', kind: 'add_duration_days', value: -2, ids: ['A4'] },
    { q: 'Tambah lag 2 hari setelah #A11', kind: 'add_lag_after', value: 2, ids: ['A11'] },
    { q: 'Beri jeda 1 minggu sebelum #A29', kind: 'add_lag_before', value: 7, ids: ['A29'] },
    { q: 'Gandakan durasi #A5', kind: 'multiply_duration', value: 2, ids: ['A5'] },
    { q: '#\"Steel frame A\" butuh 3 Steel crew', kind: 'set_resource', value: 3, ids: ['A14'] },
  ]),
  // typos and abbreviations (dur, wks, 2w, +3d)
  ...fam('abbrev', [
    { q: 'Extend #A7 by 2w', kind: 'add_duration_days', value: 14, ids: ['A7'] },
    { q: 'Add 3d to #A3', kind: 'add_duration_days', value: 3, ids: ['A3'] },
    { q: 'Set dur of #A20 to 4', kind: 'set_duration', value: 4, ids: ['A20'] },
    { q: '#A9 dur 5 days', kind: 'set_duration', value: 5, ids: ['A9'] },
    { q: 'Extend #A2 by 1 wk', kind: 'add_duration_days', value: 7, ids: ['A2'] },
    { q: 'Delay #A18 by 2 wks', kind: 'delay_start', value: 14, ids: ['A18'] },
    { q: '+3d on #A6', kind: 'add_duration_days', value: 3, ids: ['A6'] },
    { q: '-2d on #A4', kind: 'add_duration_days', value: -2, ids: ['A4'] },
    { q: 'Shorten #A16 2 days', kind: 'add_duration_days', value: -2, ids: ['A16'] },
    { q: 'Extned #A7 by 3 days', kind: 'add_duration_days', value: 3, ids: ['A7'] },
    { q: 'Dealy #A21 by 3 days', kind: 'delay_start', value: 3, ids: ['A21'] },
    { q: 'Reduce the durtion of #A14 by 20%', kind: 'multiply_duration', value: 0.8, ids: ['A14'] },
    { q: 'Add 2 dys to #A13', kind: 'add_duration_days', value: 2, ids: ['A13'] },
    { q: 'Set #A28 to 7d', kind: 'set_duration', value: 7, ids: ['A28'] },
  ]),
  // relative dates: the day grid has no calendar months, so a month is 30 days and a fortnight 14 (1 week = 7, as in the core set)
  ...fam('relative', [
    { q: 'Push #A18 to next month', kind: 'delay_start', value: 30, ids: ['A18'] },
    { q: 'Move #A21 out by a fortnight', kind: 'delay_start', value: 14, ids: ['A21'] },
    { q: 'Delay #Envelope by a month', kind: 'delay_start', value: 30, ids: ENVELOPE },
    { q: 'Push #A19 back a week', kind: 'delay_start', value: 7, ids: ['A19'] },
    { q: 'Postpone #A28 by two weeks', kind: 'delay_start', value: 14, ids: ['A28'] },
    { q: 'Extend #A23 by a week and a half', kind: 'add_duration_days', value: 10.5, ids: ['A23'] },
  ]),
  // multi-activity scopes by WBS and by resource
  ...fam('scope', [
    { q: 'Add 2 days to every activity in #Envelope', kind: 'add_duration_days', value: 2, ids: ENVELOPE },
    { q: 'Add 1 day to everything using #STL', kind: 'add_duration_days', value: 1, ids: STL_RES },
    { q: 'Delay all #MEP work by 3 days', kind: 'delay_start', value: 3, ids: MEP_RES },
    { q: 'Extend all Carpenters activities by 1 day', kind: 'add_duration_days', value: 1, ids: CRP_RES },
    { q: 'Increase the duration of every #\"Groundworks & foundations\" activity by 10%', kind: 'multiply_duration', value: 1.1, ids: GROUND },
    { q: 'Add 1 day to every excavator activity', kind: 'add_duration_days', value: 1, ids: EXC_RES },
    { q: 'Everything on the steel crew takes 10% longer', kind: 'multiply_duration', value: 1.1, ids: STL_RES },
    { q: 'All piling rig work slips by 2 days', kind: 'delay_start', value: 2, ids: PILING },
    { q: 'Add 2 days lag after every #Superstructure activity', kind: 'add_lag_after', value: 2, ids: SUPER },
    { q: 'Shorten every activity in #\"Internals & MEP\" by 1 day', kind: 'add_duration_days', value: -1, ids: ['A21', 'A22', 'A23', 'A24', 'A25', 'A26', 'A27'] },
  ]),
  // negatives: no activity named, ambiguous value, two conflicting edits, an unknown id → a question, never an edit
  ...fam('negative', [
    { q: 'Add 3 days', kind: CLARIFY_KIND },
    { q: 'Delay by 5 days', kind: CLARIFY_KIND },
    { q: 'Extend it by a week', kind: CLARIFY_KIND },
    { q: 'Extend #A7 by 2 or 3 days', kind: CLARIFY_KIND },
    { q: 'Make #A7 longer', kind: CLARIFY_KIND },
    { q: 'Add 3 days to #A7 and shorten it by 2 days', kind: CLARIFY_KIND },
    { q: 'Change #A99 to 4 days', kind: CLARIFY_KIND },
    { q: 'Set the duration of #A20 to days', kind: CLARIFY_KIND },
    { q: 'Delay #A18 by some days', kind: CLARIFY_KIND },
    { q: 'Tambah hari ke #A3', kind: CLARIFY_KIND },
    { q: 'Reduce #A14 by 20% or so, maybe 30%', kind: CLARIFY_KIND },
    { q: 'Extend #A7 by 3 days or delay it, whichever is cheaper', kind: CLARIFY_KIND },
  ]),
  // PlanLab / ALICE-style generative what-ifs. Expected = the intent object (src/agent/intents.js). Conventions:
  //   "another <resource>" = a new resource row copied from it (add_resource, name '<name> 2'); "two <crews> in parallel" /
  //   "double the <crew>" = scale_resource; "X before Y" = swap_order { a: Y, b: X } (b runs before a); "A then B then C" =
  //   resequence; weather pct on the default calendar when no resource is named (cal 'wd5'); compare = ordered what-ifs.
  ...fam('generative', [
    { q: 'What if we add another piling rig?', kind: 'add_resource', intent: { name: 'Piling rig 2', cap: 1, like: 'PIL' }, pending: true },
    { q: 'What if we bring in another excavator crew as a separate resource?', kind: 'add_resource', intent: { name: 'Excavators 2', cap: 2, like: 'EXC' }, pending: true },
    { q: 'Add a second MEP crew (new resource)', kind: 'add_resource', intent: { name: 'MEP crew 2', cap: 3, like: 'MEP' }, pending: true },
    { q: 'What if we run two steel crews in parallel?', kind: 'scale_resource', intent: { res: 'STL', cap: 6 }, pending: true },
    { q: 'Double the carpenters', kind: 'scale_resource', intent: { res: 'CRP', cap: 8 }, pending: true },
    { q: 'What if we only had one excavator?', kind: 'scale_resource', intent: { res: 'EXC', cap: 1 }, pending: true },
    { q: 'Set the laborer pool to 12', kind: 'scale_resource', intent: { res: 'LAB', cap: 12 }, pending: true },
    { q: 'What if the piling rig capacity is 2?', kind: 'scale_resource', intent: { res: 'PIL', cap: 2 }, pending: true },
    { q: 'Change the installation sequence to #A19 → #A18 → #A20', kind: 'resequence', intent: { ids: ['A19', 'A18', 'A20'], scope: '' }, pending: true },
    { q: 'Run the piling as zone B then zone A', kind: 'resequence', intent: { ids: ['A8', 'A7'], scope: 'piling' }, pending: true },
    { q: 'Sequence #Superstructure as #A15, #A14, #A16, #A17', kind: 'resequence', intent: { ids: ['A15', 'A14', 'A16', 'A17'], scope: 'Superstructure' }, pending: true },
    { q: 'What if steel frame B goes before steel frame A?', kind: 'swap_order', intent: { a: 'A14', b: 'A15' }, pending: true },
    { q: 'What if we do #A19 before #A18?', kind: 'swap_order', intent: { a: 'A18', b: 'A19' }, pending: true },
    { q: 'Swap #A4 and #A5', kind: 'swap_order', intent: { a: 'A4', b: 'A5' }, pending: true },
    { q: 'What if we run #A9 and #A12 in parallel?', kind: 'parallelise', intent: { ids: ['A9', 'A12'] }, pending: true },
    { q: 'Overlap #A23 and #A24', kind: 'parallelise', intent: { ids: ['A23', 'A24'] }, pending: true },
    { q: 'Run both envelope elevations at the same time', kind: 'parallelise', intent: { ids: ['A18', 'A19'] }, pending: true },
    { q: 'What if #A7 uses precast piles?', kind: 'change_method', intent: { ids: ['A7'], mode: 'precast' }, pending: true },
    { q: 'Switch #Envelope to prefabricated panels', kind: 'change_method', intent: { ids: ENVELOPE, mode: 'prefabricated' }, pending: true },
    // FEAT-15 method per scope: "WBS <outline code>" (ext.F21 codes; Groundworks & foundations is WBS 2 on this demo), a code value, a resource
    { q: 'use method B for WBS 2', kind: 'change_method', intent: { ids: GROUND, mode: 'b' }, pending: true },
    { q: 'gunakan metode B untuk WBS 2', kind: 'change_method', intent: { ids: GROUND, mode: 'b' }, pending: true },
    { q: 'use the precast method for code piling', kind: 'change_method', intent: { ids: PILING, mode: 'precast' }, pending: true },
    { q: 'terapkan metode precast pada kode piling', kind: 'change_method', intent: { ids: PILING, mode: 'precast' }, pending: true },
    { q: 'What if monsoon downtime is 30%?', kind: 'weather_downtime', intent: { pct: 30, res: null, cal: 'wd5' }, pending: true },
    { q: '30% weather downtime on the piling rig', kind: 'weather_downtime', intent: { pct: 30, res: 'PIL', cal: null }, pending: true },
    { q: 'Assume 15% weather downtime on all excavator work', kind: 'weather_downtime', intent: { pct: 15, res: 'EXC', cal: null }, pending: true },
    // T-04-08 mc_what_if: weather / downtime percentage WITH a risk cue = a Monte Carlo on a copy (P50 / P80 / P90); scope 'overall' unless a WBS is named; shape tri
    { q: 'What if there is weather risk and can be down time around 10% for the overall schedule', kind: 'mc_what_if', intent: { pct: 10, shape: 'tri', scope: 'overall' }, pending: true },
    { q: 'What if there is weather risk with about 12% downtime on the overall schedule, give P50/P80/P90', kind: 'mc_what_if', intent: { pct: 12, shape: 'tri', scope: 'overall' }, pending: true },
    { q: 'Weather risk: downtime could be 15%, what is the P80 finish?', kind: 'mc_what_if', intent: { pct: 15, shape: 'tri', scope: 'overall' }, pending: true },
    { q: 'Run a Monte Carlo with 20% weather downtime on Superstructure', kind: 'mc_what_if', intent: { pct: 20, shape: 'tri', scope: 'Superstructure' }, pending: true },
    { q: 'What is the probability of finishing on time with 10% weather delay?', kind: 'mc_what_if', intent: { pct: 10, shape: 'tri', scope: 'overall' }, pending: true },
    { q: 'bagaimana jika ada risiko cuaca sekitar 10% untuk seluruh jadwal', kind: 'mc_what_if', intent: { pct: 10, shape: 'tri', scope: 'overall' }, pending: true },
    { q: 'bagaimana jika downtime cuaca bisa sekitar 10% di seluruh jadwal, beri P50/P80/P90', kind: 'mc_what_if', intent: { pct: 10, shape: 'tri', scope: 'overall' }, pending: true },
    { q: 'Compare: another piling rig vs two steel crews', kind: 'compare', intent: { whatIfs: [{ kind: 'add_resource', name: 'Piling rig 2', cap: 1, like: 'PIL' }, { kind: 'scale_resource', res: 'STL', cap: 6 }] }, pending: true },
    { q: 'Compare scenario A vs B vs C', kind: 'compare', intent: { whatIfs: ['A', 'B', 'C'] }, pending: true },
    // GEN-016 order-only strategies: durations kept, only the sequence of work varies; groups = explicit WBS tokens or null (default WBS groups)
    { q: 'generate 5 sequencing strategies', kind: 'generate', intent: { vary: 'order', n: 5, groups: null }, pending: true },
    { q: 'generate 5 strategies, keep all durations, only resequence', kind: 'generate', intent: { vary: 'order', n: 5, groups: null }, pending: true },
    { q: 'resequence into 4 scenarios for Superstructure, Envelope', kind: 'generate', intent: { vary: 'order', n: 4, groups: ['Superstructure', 'Envelope'] }, pending: true },
    { q: 'what are the best installation orders', kind: 'generate', intent: { vary: 'order', n: null, groups: null }, pending: true },
    { q: 'buat 5 strategi urutan', kind: 'generate', intent: { vary: 'order', n: 5, groups: null }, pending: true },
    { q: 'ubah urutan saja, durasi tetap', kind: 'generate', intent: { vary: 'order', n: null, groups: null }, pending: true },
  ]),
];

export const FAMILIES: string[] = [...new Set(BROAD_CASES.map((c) => c.family || ''))];
export const isGenerative = (c: { kind?: string }): boolean => !!c.kind && (GENERATIVE_KINDS as readonly string[]).includes(c.kind);

const canon = (v: unknown): string => JSON.stringify(v, (_k, x) => (x === undefined ? null : x));

/** got: { kind, value, ids } for edits, null / { kind: 'clarify' } for a question, the intent object for a generative kind. */
export function scoreBroad(c: BroadEvalCase, got: any): BroadScoreResult {
  if (c.kind === CLARIFY_KIND) {
    const edited = got && got.kind && got.kind !== 'unknown' && got.kind !== CLARIFY_KIND && (got.ids || []).length;
    return edited ? { pass: false, why: `edit proposed (${got.kind} on ${got.ids.join(',')}), want a question` } : { pass: true, why: '' };
  }
  if (isGenerative(c)) {
    if (!got || !got.kind || got.kind === 'unknown') return { pass: false, why: 'no what-if intent', pending: !!c.pending };
    if (got.kind !== c.kind) return { pass: false, why: `kind ${got.kind}, want ${c.kind}` };
    for (const f of (GENERATIVE_FIELDS as Record<string, string[]>)[c.kind || ''] || []) if (canon(got[f] ?? null) !== canon(c.intent?.[f] ?? null)) return { pass: false, why: `${f} ${canon(got[f])}, want ${canon(c.intent?.[f])}` };
    return { pass: true, why: '' };
  }
  return scoreCore(c, got);
}

/** Rule-path answer for a broad case: generative kinds go through Agent.resolveWhatIf when the agent exports it. */
export function broadRulesAnswer(project: any, c: BroadEvalCase): any {
  if (isGenerative(c)) {
    const fn = Reflect.get(Agent, 'resolveWhatIf');
    if (typeof fn !== 'function') return null;
    const r = fn(project, c.q);
    return r && r.kind && r.kind !== 'unknown' ? r : null;
  }
  const r: any = resolveEditIntent(project, c.q);
  if (r.kind === 'unknown') return null;
  return { kind: r.kind, value: r.value, ids: r.ok ? [...new Set(r.proposal.edits.map((e: any) => e.activityId))] : [] };
}

/**
 * solve(case) → got (sync or async). Returns { pass, total, pct, rows, families } where a generative case the agent
 * does not answer yet (pending) is counted under families.generative.pending, not under total.
 */
export async function runBroad(solve: (c: BroadEvalCase) => unknown | Promise<unknown>, cases: BroadEvalCase[] = BROAD_CASES): Promise<BroadRunSummary> {
  const rows: BroadRunRow[] = [], families: Record<string, BroadFamilyStats> = {};
  for (const c of cases) {
    let got: any = null, err = '';
    try { got = await solve(c); } catch (e: any) { err = e?.message || String(e); }
    const s: BroadScoreResult = err ? { pass: false, why: err } : scoreBroad(c, got);
    const famKey = c.family || '';
    const row: BroadRunRow = { q: c.q || '', family: famKey, kind: c.kind || '', pass: s.pass, why: s.why, got, pending: !!(s.pending && !s.pass) };
    rows.push(row);
    const f = families[famKey] || (families[famKey] = { pass: 0, total: 0, pending: 0, implemented: 0 });
    if (row.pending) f.pending++;
    else { f.total++; if (row.pass) f.pass++; if (isGenerative(c)) f.implemented++; }
  }
  const scored = rows.filter((r) => !r.pending), pass = scored.filter((r) => r.pass).length;
  return { pass, total: scored.length, pct: scored.length ? Math.round((100 * pass) / scored.length) : 0, rows, families, cases: cases.length, pendingCount: rows.length - scored.length };
}
