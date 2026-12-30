// New schedule wizard (PRD NS-S4, owner decision 2026-11-08: PDF scope document, text only): text of a PDF -> partial answers, each value with its source.
// Pure: no React, no DOM, no engine. The caller runs io/pdfText.js pdfToText and hands the text in ("[page N] ..." blocks).
//
// Contract
//   pdfToAnswers(text, { name, pack = 'none' }) -> { ok, status: 'ok' | 'unreadable', partial, cites, items, found, warnings }
//     items   [{ key, kind, value, cite: { page, quote } }]   every value found, with the sentence it came from
//     partial answers keyed like questions.js (dates, resources, contract); cites { key: 'page 3: "quote"' } for fillFrom
//     found   { phases: [{ value, cite }], exclusions: [{ value, cite }] }   shown to the planner, not answers
//     Never invents: no date, count or name that is not in the text. Empty text -> status 'unreadable' (no OCR).
// shortcut: rules scan for English text and numeric dd/mm/yyyy, yyyy-mm-dd, "12 March 2027", "March 12, 2027"; upgrade to the model reader when a rule misses.
import { validateAnswer } from './questions.ts';

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const NUM: Record<string, any> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const MON = '(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const DATE_RE = new RegExp('\\b(\\d{4})-(\\d{2})-(\\d{2})\\b|\\b(\\d{1,2})[/.](\\d{1,2})[/.](\\d{4})\\b|\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+' + MON + '\\.?,?\\s+(\\d{4})\\b|\\b' + MON + '\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b', 'gi');
const iso = (y: any = undefined, m: any = undefined, d: any = undefined) => {
  const s = String(y).padStart(4, '0') + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  return m >= 1 && m <= 12 && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s ? s : null;
};
const monthNo = (w: any = undefined) => MONTHS.findIndex((m: any = undefined) => m.startsWith(w.toLowerCase().slice(0, 3))) + 1;

function datesIn(sentence: any = undefined) {
  const out: any[] = [];
  for (const m of sentence.matchAll(DATE_RE)) {
    const v = m[1] ? iso(+m[1], +m[2], +m[3]) : m[4] ? iso(+m[6], +m[5], +m[4]) : m[7] ? iso(+m[9], monthNo(m[8]), +m[7]) : iso(+m[12], monthNo(m[10]), +m[11]);
    if (v) out.push({ date: v, at: m.index, len: m[0].length });
  }
  return out;
}

const RULES: Record<string, any> = { start: /\b(commenc\w*|start of (?:works?|construction)|notice to proceed|mobili[sz]ation|effective date)\b/i, end: /\b(complet\w*|handover|taking[- ]over|ready for (?:service|start-?up)|final acceptance)\b/i, mile: /\b(milestone|key date)\b/i };
const CREW = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+((?:[A-Za-z]+\s+){0,2}?)(crews?|vessels?|barges?|cranes?|excavators?|spreads?|rigs?|gangs?)\b/gi;
const PHASE = /\b(Phase|Stage|Package|Section)\s+([A-Z0-9]{1,3})\b[:\s-]*([^.;]{3,60})/g;
const EXCL = /\b(excluded?|exclusions?|not included|by others|out of scope|excluding)\b/i;
const cap1 = (s: any = undefined) => s.charAt(0).toUpperCase() + s.slice(1);

