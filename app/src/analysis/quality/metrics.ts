// F08/F09 metric library + schemes. A metric is data (JSON), not code: a filter expression over activities or
// links, a denominator expression, bands, direction and weight. Four metrics need a CPM re-run or a scalar and
// use a named `special` instead of a filter. Adding a metric = adding a row here or importing a JSON profile.
import { criticalPathTest, minuteCriticalPathTest, cpli, strictCpli } from './schedule.ts';
import { DEFAULT_THRESHOLDS, cpliMissing } from './dcma14.ts';
import { runGuards } from './integrity.ts';
import { wdBetween, advanceWork } from '../../engine/engine.js';
import { activityBac } from '../gantt/progress.ts';
import { requireAnalysisWasm, wasmQualityMetricsComposite, wasmQualityMetricsAliceChain } from '../../engine/analysisWasmBridge.ts';

// ---------- tiny filter language: identifiers, numbers, = ≠ != < ≤ <= > ≥ >=, AND OR NOT, parentheses ----------
const TOK = /\s*(-?\d+(?:\.\d+)?|[A-Za-z_][A-Za-z0-9_]*|<=|>=|!=|[=≠<>≤≥()])/y;
function lex(src: unknown): string[] {
  const out: string[] = []; TOK.lastIndex = 0;
  const s = String(src || '');
  while (TOK.lastIndex < s.length) {
    if (/^\s*$/.test(s.slice(TOK.lastIndex))) break;
    const at = TOK.lastIndex, m = TOK.exec(s);
    if (!m) throw new Error('cannot read "' + s.slice(at).trim().slice(0, 12) + '"');
    out.push(m[1]);
  }
  return out;
}
const OPS: Record<string, (a: any, b: any) => boolean> = { '=': (a, b) => a === b, '≠': (a, b) => a !== b, '!=': (a, b) => a !== b, '<': (a, b) => a < b, '≤': (a, b) => a <= b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '≥': (a, b) => a >= b, '>=': (a, b) => a >= b };

/** Compile an expression to row → value. Unknown identifiers are an error (named). */
export function compile(src: unknown, fields: Record<string, any>): (x: any) => any {
  const t = lex(src); let i = 0;
  const peek = (): string | undefined => t[i], take = (): string | undefined => t[i++];
  const up = (x: string | undefined): string => (x || '').toUpperCase();
  const or = (): ((x: any) => any) => { let a = and(); while (up(peek()) === 'OR') { take(); const l = a, r = and(); a = x => !!l(x) || !!r(x); } return a; };
  const and = (): ((x: any) => any) => { let a = not(); while (up(peek()) === 'AND') { take(); const l = a, r = not(); a = x => !!l(x) && !!r(x); } return a; };
  const not = (): ((x: any) => any) => { if (up(peek()) === 'NOT') { take(); const f = not(); return x => !f(x); } return cmp(); };
  const cmp = (): ((x: any) => any) => { const a = atom(); const p = peek(); if (p && OPS[p]) { const op = OPS[take()!], b = atom(); return x => { const u = a(x), v = b(x); return u != null && v != null && op(u, v); }; } return a; };
  const atom = (): ((x: any) => any) => {
    const k = take();
    if (k == null) throw new Error('expression ends early');
    if (k === '(') { const e = or(); if (take() !== ')') throw new Error('missing )'); return e; }
    if (/^-?\d/.test(k)) { const n = +k; return () => n; }
    if (!(k in fields)) throw new Error('unknown field "' + k + '"');
    return x => x[k];
  };
  if (!t.length) return () => true;
  const f = or();
  if (i < t.length) throw new Error('unexpected "' + t[i] + '"');
  return f;
}

// ---------- rows the language sees ----------
export const ACT_FIELDS: Record<string, string> = {
  incomplete: 'not complete', done: 'complete', active: 'in progress', normal: 'not LOE / WBS summary', loe: 'level of effort', ms: 'milestone', task: 'task (duration > 0)',
  dur: 'original duration, wd', rem: 'remaining duration, wd', tf_wd: 'total float, wd on own calendar', crit: 'on the critical path',
  no_pred: 'no predecessor', no_succ: 'no successor', open_end: 'open end (not the project start or finish)',
  hard: 'hard constraint in either slot', soft: 'soft constraint', mandatory: 'MSO / MFO', alap: 'as late as possible',
  has_res: 'resource assigned', cost_loaded: 'budget cost > 0', invalid: 'actual after data date or forecast before it', oos: 'started before an FS predecessor finished',
  has_bl: 'baseline start and finish', due: 'baseline finish ≤ data date', late: 'actual finish after baseline finish', slipped: 'forecast finish after baseline finish', started_late: 'actual start after baseline start',
  cal_other: 'calendar ≠ project calendar', cal_7day: 'calendar works weekends',
  tf: 'total float, engine days', lead_in: 'a predecessor link has negative lag', lag_in: 'a predecessor link has positive lag',
  nonfs_in: 'a predecessor link is not FS', crew: 'crew demand on the activity', crews_on: 'the project has crews',
};
// T-26-02 filter builder: one clause as filter text. Flags read 'field' / 'NOT field', numbers 'field op value'.
export const clauseOf = (field: string, op: string, val: unknown): string => (op === 'is' ? field : op === 'not' ? 'NOT ' + field : field + ' ' + op + ' ' + (String(val).trim() || '0'));
export const LINK_FIELDS: Record<string, string> = { lag: 'lag, wd', fs: 'finish-to-start', ss: 'start-to-start', ff: 'finish-to-finish', sf: 'start-to-finish', succ_incomplete: 'successor not complete', vol: 'Spider SS / FF link with a volume-based lag' };

// Fields the Validation tab checks read: every predecessor link as written (unknown ids included) and raw CPM float.
const legacyFields = (p: any, tf: any, crewsOn: boolean) => {
  const preds = p.preds || [];
  return { tf, lead_in: preds.some((x: any) => (x.lag || 0) < 0), lag_in: preds.some((x: any) => (x.lag || 0) > 0), nonfs_in: preds.some((x: any) => (x.type || 'FS') !== 'FS'), crew: Object.keys(p.req || {}).length > 0, crews_on: crewsOn };
};
export function rowsOf(s: any) {
  if (s._rows) return s._rows;
  const oos = new Set(runGuards(s.project).oos.map((o: any) => o.to));
  const DD = s.DD;
  const src = new Map<string, any>(s.project.activities.map((x: any) => [x.id, x])); // not activities.find per row: quadratic on a large schedule
  const acts = s.acts.map((a: any) => ({
    id: a.id, incomplete: a.incomplete, done: a.done, active: a.status === 'Active', normal: !a.loe, loe: a.loe, ms: a.ms, task: a.task,
    dur: a.dur, rem: a.rem, tf_wd: a.tfWd, crit: a.crit, no_pred: !a.nPred, no_succ: !a.nSucc, open_end: a.openEnd,
    hard: a.hard, soft: a.soft, mandatory: a.cstr.some((c: any) => c.type === 'MSO' || c.type === 'MFO'), alap: a.cstr.some((c: any) => c.type === 'ALAP'),
    has_res: a.hasRes, cost_loaded: (src.get(a.id).cost || 0) > 0,
    invalid: (a.aS != null && a.aS > DD) || (a.aF != null && a.aF > DD) || (a.status === 'NotStart' && a.es != null && a.es < DD), oos: oos.has(a.id),
    has_bl: a.blS != null && a.blF != null, due: a.blF != null && a.blF <= DD, late: a.aF != null && a.blF != null && a.aF > a.blF,
    slipped: a.blF != null && a.ef != null && a.ef > a.blF, started_late: a.aS != null && a.blS != null && a.aS > a.blS,
    cal_other: a.calId !== s.project.defaultCal, cal_7day: !!(a.cal && a.cal.week && a.cal.week[5] && a.cal.week[6]),
    ...legacyFields(src.get(a.id), a.tf, (s.project.resources || []).length > 0),
  }));
  const byId = new Map<string, any>(s.acts.map((a: any) => [a.id, a]));
  const links = s.links.map((l: any) => ({ id: l.from + '→' + l.to, from: l.from, to: l.to, type: l.type, lag: l.lag, fs: l.type === 'FS', ss: l.type === 'SS', ff: l.type === 'FF', sf: l.type === 'SF', succ_incomplete: !!(byId.get(l.to) || {}).incomplete, vol: !!l.volume && (l.type === 'SS' || l.type === 'FF') }));
  return (s._rows = { acts, links });
}

