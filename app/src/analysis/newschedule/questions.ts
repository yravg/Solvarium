// New schedule wizard (docs/requirements/new-schedule.prd.md NS-S2; docs/research/new-schedule-research.md section 3): the standard question set,
// pack defaults, validation and the answer state. Pure: no React, no DOM, no storage, no clock.
//
// Contract
//   QUESTIONS                       -> [{ id: 'Q1'.., key, required }]  in asking order (11)
//   defaultsFor(packId)             -> answers object (every key has a value) from the industry pack; unknown pack = neutral defaults
//   validateAnswer(key, value)      -> null | { code, field }   shape and range per question; nothing throws
//   startWizard(packId?)            -> { answers, given: { key: source }, cites: { key: text } }   source: 'user' | 'file' | 'pdf' | 'default'
//   setAnswer(st, key, value, source = 'user', cite = '') -> { state, error }   an invalid value leaves the state as it was
//   skipQuestion(st, key)           -> state; the pack default stays, source 'default'; a required question cannot be skipped (state as is)
//   fillFrom(st, partial, source, cites = {}) -> { state, rejected: [{ key, error }] }   a dropped file or PDF fills what it can;
//       it never overwrites an answer the user gave; the filled question counts as answered
//   nextKey(st)                     -> the first key not yet answered or skipped, else 'summary'
//   summaryRows(st)                 -> [{ id, key, value, source, cite }]   source 'default' marks "pack default"
// shortcut: hours per day is stored as an answer only (engine grid is days), upgrade when the project carries per-calendar hours.
import { packById } from '../../agent/industry/index.ts';

export type WizardQuestionKey =
  | 'identity' | 'scope' | 'dates' | 'week' | 'holidays' | 'units'
  | 'structure' | 'resources' | 'materials' | 'contract' | 'quality';

export type AnswerSource = 'user' | 'file' | 'pdf' | 'default';

export interface WizardQuestionSpec {
  id: string;
  key: WizardQuestionKey;
  required: boolean;
}

export interface ValidationError {
  code: string;
  field: string;
}

export interface WizardAnswers {
  identity: { code: string; name: string; pack: string };
  scope: { scope: string | null; km?: number };
  dates: { start: string; dataDate: string; target?: string };
  week: { workdays: number; hoursPerDay: number };
  holidays: { holidays: string[]; extra: Array<{ id: string; workdays: number }> };
  units: { currency: string; dateFormat: string };
  structure: { levels: number; prefix: string; step: number };
  resources: { resources: Array<{ name: string; cap: number; rate: number }> };
  materials: { materials: Array<{ name: string; unit: string; qty: number }> };
  contract: { milestones: Array<{ id: string; date: string | null }>; form: string | null };
  quality: { dcma: boolean; highFloat: number; baseline: boolean };
  [k: string]: unknown;
}

export interface WizardState {
  answers: WizardAnswers;
  given: Partial<Record<WizardQuestionKey, AnswerSource>>;
  cites: Partial<Record<WizardQuestionKey, string>>;
}

export interface SummaryRow {
  id: string;
  key: WizardQuestionKey;
  value: unknown;
  source: AnswerSource;
  cite: string;
}

export const QUESTIONS: WizardQuestionSpec[] = (
  [
    ['Q1', 'identity', true], ['Q2', 'scope', false], ['Q3', 'dates', true], ['Q4', 'week', true], ['Q5', 'holidays', false], ['Q6', 'units', false],
    ['Q7', 'structure', false], ['Q8', 'resources', false], ['Q9', 'materials', false], ['Q10', 'contract', false], ['Q11', 'quality', false],
  ] as Array<[string, WizardQuestionKey, boolean]>
).map(([id, key, required]) => ({ id, key, required }));

const KEYS: WizardQuestionKey[] = QUESTIONS.map((q) => q.key);
const REQUIRED = new Set<WizardQuestionKey>(QUESTIONS.filter((q) => q.required).map((q) => q.key));
const FORMATS = ['dd/mm/yyyy', 'mm/dd/yyyy', 'yyyy-mm-dd', 'dd-Mon-yy'];
const isIso = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const nonneg = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const bad = (field: string): ValidationError => ({ code: 'invalid', field });

