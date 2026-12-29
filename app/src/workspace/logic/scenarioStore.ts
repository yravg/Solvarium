// SCN-001: which scenarios are kept and how they are written. Unlimited by default; a count cap is the user's choice (F80 "Scenarios kept",
// 1 to 50). The browser store has a quota: when it is full the oldest scenarios are dropped until the rest fits, and the caller says so.
// FEAT-28: whichever drops them (the cap or the quota), a pinned scenario, the active one and the parent / weather twin of a kept one stay.
export interface StoredScenarioLike {
  id: string;
  pinned?: boolean;
  parent?: string | null;
  variantOf?: string | null;
  [key: string]: unknown;
}

export interface PruneScenariosResult<T extends StoredScenarioLike> {
  keep: T[];
  dropped: T[];
}

export interface KeepListOptions {
  unlimited?: boolean;
  cap?: number;
}

export interface PersistListOptions<T extends StoredScenarioLike> {
  key: string;
  write: (key: string, text: string) => void;
  serialize?: (list: T[]) => string;
  activeId?: string | null;
}

export interface PersistListResult<T extends StoredScenarioLike> {
  ok: boolean;
  kept: number;
  dropped: number;
  list: T[] | null;
}

export const CAP_MIN = 1, CAP_MAX = 50;
const clamp = (v: number): number => Math.max(CAP_MIN, Math.min(CAP_MAX, v | 0 || CAP_MIN));

/** FEAT-28: the newest `cap` scenarios plus every protected one (pinned, active, a parent or weather twin of a kept scenario), in list order */
export function pruneScenarios<T extends StoredScenarioLike>(list: T[] | null | undefined, cap: number, activeId: string | null = null): PruneScenariosResult<T> {
  const all = list || []; if (all.length <= cap) return { keep: all, dropped: [] };
  const keepIds = new Set(all.filter(s => s.pinned || s.id === activeId).map(s => s.id));
  for (let i = all.length - 1; i >= 0 && keepIds.size < cap; i--) keepIds.add(all[i].id);
  for (let grew = true; grew;) { grew = false; for (const s of all) if (keepIds.has(s.id)) for (const up of [s.parent, s.variantOf]) if (up && !keepIds.has(up) && all.some(x => x.id === up)) { keepIds.add(up); grew = true; } }
  return { keep: all.filter(s => keepIds.has(s.id)), dropped: all.filter(s => !keepIds.has(s.id)) };
}

/** the list to store: all of it, or the newest `cap` plus the protected ones (activeId: the scenario on screen) */
export const keepList = <T extends StoredScenarioLike>(list: T[], { unlimited = true, cap = 10 }: KeepListOptions = {}, activeId: string | null = null): T[] => (unlimited ? list.slice() : pruneScenarios(list, clamp(cap), activeId).keep.slice());

/** write the list under `key`; on a quota error drop the oldest (halving the older part) until it fits, never a protected one (pruneScenarios).
 *  -> { ok, kept, dropped, list } (list = what was written). `write(key, text)` throws when the store is full. Never throws. */
export function persistList<T extends StoredScenarioLike>(list: T[], { key, write, serialize = (l) => JSON.stringify(l), activeId = null }: PersistListOptions<T>): PersistListResult<T> {
  let keep = list.length;
  for (;;) {
    const part = keep >= list.length ? list : pruneScenarios(list, keep, activeId).keep;
    try { write(key, serialize(part)); return { ok: true, kept: part.length, dropped: list.length - part.length, list: part }; } catch { /* quota: try fewer */ }
    if (keep <= 1) return { ok: false, kept: Math.min(1, list.length), dropped: Math.max(0, list.length - 1), list: null };
    keep = keep > 8 ? Math.ceil(keep * 0.75) : keep - 1;
  }
}
