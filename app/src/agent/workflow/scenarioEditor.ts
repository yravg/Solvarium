// C6: the scenario editor of Explore scenarios (ALICE layout: Name, Describe what's different, Saturate all resources, tabs LABOR / EQUIPMENT /
// MATERIALS / RATES, Set Workforce Limit, per crew # Available and $/Crew/Hr, Reset). Pure: the state only holds what differs from the base
// plan, so Reset is "forget the changes" and leversOf() hands explore.js exactly the levers to score. No React, no DOM.
//
//   editorFor(project, { name, describe })            -> the empty (base) editor state
//   editorReduce(project, ed, action)                 -> next state; a refused value keeps the state and sets ed.error (a reason)
//   leversOf(project, ed)                             -> levers for findSolutions / applyLevers (only what differs from the base)
//   editorFromLevers(project, levers, name, describe) -> the state a preset or a sentence stands for
//   rowsOf(project, pack)                             -> { labor, equipment, materials, rates } rows with base values, for the four tabs
// actions: { type: 'name' | 'describe', value } { type: 'limit', value } ('' = no limit) { type: 'saturate', value } { type: 'lock', id }
//          { type: 'from-settings', lang } fills describe from what differs from the base (describeFromSettings; no model)
//          { type: 'overtime', value } (res id | '*' | null)
//          { type: 'avail' | 'rate' | 'mat' | 'lead' | 'prod', id, value } (value '' = back to the base) { type: 'text', value } (one sentence) { type: 'reset' }
import { LAB } from './exploreDeep.js';
import { kindOf, otFactor, gangRate, whatIfFromText, SYNTHETIC, HOURS } from './explore.js';
import { lockedNames } from '../../analysis/saturateLock.ts';

export { lockedNames };

export interface ScenarioEditorState {
  name: string;
  describe: string;
  limit: number | null;
  saturate: boolean;
  locked: string[];
  overtime: string | null;
  avail: Record<string, number>;
  rate: Record<string, number>;
  mat: Record<string, number>;
  lead: Record<string, number>;
  prod: Record<string, number>;
  error: string;
}

export interface ScenarioLevers {
  _id?: string;
  caps?: Record<string, number>;
  workforceLimit?: number;
  saturate?: boolean;
  locked?: string[];
  overtime?: { factor: number; res?: string };
  resRate?: Record<string, number>;
  materials?: Record<string, number>;
  lead?: Record<string, number>;
  rates?: Record<string, number>;
}

export interface EditorCrewRow {
  id: string;
  name: string;
  avail: number | null;
  rate: number;
  pool?: boolean;
}

export interface EditorRows {
  labor: EditorCrewRow[];
  equipment: EditorCrewRow[];
  materials: Array<{ id: string; name: string; qty: number | null }>;
  rates: Array<{ id: string; name: string; value: number }>;
}

export interface EditorAction {
  type: 'name' | 'describe' | 'from-settings' | 'reset' | 'saturate' | 'lock' | 'overtime' | 'limit' | 'avail' | 'rate' | 'mat' | 'lead' | 'prod' | 'text';
  id?: string;
  value?: unknown;
  lang?: string;
}

/** English scenario name when Saturate holds some resources back. The screen translates the same sentence. */
export function scenarioTitle(project: Record<string, any>, ed: ScenarioEditorState | null | undefined): string {
  if (!ed || !ed.saturate) return '';
  const names: string[] = lockedNames(project.resources || [], ed.locked);
  return names.length ? `Saturate all resources except ${names.join(', ')}` : '';
}

const r2 = (x: number): number => Math.round(x * 100) / 100;
export const editorFor = (_project: Record<string, any>, { name = '', describe = '' }: { name?: string; describe?: string } = {}): ScenarioEditorState => ({ name, describe, limit: null, saturate: false, locked: [], overtime: null, avail: {}, rate: {}, mat: {}, lead: {}, prod: {}, error: '' });

/** one crew / asset row of the project: base # available and base $ per crew-hour. */
const rateHr = (_project: Record<string, any>, r: Record<string, any>): number => r2(((r.rate || 0) > 0 ? r.rate : (SYNTHETIC as Record<string, number>)[kindOf(r)]) / HOURS);
const laborRe = /crew|gang|team|labou?r|worker|spread/i;
const isCrew = (r: Record<string, any>): boolean => kindOf(r) === 'crew' || laborRe.test(r.name || '');