const CHECK: Record<WizardQuestionKey, (v: unknown) => ValidationError | null> = {
  identity: (v) => (!obj(v) ? bad('value') : !/^[A-Za-z0-9._-]{1,20}$/.test(String(v.code ?? '')) ? bad('code') : !String(v.name ?? '').trim() ? bad('name') : v.pack && v.pack !== 'none' && !packById(v.pack) ? bad('pack') : null),
  scope: (v) => (!obj(v) || (v.scope != null && typeof v.scope !== 'string') ? bad('scope') : v.km != null && !(typeof v.km === 'number' && v.km > 0 && v.km <= 100000) ? bad('km') : null),
  dates: (v) => (!obj(v) || !isIso(v.start) ? bad('start') : !isIso(v.dataDate) || v.dataDate < v.start ? bad('dataDate') : v.target != null && (!isIso(v.target) || v.target < v.start) ? bad('target') : null),
  week: (v) => (!obj(v) || ![5, 6, 7].includes(v.workdays as number) ? bad('workdays') : !(typeof v.hoursPerDay === 'number' && v.hoursPerDay >= 1 && v.hoursPerDay <= 24) ? bad('hoursPerDay') : null),
  holidays: (v) => (!obj(v) || !Array.isArray(v.holidays) || !v.holidays.every(isIso) ? bad('holidays') : !Array.isArray(v.extra) || v.extra.length > 3 || !v.extra.every((c) => obj(c) && c.id && [5, 6, 7].includes(c.workdays as number)) || new Set(v.extra.map((c) => (c as Record<string, unknown>).id)).size !== v.extra.length ? bad('extra') : null),
  units: (v) => (!obj(v) || !/^.{1,4}$/.test(String(v.currency ?? '')) ? bad('currency') : !FORMATS.includes(String(v.dateFormat)) ? bad('dateFormat') : null),
  structure: (v) => (!obj(v) || !(Number.isInteger(v.levels) && (v.levels as number) >= 1 && (v.levels as number) <= 5) ? bad('levels') : !/^[A-Z0-9]{1,4}$/.test(String(v.prefix ?? '')) ? bad('prefix') : !(Number.isInteger(v.step) && (v.step as number) >= 1) ? bad('step') : null),
  resources: (v) => (!obj(v) || !Array.isArray(v.resources) ? bad('resources') : !v.resources.every((r) => obj(r) && String(r.name ?? '').trim() && Number.isInteger(r.cap) && (r.cap as number) >= 0 && nonneg(r.rate ?? 0)) || new Set(v.resources.map((r) => (r as Record<string, unknown>).name)).size !== v.resources.length ? bad('resources') : null),
  materials: (v) => (!obj(v) || !Array.isArray(v.materials) || !v.materials.every((m) => obj(m) && String(m.name ?? '').trim() && String(m.unit ?? '').length <= 8 && nonneg(m.qty ?? 0)) ? bad('materials') : null),
  contract: (v) => (!obj(v) || !Array.isArray(v.milestones) || !v.milestones.every((m) => obj(m) && m.id && (m.date == null || isIso(m.date))) || (v.form != null && typeof v.form !== 'string') ? bad('milestones') : null),
  quality: (v) => (!obj(v) || typeof v.dcma !== 'boolean' || typeof v.baseline !== 'boolean' ? bad('dcma') : !(Number.isInteger(v.highFloat) && (v.highFloat as number) >= 1 && (v.highFloat as number) <= 365) ? bad('highFloat') : null),
};

export const validateAnswer = (key: string, value: unknown): ValidationError | null =>
  (Object.prototype.hasOwnProperty.call(CHECK, key) ? CHECK[key as WizardQuestionKey](value) : { code: 'unknown_question', field: 'key' });