// ---------- the library: 44 metrics in 9 categories ----------
export const CATEGORIES = ['Logic', 'Constraints', 'Float', 'Duration', 'Progress', 'Resources & cost', 'Critical path', 'Calendars', 'Baseline'];
const POP = 'incomplete AND normal', LPOP = 'succ_incomplete';
export const STARTER_NOTE = 'starter — verify against contract';
const M = (code: string, name: string, cat: string, filter: string | null, den: string | null, bands: Record<string, number> | null, dir: string, formula: string, x?: Record<string, any>): Record<string, any> => ({ code, name, cat, scope: 'acts', filter, denominator: den, aggregate: den ? 'ratio' : 'count', bands, direction: dir, formula, ...x });
const LK = (code: string, name: string, filter: string, bands: Record<string, number> | null, dir: string, formula: string, x?: Record<string, any>): Record<string, any> => M(code, name, 'Logic', filter, LPOP, bands, dir, formula, { scope: 'links', ...x });
const REPORT = { report: true };
export const LIBRARY: Array<Record<string, any>> = [
  // UX-009: definition copy is plain English for the reader, never pseudo-code tokens: "links with a positive
  // lag", never "count(lag > 0)". Locked glossary terms (Data Date, LOE, MSO/MFO, FS/SS/FF/SF, BCWP/ACWP) stay locked.
  M('LG1', 'Missing logic', 'Logic', POP + ' AND open_end', POP, { pass: 0.05, warn: 0.08 }, 'lower', 'activities missing a predecessor or successor ÷ incomplete tasks and milestones'),
  LK('LG2', 'Leads (negative lag)', LPOP + ' AND lag < 0', { pass: 0, warn: 0 }, 'lower', 'links with a negative lag ÷ links with an incomplete successor'),
  LK('LG3', 'Lags', LPOP + ' AND lag > 0', { pass: 0.10, warn: 0.11 }, 'lower', 'links with a positive lag ÷ links with an incomplete successor'),
  LK('LG4', 'FS relationship share', LPOP + ' AND fs', { pass: 0.90, warn: 0.89 }, 'higher', 'finish-to-start links ÷ links with an incomplete successor'),
  LK('LG5', 'SS relationships', LPOP + ' AND ss', { pass: 0.10, warn: 0.15 }, 'lower', 'start-to-start links ÷ links with an incomplete successor'),
  LK('LG6', 'FF relationships', LPOP + ' AND ff', null, 'lower', 'finish-to-finish links · reported', REPORT),
  LK('LG7', 'SF relationships', LPOP + ' AND sf', { pass: 0, warn: 0 }, 'lower', 'start-to-finish links ÷ links with an incomplete successor'),
  M('LG8', 'Open starts', 'Logic', POP + ' AND no_pred AND open_end', null, { pass: 0, warn: 1 }, 'lower', 'activities missing a predecessor, project start excluded'),
  M('LG9', 'Open finishes', 'Logic', POP + ' AND no_succ AND open_end', null, { pass: 0, warn: 1 }, 'lower', 'activities missing a successor, project finish excluded'),
  M('CN1', 'Hard constraints', 'Constraints', POP + ' AND hard', POP, { pass: 0.05, warn: 0.08 }, 'lower', 'activities with a hard constraint in either slot ÷ incomplete tasks and milestones'),
  M('CN2', 'Soft constraints', 'Constraints', POP + ' AND soft', null, null, 'lower', 'activities with SNET, FNET or ALAP in either slot · reported', REPORT),
  M('CN3', 'Mandatory constraints', 'Constraints', POP + ' AND mandatory', null, { pass: 0, warn: 0 }, 'lower', 'activities with a mandatory constraint (MSO or MFO)'),
  M('CN4', 'As late as possible', 'Constraints', POP + ' AND alap', null, null, 'lower', 'activities with ALAP in either slot · reported', REPORT),
  M('FL1', 'High float', 'Float', POP + ' AND tf_wd > 44', POP, { pass: 0.05, warn: 0.05 }, 'lower', 'activities whose total float on their own calendar exceeds 44 wd ÷ incomplete tasks and milestones'),
  M('FL2', 'Negative float', 'Float', POP + ' AND tf_wd < 0', null, { pass: 0, warn: 0 }, 'lower', 'activities with negative total float ÷ incomplete tasks and milestones'),
  M('FL3', 'Very high float', 'Float', POP + ' AND tf_wd > 88', null, null, 'lower', 'activities whose total float exceeds 88 wd · reported', REPORT),
  M('FL4', 'Deep negative float', 'Float', POP + ' AND tf_wd < -10', null, { pass: 0, warn: 0 }, 'lower', 'activities whose total float is below −10 wd'),
  M('FL5', 'Zero float share', 'Float', POP + ' AND tf_wd = 0', POP, null, 'lower', 'activities with zero total float ÷ incomplete tasks and milestones · reported', REPORT),
  M('DU1', 'High duration', 'Duration', POP + ' AND task AND rem > 44', POP, { pass: 0.05, warn: 0.08 }, 'lower', 'tasks whose remaining duration on their own calendar exceeds 44 wd ÷ incomplete tasks and milestones'),
  M('DU2', 'Zero-duration tasks', 'Duration', POP + ' AND task AND dur = 0', null, { pass: 0, warn: 0 }, 'lower', 'tasks with zero original duration', { weight: 2 }),
  M('DU3', 'Long tasks (> 20 wd)', 'Duration', POP + ' AND task AND rem > 20', POP, null, 'lower', 'tasks whose remaining duration exceeds 20 wd ÷ incomplete tasks and milestones · reported', REPORT),
  M('DU4', 'Level-of-effort activities', 'Duration', 'incomplete AND loe', null, null, 'lower', 'level-of-effort activities · reported', REPORT),
  M('PR1', 'Missed tasks', 'Progress', 'normal AND due AND NOT done', 'normal AND due', { pass: 0.05, warn: 0.10 }, 'lower', 'tasks due by the data date that are not finished ÷ tasks due by the data date', { needs: ['baseline'] }),
  M('PR2', 'BEI', 'Progress', 'normal AND due AND done', 'normal AND due', { pass: 0.95, warn: 0.90 }, 'higher', 'tasks finished ÷ tasks due by the data date', { needs: ['baseline'], unit: 'ratio' }),
  M('PR3', 'Invalid dates', 'Progress', POP + ' AND invalid', POP, { pass: 0, warn: 0 }, 'lower', 'activities with an actual after the data date or a forecast before it ÷ incomplete activities'),
  M('PR4', 'Out-of-sequence progress', 'Progress', 'normal AND oos', null, { pass: 0, warn: 2 }, 'lower', 'activities started before an FS predecessor finished'),
  M('PR5', 'Activities in progress', 'Progress', 'normal AND active', 'normal', null, 'lower', 'activities in progress ÷ normal activities · reported', REPORT),
  M('PR6', 'Complete share', 'Progress', 'normal AND done', 'normal', null, 'higher', 'completed activities ÷ normal activities · reported', REPORT),
  M('RC1', 'Unassigned work', 'Resources & cost', POP + ' AND task AND NOT has_res', POP, { pass: 0.10, warn: 0.15 }, 'lower', 'tasks without a resource assigned ÷ incomplete tasks and milestones', { needs: ['resources'] }),
  M('RC2', 'Cost-loaded activities', 'Resources & cost', 'normal AND task AND cost_loaded', 'normal AND task', { pass: 0.90, warn: 0.75 }, 'higher', 'tasks with budget cost loaded ÷ normal tasks', { needs: ['cost'] }),
  M('RC3', 'Cost variance at DD', 'Resources & cost', null, null, { pass: -0.05, warn: -0.10 }, 'higher', '(BCWP − ACWP) ÷ BCWP', { special: 'cost_var', needs: ['cost'], unit: 'pct' }),
  M('RC4', 'Resource-loaded milestones', 'Resources & cost', 'normal AND ms AND has_res', null, { pass: 0, warn: 0 }, 'lower', 'milestones with a resource assigned', { needs: ['resources'] }),
  M('CP1', 'Critical path test', 'Critical path', null, null, null, 'higher', 'delay one CP activity +10 wd → re-run CPM', { special: 'cpt' }),
  M('CP2', 'CPLI', 'Critical path', null, null, { pass: 0.95, warn: 0.90 }, 'higher', 'critical path length plus finish float ÷ critical path length', { special: 'cpli', needs: ['deadline'], unit: 'ratio' }),
  M('CP3', 'Critical path density', 'Critical path', POP + ' AND tf_wd <= 0', POP, { pass: 0.40, warn: 0.50 }, 'lower', 'activities on the critical path (total float of zero or less) ÷ incomplete tasks and milestones', { weight: 2 }),
  M('CP4', 'Constrained critical activities', 'Critical path', POP + ' AND crit AND hard', null, null, 'lower', 'critical activities with a hard constraint · reported', REPORT),
  M('CA1', 'Off-project calendars', 'Calendars', 'normal AND cal_other', null, null, 'lower', 'activities on a calendar other than the project calendar · reported', REPORT),
  M('CA2', '7-day calendar work', 'Calendars', POP + ' AND task AND cal_7day', null, null, 'lower', 'tasks on a calendar that works weekends · reported', REPORT),
  M('CA3', 'Critical off-calendar work', 'Calendars', POP + ' AND crit AND cal_other', null, null, 'lower', 'critical activities on a non-project calendar · reported', REPORT),
  M('BL1', 'Baseline coverage', 'Baseline', 'normal AND has_bl', 'normal', { pass: 1, warn: 0.95 }, 'higher', 'tasks and milestones with baseline dates ÷ normal tasks and milestones', { needs: ['baseline'] }),
  M('BL2', 'Finish variance vs BL', 'Baseline', null, null, { pass: 0, warn: 10 }, 'lower', 'forecast finish minus baseline finish, in working days', { special: 'finish_var', needs: ['baseline'], unit: 'wd' }),
  M('BL3', 'Slipped finishes', 'Baseline', POP + ' AND slipped', POP + ' AND has_bl', { pass: 0.10, warn: 0.20 }, 'lower', 'activities forecast to finish after their baseline finish ÷ incomplete activities with a baseline', { needs: ['baseline'] }),
  M('BL4', 'Late starts vs BL', 'Baseline', 'normal AND started_late', 'normal AND has_bl', null, 'lower', 'activities that started after their baseline start · reported', { needs: ['baseline'], report: true }),
  M('BL5', 'Added since baseline', 'Baseline', 'normal AND NOT has_bl', null, null, 'lower', 'activities without baseline dates · reported', { needs: ['baseline'], report: true }),
];
// Standard each starter-pack metric is closest to: a label to filter and read by, not a claim that any contract uses it
// (PRD US-Q02: which standard a contract references is an open item, never assumed). One of STANDARDS.
export const STANDARDS = ['DCMA', 'GAO', 'AACE', 'NASA', 'DECM', 'DOE', 'contract'];
const STD: Record<string, string> = {
  LG1: 'DCMA', LG2: 'DCMA', LG3: 'DCMA', LG4: 'DCMA', LG5: 'AACE', LG6: 'AACE', LG7: 'AACE', LG8: 'GAO', LG9: 'GAO',
  CN1: 'DCMA', CN2: 'AACE', CN3: 'AACE', CN4: 'AACE',
  FL1: 'DCMA', FL2: 'DCMA', FL3: 'GAO', FL4: 'NASA', FL5: 'NASA',
  DU1: 'DCMA', DU2: 'GAO', DU3: 'NASA', DU4: 'AACE',
  PR1: 'DCMA', PR2: 'DCMA', PR3: 'DCMA', PR4: 'AACE', PR5: 'NASA', PR6: 'NASA',
  RC1: 'DCMA', RC2: 'GAO', RC3: 'DECM', RC4: 'GAO',
  CP1: 'DCMA', CP2: 'DCMA', CP3: 'GAO', CP4: 'GAO',
  CA1: 'AACE', CA2: 'AACE', CA3: 'AACE',
  BL1: 'GAO', BL2: 'AACE', BL3: 'NASA', BL4: 'NASA', BL5: 'contract',
};
for (const m of LIBRARY) m.std = STD[m.code];
export const libraryByCode = new Map<string, Record<string, any>>(LIBRARY.map(m => [m.code, m]));

