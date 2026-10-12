// Jev (System One) as the middle route of an edit request: the rules had no edit, so Jev classifies the paraphrase (which operation, which
// WBS phase, longer or shorter) in ONE call. The NUMBER always comes from the wording (Jev is weak at numbers), the answer is confidence-gated,
// and the result goes through normalizeArgs -> resolveEditIntent like a model's tool call: Jev can never edit, the planner still Accepts.
// null = fall through to the chat model / rules (rules already know it, no number, low confidence, none_of_these, an error).
import { resolveEditIntent } from './agent.js';
import { normalizeArgs } from './models.js';
import { choiceQ, noulQ } from './systemOne.js';

export const MIN_CONF = 0.7;
const NONE = 'none_of_these';
const MAX_PHASES = 40;
const OPS = {
  multiply_duration: 'make the activities longer or shorter by a percentage of their duration',
  add_duration_days: 'make the activities take a number of days longer or shorter',
  set_duration: 'set the activities to one fixed duration in days',
  delay_start: 'push the start of the activities later by a number of days',
};

/** The amount in the wording: { pct } for "20 percent", { days } for "3 days" / "2 weeks"; null when it names none. */
function amountOf(message) {
  const pct = /(\d+(?:\.\d+)?)\s*(?:%|percent|persen|pct)/i.exec(message);
  if (pct) return { pct: +pct[1] };
  const d = /(\d+(?:\.\d+)?)\s*(days?|d|hari|weeks?|wks?|minggu)\b/i.exec(message);
  return d ? { days: Math.round(+d[1] * (/^(w|m)/i.test(d[2]) ? 7 : 1)) } : null;
}

export async function jevEdit({ project, message, ask }) {
  try {
    if (resolveEditIntent(project, message, null, null, {}).kind !== 'unknown') return null; // the rules know it: no second opinion, no duplicate edit
    const amt = amountOf(message);
    const phases = [...new Set(project.activities.map(a => a.wbs).filter(Boolean))];
    if (!amt || !phases.length || phases.length > MAX_PHASES) return null;
    const opChoices = amt.pct != null ? ['multiply_duration'] : ['add_duration_days', 'set_duration', 'delay_start'];
    const scope = Object.fromEntries(phases.map(w => [w, 'WBS phase "' + w + '": ' + project.activities.filter(a => a.wbs === w).slice(0, 4).map(a => a.name).join(', ')]));
    const { answers, model } = await ask({ request: message }, {
      op: choiceQ('Which schedule change does `request` ask for?', { [NONE]: 'The request is a question, is unclear, or is none of the changes below', ...Object.fromEntries(opChoices.map(o => [o, OPS[o]])) }),
      scope: choiceQ('Which WBS phase does `request` name or clearly mean?', { [NONE]: 'No phase is named or clearly meant', ...scope }),
      shorter: noulQ('Does `request` ask for something to be shorter, faster, reduced or cut (rather than longer, later or added)?'),
    });
    const op = answers.op || {}, sc = answers.scope || {}, sh = answers.shorter && answers.shorter.noul;
    const dir = sh >= 0.65 ? -1 : sh <= 0.35 ? 1 : 0;
    if (!opChoices.includes(op.choice) || !phases.includes(sc.choice) || !dir) return null;
    const confidence = Math.min(op.confidence, sc.confidence);
    if (!(confidence >= MIN_CONF)) return null;
    let value;
    if (op.choice === 'multiply_duration') value = 1 + dir * amt.pct / 100; // a factor: coerceValue would read a small percent as one
    else if (op.choice === 'add_duration_days') value = dir * amt.days;
    else if (op.choice === 'set_duration' || dir > 0) value = amt.days; // delay_start only goes later
    else return null;
    if (op.choice === 'multiply_duration' && !(value > 0)) return null; // "shorter by 100 percent" is not an edit
    const toolArgs = { op: op.choice, value: +value.toFixed(4), wbs_ids: [sc.choice] };
    const norm = normalizeArgs(project, toolArgs, message);
    const r = resolveEditIntent(project, message, norm.filter, norm, {});
    return r.ok ? { r, toolArgs, confidence, model } : null;
  } catch { return null; } // offline, rejected key, rate limit: the next route answers
}
