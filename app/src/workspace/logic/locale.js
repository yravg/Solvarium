// F50 Language, locale and date order. Pure rules, no React:
//   DATE_ORDERS / orderOf(project) / orderPatch(f50, order) / orderPreview(order)   the per-project date order (project.ext.F50.dateOrder; DMY, MDY, YMD)
//   brMoney(n) / brDate(ms) / enMoney(n) / sideBySide(rows)                          the PT-BR (Intl pt-BR) and English formats shown next to each other
//   normCombo(s) / comboOfEvent(e) / validateHotkeys(map) / localeForEvent(map, e)    the runtime language hot keys (per user, pref airl.ws.F50.hotkeys)
//   installHotkeys(win)                                                              one keydown listener that switches the UI language; opt in by assigning a key
//   coverageRows(tables) / parityStatus(tables)                                      key-coverage per locale; reviewed locales against the English key set
// Display only: exports never read any of this, so files stay identical in every language and date order (test:ws-c12, test:locale-parity).
import { fmtDayOrder } from '../../i18n/format.js';
import { LOCALES, REVIEWED, TABLES, translationCoverage, setLocale, getLocale } from '../../i18n/index.js';

export const DATE_ORDERS = ['DMY', 'MDY', 'YMD'];
export const SAMPLE_DAY = Date.UTC(2010, 4, 31);
export const normOrder = (o) => (DATE_ORDERS.includes(o) ? o : null);
export const orderOf = (project) => normOrder(project && project.ext && project.ext.F50 && project.ext.F50.dateOrder);
/** The date shown for one order, e.g. DMY -> 31/05/2010 (a day of 2010 whose day number cannot be read as a month). */
export const orderPreview = (order, ms = SAMPLE_DAY) => fmtDayOrder(ms, order);
/** The new project.ext.F50 for a chosen order (null clears it); null when nothing is left, so the ext key goes away. */
export function orderPatch(f50, order) {
  const n = { ...(f50 || {}) };
  if (normOrder(order)) n.dateOrder = order; else delete n.dateOrder;
  return Object.keys(n).length ? n : null;
}

// ---------------------------------------------------------------- PT-BR and English formats
const nb = (s) => s.replace(/[  ]/g, ' ');
const NF = {};
const nf = (tag, cur, min) => NF[tag + cur + min] || (NF[tag + cur + min] = new Intl.NumberFormat(tag, { style: 'currency', currency: cur, minimumFractionDigits: min }));
/** R$ 1.234,56 (a plain space after R$, not the no-break space Intl writes). */
export const brMoney = (n) => nb(nf('pt-BR', 'BRL', 2).format(n));
/** £55,000 (pounds, no pence when the amount is whole; the English look of the Riverside demo). */
export const enMoney = (n) => nb(nf('en-GB', 'GBP', Number.isInteger(n) ? 0 : 2).format(n));
const DF = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
/** 15/07/2024. */
export const brDate = (ms) => DF.format(ms);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** 15-Jul-24, the English P6 look (the same text i18n/format.js fmtDay gives in English). */
export const enDate = (ms) => { const d = new Date(ms); return String(d.getUTCDate()).padStart(2, '0') + '-' + MON[d.getUTCMonth()] + '-' + String(d.getUTCFullYear()).slice(-2); };
/** The Riverside demo rows side by side: [{ id, name, en, br, own }] (own = the project's date order, '' when it has none). */
export function sideBySide(rows, order) {
  return rows.map(r => ({ id: r.id, name: r.name, en: enDate(r.ms), br: brDate(r.ms), own: order ? fmtDayOrder(r.ms, order) : '' }));
}

/** Decimal duration in days, two decimals at most: 7.5 d (English) / 7,5 d (Portuguese BR); a whole number has no decimals. */
const DUR = {};
const dnf = (tag) => DUR[tag] || (DUR[tag] = new Intl.NumberFormat(tag, { maximumFractionDigits: 2 }));
export const enDuration = (x) => dnf('en-GB').format(x) + ' d';
export const brDuration = (x) => dnf('pt-BR').format(x) + ' d';
/** The line above the order picker: the OS locale, the UI language and the date order in force ('lang' = follows the language). */
export function localeSummary({ os, ui, order }) {
  const o = normOrder(order);
  return { os: os || '-', ui, order: o || 'lang', sample: o ? orderPreview(o) : null };
}

