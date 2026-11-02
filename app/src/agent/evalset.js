// Accuracy benchmark for the scheduling agent, on the built-in construction
// project (E.buildConstruction, "Riverside Depot"). Each case is a request a
// planner might type and the one edit it must turn into: operation, value
// and the exact activities touched. test:agent holds the rule parser to
// 100 %; the Models tab runs the same cases through the connected model.
import { resolveEditIntent } from './agent.js';

const PILING = ['A7', 'A8'];
const SUPER = ['A14', 'A15', 'A16', 'A17'];
const ENVELOPE = ['A18', 'A19', 'A20'];

export const EVAL_CASES = [
  // canonical wording (PlanLab templates)
  { q: 'Add 50% to the duration of all #Piling activities', kind: 'multiply_duration', value: 1.5, ids: PILING },
  { q: 'Add 3 days lag after every #Piling activity', kind: 'add_lag_after', value: 3, ids: PILING },
  { q: 'Delay #Superstructure by 10 days', kind: 'delay_start', value: 10, ids: SUPER },
  { q: 'Reduce the duration of #A14 by 20%', kind: 'multiply_duration', value: 0.8, ids: ['A14'] },
  { q: 'Set the duration of #A20 to 4 days', kind: 'set_duration', value: 4, ids: ['A20'] },
  { q: 'Add 2 days to the duration of #A3', kind: 'add_duration_days', value: 2, ids: ['A3'] },
  { q: 'Double the duration of #A5', kind: 'multiply_duration', value: 2, ids: ['A5'] },
  { q: 'Halve the duration of #A27', kind: 'multiply_duration', value: 0.5, ids: ['A27'] },
  { q: 'Increase the duration of #MEP by 10%', kind: 'multiply_duration', value: 1.1, ids: ['A21', 'A22', 'A25', 'A29'] },
  { q: '#"Steel frame A" needs 3 Steel crew', kind: 'set_resource', value: 3, ids: ['A14'] },
  // everyday paraphrases
  { q: 'Extend #A7 by 3 days', kind: 'add_duration_days', value: 3, ids: ['A7'] },
  { q: 'Make #A12 take 2 days longer', kind: 'add_duration_days', value: 2, ids: ['A12'] },
  { q: 'Shorten #A16 by 2 days', kind: 'add_duration_days', value: -2, ids: ['A16'] },
  { q: 'Crash #A24 by 1 day', kind: 'add_duration_days', value: -1, ids: ['A24'] },
  { q: 'Push #A18 back by 5 days', kind: 'delay_start', value: 5, ids: ['A18'] },
  { q: 'Postpone #Envelope by 4 days', kind: 'delay_start', value: 4, ids: ENVELOPE },
  { q: 'Slip #A21 by 3 days', kind: 'delay_start', value: 3, ids: ['A21'] },
  { q: '#A9 should take 5 days', kind: 'set_duration', value: 5, ids: ['A9'] },
  { q: 'Change #A26 to 4 days', kind: 'set_duration', value: 4, ids: ['A26'] },
  { q: 'Make the steel frames 10% faster', kind: 'multiply_duration', value: 0.9, ids: ['A14', 'A15'] },
  { q: 'Piling will be 25% slower', kind: 'multiply_duration', value: 1.25, ids: PILING },
  { q: 'Extend #Envelope by 20%', kind: 'multiply_duration', value: 1.2, ids: ENVELOPE },
  { q: 'Make #A17 twice as long', kind: 'multiply_duration', value: 2, ids: ['A17'] },
  { q: 'Put a 2 day gap after #A11', kind: 'add_lag_after', value: 2, ids: ['A11'] },
  { q: 'Add a 1 week buffer before #A29', kind: 'add_lag_before', value: 7, ids: ['A29'] },
  { q: 'Lengthen #A2 by 1 week', kind: 'add_duration_days', value: 7, ids: ['A2'] },
  { q: 'Give #A6 3 more days', kind: 'add_duration_days', value: 3, ids: ['A6'] },
  { q: '#A10 needs 2 extra days', kind: 'add_duration_days', value: 2, ids: ['A10'] },
  { q: 'Cut 2 days off #A4', kind: 'add_duration_days', value: -2, ids: ['A4'] },
  { q: 'Reduce #Piling by 1 day', kind: 'add_duration_days', value: -1, ids: PILING },
  { q: 'Speed up #A25 by 15%', kind: 'multiply_duration', value: 0.85, ids: ['A25'] },
  { q: 'Excavation will take 30% longer', kind: 'multiply_duration', value: 1.3, ids: ['A4', 'A5'] },
  { q: 'Hold #A19 for 2 days', kind: 'delay_start', value: 2, ids: ['A19'] },
  { q: 'Make #A28 last 7 days', kind: 'set_duration', value: 7, ids: ['A28'] },
  { q: 'Change the duration of #A3 to 4', kind: 'set_duration', value: 4, ids: ['A3'] },
  { q: 'Add 2 days to #A13', kind: 'add_duration_days', value: 2, ids: ['A13'] },
  { q: 'Add 1 week to #A23', kind: 'add_duration_days', value: 7, ids: ['A23'] },
];

// HUB-021 / HUB-022: feature questions. The rule path (no model) must answer each from the feature catalogue (agent/catalogue.js) with an
// Open chip for `feature`, and propose no edit; test:agent asks every one through the chat. Data only, so this file stays light.
export const CATALOGUE_CASES = [
  { q: 'Where do I set public holidays?', feature: 'F03' },
  { q: 'Where do I set calendars?', feature: 'F03' },
  { q: 'How do I run a Monte Carlo risk analysis?', feature: 'F66' },
  { q: 'Which screen shows earned value?', feature: 'F46' },
  { q: 'What is SolvaHealth?', feature: 'F85' },
  { q: 'Open the knowledge base', feature: 'F87' },
  { q: 'How do I change the theme?', feature: 'F56' },
  { q: 'Di mana saya mengatur hari libur?', feature: 'F03' },
];

const near = (a, b) => Math.abs(Number(a) - Number(b)) < 1e-6;

/** got = { kind, value, ids } (or null when nothing was proposed). */
export function scoreCase(c, got) {
  if (!got || !got.kind || got.kind === 'unknown') return { pass: false, why: 'no edit proposed' };
  if (got.kind !== c.kind) return { pass: false, why: `operation ${got.kind}, want ${c.kind}` };
  if (!near(got.value, c.value)) return { pass: false, why: `value ${got.value}, want ${c.value}` };
  const a = [...new Set(got.ids || [])].sort().join(','), b = [...c.ids].sort().join(',');
  if (a !== b) return { pass: false, why: `scope ${a || '∅'}, want ${b}` };
  return { pass: true, why: '' };
}

/** Rule parser answer for one request, in scoreCase's shape. */
export function rulesAnswer(project, q) {
  const r = resolveEditIntent(project, q);
  return r.kind === 'unknown' ? null : { kind: r.kind, value: r.value, ids: [...new Set((r.proposal ? r.proposal.edits : []).map(e => e.activityId))] };
}

/** solve(q) → { kind, value, ids } | null, sync or async. */
export async function runEval(solve, cases = EVAL_CASES) {
  const rows = [];
  for (const c of cases) {
    let got = null, err = '';
    try { got = await solve(c.q); } catch (e) { err = e.message; }
    const s = err ? { pass: false, why: err } : scoreCase(c, got);
    rows.push({ q: c.q, ...s, got });
  }
  const pass = rows.filter(r => r.pass).length;
  return { pass, total: rows.length, pct: Math.round((100 * pass) / rows.length), rows };
}
