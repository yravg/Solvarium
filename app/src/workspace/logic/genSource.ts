// Generated schedules and their source. Pure, no React.
//   compareSourceDates(rows, sourceDates, limit)  GEN-004: CPM dates against the dates the source document gave; rows = [{ id, name, start, finish }] ISO dates
//   differenceReply(diffs, lang)                  the list the agent adds to its reply after generation
//   withSourceRef(project, refs)                  GEN-007: refs { id: { doc, page, table } } -> activity.srcRef text + a note line, existing notes kept
//   instantiateTemplate(template, params)         GEN-006: a corporate template + project parameters -> { project activities, problems }
//     template = { name, params: [{ key, label, type: 'number'|'text', default, min, max }],
//                  activities: [{ id, name, dur: number | '=formula', preds: ['A'|{ id, type, lag }], repeat?: 'paramKey', req?, wbs? }] }
//     {key} inside a name is replaced by the parameter; a formula reads parameters by key; `repeat: 'floors'` makes N copies (id A_1..A_N), each
//     copy after the same activity of the previous copy, and links to the copies from other activities point at the first / last copy.
import { run as runFormula } from './formula.ts';

export interface SourceDateDiff {
  id: string;
  name: string;
  field: 'start' | 'finish';
  source: string;
  cpm: string;
  days: number;
}

export interface SourceRef {
  doc?: string;
  page?: string | number;
  table?: string;
}

export interface TemplateParamDef {
  key: string;
  label?: string;
  type: 'number' | 'text';
  default?: any;
  min?: number;
  max?: number;
}

export interface TemplateActivityDef {
  id: string;
  name: string;
  dur: number | string;
  preds?: Array<string | { id: string; type?: string; lag?: number }>;
  repeat?: string;
  req?: Record<string, number>;
  wbs?: string;
  cal?: string;
}

export interface ScheduleTemplateDef {
  name?: string;
  params?: TemplateParamDef[];
  activities: TemplateActivityDef[];
}

const MS = 86400000;
const dayOf = (iso: string): number => Math.round(Date.parse(iso + 'T00:00:00Z') / MS);
const isIso = (s: unknown): s is string => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && Number.isFinite(Date.parse(String(s)));

export function compareSourceDates(rows: Array<{ id: string; name: string; start?: string; finish?: string }> | null | undefined, sourceDates: Record<string, { start?: string; finish?: string }> | null | undefined, limit = 0): SourceDateDiff[] {
  const diffs: SourceDateDiff[] = [];
  for (const r of rows || []) {
    const s = sourceDates && sourceDates[r.id];
    if (!s) continue;
    for (const k of ['start', 'finish'] as const) {
      if (!isIso(s[k]) || !isIso(r[k])) continue;
      const d = dayOf(r[k]!) - dayOf(s[k]!);
      if (d) diffs.push({ id: r.id, name: r.name, field: k, source: s[k]!, cpm: r[k]!, days: d });
    }
  }
  diffs.sort((a, b) => Math.abs(b.days) - Math.abs(a.days) || (a.id < b.id ? -1 : 1));
  return limit > 0 ? diffs.slice(0, limit) : diffs;
}

export function differenceReply(diffs: SourceDateDiff[], lang = 'en'): string {
  const id = lang === 'id';
  if (!diffs.length) return id ? 'Tanggal CPM sama dengan tanggal di sumber.' : 'CPM dates match the dates in the source.';
  const head = id ? diffs.length + ' tanggal berbeda dari sumber:' : diffs.length + ' date' + (diffs.length === 1 ? '' : 's') + ' differ from the source:';
  return [head, ...diffs.map(d => '- ' + d.id + ' ' + d.field + ': ' + (id ? 'sumber ' : 'source ') + d.source + ', CPM ' + d.cpm + ' (' + (d.days > 0 ? '+' : '') + d.days + ' d)')].join('\n');
}

