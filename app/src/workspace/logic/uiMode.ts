// Old UI / New UI persistent toggle store (CSP21).
// Default is 'old' so existing users see 100% unchanged Old UI until they opt into New UI.
import { bestEffort } from '../../util/safe.ts';

export type UiMode = 'old' | 'new';

export interface StorageLike {
  getItem?: (key: string) => string | null;
  setItem?: (key: string, value: string) => void;
}

export const UI_MODE_KEY = 'solv.uiMode.v1';
export const UI_MODE_EVENT = 'solvarium:uimode';

const VALID = new Set<string>(['old', 'new']);
const listeners = new Set<() => void>();
let cachedMode: UiMode | null = null;

function readStorage(store?: StorageLike | null): UiMode {
  try {
    const s = store || (typeof localStorage !== 'undefined' ? localStorage : null);
    const raw = s && s.getItem ? s.getItem(UI_MODE_KEY) : null;
    return raw && VALID.has(raw) ? (raw as UiMode) : 'old';
  } catch (e) {
    bestEffort('uiMode read storage')(e);
    return 'old';
  }
}

export function applyUiModeAttr(mode: string): void {
  if (typeof document === 'undefined' || !document.documentElement) return;
  document.documentElement.dataset.uiMode = VALID.has(mode) ? mode : 'old';
}

export function getUiMode(store?: StorageLike | null): UiMode {
  if (store) return readStorage(store);
  if (cachedMode === null) {
    cachedMode = readStorage();
    applyUiModeAttr(cachedMode);
  }
  return cachedMode;
}

export function isNewUi(store?: StorageLike | null): boolean {
  return getUiMode(store) === 'new';
}

export function setUiMode(next: string, store?: StorageLike | null): UiMode {
  const mode: UiMode = VALID.has(next) ? (next as UiMode) : 'old';
  if (!store) cachedMode = mode;
  try {
    const s = store || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (s && s.setItem) s.setItem(UI_MODE_KEY, mode);
  } catch (e) {
    bestEffort('uiMode write storage')(e);
  }
  if (!store) {
    applyUiModeAttr(mode);
    for (const fn of listeners) fn();
    if (typeof window !== 'undefined' && window.dispatchEvent) {
      try {
        window.dispatchEvent(new CustomEvent(UI_MODE_EVENT, { detail: { mode } }));
      } catch (e) {
        bestEffort('uiMode dispatch event')(e);
      }
    }
  }
  return mode;
}

export function subscribeUiMode(cb: () => void): () => void {
  listeners.add(cb);
  const onStorage = (e: StorageEvent): void => {
    if (e && e.key && e.key !== UI_MODE_KEY) return;
    cachedMode = readStorage();
    applyUiModeAttr(cachedMode);
    cb();
  };
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('storage', onStorage);
  }
  return () => {
    listeners.delete(cb);
    if (typeof window !== 'undefined' && window.removeEventListener) {
      window.removeEventListener('storage', onStorage);
    }
  };
}
