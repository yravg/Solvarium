// Intelligent Scheduling S3 (docs/roadmap/intelligent-scheduling.md; PRD rev B SOLIS-040 creation template, 042 default duration and naming, 044 wizard,
// 050 settings; boards IS01, IS06, IS07, IS08). Pure: the library kept on the project (ext.F194), the generate() input built from it and the BoQ
// (ext.F186), the preview, the cycle report and the project written through api.commit (one undo step, one full CPM).
//   lib = { methodologies: [m], zoneSets: [zs], scopeSets: [set], templates: [{ id, name, methodology, rules, allowEmpty? }], settings }
//   settingsOf(lib) / roundingTable(settings)        generator defaults (40 h, 8 h a day, joiner ' – ') and what each engine gets from hours
//   libraryOf(ext194, ext186) -> lib                 zone sets made in BoQ to zones join the library (an edited set of the same id wins)
//   checkTemplate(t, lib) -> { ok, errors }          known sets, each once, methodology items last, a level-1 rule only with groups
//   moveRule(t, i, d) -> t
//   buildInput(lib, boq, templateId, { dropLinks }) -> generate() input | { error }
//   treeOf(g, { perLevel }) -> [{ depth, text, more? }] the WBS tree the template gives (first `perLevel` children of each node)
//   previewRows(g, n) -> sample rows with zone path, qty, cost, links in and their origin (one of each origin first)
//   cycleReport(g) -> [{ names, links: [{ key, from, to, type, origin }] }]
//   writeGenerated(open, g, { template, at }) -> { ok, project } | { ok: false, error }   manual tasks of the open schedule are kept
//   genCounts(project) -> { tasks, leaf, relations, maxLevel, generated, manual, relinks }   the status bar counts (IS01)
//   genColours(project, by) -> Map(activity id -> colour)   by 'meth' (methodology item) or 'zone:<i>' (i-th zone of the path)
import { makeCalendar } from '../../engine/engine.js';
import { toDayProject } from './generate.ts';
import type { GenerateInput, GenerateResult, GeneratedDayProject, GeneratedLink, GenZoneSet } from './generate.ts';
import type { GenLibrary, GenTemplateDef } from './library.ts';
import type { BoqInput } from './costVersions.ts';
import type { ScopeItem, ScopeSetDef } from './scopeSets.ts';
import { toDays, toMinutes, lagToDays, pctLagHours } from './units.ts';

export interface GeneratorSettings {
  defaultHours: number;
  hoursPerDay: number;
  nameJoiner: string;
  colourBy: string;
}

export interface RoundingRow {
  label: string;
  hours: number;
  days: number;
  minutes: number;
}

export interface TreePreviewItem {
  depth: number;
  text: string;
  more?: number;
}

export interface PreviewRow {
  key: string;
  name: string;
  path: string;
  qty: number;
  cost: number;
  linksIn: number;
  origin: string;
  type: string;
}

export interface CycleReportEntry {
  names: Array<string | undefined>;
  rules: string[];
  links: Array<{ key: string; from: string | undefined; to: string | undefined; type: string; origin: string }>;
}

export interface GenCountsResult {
  tasks: number;
  leaf: number;
  relations: number;
  maxLevel: number;
  generated: number;
  manual: number;
  relinks: number;
}

export interface OpenProjectForWrite {
  name?: string;
  horizon?: number;
  defaultCal?: string;
  calendars?: Record<string, { horizon?: number; week?: number[]; day0?: number; [k: string]: unknown }>;
  activities?: Array<{ id: string; wbs?: string; preds?: Array<{ gen?: { origin?: string }; [k: string]: unknown }>; gen?: { key?: string; meth?: string; path?: string[]; [k: string]: unknown }; [k: string]: unknown }>;
  gen?: Record<string, unknown>;
  [k: string]: unknown;
}

export const DEFAULT_SETTINGS: GeneratorSettings = { defaultHours: 40, hoursPerDay: 8, nameJoiner: ' – ', colourBy: 'critical' };
export const PALETTE: string[] = ['#3E7CB1', '#2F6B4F', '#C88A2D', '#7D5BA6', '#B04A5A', '#4A8C8C', '#8C6D3E', '#5A6B8C'];

export function settingsOf(lib: { settings?: Partial<GeneratorSettings> } | null | undefined): GeneratorSettings {
  const s: GeneratorSettings = { ...DEFAULT_SETTINGS, ...((lib && lib.settings) || {}) };
  s.defaultHours = Math.max(0, +s.defaultHours || 0); s.hoursPerDay = +s.hoursPerDay > 0 ? +s.hoursPerDay : 8;
  return s;
}

export function roundingTable(settings?: Partial<GeneratorSettings>): RoundingRow[] {
  const s = settingsOf({ settings }), hpd = s.hoursPerDay;
  const row = (label: string, hours: number, lag?: boolean): RoundingRow => ({ label, hours, days: lag ? lagToDays(hours, hpd) : toDays(hours, hpd), minutes: toMinutes(hours) });
  return [row('default', s.defaultHours), row('6 h', 6), row('12 h', 12), row('30 % of ' + s.defaultHours + ' h', pctLagHours(30, s.defaultHours), true)];
}

