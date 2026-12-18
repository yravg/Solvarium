// The Project Window model (U01): every catalog screen (built or not) as one entry, in the 17 groups of the project tree, with
// its state for the viewing role, a ranked search, favourites and recent. Pure: the window (windows/U01Window.jsx) renders it and
// node tests check it. An entry lights up as soon as its descriptor lands in workspace/features/, with no change here.
import { CATEGORIES, canOpen } from '../registry.js';
import { projectLaunchers } from './navMode.js';

export const RECENT_MAX = 8;

// catalog: CATALOG (workspace/catalog.js); features: registered descriptors; role: 'viewer' | 'planner' | 'admin'.
export function buildEntries(catalog, features, role) {
  const byId = new Map(features.map(f => [f.id, f]));
  const seen = new Set();
  const entry = (c, d, i) => {
    const g = d ? canOpen(d, role) : { ok: false, reason: 'planned' };
    return {
      id: (d || c).id, idx: i, name: d ? d.name : (c.short || c.name), long: c ? c.name : d.name,
      category: d ? d.category : c.category, tier: c ? c.tier : null, cluster: c ? c.cluster : null,
      described: !!d, state: d ? d.state : 'planned', openable: g.ok, reason: g.ok ? '' : g.reason,
      role: d ? d.minRole : null, hotkey: d ? d.hotkey : null, keywords: d ? d.keywords : [], icon: d ? d.icon : null,
    };
  };
  const out = catalog.map((c, i) => { seen.add(c.id); return entry(c, byId.get(c.id) || null, i); });
  for (const d of features) if (!seen.has(d.id)) out.push(entry(null, d, out.length));
  return out;
}

export const groupEntries = (entries) => CATEGORIES.map(c => ({ ...c, entries: entries.filter(e => e.category === c.id) }));

// The 17 foldable groups of the window, as on the left panel's project tree: [id, tree icon, entries in order]. Names: ws.tree.g_<id>.
export const PW_GROUPS = Object.freeze([
  ['diagrams', 'gantt', 'F14 F68 F119 F07 F22 F55 F72 F147'],
  ['actlinks', 'data', 'F01 F04 F15 F19 F23 F26 F69 F101 F103 F110 F142'],
  ['resources', 'res', 'F17 F18 F44 F51 F57 F104 F117 F121 F123 F125 F155 F156 F157 F158'],
  ['cost', 'timecost', 'F32 F58 F64 F73 F77'],
  ['materials', 'mat', 'F59'],
  ['assignments', 'assign', 'F11'],
  ['calendars', 'cal', 'F03 F179'],
  ['performance', 'pinput', 'F05 F34 F46 F54 F67 F85 F111 F128 F129 F130 F131 F133 F118 F120 F122 F124 F135 F141 F143 F137 F138 F139'],
  ['filters', 'filters', 'F49 F108 F160 F24 F150 F30 F35 F70 F71 F74 F86 F87 F100 F170 F173 F172 F180'],
  ['templates', 'rtempl', 'F10 F134 F47 F99 F116'],
  ['risk', 'risk', 'F61 F43 F60 F63 F66 F76 F80 F98 F132 F62'],
  ['other', 'layouts', 'F48 F31 F06 F09 F20 F39 F52 F53 F84 F112 F113 F114 F115 F144 F145 F146 F148 F149 F151 F152 F153 F154'],
  ['structures', 'struct', 'F21'],
  ['more', 'projects', 'F78 F36 F75'],
  ['exchange', 'compare', 'F12 F13 F16 F45 F65 F126 F127 F140 F159'],
  ['workspace', 'layouts', 'F02 F28 F29 F37 F40 F50 F56 F88 F89 F90 F97 F171 U01 U02 U03 U04 U05 U06 U07 U08 U09 U10 U11 U12 U13'],
  ['help', 'how', 'F08 F25 F27 F33 F38 F41 F42 F92 F102 F174 F175 F176 F177 F178 F220 F221'],
]);
// A feature no group names yet still shows: it lands in the group of its registry category.
const HOME = { plan: 'actlinks', resources: 'resources', cost: 'cost', risk: 'risk', control: 'performance', compare: 'other', exchange: 'exchange', automation: 'filters', workspace: 'workspace', help: 'help' };

