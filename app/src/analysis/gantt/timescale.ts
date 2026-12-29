// Gantt time scale (SPG-01..05 / F47): zoom presets and fit, range and alignment, header tiers with date or
// project-relative numbering, non-work shading from the calendar, the data-date line. Pure: no DOM, no React.
// Day indices are project days (day 0 = project start); `day0` is the UTC ms of day 0.
import { ZOOM_PPD, PPD_MIN, PPD_MAX } from './settings.js';
import {
  wasmGanttAlignDays,
  wasmGanttNonWorkBands,
  wasmGanttProjectMonths,
} from '../../engine/analysisWasmBridge.ts';

export type TimescaleUnit = 'hour' | 'day' | 'week' | 'month' | 'quarter' | 'year';

export interface TimescaleSettingsLike {
  ppd?: number | null;
  zoom?: string;
  autoFit?: boolean;
  rangeFrom?: string | null;
  rangeTo?: string | null;
  align?: 'none' | 'day' | 'week' | 'month' | string;
}

export interface BuildTiersInput {
  day0: number;
  win: number;
  ppd: number;
  weekNumbering?: 'date' | 'project' | string;
  monthNumbering?: 'calendar' | 'project' | string;
  dayFmt?: ((utcMs: number) => string) | null;
  monthName?: ((monthIndex: number) => string) | null;
  isWorkDay?: ((day: number) => boolean) | null;
  shade?: boolean;
  major?: TimescaleUnit | string | null;
  minor?: TimescaleUnit | string | null;
}

export interface TimescaleTierCell {
  key: string;
  x: number;
  w: number;
  label: string;
  bg?: string;
}

export interface TimescaleVLine {
  key: string;
  x: number;
  color: string;
}

export interface BuildTiersResult {
  top: TimescaleTierCell[];
  bottom: TimescaleTierCell[];
  vlines: TimescaleVLine[];
}

export interface NonWorkBand {
  key: string;
  x: number;
  w: number;
}

export interface ShadingCalendarLike {
  horizon: number;
  isWork: ArrayLike<boolean | number>;
  week: ArrayLike<boolean | number>;
  day0: number;
}

export interface DataDateLineResult {
  x: number;
  label: string;
}

const DAY = 86400000;
export const clampPpd = (v: number): number => Math.max(PPD_MIN, Math.min(PPD_MAX, v));
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** Project week number of day t: floor(t/7)+1 (t = days from project start). */
export const projectWeek = (t: number): number => Math.floor(t / 7) + 1;
/** Project month number: calendar months elapsed since the start's month, +1. */
export function projectMonth(day0: number, t: number): number {
  const w = wasmGanttProjectMonths(Math.floor(day0 / DAY), Int32Array.of(t));
  if (w) return w[0];
  const a = new Date(day0), b = new Date(day0 + t * DAY);
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth() + 1;
}

/**
 * Pixels per day for the settings. 'whole' fits the later of makespan and compared finish into `viewW`;
 * 'fromDD' uses the week preset and asks the view to scroll to the data date.
 */
export function resolvePpd(s: TimescaleSettingsLike, { fullSpan = 0, viewW = 1000, dataDate = 0 }: { fullSpan?: number; viewW?: number; dataDate?: number } = {}): number {
  if (s.ppd != null) return clampPpd(s.ppd);
  if (s.zoom === 'whole') return clampPpd(viewW / Math.max(7, fullSpan * 1.04));
  if (s.zoom === 'fromDD') return clampPpd(viewW / Math.max(7, (fullSpan - dataDate) * 1.04));
  return (s.zoom ? (ZOOM_PPD as Record<string, number>)[s.zoom] : undefined) || ZOOM_PPD.week;
}

/** Snap a day index to the start (lo) or end (hi) of its day/week/month; 'none' keeps it. */
export function alignDay(day0: number, t: number, mode: string | undefined, hi: boolean): number {
  if (mode === 'none' || mode === 'day' || !mode) return t;
  const mc = mode === 'week' ? 1 : 2;
  const w = wasmGanttAlignDays(Math.floor(day0 / DAY), Int32Array.of(t), mc, hi);
  if (w) return w[0];
  const d = new Date(day0 + t * DAY);
  if (mode === 'week') { const back = (d.getUTCDay() + 6) % 7; return hi ? t + (6 - back) + 1 : t - back; }
  const y = d.getUTCFullYear(), m = d.getUTCMonth();
  return Math.round(((hi ? Date.UTC(y, m + 1, 1) : Date.UTC(y, m, 1)) - day0) / DAY);
}

/** Scroll limits: [from, to] in project days. autoFit (or no range) takes the whole project. */
export function resolveRange(s: TimescaleSettingsLike, { fullSpan, day0 }: { fullSpan: number; day0: number }): { from: number; to: number } {
  const iso = (v: string): number => Math.round((Date.parse(v + 'T00:00:00Z') - day0) / DAY);
  let from = 0, to = fullSpan;
  if (!s.autoFit) { if (s.rangeFrom && !isNaN(Date.parse(s.rangeFrom))) from = iso(s.rangeFrom); if (s.rangeTo && !isNaN(Date.parse(s.rangeTo))) to = iso(s.rangeTo); }
  from = alignDay(day0, from, s.align, false); to = alignDay(day0, to, s.align, true);
  if (to <= from) to = from + 7;
  return { from: Math.max(0, from), to };
}

