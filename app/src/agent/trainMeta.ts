// Browser-safe live-train metadata (no node:fs). Node versioning lives in liveTrain.js.
import { STORAGE_KEYS } from '../ids.ts';

export const LIVE_TRAIN_VERSION = 'v1.0009';
export const LIVE_TRAIN_LS_KEY = STORAGE_KEYS.liveTrainAutoApply;

export function readLiveTrainOn(): boolean {
  try {
    if (typeof localStorage === 'undefined') return true;
    const v = localStorage.getItem(LIVE_TRAIN_LS_KEY);
    if (v === '0' || v === 'false') return false;
    if (v === '1' || v === 'true') return true;
  } catch { /* ignore */ }
  return true; // default ON
}

export function writeLiveTrainOn(on: unknown): boolean {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(LIVE_TRAIN_LS_KEY, on ? 'true' : 'false');
  } catch { /* ignore */ }
  return !!on;
}
