// Jev (System One) as the middle route of an edit request: the rules had no edit, so Jev classifies the paraphrase (which operation, which
// WBS phase or, when the request means one or two activities, which activity; longer or shorter) in ONE call. The NUMBER always comes from the wording (Jev is weak at numbers), the answer is confidence-gated,
// and the result goes through normalizeArgs -> resolveEditIntent like a model's tool call: Jev can never edit, the planner still Accepts.
// null = fall through to the chat model / rules (rules already know it, no number, low confidence, none_of_these, an error).
import { resolveEditIntent } from './agent.js';
import { normalizeArgs } from './models.js';
import { choiceQ, noulQ } from './systemOne.ts';

export interface ParsedAmount {
  pct?: number;
  days?: number;
}

export interface JevEditInput {
  project: Record<string, any>;
  message: string;
  ask: (ctx: Record<string, unknown>, questions: Record<string, unknown>) => Promise<{ answers: Record<string, any>; model?: string }>;
}

export interface JevEditResult {
  r: Record<string, any>;
  toolArgs: Record<string, any>;
  confidence: number;
  model?: string;
}

export const MIN_CONF = 0.7;
const NONE = 'none_of_these';
const WHOLE = 'whole_phase';
const MAX_PHASES = 40, MAX_ACTS = 25;
const OPS: Record<string, string> = {
  multiply_duration: 'make the activities longer or shorter by a percentage of their duration',
  add_duration_days: 'make the work itself take a number of days longer or shorter (its start does not move)',
  set_duration: 'set the activities to one fixed duration in days',
  delay_start: 'push the start of the activities later by a number of days (a vessel or crew that arrives late, a start that slips)',
};

const WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
/** The amount in the wording: { pct } for "20 percent", { days } for "3 days" / "2 weeks" / "one week" / "1 more day"; null when it names none. */
export function amountOf(message: string): ParsedAmount | null {
  const pct = /(\d+(?:\.\d+)?)\s*(?:%|percent|persen|pct)/i.exec(message);
  if (pct) return { pct: +pct[1] };
  const d = /(\d+(?:\.\d+)?\s*|\b(?:a|an|one|two|three|four|five|six|seven|eight|nine|ten)\s+)(?:more\s+|extra\s+|additional\s+)?(days?|d|hari|weeks?|wks?|minggu)\b/i.exec(message);
  if (!d) return null;
  const w = d[1].trim().toLowerCase(), n = WORDS[w] ?? +w;
  return { days: Math.round(n * (/^(w|m)/i.test(d[2]) ? 7 : 1)) };
}

// Planner shorthand, spelled out so the model and the name overlap both see the full words.
const SHORT: Array<[RegExp, string]> = [[/\bhlv\b/gi, 'heavy lift vessel (HLV)'], [/\bdsv\b/gi, 'dive support vessel (DSV)'], [/\bwow\b/gi, 'waiting on weather (WOW, adds duration)'], [/\bdemob\b/gi, 'demobilise'], [/\bmob\b/gi, 'mobilise']];
export const expandShorthand = (m: unknown): string => SHORT.reduce((s, [re, t]) => s.replace(re, t), String(m));
const STOP = new Set('the and for with will that this from are was has have need needs take takes more less than days day week weeks late later longer shorter slip slips allow percent'.split(' '));
const stems = (s: unknown): string[] => (String(s).toLowerCase().match(/[a-z]{3,}/g) || []).filter(w => !STOP.has(w)).map(w => w.slice(0, 5));

/** Up to `max` activities whose name or WBS shares a word stem with the (shorthand-expanded) request, best overlap first. */
export function candidateActivities(project: Record<string, any>, message: string, max = MAX_ACTS): Record<string, any>[] {
  const want = new Set(stems(expandShorthand(message)));
  return (project.activities as Record<string, any>[])
    .map((a, i) => ({ a, i, n: [...new Set(stems(a.name + ' ' + (a.wbs || '')))].filter(w => want.has(w)).length }))
    .filter(x => x.n).sort((x, y) => y.n - x.n || x.i - y.i).slice(0, max).map(x => x.a);
}

