// IFC / BIM 3D, B2 Custom Breakdowns and the colour-coded views (board BM15; matrix BIM-140, BIM-141, BIM-061, BIM-063), pure.
// Stored on the project as ext.F187.breakdowns = [{ id, name, rules, colour: 'Discrete' | 'Gradient', legend: { groupKey: '#rrggbb' } }].
// rules nest in order, each groups by one of GROUP_BY: Category, Family, Building Level, Property (its value, or a substring of it:
// start and length, counted from 1), Property Range (numeric buckets of `step`) or Total Float (bands of the linked activity's total float,
// working days on the engine grid; vals[FLOAT] = { elementId: float }, BIM-061). Property values come from the engine worker.
//   cleanBreakdowns(x)                     stored or imported value -> a valid list
//   propsOf(bd)                            the property names a breakdown needs (load them with model.values before grouping)
//   groupTree(bd, index, levels, vals)     { root, leaves }: nodes in the Building Explorer shape; leaves carry their colour
//   colourMap(leaves)                      Map elementId -> '#rrggbb' for the colour-coded views
export const GROUP_BY = ['Category', 'Family', 'Building Level', 'Property', 'Property Range', 'Total Float'];
export const FLOAT = '@float'; // the vals key F187 fills from the links and the CPM
const FLOAT_BANDS = [[0, '0 or less (critical)'], [5, '1 – 5 days'], [20, '6 – 20 days'], [Infinity, '21 days or more']];
export const COLOUR_RULES = ['Discrete', 'Gradient'];
export const NO_VALUE = '(no value)';
// discrete colours: distinct hues that read on the light and dark view backgrounds (ours; the reference picks its own)
export const PALETTE = ['#2563EB', '#F59E0B', '#16A34A', '#DC2626', '#7C3AED', '#0891B2', '#DB2777', '#65A30D', '#EA580C', '#4F46E5', '#0D9488', '#CA8A04'];
const HEX = /^#[0-9a-f]{6}$/i;
const str = (x, n = 120) => (typeof x === 'string' ? x.slice(0, n) : '');
const int = (x, lo, hi, d) => { const n = Math.round(Number(x)); return Number.isFinite(n) && n >= lo && n <= hi ? n : d; };

function cleanRule(r) {
  if (!r || !GROUP_BY.includes(r.by)) return null;
  const prop = r.by === 'Property' || r.by === 'Property Range' ? str(r.prop).trim() : '';
  if ((r.by === 'Property' || r.by === 'Property Range') && !prop) return null;
  const step = Number(r.step);
  return { by: r.by, prop, start: r.by === 'Property' ? int(r.start, 0, 999, 0) : 0, len: r.by === 'Property' ? int(r.len, 0, 999, 0) : 0, step: r.by === 'Property Range' ? (step > 0 && Number.isFinite(step) ? step : 1) : 0 };
}

export function cleanBreakdowns(x) {
  const seen = new Set();
  return (Array.isArray(x) ? x : []).filter(b => b && typeof b.id === 'string' && b.id && !seen.has(b.id) && seen.add(b.id)).slice(0, 200).map(b => ({
    id: b.id.slice(0, 40), name: str(b.name) || 'Breakdown', rules: (Array.isArray(b.rules) ? b.rules : []).map(cleanRule).filter(Boolean).slice(0, 5),
    colour: COLOUR_RULES.includes(b.colour) ? b.colour : 'Discrete',
    legend: Object.fromEntries(Object.entries(b.legend && typeof b.legend === 'object' ? b.legend : {}).filter(([k, v]) => typeof k === 'string' && HEX.test(v)).slice(0, 5000)),
  })).filter(b => b.rules.length);
}

export const breakdownsOf = (project) => cleanBreakdowns(project && project.ext && project.ext.F187 && project.ext.F187.breakdowns);
export const nextBreakdownId = (list) => 'b' + (list.reduce((m, b) => Math.max(m, Number(b.id.slice(1)) || 0), 0) + 1);
export const propsOf = (bd) => [...new Set(((bd && bd.rules) || []).filter(r => r.prop).map(r => r.prop))];