export function rowsOf(project: Record<string, any>): EditorRows {
  const used = new Set<string>(project.activities.flatMap((a: Record<string, any>) => Object.keys(a.req || {})));
  const row = (r: Record<string, any>): EditorCrewRow => ({ id: r.id, name: r.name || r.id, avail: r.cap, rate: rateHr(project, r) });
  const res: Record<string, any>[] = project.resources.filter((r: Record<string, any>) => used.has(r.id));
  const alice = project.alice || {};
  return {
    labor: [{ id: LAB, name: 'Labour crew', avail: null, rate: r2(gangRate(project) / HOURS), pool: true }, ...res.filter(isCrew).map(row)],
    equipment: res.filter(r => !isCrew(r)).map(row),
    materials: (alice.materials || []).map((m: Record<string, any>) => ({ id: m.name, name: m.name, qty: m.qty ?? null })),
    rates: ((alice.model && alice.model.pool && alice.model.pool.rateList) || []).map((r: Record<string, any>) => ({ id: r.name, name: r.name, value: r.value })),
  };
}

const num = (v: unknown): number | null => (v === '' || v == null ? null : +v);
export function leversOf(project: Record<string, any>, ed: ScenarioEditorState): ScenarioLevers {
  const lv: ScenarioLevers = {}, caps: Record<string, number> = {}, base = new Map<string, Record<string, any>>(project.resources.map((r: Record<string, any>) => [r.id, r]));
  for (const [id, v] of Object.entries(ed.avail)) if (base.has(id) && v !== base.get(id)!.cap) caps[id] = v;
  if (Object.keys(caps).length) lv.caps = caps;
  if (ed.limit != null) lv.workforceLimit = ed.limit;
  if (ed.saturate) { lv.saturate = true; if (ed.locked && ed.locked.length) lv.locked = [...ed.locked]; }
  if (ed.overtime) { const f = otFactor(project); if (f) lv.overtime = { factor: f, res: ed.overtime === '*' ? undefined : ed.overtime }; }
  const rr: Record<string, number> = {};
  for (const [id, v] of Object.entries(ed.rate)) { const r = base.get(id), b = id === LAB ? gangRate(project) / HOURS : r && rateHr(project, r); if (b != null && r2(v) !== r2(b)) rr[id] = r2(v * HOURS); }
  if (Object.keys(rr).length) lv.resRate = rr;
  if (Object.keys(ed.mat).length) lv.materials = { ...ed.mat };
  if (Object.keys(ed.lead).length) lv.lead = { ...ed.lead };
  if (Object.keys(ed.prod).length) lv.rates = { ...ed.prod };
  return lv;
}

export function editorFromLevers(project: Record<string, any>, levers: ScenarioLevers = {}, name = '', describe = ''): ScenarioEditorState {
  const ed = editorFor(project, { name, describe });
  ed.avail = { ...(levers.caps || {}) };
  ed.limit = levers.workforceLimit ?? null;
  ed.saturate = !!levers.saturate;
  ed.locked = Array.isArray(levers.locked) ? [...levers.locked] : [];
  ed.overtime = levers.overtime ? (levers.overtime.res || '*') : null;
  for (const [id, v] of Object.entries(levers.resRate || {})) ed.rate[id] = r2(v / HOURS);
  ed.mat = { ...(levers.materials || {}) }; ed.lead = { ...(levers.lead || {}) }; ed.prod = { ...(levers.rates || {}) };
  return ed;
}

type MapKey = 'avail' | 'rate' | 'mat' | 'lead' | 'prod';

export function editorReduce(project: Record<string, any>, ed: ScenarioEditorState, a: EditorAction): ScenarioEditorState {
  const bad = (reason: string): ScenarioEditorState => ({ ...ed, error: reason }), ok = (patch: Partial<ScenarioEditorState>): ScenarioEditorState => ({ ...ed, ...patch, error: '' });
  const put = (key: MapKey, id: string, v: number | null): ScenarioEditorState => { const m = { ...ed[key] }; if (v == null) delete m[id]; else m[id] = v; return ok({ [key]: m }); };
  switch (a.type) {
    case 'name': return ok({ name: String(a.value) });
    case 'describe': return ok({ describe: String(a.value) });
    case 'from-settings': return ok({ describe: describeFromSettings(project, ed, a.lang) });
    case 'reset': return editorFor(project, { name: ed.name });
    case 'saturate': return ok({ saturate: !!a.value });
    case 'lock': { const cur = ed.locked || [], id = a.id!; return ok({ locked: cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id] }); }
    case 'overtime': return otFactor(project) || !a.value ? ok({ overtime: (a.value as string) || null }) : bad('this calendar already works every day: no overtime day to add');
    case 'limit': { const v = num(a.value); return v == null ? ok({ limit: null }) : Number.isInteger(v) && v >= 1 ? ok({ limit: v }) : bad('a workforce limit is a whole number of crews, 1 or more'); }
    case 'avail': { const v = num(a.value); return v == null ? put('avail', a.id!, null) : Number.isInteger(v) && v >= 1 ? put('avail', a.id!, v) : bad('# available is a whole number, 1 or more'); }
    case 'rate': { const v = num(a.value); return v == null ? put('rate', a.id!, null) : v >= 0 && Number.isFinite(v) ? put('rate', a.id!, v) : bad('a rate is a number, 0 or more'); }
    case 'mat': { const v = num(a.value); return v == null ? put('mat', a.id!, null) : v >= 0 && Number.isFinite(v) ? put('mat', a.id!, v) : bad('a stock is a number, 0 or more'); }
    case 'lead': { const v = num(a.value); return v == null ? put('lead', a.id!, null) : Number.isInteger(v) && v >= 0 ? put('lead', a.id!, v) : bad('a lead time is a whole number of days, 0 or more'); }
    case 'prod': { const v = num(a.value); return v == null ? put('prod', a.id!, null) : v > 0 && Number.isFinite(v) ? put('prod', a.id!, v) : bad('a production rate is a number above 0'); }
    case 'text': {
      const w = whatIfFromText(project, a.value);
      return w.levers ? { ...editorFromLevers(project, w.levers, ed.name || w.name, ed.describe || w.describe) } : bad(w.reason);
    }
    default: return ed;
  }
}

