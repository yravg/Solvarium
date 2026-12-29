import { bestEffort } from './safe.ts';

export const MIGRATED_FLAG = 'solv.storageMigrated.v2';
export const BACKUP_BUDGET_BYTES = 360_000;
export const AUTO_SAVE_MAX_KEYS = 2;

const BAK_INDEX_KEY = 'airl.projects.v1.bak';
const BAK_PREFIX = 'airl.projects.v1.bak.';
const AUTO_PREFIX = 'airl.ws.F05.auto.';

export interface StorageLike {
  length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface PruneBackupOptions {
  maxBytes?: number;
  maxAutoKeys?: number;
}

export interface PruneBackupResult {
  removedBackups: number;
  removedAutos: number;
  removedOrphans: number;
}

export interface MigrateStorageResult {
  migrated: number;
  deleted: number;
  pruned?: PruneBackupResult;
  skipped: boolean;
}

interface BackupIndexItem {
  id: string | number;
  at?: number;
  bytes?: number;
  [key: string]: unknown;
}

interface BackupIndex {
  items: BackupIndexItem[];
  [key: string]: unknown;
}

function defaultStorage(): StorageLike | null {
  return typeof localStorage !== 'undefined' ? localStorage : null;
}

export function pruneLocalBackupBudget(
  storage: StorageLike | null = defaultStorage(),
  { maxBytes = BACKUP_BUDGET_BYTES, maxAutoKeys = AUTO_SAVE_MAX_KEYS }: PruneBackupOptions = {},
): PruneBackupResult {
  if (!storage || typeof storage.length !== 'number' || typeof storage.key !== 'function') {
    return { removedBackups: 0, removedAutos: 0, removedOrphans: 0 };
  }
  let removedBackups = 0;
  let removedAutos = 0;
  let removedOrphans = 0;

  try {
    // 1. Prune airl.projects.v1.bak.* by total byte budget (keep newest; never touch airl.projects.v1.p.*)
    const rawIdx = storage.getItem(BAK_INDEX_KEY);
    let idx: BackupIndex | null = null;
    if (rawIdx) {
      try { idx = JSON.parse(rawIdx) as BackupIndex; } catch { idx = null; }
    }
    if (idx && Array.isArray(idx.items)) {
      const sorted = [...idx.items].sort((a, b) => (b.at || 0) - (a.at || 0) || (Number(b.id) || 0) - (Number(a.id) || 0));
      const keep: BackupIndexItem[] = [];
      const drop: BackupIndexItem[] = [];
      let total = 0;
      for (const it of sorted) {
        const key = BAK_PREFIX + it.id;
        const val = storage.getItem(key);
        const bytes = val != null ? val.length : (it.bytes || 0);
        if (keep.length === 0 || total + bytes <= maxBytes) {
          keep.push(it);
          total += bytes;
        } else {
          drop.push(it);
        }
      }
      if (drop.length) {
        storage.setItem(BAK_INDEX_KEY, JSON.stringify({ ...idx, items: keep }));
        for (const old of drop) {
          try {
            storage.removeItem(BAK_PREFIX + old.id);
            removedBackups++;
          } catch (e) { bestEffort('prune old backup payload')(e); }
        }
      }
      const keepIds = new Set(keep.map(x => String(x.id)));
      const allKeys: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k) allKeys.push(k);
      }
      for (const k of allKeys) {
        if (k.startsWith(BAK_PREFIX) && k !== BAK_PREFIX + 'test') {
          const idPart = k.slice(BAK_PREFIX.length);
          if (!keepIds.has(idPart)) {
            try {
              storage.removeItem(k);
              removedOrphans++;
            } catch (e) { bestEffort('prune orphan backup payload')(e); }
          }
        }
      }
    }

