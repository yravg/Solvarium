// IFC / BIM 3D, B2 Selection Sets (board BM14; matrix BIM-020, BIM-021, BIM-130 to BIM-132, BIM-134), pure.

export const RULE_MODES: string[] = ['Inclusive', 'Intersect', 'Exclude'];
export type SetRuleMode = string;
export const SET_FIELDS: string[] = ['Category', 'Buildings', 'Property'];
export type SetField = string;
export const SET_OPS: Array<[string, string]> = [['contains', 'Contains'], ['equals', 'Equals'], ['starts', 'Starts With'], ['exists', 'Has Value']];
export type SetOp = string;
const KINDS = ['folder', 'set', 'smart'] as const;
export type SelectionSetKind = (typeof KINDS)[number];
const str = (x: unknown, n = 200): string => (typeof x === 'string' ? x.slice(0, n) : '');

export interface SelectionSetRule {
  mode: SetRuleMode;
  field: SetField;
  value: string;
  prop: string;
  op: SetOp;
}

export interface SelectionSet {
  id: string;
  kind: SelectionSetKind;
  name: string;
  desc: string;
  parent: string;
  guids: string[];
  rules: SelectionSetRule[];
  sig: string;
  locked: boolean;
}

export interface SelectionSetNode {
  key: string;
  label: string;
  kind: 'root' | 'group' | 'set';
  set?: SelectionSet;
  ids: any[];
  missing?: number;
  stale?: boolean;
  children: SelectionSetNode[];
}

export interface SetIndexElement {
  id: number;
  guid?: string;
  cls?: string;
}

function cleanRule(r: unknown): SelectionSetRule | null {
  if (!r || typeof r !== 'object') return null;
  const o = r as Record<string, unknown>;
  const mode = RULE_MODES.includes(o.mode as SetRuleMode) ? (o.mode as SetRuleMode) : 'Inclusive';
  const field = SET_FIELDS.includes(o.field as SetField) ? (o.field as SetField) : null;
  if (!field) return null;
  return {
    mode,
    field,
    value: str(o.value),
    prop: field === 'Property' ? str(o.prop) : '',
    op: field === 'Property' && SET_OPS.some((x) => x[0] === o.op) ? (o.op as SetOp) : 'equals',
  };
}

export function cleanSets(x: unknown): SelectionSet[] {
  const list = (Array.isArray(x) ? x : [])
    .filter((s): s is Record<string, unknown> & { id: string; kind: SelectionSetKind } =>
      !!s && typeof s === 'object' && typeof (s as Record<string, unknown>).id === 'string' && !!(s as Record<string, unknown>).id && KINDS.includes((s as Record<string, unknown>).kind as SelectionSetKind))
    .slice(0, 2000);
  const seen = new Set<string>(), out: SelectionSet[] = [];
  for (const s of list) {
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    out.push({
      id: s.id.slice(0, 40),
      kind: s.kind,
      name: str(s.name, 120) || 'Selection Set',
      desc: str(s.desc, 500),
      parent: str(s.parent, 40),
      guids: s.kind === 'folder' ? [] : (Array.isArray(s.guids) ? s.guids : []).filter((g): g is string => typeof g === 'string' && !!g).slice(0, 200000),
      rules: s.kind === 'smart' ? (Array.isArray(s.rules) ? s.rules : []).map(cleanRule).filter((r): r is SelectionSetRule => r !== null).slice(0, 50) : [],
      sig: str(s.sig, 40),
      locked: !!s.locked,
    });
  }
  const folders = new Set(out.filter((s) => s.kind === 'folder').map((s) => s.id));
  for (const s of out) if (s.parent && (!folders.has(s.parent) || s.parent === s.id)) s.parent = '';
  for (const s of out) {
    let p = s.parent, n = 0;
    while (p && n++ < out.length) p = (out.find((x) => x.id === p) || { parent: '' }).parent;
    if (p) s.parent = '';
  }
  return out;
}

export const setsOf = (project: { ext?: { F187?: { sets?: unknown } } } | null | undefined): SelectionSet[] =>
  cleanSets(project && project.ext && project.ext.F187 && project.ext.F187.sets);
const nextId = (sets: SelectionSet[]): string => 's' + (sets.reduce((m, s) => Math.max(m, Number(s.id.slice(1)) || 0), 0) + 1);
const under = (sets: SelectionSet[], id: string): Set<string> => {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const s of sets) if (s.parent && out.has(s.parent) && !out.has(s.id)) { out.add(s.id); grew = true; }
  }
  return out;
};

