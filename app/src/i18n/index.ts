// F40 multi-language UI (docs/references/f40-i18n-free-tier.md).
// en.ts is the source table; id.ts is complete; every other locale falls back to English per key.
// The saved choice wins, then navigator.languages, then English.
import React, { useSyncExternalStore } from 'react';
import en from './en.ts';

export type StringTable = Record<string, string>;
export type FmtVals = Record<string, unknown> | null | undefined;
export interface LocaleInfo {
  code: string;
  name: string;
  rtl?: boolean;
}

// Twelve confirmed locales, each named in its own language (spec section 2).
export const LOCALES: LocaleInfo[] = [
  { code: 'en', name: 'English' }, { code: 'id', name: 'Bahasa Indonesia' },
  { code: 'zh-CN', name: '简体中文' }, { code: 'ja', name: '日本語' }, { code: 'hi', name: 'हिन्दी' },
  { code: 'es', name: 'Español' }, { code: 'ar', name: 'العربية', rtl: true }, { code: 'fr', name: 'Français' },
  { code: 'bn', name: 'বাংলা' }, { code: 'pt', name: 'Português' }, { code: 'ru', name: 'Русский' },
  { code: 'ur', name: 'اردو', rtl: true },
];
export const DEFAULT_LOCALE = 'en';
// T-17-01: English and Indonesian are reviewed; the other ten are machine drafts and say so in the picker.
export const REVIEWED = ['en', 'id'];
export const isDraft = (code: string) => !REVIEWED.includes(code);
export const STORAGE_KEY = 'schedmate_locale';
// en is bundled; id and the other ten load on demand through LOADERS (code → () => import('./xx.js')); English renders
// until a table arrives. T-17-05: the ten are machine drafts of the chrome (header, tabs, main screens); a key they lack shows in English.
export const TABLES: Record<string, StringTable> = { en };
type LocaleModule = { default?: StringTable } & StringTable;
type Loader = () => Promise<any>;
export const LOADERS: Record<string, Loader> = {
  id: () => import('./id.ts'),
  'zh-CN': () => import('./zh-CN.json', { with: { type: 'json' } }), ja: () => import('./ja.json', { with: { type: 'json' } }), hi: () => import('./hi.json', { with: { type: 'json' } }), es: () => import('./es.json', { with: { type: 'json' } }), ar: () => import('./ar.json', { with: { type: 'json' } }),
  fr: () => import('./fr.json', { with: { type: 'json' } }), bn: () => import('./bn.json', { with: { type: 'json' } }), pt: () => import('./pt.json', { with: { type: 'json' } }), ru: () => import('./ru.json', { with: { type: 'json' } }), ur: () => import('./ur.json', { with: { type: 'json' } }),
};
const failed: Record<string, string> = {};

export function localeFromNavigator(langs?: readonly string[] | null) {
  for (const l of langs || []) {
    const hit = LOCALES.find(x => x.code.toLowerCase() === String(l).toLowerCase())
      || LOCALES.find(x => x.code.split('-')[0] === String(l).toLowerCase().split('-')[0]);
    if (hit) return hit.code;
  }
  return DEFAULT_LOCALE;
}

function initial(): string {
  try { const s = localStorage.getItem(STORAGE_KEY); if (s && LOCALES.some(x => x.code === s)) return s; } catch { /* no storage */ }
  try { return localeFromNavigator(navigator.languages || [navigator.language]); } catch { return DEFAULT_LOCALE; }
}

let locale = initial();
// T-17-12: the page follows the locale's direction; ar and ur mirror the whole shell (dir="rtl").
export const isRtl = (code: string = locale) => !!(LOCALES.find(l => l.code === code) || {}).rtl;
function applyDir() {
  try { const el = document.documentElement; el.dir = isRtl() ? 'rtl' : 'ltr'; el.lang = locale; } catch { /* no document (node tests) */ }
}
applyDir();
const subs = new Set<() => void>();
export const getLocale = () => locale;
export function setLocale(code: string) {
  if (!LOCALES.some(x => x.code === code) || code === locale) return;
  locale = code;
  try { localStorage.setItem(STORAGE_KEY, code); } catch { /* no storage */ }
  applyDir();
  notify();
  void loadTable(code);
}
let ver = 0;
const notify = () => { ver++; subs.forEach(f => f()); };
const subscribe = (f: () => void) => { subs.add(f); return () => subs.delete(f); };
// Class components (App) re-render through this: onLocale(() => this.forceUpdate()) returns the unsubscribe.
export const onLocale = subscribe;
const snap = () => locale + '|' + ver;
// Re-renders the caller (and so every child screen) when the locale changes or its table arrives.
export const useLocale = () => useSyncExternalStore(subscribe, snap, snap).split('|')[0];

