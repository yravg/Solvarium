import {modePreview} from './modePreview.ts';
// Layout state of the shell panels (U03 navigator + rail, U04 inspector, U05 bottom dock, U10 header options, U11 activity centre).
// One small store per user in localStorage 'airl.ws.panels.v1:<user>', read at start (every field validated: storage is a trust boundary)
// and written on every change. Pure JS, no React: React reads it with useSyncExternalStore(p.subscribe, p.version).
//
//   const P = getPanels();  P.get('nav') -> { open, tab, w }   P.patch('nav', { open: true })   P.view('insp', 'gantt') -> { tab }
//   P.patchView('insp', 'gantt', { tab: 'why' })   (a panel remembers its tab per main view: SP-UX-04-06 / SP-UX-05-06)
import { migrateV3Frame } from './v3frame.js';
import { DEFAULT_MODE, MODE_IDS, bindModeStore } from './modes.js';
import { DEFAULT_DISPLAY, displayOf, isP6Tab } from '../p6bp/tabs.js';
import { normalizeDockMode } from '../p6bp/dockPanes.js';
import { SPLIT_DEF, SPLIT_IDS, clampSplit } from '../p6bp/split.js';
import { bestEffort } from '../../util/safe.js';
import { PAGE_TABS } from './focusTabs.js';

export const NAV_TABS = ['wbs', 'obs', 'views', 'recent'];
export const INSP_TABS = ['props', 'why', 'notes', 'agent', 'loading', 'tags', 'expect'];
export const INSP_PANES = ['filters', 'display', ...INSP_TABS]; // the dock's nine panes, in the mock's order: Filters and Display lead, the seven tabs follow
// pred / succ / assign / general / status follow the selected activity (the P6 bottom "Activity Details"); the rest are about the whole project
export const BOTTOM_TABS = ['pred', 'succ', 'assign', 'general', 'status', 'problems', 'log', 'report', 'resources', 'eva', 'console', 'notes'];
export const INSP_KEYS = { P: 'props', W: 'why', N: 'notes', A: 'agent', L: 'loading' }; // Ctrl+Alt+letter opens that tab
export const DENSITIES = ['comfortable', 'compact'];
export const P6_SKINS = ['classic', 'modern'];
export const GANTT_THEMES = ['p6-default', 'print-hc', 'ocean', 'sand', 'dark-slate'];
export const NAV_MODES = ['tabs', 'groups'];
export const BOTTOM_MIN = 130, SNAPS = [25, 50, 75], SNAP_PX = 18;
export const NAV_W = [210, 440], INSP_W = [240, 520], PANE_FOLD = 36; // INSP_W: the width range of one pane; PANE_FOLD: a folded inspector pane is a strip this wide
export const PANE_W = { filters: 290, display: 280, props: 270, why: 280, notes: 280, agent: 290, loading: 320, tags: 280, expect: 270 }; // a pane's own default width (the mock's)
export const paneW = (s, k) => (s.pw && s.pw[k]) || PANE_W[k] || s.w;

export const DEFAULTS = Object.freeze({
  nav: { open: false, folded: false, pinned: false, tab: 'wbs', w: 240 },
  insp: { open: false, pinned: false, pinId: '', folded: false, tab: 'props', w: 288, byView: {}, panes: ['props'], fold: [], pw: {}, tabbed: true },
  bottom: { open: false, tab: 'report', h: 250, max: false, hidden: [], byView: {}, follow: { row: true, cursor: true }, display: DEFAULT_DISPLAY.slice(), panelBy: {}, p6: { tab: 'general', mode: 'details', display: DEFAULT_DISPLAY.slice() }, away: false, pages: [] },
  rail: { hidden: [], order: [], groups: false },
  header: { density: 'comfortable', kpi: 'open', nav: 'groups', navV: 2, max: null, last: {}, mode: DEFAULT_MODE, p6Skin: 'classic', p6Chrome: 'classic', ganttTheme: 'p6-default', focus: false, simple: false, simpleSample: false },
  activity: { dnd: false, clearedAt: 0 },
  splits: { ...SPLIT_DEF },
});

const num = (v, lo, hi, d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, Math.round(+v))) : d);
const oneOf = (v, list, d) => (list.includes(v) ? v : d);
const paneList = (v, d) => { const l = Array.isArray(v) ? [...new Set(v.filter(x => INSP_PANES.includes(x)))] : []; return l.length ? l : d; };
const paneWidths = (v) => { const o = {}; if (v && typeof v === 'object') for (const k of INSP_PANES) { const w = num(v[k], INSP_W[0], INSP_W[1], 0); if (w) o[k] = w; } return o; };
const strs = (v) => (Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 64) : []);
const byView = (v, tabs) => { const o = {}; if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (typeof k === 'string' && x && typeof x === 'object' && tabs.includes(x.tab)) o[k] = { tab: x.tab, ...(x.w ? { w: num(x.w, 0, 9999, 0) } : {}), ...(x.h ? { h: num(x.h, 0, 9999, 0) } : {}) }; return o; };

