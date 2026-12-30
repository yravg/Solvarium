// GEN-006 template picker: the corporate templates a planner can fill from project parameters. Pure, no React.
//   TEMPLATES                                 the built-in templates (genSource.instantiateTemplate format)
//   readTemplate(text)                        a template file (JSON) -> { template } (a clean copy) | { error } in words; nothing unchecked is kept
//   listTemplates(storage) / saveTemplate     built-in + the planner's own, kept in this browser (KEY)
//   buildTemplate(E, template, params, answers, today)   -> the same result as scheduleBuilder.generate: { spec, project, problems, finish, ... },
//                                             so the builder preview and Accept (openBuilt) take it unchanged
import { instantiateTemplate, type ScheduleTemplateDef, type TemplateParamDef, type TemplateActivityDef } from './genSource.ts';
import { checkSpec } from '../../agent/scheduleBuilder.js';
import { scheduleApi } from '../../agent/scheduleApi.ts';

export interface StoredTemplate extends ScheduleTemplateDef {
  name: string;
  workdays?: number;
  params: TemplateParamDef[];
  activities: TemplateActivityDef[];
}

export const KEY = 'airl.templates.v1';
const MAX_ACTS = 2000, MAX_REPEATED = 50, MAX_OWN = 20, LINKS = ['FS', 'SS', 'FF', 'SF'];
const num = (key: string, label: string, def: number, min: number, max: number): TemplateParamDef => ({ key, label, type: 'number', default: def, min, max });

export const TEMPLATES: StoredTemplate[] = [
  { name: 'Multi-storey building, {floors} floors', workdays: 6,
    params: [num('floors', 'Floors', 5, 1, 60), num('cycle', 'Structure days per floor', 7, 3, 30), num('fitout', 'Fit-out days per floor', 10, 3, 60)],
    activities: [
      { id: 'MOB', name: 'Mobilise and site setup', dur: 5, wbs: 'Preliminaries', req: { Labour: 4 } },
      { id: 'FND', name: 'Excavation and foundations', dur: '=15+floors', preds: ['MOB'], wbs: 'Substructure', req: { Labour: 8, Excavator: 2 } },
      { id: 'STR', name: 'Structure floor', dur: '=cycle', preds: ['FND'], repeat: 'floors', wbs: 'Structure', req: { 'Formwork crew': 2, Labour: 6 } },
      { id: 'ROOF', name: 'Roof and waterproofing', dur: 8, preds: ['STR'], wbs: 'Structure', req: { Labour: 4 } },
      { id: 'ENV', name: 'Envelope floor', dur: '=ceil(cycle*0.8)', preds: [{ id: 'STR', type: 'FS', lag: 2 }], repeat: 'floors', wbs: 'Envelope', req: { 'Facade crew': 1 } },
      { id: 'FIT', name: 'Fit-out and services floor', dur: '=fitout', preds: ['ENV'], repeat: 'floors', wbs: 'Fit-out', req: { 'MEP crew': 2, Labour: 4 } },
      { id: 'COM', name: 'Testing and commissioning', dur: '=5+ceil(floors/2)', preds: ['FIT', 'ROOF'], wbs: 'Handover', req: { 'MEP crew': 2 } },
      { id: 'HO', name: 'Handover', dur: 0, preds: ['COM'], wbs: 'Handover' },
    ] },
  { name: 'Pipeline, {km} km', workdays: 6,
    params: [num('km', 'Length (km)', 12, 1, 150), num('rate', 'Laying rate (m per day)', 300, 50, 2000), { key: 'area', label: 'Area name', type: 'text', default: 'Section' }],
    activities: [
      { id: 'MOB', name: 'Mobilise spread', dur: 10, wbs: 'Preliminaries', req: { Labour: 6 } },
      { id: 'ROW', name: '{area} right of way km', dur: '=ceil(1000/rate/2)', preds: ['MOB'], repeat: 'km', wbs: 'Right of way', req: { Excavator: 1 } },
      { id: 'STRG', name: '{area} stringing km', dur: '=ceil(1000/rate/2)', preds: [{ id: 'ROW', type: 'FS', lag: 1 }], repeat: 'km', wbs: 'Pipe', req: { Sideboom: 1 } },
      { id: 'WELD', name: '{area} welding km', dur: '=ceil(1000/rate)', preds: ['STRG'], repeat: 'km', wbs: 'Pipe', req: { 'Welding crew': 1 } },
      { id: 'LOW', name: '{area} lowering and backfill km', dur: '=ceil(1000/rate)', preds: [{ id: 'WELD', type: 'FS', lag: 1 }], repeat: 'km', wbs: 'Pipe', req: { Sideboom: 1, Excavator: 1 } },
      { id: 'HYD', name: 'Hydrotest', dur: '=5+ceil(km/10)', preds: ['LOW'], wbs: 'Testing', req: { Labour: 4 } },
      { id: 'REI', name: 'Reinstatement', dur: '=ceil(km/2)', preds: ['LOW'], wbs: 'Testing', req: { Excavator: 1 } },
      { id: 'HO', name: 'Handover', dur: 0, preds: ['HYD', 'REI'], wbs: 'Testing' },
    ] },
];

