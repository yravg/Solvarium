// New schedule wizard, agent door (docs/requirements/new-schedule.prd.md NS-S9): a chat sentence such as "new schedule for a 12 km pipeline
// starting 5 Jan 2027" opens the wizard prefilled. Pure and rules only: no model, no DOM, no clock. The sentence never edits a schedule; it
// only fills wizard answers, each through questions.js setAnswer (validated, cited), and nothing is written until the planner accepts.
//
// Contract
//   newScheduleIntent(msg)        -> null | { pack, start, km, quote }   null unless the sentence asks for a new schedule ("new schedule for/of/from/with", "jadwal baru untuk/dari"
//                                    or just "new schedule"); pack = detectIndustry(msg) or null; start = ISO date or null; km = number or null
//   prefillWizard(intent)         -> questions.js state: pack defaults, dates and scope answered with source 'user' and a cite quoting the sentence;
//                                    identity (name, code) stays open: the wizard asks it first
// shortcut: dates are day-month-year in words or ISO (no 5/1/2027, ambiguous); km is recorded in the scope answer, the template is not resized by it yet.
import { detectIndustry, packById } from '../../agent/industry/index.ts';
import { startWizard, setAnswer } from './questions.ts';

const ASKS = /\bnew\s+(?:schedule|programme)\s+(?:of|for|from|with)\b|\bjadwal\s+baru\s+(?:untuk|dari|dengan)\b|^\s*(?:new\s+schedule|jadwal\s+baru)\s*[.!]?\s*$/i;
const WIZARD_ASK = /^\s*(?:open\s+(?:the\s+)?new\s+(?:schedule|programme)\s+wizard|buka\s+wizard\s+jadwal\s+baru)\b/i;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may|mei', 'jun', 'jul', 'aug|agu', 'sep', 'oct|okt', 'nov', 'dec|des'];
const monthNo = (w: any = undefined) => MONTHS.findIndex((m: any = undefined) => new RegExp('^(?:' + m + ')', 'i').test(w)) + 1;
const MON = '(jan\\w*|feb\\w*|mar\\w*|apr\\w*|may|mei|jun\\w*|jul\\w*|aug\\w*|agu\\w*|sep\\w*|oct\\w*|okt\\w*|nov\\w*|dec\\w*|des\\w*)';
const DATE = new RegExp('\\b(\\d{4})-(\\d{2})-(\\d{2})\\b|\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+' + MON + '\\.?,?\\s+(\\d{4})\\b|\\b' + MON + '\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b', 'i');

function iso(y: any = undefined, m: any = undefined, d: any = undefined) {
  const s = String(y).padStart(4, '0') + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  return m >= 1 && m <= 12 && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s ? s : null;
}
function startOf(msg: any = undefined) {
  const m = DATE.exec(msg);
  if (!m) return null;
  return m[1] ? iso(+m[1], +m[2], +m[3]) : m[4] ? iso(+m[6], monthNo(m[5]), +m[4]) : iso(+m[9], monthNo(m[7]), +m[8]);
}

export function newScheduleIntent(msg: any = undefined): any {
  const s = String(msg ?? '');
  const wizard = WIZARD_ASK.test(s);
  if (!wizard && !ASKS.test(s)) return null;
  const km = /(\d+(?:[.,]\d+)?)\s*(?:km|kilomet\w*)\b/i.exec(s);
  return { pack: detectIndustry(s), start: startOf(s), km: km ? Number(km[1].replace(',', '.')) : null, quote: s.replace(/\s+/g, ' ').trim().slice(0, 160), ...(wizard ? { wizard } : {}) };
}

export function prefillWizard(intent: any = undefined): any {
  let st = startWizard(intent && intent.pack);
  if (!intent) return st;
  const cite = 'chat: "' + intent.quote + '"';
  if (intent.start) st = setAnswer(st, 'dates', { start: intent.start, dataDate: intent.start }, 'user', cite).state;
  const p = packById(intent.pack), first = p && p.scopes && p.scopes[0] ? (Array.isArray(p.scopes[0]) ? p.scopes[0][0] : p.scopes[0].id) : null;
  if (intent.km > 0) st = setAnswer(st, 'scope', { scope: first, ...(intent.km > 0 ? { km: intent.km } : {}) }, 'user', cite).state; // an invalid km leaves the scope as the pack default
  return st;
}

// The chat reply when the wizard opens prefilled (NS-09): what was read, nothing written until Accept.
export const prefillReply = (w: any = undefined) => ({ role: 'agent', text: 'I opened **New schedule** with what I read: ' + ([w.pack && 'pack ' + w.pack, w.start && 'start ' + w.start, w.km && w.km + ' km'].filter(Boolean).join(', ') || 'nothing yet') + '. Answer what is left, check the review, and nothing is written until you accept.', chips: [], mode: 'rules' });