// ---------------------------------------------------------------- hot keys
const MODS = ['Ctrl', 'Alt', 'Shift', 'Meta'];
const KEY = /^([A-Z0-9]|F([1-9]|1[0-2]))$/;
/** Combos a language key may not take: the editing and browser shortcuts the app and the browser already own. */
export const RESERVED = ['Ctrl+Z', 'Ctrl+Y', 'Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+S', 'Ctrl+A', 'Ctrl+F', 'Ctrl+P', 'Ctrl+W', 'Ctrl+T', 'Ctrl+N', 'Ctrl+R', 'Ctrl+Shift+Z'];
/** Spider's Alt+Shift+E / Alt+Shift+R analogue: English, Russian, and the two languages SchedMate reviews or targets. */
export const SPIDER_ANALOGUE = Object.freeze({ en: 'Alt+Shift+E', ru: 'Alt+Shift+R', pt: 'Alt+Shift+P', id: 'Alt+Shift+I' });
/** 'shift + alt + e' -> 'Alt+Shift+E' (canonical order); null when it is not a key with at least one of Ctrl / Alt / Meta (a bare letter would steal typing). */
export function normCombo(s) {
  const parts = String(s || '').split('+').map(x => x.trim()).filter(Boolean);
  if (!parts.length) return null;
  const key = parts[parts.length - 1].toUpperCase(), mods = new Set(parts.slice(0, -1).map(x => MODS.find(m => m.toLowerCase() === x.toLowerCase())));
  if (!KEY.test(key) || mods.has(undefined)) return null;
  const list = MODS.filter(m => mods.has(m));
  if (!list.some(m => m !== 'Shift')) return null;
  return [...list, key].join('+');
}
/** The canonical combo of a keydown event (physical key, so Alt+Shift+E works on layouts where Alt changes the character); null for a bare modifier. */
export function comboOfEvent(e) {
  const c = e.code || '', key = /^Key[A-Z]$/.test(c) ? c.slice(3) : /^Digit[0-9]$/.test(c) ? c.slice(5) : /^F([1-9]|1[0-2])$/.test(c) ? c : String(e.key || '').toUpperCase();
  const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Meta'].filter(Boolean);
  return KEY.test(key) ? [...mods, key].join('+') : null;
}
/** Check one assignment { locale code: combo }: unknown language, not a usable combo, reserved, or the same combo for two languages. -> { map (canonical), errors: { code: 'unknown' | 'bad' | 'reserved' | 'dup' } } */
export function validateHotkeys(map) {
  const out = {}, errors = {}, seen = {};
  for (const [code, raw] of Object.entries(map || {})) {
    if (raw == null || raw === '') continue;
    const c = normCombo(raw);
    if (!LOCALES.some(l => l.code === code)) errors[code] = 'unknown';
    else if (!c) errors[code] = 'bad';
    else if (RESERVED.includes(c)) errors[code] = 'reserved';
    else if (seen[c]) { errors[code] = 'dup'; errors[seen[c]] = 'dup'; delete out[seen[c]]; }
    else { seen[c] = code; out[code] = c; }
  }
  return { map: out, errors };
}
/** The language an event asks for under an assignment, or null. */
export function localeForEvent(map, e) {
  const c = comboOfEvent(e);
  if (!c) return null;
  for (const code of Object.keys(map || {})) if (normCombo(map[code]) === c) return code;
  return null;
}
const readKeys = () => { try { return JSON.parse(localStorage.getItem('airl.ws.F50.hotkeys') || 'null') || {}; } catch { return {}; } };
/** Installs the one keydown listener (idempotent); it reads the assignment at the moment of the key, so changes in F50 apply at once. */
export function installHotkeys(win = typeof window !== 'undefined' ? window : null) {
  if (!win || win.__airlLangKeys) return false;
  win.__airlLangKeys = true;
  win.addEventListener('keydown', (e) => {
    if (!(e.altKey || e.ctrlKey || e.metaKey) || e.repeat) return;
    const code = localeForEvent(validateHotkeys(readKeys()).map, e);
    if (code && code !== getLocale()) { e.preventDefault(); setLocale(code); }
  });
  return true;
}

// ---------------------------------------------------------------- coverage and parity
/** One row per language: own name, reviewed (source constant, or signed off in the A-03 review) or machine draft, done / total keys, percent, whether its table is loaded. */
export function coverageRows(tables = TABLES, signed = []) {
  return translationCoverage(tables).map(r => ({ ...r, reviewed: REVIEWED.includes(r.code) || signed.includes(r.code) }));
}
/** The reviewed languages against the English key set: { ok, missing: { code: [keys] } } (the local twin of test:locale-parity's key check). */
export function parityStatus(tables = TABLES) {
  const keys = Object.keys(tables.en).filter(k => tables.en[k] !== ''), missing = {};   // a key whose English text is empty has nothing to translate
  for (const c of REVIEWED) if (c !== 'en' && tables[c]) { const m = keys.filter(k => typeof tables[c][k] !== 'string' || tables[c][k] === ''); if (m.length) missing[c] = m; }
  return { ok: !Object.keys(missing).length, missing, keys: keys.length };
}

/** The three locale gates shown on the window: live where the tables are in memory, the command that runs each one. ok = true / false / null (not measurable here). */
export function parityRows(tables = TABLES) {
  const par = parityStatus(tables), pt = tables.pt && Object.keys(tables.pt).length ? Object.keys(tables.en).filter(k => tables.en[k] !== '' && (typeof tables.pt[k] !== 'string' || tables.pt[k] === '')) : null;
  return [
    { id: 'locale-parity', cmd: 'npm run test:locale-parity', ok: par.ok },
    { id: 'analysis-i18n', cmd: 'node scripts/test-analysis-i18n.mjs', ok: null },
    { id: 'pt-br', cmd: 'npm run test:locale-parity', ok: pt ? pt.length === 0 : null, missing: pt ? pt.length : null },
  ];
}
