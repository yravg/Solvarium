// IFC / BIM 3D step 5 (board BM05, matrix BIM-040 to BIM-043): links between schedule activities and model elements, pure.
import { groupKey } from '../workspace/logic/ifcBind.ts';
import { elementCounts as countsOf } from './counts.js';
export { countsOf };

export interface LinkSpatialNode {
  id: number;
  type?: string;
  name?: string;
  children?: LinkSpatialNode[];
}

export interface LinkElement {
  id: number;
  guid?: string;
  cls?: string;
  name?: string;
  family?: string;
}

export interface LinkActivity {
  id: string;
  name?: string;
}

export interface LinkProject {
  activities?: LinkActivity[];
  ext?: {
    F12?: { ifc?: { bind?: Record<string, string> } };
    F187?: { links?: Record<string, string> };
  };
}

export interface LinksResult {
  byId: Map<any, string>;
  store: Record<string, string>;
  fromF12: number;
  stale: string[];
  gone: string[];
}

export const RULE_FIELDS: string[] = ['Class word', 'Level', 'Family', 'Element name'];
export type RuleField = string;
export const RULE_OPS: string[] = ['contains', 'starts with', 'ends with'];
export type RuleOp = string;

export interface LinkRuleCondition {
  field: string;
  op: string;
}

export interface RulePreviewRow {
  id: string;
  name?: string;
  ids: number[];
}

export interface RulePreviewResult {
  rows: RulePreviewRow[];
  unmatched: Array<{ id: string; name?: string }>;
  ambiguous: number;
  total: number;
}

const f12Of = (project: LinkProject | null | undefined) => (project && project.ext && project.ext.F12 && project.ext.F12.ifc) || null;
const ownOf = (project: LinkProject | null | undefined) => (project && project.ext && project.ext.F187 && project.ext.F187.links) || null;

export function levelsOf(spatial: any): Map<any, string> {
  const out = new Map<number, string>();
  const walk = (n: LinkSpatialNode, lvl: string): void => {
    const storey = /storey/i.test(n.type || ''), here = storey ? (n.name || n.type || '') : lvl;
    if (here && !storey) out.set(n.id, here);
    for (const c of n.children || []) walk(c, here);
  };
  if (spatial) walk(spatial, '');
  return out;
}

export function linksOf(project: any, index: any): LinksResult {
  const acts = new Set<string>(((project && project.activities) || []).map((a: any) => a.id));
  const own = ownOf(project);
  const byGuid = new Map<string, any>((index || []).filter((e: any) => !!e.guid).map((e: any) => [e.guid, e]));
  const store: Record<string, string> = own ? { ...own } : {};
  let fromF12 = 0;
  if (!own) {
    const old = f12Of(project), bind = (old && old.bind) || {};
    for (const e of index || []) {
      const a = e.guid && bind[groupKey(e.cls, e.name)];
      if (a && e.guid) { store[e.guid] = a; fromF12++; }
    }
  }
  const byId = new Map<any, string>(), stale: string[] = [], gone: string[] = [];
  for (const [g, a] of Object.entries(store)) {
    const e = byGuid.get(g);
    if (!e) { stale.push(g); continue; }
    if (!acts.has(a)) { gone.push(g); continue; }
    byId.set(e.id, a);
  }
  return { byId, store, fromF12, stale, gone };
}

export function linkTo(store: any, guids: Iterable<string>, act: string): { links: Record<string, string>; moved: number } {
  const next = { ...store };
  let moved = 0;
  for (const g of guids) {
    if (next[g] && next[g] !== act) moved++;
    next[g] = act;
  }
  return { links: next, moved };
}

export function unlink(store: any, guids: Iterable<string>): { links: Record<string, string>; n: number } {
  const next = { ...store };
  let n = 0;
  for (const g of guids) if (next[g]) { delete next[g]; n++; }
  return { links: next, n };
}

const norm = (s: unknown): string =>
  String(s || '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map((w) => (w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w)).join(' ');

const fieldValues = (field: RuleField, e: LinkElement, levels: Map<number, string>): string[] => {
  if (field === 'Class word') return [norm(String(e.cls || '').replace(/^Ifc/, '').replace(/StandardCase$/, ''))];
  if (field === 'Family') return [norm(e.family)];
  if (field === 'Element name') return [norm(e.name)];
  const l = levels.get(e.id) || '', n = norm(l), m = n.match(/^([a-z])[a-z]* (\d+)$/);
  return m ? [n, m[1] + m[2]] : [n];
};

const test = (op: RuleOp, text: string, v: string): boolean =>
  !!v && (op === 'starts with' ? text === v || text.startsWith(v + ' ') : op === 'ends with' ? text === v || text.endsWith(' ' + v) : (' ' + text + ' ').includes(' ' + v + ' '));

export function previewRule(
  activities: any,
  index: any,
  levels: Map<any, string>,
  conds: LinkRuleCondition[] | null | undefined,
): RulePreviewResult {
  const cs = (conds || []).filter((c) => RULE_FIELDS.includes(c.field) && RULE_OPS.includes(c.op));
  const acts: Array<{ a: any; t: string }> = (activities || []).map((a: any) => ({ a, t: norm(a.name) }));
  const hit = new Map<string, number[]>(acts.map((x) => [x.a.id, []]));
  let ambiguous = 0;
  if (cs.length) for (const e of index || []) {
    const vs = cs.map((c) => fieldValues(c.field, e, levels));
    const who = acts.filter((x) => cs.every((c, i) => vs[i].some((v) => test(c.op, x.t, v))));
    if (who.length === 1) hit.get(who[0].a.id)!.push(e.id);
    else if (who.length > 1) ambiguous++;
  }
  const rows = acts.filter((x) => hit.get(x.a.id)!.length > 0).map((x) => ({ id: x.a.id, name: x.a.name, ids: hit.get(x.a.id)! }));
  return {
    rows,
    unmatched: acts.filter((x) => !hit.get(x.a.id)!.length).map((x) => ({ id: x.a.id, name: x.a.name })),
    ambiguous,
    total: rows.reduce((s, r) => s + r.ids.length, 0),
  };
}