const monthName = (m: number, name: ((m: number) => string) | null | undefined): string => (name ? name(m) : MON[m]);
const dayLab = (d: Date, fmt: ((ms: number) => string) | null | undefined): string => (fmt ? fmt(d.getTime()) : d.getUTCDate() + ' ' + MON[d.getUTCMonth()]);

interface TierUnitSpan {
  t0: number;
  t1: number;
  d: Date;
  y?: number;
  m?: number;
}

/**
 * Header tiers and vertical lines for a window of `win` days.
 * → { top:[{key,x,w,label}], bottom:[{key,x,w,label,bg}], vlines:[{key,x,color}] }
 * The two tiers follow the zoom: hour → day/hour, day → month/day, week → month/week, month → year/month, coarser → year/quarter.
 * A P6 layout names its two rows (major / minor, P6BP-235): those units win over the zoom.
 */
export function buildTiers({ day0, win, ppd, weekNumbering = 'date', monthNumbering = 'calendar', dayFmt, monthName: mname, isWorkDay, shade = true, major = null, minor = null }: BuildTiersInput): BuildTiersResult {
  const top: TimescaleTierCell[] = [], bottom: TimescaleTierCell[] = [], vlines: TimescaleVLine[] = [];
  const DT = (t: number): Date => new Date(day0 + t * DAY);
  const mkUnits = (unit: TimescaleUnit): TierUnitSpan[] => {
    const out: TierUnitSpan[] = [];
    const d0 = DT(0);
    if (unit === 'day') { for (let t = 0; t < win; t++) out.push({ t0: t, t1: t + 1, d: DT(t) }); return out; }
    if (unit === 'week') {
      for (let t = 0; t < win;) { const d = DT(t), left = 7 - ((d.getUTCDay() + 6) % 7); out.push({ t0: t, t1: Math.min(win, t + left), d }); t += left; }
      return out;
    }
    let y = d0.getUTCFullYear(), m = d0.getUTCMonth();
    const step = unit === 'year' ? 12 : unit === 'quarter' ? 3 : 1;
    if (unit === 'year') m = 0; else if (unit === 'quarter') m = Math.floor(m / 3) * 3;
    for (;;) {
      const s = Date.UTC(y, m, 1), e = Date.UTC(y, m + step, 1);
      const t0 = Math.max(0, Math.round((s - day0) / DAY)), t1 = Math.min(win, Math.round((e - day0) / DAY));
      if (t0 >= win) break;
      if (t1 > t0) out.push({ t0, t1, d: new Date(s), y, m });
      m += step; if (m > 11) { y += Math.floor(m / 12); m %= 12; }
    }
    return out;
  };
  const push = (arr: TimescaleTierCell[], u: { t0: number; t1: number }, key: string, label: string, extra?: { bg?: string } | null): void => {
    arr.push({ key: key + u.t0, x: +(u.t0 * ppd).toFixed(1), w: +((u.t1 - u.t0) * ppd).toFixed(1), label, ...(extra || {}) });
  };
  const fit = (w: number, full: string, short: string): string => (w >= 74 ? full : w >= 24 ? short : '');
  const monthLabel = (u: TierUnitSpan, w: number): string => (monthNumbering === 'project' ? fit(w, 'M' + projectMonth(day0, u.t0), 'M' + projectMonth(day0, u.t0)) : fit(w, monthName(u.m!, mname) + ' ' + u.y, monthName(u.m!, mname)));
  let topUnit: TimescaleUnit, botUnit: TimescaleUnit;
  if (ppd >= 80) { topUnit = 'day'; botUnit = 'hour'; } else if (ppd >= 14) { topUnit = 'month'; botUnit = 'day'; } else if (ppd >= 4) { topUnit = 'month'; botUnit = 'week'; } else if (ppd >= 1.5) { topUnit = 'year'; botUnit = 'month'; } else { topUnit = 'year'; botUnit = 'quarter'; }
  if (major && ['day', 'week', 'month', 'quarter', 'year'].includes(major)) topUnit = major as TimescaleUnit; // P6 DateRange major_date_unit
  if (minor && ['hour', 'day', 'week', 'month', 'quarter', 'year'].includes(minor)) botUnit = minor as TimescaleUnit; // P6 DateRange minor_date_unit

  if (topUnit === 'day' && botUnit === 'hour') {
    for (const u of mkUnits('day')) {
      push(top, u, 'd', dayLab(u.d, dayFmt), null);
      for (let h = 0; h < 24; h += ppd >= 160 ? 1 : 3) push(bottom, { t0: u.t0 + h / 24, t1: u.t0 + (h + (ppd >= 160 ? 1 : 3)) / 24 }, 'h', String(h).padStart(2, '0'), { bg: shade && (h < 7 || h >= 19 || (isWorkDay && !isWorkDay(u.t0))) ? '#EDE3D0' : 'transparent' });
      vlines.push({ key: 'v' + u.t0, x: +(u.t0 * ppd).toFixed(1), color: '#D4D4D4' });
    }
    return { top, bottom, vlines };
  }
  for (const u of mkUnits(topUnit)) {
    const w = u.t1 - u.t0 > 0 ? (u.t1 - u.t0) * ppd : 0;
    if (topUnit === 'year') push(top, u, 'y', fit(w, String(u.y), String(u.y)), null);
    else if (topUnit === 'quarter') push(top, u, 'q', fit(w, 'Q' + (Math.floor(u.m! / 3) + 1) + ' ' + u.y, 'Q' + (Math.floor(u.m! / 3) + 1)), null);
    else if (topUnit === 'week') push(top, u, 'w', fit(w, 'W' + projectWeek(u.t0), 'W' + projectWeek(u.t0)), null);
    else if (topUnit === 'day') push(top, u, 'd', dayLab(u.d, dayFmt), null);
    else push(top, u, 'm', monthLabel(u, w), null);
    if (u.t0 > 0) vlines.push({ key: 'vt' + u.t0, x: +(u.t0 * ppd).toFixed(1), color: '#D4D4D4' });
  }
  for (const u of mkUnits(botUnit)) {
    const w = (u.t1 - u.t0) * ppd;
    let label = '', bg = 'transparent';
    if (botUnit === 'day') { label = String(u.d.getUTCDate()); const wd = isWorkDay ? isWorkDay(u.t0) : ((u.d.getUTCDay() + 6) % 7) < 5; if (!wd) bg = '#EDE3D0'; }
    else if (botUnit === 'week') label = w < 22 ? '' : weekNumbering === 'project' ? 'W' + projectWeek(u.t0) : dayLab(u.d, dayFmt);
    else if (botUnit === 'month') label = monthNumbering === 'project' ? 'M' + projectMonth(day0, u.t0) : fit(w, monthName(u.m!, mname), monthName(u.m!, mname));
    else label = 'Q' + (Math.floor(u.m! / 3) + 1);
    push(bottom, u, 'b', label, { bg });
    if (botUnit === 'day' || botUnit === 'week') vlines.push({ key: 'vb' + u.t0, x: +(u.t0 * ppd).toFixed(1), color: botUnit === 'day' ? '#E5E5E5' : '#EBEBEB' });
  }
  return { top, bottom, vlines };
}

