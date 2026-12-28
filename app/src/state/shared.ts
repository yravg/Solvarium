// Small helpers the App shell and its state/ modules share (moved out of App.jsx, T-08-01).
import { tr } from '../i18n/index.js';

export interface TimeWindowDefaults {
  rule: string;
  searchEffort: string;
  saIterations: number | null;
  saSamples: number | null;
  seed: number;
  showDependencyLinks: boolean;
}

export interface StoredUpdate {
  when: string | number | Date;
  [key: string]: unknown;
}

export interface ParsedUpdate extends Omit<StoredUpdate, 'when'> {
  when: Date;
}

export interface ContractActivityLike {
  contract?: boolean;
  contractDate?: string | null;
}

// Style-string builder used throughout: the prototype computed dynamic styles
// as CSS strings; views convert them with sx().
export const S = (o: Record<string, string | number>): string =>
  Object.entries(o).map(([k, v]) => k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()) + ':' + v).join(';');

export const TW_DEFAULTS: TimeWindowDefaults = { rule: 'LST', searchEffort: 'standard', saIterations: null, saSamples: null, seed: 12, showDependencyLinks: true };

// Scenarios and the updates feed survive reloads on this machine. A failed
// read or a full quota falls back to memory only.
export const lsRead = <T>(key: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
};
export const lsWrite = (key: string, val: unknown): void => {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch { /* quota / private mode */ }
};
export const UPDATES_KEY = 'airl.updates.v1';
export const readUpdates = (): ParsedUpdate[] =>
  lsRead<StoredUpdate[]>(UPDATES_KEY, []).map((u) => ({ ...u, when: new Date(u.when) }));

export const contractError = (a: ContractActivityLike, dur: number): string =>
  !a.contract ? '' : dur > 0 ? tr('data.contract_not_milestone')
  : !/^\d{4}-\d{2}-\d{2}$/.test(a.contractDate || '') || isNaN(Date.parse(a.contractDate + 'T00:00:00Z')) ? tr('data.contract_date_required') : '';

// Built-in dataset labels: the project switcher and the Metrics view's attach key.
export const DS_LABEL: Record<string, string> = { construction: 'Riverside · 30', j30: 'j30', j120: 'j120', surgery: 'Surgery', mfg: 'Job-shop' };

export { growCalendars } from '../workspace/logic/projectEdit.js'; // lives there so the engine worker never loads i18n