export interface ResolvedGenLibrary {
  methodologies: NonNullable<GenLibrary['methodologies']>;
  zoneSets: NonNullable<GenLibrary['zoneSets']>;
  scopeSets: NonNullable<GenLibrary['scopeSets']>;
  templates: NonNullable<GenLibrary['templates']>;
  settings: Record<string, unknown>;
  [k: string]: unknown;
}

export function libraryOf(ext194: unknown, ext186?: unknown): ResolvedGenLibrary {
  const e194 = (ext194 && typeof ext194 === 'object' ? ext194 : {}) as Partial<GenLibrary>;
  const e186 = (ext186 && typeof ext186 === 'object' ? ext186 : {}) as { zoneSets?: GenZoneSet[] };
  const lib: ResolvedGenLibrary = { methodologies: [], zoneSets: [], scopeSets: [], templates: [], settings: {}, ...e194 };
  const mine = new Set(lib.zoneSets.map((z) => z.id));
  const fromBoq = (e186.zoneSets || []).filter((z) => !mine.has(z.id)).map((z) => ({ ...z, fromBoq: true }));
  return { ...lib, zoneSets: [...lib.zoneSets, ...fromBoq] };
}

export function checkTemplate(t: Partial<GenTemplateDef> | null | undefined, lib: GenLibrary): { ok: boolean; errors: string[] } {
  const errors: string[] = [], rules = (t && t.rules) || [], sets = new Map((lib.zoneSets || []).map((z) => [z.id, z]));
  const m = (lib.methodologies || []).find((x) => x.id === (t && t.methodology));
  if (!m) errors.push('no methodology chosen');
  const seen = new Set<string>();
  rules.forEach((r, i) => {
    if (r.kind === 'zone') { if (!sets.has(r.set)) errors.push('rule ' + (i + 1) + ': no zone set ' + r.set); if (seen.has(r.set)) errors.push('rule ' + (i + 1) + ': zone set ' + r.set + ' used twice'); seen.add(r.set); }
    else if (r.kind === 'meth' && r.level === 1) { if (m && !(m.items || []).some((x) => x.parent)) errors.push('rule ' + (i + 1) + ': the methodology has no level-1 groups'); }
    else if (!(r.kind === 'meth' && r.level === 2)) errors.push('rule ' + (i + 1) + ': unknown rule');
  });
  const last = rules[rules.length - 1];
  if (!last || last.kind !== 'meth' || last.level !== 2) errors.push('the last rule must be the methodology items');
  if (rules.filter((r) => r.kind === 'meth' && r.level === 2).length > 1) errors.push('the methodology items appear twice');
  return { ok: !errors.length, errors };
}

export function moveRule<T extends { rules: GenTemplateDef['rules'] }>(t: T, i: number, d: number): T {
  const rules = [...t.rules], j = i + d;
  if (j < 0 || j >= rules.length) return t;
  [rules[i], rules[j]] = [rules[j], rules[i]];
  return { ...t, rules };
}

export function buildInput(
  lib: GenLibrary,
  boq: BoqInput | null | undefined,
  templateId: string,
  { dropLinks = [] }: { dropLinks?: string[] } = {},
): GenerateInput | { error: string } {
  const t = (lib.templates || []).find((x) => x.id === templateId);
  if (!t) return { error: 'no template ' + templateId };
  if (!boq || !(boq.scope || []).length) return { error: 'no scope: open a BoQ in BoQ to zones first' };
  const chk = checkTemplate(t, lib);
  if (!chk.ok) return { error: chk.errors.join('; ') };
  const methodology = (lib.methodologies || []).find((x) => x.id === t.methodology);
  return {
    scope: boq.scope as ScopeItem[], costItems: boq.costItems || {}, methodology, zoneSets: lib.zoneSets, scopeSets: (lib.scopeSets || []) as ScopeSetDef[],
    template: { rules: t.rules, allowEmpty: !!t.allowEmpty }, settings: settingsOf(lib as { settings?: Partial<GeneratorSettings> }), dropLinks,
  };
}

export function treeOf(g: GenerateResult, { perLevel = 2 }: { perLevel?: number } = {}): TreePreviewItem[] {
  interface TreeNode { kids: Map<string, TreeNode> }
  const root: TreeNode = { kids: new Map() };
  for (const l of g.leaves) {
    let n = root;
    for (const part of [...(l.wbs ? l.wbs.split(' / ') : []), l.name]) { if (!n.kids.has(part)) n.kids.set(part, { kids: new Map() }); n = n.kids.get(part)!; }
  }
  const out: TreePreviewItem[] = [];
  const walk = (n: TreeNode, depth: number): void => {
    const ks = [...n.kids.keys()];
    ks.slice(0, perLevel).forEach((k) => { out.push({ depth, text: k }); walk(n.kids.get(k)!, depth + 1); });
    if (ks.length > perLevel) out.push({ depth, text: '…', more: ks.length - perLevel });
  };
  walk(root, 0);
  return out;
}