const text = (v: unknown, n: number): string => (typeof v === 'string' ? v.slice(0, n) : '');
export function readTemplate(raw: string): { template: StoredTemplate; error?: undefined } | { error: string; template?: undefined } {
  let t: any = null; try { t = JSON.parse(raw); } catch { return { error: 'The file is not JSON.' }; }
  if (!t || typeof t !== 'object' || Array.isArray(t)) return { error: 'A template is one JSON object with a name, params and activities.' };
  const params = t.params == null ? [] : t.params, acts = t.activities;
  if (!Array.isArray(params) || params.length > 40) return { error: 'params must be a list of at most 40 parameters.' };
  if (!Array.isArray(acts) || !acts.length || acts.length > MAX_ACTS) return { error: 'A template needs 1 to ' + MAX_ACTS + ' activities.' };
  if (acts.filter((a: any) => a && a.repeat != null).length > MAX_REPEATED) return { error: 'At most ' + MAX_REPEATED + ' activities can repeat.' };
  const keys = new Set<string>(), ids = new Set<string>(), P: TemplateParamDef[] = [], A: TemplateActivityDef[] = [];
  for (const p of params) {
    if (!p || typeof p.key !== 'string' || !/^\w{1,30}$/.test(p.key) || keys.has(p.key) || !['number', 'text'].includes(p.type)) {
      return { error: 'Each parameter needs its own key (letters, digits, _) and the type number or text.' };
    }
    keys.add(p.key);
    const n = p.type === 'number', lim = (v: unknown): number | undefined => (n && typeof v === 'number' && Number.isFinite(v) ? v : undefined);
    P.push({ key: p.key, label: text(p.label, 60) || p.key, type: p.type, default: n ? (Number.isFinite(+p.default) ? +p.default : 0) : text(p.default, 80), min: lim(p.min), max: lim(p.max) });
  }
  for (const a of acts) {
    const id = a && typeof a.id === 'string' ? a.id : '';
    if (!/^[\w.-]{1,30}$/.test(id) || ids.has(id)) return { error: 'Activity ID "' + id.slice(0, 30) + '" is missing, not plain (letters, digits, . _ -) or used twice.' };
    ids.add(id);
    if (!text(a.name, 200)) return { error: id + ': the activity needs a name.' };
    if (!(Number.isInteger(a.dur) && a.dur >= 0 && a.dur <= 10000) && !(typeof a.dur === 'string' && /^=.{1,200}$/.test(a.dur))) {
      return { error: id + ': the duration is a whole number of days or a formula that starts with =.' };
    }
    if (a.repeat != null && !P.some(p => p.key === a.repeat && p.type === 'number')) return { error: id + ': repeat must name a number parameter.' };
    if (a.preds != null && !Array.isArray(a.preds)) return { error: id + ': preds must be a list.' };
    const preds: Array<{ id: string; type: string; lag: number }> = [];
    for (const p of a.preds || []) {
      const q = typeof p === 'string' ? { id: p } : p;
      if (!q || typeof q.id !== 'string' || (q.type != null && !LINKS.includes(q.type)) || (q.lag != null && !Number.isInteger(q.lag))) {
        return { error: id + ': a predecessor is an activity ID, or { id, type: FS / SS / FF / SF, lag: whole days }.' };
      }
      preds.push({ id: q.id.slice(0, 30), type: q.type || 'FS', lag: q.lag || 0 });
    }
    const req: Record<string, number> = {};
    for (const [k, v] of Object.entries(a.req && typeof a.req === 'object' ? a.req : {})) if (Number.isFinite(+(v as number)) && +(v as number) > 0) req[k.slice(0, 60)] = +(v as number);
    A.push({ id, name: text(a.name, 200), dur: a.dur, preds, req, ...(a.repeat != null ? { repeat: a.repeat } : {}), ...(text(a.wbs, 120) ? { wbs: text(a.wbs, 120) } : {}) });
  }
  return { template: { name: text(t.name, 120) || 'Template', ...([5, 6, 7].includes(t.workdays) ? { workdays: t.workdays } : {}), params: P, activities: A } };
}

// ponytail: the planner's own templates live in this browser (localStorage); an organisation-wide library is a 'setting' record on the server when asked for
const own = (storage: Pick<Storage, 'getItem'>): StoredTemplate[] => { try { const v = JSON.parse(storage.getItem(KEY) || '[]'); return Array.isArray(v) ? v.filter((t: any) => t && Array.isArray(t.activities)) : []; } catch { return []; } };
export const listTemplates = (storage: Pick<Storage, 'getItem'>): StoredTemplate[] => [...TEMPLATES, ...own(storage)];
export function saveTemplate(storage: Pick<Storage, 'getItem' | 'setItem'>, template: StoredTemplate): void {
  storage.setItem(KEY, JSON.stringify([...own(storage).filter(t => t.name !== template.name), template].slice(-MAX_OWN)));
}

export function buildTemplate(E: any, template: any, params: Record<string, any>, answers?: Record<string, any>, today?: string): any {
  const r = instantiateTemplate(template as StoredTemplate, params), label = (k: string): string => ((template.params || []).find((p: any) => p.key === k) || {}).label || k;
  const spec = { name: r.name, workdays: template.workdays, activities: r.activities.map(a => ({ id: a.id, name: a.name, dur: a.dur, wbs: a.wbs, preds: a.preds,
    resources: Object.entries(a.req).map(([name, qty]) => ({ name, qty })) })) };
  const c = checkSpec(scheduleApi({ E }), spec, answers || {}, today);
  return { spec, ...c, problems: [...r.problems.map((p: any) => ({ kind: p.kind, id: p.key ? label(p.key) : p.text || p.id, pred: p.pred })), ...c.problems], source: 'template' };
}
