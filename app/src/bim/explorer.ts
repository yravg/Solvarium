// IFC / BIM 3D step 4 (board BM13): the Building Explorer trees, pure.

export const TABS: string[] = ['Elements', 'Spatial Structure', 'Systems', 'Workset Structure'];
export type ExplorerTab = string;

export interface ExplorerSystem {
  id: number;
  name?: string;
}

export interface ExplorerElement {
  id: number;
  cls: string;
  name?: string;
  family?: string;
  systems: ExplorerSystem[];
}

export interface SpatialNode {
  id: number;
  type: string;
  name?: string;
  guid?: string;
  children?: SpatialNode[];
}

export interface ExplorerNode {
  key: string;
  label: string;
  kind: string;
  id?: any;
  ids: any[];
  children: ExplorerNode[];
  [k: string]: any;
}

export interface ExplorerRow {
  node: ExplorerNode;
  depth: number;
}

export type ExplorerTreeResult = { root: ExplorerNode } | { empty: 'no_systems' | 'no_worksets' };

const byLabel = (a: ExplorerNode, b: ExplorerNode): number => a.label.localeCompare(b.label, undefined, { numeric: true });
const elLabel = (e: ExplorerElement): string => e.name || e.cls.replace(/^Ifc/, '') + ' #' + e.id;
const leaf = (key: string, e: ExplorerElement): ExplorerNode => ({ key, label: elLabel(e), kind: 'element', id: e.id, ids: [e.id], children: [] });
const group = (key: string, label: string, children: ExplorerNode[], kind: 'root' | 'group' = 'group'): ExplorerNode => ({
  key, label, kind, ids: children.flatMap((c) => c.ids), children,
});

interface NestBucket<T> {
  path: string;
  sub: Map<string, NestBucket<T>>;
  els: T[];
}

function nest<T extends ExplorerElement>(prefix: string, items: T[], levels: (e: T) => string[]): ExplorerNode[] {
  const top = new Map<string, NestBucket<T>>();
  for (const e of items) {
    let m = top;
    let g: NestBucket<T> | null = null;
    let path = prefix;
    for (const l of levels(e)) {
      path += '/' + l;
      if (!m.has(l)) m.set(l, { path, sub: new Map(), els: [] });
      g = m.get(l)!;
      m = g.sub;
    }
    if (g) g.els.push(e);
  }
  const out = (m: Map<string, NestBucket<T>>): ExplorerNode[] =>
    [...m.entries()].map(([l, g]) => group(g.path, l, [...out(g.sub), ...g.els.map((e) => leaf(g.path + '/' + e.id, e))])).sort(byLabel);
  return out(top);
}

export function buildTree(tab: ExplorerTab | string, { spatial, index }: { spatial?: SpatialNode | null; index: ExplorerElement[] }): ExplorerTreeResult {
  const byId = new Map(index.map((e) => [e.id, e]));
  if (tab === 'Elements') {
    return { root: group('e', 'Structure', nest('e', index, (e) => [e.cls.replace(/^Ifc/, ''), e.family || '(no family)']), 'root') };
  }
  if (tab === 'Spatial Structure') {
    const seen = new Set<number>();
    const walk = (n: SpatialNode, key: string): ExplorerNode => {
      const el = byId.get(n.id);
      if (el) { seen.add(n.id); return leaf(key, el); }
      return group(key, n.name || n.type.replace(/^Ifc/, ''), (n.children || []).map((c) => walk(c, key + '/' + c.id)));
    };
    const kids = spatial ? (spatial.children || []).map((c) => walk(c, 's/' + c.id)) : [];
    const loose = index.filter((e) => !seen.has(e.id));
    if (loose.length) kids.push(group('s/loose', 'Not in the spatial structure', loose.map((e) => leaf('s/loose/' + e.id, e))));
    return { root: group('s', (spatial && spatial.name) || 'Project', kids, 'root') };
  }
  if (tab === 'Systems') {
    const items = index.flatMap((e) => e.systems.map((s) => ({ ...e, sys: s.name || 'System #' + s.id })));
    if (!items.length) return { empty: 'no_systems' };
    return { root: group('y', 'Structure', nest('y', items, (e) => [e.sys]), 'root') };
  }
  return { empty: 'no_worksets' };
}

export function rows(root: any, open: Set<string>, filter = ''): any[] {
  const q = filter.trim().toLowerCase(), out: ExplorerRow[] = [], hit = new Map<string, boolean>();
  const match = (n: ExplorerNode): boolean => {
    if (!q) return true;
    if (!hit.has(n.key)) hit.set(n.key, n.label.toLowerCase().includes(q) || n.children.some(match));
    return hit.get(n.key)!;
  };
  const go = (n: ExplorerNode, depth: number): void => {
    if (!match(n)) return;
    out.push({ node: n, depth });
    if (n.children.length && (q || open.has(n.key))) for (const c of n.children) go(c, depth + 1);
  };
  go(root, 0);
  return out;
}

export const groupKeys = (root: any): string[] => {
  const k: string[] = [];
  const go = (n: ExplorerNode): void => { if (n.children.length) { k.push(n.key); n.children.forEach(go); } };
  go(root);
  return k;
};

export function dot(node: { ids: any[] }, hidden: Set<any>): 'visible' | 'partial' | 'hidden' {
  if (!hidden.size || !node.ids.length) return 'visible';
  let h = 0;
  for (const id of node.ids) if (hidden.has(id)) h++;
  return h === 0 ? 'visible' : h === node.ids.length ? 'hidden' : 'partial';
}