export function addSet(sets: any[], item: any): { sets: any[]; id: string } {
  const s = cleanSets([{ ...item, id: nextId(sets) }])[0];
  return { sets: [...sets, { ...s, parent: sets.some((x) => x.id === item.parent && x.kind === 'folder') ? (item.parent || '') : '' }], id: s.id };
}

export function editSet(sets: any[], id: string, patch: any): any[] {
  return sets.map((s) => (s.id === id ? { ...cleanSets([{ ...s, ...patch, id, kind: s.kind }])[0], parent: s.parent } : s));
}

export function removeSet(sets: any[], id: string): SelectionSet[] {
  const gone = under(sets, id);
  return sets.filter((s) => !gone.has(s.id));
}

export function moveSet(sets: any[], id: string, parent: string): any[] | null {
  if (parent && (under(sets, id).has(parent) || !sets.some((s) => s.id === parent && s.kind === 'folder'))) return null;
  return sets.map((s) => (s.id === id ? { ...s, parent: parent || '' } : s));
}

export function copySets(sets: any[], id: string): SelectionSet[] {
  const keep = under(sets, id);
  return sets.filter((s) => keep.has(s.id)).map((s) => ({ ...s, guids: [...s.guids], rules: s.rules.map((r: any) => ({ ...r })) }));
}

export function pasteSets(sets: any[], clip: any[] | null | undefined, parent: string): { sets: SelectionSet[]; id: string } {
  if (!clip || !clip.length) return { sets, id: '' };
  let n = Number(nextId(sets).slice(1));
  const ids = new Map(clip.map((s) => [s.id, 's' + n++])), top = clip[0];
  const add = clip.map((s) => ({
    ...s,
    id: ids.get(s.id)!,
    parent: s === top ? (sets.some((x) => x.id === parent && x.kind === 'folder') ? parent : '') : ids.get(s.parent) || '',
    name: s === top ? s.name + ' - Copy' : s.name,
    locked: false,
  }));
  return { sets: [...sets, ...add], id: ids.get(top.id)! };
}

export async function ruleIds(
  rules: any[] | null | undefined,
  { index, levels, find }: { index: any[]; levels: Map<any, string>; find: (ids: any[], q: { field: string; prop: string; op: string; value: string }) => Promise<any[]> },
): Promise<any[]> {
  let cur = new Set<number>();
  const all = index.map((e) => e.id);
  for (const r of rules || []) {
    const v = String(r.value || '').trim();
    const hit = r.field === 'Category' ? all.filter((_, i) => index[i].cls === v)
      : r.field === 'Buildings' ? all.filter((id) => levels.get(id) === v)
      : (r.op !== 'exists' && !v) || !String(r.prop || '').trim() ? [] : await find(all, { field: 'Property', prop: r.prop, op: r.op, value: v });
    const h = new Set(hit);
    if (r.mode === 'Intersect') cur = new Set([...cur].filter((id) => h.has(id)));
    else if (r.mode === 'Exclude') cur = new Set([...cur].filter((id) => !h.has(id)));
    else for (const id of h) cur.add(id);
  }
  return all.filter((id) => cur.has(id));
}

export function modelSig(index: SetIndexElement[] | null | undefined): string {
  let h = 5381;
  for (const e of index || []) for (const c of String(e.guid || e.id)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return (index || []).length + '-' + h.toString(36);
}

export function setTree(sets: any, index: any, sig: string): SelectionSetNode {
  const list: SelectionSet[] = Array.isArray(sets) ? sets : [];
  const byGuid = new Map<string, any>((index || []).filter((e: any) => !!e.guid).map((e: any) => [e.guid, e.id]));
  const node = (s: SelectionSet): SelectionSetNode => {
    if (s.kind === 'folder') {
      const children = list.filter((x) => x.parent === s.id).map(node);
      return { key: s.id, label: s.name, kind: 'group', set: s, ids: [...new Set(children.flatMap((c) => c.ids))], children };
    }
    const ids = s.guids.map((g) => byGuid.get(g)).filter((x): x is number => x != null);
    return { key: s.id, label: s.name, kind: 'set', set: s, ids, missing: s.guids.length - ids.length, stale: s.kind === 'smart' && s.sig !== sig, children: [] };
  };
  const children = list.filter((s) => !s.parent).map(node);
  return { key: 'root', label: 'Selection Sets', kind: 'root', ids: [...new Set(children.flatMap((c) => c.ids))], children };
}
