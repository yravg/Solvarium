// Layout actions shared by the selector bar (F20 window, and its compact copy on the F09 table): list, apply, save, rename, duplicate, delete,
// publish, file export / import. The records live in the Gantt layout store (analysis/gantt/layouts.js, per user + project); the Gantt keys go
// through the app's own layout methods (gtApplyLayout ...), the table state through the view bus + F09 prefs. Browser-only (localStorage, Blob).
import { saveLayout, makeLayout, deleteLayout, publishLayout, renameShared, copyToUser, exportLayout, importLayout, listLayouts } from '../../analysis/gantt/layouts.js';
import { layoutSettings } from '../logic/selectorBar.js';
import { evalFilter } from '../logic/filterBuilder.js';
import { VIEWS } from '../logic/tableEngine.js';
import { bus } from '../logic/viewBus.js';

const ls = () => (typeof localStorage !== 'undefined' ? localStorage : null);
export const scopeOf = (api) => (api.app && api.app.gtScope ? api.app.gtScope() : { user: 'local', project: '' });
export const roleOf = (api) => (api.app && api.app.gtRole ? api.app.gtRole() : 'editor');
export const isAdmin = (api) => !!(api.app && api.app.gtIsAdmin && api.app.gtIsAdmin());
export function layouts(api) { try { return listLayouts(ls(), scopeOf(api)); } catch { return []; } }
export const currentId = (api) => ((api.app && api.app.state && api.app.state.gantt) || {}).layoutId || '';

/** The table state of every view now (bus first, then the F09 prefs). */
export function tablesNow(api) {
  const prefs = api.prefs('F09'), out = {};
  for (const v of VIEWS) { const t = bus.get('table.' + v) || prefs.get('table.' + v, null); if (t) out[v] = t; }
  return out;
}
export const sortsNow = () => Object.fromEntries(VIEWS.map(v => [v, bus.get('sort.' + v) || null]).filter(([, s]) => s));
export function settingsNow(api) { return layoutSettings(api.app && api.app.gtSettingsNow ? api.app.gtSettingsNow() : {}, tablesNow(api), sortsNow(), bus.get('filterDef') || null); }

const touch = (api, id) => { const p = api.prefs('F20'), m = p.get('lastUsed', {}); p.set('lastUsed', { ...m, [id]: Date.now() }); };
const pick = (api, id) => api.app && api.app.setState && api.app.setState(s => ({ gantt: { ...(s.gantt || {}), layoutId: id }, gtRev: (s.gtRev || 0) + 1 }));

/** Apply a layout to the Gantt (app) and to every table (bus + prefs), the sort and the saved filter definition. */
export function applyLayout(api, id) {
  const l = layouts(api).find(x => x.id === id); if (!l) return null;
  if (api.app && api.app.gtApplyLayout) api.app.gtApplyLayout(id);
  const s = l.settings || {}, prefs = api.prefs('F09');
  for (const [v, t] of Object.entries(s.tables || {})) { prefs.set('table.' + v, t); bus.set('table.' + v, t); }
  for (const v of VIEWS) bus.set('sort.' + v, (s.sorts || {})[v] || null);
  if (s.filterDef) {
    const p = api.project(), r = p ? evalFilter(p, s.filterDef, { cpm: api.cpm(), E: api.engine() }) : null;
    bus.set('filterDef', s.filterDef);
    bus.set('filter', r && r.active ? { ids: [...r.ids], links: r.links ? [...r.links] : null, chips: [{ id: 'f', label: 'Filter · ' + r.count + ' of ' + r.of + ' rows' }], def: s.filterDef, label: s.filterDef.name || '' } : null);
  } else { bus.set('filterDef', null); bus.set('filter', null); }
  touch(api, id);
  return l;
}
/** Save the current view as the current layout (own user layout), as a new one, or over an existing one of the user's. scope 'project' = publish (admin). */
export function saveAs(api, { mode = 'current', name, scope = 'user', targetId } = {}) {
  const all = layouts(api), sc = scopeOf(api), cur = all.find(l => l.id === (targetId || currentId(api)));
  const settings = settingsNow(api);
  if (scope === 'project') { const rec = publishLayout(ls(), { name: name || (cur ? cur.name : 'Team layout'), settings, owner: sc.user, project: sc.project }, { role: roleOf(api) }); pick(api, rec.id); touch(api, rec.id); return rec; }
  const own = cur && !cur.builtin && cur.scope === 'user' && cur.owner === sc.user;
  const base = mode !== 'new' && own ? cur : makeLayout({ name: name || (cur ? cur.name + ' (copy)' : 'My layout'), settings: {}, owner: sc.user, project: sc.project });
  const rec = saveLayout(ls(), { ...base, ...(name && mode !== 'current' ? { name } : {}), settings }, { role: roleOf(api) });
  pick(api, rec.id); touch(api, rec.id);
  return rec;
}
export function rename(api, id, name) {
  const l = layouts(api).find(x => x.id === id); if (!l || l.builtin) throw new Error('built-in layouts cannot be renamed');
  if (l.scope === 'project') return renameShared(ls(), id, name, { role: roleOf(api) });
  return saveLayout(ls(), { ...l, name: String(name || l.name).trim() || l.name }, { role: roleOf(api) });
}
export function duplicate(api, id) { const l = layouts(api).find(x => x.id === id); if (!l) return null; const rec = copyToUser(ls(), l, scopeOf(api)); pick(api, rec.id); return rec; }
export function remove(api, id) { const ok = deleteLayout(ls(), id, scopeOf(api).user); if (ok && currentId(api) === id) pick(api, null); return ok; }
export function publish(api, id) { const l = layouts(api).find(x => x.id === id); if (!l) return null; const sc = scopeOf(api); return publishLayout(ls(), { name: l.name, settings: l.settings, owner: sc.user, project: sc.project }, { role: roleOf(api) }); }
export function toFile(api, id) {
  const l = layouts(api).find(x => x.id === id) || { name: 'Current view', owner: scopeOf(api).user, scope: 'user', settings: settingsNow(api) };
  const text = exportLayout(l);
  try {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = String(l.name).replace(/[^\w.-]+/g, '_') + '.layout.json'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch { /* no download in this browser: the text is returned */ }
  return text;
}
export function fromFile(api, text) { const rec = importLayout(ls(), text, scopeOf(api)); applyLayout(api, rec.id); pick(api, rec.id); return rec; }