/** is the editor at the base plan (nothing differs)? */
export const isBase = (project: Record<string, any>, ed: ScenarioEditorState): boolean => !Object.keys(leversOf(project, ed)).length;

// G39: deterministic text for "Describe from settings". Explore stores no objective on a scenario (the search objective is not a setting),
// so the sentence does not name one. The calendar difference the editor stores is overtime; the constraints it stores are the workforce limit and lead time.
const SAY = {
  en: {
    same: 'Matches the base plan.',
    sat: (names: string) => (names ? `Saturate all resources except ${names}.` : 'Saturate all resources.'),
    avail: (n: string, v: number, b: number) => `${n} available ${v} (base ${b}).`,
    limit: (n: number) => `Workforce limit ${n}.`,
    ot: (n: string) => `Overtime on ${n}.`,
    otAll: () => 'Overtime on every crew.',
    rate: (n: string, v: number) => `${n} rate ${v} per hour.`,
    mat: (n: string, v: number) => `${n} stock ${v}.`,
    lead: (n: string, v: number) => `${n} lead time ${v} days.`,
    prod: (n: string, v: number) => `${n} production rate ${v}.`,
  },
  id: {
    same: 'Sama dengan rencana dasar.',
    sat: (names: string) => (names ? `Jenuhkan semua sumber daya kecuali ${names}.` : 'Jenuhkan semua sumber daya.'),
    avail: (n: string, v: number, b: number) => `${n} tersedia ${v} (dasar ${b}).`,
    limit: (n: number) => `Batas tenaga kerja ${n}.`,
    ot: (n: string) => `Lembur pada ${n}.`,
    otAll: () => 'Lembur pada setiap kru.',
    rate: (n: string, v: number) => `Tarif ${n} ${v} per jam.`,
    mat: (n: string, v: number) => `Stok ${n} ${v}.`,
    lead: (n: string, v: number) => `Waktu tunggu ${n} ${v} hari.`,
    prod: (n: string, v: number) => `Laju produksi ${n} ${v}.`,
  },
};

export function describeFromSettings(project: Record<string, any>, ed: ScenarioEditorState, lang = 'en'): string {
  const say = SAY[lang === 'id' ? 'id' : 'en'], lv = leversOf(project, ed), res: Record<string, any>[] = project.resources || [];
  const nameOf = (id: string): string => (id === LAB ? 'Labour crew' : ((res.find(r => r.id === id) || {}).name || id));
  const bits: string[] = [];
  if (lv.saturate) bits.push(say.sat(lockedNames(res, ed.locked).join(', ')));
  if (lv.workforceLimit != null) bits.push(say.limit(lv.workforceLimit));
  for (const id of Object.keys(lv.caps || {}).sort()) bits.push(say.avail(nameOf(id), lv.caps![id], res.find(r => r.id === id)!.cap));
  if (lv.overtime) bits.push(lv.overtime.res ? say.ot(nameOf(lv.overtime.res)) : say.otAll());
  for (const id of Object.keys(lv.resRate || {}).sort()) bits.push(say.rate(nameOf(id), r2(lv.resRate![id] / HOURS)));
  for (const id of Object.keys(lv.materials || {}).sort()) bits.push(say.mat(id, lv.materials![id]));
  for (const id of Object.keys(lv.lead || {}).sort()) bits.push(say.lead(id, lv.lead![id]));
  for (const id of Object.keys(lv.rates || {}).sort()) bits.push(say.prod(id, lv.rates![id]));
  return bits.join(' ') || say.same;
}