const fmt = (n) => String(Math.round(n * 1e6) / 1e6);
function valueOf(r, e, levels, vals) {
  if (r.by === 'Category') return String(e.cls || '').replace(/^Ifc/, '') || NO_VALUE;
  if (r.by === 'Family') return String(e.family || '').split(':')[0].trim() || NO_VALUE;
  if (r.by === 'Building Level') return levels.get(e.id) || NO_VALUE;
  if (r.by === 'Total Float') { const f = ((vals && vals[FLOAT]) || {})[e.id]; return f == null || !Number.isFinite(f) ? NO_VALUE : FLOAT_BANDS.find(([hi]) => f <= hi)[1]; }
  const v = ((vals && vals[r.prop]) || {})[e.id];
  if (v == null || v === '') return NO_VALUE;
  if (r.by === 'Property') { const s = String(v); return (r.start || r.len ? s.substr(Math.max(0, (r.start || 1) - 1), r.len || undefined) : s) || NO_VALUE; }
  const n = Number(v);
  if (!Number.isFinite(n)) return NO_VALUE;
  const lo = Math.floor(n / r.step) * r.step;
  return fmt(lo) + ' – ' + fmt(lo + r.step);
}
const sortKey = (label) => { const n = parseFloat(label); return label === NO_VALUE ? [2, 0, label] : Number.isFinite(n) ? [0, n, label] : [1, 0, label]; };
const byLabel = (a, b) => { const x = sortKey(a.label), y = sortKey(b.label); return x[0] - y[0] || x[1] - y[1] || x[2].localeCompare(y[2], undefined, { numeric: true }); };
const mix = (a, b, t) => '#' + [0, 2, 4].map(i => Math.round(parseInt(a.slice(1 + i, 3 + i), 16) * (1 - t) + parseInt(b.slice(1 + i, 3 + i), 16) * t).toString(16).padStart(2, '0')).join('');

/** vals = { propName: { elementId: value } }. Leaves are the last rule's groups; each has a colour: its legend entry, else the
 *  palette in tree order (Discrete) or a blue-to-red ramp over the leaves in order (Gradient). */
export function groupTree(bd, index, levels, vals) {
  const build = (items, depth, path) => {
    const m = new Map();
    for (const e of items) { const v = valueOf(bd.rules[depth], e, levels, vals); if (!m.has(v)) m.set(v, []); m.get(v).push(e); }
    const nodes = [...m].map(([label, els]) => {
      const key = path ? path + ' / ' + label : label;
      if (depth + 1 < bd.rules.length) { const children = build(els, depth + 1, key); return { key, label, kind: 'group', ids: children.flatMap(c => c.ids), children }; }
      return { key, label, kind: 'group', ids: els.map(e => e.id), children: [] };
    }).sort(byLabel);
    return nodes;
  };
  const children = bd && bd.rules.length ? build(index || [], 0, '') : [];
  const ordered = [], walk = (n) => (n.children.length ? n.children.forEach(walk) : ordered.push(n));
  children.forEach(walk);
  ordered.forEach((l, i) => { l.colour = HEX.test(bd.legend[l.key] || '') ? bd.legend[l.key] : bd.colour === 'Gradient' ? (l.label === NO_VALUE ? '#9CA3AF' : mix('#2563EB', '#DC2626', ordered.length > 1 ? i / (ordered.length - 1) : 0)) : PALETTE[i % PALETTE.length]; });
  return { root: { key: 'root', label: bd ? 'Breakdown: ' + bd.name : 'Breakdown', kind: 'root', ids: children.flatMap(c => c.ids), children }, leaves: ordered };
}

export function colourMap(leaves) {
  const m = new Map();
  for (const l of leaves || []) for (const id of l.ids) m.set(id, l.colour);
  return m;
}
