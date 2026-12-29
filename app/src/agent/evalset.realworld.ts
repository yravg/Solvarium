// Real-world eval corpus (SKA S1 / SKA-001..003): the sentences planners really
// type, rewritten onto the construction demo (E.buildConstruction, "Riverside
// Depot"). It extends evalset.js (core) and evalset.broad.js (broad) with the
// PlanLab sentence shapes (scope = code AND a WBS list, per-child structural
// insert, follow-up) and robustness families (number words, typos, Indonesian,
// shorthand units, polite filler, multi-turn). Scored by scripts/test-agent-realworld.mjs
// through rulesAnswer (the rule parser alone, no model).
//
// Case shape, as scoreCase uses it: { q, kind, value, ids, family, source }.
// Multi-turn: { turns: [q1, q2, ...], kind, value, ids, family, source } and
// the expected edit is that of the LAST turn. `pending` is a reason string for
// a case the rule parser fails today: it is counted, never failed, and no case
// is deleted to make the gate green. A pending case that now passes is printed
// as "promote".
//
// Every id and WBS below exists in buildConstruction (A1..A30; WBS 'Set-up &
// enabling', 'Groundworks & foundations', 'Superstructure', 'Envelope',
// 'Internals & MEP', 'Externals & handover'; codes piling/concrete/excavation/
// drainage/steel/envelope). Client data never appears here.
import { scoreCase } from './evalset.ts';

const PILING = ['A7', 'A8'];
const SUPER = ['A14', 'A15', 'A16', 'A17'];
const ENVELOPE = ['A18', 'A19', 'A20'];
const CONCRETE_GW = ['A9', 'A10', 'A12', 'A13'];
const STL = ['A14', 'A15'];

export const MULTITURN_PENDING = 'multi-turn follow-up scope is resolved in the chat loop (state/agentChat.js lastDiagnoseId / history), not by the pure rule path';
export const SCOPE_INTERSECT_PENDING = 'code-within-WBS intersection is empty; the parser proposes a no-op edit on an empty scope instead of asking';
export const STRUCT_PENDING = 'per-child / bulk structural insert is on the struct path (parseStructural); resolveEditIntent returns nothing';

export interface RealworldEvalCase {
  family?: string;
  q?: string;
  turns?: string[];
  kind?: string;
  value?: number;
  ids?: string[];
  source?: string;
  pending?: string | boolean;
  [k: string]: unknown;
}

const fam = (family: string, cases: Array<Omit<RealworldEvalCase, 'family'>>): RealworldEvalCase[] => cases.map((c) => ({ family, ...c }));

