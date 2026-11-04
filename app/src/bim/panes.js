// IFC / BIM 3D step 4 (boards BM18, BM25): the pure parts of the Settings tab and Project Information. Settings live in this browser
// (api.prefs('F187').settings) and are cleaned field by field, like the layout. Quantities are stored in the file's units: engine.js
// unitScales gives the SI factor, fmtQty shows them in the chosen system with the chosen decimals.
export const UNIT_SYSTEMS = ['Metric', 'Imperial'];
export const QTY_KINDS = ['Length', 'Area', 'Volume', 'Weight'];
export const BACKGROUNDS = ['Gradient', 'Light', 'Dark'];
const UNITS = {
  Metric: { Length: ['m', 1], Area: ['m²', 1], Volume: ['m³', 1], Weight: ['kg', 1] },
  Imperial: { Length: ['ft', 3.280839895], Area: ['ft²', 10.763910417], Volume: ['ft³', 35.314666721], Weight: ['lb', 2.204622622] },
};
export const unitOf = (system, kind) => (UNITS[system] || UNITS.Metric)[kind][0];

export const DEFAULT_SETTINGS = Object.freeze({
  tooltip: true, zoomOnSelect: false, // General Settings
  background: 'Gradient', selection: '#0A7473', edges: false, // Viewport Settings
  system: 'Metric', decimals: Object.freeze({ Length: 2, Area: 2, Volume: 2, Weight: 0 }), // Units
  animProgress: '#F59E0B', animDone: '', animFuture: 'Transparent', animUnlinked: 'Transparent', // Schedule Settings > Colors (4D, BM06 / BM07)
});
export const SHOW_AS = ['Transparent', 'Hidden', 'Shown'];

/** a stored or imported settings object, field by field: unknown values fall back to the default (a trust boundary) */
export function cleanSettings(x) {
  const o = x && typeof x === 'object' ? x : {}, d = DEFAULT_SETTINGS;
  const bool = (v, def) => (typeof v === 'boolean' ? v : def), hex = (v) => /^#[0-9a-f]{6}$/i.test(v);
  const dec = o.decimals && typeof o.decimals === 'object' ? o.decimals : {};
  return {
    tooltip: bool(o.tooltip, d.tooltip), zoomOnSelect: bool(o.zoomOnSelect, d.zoomOnSelect),
    background: BACKGROUNDS.includes(o.background) ? o.background : d.background,
    selection: /^#[0-9a-f]{6}$/i.test(o.selection) ? o.selection : d.selection,
    edges: bool(o.edges, d.edges),
    system: UNIT_SYSTEMS.includes(o.system) ? o.system : d.system,
    animProgress: hex(o.animProgress) ? o.animProgress : d.animProgress, animDone: o.animDone === '' || hex(o.animDone) ? o.animDone : d.animDone,
    animFuture: SHOW_AS.includes(o.animFuture) ? o.animFuture : d.animFuture, animUnlinked: SHOW_AS.includes(o.animUnlinked) ? o.animUnlinked : d.animUnlinked,
    decimals: Object.fromEntries(QTY_KINDS.map(k => [k, Number.isInteger(dec[k]) && dec[k] >= 0 && dec[k] <= 6 ? dec[k] : d.decimals[k]])),
  };
}

/** a quantity for the panes: '4.00 m', '13.12 ft'; scale = engine.js unitScales()[kind] (null: not an SI unit, shown as stored) */
export function fmtQty(kind, value, scale, s) {
  if (typeof value !== 'number' || !QTY_KINDS.includes(kind)) return value == null ? '' : String(value);
  const d = s.decimals[kind];
  if (scale == null) return value.toFixed(d) + ' (file units)';
  const [u, f] = (UNITS[s.system] || UNITS.Metric)[kind];
  return (value * scale * f).toFixed(d) + ' ' + u;
}

/** Project Information > Statistics from the worker's spatial tree and element index */
export function modelStats({ spatial, index }) {
  const count = (type) => { let n = 0; const go = (x) => { if (x.type === type) n++; (x.children || []).forEach(go); }; if (spatial) go(spatial); return n; };
  const fam = new Set(index.map(e => e.cls + '\u0000' + e.family)), sys = new Set(index.flatMap(e => e.systems.map(s => s.id)));
  return { elements: index.length, buildings: count('IfcBuilding'), storeys: count('IfcBuildingStorey'), categories: new Set(index.map(e => e.cls)).size, families: fam.size, systems: sys.size };
}

// Level Map (BIM-166)
/** [{ id, name, storeys: [{ id, name, ids }] }] from the spatial tree; ids = elements under the storey (with geometry) */
export function storeysOf(spatial, index) {
  const have = new Set(index.map(e => e.id)), out = [];
  const under = (n, acc) => { if (have.has(n.id)) acc.push(n.id); (n.children || []).forEach(c => under(c, acc)); return acc; };
  const walk = (n) => {
    if (/^IfcBuilding$/i.test(n.type || '')) out.push({ id: n.id, guid: n.guid, name: n.name || 'Building', storeys: (n.children || []).filter(c => /storey/i.test(c.type || '')).map(c => ({ id: c.id, guid: c.guid, name: c.name || 'Storey', ids: under(c, []) })) });
    else (n.children || []).forEach(walk);
  };
  if (spatial) walk(spatial);
  return out;
}