// T-17-07 on-demand table loader. Resolves the table, or null when the locale has none (English fallback)
// or its load failed; a failure is kept for loadError() so the picker can say why, and strings stay English.
export async function loadTable(code: string, loader: Loader | undefined = LOADERS[code]) {
  if (TABLES[code]) return TABLES[code];
  if (!loader) return null;
  try {
    const m = await loader() as LocaleModule;
    const tb = (m && m.default) || m;
    if (!tb || typeof tb !== 'object') throw new Error('the table is empty');
    TABLES[code] = code === 'id' ? Object.assign({}, tb, addedId) : tb as StringTable; delete failed[code];
    return TABLES[code];
  } catch (e) {
    failed[code] = (e && typeof e === 'object' && 'message' in e && typeof (e as { message?: any }).message === 'string')
      ? (e as { message: string }).message
      : String(e);
    return null;
  } finally { notify(); }
}
export const loadError = (code: string = locale) => failed[code] || null;
export const isFallback = (code: string = locale) => !TABLES[code];

// fmt('a {x} b', { x: 1 }) → 'a 1 b'. A missing slot stays as {x} so tests can see it.
export function fmt(s: string, vals?: FmtVals): string {
  if (!vals) return s;
  const parts = String(s).split(/\{(\w+)\}/);
  const out = parts.map((p, i) => (i % 2 ? (p in vals ? vals[p] : '{' + p + '}') : p));
  // A slot holding a React element keeps its element: return a fragment instead of a string.
  if (out.some(x => x !== null && typeof x === 'object')) return React.createElement(React.Fragment, null, ...out.map(x => (x == null || typeof x === 'boolean' ? null : x))) as unknown as string;
  return out.map(x => (x == null || typeof x === 'boolean' ? '' : String(x))).join('');
}

export interface StringPack {
  en?: StringTable;
  id?: StringTable;
}

// Adds strings to the English and Indonesian tables (feature-window strings arrive when their window first opens). The Indonesian
// ones are kept too while its table is still loading, so it has them once it arrives.
const addedId: StringTable = {};
export function addStrings(t: StringPack) { Object.assign(TABLES.en, t.en || {}); Object.assign(addedId, t.id || {}); if (TABLES.id) Object.assign(TABLES.id, t.id || {}); }
/** Redraws every screen after strings arrived late (ws/registerLate.js); never call it while rendering. */
export const refreshStrings = () => notify();

// tr(key, vals): the UI string for the current locale, English when the locale has no entry.
let textFilter: ((s: string) => string) | null = null;
/** Workspace option 'Column names': a function applied to every string before its slots are filled (columnNames.js filterFor); null = off. */
export const setTextFilter = (f: any) => { textFilter = typeof f === 'function' ? f as (s: string) => string : null; };
export function tr(key: string, vals?: FmtVals): string {
  const tb = TABLES[locale];
  let s: string | undefined = (tb && tb[key] != null ? tb[key] : (en as StringTable)[key]);
  if (textFilter && typeof s === 'string') s = textFilter(s);
  return fmt(s == null ? key : s, vals);
}

export function trSoft(...keys: string[]): string {
  for (const k of keys) {
    if (!k) continue;
    const tb = TABLES[locale];
    const hit: string | undefined = tb && tb[k] != null ? tb[k] : (en as StringTable)[k];
    if (hit != null) return fmt(String(hit));
  }
  const tail = String(keys[keys.length - 1] || '').split('.').filter(Boolean).pop() || '';
  const words = tail.split('_').filter((w) => w.length > 1);
  return (words.length ? words : [tail]).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

// BCP 47 tag for Intl date/number formatting in the chosen locale.
export const intlTag = (code: string = locale) => (code === 'zh-CN' ? 'zh-CN' : code);

export interface CoverageRow {
  code: string;
  name: string;
  rtl: boolean;
  done: number;
  total: number;
  pct: number;
  fallback: boolean;
  missing: number;
}

// Translation coverage per locale (T-17-03): keys of the English source table that the locale's own table
// fills with a non-empty string. A locale with no table reads 0 % and falls back to English.
export function translationCoverage(tables: Record<string, StringTable> = TABLES): CoverageRow[] {
  const keys = Object.keys(tables.en || en);
  return LOCALES.map(l => {
    const tb = tables[l.code];
    const done = tb ? keys.filter(k => typeof tb[k] === 'string' && tb[k] !== '').length : 0;
    return { code: l.code, name: l.name, rtl: !!l.rtl, done, total: keys.length, pct: keys.length ? Math.floor(done * 1000 / keys.length) / 10 : 0, fallback: !tb, missing: tb ? keys.length - done : keys.length };
  });
}

// A saved (or browser-chosen) language that is not bundled loads its table at start; before, only picking it again in the menu did,
// so a page reload showed English until then.
if (!TABLES[locale] && LOADERS[locale]) void loadTable(locale);