export function pwGroups(entries) {
  const byId = new Map(entries.map(e => [e.id, e])), placed = new Set();
  const out = PW_GROUPS.map(([id, icon, ids]) => ({ id, icon, entries: ids.split(' ').filter(f => byId.has(f) && placed.add(f)).map(f => byId.get(f)) }));
  for (const e of entries) if (!placed.has(e.id)) out.find(g => g.id === HOME[e.category]).entries.push(e);
  return out;
}

// The tree icon of an entry: its first launcher's in the left panel; null = the window uses the group's icon.
const LAUNCHER_ICON = new Map();
for (const g of projectLaunchers([])) for (const l of g.items) if (!LAUNCHER_ICON.has(l.id)) LAUNCHER_ICON.set(l.id, l.icon);
export const pwIcon = (id) => LAUNCHER_ICON.get(id) || null;

export function counts(entries) {
  const c = { total: entries.length, available: 0, new: 0, gated: 0, planned: 0 };
  for (const e of entries) c[e.state] = (c[e.state] || 0) + 1;
  return c;
}

export const filterState = (entries, s) => (!s || s === 'all' ? entries : entries.filter(e => e.state === s));

// Ranked search over id, hotkey, name, keywords and the long (help) name. hl = [start, end] of the match in the display name.
export function searchEntries(entries, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return entries.map(entry => ({ entry, score: 0, hl: null }));
  const toks = q.split(/\s+/).filter(Boolean);
  const hits = [];
  for (const e of entries) {
    const name = e.name.toLowerCase(), id = e.id.toLowerCase(), hk = (e.hotkey || '').toLowerCase(), long = (e.long || '').toLowerCase();
    const kws = (e.keywords || []).map(k => String(k).toLowerCase());
    let score = 0;
    if (id === q) score = 1000;
    else if (hk && hk === q) score = 900;
    else if (name.startsWith(q)) score = 800;
    else if (new RegExp('(^|[^a-z0-9])' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(name)) score = 600;
    else if (id.startsWith(q)) score = 500;
    else if (name.includes(q)) score = 400;
    else if (kws.some(k => k.startsWith(q))) score = 350;
    else if (kws.some(k => k.includes(q))) score = 300;
    else if (long.includes(q)) score = 200;
    else if (hk && hk.includes(q)) score = 150;
    else {
      const hay = [name, id, hk, long, ...kws].join(' ');
      if (toks.length > 1 && toks.every(t => hay.includes(t))) score = 100;
    }
    if (!score) continue;
    const at = name.indexOf(q);
    hits.push({ entry: e, score, hl: at >= 0 ? [at, at + q.length] : null });
  }
  return hits.sort((a, b) => b.score - a.score || (b.entry.openable - a.entry.openable) || a.entry.idx - b.entry.idx);
}

export const firstOpenable = (hits) => { const h = hits.find(x => x.entry.openable); return h ? h.entry : null; };

export function splitHl(text, hl) {
  if (!hl) return [{ t: text, hl: false }];
  return [{ t: text.slice(0, hl[0]), hl: false }, { t: text.slice(hl[0], hl[1]), hl: true }, { t: text.slice(hl[1]), hl: false }].filter(p => p.t);
}

export const toggleFav = (list, id) => (list.includes(id) ? list.filter(x => x !== id) : [...list, id]);
export const pushRecent = (list, id, max = RECENT_MAX) => [id, ...(list || []).filter(x => x !== id)].slice(0, max);

// How an entry opens (U01 SP-UX-01-05): Click = floating, Shift+Click = a tab group with the latest other window, Ctrl / Cmd+Click = dock right.
export const openMode = (e = {}) => (e.shiftKey ? 'tab' : e.ctrlKey || e.metaKey ? 'dock-right' : 'float');
