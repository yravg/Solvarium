// The "viewing condition" the Back button restores (owner ask, 14 Oct): the tab, the open project version, the selection, EVERY key of st.gantt
// (time scale and zoom, expanded / collapsed nodes, filters, active layout, columns, bar style, pane splitter, Resource / Material rows and
// whatever key a later change adds), the open windows and the scroll position of the Gantt. Read generically, so a new st.gantt key
// comes along without an edit here. It never holds schedule data: a restore changes the view, never the schedule. Pure.

/** st.gantt keys that are not a view: the open settings popover, and the annotations (user data, an edit with its own undo) */
export const GANTT_SKIP = ['panel', 'annotations'];
export const SCROLL_TOL = 24; // px: a smaller scroll is layout noise, not a step

const sortKeys = (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, key) => { o[key] = x[key]; return o; }, {}) : x);
const stable = (v) => { try { return JSON.stringify(v, sortKeys); } catch { return ''; } };

/** the windows that matter for a view: which are open, in which group and zone (not their pixel rect, z order or focus) */
export function wsSig(ws) {
  if (!ws) return null;
  return { w: Object.values(ws.wins || {}).map(w => w.key).sort(), g: (ws.groups || []).map(g => [g.mode, g.zone, (g.keys || []).join(','), g.active, !!g.max, !!g.min]) };
}

const rd = (n) => Math.round(Number(n) || 0);
/** st: App state. opts.scroll { x, y } of the Gantt scroller (null off the Gantt), opts.ver { id, ver } of the open stored version (null for a demo or a draft) */
export function takeSnap(st, { scroll = null, ver = null } = {}) {
  const gantt = {};
  for (const k of Object.keys(st.gantt || {})) if (!GANTT_SKIP.includes(k)) gantt[k] = st.gantt[k];
  const snap = { tab: st.tab, selection: st.selection == null ? null : st.selection, ver: ver || null, gantt, ws: st.ws || null, scroll: scroll ? { x: rd(scroll.x), y: rd(scroll.y) } : null };
  snap.sig = stable([snap.tab, snap.selection, snap.ver, gantt, wsSig(snap.ws)]);
  return snap;
}

/** same place, same view (a scroll within SCROLL_TOL does not count) */
export function sameSnap(a, b) {
  if (!a || !b) return false;
  if (a.sig !== b.sig) return false;
  const x = a.scroll || { x: 0, y: 0 }, y = b.scroll || { x: 0, y: 0 };
  return Math.abs(x.x - y.x) < SCROLL_TOL && Math.abs(x.y - y.y) < SCROLL_TOL;
}

// which family a changed st.gantt key belongs to (for the step label); anything unlisted is 'gantt'; keys that look like an expansion map join 'expand'
const FAMILY = {
  zoom: ['zoom', 'ppd', 'rangeFrom', 'rangeTo', 'autoFit', 'align', 'weekNumbering', 'monthNumbering'],
  expand: ['collapsed', 'expandLevel', 'asgOpen', 'wbs', 'selGroup'],
  filter: ['focus', 'hideFrom', 'hideUpTo', 'openFilter', 'filterRes', 'invertFilter', 'selMode', 'structure', 'sortKey', 'sortDir', 'lane'],
  layout: ['layoutId'],
  cols: ['spiderCols', 'reserveCols', 'colW', 'labelFields', 'floatUnit'],
  split: ['tableW'],
  view: ['view'],
  style: ['style', 'linkStyle', 'colorPreset', 'colorField', 'colorRules', 'labelPos', 'rowsPerCell', 'progressField', 'twoTone'],
};
const familyOf = (k) => { for (const f of Object.keys(FAMILY)) if (FAMILY[f].includes(k)) return f; return /open|expand|collaps/i.test(k) ? 'expand' : 'gantt'; };
const ORDER = ['tab', 'ver', 'sel', 'win', 'view', 'layout', 'zoom', 'expand', 'filter', 'cols', 'split', 'style', 'gantt', 'scroll'];

/** what changed from prev to next, most important first: ids 'tab' 'ver' 'sel' 'win' 'view' 'layout' 'zoom' 'expand' 'filter' 'cols' 'split' 'style' 'gantt' 'scroll' */
export function changeKinds(prev, next) {
  if (!prev || !next) return ['tab'];
  const out = new Set();
  if (prev.tab !== next.tab) out.add('tab');
  if (stable(prev.ver) !== stable(next.ver)) out.add('ver');
  if (stable(prev.selection) !== stable(next.selection)) out.add('sel');
  if (stable(wsSig(prev.ws)) !== stable(wsSig(next.ws))) out.add('win');
  const pg = prev.gantt || {}, ng = next.gantt || {};
  for (const k of new Set([...Object.keys(pg), ...Object.keys(ng)])) if (stable(pg[k]) !== stable(ng[k])) out.add(familyOf(k));
  if (!out.size) out.add('scroll');
  return ORDER.filter(k => out.has(k));
}

/** the setState patch that puts the view of `snap` back: the gantt object is REPLACED (a key added since then goes back to its default),
 *  except the keys that are not a view (cur = the gantt object now). Schedule data is not in a snap, so it is never touched. */
export function viewPatch(snap, curGantt) {
  const g = {};
  for (const k of GANTT_SKIP) if (curGantt && curGantt[k] !== undefined) g[k] = curGantt[k];
  return { tab: snap.tab, selection: snap.selection, gantt: { ...snap.gantt, ...g }, menu: null };
}

/** a few facts about a snapshot for a list row: the tab, the Gantt view and zoom (only on the Gantt), how many nodes are collapsed, how many windows are open, whether it is scrolled */
export function summary(snap) {
  if (!snap) return null;
  const g = snap.gantt || {}, onGantt = snap.tab === 'gantt';
  return {
    tab: snap.tab, view: onGantt ? g.view || 'act' : null, zoom: onGantt ? g.zoom || null : null,
    collapsed: onGantt ? Object.values(g.collapsed || {}).filter(Boolean).length : 0,
    windows: snap.ws ? Object.keys(snap.ws.wins || {}).length : 0,
    scrolled: !!(snap.scroll && (snap.scroll.x || snap.scroll.y)),
  };
}