/**
 * Non-work shading bands: maximal runs of non-working days of `cal` (an engine calendar), for days [0, win).
 * Beyond the calendar horizon the weekly pattern continues. Bands sit under the bars at Day and Week zoom.
 */
export function nonWorkBands(cal: ShadingCalendarLike | null | undefined, win: number, ppd: number): NonWorkBand[] {
  if (!cal || ppd < 3) return [];
  const isW = cal.isWork instanceof Uint8Array ? cal.isWork : Uint8Array.from(cal.isWork, (v) => (v ? 1 : 0));
  const wk = cal.week instanceof Uint8Array ? cal.week : Uint8Array.from(cal.week, (v) => (v ? 1 : 0));
  const w = wasmGanttNonWorkBands(isW, wk, cal.horizon | 0, cal.day0 | 0, Math.max(0, win | 0), ppd);
  if (w) {
    const out: NonWorkBand[] = [];
    for (let i = 0; i < w.length; i += 3) {
      out.push({ key: 'nw' + w[i], x: w[i + 1], w: w[i + 2] });
    }
    return out;
  }
  const out: NonWorkBand[] = [];
  let start = -1;
  const off = (t: number): boolean => (t <= cal.horizon ? !cal.isWork[t] : !cal.week[(cal.day0 + t) % 7]);
  for (let t = 0; t <= win; t++) {
    const n = t < win && off(t);
    if (n && start < 0) start = t;
    if (!n && start >= 0) { out.push({ key: 'nw' + start, x: +(start * ppd).toFixed(1), w: +((t - start) * ppd).toFixed(1) }); start = -1; }
  }
  return out;
}

/** The calendar to shade: the activity calendar when every visible activity shares one, else the project calendar. */
export function shadingCalendar<C>(project: { defaultCal: string; calendars: Record<string, C> }, activities: Array<{ cal?: string }>): C | undefined {
  const ids = new Set(activities.map(a => a.cal || project.defaultCal));
  const id = ids.size === 1 ? [...ids][0] : project.defaultCal;
  return project.calendars[id] || project.calendars[project.defaultCal];
}

/** Data-date line: x in px and a label, or null when off. */
export function dataDateLine(dataDay: number | null | undefined, ppd: number, fmt: (day: number) => string): DataDateLineResult | null {
  return dataDay == null || dataDay < 0 ? null : { x: +(dataDay * ppd).toFixed(1), label: 'DD ' + fmt(dataDay) };
}