export async function jevEdit({ project, message, ask }: JevEditInput): Promise<JevEditResult | null> {
  try {
    if (resolveEditIntent(project, message, null, null, {}).kind !== 'unknown') return null; // the rules know it: no second opinion, no duplicate edit
    const amt = amountOf(message);
    const phases: string[] = [...new Set((project.activities as Record<string, any>[]).map(a => a.wbs).filter(Boolean))];
    if (!amt || !phases.length || phases.length > MAX_PHASES) return null;
    const opChoices = amt.pct != null ? ['multiply_duration'] : ['add_duration_days', 'set_duration', 'delay_start'];
    const scope = Object.fromEntries(phases.map(w => [w, 'WBS phase "' + w + '": ' + (project.activities as Record<string, any>[]).filter(a => a.wbs === w).slice(0, 4).map(a => a.name).join(', ')]));
    const cands = candidateActivities(project, message);
    const actQ = cands.length ? choiceQ('Does `request` mean ONE of these activities, or a whole phase?', {
      [NONE]: 'No single activity below is clearly meant',
      [WHOLE]: 'The request names a phase or a group of work (trades, crews, a whole area): all of its activities are meant, not one activity',
      ...Object.fromEntries(cands.map(a => [a.id, a.name + ' (' + a.wbs + ')'])),
    }) : null;
    const { answers, model } = await ask({ request: message, plain_words: expandShorthand(message) }, {
      op: choiceQ('Which schedule change does `request` ask for?', { [NONE]: 'The request is a question, is unclear, or is none of the changes below', ...Object.fromEntries(opChoices.map(o => [o, OPS[o]])) }),
      scope: choiceQ('Which WBS phase does `request` name or clearly mean?', { [NONE]: 'No phase is named or clearly meant', ...scope }),
      ...(actQ ? { act: actQ } : {}),
      shorter: noulQ('Does `request` ask for something to be shorter, faster, reduced or cut (rather than longer, later or added)?'),
    });
    const op = answers.op || {}, sc = answers.scope || {}, sh = answers.shorter && answers.shorter.noul;
    const dir = sh >= 0.65 ? -1 : sh <= 0.35 ? 1 : 0;
    const ac = answers.act || {};
    const whole = ac.choice === WHOLE && ac.confidence >= MIN_CONF;
    const one = cands.some(a => a.id === ac.choice) && ac.confidence >= MIN_CONF; // a single activity beats the phase route
    if (answers.act && !one && !whole) return null; // activities overlap the wording and Jev is not sure it means the whole phase: a phase edit would over-reach
    if (!opChoices.includes(op.choice) || !(one || phases.includes(sc.choice)) || !(dir || (op.choice === 'delay_start' || op.choice === 'set_duration'))) return null; // direction only matters for longer / shorter
    const confidence = Math.min(op.confidence, one ? ac.confidence : sc.confidence);
    if (!(confidence >= MIN_CONF)) return null;
    let value: number;
    if (op.choice === 'multiply_duration') value = 1 + dir * amt.pct! / 100; // a factor: coerceValue would read a small percent as one
    else if (op.choice === 'add_duration_days') value = dir * amt.days!;
    else if (op.choice === 'set_duration' || dir >= 0) value = amt.days!; // delay_start only goes later
    else return null;
    if (op.choice === 'multiply_duration' && !(value > 0)) return null; // "shorter by 100 percent" is not an edit
    const toolArgs = { op: op.choice, value: +value.toFixed(4), ...(one ? { activity_ids: [ac.choice] } : { wbs_ids: [sc.choice] }) };
    const norm = normalizeArgs(project, toolArgs, message);
    const r = resolveEditIntent(project, message, norm.filter, norm, {});
    return r.ok ? { r, toolArgs, confidence, model } : null;
  } catch { return null; } // offline, rejected key, rate limit: the next route answers
}
