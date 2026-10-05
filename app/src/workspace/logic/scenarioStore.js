// SCN-001: which scenarios are kept and how they are written. Unlimited by default; a count cap is the user's choice (F80 "Scenarios kept",
// 1 to 50). The browser store has a quota: when it is full the oldest scenarios are dropped until the rest fits, and the caller says so.
export const CAP_MIN = 1, CAP_MAX = 50;
const clamp = (v) => Math.max(CAP_MIN, Math.min(CAP_MAX, v | 0 || CAP_MIN));

/** the list to store: all of it, or the newest `cap` */
export const keepList = (list, { unlimited = true, cap = 10 } = {}) => (unlimited ? list.slice() : list.slice(-clamp(cap)));

/** write the list under `key`; on a quota error drop the oldest (halving the older part) until it fits.
 *  -> { ok, kept, dropped }. `write(key, text)` throws when the store is full. Never throws. */
export function persistList(list, { key, write, serialize = (l) => JSON.stringify(l) }) {
  let keep = list.length;
  for (;;) {
    const part = list.slice(list.length - keep);
    try { write(key, serialize(part)); return { ok: true, kept: part.length, dropped: list.length - part.length }; } catch { /* quota: try fewer */ }
    if (keep <= 1) return { ok: false, kept: Math.min(1, list.length), dropped: Math.max(0, list.length - 1) };
    keep = keep > 8 ? Math.ceil(keep * 0.75) : keep - 1;
  }
}