// T-26-07: the Validation tab's 13 checks (the default set agent/dcma.js runHealth runs) as definitions over every activity. Weight 1 each,
// so the composite rounds to the Validation tab health score (pass 1, warn ½, fail 0). NEVER = a warn-only check.
const NEVER = 999999, V = (code: string, name: string, cat: string, filter: string | null, bands: Record<string, number> | null, formula: string, x?: Record<string, any>): Record<string, any> => M(code, name, cat, filter, null, bands, 'lower', formula, x);
export const VALIDATION_DEFS: Array<Record<string, any>> = [
  V('VT1', 'Missing predecessors', 'Logic', 'no_pred', { pass: 1, warn: 1 }, 'activities missing a predecessor · one open start allowed'),
  V('VT2', 'Missing successors', 'Logic', 'no_succ', { pass: 1, warn: 1 }, 'activities missing a successor · one sink allowed'),
  V('VT3', 'Leads (negative lags)', 'Logic', 'lead_in', { pass: 0, warn: 0 }, 'activities with a negative-lag link'),
  V('VT4', 'Relationship lags', 'Logic', 'lag_in', { pass: 0, warn: NEVER }, 'activities with a positive-lag link · warn only'),
  V('VT5', 'Hard dependency types', 'Logic', 'nonfs_in', { pass: 0, warn: NEVER }, 'activities with a non-FS link · warn only'),
  V('VT6', 'High total float', 'Float', 'tf > 40', { pass: 0, warn: 5 }, 'activities whose total float exceeds 40 wd'),
  V('VT7', 'Negative float', 'Float', 'tf < 0', { pass: 0, warn: 0 }, 'activities with negative total float'),
  V('VT8', 'Long activity duration', 'Duration', 'dur > 20', { pass: 0, warn: NEVER }, 'activities with an original duration above 20 wd · warn only'),
  V('VT9', 'Zero-duration activities', 'Duration', 'dur <= 0 AND crew', { pass: 0, warn: 0 }, 'zero-duration activities with crew demand'),
  V('VT10', 'Critical path density', 'Critical path', null, { pass: 0.30, warn: 0.50, low: 0.05 }, 'critical activities ÷ all activities · pass 5–30%', { special: 'crit_share', unit: 'pct' }),
  V('VT11', 'Unassigned work', 'Resources & cost', 'crews_on AND dur > 0 AND NOT crew', { pass: 0, warn: NEVER }, 'activities with work but no crew demand · warn only'),
  V('VT12', 'Critical path test', 'Critical path', null, null, 'delay the earliest not-started critical activity 10 wd → finish moves as much', { special: 'cpt_days' }),
  V('VT13', 'Schedule density', 'Duration', null, { pass: 0.20, warn: 0.35 }, 'peak starts per day ÷ working activities', { special: 'start_peak', unit: 'pct' }),
];

// DCMA-14 check → library metric (the test proves the numbers are the same).
export const DCMA_MAP: Record<number, string> = { 1: 'LG1', 2: 'LG2', 3: 'LG3', 4: 'LG4', 5: 'CN1', 6: 'FL1', 7: 'FL2', 8: 'DU1', 9: 'PR3', 10: 'RC1', 11: 'PR1', 12: 'CP1', 13: 'CP2', 14: 'PR2' };

