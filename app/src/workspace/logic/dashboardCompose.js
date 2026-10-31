// Composable Dashboard (Spider help "Dashboard"): pages of elements (Diagram, Histogram, Pie, Tornado, Text, Picture), each with name, tag, size,
// decimals and colour; layouts saved by name and loaded back; zoom; Recalculate. The built-in overview stays the default page and is not stored.
// State lives in project.ext.DASH (saved with every version). Pure: every edit returns a new state; elementData() reads a context the caller builds.
export const TYPES = ['diagram', 'histogram', 'pie', 'tornado', 'text', 'picture'];
export const SOURCES = { diagram: ['wbs', 'status', 'resources'], histogram: ['duration', 'float'], pie: ['status', 'wbs'], tornado: ['risk'], text: [], picture: [] };
export const ZOOM = { min: 50, max: 200, step: 10, def: 100 };
export const SIZE = { wMin: 1, wMax: 4, hMin: 120, hMax: 600, hDef: 220 };
export const MAX_PICTURE = 300000;   // characters of a data: URI kept in the project
export const MAX_PAGES = 20, MAX_ELEMENTS = 40;
const clamp = (v, lo, hi, d) => { const n = Math.round(+v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const HEX = /^#[0-9a-fA-F]{6}$/;
/** A picture source is a data: image or an https URL; anything else (javascript:, file:, http:) is refused. */
export const pictureOk = (s) => typeof s === 'string' && s.length <= MAX_PICTURE && (/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(s) || /^https:\/\/[^\s"'<>]+$/.test(s));

export const EMPTY = () => ({ pages: [], layouts: [], zoom: ZOOM.def });
export function normalizeElement(e, i = 0) {
  const type = TYPES.includes(e && e.type) ? e.type : 'text', src = SOURCES[type];
  return { id: (e && e.id) || 'E' + (i + 1), type, name: String((e && e.name) || ''), tag: String((e && e.tag) || ''), w: clamp(e && e.w, SIZE.wMin, SIZE.wMax, 1), h: clamp(e && e.h, SIZE.hMin, SIZE.hMax, SIZE.hDef),
    decimals: clamp(e && e.decimals, 0, 4, 1), color: e && HEX.test(e.color) ? e.color : '#171717', source: src.includes(e && e.source) ? e.source : src[0] || '',
    text: type === 'text' ? String((e && e.text) || '') : '', picture: type === 'picture' && pictureOk(e && e.picture) ? e.picture : '' };
}
const normPages = (pages) => (pages || []).slice(0, MAX_PAGES).map((p, i) => ({ id: p.id || 'P' + (i + 1), name: String(p.name || ''), elements: (p.elements || []).slice(0, MAX_ELEMENTS).map(normalizeElement) }));
/** ext.DASH normalised. */
export function stateOf(project) {
  const x = (project && project.ext && project.ext.DASH) || {};
  return { pages: normPages(x.pages), layouts: (x.layouts || []).map(l => ({ name: String(l.name || ''), pages: normPages(l.pages) })).filter(l => l.name), zoom: clamp(x.zoom, ZOOM.min, ZOOM.max, ZOOM.def) };
}
const nextId = (list, p) => { let i = list.length + 1; while (list.some(x => x.id === p + i)) i++; return p + i; };

export function addPage(st, name) {
  if (st.pages.length >= MAX_PAGES) return st;
  const id = nextId(st.pages, 'P');
  return { ...st, pages: [...st.pages, { id, name: name || '', elements: [] }] };
}
export const removePage = (st, id) => ({ ...st, pages: st.pages.filter(p => p.id !== id) });
export const renamePage = (st, id, name) => ({ ...st, pages: st.pages.map(p => (p.id === id ? { ...p, name: String(name) } : p)) });
export function addElement(st, pageId, type) {
  if (!TYPES.includes(type)) return st;
  return { ...st, pages: st.pages.map(p => (p.id !== pageId || p.elements.length >= MAX_ELEMENTS ? p : { ...p, elements: [...p.elements, normalizeElement({ id: nextId(p.elements, 'E'), type }, p.elements.length)] })) };
}
export const updateElement = (st, pageId, id, patch) => ({ ...st, pages: st.pages.map(p => (p.id !== pageId ? p : { ...p, elements: p.elements.map(e => (e.id === id ? normalizeElement({ ...e, ...patch }) : e)) })) });
export const removeElement = (st, pageId, id) => ({ ...st, pages: st.pages.map(p => (p.id !== pageId ? p : { ...p, elements: p.elements.filter(e => e.id !== id) })) });
export const setZoom = (st, z) => ({ ...st, zoom: clamp(z, ZOOM.min, ZOOM.max, ZOOM.def) });
/** Save the pages under a name (an existing name is replaced); load puts a saved layout's pages back (zoom stays). */
export function saveLayout(st, name) {
  const n = String(name || '').trim();
  if (!n) return st;
  return { ...st, layouts: [...st.layouts.filter(l => l.name !== n), { name: n, pages: JSON.parse(JSON.stringify(st.pages)) }] };
}
export const loadLayout = (st, name) => { const l = st.layouts.find(x => x.name === name); return l ? { ...st, pages: normPages(l.pages) } : st; };
export const deleteLayout = (st, name) => ({ ...st, layouts: st.layouts.filter(l => l.name !== name) });
export const pageTitle = (p, fallback) => p.name || fallback;

// ------------------------------------------------------------------ data of an element
/** ctx = { project, TF: { id: float in days } | null, usage: { resId: { util: percent } }[] | null, tornado: [{ name, value }] | null }.
 *  -> { kind: 'bars' | 'pie' | 'hist' | 'text' | 'picture' | 'empty', rows: [{ label, value }], note? } with values rounded to the element's decimals. */
export function elementData(el, ctx) {
  const r = (v) => { const k = 10 ** el.decimals; return Math.round(v * k) / k; }, acts = ctx.project.activities;
  const status = (a) => (a.status === 'Complete' ? 'Complete' : a.status === 'Active' ? 'Active' : 'Not started');
  const count = (keyOf) => { const m = new Map(); for (const a of acts) { const k = keyOf(a); m.set(k, (m.get(k) || 0) + 1); } return [...m].map(([label, value]) => ({ label, value })); };
  const top = (a) => String(a.wbs || '').split(' / ')[0] || '(no WBS)';
  if (el.type === 'text') return { kind: 'text', text: el.text.replace(/\{\{(\w+)\}\}/g, (m, k) => ({ activities: acts.length, name: ctx.project.name || '', complete: acts.filter(a => a.status === 'Complete').length, resources: (ctx.project.resources || []).length })[k] ?? m) };
  if (el.type === 'picture') return el.picture ? { kind: 'picture', src: el.picture } : { kind: 'empty' };
  if (el.type === 'tornado') return ctx.tornado && ctx.tornado.length ? { kind: 'bars', rows: ctx.tornado.map(x => ({ label: x.name, value: r(x.value) })) } : { kind: 'empty', note: 'norun' };
  if (el.type === 'histogram') {
    if (el.source === 'float') {
      if (!ctx.TF) return { kind: 'empty' };
      const edges = [[0, 0, '0'], [1, 5, '1-5'], [6, 10, '6-10'], [11, Infinity, '11+']];
      return { kind: 'hist', rows: edges.map(([lo, hi, label]) => ({ label, value: acts.filter(a => ctx.TF[a.id] != null && ctx.TF[a.id] >= lo && ctx.TF[a.id] <= hi).length })) };
    }
    const w = 5, bins = new Map();
    for (const a of acts) { const b = Math.floor((a.dur || 0) / w); bins.set(b, (bins.get(b) || 0) + 1); }
    const hi = Math.max(0, ...bins.keys());
    return { kind: 'hist', rows: Array.from({ length: hi + 1 }, (_, b) => ({ label: b * w + '-' + (b * w + w - 1), value: bins.get(b) || 0 })) };
  }
  const rows = el.source === 'resources' ? (ctx.usage || []).map(u => ({ label: u.label, value: r(u.util) })) : el.source === 'wbs' ? count(top) : count(status);
  return rows.length ? { kind: el.type === 'pie' ? 'pie' : 'bars', rows: el.type === 'pie' ? rows : rows.map(x => ({ ...x, value: r(x.value) })) } : { kind: 'empty' };
}
