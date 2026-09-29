// F40 multi-language UI (docs/references/f40-i18n-free-tier.md). Plain JS so node tests import it.
// en.js is the source table; id.js is complete; every other locale falls back to English per key.
// The saved choice wins, then navigator.languages, then English.
import React, { useSyncExternalStore } from 'react';
import en from './en.js';
import id from './id.js';

// Twelve confirmed locales, each named in its own language (spec section 2).
export const LOCALES = [
  { code: 'en', name: 'English' }, { code: 'id', name: 'Bahasa Indonesia' },
  { code: 'zh-CN', name: '简体中文' }, { code: 'ja', name: '日本語' }, { code: 'hi', name: 'हिन्दी' },
  { code: 'es', name: 'Español' }, { code: 'ar', name: 'العربية', rtl: true }, { code: 'fr', name: 'Français' },
  { code: 'bn', name: 'বাংলা' }, { code: 'pt', name: 'Português' }, { code: 'ru', name: 'Русский' },
  { code: 'ur', name: 'اردو', rtl: true },
];
export const DEFAULT_LOCALE = 'en';
export const STORAGE_KEY = 'schedmate_locale';
// ponytail: tables bundled eagerly; only en and id exist. Lazy-load when the other ten tables land.
export const TABLES = { en, id };

export function localeFromNavigator(langs) {
  for (const l of langs || []) {
    const hit = LOCALES.find(x => x.code.toLowerCase() === String(l).toLowerCase())
      || LOCALES.find(x => x.code.split('-')[0] === String(l).toLowerCase().split('-')[0]);
    if (hit) return hit.code;
  }
  return DEFAULT_LOCALE;
}

function initial() {
  try { const s = localStorage.getItem(STORAGE_KEY); if (LOCALES.some(x => x.code === s)) return s; } catch (e) { /* no storage */ }
  try { return localeFromNavigator(navigator.languages || [navigator.language]); } catch (e) { return DEFAULT_LOCALE; }
}

let locale = initial();
const subs = new Set();
export const getLocale = () => locale;
export function setLocale(code) {
  if (!LOCALES.some(x => x.code === code) || code === locale) return;
  locale = code;
  try { localStorage.setItem(STORAGE_KEY, code); } catch (e) { /* no storage */ }
  subs.forEach(f => f());
}
const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
// Re-renders the caller (and so every child screen) when the locale changes.
export const useLocale = () => useSyncExternalStore(subscribe, getLocale, getLocale);
export const isFallback = (code = locale) => !TABLES[code];

// fmt('a {x} b', { x: 1 }) → 'a 1 b'. A missing slot stays as {x} so tests can see it.
export function fmt(s, vals) {
  if (!vals) return s;
  const parts = String(s).split(/\{(\w+)\}/);
  const out = parts.map((p, i) => (i % 2 ? (p in vals ? vals[p] : '{' + p + '}') : p));
  // A slot holding a React element keeps its element: return a fragment instead of a string.
  if (out.some(x => x !== null && typeof x === 'object')) return React.createElement(React.Fragment, null, ...out.map(x => (x == null || typeof x === 'boolean' ? null : x)));
  return out.map(x => (x == null || typeof x === 'boolean' ? '' : String(x))).join('');
}

// tr(key, vals): the UI string for the current locale, English when the locale has no entry.
export function tr(key, vals) {
  const tb = TABLES[locale];
  const s = (tb && tb[key] != null ? tb[key] : en[key]);
  return fmt(s == null ? key : s, vals);
}

// BCP 47 tag for Intl date/number formatting in the chosen locale.
export const intlTag = (code = locale) => (code === 'zh-CN' ? 'zh-CN' : code);

// Translation coverage per locale (T-17-03): keys of the English source table that the locale's own table
// fills with a non-empty string. A locale with no table reads 0 % and falls back to English.
export function translationCoverage(tables = TABLES) {
  const keys = Object.keys(tables.en || en);
  return LOCALES.map(l => {
    const tb = tables[l.code];
    const done = tb ? keys.filter(k => typeof tb[k] === 'string' && tb[k] !== '').length : 0;
    return { code: l.code, name: l.name, rtl: !!l.rtl, done, total: keys.length, pct: keys.length ? Math.floor(done * 1000 / keys.length) / 10 : 0, fallback: !tb, missing: tb ? keys.length - done : keys.length };
  });
}
