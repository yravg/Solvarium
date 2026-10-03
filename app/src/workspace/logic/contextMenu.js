// The context-menu service (U06 SP-UX-06-02): contributions per scope, one group order everywhere (EDIT, CLIPBOARD, LOGIC AND RESOURCES, VIEW), shortcut
// hints read from the hotkey registry, unavailable items kept visible and greyed with the reason. Same registry pattern as viewMenu.js: a screen adds
// its entries with registerContextMenu and edits no shared list. Pure: no DOM, no React (the host is workspace/kit/KitHost.jsx).
//
//   registerContextMenu({ id, scope, order?, items: (ctx) => [item] }) -> unregister      scope: 'gantt:row' | 'gantt:*' | '*' | [scopes]
//   item = { key, label, group?, hint?, hotkey?, needs?, disabled?, reason?, run?, danger?, sub?, order? }
//        group: 'edit' | 'clipboard' | 'logic' | 'view' | 'other'; hotkey = a hotkey registry id (the live key is the hint); needs = 'planner' (a viewer sees it greyed)
//   buildContextMenu(scope, ctx) -> { scope, groups: [{ id, items }], items: [flat, with { sep: true } between groups] }
//   contextScopes() -> [{ scope, ids }]   the audit: which scopes have contributions
//   ctx = { role?, t?, hotkeys?: registry, platform? } plus whatever the contributors need (app, api, ids ...)
import { formatCombo } from './hotkeys.js';

export const GROUP_ORDER = ['edit', 'clipboard', 'logic', 'view', 'other'];
const contributions = new Map();

export function registerContextMenu(c) {
  if (!c || !c.id || typeof c.items !== 'function' || !c.scope) throw new Error('context contribution needs id, scope and items()');
  contributions.set(c.id, { order: 100, ...c, scopes: [].concat(c.scope) });
  return () => { if (contributions.get(c.id) && contributions.get(c.id).items === c.items) contributions.delete(c.id); };
}
export const unregisterContextMenu = (id) => contributions.delete(id);

const inScope = (pat, scope) => pat === '*' || pat === scope || (pat.endsWith(':*') && scope.startsWith(pat.slice(0, -1)));
export const contextScopes = () => {
  const m = new Map();
  for (const c of contributions.values()) for (const s of c.scopes) { if (!m.has(s)) m.set(s, []); m.get(s).push(c.id); }
  return [...m].map(([scope, ids]) => ({ scope, ids })).sort((a, b) => (a.scope < b.scope ? -1 : 1));
};

const ROLE_RANK = { viewer: 0, planner: 1, admin: 2 };
function finish(it, ctx) {
  const out = { ...it };
  out.group = GROUP_ORDER.includes(it.group) ? it.group : 'other';
  const t = ctx.t || ((k) => k);
  if (it.needs && (ROLE_RANK[ctx.role || 'planner'] || 0) < (ROLE_RANK[it.needs] || 0)) { out.disabled = true; out.reason = it.reason || t('ws.cmd.r_viewer'); }
  if (it.disabled && typeof it.disabled === 'string') { out.reason = out.reason || it.disabled; out.disabled = true; }
  if (out.disabled && !out.reason) out.reason = t('ws.cmd.r_unavailable');
  out.disabled = !!out.disabled;
  if (it.hotkey && ctx.hotkeys) {
    const k = ctx.hotkeys.keyOf(it.hotkey);
    out.hint = k ? formatCombo(k, ctx.platform || 'win') : (it.hint || '');
  }
  if (Array.isArray(it.sub)) out.sub = it.sub.map(s => finish(s, ctx));
  return out;
}

export function buildContextMenu(scope, ctx = {}) {
  const found = [];
  for (const c of [...contributions.values()].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1))) {
    if (!c.scopes.some(p => inScope(p, scope))) continue;
    let items;
    try { items = c.items({ ...ctx, scope }) || []; } catch { continue; }   // a contribution that throws is skipped: the menu always opens
    items.forEach((it, i) => found.push({ ...it, _o: (it.order != null ? it.order : i) + c.order * 1000 }));
  }
  const seen = new Set(), groups = GROUP_ORDER.map(id => ({ id, items: [] }));
  for (const it of found.sort((a, b) => a._o - b._o)) {
    if (it.key && seen.has(it.key)) continue;     // the same entry offered twice shows once
    if (it.key) seen.add(it.key);
    const f = finish(it, ctx); delete f._o;
    groups.find(g => g.id === f.group).items.push(f);
  }
  const used = groups.filter(g => g.items.length);
  const items = [];
  used.forEach((g, i) => { if (i) items.push({ sep: true, key: 'sep-' + g.id }); items.push(...g.items); });
  return { scope, groups: used, items };
}
