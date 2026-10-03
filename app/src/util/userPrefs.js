// Per-user workplace settings (F40 Workplace settings), stored by the F40 window in api.prefs('F40') as airl.ws.F40.<key> (JSON).
// The eager code that honours them (Gantt palette and row height, float decimals, scenario backups) reads them here; an absent or unreadable
// value gives the caller's default, so nothing changes until the user sets one.
export const userPref = (key, def) => {
  try { const r = localStorage.getItem('airl.ws.F40.' + key); return r == null ? def : JSON.parse(r); } catch { return def; }
};

const HEX = /^#[0-9a-fA-F]{6}$/;
/** The user's colour of an EVA / trend series (key pv, ev, dur ...), or `def`. */
export const evaColor = (k, def) => { const e = userPref('eva', null); return e && HEX.test(e[k]) ? e[k] : def; };
/** The user's own defaults for new Gantt layouts: only the keys they set (highlight overloads, page format). */
export const userDefaults = () => {
  const o = {}, h = userPref('highlightOver', null), p = userPref('pageSize', null);
  if (typeof h === 'boolean') o.highlightOver = h;
  if (p === 'none' || p === 'A3' || p === 'A1') o.pageSize = p;
  return o;
};
