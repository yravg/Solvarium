// DSH-023: widget suggestions from the project's data, each with the reason drawn on canvas D02; and the 3 templates offered on an empty page (D01).
// Pure, deterministic. Nothing is suggested without the data behind it: no cost widget on a project without costs (an all-zero cost plan is no costs).
//   suggestWidgets(project, schedule, ctx) -> { suggested: [{ catalogue, title, why }], notSuggested: [{ catalogue, title, why }] }
//   ctx: the evaluateQuery ctx (priced, startIso, day0, baseline, ...) plus baselineName (the label in the "why", default 'the baseline').
import { runHealth } from '../agent/dcma.js';
import { lastMcRun } from '../workspace/logic/resultsStats.js';
import { normalizeMaterials } from '../workspace/logic/materials.js';
import { evaluateQuery } from './query.js';
import { TEMPLATES, applyTemplate } from './templates.ts';

export interface WidgetSuggestion {
  catalogue: string;
  title: string;
  why: string;
}

export interface SuggestWidgetsResult {
  suggested: WidgetSuggestion[];
  notSuggested: WidgetSuggestion[];
}

export interface TemplateSuggestion {
  template: any;
  why: string;
  missing: Array<{ title: string; why: string }>;
}

const plural = (k: number, one: string, many = one + 's'): string => k + ' ' + (k === 1 ? one : many);
const hasCosts = (priced: Record<string, any> | null | undefined): boolean => !!priced && Object.values(priced).some(c => c && ((c.td || 0) + (c.fixed || 0)) > 0);
const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

// each rule -> { catalogue, title, why } to suggest, or { catalogue, title, why, not: true } with the reason it is not
const RULES: Array<(p: any, s: any, ctx: any) => (WidgetSuggestion & { not?: boolean }) | null> = [
  function dcma(p, s, ctx) {
    const numbered = (ctx.findings || runHealth(p, s)).filter((f: any) => f.no != null), fails = numbered.filter((f: any) => f.status === 'fail');
    const r = { catalogue: 'C36', title: 'Add DCMA check bar' };
    return fails.length ? { ...r, why: fails.length + ' of ' + numbered.length + ' checks ' + (fails.length === 1 ? 'fails' : 'fail') + ' (' + fails.map((f: any) => f.title + ' ' + f.text).join(', ') + ')' }
      : { ...r, title: 'DCMA check bar', why: 'every DCMA check passes', not: true };
  },
  function labour(p, s, ctx) {
    const weeks = new Set<number>(), names: string[] = [];
    for (const r of p.resources || []) {
      const ov = evaluateQuery(p, s, { source: 'resource', ids: [r.id], measure: 'over', period: 'day' }, ctx).series[0];
      const days = ov ? ov.pts.filter((q: any) => q.v > 1e-9) : [];
      if (days.length) { names.push(r.name || r.id); for (const q of days) weeks.add(Math.floor(q.t / 7)); }
    }
    return weeks.size ? { catalogue: 'C06', title: 'Add labour histogram with availability', why: 'labour is over availability in ' + plural(weeks.size, 'week') + ' (' + names.join(', ') + ')' }
      : { catalogue: 'C06', title: 'Labour histogram', why: (p.resources || []).length ? 'no resource is over its availability' : 'no resources in this project', not: true };
  },
  function banana(_p, _s, ctx) {
    const r = { catalogue: 'C08', title: 'Banana curve' };
    if (!hasCosts(ctx.priced)) return { ...r, why: 'no costs entered (F42)', not: true };
    if (!ctx.baseline) return { ...r, why: 'no baseline', not: true };
    return { ...r, title: 'Add banana curve', why: 'project has costs and a baseline' };
  },
  function milestones(p, s, ctx) {
    const r = { catalogue: 'C38', title: 'Milestone tracker' };
    if (!ctx.baseline || !ctx.baseline.S) return { ...r, why: 'no baseline', not: true };
    const late = p.activities.filter((a: any) => a.dur === 0 && s.S[a.id] != null && ctx.baseline.S[a.id] != null && s.S[a.id] > ctx.baseline.S[a.id]).length;
    return late ? { ...r, title: 'Add milestone tracker', why: plural(late, 'milestone') + ' forecast late against ' + (ctx.baselineName || 'the baseline') }
      : { ...r, why: 'no milestone is forecast late', not: true };
  },
  function materials(p, s, ctx) {
    const r = { catalogue: 'C13', title: 'Materials IN x OUT' };
    const mats = normalizeMaterials(p.ext && p.ext.F59).materials;
    if (!mats.length) return { ...r, why: 'no materials entered (F59)', not: true };
    for (const m of mats) { // the daily balance, so a dip inside a week is not hidden by the week's closing level
      const bal = evaluateQuery(p, s, { source: 'material', ids: [m.id], period: 'day' }, ctx).series[0], low = bal && bal.pts.find((q: any) => q.v < -1e-9);
      if (low) return { ...r, title: 'Add materials IN x OUT', why: lower(String(m.name || m.id)) + ' stock goes below zero in week ' + (Math.floor(low.t / 7) + 1) };
    }
    return { ...r, why: 'no material stock goes below zero', not: true };
  },
  // drawn on D02 as "Not suggested, and why" only
  function monteCarlo(p) { return lastMcRun(p) ? null : { catalogue: 'C21', title: 'Success probability trend', why: 'no Monte Carlo run yet', not: true }; },
  function cash(p, s, ctx) {
    const r = evaluateQuery(p, s, { source: 'cash', period: 'month' }, ctx);
    return r.series.length ? null : { catalogue: 'C17', title: 'Cash flow 570', why: lower(r.note || 'nothing to show'), not: true };
  },
  // shortcut: locations = an F72 time-location setup; activity UDF positions (tlchart/derive.ts) are not read, add them when D02 is built
  function locations(p) { return p.ext && p.ext.F72 && p.ext.F72.xStart ? null : { catalogue: 'C18', title: 'Time x Location', why: 'no locations on activities', not: true }; },
];

export function suggestWidgets(project: any, schedule: any, ctx: Record<string, any> = {}): SuggestWidgetsResult {
  const suggested: WidgetSuggestion[] = [], notSuggested: WidgetSuggestion[] = [];
  for (const rule of RULES) {
    const r = rule(project, schedule, ctx); if (!r) continue;
    const { not, ...x } = r; (not ? notSuggested : suggested).push(x);
  }
  return { suggested, notSuggested };
}

/** the 3 built-ins with the largest share of widgets that have data on this project (gallery order breaks ties) -> [{ template, why, missing }] */
export function suggestTemplates(project: any, schedule: any, ctx: Record<string, any> = {}, templates: any[] = TEMPLATES): TemplateSuggestion[] {
  return templates.map((template, i) => {
    const { missing } = applyTemplate(template, project, schedule, ctx), n = template.widgets.length, has = n - missing.length;
    const why = has === n ? 'all ' + n + ' widgets have data on this project' : has + ' of ' + n + ' widgets have data; ' + missing.map((m: any) => m.title + ': ' + m.why).join('; ');
    return { template, why, missing, share: has / n, i };
  }).sort((a, b) => b.share - a.share || a.i - b.i).slice(0, 3).map(({ template, why, missing }) => ({ template, why, missing }));
}