const PANEL_CAP = 24;
function panelByOf(v) {
  const o = {};
  if (!v || typeof v !== 'object') return o;
  for (const k of Object.keys(v)) {
    if (typeof k !== 'string' || !k || k.length > 80) continue;
    if (v[k] !== 'p6' && v[k] !== 'classic') continue;
    o[k] = v[k];
    if (Object.keys(o).length >= PANEL_CAP) break;
  }
  return o;
}
// Remember which panel was showing on `fromKey`, then open the panel last used on `toKey` (or Activity Details).
export function projectPanel(bottom, fromKey, toKey) {
  const panelBy = panelByOf(bottom && bottom.panelBy);
  const from = String(fromKey || '').slice(0, 80);
  if (from) {
    panelBy[from] = bottom && bottom.panel === 'classic' ? 'classic' : 'p6';
    const keys = Object.keys(panelBy);
    while (keys.length > PANEL_CAP) delete panelBy[keys.shift()];
  }
  const to = String(toKey || '').slice(0, 80);
  const hit = to && panelBy[to];
  return { panel: hit === 'classic' || hit === 'p6' ? hit : 'p6', panelBy };
}
function bottomViews(v) {
  const o = {};
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) {
    if (typeof k !== 'string' || !x || typeof x !== 'object' || !BOTTOM_TABS.includes(x.tab)) continue;
    o[k] = { tab: x.tab, ...(x.w ? { w: num(x.w, 0, 9999, 0) } : {}), ...(x.h ? { h: num(x.h, 0, 9999, 0) } : {}) };
  }
  return o;
}
function p6State(b, d, panel, rawTab) {
  const raw = b.p6 && typeof b.p6 === 'object' ? b.p6 : {};
  let tab = isP6Tab(raw.tab) ? raw.tab : '';
  const overlap = isP6Tab(rawTab) && BOTTOM_TABS.includes(rawTab);
  if (!tab && isP6Tab(rawTab) && !BOTTOM_TABS.includes(rawTab)) tab = rawTab;
  if (!tab && panel === 'p6' && b.panel === 'p6' && overlap) tab = rawTab;
  if (!tab) tab = d.bottom.p6.tab;
  return { tab, mode: normalizeDockMode(raw.mode), display: displayOf(raw.display != null ? raw.display : (Array.isArray(b.display) ? b.display : undefined)) };
}
const bottomOf = (b, d) => {
  const hidden = strs(b.hidden).filter((t, i, a) => BOTTOM_TABS.includes(t) && a.indexOf(t) === i);
  const shown = BOTTOM_TABS.filter(t => !hidden.includes(t));
  const rawTab = typeof b.tab === 'string' ? b.tab : '';
  const explicit = b.panel === 'p6' || b.panel === 'classic';
  const classicHit = BOTTOM_TABS.includes(rawTab);
  // No panel field plus an old tab id is the dock from before Activity Details. Anything else opens Activity Details.
  const panel = explicit ? b.panel : (classicHit ? 'classic' : 'p6');
  const overlap = classicHit && isP6Tab(rawTab);
  let classicTab = d.bottom.tab;
  if (classicHit && !overlap) classicTab = rawTab;
  else if (overlap && panel !== 'p6') classicTab = rawTab;
  const tab = shown.length && BOTTOM_TABS.includes(classicTab) && !shown.includes(classicTab) ? shown[0] : classicTab;
  const f = b.follow && typeof b.follow === 'object' ? b.follow : {};
  const p6 = p6State(b, d, panel, rawTab);
  return { open: !!b.open, tab, h: num(b.h, BOTTOM_MIN, 2000, d.bottom.h), max: !!b.max, hidden: shown.length ? hidden : [], display: p6.display, byView: bottomViews(b.byView), follow: { row: f.row !== false, cursor: f.cursor !== false }, panel, panelBy: panelByOf(b.panelBy), p6, away: !!b.away, pages: PAGE_TABS.filter(t => strs(b.pages).includes(t)) };
};

// F5 "maximise": the panels that were open when the rails and the KPI strip were folded (null = not maximised).
const maxOf = (m) => (m && typeof m === 'object' ? { nav: !!m.nav, insp: !!m.insp, bottom: !!m.bottom, kpi: oneOf(m.kpi, ['open', 'line'], 'open') } : null);

