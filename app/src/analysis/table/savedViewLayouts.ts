import type { ActivityFilterCriteria } from '../codes/activityCodes.ts';
import { DEFAULT_ACTIVITY_FILTER } from '../codes/activityCodes.ts';

export type DataGroupMode = 'none' | 'wbs' | 'responsible' | `code:${string}`;
export type DataSortKey = '' | 'id' | 'name' | 'dur' | 'start' | 'finish' | 'tf' | 'pct';
export type DataSortDir = 'asc' | 'desc';

export interface SavedDataViewLayout {
  id: string;
  name: string;
  groupBy: DataGroupMode;
  sortKey: DataSortKey;
  sortDir: DataSortDir;
  filter: ActivityFilterCriteria;
  colPreset?: 'p6' | 'pert';
}

const STORAGE_KEY = 'solv.dataViewLayouts.v1';
const ACTIVE_KEY = 'solv.dataViewLayoutActive.v1';
const MAX_LAYOUTS = 24;

function defaultStore(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function cleanFilter(raw: unknown): ActivityFilterCriteria {
  const f = (raw && typeof raw === 'object' ? raw : {}) as Partial<ActivityFilterCriteria>;
  const validPresets = new Set(['all', 'critical', 'near-critical', 'lookahead-3w', 'incomplete']);
  const preset = validPresets.has(String(f.preset)) ? (f.preset as ActivityFilterCriteria['preset']) : 'all';
  const near = Number(f.nearCriticalDays);
  return {
    preset,
    nearCriticalDays: Number.isFinite(near) && near >= 0 ? Math.min(365, Math.round(near)) : DEFAULT_ACTIVITY_FILTER.nearCriticalDays,
    wbsPrefix: typeof f.wbsPrefix === 'string' ? f.wbsPrefix.slice(0, 120) : '',
    codeType: typeof f.codeType === 'string' ? f.codeType.slice(0, 80) : '',
    codeValue: typeof f.codeValue === 'string' ? f.codeValue.slice(0, 80) : '',
    responsible: typeof f.responsible === 'string' ? f.responsible.slice(0, 80) : '',
  };
}

function cleanGroupBy(raw: unknown): DataGroupMode {
  const s = String(raw || 'wbs');
  if (s === 'none' || s === 'wbs' || s === 'responsible') return s;
  if (s.startsWith('code:') && s.length > 5) return s.slice(0, 85) as DataGroupMode;
  return 'wbs';
}

function cleanSortKey(raw: unknown): DataSortKey {
  const s = String(raw || '');
  if (['', 'id', 'name', 'dur', 'start', 'finish', 'tf', 'pct'].includes(s)) return s as DataSortKey;
  return '';
}

export function readSavedDataLayouts(storage?: Storage | null): SavedDataViewLayout[] {
  const st = storage !== undefined ? storage : defaultStore();
  if (!st) return [];
  try {
    const raw = st.getItem(STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    const seen = new Set<string>();
    const out: SavedDataViewLayout[] = [];
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const id = String((item as Record<string, unknown>).id || '').trim();
      const name = String((item as Record<string, unknown>).name || '').trim();
      if (!id || !name || seen.has(id)) continue;
      seen.add(id);
      const colPresetRaw = (item as Record<string, unknown>).colPreset;
      out.push({
        id,
        name: name.slice(0, 48),
        groupBy: cleanGroupBy((item as Record<string, unknown>).groupBy),
        sortKey: cleanSortKey((item as Record<string, unknown>).sortKey),
        sortDir: (item as Record<string, unknown>).sortDir === 'desc' ? 'desc' : 'asc',
        filter: cleanFilter((item as Record<string, unknown>).filter),
        colPreset: colPresetRaw === 'p6' || colPresetRaw === 'pert' ? colPresetRaw : undefined,
      });
      if (out.length >= MAX_LAYOUTS) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function writeSavedDataLayouts(list: SavedDataViewLayout[], storage?: Storage | null): void {
  const st = storage !== undefined ? storage : defaultStore();
  if (!st) return;
  try {
    st.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_LAYOUTS)));
  } catch {
    return;
  }
}

export function readActiveDataLayoutId(storage?: Storage | null): string {
  const st = storage !== undefined ? storage : defaultStore();
  if (!st) return '';
  try {
    return String(st.getItem(ACTIVE_KEY) || '');
  } catch {
    return '';
  }
}

export function writeActiveDataLayoutId(id: string, storage?: Storage | null): void {
  const st = storage !== undefined ? storage : defaultStore();
  if (!st) return;
  try {
    if (id) st.setItem(ACTIVE_KEY, id);
    else st.removeItem(ACTIVE_KEY);
  } catch {
    return;
  }
}

export function saveDataViewLayout(
  list: SavedDataViewLayout[],
  nameRaw: string,
  config: Omit<SavedDataViewLayout, 'id' | 'name'>,
): { ok: true; list: SavedDataViewLayout[]; layout: SavedDataViewLayout } | { ok: false; error: string } {
  const name = String(nameRaw || '').trim().slice(0, 48);
  if (!name) return { ok: false, error: 'Layout name is required' };
  const existing = list.find((l) => l.name.toLowerCase() === name.toLowerCase());
  const id = existing ? existing.id : `dvl_${list.reduce((m, l) => Math.max(m, Number(l.id.replace(/\D+/g, '')) || 0), 0) + 1}`;
  const layout: SavedDataViewLayout = {
    id,
    name,
    groupBy: cleanGroupBy(config.groupBy),
    sortKey: cleanSortKey(config.sortKey),
    sortDir: config.sortDir === 'desc' ? 'desc' : 'asc',
    filter: cleanFilter(config.filter),
    colPreset: config.colPreset,
  };
  const next = existing
    ? list.map((l) => (l.id === existing.id ? layout : l))
    : [...list, layout].slice(0, MAX_LAYOUTS);
  return { ok: true, list: next, layout };
}

export function deleteDataViewLayout(list: SavedDataViewLayout[], id: string): SavedDataViewLayout[] {
  return list.filter((l) => l.id !== id);
}
