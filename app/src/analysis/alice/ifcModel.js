// ALICE baseline generated from a BIM model (G15, docs/roadmap/alice-parity.md). The IFC file is read by the existing reader
// (workspace/logic/ifcBind.js readIfc: one box per element with geometry); each box of a mapped class becomes a recipe element:
//   props: Length / Width (horizontal extents, longer first), Height (vertical extent), Volume (box volume), Level (rank of its base height)
//   supports: the elements whose top is at its base (within tol) and whose plan overlaps it (what it stands on)
// ASSUMED: ALICE's mesh analyzer is not documented; the box is the element's axis-aligned extent in file units. Elements without geometry are not
// built (counted by readIfc as noGeometry).
const tag = (s) => String(s).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'E';

/** read = readIfc(text); map = { IfcClass: recipe uid or name } -> { elements, unmapped: [IfcClass], skipped } */
export function ifcElements(read, map, { tol = 0.05 } = {}) {
  const cls = new Map(read.groups.map(g => [g.key, g])), unmapped = new Set(), used = new Map(), items = [];
  for (const b of read.boxes) {
    const g = cls.get(b.k); if (!g) continue;
    if (map[g.cls] == null) { unmapped.add(g.cls); continue; }
    const pts = [0, 1].flatMap(i => [0, 1].flatMap(j => [0, 1].map(k => b.o.map((o, d) => o + i * b.u[d] + j * b.v[d] + k * b.w[d]))));
    const lo = [0, 1, 2].map(d => Math.min(...pts.map(p => p[d]))), hi = [0, 1, 2].map(d => Math.max(...pts.map(p => p[d])));
    const [a, c] = [hi[0] - lo[0], hi[1] - lo[1]].sort((x, y) => y - x);
    let id = tag(g.name); const k = (used.get(id) || 0) + 1; used.set(id, k); if (k > 1) id += '_' + k;
    items.push({ id, recipe: map[g.cls], lo, hi, props: { Length: a, Width: c, Height: hi[2] - lo[2], Volume: a * c * (hi[2] - lo[2]) } });
  }
  const bases = [...new Set(items.map(e => Math.round(e.lo[2] / tol)))].sort((x, y) => x - y);
  const overlap = (p, q) => p.lo[0] < q.hi[0] - tol && q.lo[0] < p.hi[0] - tol && p.lo[1] < q.hi[1] - tol && q.lo[1] < p.hi[1] - tol;
  const elements = items.map(e => ({ id: e.id, recipe: e.recipe, props: { ...e.props, Level: bases.indexOf(Math.round(e.lo[2] / tol)) + 1 },
    supports: items.filter(o => o !== e && Math.abs(o.hi[2] - e.lo[2]) <= tol && overlap(o, e)).map(o => o.id) }));
  return { elements, unmapped: [...unmapped], skipped: read.noGeometry || 0 };
}