// U10: the screen last used in each header group (Alt+Shift+n opens it); only known groups and screens survive. A literal copy of headerNav.js GROUPS
// (importing it would pull analysis/context.ts into the panel store); scripts/test-nav-ia.mjs checks the two agree.
const GROUP_TABS = { home: ['home'], plan: ['projects', 'dash', 'data', 'contract'], schedule: ['gantt', 'timecost', 'sim'], analyse: ['assurance', 'forensics', 'drag', 'valid', 'risk', 'planlab', 'benchmark'],
  report: ['reports'], assist: ['agent', 'models'], addins: ['addins'], community: ['community'], teams: ['teamchat'], learn: ['how', 'tutorials'] };
const lastOf = (m) => { const o = {}; if (m && typeof m === 'object') for (const [g, t] of Object.entries(m)) if (GROUP_TABS[g] && GROUP_TABS[g].includes(t)) o[g] = t; return o; };

// The inspector is a dock of tabs in one column (tabbed, the default) or, from the Panes menu, a Power-BI-style row: any number of panes (the INSP_TABS) open side by side. panes = open order (oldest first), fold = the
// ones shown as a strip (a user may fold every one), pw = a pane's own width. `tab` stays the pane in focus (per view); a stored blob from before the dock opens its one tab.
function inspPanes(i) {
  const tab = oneOf(i.tab, INSP_PANES, DEFAULTS.insp.tab), panes = paneList(i.panes, [tab]);
  return { panes, fold: strs(i.fold).filter(k => panes.includes(k)), pw: paneWidths(i.pw) };
}
// Open (or bring back) one pane: it goes last (the newest), unfolded. Returns the { panes, fold } patch.
export const showPane = (s, k) => ({ panes: [...s.panes.filter(x => x !== k), k], fold: s.fold.filter(x => x !== k) });
// The icon column: a click opens the pane, or closes it (closing the last pane closes the dock). Returns the insp patch.
export function togglePane(s, k) {
  if (!s.panes.includes(k)) return { open: true, folded: false, ...showPane(s, k) };
  const panes = s.panes.filter(x => x !== k);
  return panes.length ? { panes, fold: s.fold.filter(x => x !== k) } : { open: false };
}
// The agent pane is showing: the dock is open and unfolded and the Agent pane is the open tab, or in side by side not a strip.
export const agentDockOn = (s) => s.open && !s.folded && s.panes.includes('agent') && (s.tabbed ? s.tab === 'agent' : !s.fold.includes('agent'));
// Fold the oldest open panes to strips until the dock fits in `avail` px. A fold the user asked for stays until
// they open the strip. The automatic squeeze always leaves one pane open. Returns the fold list.
export function fitPanes(s, avail) {
  const fold = s.fold.filter(k => s.panes.includes(k)), wOf = (k) => paneW(s, k), used = () => s.panes.reduce((n, k) => n + (fold.includes(k) ? PANE_FOLD : wOf(k)), 0);
  while (used() > avail) { const open = s.panes.filter(k => !fold.includes(k)); if (open.length <= 1) break; fold.push(open[0]); }
  return fold;
}

function splitsOf(v) {
  const src = v && typeof v === 'object' ? v : {};
  const o = {};
  for (const id of SPLIT_IDS) o[id] = clampSplit(src[id], SPLIT_DEF[id]);
  return o;
}

// Validate a stored blob into a full state (unknown fields dropped, bad values replaced by the defaults).
export function sanitize(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}, d = DEFAULTS;
  const n = r.nav || {}, i = r.insp || {}, b = r.bottom || {}, rl = r.rail || {}, h = r.header || {}, a = r.activity || {};
  return {
    nav: { open: !!n.open, folded: !!n.folded, pinned: !!n.pinned, tab: oneOf(n.tab, NAV_TABS, d.nav.tab), w: num(n.w, NAV_W[0], NAV_W[1], d.nav.w) },
    insp: { open: !!i.open, pinned: !!i.pinned, pinId: typeof i.pinId === 'string' ? i.pinId.slice(0, 64) : '', folded: !!i.folded, tab: oneOf(i.tab, INSP_PANES, d.insp.tab), w: num(i.w, INSP_W[0], INSP_W[1], d.insp.w), byView: byView(i.byView, INSP_PANES), tabbed: i.tabbed !== false, ...inspPanes(i) },
    bottom: bottomOf(b, d),
    rail: { hidden: strs(rl.hidden), order: strs(rl.order), groups: !!rl.groups },
    header: { density: oneOf(h.density, DENSITIES, d.header.density), kpi: oneOf(h.kpi, ['open', 'line'], d.header.kpi), nav: h.navV === 2 ? oneOf(h.nav, NAV_MODES, d.header.nav) : d.header.nav, navV: 2, max: maxOf(h.max), last: lastOf(h.last), mode: oneOf(h.mode, MODE_IDS, DEFAULT_MODE), p6Skin: oneOf(h.p6Skin, P6_SKINS, d.header.p6Skin), p6Chrome: oneOf(h.p6Chrome, P6_SKINS, oneOf(h.p6Skin, P6_SKINS, d.header.p6Chrome)), ganttTheme: oneOf(h.ganttTheme, GANTT_THEMES, d.header.ganttTheme), focus: h.focus === true, simple: h.simple === true, simpleSample: h.simpleSample === true },
    activity: { dnd: !!a.dnd, clearedAt: num(a.clearedAt, 0, 8.64e15, 0) },
    splits: splitsOf(r.splits),
  };
}

