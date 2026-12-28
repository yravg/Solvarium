// Metric-set (scheme) library in browser storage, beside the Projects store (F08/F09, T-27-06/T-27-08, T-26-08).
// Stored shape under STORE_KEY (schema version 1):
//   { format: 'schedmate.schemes', version: 1,
//     sets:   [{ id, name, preset, metrics: [{ code, weight, ...band overrides }], custom: [metric defs], updated }],
//     attach: { [projectKey]: setId } }          projectKey = Projects store id of the open project, else its name
// Every function below is pure on the library object except load/save, which guard every storage access
// (a blocked or corrupt store reads as an empty library). Weights are never forced to total 100 (owner decision).
import { exportScheme, importScheme, DEFAULT_SCHEME } from './metrics.js';

export const STORE_KEY = 'schedmate.schemes';
export const STORE_VERSION = 1;

export interface SchemeMetricEntry {
  code: string;
  weight?: number;
  [key: string]: unknown;
}

export interface SchemeSpec {
  preset?: string | null;
  from?: string;
  name?: string;
  metrics: SchemeMetricEntry[];
  custom?: Array<Record<string, unknown>>;
}

export interface StoredSchemeSet extends SchemeSpec {
  id: string;
  name: string;
  updated: number;
}

export interface SchemeLibrary {
  format: typeof STORE_KEY;
  version: typeof STORE_VERSION;
  sets: StoredSchemeSet[];
  attach: Record<string, string>;
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export const emptyLib = (): SchemeLibrary => ({ format: STORE_KEY, version: STORE_VERSION, sets: [], attach: {} });

export function loadSchemes(storage: StorageLike | null | undefined): SchemeLibrary {
  try {
    const t = storage && storage.getItem(STORE_KEY);
    const j = t ? JSON.parse(t) : null;
    if (!j || j.format !== STORE_KEY || j.version !== STORE_VERSION || !Array.isArray(j.sets)) return emptyLib();
    return { ...emptyLib(), sets: j.sets, attach: j.attach && typeof j.attach === 'object' ? j.attach : {} };
  } catch { return emptyLib(); }
}
export function saveSchemes(storage: StorageLike, lib: SchemeLibrary): boolean {
  try { storage.setItem(STORE_KEY, JSON.stringify({ ...lib, format: STORE_KEY, version: STORE_VERSION })); return true; } catch { return false; }
}

const newId = (lib: SchemeLibrary): string => { let n = lib.sets.length + 1; while (lib.sets.some(s => s.id === 's' + n)) n++; return 's' + n; };
const clean = (scheme: SchemeSpec): SchemeSpec => ({ preset: scheme.preset || null, ...(scheme.from ? { from: scheme.from } : {}), metrics: scheme.metrics.map(m => ({ ...m })), custom: (scheme.custom || []).map(c => ({ ...c })) });
const uniqueName = (lib: SchemeLibrary, name: string): string => { let n = name, i = 2; while (lib.sets.some(s => s.name === n)) n = name + ' (' + i++ + ')'; return n; };

/** Save a scheme as a new named set. Returns { lib, id }. */
export function createSet(lib: SchemeLibrary, name: string, scheme: SchemeSpec, now = Date.now()): { lib: SchemeLibrary; id: string } {
  const nm = String(name || '').trim();
  if (!nm) throw new Error('name is required');
  const id = newId(lib);
  return { lib: { ...lib, sets: [...lib.sets, { id, name: uniqueName(lib, nm), ...clean(scheme), updated: now }] }, id };
}
/** Overwrite an existing set's metrics with the scheme on screen. */
export function updateSet(lib: SchemeLibrary, id: string, scheme: SchemeSpec, now = Date.now()): SchemeLibrary {
  if (!lib.sets.some(s => s.id === id)) throw new Error('no set ' + id);
  return { ...lib, sets: lib.sets.map(s => (s.id === id ? { ...s, ...clean(scheme), updated: now } : s)) };
}
export function duplicateSet(lib: SchemeLibrary, id: string, now = Date.now()): { lib: SchemeLibrary; id: string } {
  const s = lib.sets.find(x => x.id === id);
  if (!s) throw new Error('no set ' + id);
  return createSet(lib, s.name + ' copy', s, now);
}
/** Delete a set; projects attached to it fall back to the default. */
export function deleteSet(lib: SchemeLibrary, id: string): SchemeLibrary {
  const attach = Object.fromEntries(Object.entries(lib.attach).filter(([, v]) => v !== id));
  return { ...lib, sets: lib.sets.filter(s => s.id !== id), attach };
}
export function attachSet(lib: SchemeLibrary, projectKey: string, id: string | null | undefined): SchemeLibrary {
  if (id != null && !lib.sets.some(s => s.id === id)) throw new Error('no set ' + id);
  const attach = { ...lib.attach };
  if (id == null) delete attach[projectKey]; else attach[projectKey] = id;
  return { ...lib, attach };
}
export const attachedSet = (lib: SchemeLibrary, projectKey: string): StoredSchemeSet | null => lib.sets.find(s => s.id === lib.attach[projectKey]) || null;
export const schemeOfSet = (s: SchemeSpec): SchemeSpec => clean(s);

// The active metric set every health consumer reads (T-26-11): the session edit, else the one saved on the open
// version, else the set attached to the project, else DEFAULT_SCHEME. ctx needs { an, isDemo, project, store, meta }.
export const browserStore = (): StorageLike | null => { try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; } };
export const projectKeyOf = (ctx: any): string => (ctx.store && ctx.store.openId) || (ctx.meta && ctx.meta.name) || '';
export function activeScheme(ctx: any, storage: StorageLike | null | undefined = browserStore()): SchemeSpec {
  const bag = (ctx.an && ctx.an.quality) || {};
  if (bag.scheme) return bag.scheme;
  if (ctx.isDemo) return DEFAULT_SCHEME;
  if (ctx.project && ctx.project.assurance && ctx.project.assurance.scheme) return ctx.project.assurance.scheme;
  const set = attachedSet(loadSchemes(storage), projectKeyOf(ctx));
  return set ? { ...schemeOfSet(set), name: set.name } : DEFAULT_SCHEME;
}

/** One set as a scheme file (format schedmate.scheme.v1, plus its name). */
export const exportSet = (s: StoredSchemeSet): string => exportScheme({ name: s.name, ...clean(s) });
/** Import a scheme file as a new set. Throws a readable error and leaves `lib` untouched when the file is refused. */
export function importSet(lib: SchemeLibrary, text: string, fallbackName = 'Imported', now = Date.now()): { lib: SchemeLibrary; id: string } {
  const scheme = importScheme(text);
  let name = fallbackName;
  try { const j = JSON.parse(text); if (j && typeof j.name === 'string' && j.name.trim()) name = j.name; } catch { /* importScheme already parsed it */ }
  return createSet(lib, name, scheme, now);
}
