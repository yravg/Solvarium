// IFC / BIM 3D step 4 (board BM13): the Building Explorer trees, pure. Input: engine.js spatialTree(model) and elementIndex(model, ids)
// for the elements that have geometry. A node is { key, label, kind: 'root' | 'group' | 'element', id?, ids, children }: ids = every
// element under it (an element row holds itself). buildTree(tab, data) -> { root } or { empty: reason key }.
export const TABS = ['Elements', 'Spatial Structure', 'Systems', 'Workset Structure'];

const byLabel = (a, b) => a.label.localeCompare(b.label, undefined, { numeric: true });
const elLabel = (e) => e.name || e.cls.replace(/^Ifc/, '') + ' #' + e.id;
const leaf = (key, e) => ({ key, label: elLabel(e), kind: 'element', id: e.id, ids: [e.id], children: [] });
const group = (key, label, children, kind = 'group') => ({ key, label, kind, ids: children.flatMap(c => c.ids), children });

/** Nested groups from the labels per element (levels(e) -> [label, ...]): sorted group nodes with element leaves at the last level. */
function nest(prefix, items, levels) {
  const top = new Map();
  for (const e of items) {
    let m = top, g = null, path = prefix;
    for (const l of levels(e)) {
      path += '/' + l;
      if (!m.has(l)) m.set(l, { path, sub: new Map(), els: [] });
      g = m.get(l); m = g.sub;
    }
    g.els.push(e);
  }
  const out = (m) => [...m.entries()].map(([l, g]) => group(g.path, l, [...out(g.sub), ...g.els.map(e => leaf(g.path + '/' + e.id, e))])).sort(byLabel);
  return out(top);
}

export function buildTree(tab, { spatial, index }) {
  const byId = new Map(index.map(e => [e.id, e]));
  if (tab === 'Elements') {
    return { root: group('e', 'Structure', nest('e', index, (e) => [e.cls.replace(/^Ifc/, ''), e.family || '(no family)']), 'root') };
  }
  if (tab === 'Spatial Structure') {
    const seen = new Set();
    const walk = (n, key) => {
      if (byId.has(n.id)) { seen.add(n.id); return leaf(key, byId.get(n.id)); }
      return group(key, n.name || n.type.replace(/^Ifc/, ''), (n.children || []).map(c => walk(c, key + '/' + c.id)));
    };
    const kids = spatial ? (spatial.children || []).map(c => walk(c, 's/' + c.id)) : [];
    const loose = index.filter(e => !seen.has(e.id));
    if (loose.length) kids.push(group('s/loose', 'Not in the spatial structure', loose.map(e => leaf('s/loose/' + e.id, e))));
    return { root: group('s', (spatial && spatial.name) || 'Project', kids, 'root') };
  }
  if (tab === 'Systems') {
    const items = index.flatMap(e => e.systems.map(s => ({ ...e, sys: s.name || 'System #' + s.id })));
    if (!items.length) return { empty: 'no_systems' };
    return { root: group('y', 'Structure', nest('y', items, (e) => [e.sys]), 'root') };
  }
  // shortcut: IFC has no worksets; an authoring tool may export them as a property. Read that property when a real model shows one.
  return { empty: 'no_worksets' };
}

/** Visible rows, depth first: open = Set of group keys; a filter opens every path to a match and hides the rest. */
export function rows(root, open, filter = '') {
  const q = filter.trim().toLowerCase(), out = [], hit = new Map();
  const match = (n) => {
    if (!q) return true;
    if (!hit.has(n.key)) hit.set(n.key, n.label.toLowerCase().includes(q) || n.children.some(match));
    return hit.get(n.key);
  };
  const go = (n, depth) => {
    if (!match(n)) return;
    out.push({ node: n, depth });
    if (n.children.length && (q || open.has(n.key))) for (const c of n.children) go(c, depth + 1);
  };
  go(root, 0);
  return out;
}

export const groupKeys = (root) => { const k = []; const go = (n) => { if (n.children.length) { k.push(n.key); n.children.forEach(go); } }; go(root); return k; };

/** 'visible' | 'partial' | 'hidden' from the hidden element ids. */
export function dot(node, hidden) {
  if (!hidden.size || !node.ids.length) return 'visible';
  let h = 0;
  for (const id of node.ids) if (hidden.has(id)) h++;
  return h === 0 ? 'visible' : h === node.ids.length ? 'hidden' : 'partial';
}