export function createPanels(storage, user = 'local') {
  const key = 'airl.ws.panels.v1:' + user;
  let st;
  try { st = sanitize(JSON.parse(storage && storage.getItem(key))); } catch { st = sanitize(null); }
  let ver = 0;
  const subs = new Set();
  const save = () => { try { storage && storage.setItem(key, JSON.stringify(st)); } catch (e) { bestEffort('storage blocked: the layout stays for this session')(e); } };
  const notify = () => { ver++; subs.forEach(f => { try { f(); } catch (e) { bestEffort('a bad listener never breaks the others')(e); } }); };
  const preview=modePreview(MODE_IDS,notify);
  const commit = (next) => { st = sanitize(next); save(); notify(); };
  return {
    all: () => st,
    get: (sec) => sec==='header'?preview.header(st.header):st[sec],
    previewMode: preview.previewMode,
    previewing: preview.previewing,
    patch(sec, p) {
      if(sec==='header') p=preview.manual(p);
      if (st[sec]) commit({ ...st, [sec]: { ...st[sec], ...p } });
    },
    // the tab (and size) a panel remembers for one main view; falls back to the panel's own current tab
    view(sec, view) { const s = st[sec]; return (s.byView && s.byView[view]) || { tab: s.tab }; },
    patchView(sec, view, p) {
      const s = st[sec];
      if (!s || !s.byView || !view) return;
      commit({ ...st, [sec]: { ...s, ...(p.tab ? { tab: p.tab } : {}), ...(sec === 'insp' && p.tab ? showPane(s, p.tab) : {}), byView: { ...s.byView, [view]: { ...(s.byView[view] || {}), ...p } } } });
    },
    reset() { commit(null); },
    replace(raw) { commit(raw); },
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
    version: () => ver,
  };
}

try { if (typeof localStorage !== 'undefined') migrateV3Frame(localStorage, typeof window !== 'undefined' ? window.innerWidth : Infinity); } catch (e) { /* private mode: the shell keeps the saved layout */ }

let shared = null;
export function getPanels() {
  if (!shared) shared = createPanels(typeof localStorage !== 'undefined' ? localStorage : null, 'local');
  return shared;
}
bindModeStore(getPanels); // the Mode tab reads and writes the same per-user store

// The bottom dock height after a drag: snaps to 25 / 50 / 75 percent of the host when within SNAP_PX, stays within [BOTTOM_MIN, 90%].
export function snapBottom(px, hostH) {
  const max = Math.max(BOTTOM_MIN, Math.round(hostH * 0.9));
  const raw = Math.max(BOTTOM_MIN, Math.min(max, Math.round(px)));
  for (const s of SNAPS) { const at = Math.round(hostH * s / 100); if (Math.abs(raw - at) <= SNAP_PX && at >= BOTTOM_MIN) return { h: at, snap: s }; }
  return { h: raw, snap: null };
}

// F5 (SP-04-04): fold the navigator, inspector, bottom dock and the KPI strip, and remember what was open; F5 again restores it.
// Returns the [section, patch] list to apply with P.patch.
export function toggleMaximise(all) {
  const h = all.header, m = h.max;
  if (m) return [['nav', { open: m.nav }], ['insp', { open: m.insp }], ['bottom', { open: m.bottom }], ['header', { kpi: m.kpi, max: null }]];
  return [['nav', { open: false }], ['insp', { open: false }], ['bottom', { open: false }], ['header', { kpi: 'line', max: { nav: !!all.nav.open, insp: !!all.insp.open, bottom: !!all.bottom.open, kpi: h.kpi } }]];
}

// Ctrl+Shift+J: the next dock height 25 -> 50 -> 75 -> maximise -> 25 % of the host. Returns the patch for the bottom section.
export function nextHeight(b, hostH) {
  if (b.max) return { max: false, h: Math.round(hostH * SNAPS[0] / 100) };
  const at = SNAPS.map(s => Math.round(hostH * s / 100)), next = at.find(px => px > b.h + SNAP_PX);
  return next ? { max: false, h: next } : { max: true };
}

// "Reset dock to default": height, hidden tabs, maximise, the per-view memory and the follow toggles; the dock stays as open as it is.
export const resetBottom = () => ({ h: DEFAULTS.bottom.h, hidden: [], max: false, byView: {}, follow: { ...DEFAULTS.bottom.follow }, tab: DEFAULTS.bottom.tab });
