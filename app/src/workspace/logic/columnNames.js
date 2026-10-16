// Workspace options, page "Column names" (Spider help: Workspace options): the 14 bracket tokens that column headers carry ([Remaining], [Actual] ...) are editable.
//   TOKENS / FRAMES      the tokens by frame (Calculated, Initial, Project comparison, Risk analysis) with their default words (English and Indonesian)
//   normNames(o)         the user's names: only keys that differ from the default, trimmed, at most 24 characters
//   applyNames(s, n)     one pass over a header text: every default token (either language) becomes the user's name; a text without a token comes back as the same string
//   filterFor(n)         the function i18n tr() calls on every string (setTextFilter); null when nothing is renamed
// Stored as api.prefs('F40') 'colNames' (airl.ws.F40.colNames); util/userPrefs.js reads it eagerly through installColumnNames().
export const FRAMES = ['calculated', 'initial', 'compare', 'risk'];
export const TOKENS = [
  { key: 'remaining', frame: 'calculated', def: '[Remaining]', id: '[Sisa]' }, { key: 'actual', frame: 'calculated', def: '[Actual]', id: '[Aktual]' }, { key: 'cumulative', frame: 'calculated', def: '[Cumulative]', id: '[Kumulatif]' },
  { key: 'fixed', frame: 'initial', def: '[Fixed]', id: '[Tetap]' }, { key: 'unitCost', frame: 'initial', def: '[Unit cost]', id: '[Biaya satuan]' }, { key: 'perHour', frame: 'initial', def: '[Per hour]', id: '[Per jam]' },
  { key: 'pctPerHour', frame: 'initial', def: '[% per hour]', id: '[% per jam]' }, { key: 'perVolume', frame: 'initial', def: '[Per volume unit]', id: '[Per satuan volume]' },
  { key: 'baseline', frame: 'compare', def: '[BASELINE]', id: '[DASAR]' }, { key: 'comparison', frame: 'compare', def: '[COMPARISON]', id: '[PEMBANDING]' }, { key: 'difference', frame: 'compare', def: '[DIFFERENCE]', id: '[SELISIH]' },
  { key: 'critical', frame: 'risk', def: '[Critical]', id: '[Kritis]' }, { key: 'target', frame: 'risk', def: '[Target]', id: '[Target]' }, { key: 'prob3', frame: 'risk', def: '[Probability 3 scenarios]', id: '[Probabilitas 3 skenario]' },
];
export const MAX_LEN = 24;
const BY_KEY = Object.fromEntries(TOKENS.map(t => [t.key, t]));

export function normNames(o) {
  const out = {};
  if (!o || typeof o !== 'object') return out;
  for (const t of TOKENS) {
    const v = typeof o[t.key] === 'string' ? o[t.key].replace(/[\u0000-\u001f]/g, '').trim().slice(0, MAX_LEN) : '';
    if (v && v !== t.def) out[t.key] = v;
  }
  return out;
}
export const reset = () => ({});

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// longest token first so '[% per hour]' is never read as a shorter one
const ALL = TOKENS.flatMap(t => [{ w: t.def, key: t.key }, ...(t.id !== t.def ? [{ w: t.id, key: t.key }] : [])]).sort((a, b) => b.w.length - a.w.length);
const RE = new RegExp(ALL.map(x => esc(x.w)).join('|'), 'g');
const KEY_OF = Object.fromEntries(ALL.map(x => [x.w, x.key]));

export function applyNames(s, names) {
  if (typeof s !== 'string' || !names || !Object.keys(names).length || s.indexOf('[') < 0) return s;
  return s.replace(RE, (m) => (names[KEY_OF[m]] != null ? names[KEY_OF[m]] : m));
}
export const filterFor = (names) => (names && Object.keys(names).length ? (s) => applyNames(s, names) : null);
export const defaultOf = (key) => (BY_KEY[key] || {}).def;
