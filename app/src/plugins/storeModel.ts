// F171 Store (PRD 6.12, board Store.dc.html): the listing model of the Store window. Three sources become one list of cards: the curated
// Solvarium catalogue (public/extensions/index.json, built with store.json categories), the organisation store when signed in (PLG-040,
// server/extensions.mjs list: live versions) and the records installed on this computer (PLG-012 local registry). Pure: the window and the
// node test use the same rules.
//
//   CATEGORIES / WORKS_WITH / NAVS / SORTS
//   kindOf(manifest) -> 'window' | 'command' | 'engine' | 'pack'      tierOf(manifest) -> 'T0'..'T3' (the highest scope)
//   listings({ catalogue, company, installed, pub }) -> [{ key, name, version, author, verified, description, icon, kind, tier, categories, worksWith,
//                                                     installs, rating, sources: Set('solvarium'|'public'|'company'|'file'), installed: version | null,
//                                                     update: version | null, file?, org? }]
//   view(list, { nav, category, q, works, sort, maker }) -> the cards shown    counts(list) -> { all, installed, company, updates, [category]: n, by_<maker>: n }
//   CPA board CP01: every listing has a maker (MAKERS, the Source filter: who made it, the word stays Add-in); COMING lists the add-ins drawn
//   but not built yet: a row with `coming` offers Follow, never Install.
import { scopeTier } from './manifest.js';

export interface StoreListing {
  key: string;
  name: string;
  version: string;
  author: string;
  verified: boolean;
  description: string;
  icon: string | null;
  kind: string;
  tier: string;
  categories: string[];
  worksWith: string[];
  installs: number | null;
  rating: number | null;
  sources: Set<string>;
  installed: string | null;
  update: string | null;
  maker: string;
  enabled?: boolean;
  file?: string;
  publicKey?: string;
  coming?: string;
  org?: { live: string; refused: any; imported: boolean };
  [key: string]: any;
}

export const CATEGORIES = ['progress', 'analysis', 'quality', 'reports', 'io', 'integrations', 'resources', 'cost', 'risk', 'templates', 'offshore', 'excel', 'ai'];
export const WORKS_WITH = ['day', 'spider', 'p6'];
export const NAVS = ['all', 'installed', 'company', 'updates'];
export const SORTS = ['popular', 'name', 'updated'];
export const MAKERS = ['solvarium', 'community', 'company'];
export const COMING = [
  { key: 'community.productivity', name: 'Productivity duration model', description: 'Duration from quantity x rate x crew, with a rate library.', categories: ['resources'], milestone: 'M4' },
  { key: 'community.weather', name: 'Weather window planner', description: 'Workable-day calendars from a metocean table and weather limits per vessel.', categories: ['offshore'], milestone: 'M4' },
  { key: 'community.monthly', name: 'Monthly report and narrative', description: 'S-curve, variance and a draft narrative for the monthly report.', categories: ['reports'], milestone: 'M5' },
  // The Research add-in: engines from the owner's studies; nothing here runs. `engines` keys read ws.research.<key>_name / _desc.
  { key: 'solvarium.research', name: 'Research', description: 'Research scheduling engines from our own studies. Coming soon.', categories: ['analysis'], milestone: 'soon', maker: 'solvarium', engines: [] },
];
const RANK: Record<string, number> = { T0: 0, T1: 1, T2: 2, T3: 3 };
const cmpVer = (a: unknown, b: unknown): number => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };

export function kindOf(m: any): 'window' | 'command' | 'engine' | 'pack' {
  if ((m.windows || []).length) return 'window';
  if ((m.commands || []).length) return 'command';
  if ((m.engine || []).length) return 'engine';
  return 'pack';
}
// Shows on: where an installed add-in appears, from its manifest (contributes = SolvaMod points, placements of windows and commands,
// assets = the lists a data pack adds to). [{ k, v? }] in manifest order, no repeats; v = the ribbon group of a ribbon.group placement.
const POINT_PLACE: Record<string, string> = { band: 'home_band', homePanel: 'home_panel', statusItem: 'status', slashCommand: 'slash', homeMenuItem: 'home_menu' };
const AT_PLACE: Record<string, string> = { 'ribbon.group': 'ribbon', 'gantt.rowMenu': 'gantt_menu', 'gantt.barMenu': 'gantt_menu', 'link.menu': 'gantt_menu', palette: 'palette', 'main.tab': 'tab', 'dock.right': 'dock', 'dock.bottom': 'dock' };
const ASSET_PLACE = ['calendars', 'checks', 'layouts', 'wiki'];
export function placesOf(m: any): Array<{ k: string; v?: string }> {
  const out: Array<{ k: string; v?: string }> = [], seen = new Set<string>(), add = (k: string, v?: string | null) => { const id = k + ':' + (v || ''); if (!seen.has(id)) { seen.add(id); out.push(v ? { k, v } : { k }); } };
  for (const p of Object.keys((m && m.contributes) || {})) if (POINT_PLACE[p]) add(POINT_PLACE[p]);
  for (const w of (m && m.windows) || []) { for (const p of w.placements || []) add(AT_PLACE[p.at] || 'palette', p.at === 'ribbon.group' ? p.tab : null); add('palette'); } // every window is in the palette (runtime.js)
  for (const c of (m && m.commands) || []) for (const p of c.placements || []) add(AT_PLACE[p.at] || 'palette', p.at === 'ribbon.group' ? p.tab : null);
  for (const k of Object.keys((m && m.assets) || {})) add(ASSET_PLACE.includes(k) ? k : 'asset', ASSET_PLACE.includes(k) ? null : k);
  return out;
}