// ---------- presets (generic; no contract claims) ----------
// An entry is [code, weight] or [code, weight, overrides]; overrides (bands, filter, report) win over the library definition.
const P = (entries: Array<[string, number, Record<string, any>?]>): Array<Record<string, any>> => entries.map(([code, weight, x]) => ({ code, weight, ...(x || {}) }));
// The DCMA preset carries the DCMA-EA PAM 200.1 limits of the check specification (PRD US-D01), read from the same
// DEFAULT_THRESHOLDS the 14-point table uses, so the two cannot drift. Warn band = the table's warnPt (1 point).
const T0 = DEFAULT_THRESHOLDS, r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const lowPct = (lim: number) => ({ bands: { pass: r4(lim / 100), warn: r4((lim + T0.warnPt) / 100) } });
const zero = { bands: { pass: 0, warn: 0 } };
const highPct = (lim: number) => ({ bands: { pass: r4(lim / 100), warn: r4((lim - T0.warnPt) / 100) } });
const highRatio = (lim: number) => ({ bands: { pass: lim, warn: r4(lim - T0.warnPt / 100) } });
export const PRESETS: Record<string, any> = {
  DCMA: { label: 'DCMA', metrics: P([
    ['LG1', 10, lowPct(T0.logicPct)], ['LG2', 8, zero], ['LG3', 5, lowPct(T0.lagsPct)], ['LG4', 5, highPct(T0.fsPct)],
    ['CN1', 8, lowPct(T0.hardPct)], ['FL1', 8, { ...lowPct(T0.floatPct), filter: POP + ' AND tf_wd > ' + T0.floatWd }], ['FL2', 10, zero],
    ['DU1', 5, { ...lowPct(T0.durPct), filter: POP + ' AND task AND rem > ' + T0.durWd }], ['PR3', 4, zero],
    ['PR1', 8, lowPct(T0.missedPct)], ['PR2', 8, highRatio(T0.bei)], ['RC1', 3, { report: true }], ['RC2', 4], ['RC3', 4],
    ['CP1', 10], ['CP2', 10, { ...highRatio(T0.cpli), needs: [], target: 'baseline' }], ['BL1', 3], ['BL2', 6]]) },
  GAO: { label: 'GAO-style', metrics: P([['LG1', 12], ['LG2', 6], ['LG4', 6], ['CN1', 8], ['FL1', 8], ['FL2', 10], ['DU1', 6], ['PR3', 6], ['RC1', 8], ['CP1', 12], ['CP3', 6], ['BL1', 6], ['BL3', 6]]) },
  AACE: { label: 'AACE-style', metrics: P([['LG1', 12], ['LG3', 6], ['LG7', 4], ['CN1', 10], ['CN3', 6], ['FL2', 12], ['DU1', 8], ['PR4', 8], ['CP1', 14], ['CP2', 10], ['BL2', 10]]) },
  // Starter profiles (PRD US-Q02 asks for DOE and NASA). Which standard a contract actually references is an open item,
  // so these are a place to start from, labelled as such: edit the bands and weights against the contract before use.
  DOE: { label: 'DOE starter', starter: true, note: STARTER_NOTE, metrics: P([
    ['LG1', 10, lowPct(T0.logicPct)], ['LG2', 8, zero], ['LG3', 5, lowPct(T0.lagsPct)], ['LG4', 4, highPct(T0.fsPct)], ['CN1', 8, lowPct(T0.hardPct)],
    ['FL1', 6, lowPct(T0.floatPct)], ['FL2', 10, zero], ['DU1', 5, lowPct(T0.durPct)], ['PR3', 4, zero], ['PR1', 8, lowPct(T0.missedPct)], ['PR2', 8, highRatio(T0.bei)],
    ['RC2', 4], ['CP1', 10], ['CP2', 8, highRatio(T0.cpli)], ['BL1', 6], ['BL2', 6]]) },
  NASA: { label: 'NASA starter', starter: true, note: STARTER_NOTE, metrics: P([
    ['LG1', 10], ['LG8', 5], ['LG9', 5], ['LG2', 6], ['CN1', 8], ['CN3', 6], ['FL1', 6], ['FL2', 10], ['FL4', 6], ['DU1', 5], ['CP1', 10], ['CP3', 5],
    ['PR3', 4], ['PR4', 6], ['BL1', 6], ['BL2', 8], ['BL3', 6]]) },
};
// ALICE schedule quality (G34). Mapped checks keep the library filter and bands. M06, M10 and M11 are not in the library.
// M04 is the worse of LG4 (FS share) and LG5 (SS share); FF is only a report in the library (LG6), so a low FS share catches it.
// M05 is the worse of CN1 (any hard constraint) and CN3 (MSO/MFO). M07 scores CN4, which the library only reports.
// ASSUMED: ALICE_SEVERITY — a failing M09 or M13 counts its weight twice in the composite denominator. ALICE does not publish the factor.
export const ALICE_SEVERITY = 2;
export const ALICE_MAP: Record<string, string> = {
  M01: 'LG1', M02: 'LG2', M03: 'LG3', M04: 'LG4+LG5', M05: 'CN1+CN3', M06: 'new', M07: 'CN4',
  M08: 'FL1', M09: 'FL2', M10: 'new', M11: 'new', M12: 'DU1', M13: 'PR3',
};
const aliceFix = (code: string) => 'quality.alice_' + code.toLowerCase() + '_fix';
const aliceTip = (code: string) => 'quality.alice_' + code.toLowerCase() + '_tip';
function fromLib(code: string, name: string, cat: string, src: string, extra?: Record<string, any>): Record<string, any> {
  const b = libraryByCode.get(src)!;
  return {
    code, name, cat, scope: b.scope || 'acts', filter: b.filter, denominator: b.denominator || null, aggregate: b.aggregate || 'count',
    bands: b.bands ? { ...b.bands } : { pass: 0, warn: 0 }, direction: b.direction || 'lower', formula: b.formula,
    maps: src, std: 'contract', fixKey: aliceFix(code), ...extra,
  };
}
const aliceSpec = (code: string, name: string, cat: string, formula: string, extra?: Record<string, any>): Record<string, any> => ({ code, name, cat, special: 'alice', direction: 'lower', formula, std: 'contract', fixKey: aliceFix(code), bands: { pass: 0, warn: 0 }, ...extra });
const ALICE_DEFS = [
  fromLib('M01', 'Open ends', 'Logic integrity', 'LG1'),
  fromLib('M02', 'Negative lags', 'Logic integrity', 'LG2'),
  fromLib('M03', 'Positive lags', 'Logic integrity', 'LG3'),
  aliceSpec('M04', 'Invalid relationship types', 'Logic integrity', 'worse of the FS share (LG4) and the SS share (LG5)'),
  aliceSpec('M05', 'Hard constraint misuse', 'Logic integrity', 'worse of the hard-constraint share (CN1) and the MSO/MFO count (CN3)'),
  // ASSUMED: ALICE does not publish preferential logic. See alicePref.
  aliceSpec('M06', 'Preferential logic', 'Logic integrity', 'ASSUMED: FS with zero lag, no shared resource, no shared WBS parent, and the successor already has another driving predecessor', { tipKey: aliceTip('M06') }),
  fromLib('M07', 'ALAP', 'Logic integrity', 'CN4', { formula: 'any ALAP activity; any one fails (library CN4 is report-only)' }),
  fromLib('M08', 'High float', 'Critical path and float', 'FL1'),
  fromLib('M09', 'Negative float', 'Critical path and float', 'FL2', { severity: ALICE_SEVERITY, tipKey: aliceTip('M09'), formula: 'ASSUMED: any negative float fails, and the failure counts the weight twice in the score' }),
  aliceSpec('M10', 'Critical path completeness', 'Critical path and float', 'one critical chain from the project start to the project finish; a fail scores the whole preset 0', { gates: true, bands: null }),
  // ASSUMED: ALICE does not publish path convergence. See aliceConv.
  aliceSpec('M11', 'Path convergence', 'Critical path and float', 'ASSUMED: share of activities with 3 or more predecessors and total float within 5 working days; pass at 5%', { bands: { pass: 0.05, warn: 0.10 }, tipKey: aliceTip('M11') }),
  fromLib('M12', 'Over-long durations', 'Duration and progress', 'DU1'),
  fromLib('M13', 'Invalid dates and status', 'Duration and progress', 'PR3', { severity: ALICE_SEVERITY, tipKey: aliceTip('M13'), formula: 'ASSUMED: any invalid date fails, and the failure counts the weight twice in the score' }),
];
const ALICE_W = [12, 5, 6, 6, 5, 9, 7, 12, 10, 9, 4, 6, 9];
PRESETS.ALICE = { label: 'ALICE', custom: ALICE_DEFS, metrics: P(ALICE_DEFS.map((d, i) => [d.code, ALICE_W[i]])) };
/** Reliable ≥ 80, Limited 60–79, Unreliable under 60. */
export function aliceBand(score: number | null | undefined): 'reliable' | 'limited' | 'unreliable' | null {
  if (score == null || Number.isNaN(+score)) return null;
  if (score >= 80) return 'reliable';
  if (score >= 60) return 'limited';
  return 'unreliable';
}
/** Summary sheet plus one sheet per ALICE metric. fixOf(code) is the how-to-fix sentence, when the screen has one. */
export function aliceIssueSheets(run: any, s: any, fixOf: (code: string) => string = () => '') {
  const sheets = [{ name: 'Summary', rows: [['Code', 'Metric', 'Category', 'Weight', 'Result', 'Value', 'Flagged'], ...run.rows.map((r: any) => [r.def.code, r.def.name, r.def.cat, r.weight, r.result, r.text, (r.ids || []).length]), ['Score', run.composite, 'Band', aliceBand(run.composite) || '']] }];
  for (const r of run.rows) {
    const rows: unknown[][] = [['How to fix', fixOf(r.def.code) || ''], ['ID', 'Name']];
    const seen = new Set<string>();
    for (const id of r.ids || []) {
      if (seen.has(id)) continue;
      seen.add(id);
      const a = s && s.byId && s.byId.get(id);
      rows.push([id, a ? a.name : '']);
    }
    sheets.push({ name: r.def.code + ' ' + r.def.name, rows });
  }
  return sheets;
}
PRESETS.VALIDATION = { label: 'Validation tab', metrics: P(VALIDATION_DEFS.map(d => [d.code, 1])), custom: VALIDATION_DEFS };