    // 2. Prune stale airl.ws.F05.auto.* keys (keep newest maxAutoKeys within budget; never delete the newest active one)
    const autoEntries: Array<{ key: string; at: number; edits: number; bytes: number }> = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (!k || !k.startsWith(AUTO_PREFIX) || k.endsWith('.tmp')) continue;
      const val = storage.getItem(k);
      let at = 0;
      let edits = 0;
      try {
        const parsed = JSON.parse(val || 'null') as { at?: number; edits?: number } | null;
        at = (parsed && parsed.at) || 0;
        edits = (parsed && parsed.edits) || 0;
      } catch (e) { bestEffort('parse autosave metadata')(e); }
      autoEntries.push({ key: k, at, edits, bytes: val ? val.length : 0 });
    }
    if (autoEntries.length > 1) {
      autoEntries.sort((a, b) => b.at - a.at || b.edits - a.edits);
      let autoTotal = 0;
      let keptCount = 0;
      for (const entry of autoEntries) {
        const mustKeepFirst = keptCount === 0;
        const withinCount = keptCount < maxAutoKeys;
        const withinBudget = autoTotal + entry.bytes <= maxBytes;
        if (mustKeepFirst || (withinCount && withinBudget)) {
          keptCount++;
          autoTotal += entry.bytes;
        } else {
          try {
            storage.removeItem(entry.key);
            storage.removeItem(entry.key + '.tmp');
            removedAutos++;
          } catch (e) { bestEffort('prune stale autosave')(e); }
        }
      }
    }
  } catch (e) {
    bestEffort('prune local backup budget')(e);
  }
  return { removedBackups, removedAutos, removedOrphans };
}

export function migrateSchedmateStorage(storage: StorageLike | null = defaultStorage()): MigrateStorageResult {
  if (!storage || typeof storage.length !== 'number' || typeof storage.key !== 'function') {
    return { migrated: 0, deleted: 0, skipped: true };
  }
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith('schedmate.')) keys.push(k);
    }
    let migrated = 0;
    let deleted = 0;
    for (const oldKey of keys) {
      const newKey = 'solv.' + oldKey.slice('schedmate.'.length);
      if (storage.getItem(newKey) == null) {
        const val = storage.getItem(oldKey);
        if (val != null) {
          storage.setItem(newKey, val);
          migrated++;
        }
      }
      if (storage.getItem(newKey) != null) {
        storage.removeItem(oldKey);
        deleted++;
      }
    }
    storage.setItem(MIGRATED_FLAG, '1');
    try { storage.removeItem('solv.storageMigrated.v1'); } catch (e) { bestEffort('remove legacy migration flag')(e); }
    const pruned = pruneLocalBackupBudget(storage);
    return { migrated, deleted, pruned, skipped: false };
  } catch {
    return { migrated: 0, deleted: 0, skipped: true };
  }
}

export function readSolvKey(
  newKey: string,
  oldKey?: string | null,
  storage: Partial<StorageLike> | null = defaultStorage(),
): string | null {
  if (!storage || typeof storage.getItem !== 'function') return null;
  try {
    const cur = storage.getItem(newKey);
    if (cur != null) {
      if (oldKey && typeof storage.removeItem === 'function' && storage.getItem(oldKey) != null) {
        try { storage.removeItem(oldKey); } catch (e) { bestEffort('remove migrated legacy key')(e); }
      }
      return cur;
    }
    if (!oldKey) return null;
    const legacy = storage.getItem(oldKey);
    if (legacy != null) {
      try {
        storage.setItem?.(newKey, legacy);
        if (storage.getItem(newKey) != null && typeof storage.removeItem === 'function') {
          storage.removeItem(oldKey);
        }
      } catch (e) { bestEffort('migrate legacy storage key')(e); }
    }
    return legacy;
  } catch {
    return null;
  }
}

export function writeSolvKey(
  newKey: string,
  value: unknown,
  storage: Partial<StorageLike> | null = defaultStorage(),
): void {
  if (!storage || typeof storage.setItem !== 'function') return;
  try {
    storage.setItem(newKey, String(value));
  } catch (e) { bestEffort('write solv storage key')(e); }
}