// Go there (CPA CP13): the tab an add-in without a window of its own shows on. A window opens inside the Add-ins tab (null), a data pack
// lives in its list (null); a Home point goes Home, a ribbon or Gantt menu command goes to the Gantt.
export function goTarget(m: any): 'home' | 'gantt' | null {
  if (((m && m.windows) || []).length) return null;
  const ks = placesOf(m).map((p) => p.k);
  if (ks.some((k) => k.startsWith('home_'))) return 'home';
  if (ks.includes('ribbon') || ks.includes('gantt_menu')) return 'gantt';
  return null;
}

export const tierOf = (m: { scopes?: string[] }): string => (m.scopes || []).reduce((t, s) => (RANK[scopeTier(s)] > RANK[t] ? scopeTier(s) : t), 'T0');

export function listings({ catalogue = [], company = [], installed = [], pub = [], coming = [] }: { catalogue?: any[]; company?: any[]; installed?: any[]; pub?: any[]; coming?: any[] } = {}): StoreListing[] {
  const by = new Map<string, StoreListing>();
  const put = (key: string, base: Record<string, any>, src: string): StoreListing => {
    const cur = by.get(key);
    if (!cur) {
      const created: StoreListing = { key, name: '', version: '', author: '', kind: 'pack', tier: 'T0', maker: '', categories: [], worksWith: [], installs: null, rating: null, description: '', icon: null, verified: false, ...base, sources: new Set([src]), installed: null, update: null };
      by.set(key, created);
      return created;
    }
    cur.sources.add(src);
    for (const [k, v] of Object.entries(base)) if (v != null && v !== '' && !(Array.isArray(v) && !v.length) && (cur[k] == null || cur[k] === '' || (Array.isArray(cur[k]) && !cur[k].length))) cur[k] = v;
    return cur;
  };
  for (const c of catalogue || []) put(c.key, { key: c.key, name: c.name, version: c.version, author: c.author || 'Solvarium', verified: c.author === 'Solvarium', description: c.description || '', icon: c.icon || null, kind: c.kind || 'pack', tier: c.tier || 'T0', scopes: c.scopes || null, categories: c.categories || [], worksWith: c.worksWith || [], installs: c.installs ?? null, rating: c.rating ?? null, file: c.file, updatedAt: c.updatedAt || null, maker: c.maker || null }, 'solvarium');
  // PLG-060: approved listings of the public store (plugins/storePublic.js toCatalogue); `publicKey` marks where Get fetches it
  for (const c of pub || []) { const e = put(c.key, { ...c }, 'public'); e.publicKey = c.key; if (cmpVer(c.version, e.version) > 0) e.version = c.version; }
  for (const p of company || []) {
    if (!p.live || p.removedAt) continue; // only a deployed version is offered to the members
    const e = put(p.key, { key: p.key, name: p.name, version: p.live, author: '', kind: p.kind || null, tier: p.tier || null, updatedAt: p.liveAt || null }, 'company');
    if (cmpVer(p.live, e.version) > 0) e.version = p.live; // the organisation deployed a newer one than the catalogue has
    e.org = { live: p.live, refused: p.refused || null, imported: !!p.imported };
  }
  for (const r of installed || []) {
    const m = r.manifest, e = put(r.key, { key: r.key, name: m.name, version: r.version, author: (m.author && m.author.name) || '', description: m.description || '', icon: m.icon || null, kind: kindOf(m), tier: tierOf(m) }, 'file');
    if (by.get(r.key)!.sources.size > 1) e.sources.delete('file'); // a catalogue or company listing installed here is not "from a file"
    e.installed = r.version; e.enabled = !!r.enabled;
  }
  for (const c of coming || []) if (!by.has(c.key)) put(c.key, { ...c, version: '', author: '', maker: c.maker || 'community', coming: c.milestone }, 'solvarium');
  for (const e of by.values()) {
    if (!e.maker) e.maker = e.sources.has('company') && !e.sources.has('solvarium') ? 'company' : 'solvarium';
    if (!e.kind) e.kind = 'pack';
    if (!e.tier) e.tier = 'T0';
    if (e.installed && cmpVer(e.version, e.installed) > 0) e.update = e.version;
  }
  return [...by.values()];
}

export function counts(list: StoreListing[]): Record<string, number> {
  const out: Record<string, number> = { all: list.length, installed: 0, company: 0, updates: 0 };
  for (const c of CATEGORIES) out[c] = 0;
  for (const m of MAKERS) out['by_' + m] = 0;
  for (const e of list) {
    out['by_' + e.maker]++;
    if (e.installed) out.installed++;
    if (e.sources.has('company')) out.company++;
    if (e.update) out.updates++;
    for (const c of e.categories) if (c in out) out[c]++;
  }
  return out;
}

export function view(list: StoreListing[], { nav = 'all', category = '', q = '', works = '', sort = 'popular', maker = '' }: { nav?: string; category?: string; q?: string; works?: string; sort?: string; maker?: string } = {}): StoreListing[] {
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  const out = list.filter((e) => (nav === 'all' || (nav === 'installed' ? !!e.installed : nav === 'company' ? e.sources.has('company') : !!e.update))
    && (!category || e.categories.includes(category)) && (!maker || e.maker === maker)
    && (!works || !e.worksWith.length || e.worksWith.includes(works)) // a listing that names nothing is not filtered out (unknown)
    && words.every((w) => (e.name + ' ' + e.key + ' ' + e.description + ' ' + e.author).toLowerCase().includes(w)));
  const byName = (a: StoreListing, b: StoreListing) => String(a.name).localeCompare(String(b.name));
  return out.sort(sort === 'name' ? byName : sort === 'updated' ? (a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')) || byName(a, b)
    : (a, b) => (b.installs || 0) - (a.installs || 0) || (b.rating || 0) - (a.rating || 0) || byName(a, b));
}
