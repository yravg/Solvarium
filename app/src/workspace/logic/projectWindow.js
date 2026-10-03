// The Project Window model (U01): every catalog screen (built or not) as one entry, grouped in the ten registry categories, with
// its state for the viewing role, a ranked search, favourites and recent. Pure: the window (windows/U01Window.jsx) renders it and
// node tests check it. An entry lights up as soon as its descriptor lands in workspace/features/, with no change here.
import { CATEGORIES, canOpen } from '../registry.js';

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