export function previewRows(g: GenerateResult, n = 6): PreviewRow[] {
  const into = new Map<string, GeneratedLink[]>();
  for (const l of g.links) { if (!into.has(l.to)) into.set(l.to, []); into.get(l.to)!.push(l); }
  const rows: PreviewRow[] = g.leaves.map((l) => {
    const ins = into.get(l.key) || [], o = ins.find((x) => x.origin === 'relink') || ins.find((x) => x.origin === 'constructive') || ins[0];
    return { key: l.key, name: l.name, path: l.wbs, qty: l.qty, cost: l.cost, linksIn: ins.length, origin: o ? o.origin : '', type: o ? o.type : '' };
  });
  const pick: PreviewRow[] = [], seen = new Set<string>();
  for (const want of ['', 'methodology', 'constructive', 'relink', 'zone']) { const r = rows.find((x) => x.origin === want && !seen.has(x.key)); if (r) { pick.push(r); seen.add(r.key); } }
  for (const r of rows) { if (pick.length >= n) break; if (!seen.has(r.key)) { pick.push(r); seen.add(r.key); } }
  return pick.slice(0, n);
}

export function cycleReport(g: GenerateResult): CycleReportEntry[] {
  const name = new Map(g.leaves.map((l) => [l.key, l.name]));
  return g.cycles.map((c) => {
    const inside = new Set(c.keys);
    const links = g.links.filter((l) => inside.has(l.from) && inside.has(l.to)).map((l) => ({ key: l.key, from: name.get(l.from), to: name.get(l.to), type: l.type, origin: l.origin }));
    return { names: c.keys.map((k) => name.get(k)), rules: c.rules, links };
  });
}

export function writeGenerated(
  open: OpenProjectForWrite | null | undefined,
  g: GenerateResult | null | undefined,
  { template = '', at = '' }: { template?: string; at?: string } = {},
): { ok: true; project: GeneratedDayProject | OpenProjectForWrite } | { ok: false; error: string } {
  if (!g || !g.ok) return { ok: false, error: 'the generation has a cycle: fix it first' };
  const gp = toDayProject(g, { name: (open && open.name) || 'Generated schedule' });
  gp.gen = { ...gp.gen, template, at };
  if (!open) return { ok: true, project: gp };
  if ((open.activities || []).some((a) => a.gen && a.gen.key)) return { ok: false, error: 'this schedule was generated already: use Regenerate' };
  const manual = open.activities || [], used = new Set(manual.map((a) => a.id)), rename = new Map<string, string>();
  let n = 0;
  for (const a of gp.activities) { let id: string; do id = 'G' + ++n; while (used.has(id)); rename.set(a.id, id); }
  const H = Math.max(open.horizon || 0, gp.horizon), dc = open.calendars && open.defaultCal ? open.calendars[open.defaultCal] : undefined;
  let calendars: Record<string, unknown> = open.calendars || {}, cal = open.defaultCal || 'gen5';
  if (!dc || (dc.horizon != null && dc.horizon < H)) {
    cal = 'gen5';
    calendars = { ...calendars, gen5: makeCalendar('gen5', 'Mon-Fri (generator)', (dc && dc.week) || [1, 1, 1, 1, 1, 0, 0], (dc && dc.day0) || 0, H) };
  }
  const acts = gp.activities.map((a) => ({ ...a, id: rename.get(a.id)!, cal, preds: a.preds.map((p) => ({ ...p, id: rename.get(p.id)! })) }));
  return { ok: true, project: { ...open, horizon: H, calendars: calendars as OpenProjectForWrite['calendars'], defaultCal: open.defaultCal || cal, activities: [...manual, ...acts], gen: gp.gen } };
}

export function genCounts(project: OpenProjectForWrite | null | undefined): GenCountsResult {
  const acts = (project && project.activities) || [], nodes = new Set<string>();
  let depth = 0;
  for (const a of acts) { const parts = a.wbs ? String(a.wbs).split(' / ') : []; depth = Math.max(depth, parts.length); parts.forEach((_, i) => nodes.add(parts.slice(0, i + 1).join(' / '))); }
  const preds = acts.flatMap((a) => a.preds || []), generated = acts.filter((a) => a.gen && a.gen.key).length;
  return {
    tasks: acts.length + nodes.size, leaf: acts.length, relations: preds.length, maxLevel: depth + 1, generated, manual: acts.length - generated,
    relinks: preds.filter((p) => p.gen && p.gen.origin === 'relink').length,
  };
}

export function genColours(project: OpenProjectForWrite | null | undefined, by = 'meth'): Map<string, string> {
  const out = new Map<string, string>(), idx = new Map<string, string>();
  const keyOf = (a: NonNullable<OpenProjectForWrite['activities']>[number]): string | null | undefined =>
    (!a.gen ? null : by === 'meth' ? a.gen.meth : by.startsWith('zone:') ? (a.gen.path || [])[+by.slice(5)] : null);
  for (const a of (project && project.activities) || []) {
    const k = keyOf(a);
    if (k == null) continue;
    if (!idx.has(k)) idx.set(k, PALETTE[idx.size % PALETTE.length]);
    out.set(a.id, idx.get(k)!);
  }
  return out;
}