export function pdfToAnswers(text: any = undefined, opts: any = {}) {
  const t = String(text ?? '');
  const res: any = { ok: false, status: 'unreadable', partial: {} as Record<string, any>, cites: {} as Record<string, any>, items: [] as any[], found: { phases: [] as any[], exclusions: [] as any[] }, warnings: [] as any[] };
  if (!t.trim()) { res.warnings.push({ kind: 'unreadable' }); return res; }
  const sentences: any[] = [];
  for (const block of t.split(/\n?\[page (\d+)\]\s*/).slice(1).reduce((a: any = undefined, x: any = undefined, i: any = undefined, all: any = undefined) => (i % 2 ? a : [...a, [+x, all[i + 1]]]), [])) {
    for (const s of block[1].split(/(?<=[.!?;])\s+(?=[A-Z0-9(])/)) if (s.trim()) sentences.push({ page: block[0], s: s.trim() });
  }
  if (!sentences.length) for (const s of t.split(/(?<=[.!?;])\s+(?=[A-Z0-9(])/)) if (s.trim()) sentences.push({ page: 1, s: s.trim() });
  const cite = (x: any = undefined) => ({ page: x.page, quote: x.s.length > 160 ? x.s.slice(0, 157) + '...' : x.s });
  const txt = (c: any = undefined) => 'page ' + c.page + ': "' + c.quote + '"';
  const add = (key: any = undefined, kind: any = undefined, value: any = undefined, x: any = undefined) => res.items.push({ key, kind, value, cite: cite(x) });

  let start = null, end = null;
  const miles: any[] = [], crews = new Map();
  for (const x of sentences) {
    const ds = datesIn(x.s);
    if (ds.length) {
      if (RULES.mile.test(x.s)) {
        for (const d of ds) {
          const label = x.s.slice(0, d.at).replace(/[\s:,\-(]*(?:on|by|at|is|shall be|no later than)?[\s:,\-(]*$/i, '').replace(/^.*?\b(?:milestone|key date)s?\b[\s:,-]*/i, '').trim().slice(-40);
          miles.push({ id: label || 'Milestone ' + (miles.length + 1), date: d.date, x });
        }
      } else if (RULES.start.test(x.s) && !start) start = { date: ds[0].date, x };
      else if (RULES.end.test(x.s)) end = { date: ds[ds.length - 1].date, x }; // the last completion date wins (a later clause is the contract date)
    }
    for (const m of x.s.matchAll(CREW)) {
      const n = NUM[m[1].toLowerCase()] || +m[1];
      if (!(n >= 1 && n <= 99)) continue;
      const noun = m[3].toLowerCase().replace(/s$/, ''), name = cap1((m[2].trim() + ' ' + noun).trim());
      if (!crews.has(name)) crews.set(name, { cap: n, x });
    }
    for (const m of x.s.matchAll(PHASE)) res.found.phases.push({ value: m[1] + ' ' + m[2] + ': ' + m[3].trim(), cite: cite(x) });
    if (EXCL.test(x.s)) res.found.exclusions.push({ value: x.s.length > 120 ? x.s.slice(0, 117) + '...' : x.s, cite: cite(x) });
  }
  if (start) {
    add('dates', 'start', start.date, start.x);
    res.partial.dates = { start: start.date, dataDate: start.date }; res.cites.dates = txt(cite(start.x));
    if (end && end.date >= start.date) { add('dates', 'target', end.date, end.x); res.partial.dates.target = end.date; }
  } else if (end) res.warnings.push({ kind: 'no_start', value: end.date });
  if (miles.length) {
    res.partial.contract = { milestones: miles.map((m: any = undefined) => ({ id: m.id, date: m.date })), form: null };
    miles.forEach((m: any = undefined) => add('contract', 'milestone', m.date, m.x)); res.cites.contract = txt(cite(miles[0].x));
  }
  if (crews.size) {
    res.partial.resources = { resources: [...crews].map(([name, c]: any = undefined) => ({ name, cap: c.cap, rate: 0 })) };
    for (const [name, c] of crews) add('resources', 'crew', name + ' x' + c.cap, c.x);
    res.cites.resources = txt(cite([...crews.values()][0].x));
  }
  for (const k of Object.keys(res.partial)) if (validateAnswer(k, res.partial[k])) { res.warnings.push({ kind: 'bad_answer', value: k }); delete res.partial[k]; delete res.cites[k]; }
  res.ok = true; res.status = 'ok';
  return res;
}
