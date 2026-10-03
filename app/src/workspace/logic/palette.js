// The command palette model (F28, SP-17-02, SP-04-11): one list of everything the planner can ask for by name, one ranked search over it. Commands (commands.js),
// feature windows (the registry), main views and activities. Disabled rows stay in the result and say why (viewer role, nothing selected, not available);
// Enter on one does nothing. Pure: the overlay (workspace/kit/Palette.jsx) renders it.
//
//   buildPaletteItems(ctx) -> [{ id, kind, name, path, key, disabled, reason, hay, run }]
//        ctx = { t, role, commands, features, hotkeys, platform, tabs?, project?, state? (the commandState ctx: { app, api }) , catName? }
//   searchPalette(items, query, o) -> { rows: [{ item, score, hl }], shown, total, mode, matches, activityMatches }   matches = commands, windows and views found (of `total`)       o = { limit, recent: [ids] }
//        query prefixes: '>' commands only, ':' windows only, '@' activities only; plain text searches all kinds
import { commandName, groupName, commandState } from './commands.js';
import { canOpen, CATEGORIES } from '../registry.js';
import { formatCombo } from './hotkeys.js';

const KIND_RANK = { command: 0, view: 1, feature: 2, activity: 3 };

export function buildPaletteItems(ctx) {
  const t = ctx.t, out = [], hk = ctx.hotkeys, plat = ctx.platform || 'win';
  const keyText = (id) => { const k = hk && hk.keyOf(id); return k ? formatCombo(k, plat) : ''; };
  for (const c of ctx.commands) {
    const st = ctx.state ? commandState(c, ctx.state) : { disabled: !!c.na, reason: c.na || '' };
    const name = t(commandName(c.id));
    out.push({
      id: 'cmd:' + c.id, kind: 'command', name, path: t(groupName(c.group)) + ' › ' + name, key: keyText(c.keyId || c.id), disabled: st.disabled,
      reason: st.disabled ? (/^ws\./.test(st.reason) ? t(st.reason) : st.reason) : '', na: !!st.na, hay: [name, c.id, t(groupName(c.group))].join(' ').toLowerCase(), run: c.run ? () => c.run(ctx.state) : null,
    });
  }
  for (const v of ctx.tabs || []) {
    out.push({ id: 'view:' + v.key, kind: 'view', name: v.label, path: t('ws.pal.p_view') + ' › ' + v.label, key: '', disabled: false, reason: '', hay: (v.label + ' ' + v.key + ' view tab').toLowerCase(), run: () => ctx.state.api.goTab(v.key) });
  }
  const cat = new Map(CATEGORIES.map(c => [c.id, c.name]));
  for (const f of ctx.features || []) {
    const g = canOpen(f, ctx.role || 'planner');
    out.push({
      id: 'win:' + f.id, kind: 'feature', name: f.name, path: t('ws.pal.p_window') + ' › ' + (cat.get(f.category) || f.category), key: keyText('feature:' + f.id), disabled: !g.ok, reason: g.ok ? '' : g.reason, fid: f.id,
      hay: [f.name, f.id, ...(f.keywords || [])].join(' ').toLowerCase(), run: () => ctx.state.api.open(f.id),
    });
  }
  if (ctx.project) {
    for (const a of ctx.project.activities) {
      out.push({
        id: 'act:' + a.id, kind: 'activity', name: a.id + '  ' + a.name, path: t('ws.pal.p_activity') + (a.wbs ? ' › ' + a.wbs : ''), key: '', disabled: false, reason: '', aid: a.id,
        hay: [a.id, a.name, a.wbs || '', ...Object.keys(a.req || {})].join(' ').toLowerCase(), run: () => { ctx.state.api.select([a.id]); ctx.state.api.goTab('gantt'); if (ctx.reveal) ctx.reveal(a.id); },
      });
    }
  }
  return out;
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function scoreOf(it, q, toks) {
  const name = it.name.toLowerCase(), id = it.id.split(':')[1].toLowerCase();
  let s = 0;
  if (it.kind === 'activity') { const aid = it.aid.toLowerCase(); if (aid === q) s = 1000; else if (aid.startsWith(q)) s = 700; }
  if (!s && id === q) s = 950;
  if (!s && it.key && it.key.toLowerCase() === q) s = 900;
  if (!s && name.startsWith(q)) s = 800;
  if (!s && toks.length > 1) { const words = name.split(/[^a-z0-9]+/).filter(Boolean); if (toks.every(t => words.some(w => w.startsWith(t)))) s = 650; }
  if (!s && new RegExp('(^|[^a-z0-9])' + esc(q)).test(name)) s = 600;
  if (!s && name.includes(q)) s = 450;
  if (!s && it.path.toLowerCase().includes(q)) s = 250;
  if (!s && it.hay.includes(q)) s = 200;
  if (!s && toks.length > 1 && toks.every(x => it.hay.includes(x) || (it.key || '').toLowerCase().includes(x))) s = 120;
  return s;
}

export function searchPalette(items, query, o = {}) {
  let q = String(query || '').trim(), mode = 'all';
  if (q[0] === '>') { mode = 'command'; q = q.slice(1).trim(); } else if (q[0] === ':') { mode = 'feature'; q = q.slice(1).trim(); } else if (q[0] === '@') { mode = 'activity'; q = q.slice(1).trim(); }
  const pool = items.filter(i => (mode === 'all' ? true : i.kind === mode));
  const total = items.filter(i => i.kind === 'command' || i.kind === 'feature').length;
  const limit = o.limit || 40;
  if (!q) {
    const rec = (o.recent || []).map(id => pool.find(i => i.id === id)).filter(Boolean);
    const rest = pool.filter(i => i.kind !== 'activity' && !rec.includes(i)).sort((a, b) => (a.disabled - b.disabled) || KIND_RANK[a.kind] - KIND_RANK[b.kind]);
    const rows = [...rec, ...(mode === 'activity' ? pool : rest)].slice(0, limit).map(item => ({ item, score: 0, hl: null }));
    const na = pool.filter(i => i.kind !== 'activity').length;
    return { rows, shown: rows.length, total, mode, matches: mode === 'activity' ? pool.length : na, activityMatches: 0 };
  }
  const low = q.toLowerCase(), toks = low.split(/\s+/).filter(Boolean);
  const hits = [];
  for (const it of pool) {
    const s = scoreOf(it, low, toks);
    if (!s) continue;
    const at = it.name.toLowerCase().indexOf(low);
    hits.push({ item: it, score: s, hl: at >= 0 ? [at, at + low.length] : null });
  }
  hits.sort((a, b) => b.score - a.score || (a.item.disabled - b.item.disabled) || KIND_RANK[a.item.kind] - KIND_RANK[b.item.kind] || (a.item.name < b.item.name ? -1 : 1));
  const actHits = hits.filter(h => h.item.kind === 'activity').length;
  return { rows: hits.slice(0, limit), shown: Math.min(hits.length, limit), total, mode, matches: mode === 'activity' ? hits.length : hits.length - actHits, activityMatches: mode === 'all' ? actHits : 0 };
}

/** What Enter does on a row: nothing for a disabled one, else run it. -> { ran, reason? } */
export function activate(row) {
  const it = row && row.item;
  if (!it) return { ran: false, reason: 'none' };
  if (it.disabled) return { ran: false, reason: it.reason || 'disabled' };
  if (typeof it.run !== 'function') return { ran: false, reason: 'no handler' };
  it.run();
  return { ran: true };
}
export const pushRecentId = (list, id, max = 6) => [id, ...(list || []).filter(x => x !== id)].slice(0, max);