// AUD2-C1..C10 (audit v2 decisions 6-8): the strict DCMA 14 in check order, DCMA-EA PAM 200.1 limits, n / N (%) over incomplete normal
// activities + milestones (links whose successor is incomplete for #2-#4), weight 1 each. #10 resources is informational (PAM), #11 / #13 / #14 need
// a baseline and are N/A without one (strict CPLI is against the baseline finish, not a deadline). The Solvarium extras are not DCMA:
// shown in their own group with weight 0, so the score is the DCMA pass share only.
export const EXTRAS_DEFS: Array<Record<string, any>> = [
  M('EX1', 'Zero-duration activities with crews', 'Duration', POP + ' AND dur <= 0 AND crew', POP, { pass: 0, warn: 0 }, 'lower', 'zero-duration activities with crew demand ÷ incomplete tasks and milestones'),
  V('EX2', 'Critical path density', 'Critical path', null, { pass: 0.30, warn: 0.50, low: 0.05 }, 'critical activities ÷ incomplete activities · pass 5–30%', { special: 'crit_share', unit: 'pct', open: true }),
  V('EX3', 'Schedule density', 'Duration', null, { pass: 0.20, warn: 0.35 }, 'peak starts per day ÷ incomplete working activities', { special: 'start_peak', unit: 'pct', open: true }),
  M('EX4', 'Unassigned work', 'Resources & cost', POP + ' AND crews_on AND task AND NOT crew', POP, { pass: 0, warn: 1 }, 'lower', 'activities with work but no crew demand ÷ incomplete tasks and milestones · warn only'),
];
for (const d of EXTRAS_DEFS) d.std = 'contract';
const strict = (no: number, code: string, x?: Record<string, any>): [string, number, Record<string, any>] => [code, 1, { no, group: 'dcma', ...x }];
PRESETS.DCMA14 = { label: 'DCMA 14', readOnly: true, custom: EXTRAS_DEFS, metrics: P([
  strict(1, 'LG1', lowPct(T0.logicPct)), strict(2, 'LG2', zero), strict(3, 'LG3', lowPct(T0.lagsPct)), strict(4, 'LG4', highPct(T0.fsPct)),
  strict(5, 'CN1', lowPct(T0.hardPct)), strict(6, 'FL1', { ...lowPct(T0.floatPct), filter: POP + ' AND tf_wd > ' + T0.floatWd }),
  strict(7, 'FL2', { ...zero, denominator: POP }), strict(8, 'DU1', { ...lowPct(T0.durPct), filter: POP + ' AND task AND rem > ' + T0.durWd }),
  strict(9, 'PR3', zero), strict(10, 'RC1', { report: true, name: 'Resources · work without resources' }), strict(11, 'PR1', lowPct(T0.missedPct)), strict(12, 'CP1'),
  strict(13, 'CP2', { ...highRatio(T0.cpli), needs: [], target: 'baseline' }), strict(14, 'PR2', highRatio(T0.bei)),
  ...EXTRAS_DEFS.map(d => [d.code, 0, { group: 'extras' }] as [string, number, Record<string, any>])]) };
PRESETS.GAO.readOnly = true;
export const presetScheme = (key: string) => ({ preset: key, metrics: PRESETS[key].metrics.map((m: any) => ({ ...m })), custom: (PRESETS[key].custom || []).map((d: any) => ({ ...d })) });
/** C7: DCMA 14 and GAO are read-only; an edit works on a custom copy (preset null, `from` = the preset it started from). */
export const editableScheme = (s: any) => (s && PRESETS[s.preset] && PRESETS[s.preset].readOnly ? { ...s, preset: null, from: s.preset } : s);
// The active metric set when a project has none of its own (audit v2 decision 7, was the 'Validation tab' preset): the strict DCMA 14.
export const DEFAULT_SCHEME = presetScheme('DCMA14');

/** Effective definition of one scheme entry: library (or custom) definition with the scheme's overrides. A saved set that lists
 *  the extras without their definitions still reads them from EXTRAS_DEFS (else no bands: INFO, AUD2-C10). */
export function defOf(entry: any, custom: any[] = []): any {
  const base = libraryByCode.get(entry.code) || custom.find(c => c.code === entry.code) || EXTRAS_DEFS.find(c => c.code === entry.code) || {};
  return { ...base, ...entry };
}

const fmtPct = (v: number): string => (100 * v).toFixed(1) + '%';
const nOf = (n: number, den: number, v: number): string => n + ' / ' + den + ' (' + fmtPct(v) + ')'; // AUD2-C6: every counted check reads n / N (%)
const sgn = (x: number): string => (x > 0 ? '+' : x < 0 ? '−' : '±') + Math.abs(x);
export const cptText = (t: { delay: number; id: string; finishShift: number; actShift: number }): string => `delay ${t.delay} wd at ${t.id} → finish ${sgn(t.finishShift)} wd (activity ${sgn(t.actShift)} wd)`;
export function bandOf(def: Record<string, any>, v: number | null | undefined): 'pass' | 'warn' | 'fail' | null {
  if (v == null || !def.bands) return null;
  const { pass, warn } = def.bands;
  if (def.direction === 'higher') return v >= pass ? 'pass' : v >= (warn ?? pass) ? 'warn' : 'fail';
  return v <= pass ? 'pass' : v <= (warn ?? pass) ? 'warn' : 'fail';
}

/** Evaluate one metric definition. Returns { value, num, den, ids, result pass|warn|fail|info|n/c, text, why }. */
export function evaluate(def: any, s: any): any {
  if (!s.acts || !s.acts.length) return { value: null, num: null, den: null, ids: [], result: 'n/c', text: '—', why: 'no activities in the file' };
  const need = (def.needs || []).find((n: string) => (n === 'baseline' && !s.hasBaseline) || (n === 'cost' && !s.hasCost && !(def.special === 'cost_var' && s.hasActualCost)) || (n === 'resources' && !s.hasResources) || (n === 'deadline' && s.deadlineWd == null));
  if (need) return { value: null, num: null, den: null, ids: [], result: 'n/c', text: '—', why: ({ baseline: 'no baseline dates', cost: 'no cost loaded', resources: 'no resources loaded', deadline: 'no contract finish date (deadline) set · CPLI needs one' } as Record<string, string>)[need] };
  if (def.special) return special(def, s);
  const rows = rowsOf(s)[def.scope === 'links' ? 'links' : 'acts'];
  const fields = def.scope === 'links' ? LINK_FIELDS : ACT_FIELDS;
  const f = compile(def.filter, fields);
  const hit = rows.filter(f);
  const ids = hit.map((r: any) => (def.scope === 'links' ? r.to : r.id));
  if (!def.denominator) {
    const v = hit.length;
    return { value: v, num: v, den: null, ids, links: def.scope === 'links' ? hit : null, result: def.report || !def.bands ? 'info' : bandOf(def, v), text: String(v) };
  }
  const den = rows.filter(compile(def.denominator, fields)).length;
  if (!den) return { value: null, num: hit.length, den: 0, ids, result: 'n/c', text: '—', why: 'denominator is 0' };
  const v = hit.length / den;
  return { value: v, num: hit.length, den, ids, links: def.scope === 'links' ? hit : null, result: def.report || !def.bands ? 'info' : bandOf(def, v),
    text: def.unit === 'ratio' ? v.toFixed(2) + ' · ' + hit.length + ' / ' + den : nOf(hit.length, den, v) };
}