export const REALWORLD_CASES: RealworldEvalCase[] = [
  // PlanLab sentence shapes (PRD §4): scope = code AND a WBS list, per-child insert with links, follow-up.
  ...fam('planlab', [
    { q: 'Add 50% to the duration of all #Piling activities in #A7 and #A8', kind: 'multiply_duration', value: 1.5, ids: PILING, source: 'PRD §5 probe 1 / PlanLab RePlan 0:07' },
    { q: 'Add 50% to the duration of all #Concrete activities in #Groundworks & foundations', kind: 'multiply_duration', value: 1.5, ids: CONCRETE_GW, source: 'PRD §4 code AND WBS' },
    { q: 'Add 50% to the duration of all #Drainage activities in #Groundworks & foundations', kind: 'multiply_duration', value: 1.5, ids: ['A6', 'A11'], source: 'PRD §4 code AND WBS' },
    { q: 'Reduce the duration of all #Steel activities in #Superstructure by 20%', kind: 'multiply_duration', value: 0.8, ids: STL, source: 'PRD §4 code AND WBS' },
    { q: 'Add 50% to the duration of all #Excavation activities in #Groundworks & foundations and #Set-up & enabling', kind: 'multiply_duration', value: 1.5, ids: ['A4', 'A5'], source: 'PRD §4 scope = code AND (WBS OR WBS)' },
    { q: 'Reduce the duration of all #Steel activities in #Superstructure by 15%', kind: 'multiply_duration', value: 0.85, ids: STL, source: 'PRD §4 code AND WBS' },
    { q: 'Add 50% to the duration of all #Concrete activities in #Superstructure', kind: 'multiply_duration', value: 1.5, ids: [], source: 'PRD §5 probe 3', pending: SCOPE_INTERSECT_PENDING },
    { q: 'Add 1 day to the duration of all #Excavation activities in #Set-up & enabling', kind: 'add_duration_days', value: 1, ids: [], source: 'PRD §4 empty intersection', pending: SCOPE_INTERSECT_PENDING },
    { q: 'Add an activity called Inspect equipment to each child of #Superstructure, 2 days, between #A14 and #A15', kind: 'add_structural', value: 2, ids: SUPER, source: 'PRD §4 / §5 probe 4 per-child insert', pending: STRUCT_PENDING },
    { q: 'Add a 2 day inspection after every #Piling activity', kind: 'add_structural', value: 2, ids: PILING, source: 'PRD §4 bulk insert', pending: STRUCT_PENDING },
  ]),
  // Number words (twenty percent, two days, half).
  ...fam('numwords', [
    { q: 'reduce #piling durations by twenty percent', kind: 'multiply_duration', value: 0.8, ids: PILING, source: 'PRD §5 probe 6', pending: 'number-word percent (twenty percent) is not parsed' },
    { q: 'reduce #A14 by fifty percent', kind: 'multiply_duration', value: 0.5, ids: ['A14'], pending: 'number-word percent (fifty percent) is not parsed' },
    { q: 'Increase the duration of #A3 by thirty percent', kind: 'multiply_duration', value: 1.3, ids: ['A3'], pending: 'number-word percent (thirty percent) is not parsed' },
    { q: 'Add half a week to #A23', kind: 'add_duration_days', value: 3.5, ids: ['A23'], pending: 'fractional week in words (half a week) is not parsed' },
    { q: 'Add two days to #A3', kind: 'add_duration_days', value: 2, ids: ['A3'] },
    { q: 'Halve the duration of #A27', kind: 'multiply_duration', value: 0.5, ids: ['A27'] },
    { q: 'Make #A27 half as long', kind: 'multiply_duration', value: 0.5, ids: ['A27'] },
    { q: 'extend #A18 by ten days', kind: 'add_duration_days', value: 10, ids: ['A18'] },
    { q: 'Delay #A21 by three days', kind: 'delay_start', value: 3, ids: ['A21'] },
    { q: 'Set the duration of #A20 to four days', kind: 'set_duration', value: 4, ids: ['A20'] },
    { q: 'Add five days to #A6', kind: 'add_duration_days', value: 5, ids: ['A6'] },
    { q: 'Make #A17 twice as long', kind: 'multiply_duration', value: 2, ids: ['A17'] },
    { q: 'Cut #A12 by one week', kind: 'add_duration_days', value: -7, ids: ['A12'] },
  ]),
  // Indonesian (the app ships EN + ID).
  ...fam('indonesian', [
    { q: 'Kurangi durasi semua aktivitas #Piling 20%', kind: 'multiply_duration', value: 0.8, ids: PILING, source: 'PRD §5 probe 5', pending: 'Indonesian code-scope (semua aktivitas #code) is not parsed' },
    { q: 'Tambah 50% ke semua aktivitas #Concrete', kind: 'multiply_duration', value: 1.5, ids: CONCRETE_GW, pending: 'Indonesian code-scope (semua aktivitas #code) is not parsed' },
    { q: 'Tambah 3 hari untuk #A3', kind: 'add_duration_days', value: 3, ids: ['A3'] },
    { q: 'Tambahkan 2 hari pada durasi #A13', kind: 'add_duration_days', value: 2, ids: ['A13'] },
    { q: 'Tunda #A18 5 hari', kind: 'delay_start', value: 5, ids: ['A18'] },
    { q: 'Perpanjang #A7 3 hari', kind: 'add_duration_days', value: 3, ids: ['A7'] },
    { q: 'Ubah durasi #A26 menjadi 4 hari', kind: 'set_duration', value: 4, ids: ['A26'] },
    { q: 'Potong 2 hari dari #A4', kind: 'add_duration_days', value: -2, ids: ['A4'] },
    { q: 'Gandakan durasi #A5', kind: 'multiply_duration', value: 2, ids: ['A5'] },
    { q: 'Kurangi durasi #A14 20%', kind: 'multiply_duration', value: 0.8, ids: ['A14'] },
    { q: 'Naikkan durasi #Envelope 20%', kind: 'multiply_duration', value: 1.2, ids: ENVELOPE },
    { q: 'Beri jeda 1 minggu sebelum #A29', kind: 'add_lag_before', value: 7, ids: ['A29'] },
    { q: 'Durasi #A20 jadi 4 hari', kind: 'set_duration', value: 4, ids: ['A20'] },
  ]),
  // Typos (misspelled verbs, units, names).
  ...fam('typo', [
    { q: 'add 50 % to duraton of all #Piling', kind: 'multiply_duration', value: 1.5, ids: PILING, source: 'PRD §5 probe 2' },
    { q: 'add 20% to duraton of all #Concrete', kind: 'multiply_duration', value: 1.2, ids: CONCRETE_GW },
    { q: 'Reduce the durashun of #A14 by 20%', kind: 'multiply_duration', value: 0.8, ids: ['A14'] },
    { q: 'Set the duration of #A20 to 4 dayz please', kind: 'set_duration', value: 4, ids: ['A20'] },
    { q: 'Pleas reduce #A16 by 2 days', kind: 'add_duration_days', value: -2, ids: ['A16'] },
    { q: 'Extnd #A7 by 3 days', kind: 'add_duration_days', value: 3, ids: ['A7'], pending: 'typoed verb (Extnd) is not matched' },
    { q: 'Dely #A18 by 5 days', kind: 'delay_start', value: 5, ids: ['A18'], pending: 'typoed verb (Dely) is not matched' },
    { q: 'Reduse the duration of #A14 by 20%', kind: 'multiply_duration', value: 0.8, ids: ['A14'], pending: 'typoed verb (Reduse) is not matched' },
    { q: 'Delay #A16 by 2 dasy', kind: 'add_duration_days', value: -2, ids: ['A16'], pending: 'typoed unit (dasy) is not matched' },
    { q: 'Delay #Superstrucure by 10 days', kind: 'delay_start', value: 10, ids: SUPER, pending: 'typoed WBS name (Superstrucure) yields an empty scope' },
  ]),
  // Shorthand units (2d, 3 wks, +10%).
  ...fam('shorthand', [
    { q: 'Add 2d to #A3', kind: 'add_duration_days', value: 2, ids: ['A3'] },
    { q: 'Extend #A2 by 3 wks', kind: 'add_duration_days', value: 21, ids: ['A2'] },
    { q: 'Set #A28 to 7d', kind: 'set_duration', value: 7, ids: ['A28'] },
    { q: 'Add 1wk to #A23', kind: 'add_duration_days', value: 7, ids: ['A23'] },
    { q: '+3d on #A6', kind: 'add_duration_days', value: 3, ids: ['A6'] },
    { q: '-2d on #A4', kind: 'add_duration_days', value: -2, ids: ['A4'] },
    { q: 'Extend #A7 by 2w', kind: 'add_duration_days', value: 14, ids: ['A7'] },
    { q: 'Add 48h to #A3', kind: 'add_duration_days', value: 6, ids: ['A3'], pending: 'hours shorthand (48h) is not parsed' },
    { q: '+10% on #A5 duration', kind: 'multiply_duration', value: 1.1, ids: ['A5'], pending: 'leading-plus percent shorthand (+10%) is not parsed' },
    { q: '#A12 +2d', kind: 'add_duration_days', value: 2, ids: ['A12'], pending: 'bare #activity with +Nd and no verb is not parsed' },
  ]),
  // Polite filler (could you please ...).
  ...fam('polite', [
    { q: 'Could you please reduce #A16 by 2 days', kind: 'add_duration_days', value: -2, ids: ['A16'] },
    { q: 'please make #A20 last 4 days', kind: 'set_duration', value: 4, ids: ['A20'] },
    { q: 'would you delay #A18 by 5 days', kind: 'delay_start', value: 5, ids: ['A18'] },
    { q: 'Can you add 3 days to #A7', kind: 'add_duration_days', value: 3, ids: ['A7'] },
    { q: 'I need you to set #A9 to 5 days', kind: 'set_duration', value: 5, ids: ['A9'] },
    { q: 'Please extend #A10 by 3 days', kind: 'add_duration_days', value: 3, ids: ['A10'] },
    { q: 'Can you double the duration of #A5', kind: 'multiply_duration', value: 2, ids: ['A5'] },
    { q: "I'd like you to set #A28 to 7 days", kind: 'set_duration', value: 7, ids: ['A28'] },
    { q: 'Please shorten #A16 by 2 days', kind: 'add_duration_days', value: -2, ids: ['A16'] },
    { q: 'Would you mind delaying #A19 by 2 days', kind: 'delay_start', value: 2, ids: ['A19'], pending: 'polite hedge followed by a gerund (Would you mind delaying) is not parsed' },
  ]),
  // Multi-turn: the follow-up refers to the last scope or result; expected edit is that of the last turn. All pending: no pure entry resolves prior-scope memory.
  ...fam('multiturn', [
    { turns: ['Add 50% to the duration of all #Piling activities', 'the same but reduce it by 10%'], kind: 'multiply_duration', value: 0.9, ids: PILING, source: 'PRD §5 follow-up', pending: MULTITURN_PENDING },
    { turns: ['Delay #Superstructure by 10 days', 'now make that delay 5 days instead'], kind: 'delay_start', value: 5, ids: SUPER, pending: MULTITURN_PENDING },
    { turns: ['Reduce the duration of #A14 by 20%', 'make it 2 days shorter as well'], kind: 'add_duration_days', value: -2, ids: ['A14'], pending: MULTITURN_PENDING },
    { turns: ['Extend #A7 by 3 days', 'do the same to #A8'], kind: 'add_duration_days', value: 3, ids: ['A8'], pending: MULTITURN_PENDING },
    { turns: ['Add 10% to the duration of all #Steel activities in #Superstructure', 'and apply that to the envelope too'], kind: 'multiply_duration', value: 1.1, ids: ENVELOPE, pending: MULTITURN_PENDING },
    { turns: ['Set the duration of #A20 to 4 days', 'scratch that, make it 6'], kind: 'set_duration', value: 6, ids: ['A20'], pending: MULTITURN_PENDING },
    { turns: ['Delay #A18 by 5 days', 'and #A19 as well'], kind: 'delay_start', value: 5, ids: ['A19'], pending: MULTITURN_PENDING },
    { turns: ['Reduce all #Piling by 20%', 'then add 2 days to those'], kind: 'add_duration_days', value: 2, ids: PILING, pending: MULTITURN_PENDING },
    { turns: ['Add 50% to the duration of all #Concrete activities in #Groundworks & foundations', 'those again by 10%'], kind: 'multiply_duration', value: 1.1, ids: CONCRETE_GW, pending: MULTITURN_PENDING },
    { turns: ['Double the duration of #A17', 'now reduce it back by half'], kind: 'multiply_duration', value: 0.5, ids: ['A17'], pending: MULTITURN_PENDING },
  ]),
];

export const FAMILIES: string[] = [...new Set(REALWORLD_CASES.map((c) => c.family || ''))];
export const caseQuestion = (c: RealworldEvalCase): string => c.q || (c.turns ? c.turns[c.turns.length - 1] : '');
export { scoreCase };
