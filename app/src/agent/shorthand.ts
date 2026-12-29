// P5 (docs/roadmap/skedy-principal-planner.md, G2 / G3): planner shorthand and head-word scope for the rule parser.
// Pure data + two small functions. resolveEditIntent runs `expandShorthand` on the message before it parses
// intent and scope; `phraseScope` ranks activities by ALL the words of the subject phrase.

import { wasmExpandShorthand } from '../engine/agentWasmBridge.ts';

export type ShorthandReplacement = string | ((match: string, ...groups: string[]) => string);
export type ShorthandRule = readonly [pattern: RegExp, replacement: ShorthandReplacement];

export interface ShorthandActivityLike {
  name: string;
  [key: string]: unknown;
}

export interface ShorthandProjectLike<A extends ShorthandActivityLike = ShorthandActivityLike> {
  activities: ReadonlyArray<A>;
}

const WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const NUM = new RegExp(String.raw`\b(${Object.keys(WORDS).join('|')})\s+(?=(?:day|days|week|weeks)\b)`, 'gi');
const VESSEL = String.raw`[a-z-]+(?:\s+[a-z-]+){0,3}?\s+(?:vessel|barge|tug|rig)`;
// an ID such as HLV-10 is never shorthand: each short word below ends with a lookahead for - or a digit
const NOT_MENTION = String.raw`(?<![#\w])`;

// Ordered rewrites [pattern, replacement]; a function replacement gets the regex groups.
// shortcut: the vessel words (vessel / barge / tug / rig) decide that "X arrives late" is a mobilisation; other
// subjects stay unparsed rather than guess. Upgrade by adding subject words here.
export const SHORTHAND: ReadonlyArray<ShorthandRule> = [
  [new RegExp(NOT_MENTION + String.raw`hlv\b(?![-\d])`, 'gi'), 'heavy lift vessel'],
  [new RegExp(NOT_MENTION + String.raw`dsv\b(?![-\d])`, 'gi'), 'dive support vessel'],
  [new RegExp(NOT_MENTION + String.raw`wow\b(?![-\d])`, 'gi'), 'waiting on weather'],
  [new RegExp(NOT_MENTION + String.raw`demob\b(?![-\d])`, 'gi'), 'demobilise'],
  [new RegExp(NOT_MENTION + String.raw`mob\b(?![-\d])`, 'gi'), 'mobilise'],
  [/\bpipelay\b(?!\s+barge)/gi, 'pipeline lay'],
  // "<vessel> mobilise" -> "mobilise <vessel>" (the activity name order)
  [new RegExp(String.raw`\b(${VESSEL})\s+(mobilise|demobilise)\b`, 'gi'), (_, v, w) => `${w} ${v}`],
  // "Allow 2 days waiting on weather on the topside lift" -> a duration allowance
  [/\b(?:allow|add|include|carry)\s+(\d+(?:\.\d+)?)\s*(days?|weeks?)\s+(?:of\s+)?(?:waiting on weather|standby)\s+(?:on|for|to)\s+(?:the\s+)?(.+?)\s*[.!]?$/i, (_, n, u, x) => `add ${n} ${u} to the duration of ${x}`],
  // "The heavy lift vessel arrives 1 week late" -> the mobilisation starts late
  [new RegExp(String.raw`^\s*(?:the\s+)?(${VESSEL})\s+(?:arrives?|is|will be|will arrive)\s+(\d+(?:\.\d+)?)\s*(days?|weeks?)\s+late\b.*$`, 'i'), (_, v, n, u) => `delay mobilise ${v} by ${n} ${u}`],
  // "<subject> slips N weeks": a mobilisation starts later; any other work takes N longer
  [/^\s*(?:the\s+)?(.+?)\s+slips?\s+(?:by\s+)?(\d+(?:\.\d+)?)\s*(days?|weeks?)\s*[.!]?$/i,
    (_, x, n, u) => /^(?:de)?mobilise\b/i.test(x) ? `delay ${x} by ${n} ${u}` : `add ${n} ${u} to the duration of ${x}`],
];

/** The message with word numbers as digits and planner shorthand spelled out ("HLV mob slips ten days" -> "delay mobilise heavy lift vessel by 10 days"). */
export function expandShorthand(message: unknown): string {
  const w = wasmExpandShorthand(String(message == null ? '' : message));
  if (w !== null) return w;
  let s = String(message == null ? '' : message).replace(NUM, (_, w: string) => WORDS[w.toLowerCase()] + ' ');
  for (const [re, to] of SHORTHAND) {
    s = typeof to === 'string' ? s.replace(re, to) : s.replace(re, to);
  }
  return s;
}

// Rows that only a request naming them may hit (a mobilisation is not "the pile work").
const SUPPORT = /\b(?:de)?mobilis|\btransit\b|\bload-?out\b|\bfabricat/i;
const SUPPORT_ASKED = /\b(?:de)?mob(?:ilis\w*)?\b|\btransit\b|\bload-?out\b|\bfabricat/i;
const STOP = new Set('the and for with will that this from are was has have need needs take takes more less than days day week weeks late later longer shorter slower faster slip slips allow percent when does start starts finish finishes what which how show tell list make makes let have get put move shift push bring change set add duration reduce increase extend delay every each all any activity activities by to of on in at'.split(' '));
const stem = (w: string): string => { const x = w.replace(/s$/, ''); return x.length > 7 ? x.slice(0, 7) : x; };

/**
 * Activities whose name holds EVERY word (stemmed) of the first run of two or more content words in the
 * request ("pile installation" -> "Pile installation and grouting", not every "pile" row). Support rows
 * (mobilise, transit, load-out, fabricate) count only when the request names them. [] when the request has no such run;
 * null when it has one and no activity holds all its words (the caller must not fall back to the modifier alone: "pile installation" is not every "pile cap").
 * shortcut: word-stem prefix of 7 letters, no synonyms beyond SHORTHAND; add a SHORTHAND row for a new term.
 */
export function phraseScope<A extends ShorthandActivityLike>(project: ShorthandProjectLike<A>, message: unknown): A[] | null {
  const text = String(message).replace(/#\S+/g, ' ');
  const asked = SUPPORT_ASKED.test(text);
  const names = project.activities.map(a => a.name.toLowerCase()).join(' | '); // a word no activity name holds is a verb or noise, it ends the phrase
  const runs: string[][] = [];
  let run: string[] = [];
  for (const w of text.toLowerCase().split(/[^a-z-]+|\d+/)) {
    if (w.length >= 3 && !STOP.has(w)) run.push(w);
    else { if (run.length > 1) runs.push(run); run = []; }
  }
  if (run.length > 1) runs.push(run);
  // a multi-word subject with a word no activity name holds ("pile" on a plant, "HLV" on a turnaround) names something the project lacks
  if (runs.some(r => r.some(w => !names.includes(stem(w))))) return null;
  for (const words of runs) {
    const stems = words.map(stem);
    const hits = project.activities.filter(a => { const n = a.name.toLowerCase(); return stems.every(s => n.includes(s)) && (asked || !SUPPORT.test(a.name)); });
    const exact = hits.filter(a => a.name.toLowerCase().includes(words.join(' '))); // the words in order beat the words anywhere
    if (hits.length) return exact.length ? exact : hits;
  }
  return runs.length ? null : [];
}