function worseResult(results: Array<string | null | undefined>): string {
  const rank: Record<string, number> = { fail: 0, warn: 1, pass: 2 };
  const scored = results.filter((r): r is string => r != null && r in rank);
  if (!scored.length) return 'n/c';
  return scored.reduce((a, b) => (rank[a] <= rank[b] ? a : b));
}
const uniqIds = (ids: string[]): string[] => [...new Set(ids)];
function wbsParent(w: unknown): string {
  const s = String(w || '').trim();
  if (!s) return '';
  const slash = s.lastIndexOf(' / ');
  if (slash >= 0) return s.slice(0, slash);
  const dot = s.lastIndexOf('.');
  return dot > 0 ? s.slice(0, dot) : s;
}
function sharesRes(a: Set<string> | undefined, b: Set<string> | undefined): boolean {
  if (!a || !b || !a.size || !b.size) return false;
  for (const k of a) if (b.has(k)) return true;
  return false;
}
// shortcut: FF/SF driving uses advanceWork on the finish or start and skips the finish-link start adjustment, so a finish-linked driver can be missed.
function linkDrives(s: any, link: any, succ: any): boolean {
  const pred = s.byId.get(link.from);
  if (!pred || succ.es == null || !pred.cal) return false;
  const at = (link.type === 'SS' || link.type === 'SF') ? pred.es : pred.ef;
  if (at == null) return false;
  return advanceWork(pred.cal, at, link.lag || 0) === succ.es;
}
// ASSUMED: an FS link with zero lag is preferential when the activities share no resource and no WBS parent and the successor already has another driving predecessor.
/** The links M06 calls preferential (same ASSUMED rule), as { from, to } over the schedule context. */
export function preferentialLinks(s: any): Array<{ from: string; to: string }> {
  const req = new Map<string, Set<string>>((s.project.activities || []).map((a: any) => [a.id, new Set(Object.keys(a.req || {}).filter(k => +a.req[k] > 0))]));
  const out: Array<{ from: string; to: string }> = [];
  for (const l of s.links) {
    if ((l.type || 'FS') !== 'FS' || l.lag) continue;
    const a = s.byId.get(l.from), b = s.byId.get(l.to);
    if (!a || !b || b.loe || !b.incomplete) continue;
    if (!s.links.some((p: any) => p.to === l.to && p.from !== l.from && linkDrives(s, p, b))) continue;
    if (sharesRes(req.get(l.from), req.get(l.to))) continue;
    const pa = wbsParent(a.wbs), pb = wbsParent(b.wbs);
    if (pa && pb && pa === pb) continue;
    out.push({ from: l.from, to: l.to });
  }
  return out;
}
function alicePref(def: Record<string, any>, s: any) {
  const hits = preferentialLinks(s), n = hits.length;
  const result = bandOf(def, n);
  return { value: n, num: n, den: null, ids: result === 'pass' ? [] : uniqIds(hits.map(l => l.to)), result, text: String(n) };
}
function aliceChain(s: any) {
  const n = s.acts.length;
  if (n > 0) {
    const idToIdx = new Map<string, number>();
    const isCrit = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      idToIdx.set(s.acts[i].id, i);
      isCrit[i] = s.acts[i].crit ? 1 : 0;
    }
    const lf = new Uint32Array(s.links.length), lt = new Uint32Array(s.links.length);
    let m = 0;
    for (const l of s.links) {
      const u = idToIdx.get(l.from), v = idToIdx.get(l.to);
      if (u != null && v != null) { lf[m] = u; lt[m] = v; m++; }
    }
    const startIdx = s.startId != null && idToIdx.has(s.startId) ? idToIdx.get(s.startId)! : -1;
    const sinkIdx = s.sinkId != null && idToIdx.has(s.sinkId) ? idToIdx.get(s.sinkId)! : -1;
    const w = requireAnalysisWasm(
      'aliceChain',
      wasmQualityMetricsAliceChain(n, isCrit, startIdx, sinkIdx, lf.subarray(0, m), lt.subarray(0, m)),
      new Uint8Array(1 + n),
    );
    const ok = w[0] === 1;
    const ids: string[] = [];
    if (!ok) {
      if (s.startId && (startIdx < 0 || !isCrit[startIdx])) ids.push(s.startId);
      if (s.sinkId && s.sinkId !== s.startId && (sinkIdx < 0 || !isCrit[sinkIdx])) ids.push(s.sinkId);
      for (let i = 0; i < n; i++) if (isCrit[i] && !w[1 + i]) ids.push(s.acts[i].id);
    }
    return { value: ok ? 1 : 0, num: ok ? 1 : 0, den: 1, ids, result: ok ? 'pass' : 'fail', text: ok ? 'continuous' : 'broken' };
  }
  const ids: string[] = [];
  if (s.startId) ids.push(s.startId);
  if (s.sinkId && s.sinkId !== s.startId) ids.push(s.sinkId);
  return { value: 0, num: 0, den: 1, ids, result: 'fail', text: 'broken' };
}
// ASSUMED: path convergence is the share of incomplete activities with 3 or more predecessors and total float within 5 working days (tf ≤ 5). Pass at 5%.
function aliceConv(def: Record<string, any>, s: any) {
  const pop = s.acts.filter((a: any) => a.incomplete && !a.loe);
  if (!pop.length) return { value: null, ids: [], result: 'n/c', text: '—', why: 'denominator is 0' };
  const hits = pop.filter((a: any) => a.nPred >= 3 && a.tfWd != null && a.tfWd <= 5);
  const v = hits.length / pop.length, result = bandOf(def, v);
  return { value: v, num: hits.length, den: pop.length, ids: result === 'pass' ? [] : hits.map((a: any) => a.id), result, text: hits.length + ' / ' + pop.length + ' (' + (100 * v).toFixed(1) + '%)' };
}
function aliceMetric(def: Record<string, any>, s: any) {
  if (def.code === 'M04') {
    const lg4 = evaluate(libraryByCode.get('LG4')!, s), lg5 = evaluate(libraryByCode.get('LG5')!, s), result = worseResult([lg4.result, lg5.result]);
    const ids: string[] = [];
    for (const l of s.links) { const succ = s.byId.get(l.to); if (succ && !succ.loe && succ.incomplete && l.type !== 'FS') ids.push(l.to); }
    return { value: lg4.value, num: uniqIds(ids).length, den: lg4.den, ids: result === 'pass' ? [] : uniqIds(ids), result, text: 'FS ' + lg4.text + ' · SS ' + lg5.text };
  }
  if (def.code === 'M05') {
    const cn1 = evaluate(libraryByCode.get('CN1')!, s), cn3 = evaluate(libraryByCode.get('CN3')!, s), result = worseResult([cn1.result, cn3.result]);
    const ids = uniqIds([...(cn1.ids || []), ...(cn3.ids || [])]);
    return { value: cn1.value, num: ids.length, den: cn1.den, ids: result === 'pass' ? [] : ids, result, text: 'hard ' + cn1.text + ' · mandatory ' + cn3.text };
  }
  if (def.code === 'M06') return alicePref(def, s);
  if (def.code === 'M10') return aliceChain(s);
  if (def.code === 'M11') return aliceConv(def, s);
  return { value: null, ids: [], result: 'n/c', text: '—', why: 'unknown ALICE metric ' + def.code };
}
function special(def: Record<string, any>, s: any): Record<string, any> {
  if (!s.cpm) return { value: null, ids: [], result: 'n/c', text: '—', why: 'no CPM result' };
  if (def.special === 'alice') return aliceMetric(def, s);
  if (def.special === 'cpt') { // P6 view: the minute CPM (parity-gated), else the day grid; delay and finish move in wd of the delayed activity's calendar
    const t: any = s.cpm.minuteView ? (s.cpm.p6Stored ? { gated: true, state: (s.cpm.minuteAd && s.cpm.minuteAd.parity.state) || 'not passed' } : minuteCriticalPathTest(s.cpm.minuteAd)) : criticalPathTest(s);
    if (t && t.gated) return { value: null, ids: [], result: 'n/c', text: '—', why: 'not run · P6 parity ' + t.state + ': the dates P6 stored cannot be re-solved with a delay' };
    if (!t || !t.id) return { value: null, ids: [], result: 'n/c', text: '—', why: 'no not-started critical activity' };
    return { value: t.finishShift, num: t.finishShift, ids: t.pass ? [] : [t.id], result: t.pass ? 'pass' : 'fail', text: cptText(t), cpt: t };
  }
  if (def.special === 'cpli') {
    if (def.target === 'baseline' && !s.hasBaseline) return { value: null, ids: [], result: 'n/c', text: '—', why: 'no baseline finish · strict CPLI is against the baseline' };
    const c = def.target === 'baseline' ? strictCpli(s) : cpli(s);
    return c ? { value: c.value, num: c.cp + c.ff, den: c.cp, ids: [], result: bandOf(def, c.value), text: c.value.toFixed(2) } : { value: null, ids: [], result: 'n/c', text: '—', why: cpliMissing(s) };
  }
  if (def.special === 'finish_var') {
    const sink = s.byId.get(s.sinkId);
    if (!sink || sink.blF == null) return { value: null, ids: [], result: 'n/c', text: '—', why: 'no baseline finish on the project finish' };
    const v = sink.ef >= sink.blF ? wdBetween(s.defCal, sink.blF, sink.ef) : -wdBetween(s.defCal, sink.ef, sink.blF);
    return { value: v, ids: v > 0 ? [sink.id] : [], result: bandOf(def, v), text: (v > 0 ? '+' : '') + v + ' wd' };
  }
  if (def.special === 'crit_share') { // two-sided: below bands.low is a warn too
    const pop = s.acts.filter((a: any) => !def.open || a.incomplete), ids = pop.filter((a: any) => a.crit).map((a: any) => a.id), v = pop.length ? ids.length / pop.length : 0; // open: decision #6, completed work out
    const result = v >= (def.bands.low ?? 0) && v <= def.bands.pass ? 'pass' : v <= def.bands.warn ? 'warn' : 'fail';
    return { value: v, num: ids.length, den: pop.length, ids: v > def.bands.pass ? ids : [], result, text: nOf(ids.length, pop.length, v) };
  }
  if (def.special === 'cpt_days' && s.cpm.minuteView) { // P6 view: the P6 minute CPM the view shows (parity passed); P6's stored dates cannot be re-solved
    const t: any = s.cpm.p6Stored ? { gated: true, state: (s.cpm.minuteAd && s.cpm.minuteAd.parity.state) || 'not passed' } : minuteCriticalPathTest(s.cpm.minuteAd);
    if (!t || t.gated) return { value: null, ids: [], result: 'n/c', text: '—', why: 'not run · P6 parity ' + (t ? t.state : 'not checked') + ': the dates P6 stored cannot be re-solved with a delay' };
    if (!t.id) return { value: null, ids: [], result: 'warn', text: '—', why: 'no not-started critical activity' };
    return { value: t.finishShift, num: t.finishShift, ids: t.pass ? [] : [t.id], result: t.pass ? 'pass' : 'fail', text: cptText(t), cpt: t };
  }
  if (def.special === 'cpt_days') { // the day grid's criticalPathTest (calculation options, wd of the delayed activity's calendar); nothing to test = warn
    const t = criticalPathTest(s);
    if (!t.id) return { value: null, ids: [], result: 'warn', text: '—', why: 'no not-started critical activity' };
    return { value: t.finishShift, num: t.finishShift, ids: t.pass ? [] : [t.id], result: t.pass ? 'pass' : 'fail', text: cptText(t), cpt: t };
  }
  if (def.special === 'start_peak') {
    const work = s.acts.filter((a: any) => a.dur > 0 && (!def.open || a.incomplete)), n = work.length || 1, by = new Map<number, number>();
    for (const a of work) if (a.es != null) by.set(a.es, (by.get(a.es) || 0) + 1);
    const peak = by.size ? Math.max(...by.values()) : 0, v = peak / n;
    const hot = v > def.bands.pass ? work.filter((a: any) => (by.get(a.es) || 0) > n * 0.10).map((a: any) => a.id).slice(0, 12) : [];
    return { value: v, num: peak, den: work.length, ids: hot, result: bandOf(def, v), text: nOf(peak, work.length, v) };
  }
  // cost_var: earned value at the data date. ACWP = the actual cost the P6 import read (a.actCost, FEAT-07); BCWP = budget x physical %.
  if (def.special === 'cost_var' && s.hasActualCost) {
    const p = s.project, rates = Object.fromEntries((p.resources || []).map((r: any) => [r.id, +r.rate || 0]));
    let bcwp = 0, acwp = 0; const over: string[] = [];
    for (const a of p.activities) {
      if (a.kind === 'LOE') continue;
      const pct = a.p6 && a.p6.phys != null ? +a.p6.phys : a.status === 'Complete' ? 100 : a.status === 'Active' && a.dur > 0 ? 100 * (1 - (a.remain ?? a.dur) / a.dur) : 0;
      const ev = activityBac(a, rates) * Math.max(0, Math.min(100, pct)) / 100, ac = +a.actCost || 0;
      bcwp += ev; acwp += ac; if (ac > ev) over.push(a.id);
    }
    if (!(bcwp > 0)) return { value: null, ids: [], result: 'n/c', text: '—', why: 'actual cost but no earned budget (no cost loaded or no progress)' };
    const v = (bcwp - acwp) / bcwp;
    return { value: v, num: bcwp - acwp, den: bcwp, ids: v < 0 ? over.slice(0, 12) : [], result: bandOf(def, v), text: fmtPct(v) + ' · source import' };
  }
  return { value: null, ids: [], result: 'n/c', text: '—', why: 'no earned value in the file' };
}

