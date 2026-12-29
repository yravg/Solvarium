import {
  saveLayout, makeLayout, deleteLayout, publishLayout, renameShared,
  copyToUser, exportLayout, importLayout, listLayouts,
} from '../../analysis/gantt/layouts.ts';
import { layoutSettings } from '../logic/selectorBar.ts';
import { evalFilter } from '../logic/filterBuilder.ts';
import { VIEWS } from '../logic/tableEngine.ts';
import { bus } from '../logic/viewBus.js';

export interface LayoutScope {
  user: string;
  project: string;
}

export interface LayoutRecord {
  id: string;
  name: string;
  owner?: string;
  scope?: string;
  builtin?: boolean;
  settings?: {
    tables?: Record<string, unknown>;
    sorts?: Record<string, unknown>;
    filterDef?: { name?: string; [key: string]: unknown } | null;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface SaveLayoutOptions {
  mode?: 'current' | 'new' | string;
  name?: string;
  scope?: 'user' | 'project' | string;
  targetId?: string;
}

export interface LayoutActionsApi {
  app?: {
    state?: { gantt?: { layoutId?: string }; gtRev?: number };
    setState?: (patch: (s: { gantt?: Record<string, unknown>; gtRev?: number }) => Record<string, unknown>) => void;
    gtScope?: () => LayoutScope;
    gtRole?: () => string;
    gtIsAdmin?: () => boolean;
    gtSettingsNow?: () => Record<string, unknown>;
    gtApplyLayout?: (id: string) => void;
    startUTC?: () => number;
  };
  prefs: (id: string) => {
    get: <T>(key: string, fallback: T) => T;
    set: (key: string, value: unknown) => void;
  };
  project: () => unknown;
  cpm: () => unknown;
  engine: () => unknown;
}

const ls = (): Storage | null => (typeof localStorage !== 'undefined' ? localStorage : null);
export const scopeOf = (api: LayoutActionsApi): LayoutScope =>
  api.app && api.app.gtScope ? api.app.gtScope() : { user: 'local', project: '' };
export const roleOf = (api: LayoutActionsApi): string => (api.app && api.app.gtRole ? api.app.gtRole() : 'editor');
export const isAdmin = (api: LayoutActionsApi): boolean => !!(api.app && api.app.gtIsAdmin && api.app.gtIsAdmin());
export function layouts(api: LayoutActionsApi): LayoutRecord[] {
  try { return listLayouts(ls(), scopeOf(api)) as LayoutRecord[]; } catch { return []; }
}
export const currentId = (api: LayoutActionsApi): string =>
  ((api.app && api.app.state && api.app.state.gantt) || {}).layoutId || '';

export function tablesNow(api: LayoutActionsApi): Record<string, unknown> {
  const prefs = api.prefs('F09');
  const out: Record<string, unknown> = {};
  for (const v of VIEWS as string[]) {
    const t = bus.get('table.' + v) || prefs.get('table.' + v, null);
    if (t) out[v] = t;
  }
  return out;
}

export const sortsNow = (): Record<string, unknown> =>
  Object.fromEntries((VIEWS as string[]).map((v) => [v, bus.get('sort.' + v) || null]).filter(([, s]) => Boolean(s)));

export function settingsNow(api: LayoutActionsApi): Record<string, unknown> {
  return layoutSettings(
    api.app && api.app.gtSettingsNow ? api.app.gtSettingsNow() : {},
    tablesNow(api),
    sortsNow(),
    bus.get('filterDef') || null,
  );
}

const touch = (api: LayoutActionsApi, id: string): void => {
  const p = api.prefs('F20');
  const m = p.get<Record<string, number>>('lastUsed', {});
  p.set('lastUsed', { ...m, [id]: Date.now() });
};
const pick = (api: LayoutActionsApi, id: string | null): void => {
  if (api.app && api.app.setState) {
    api.app.setState((s) => ({ gantt: { ...(s.gantt || {}), layoutId: id }, gtRev: (s.gtRev || 0) + 1 }));
  }
};

export function applyLayout(api: LayoutActionsApi, id: string): LayoutRecord | null {
  const l = layouts(api).find((x) => x.id === id);
  if (!l) return null;
  if (api.app && api.app.gtApplyLayout) api.app.gtApplyLayout(id);
  const s = l.settings || {}, prefs = api.prefs('F09');
  for (const [v, t] of Object.entries(s.tables || {})) { prefs.set('table.' + v, t); bus.set('table.' + v, t); }
  for (const v of VIEWS as string[]) bus.set('sort.' + v, (s.sorts || {})[v] || null);
  if (s.filterDef) {
    const p = api.project();
    const day0 = api.app && typeof api.app.startUTC === 'function' ? api.app.startUTC() : Date.UTC(2024, 6, 15);
    const r = p ? evalFilter(p, s.filterDef, { cpm: api.cpm(), E: api.engine(), day0 }) : null;
    bus.set('filterDef', s.filterDef);
    bus.set(
      'filter',
      r && r.active
        ? {
            ids: [...r.ids],
            links: r.links ? [...r.links] : null,
            chips: [{ id: 'f', label: 'Filter · ' + r.count + ' of ' + r.of + ' rows' }],
            def: s.filterDef,
            label: s.filterDef.name || '',
          }
        : null,
    );
  } else {
    bus.set('filterDef', null);
    bus.set('filter', null);
  }
  touch(api, id);
  return l;
}

export function saveAs(api: LayoutActionsApi, { mode = 'current', name, scope = 'user', targetId }: SaveLayoutOptions = {}): LayoutRecord {
  const all = layouts(api), sc = scopeOf(api), cur = all.find((l) => l.id === (targetId || currentId(api)));
  const settings = settingsNow(api);
  if (scope === 'project') {
    const rec = publishLayout(ls(), { name: name || (cur ? cur.name : 'Team layout'), settings, owner: sc.user, project: sc.project }, { role: roleOf(api) }) as LayoutRecord;
    pick(api, rec.id);
    touch(api, rec.id);
    return rec;
  }
  const own = cur && !cur.builtin && cur.scope === 'user' && cur.owner === sc.user;
  const base = mode !== 'new' && own ? cur : makeLayout({ id: undefined, name: name || (cur ? cur.name + ' (copy)' : 'My layout'), settings: {}, owner: sc.user, project: sc.project });
  const rec = saveLayout(ls(), { ...base, ...(name && mode !== 'current' ? { name } : {}), settings }, { role: roleOf(api) }) as LayoutRecord;
  pick(api, rec.id);
  touch(api, rec.id);
  return rec;
}

export function rename(api: LayoutActionsApi, id: string, name: string): LayoutRecord {
  const l = layouts(api).find((x) => x.id === id);
  if (!l || l.builtin) throw new Error('built-in layouts cannot be renamed');
  if (l.scope === 'project') return renameShared(ls(), id, name, { role: roleOf(api) }) as LayoutRecord;
  return saveLayout(ls(), { ...l, name: String(name || l.name).trim() || l.name }, { role: roleOf(api) }) as LayoutRecord;
}

export function duplicate(api: LayoutActionsApi, id: string): LayoutRecord | null {
  const l = layouts(api).find((x) => x.id === id);
  if (!l) return null;
  const rec = copyToUser(ls(), l, scopeOf(api)) as LayoutRecord;
  pick(api, rec.id);
  return rec;
}

export function remove(api: LayoutActionsApi, id: string): boolean {
  const ok = Boolean(deleteLayout(ls(), id, scopeOf(api).user));
  if (ok && currentId(api) === id) pick(api, null);
  return ok;
}

export function publish(api: LayoutActionsApi, id: string): LayoutRecord | null {
  const l = layouts(api).find((x) => x.id === id);
  if (!l) return null;
  const sc = scopeOf(api);
  return publishLayout(ls(), { name: l.name, settings: l.settings, owner: sc.user, project: sc.project }, { role: roleOf(api) }) as LayoutRecord;
}

export function toFile(api: LayoutActionsApi, id?: string): string {
  const l = layouts(api).find((x) => x.id === id) || { name: 'Current view', owner: scopeOf(api).user, scope: 'user', settings: settingsNow(api) };
  const text: string = exportLayout(l);
  try {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = String(l.name).replace(/[^\w.-]+/g, '_') + '.layout.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch { /* no download in this browser: the text is returned */ }
  return text;
}

export function fromFile(api: LayoutActionsApi, text: string): LayoutRecord {
  const rec = importLayout(ls(), text, scopeOf(api)) as LayoutRecord;
  applyLayout(api, rec.id);
  pick(api, rec.id);
  return rec;
}