export function withSourceRef(project: any, refs: Record<string, SourceRef> | null | undefined): any {
  const text = (r: SourceRef): string => [r.doc, r.page != null && r.page !== '' ? 'p. ' + r.page : '', r.table ? 'table ' + r.table : ''].filter(Boolean).join(', ');
  return { ...project, activities: project.activities.map((a: any) => {
    const r = refs && refs[a.id]; if (!r || !(r.doc || r.page || r.table)) return a;
    const t = text(r), line = 'Source: ' + t;
    return { ...a, srcRef: t, note: a.note && !a.note.includes(line) ? a.note + '\n' + line : a.note || line };
  }) };
}

function paramValues(template: ScheduleTemplateDef, params: Record<string, any> | null | undefined): { out: Record<string, any>; problems: any[] } {
  const out: Record<string, any> = {}, problems: any[] = [];
  for (const d of template.params || []) {
    let v = params && params[d.key] != null && params[d.key] !== '' ? params[d.key] : d.default;
    if (d.type === 'number') {
      v = +v;
      if (!Number.isFinite(v)) { problems.push({ kind: 'param', key: d.key }); v = +d.default || 0; }
      if (d.min != null && v < d.min) { problems.push({ kind: 'min', key: d.key }); v = d.min; }
      if (d.max != null && v > d.max) { problems.push({ kind: 'max', key: d.key }); v = d.max; }
    } else v = String(v ?? '');
    out[d.key] = v;
  }
  return { out, problems };
}

export function instantiateTemplate(template: ScheduleTemplateDef, params?: Record<string, any> | null): { name: string; activities: any[]; params: Record<string, any>; problems: any[] } {
  const { out: P, problems } = paramValues(template, params);
  const fill = (s: string): string => String(s).replace(/\{(\w+)\}/g, (m, k) => (k in P ? String(P[k]) : m));
  const dur = (d: number | string): number => {
    if (typeof d === 'number') return d;
    const r: any = runFormula(String(d).replace(/^=/, ''), { get: (n: string) => P[n] });
    if (!r.ok || !Number.isFinite(+r.value)) { problems.push({ kind: 'formula', text: String(d) }); return 0; }
    return Math.max(0, Math.round(+r.value));
  };
  const copies = (a: TemplateActivityDef): number => (a.repeat ? Math.max(1, Math.min(200, Math.round(+P[a.repeat]) || 1)) : 1);
  const idOf = (a: TemplateActivityDef, i: number): string => (a.repeat ? a.id + '_' + i : a.id);
  const T = new Map<string, TemplateActivityDef>(template.activities.map(a => [a.id, a]));
  const acts: any[] = [];
  for (const a of template.activities) {
    const n = copies(a);
    for (let i = 1; i <= n; i++) {
      const preds: Array<{ id: string; type: string; lag: number }> = [];
      for (const p of a.preds || []) {
        const q = typeof p === 'string' ? { id: p } : p, src = T.get(q.id);
        if (!src) { problems.push({ kind: 'missing_pred', id: a.id, pred: q.id }); continue; }
        // a repeated activity follows the same-numbered copy of a repeated predecessor; anything else follows the last copy
        const pi = src.repeat ? (a.repeat && src.repeat === a.repeat ? i : copies(src)) : 0;
        preds.push({ id: idOf(src, pi), type: q.type || 'FS', lag: q.lag || 0 });
      }
      if (a.repeat && i > 1) preds.push({ id: idOf(a, i - 1), type: 'FS', lag: 0 });
      acts.push({ id: idOf(a, i), name: fill(a.name) + (a.repeat ? ' ' + i : ''), dur: dur(a.dur), preds, req: { ...(a.req || {}) }, wbs: a.wbs ? fill(a.wbs) : undefined, cal: a.cal || 'wd5' });
    }
  }
  return { name: fill(template.name || ''), activities: acts, params: P, problems };
}