/** Run a scheme. Composite = Σ w·(pass 1, warn ½, fail 0) ÷ Σ w over scored metrics; n/c and report-only excluded. */
export function runScheme(scheme: any, s: any) {
  const rows = scheme.metrics.map((e: any) => { const def = defOf(e, scheme.custom); return { def, weight: e.weight || 0, ...evaluate(def, s) }; });
  return { rows, ...composite(rows) };
}
export function composite(rows: any[]) {
  const n = rows.length;
  const excluded: string[] = [];
  if (!n) return { composite: null as number | null, weights: 0, excluded };
  const rc = new Uint8Array(n), wt = new Float64Array(n), sv = new Float64Array(n), gt = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const r = rows[i];
    if (r.result === 'n/c') { excluded.push(r.def.code); rc[i] = 3; }
    else if (r.result === 'fail') rc[i] = 0;
    else if (r.result === 'warn') rc[i] = 1;
    else if (r.result === 'pass') rc[i] = 2;
    else rc[i] = 4;
    wt[i] = r.weight || 0;
    sv[i] = (r.def && r.def.severity) || 1;
    gt[i] = r.def && r.def.gates ? 1 : 0;
  }
  const w = requireAnalysisWasm('composite', wasmQualityMetricsComposite(rc, wt, sv, gt), Float64Array.of(NaN, 0, 0));
  if (w[2] === 1) return { composite: 0, weights: w[1], excluded, gated: true };
  return { composite: Number.isNaN(w[0]) ? null : w[0], weights: w[1], excluded };
}

/** Project score panel: scheme metrics worst first (fail, warn, pass, then not scored), heaviest weight first. */
const WORST: Record<string, number> = { fail: 0, warn: 1, pass: 2 };
export const failingFirst = (rows: any[]) => rows.map((r, i) => [r, i] as [any, number]).filter(([r]) => r.on !== false)
  .sort((a, b) => (WORST[a[0].result] ?? 3) - (WORST[b[0].result] ?? 3) || (b[0].weight || 0) - (a[0].weight || 0) || a[1] - b[1]).map(x => x[0]);
/** Composite change against an earlier version: { prev, now, delta } rounded to 0.1, or null when either is missing. */
export function versionDelta(now: number | null | undefined, prev: number | null | undefined) {
  if (now == null || prev == null) return null;
  const r = (x: number) => Math.round(x * 10) / 10;
  return { prev: r(prev), now: r(now), delta: r(now - prev) };
}

