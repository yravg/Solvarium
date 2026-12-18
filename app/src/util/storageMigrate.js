import { bestEffort } from './safe.js';

export const MIGRATED_FLAG = 'solv.storageMigrated.v1';

function defaultStorage() {
  return typeof localStorage !== 'undefined' ? localStorage : null;
}

export function migrateSchedmateStorage(storage = defaultStorage()) {
  if (!storage || typeof storage.length !== 'number' || typeof storage.key !== 'function') return { migrated: 0, skipped: true };
  try {
    if (storage.getItem(MIGRATED_FLAG) === '1') return { migrated: 0, skipped: true };
    const keys = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith('schedmate.')) keys.push(k);
    }
    let migrated = 0;
    for (const oldKey of keys) {
      const newKey = 'solv.' + oldKey.slice('schedmate.'.length);
      if (storage.getItem(newKey) == null) {
        const val = storage.getItem(oldKey);
        if (val != null) {
          storage.setItem(newKey, val);
          migrated++;
        }
      }
    }
    storage.setItem(MIGRATED_FLAG, '1');
    return { migrated, skipped: false };
  } catch {
    return { migrated: 0, skipped: true };
  }
}

export function readSolvKey(newKey, oldKey, storage = defaultStorage()) {
  if (!storage || typeof storage.getItem !== 'function') return null;
  try {
    const cur = storage.getItem(newKey);
    if (cur != null) return cur;
    if (!oldKey) return null;
    const legacy = storage.getItem(oldKey);
    if (legacy != null) {
      try { storage.setItem(newKey, legacy); } catch (e) { bestEffort('migrate legacy storage key')(e); }
    }
    return legacy;
  } catch {
    return null;
  }
}

export function writeSolvKey(newKey, value, storage = defaultStorage()) {
  if (!storage || typeof storage.setItem !== 'function') return;
  try {
    storage.setItem(newKey, String(value));
  } catch (e) { bestEffort('write solv storage key')(e); }
}
