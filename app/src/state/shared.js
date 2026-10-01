// Small helpers the App shell and its state/ modules share (moved out of App.jsx, T-08-01).
import { tr } from '../i18n/index.js';

// Style-string builder used throughout: the prototype computed dynamic styles
// as CSS strings; views convert them with sx().
export const S = (o) => Object.entries(o).map(([k, v]) => k.replace(/[A-Z]/g, m => '-' + m.toLowerCase()) + ':' + v).join(';');

export const TW_DEFAULTS = { rule: 'LST', searchEffort: 'standard', saIterations: null, saSamples: null, seed: 12, showDependencyLinks: true };

// Scenarios and the updates feed survive reloads on this machine. A failed
// read or a full quota falls back to memory only.
export const lsRead = (key, fallback) => { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } };
export const lsWrite = (key, val) => { try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* quota / private mode */ } };
export const UPDATES_KEY = 'airl.updates.v1';
export const readUpdates = () => lsRead(UPDATES_KEY, []).map(u => ({ ...u, when: new Date(u.when) }));

export const contractError = (a, dur) => !a.contract ? '' : dur > 0 ? tr('data.contract_not_milestone')
  : !/^\d{4}-\d{2}-\d{2}$/.test(a.contractDate || '') || isNaN(Date.parse(a.contractDate + 'T00:00:00Z')) ? tr('data.contract_date_required') : '';

// Built-in dataset labels: the project switcher and the Metrics view's attach key.
export const DS_LABEL = { construction: 'Riverside · 30', j30: 'j30', j120: 'j120', surgery: 'Surgery', mfg: 'Job-shop' };

// Calendars for a (possibly longer) horizon. A project keeps every calendar it has (imported ids, weeks, holidays, extra
// fields); one that ends before `horizon` is rebuilt to it from its own week and exception days. `wd5` / `all7` are added
// when `needDefaults` asks for them (the built-in 5-day and 24/7 calendars the Data tab and the agent can name).
export function growCalendars(E, calendars, horizon, day0, needDefaults) {
  const out = {};
  for (const [k, c] of Object.entries(calendars || {})) {
    out[k] = c.horizon >= horizon ? c
      : { ...c, ...E.makeCalendar(c.id, c.name, c.week, c.day0, horizon, { nonWorkDays: c.exceptions, workDays: c.workExceptions }) };
  }
  if (needDefaults) {
    if (!out.wd5) out.wd5 = E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], day0, horizon);
    if (!out.all7) out.all7 = E.makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], day0, horizon);
  }
  return out;
}
