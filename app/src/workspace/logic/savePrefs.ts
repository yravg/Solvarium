// UI-SAVE-UNDO: the owner's undo and autosave preferences (Settings > Undo and saving). Pure: a Storage in, plain values out, never throws.
//   undoSteps  how many edits Undo can walk back (1..100000, default 200)
//   autoSave   on: a recovery copy plus a ring of automatic saves while there are unsaved edits
//   autoMax    how many automatic saves are kept per project (1..50, default 10); manual saves are never counted or pruned
//   autoSec    seconds between automatic saves (10..600, default 30)
//   backSteps  how many views the Back button remembers (5..200, default 40; the view history, not the edit undo)
//   backupMax  how many manual backups (one per Save version) are kept per project (1..50, default 8; W-57). A record saved before it existed reads as 8.
import { bestEffort } from '../../util/safe.ts';
export interface SavePrefs {
  undoSteps: number;
  autoSave: boolean;
  autoMax: number;
  autoSec: number;
  backupMax: number;
  backSteps: number;
}

export type SaveNumericPrefKey = 'undoSteps' | 'autoMax' | 'autoSec' | 'backupMax' | 'backSteps';

export interface SavePrefsStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export const KEY = 'airl.prefs.save.v1';
export const DEFAULTS: Readonly<SavePrefs> = Object.freeze({ undoSteps: 200, autoSave: true, autoMax: 10, autoSec: 30, backupMax: 8, backSteps: 40 });
export const LIMITS: Readonly<Record<SaveNumericPrefKey, readonly [number, number]>> = Object.freeze({ undoSteps: [1, 100000], autoMax: [1, 50], autoSec: [10, 600], backupMax: [1, 50], backSteps: [5, 200] });

const num = (v: unknown, key: SaveNumericPrefKey): number => {
  const n = v === '' || v == null ? NaN : Number(v), [lo, hi] = LIMITS[key];
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : DEFAULTS[key];
};
/** any value -> a complete, clamped preference record (text or blank falls back to the default) */
export const clean = (p: unknown): SavePrefs => { const o = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>; return { undoSteps: num(o.undoSteps, 'undoSteps'), autoSave: typeof o.autoSave === 'boolean' ? o.autoSave : DEFAULTS.autoSave, autoMax: num(o.autoMax, 'autoMax'), autoSec: num(o.autoSec, 'autoSec'), backupMax: num(o.backupMax, 'backupMax'), backSteps: num(o.backSteps, 'backSteps') }; };

export function readPrefs(storage?: SavePrefsStorageLike | null): SavePrefs {
  try { return clean(JSON.parse(storage?.getItem(KEY) || 'null')); } catch { return clean(null); }
}
/** merge a patch into the stored preferences; a refused write (quota, blocked storage) still returns the new values, the caller keeps them for the session */
export function writePrefs(storage: SavePrefsStorageLike | null | undefined, patch: Partial<SavePrefs>): SavePrefs {
  const next = clean({ ...readPrefs(storage), ...patch });
  try { storage?.setItem(KEY, JSON.stringify(next)); } catch (e) { bestEffort('save preferences: storage blocked, kept for this session')(e); }
  return next;
}
/** the logbook depth: the project's own F31 depth first, then the owner's undo steps, then 200 */
export const depthOf = (project?: { ext?: { F31?: { depth?: number } } } | null, prefs?: Partial<SavePrefs> | null): number => { const e = project && project.ext && project.ext.F31; return e && e.depth && e.depth > 0 ? e.depth | 0 : (prefs && prefs.undoSteps) || DEFAULTS.undoSteps; };