export function defaultsFor(packId?: string | null): WizardAnswers {
  const p = packById(packId) as {
    id: string;
    calendar?: { workdays?: number; hoursPerDay?: number };
    scopes?: Array<[string, ...unknown[]] | { id: string }>;
    resources?: Array<{ name: string }>;
    milestones?: string[];
    contracts?: string[];
    dcma?: { highFloatDays?: number };
  } | null;
  const cal = (p && p.calendar) || {};
  return {
    identity: { code: '', name: '', pack: p ? p.id : 'none' },
    scope: { scope: p && p.scopes && p.scopes[0] ? (Array.isArray(p.scopes[0]) ? p.scopes[0][0] : p.scopes[0].id) : null },
    dates: { start: '', dataDate: '' },
    week: { workdays: cal.workdays && [5, 6, 7].includes(cal.workdays) ? cal.workdays : 5, hoursPerDay: cal.hoursPerDay && cal.hoursPerDay >= 1 && cal.hoursPerDay <= 24 ? cal.hoursPerDay : 8 },
    holidays: { holidays: [], extra: [] },
    units: { currency: '$', dateFormat: 'dd/mm/yyyy' },
    structure: { levels: 3, prefix: 'A', step: 10 },
    resources: { resources: ((p && p.resources) || []).map((r) => ({ name: r.name, cap: 1, rate: 0 })) },
    materials: { materials: [] },
    contract: { milestones: ((p && p.milestones) || []).map((id) => ({ id, date: null })), form: (p && p.contracts && p.contracts[0]) || null },
    quality: { dcma: true, highFloat: (p && p.dcma && p.dcma.highFloatDays) || 44, baseline: true },
  };
}

export const startWizard = (packId?: string | null): WizardState => ({ answers: defaultsFor(packId), given: {}, cites: {} });

export function setAnswer(st: WizardState, key: WizardQuestionKey | string, value: unknown, source: AnswerSource = 'user', cite = ''): { state: WizardState; error: ValidationError | null } {
  const error = validateAnswer(key, value);
  if (error) return { state: st, error };
  const k = key as WizardQuestionKey;
  const answers: WizardAnswers = { ...st.answers, [k]: value };
  if (k === 'identity' && (value as WizardAnswers['identity']).pack !== st.answers.identity.pack) { // a new pack re-bases the defaults of questions not yet answered
    const d = defaultsFor((value as WizardAnswers['identity']).pack);
    for (const qk of KEYS) if (qk !== 'identity' && !st.given[qk]) (answers as unknown as Record<string, unknown>)[qk] = d[qk];
  }
  return { state: { answers, given: { ...st.given, [k]: source }, cites: cite ? { ...st.cites, [k]: cite } : st.cites }, error: null };
}

export const skipQuestion = (st: WizardState, key: WizardQuestionKey): WizardState =>
  (!KEYS.includes(key) || REQUIRED.has(key) ? st : { ...st, given: { ...st.given, [key]: st.given[key] || 'default' } });

export function fillFrom(
  st: WizardState,
  partial: Record<string, unknown> | null | undefined,
  source: AnswerSource,
  cites: Record<string, string> = {},
): { state: WizardState; rejected: Array<{ key: WizardQuestionKey; error: ValidationError }> } {
  const rejected: Array<{ key: WizardQuestionKey; error: ValidationError }> = [];
  let cur = st;
  for (const key of KEYS) {
    if (!partial || !(key in partial) || cur.given[key] === 'user') continue;
    const r = setAnswer(cur, key, partial[key], source, cites[key] || '');
    if (r.error) rejected.push({ key, error: r.error }); else cur = r.state;
  }
  return { state: cur, rejected };
}

export const nextKey = (st: WizardState): WizardQuestionKey | 'summary' => KEYS.find((k) => !st.given[k]) || 'summary';

export const summaryRows = (st: WizardState): SummaryRow[] =>
  QUESTIONS.map((q) => ({ id: q.id, key: q.key, value: st.answers[q.key], source: st.given[q.key] || 'default', cite: st.cites[q.key] || '' }));