/** Markdown scorecard of a runScheme result. Not-applicable metrics are listed with their weight shared out. */
export function schemeMarkdown(run: any, { name = '', rev = '', dataDate = '', scheme = '' }: Record<string, any> = {}): string {
  const R: Record<string, string> = { pass: 'Pass', warn: 'Warn', fail: 'Fail', 'n/c': 'Not applicable' };
  const esc = (t: unknown) => String(t == null ? '—' : t).replace(/\|/g, '\\|');
  const scored = run.rows.filter((r: any) => ['pass', 'warn', 'fail'].includes(r.result));
  const order: Record<string, number> = { fail: 0, warn: 1, pass: 2, 'n/c': 3 };
  const rows = [...run.rows].sort((a: any, b: any) => (order[a.result] ?? 4) - (order[b.result] ?? 4));
  return [`# Scorecard · ${name}${rev ? ' ' + rev : ''}`, '',
    `Scheme: ${scheme || 'custom'}${dataDate ? ' · data date ' + dataDate : ''}`, '',
    `**Score: ${run.composite == null ? '—' : run.composite.toFixed(1)} / 100** · ${scored.filter((r: any) => r.result === 'pass').length} pass · ${scored.filter((r: any) => r.result === 'warn').length} warn · ${scored.filter((r: any) => r.result === 'fail').length} fail · ${run.excluded.length} not applicable`, '',
    '| Code | Metric | Weight | Result | Value |', '|---|---|---|---|---|',
    ...rows.map((r: any) => `| ${esc(r.def.code)} | ${esc(r.def.name)} | ${r.weight} | ${R[r.result] || esc(r.result)} | ${r.result === 'n/c' ? esc(r.why || '—') : esc(r.text)} |`), '',
    run.excluded.length ? `Not applicable: ${run.excluded.join(', ')}. Their weight is shared out across the ${scored.length} scored metrics (total ${run.weights}).` : `All ${scored.length} scored metrics count (total weight ${run.weights}).`,
    '', 'Pass counts 1, warn ½, fail 0, weighted.', ''].join('\n');
}

export const SCHEME_FORMAT = 'schedmate.scheme.v1';

/** Field-level validation of one metric definition: every problem as { field, message }; [] when valid. */
export function validateFields(d: any): Array<{ field: string; message: string }> {
  if (!d || typeof d !== 'object') return [{ field: '', message: 'definition must be an object' }];
  const errs: Array<{ field: string; message: string }> = [], add = (field: string, message: string) => errs.push({ field, message });
  if (!/^[A-Z]{1,3}\d{1,2}$/.test(d.code || '')) add('code', 'code must look like AB1');
  if (!d.name) add('name', 'name is required');
  if (d.std != null && !STANDARDS.includes(d.std)) add('std', 'std must be one of ' + STANDARDS.join(', '));
  if (d.special) {
    if (!['cpt', 'cpli', 'finish_var', 'cost_var', 'crit_share', 'cpt_days', 'start_peak', 'alice'].includes(d.special)) add('special', 'unknown special "' + d.special + '"');
    return errs;
  }
  if (d.scope != null && !['acts', 'links'].includes(d.scope)) add('scope', 'scope must be acts or links');
  const fields = d.scope === 'links' ? LINK_FIELDS : ACT_FIELDS;
  for (const f of ['filter', 'denominator']) {
    if (f === 'denominator' && !d[f]) continue;
    try { compile(d[f], fields); } catch (e: any) { add(f, e.message); }
  }
  if (d.bands) {
    if (typeof d.bands.pass !== 'number') add('bands.pass', 'bands.pass must be a number');
    if (d.bands.warn != null && typeof d.bands.warn !== 'number') add('bands.warn', 'bands.warn must be a number');
  }
  if (!['lower', 'higher'].includes(d.direction)) add('direction', 'direction must be lower or higher');
  if (d.weight != null && !(typeof d.weight === 'number' && d.weight >= 0)) add('weight', 'weight must be a number of 0 or more');
  return errs;
}

/** Validate a definition before it is saved or imported. Returns the first error string or null. */
export function validateDef(d: any): string | null {
  const e = validateFields(d);
  return e.length ? e[0].message : null;
}

/** Scheme ⇄ JSON profile. Import validates every custom definition and every code. */
export const exportScheme = (scheme: any): string => JSON.stringify({ format: SCHEME_FORMAT, ...scheme }, null, 2);
export function importScheme(text: string) {
  let j: any; try { j = JSON.parse(text); } catch { throw new Error('not JSON'); }
  if (j && j.format != null && j.format !== SCHEME_FORMAT) throw new Error('unsupported format "' + j.format + '" (expected ' + SCHEME_FORMAT + ')');
  if (!j || !Array.isArray(j.metrics)) throw new Error('missing "metrics" list');
  const custom: any[] = Array.isArray(j.custom) ? j.custom : [];
  for (const c of custom) { const e = validateFields(c); if (e.length) throw new Error((c.code || '?') + ': ' + e.map(x => (x.field ? x.field + ': ' : '') + x.message).join('; ')); }
  for (const m of j.metrics) if (!libraryByCode.has(m.code) && !custom.some(c => c.code === m.code)) throw new Error('unknown metric ' + m.code);
  return { preset: j.preset || null, metrics: j.metrics.map((m: any) => ({ ...m, weight: +m.weight || 0 })), custom };
}

/** Stored form of one definition, as the scheme.json panel shows it. */
export function storedJson(def: Record<string, any>, weight: number): Record<string, any> {
  const o: Record<string, any> = { code: def.code, name: def.name };
  if (def.special) o.special = def.special; else { o.filter = def.filter; o.aggregate = 'count'; if (def.denominator) o.denominator = def.denominator; }
  if (def.bands) o.bands = def.bands;
  o.direction = def.direction; o.weight = weight;
  return o;
}

/** Band text as the library shows it: "≤5% · ≤8% · >8%", "0 · — · >0", "≥0.95 · ≥0.90 · <0.90", "report only". */
export function bandText(d: Record<string, any>): string {
  if (d.special === 'cpt' || d.special === 'cpt_days') return 'moves · — · no move';
  if (d.report || !d.bands) return 'report only';
  const pct = (d.denominator && d.unit !== 'ratio') || d.unit === 'pct';
  const f = (v: number) => (v === 0 ? '0' : pct ? +(100 * v).toFixed(1) + '%' : d.unit === 'ratio' ? v.toFixed(2) : String(v)).replace('-', '−');
  const { pass } = d.bands, warn = d.bands.warn ?? pass;
  if (d.direction === 'higher') {
    const p = pct && pass === 1 ? '100%' : '≥' + f(pass);
    return warn === pass ? `${p} · — · <${f(pass)}` : `${p} · ≥${f(warn)} · <${f(warn)}`;
  }
  const p = pass === 0 && !pct && d.unit !== 'wd' ? '0' : pass === 0 && pct ? '0' : '≤' + f(pass);
  if (warn >= NEVER) return `${p} · >${f(pass)} · —`;
  if (d.bands.low != null) return `${f(d.bands.low)}–${f(pass)} · ≤${f(warn)} · >${f(warn)}`;
  return warn === pass ? `${p} · — · >${f(pass)}` : `${p} · ≤${f(warn)} · >${f(warn)}`;
}

/** Stored definition pretty-printed the way the scheme.json panel draws it. */
export function storedText(def: Record<string, any>, weight: number): string {
  const o = storedJson(def, weight), q = JSON.stringify;
  const l1 = `{ "code": ${q(o.code)}, "name": ${q(o.name)},`;
  const l2 = o.special ? `  "special": ${q(o.special)},` : `  "filter": ${q(o.filter)},`;
  const l3 = o.special ? null : `  "aggregate": "count"${o.denominator ? `, "denominator": ${q(o.denominator)}` : ''},`;
  const l4 = o.bands ? `  "bands": { "pass": ${o.bands.pass}, "warn": ${o.bands.warn ?? o.bands.pass} },` : null;
  return [l1, l2, l3, l4, `  "direction": ${q(o.direction)}, "weight": ${o.weight} }`].filter(Boolean).join('\n');
}
