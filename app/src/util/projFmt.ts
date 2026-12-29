// Audit v2 B4 / B5 / B7 (decisions #3 and #4): the one formatter of a project's money, day dates and durations on screen, the one
// budget total the header shows, and what each calculation profile means. Display only: no computed number changes here.
//   moneyShort(v, cur)          £1.12m · £179k · USD 1.65m (a letter code gets a space); app.fmtMoney -> header, KPI strip, Data tab, Simulate
//   dayText(utcMs, { minute, order })  a calendar day in the project's date look: the day part of the Spider minute dates (01/01/20) when the
//                               Spider view is on, else the day look (01-Jan-20, or the F50 date order); app.fmtDate -> every day date on screen
//   projectBac(project)         budget at completion = the total the grid shows: a Spider source -> the planned Expenses (the Expenses
//                               column and the BCWS: spiderActExpenses, the Expenses cost center); else each activity's budget (own cost, or units x rate x duration: activityBac)
//   durKpi(summary, unit)       the header duration in the Gantt unit ('h' | 'd'), the same text as the project row of the grid
//   calcHelp(profile, project)  one sentence per calculation profile (day grid: work week and hours a day of the project calendar)
import { fmtDate as fmtMoment } from '../analysis/parity/units.js';
import { fmtDay } from '../i18n/format.js';
import { tr, getLocale } from '../i18n/index.js';
import { activityBac } from '../analysis/gantt/progress.ts';
import { spiderActExpenses } from '../analysis/gantt/spiderPanes.ts';
import { fmtFloatValue } from '../analysis/gantt/spiderCols.js';

export interface DayTextOptions {
  minute?: boolean;
  order?: string;
}

export interface DurKpiValue {
  value: string;
  unit: 'h' | 'd';
}

export interface KpiChip {
  key: string;
  value?: string;
  unit?: string;
  [k: string]: any;
}

export function moneyShort(v: number, cur = '£'): string {
  const c = /^[A-Za-z]+$/.test(cur) ? cur + ' ' : cur;
  const s = v < 0 ? '−' : ''; v = Math.abs(v);
  if (v >= 1e6) return s + c + (v / 1e6).toFixed(2) + 'm';
  if (v >= 1e3) return s + c + Math.round(v / 1e3) + 'k';
  return s + c + Math.round(v);
}

/** the exact amount for a tooltip: £790,500 · USD 3,295,000 */
export const moneyFull = (v: number, cur = '£'): string => (v < 0 ? '−' : '') + (/^[A-Za-z]+$/.test(cur) ? cur + ' ' : cur) + Math.round(Math.abs(v)).toLocaleString(getLocale() || undefined);

export const dayText = (utcMs: number, { minute = false, order }: DayTextOptions = {}): string => (minute ? fmtMoment(utcMs, 'd') : fmtDay(utcMs, undefined, order));

export function projectBac(project: Record<string, any> | null | undefined): number {
  const acts: Record<string, any>[] = (project && project.activities) || [];
  if (project && project.spiderSource) {
    let t = 0; for (const e of spiderActExpenses(project as any).values()) t += e;
    if (t > 0) return t;
  }
  const rates: Record<string, number> = Object.fromEntries(((project && project.resources) || []).map((r: Record<string, any>) => [r.id, +r.rate || 0]));
  return acts.reduce((t, a) => t + activityBac(a, rates), 0);
}

export function durKpi(sum: Record<string, any>, unit: string): DurKpiValue {
  const u: 'h' | 'd' = unit === 'd' ? 'd' : 'h';
  return { value: fmtFloatValue(u === 'd' ? sum.durPlanD : sum.durPlanH, u).slice(0, -1), unit: u };
}

/** The Spider view's DUR and Δ CPM chips in the Gantt unit (state/spider.js spiderKpiPatch writes working days). sd = app.spiderDisplay(dd). */
export function spiderKpiUnits(kpis: KpiChip[], sd: Record<string, any>, unit: string): void {
  const sum = sd.run ? sd.run.summary : sd.a.project, dur = kpis.find(k => k.key === 'dur'), cp = kpis.find(k => k.key === 'cpm');
  if (dur && sum) Object.assign(dur, durKpi(sum, unit));
  if (!cp) return;
  if (unit === 'd') { cp.unit = 'd'; return; }
  const h = sd.run ? sd.run.workingH - sd.run.cpmWorkingH : 0;
  cp.value = (h >= 0 ? '+' : '−') + fmtFloatValue(Math.abs(h), 'h').slice(0, -1); cp.unit = 'h';
}

export function calcHelp(profile: string, project: Record<string, any> | null | undefined): string {
  if (profile === 'spider' || profile === 'p6') return tr('fmt.calc_' + profile);
  const cal: Record<string, any> = (project && project.calendars && project.calendars[project.defaultCal]) || {};
  const n = Array.isArray(cal.week) ? cal.week.filter(Boolean).length : 5;
  return tr('fmt.calc_day', { cal: cal.name || (project && project.defaultCal) || '', n, h: cal.hoursPerDay > 0 ? cal.hoursPerDay : 8 });
}
