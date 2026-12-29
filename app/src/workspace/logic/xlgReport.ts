// F116 Reports in the add-in host (XLG-235, boards 21-23): which view a ribbon command opens, the report model of the open schedule (the functions the
// screens call, moved here from F116Window so F159 Export center writes the same files), the sections the builder keeps, and the A4 pages / slides the
// previews list. Only reportModelFor reads the app; the rest is pure.
// Add to report (F151): another window keeps sections on the project (project.ext.F116 = { added: [{ key, section }] }, addSections); every report
// type ends with them (withAdded), so the builder ticks them like its own and F159 writes them too.
import * as E from '../../engine/engine.js';
import { bestEffort } from '../../util/safe.ts';
import { healthModel, dcma14Model, vesselModel, scenarioModel } from '../../analysis/xlg/reportModel.ts';
import { runHealth } from '../../agent/dcma.js';
import { activeScheme } from './healthView.ts';
import { planFor, scenarioEngine } from './scenarioPlan.ts';

export const TYPES: string[] = ['health', 'dcma14', 'vessel', 'scenario'];
export type XlgReportType = 'health' | 'dcma14' | 'vessel' | 'scenario';

export interface XlgReportSection {
  heading?: string;
  [key: string]: unknown;
}

export interface XlgReportModel {
  title: string;
  subtitle?: string;
  sections: XlgReportSection[];
  [key: string]: unknown;
}

export interface XlgReportAddedEntry {
  key: string;
  section?: XlgReportSection;
}

export interface XlgReportExt {
  added?: XlgReportAddedEntry[];
  [key: string]: unknown;
}

export interface XlgReportPage {
  n: number;
  heading: string;
  title?: boolean;
  model: { title: string; subtitle: string; sections: XlgReportSection[] };
}

export interface XlgReportAppLike {
  project?: {
    key?: string;
    calendars?: unknown;
    ext?: { F116?: XlgReportExt; [key: string]: unknown };
    assurance?: { scheme?: string };
    [key: string]: unknown;
  };
  _custom?: { meta?: { layout?: { vessels?: unknown }; day0?: unknown; [key: string]: unknown } };
  scenarios?: Array<{ name: string; creator?: string; project: { calendars?: unknown; [key: string]: unknown }; base?: unknown; order?: unknown }>;
  order?: unknown;
  healthOpts?: () => Record<string, unknown>;
  fmtDate?: (d: number) => string;
  span?: (r: unknown) => number;
  unit?: () => string;
  exportBase?: () => string;
  [key: string]: unknown;
}

// ribbon slugs (xlhost/ribbon.js: Report menu, PDF, Deck) -> { view, type }
export function viewOfCmd(cmd?: string): { view: string; type: XlgReportType } {
  const c = cmd || '';
  if (c === 'pdf' || c === 'deck') return { view: c, type: 'health' };
  const type: XlgReportType = c === 'dcma' ? 'dcma14' : TYPES.includes(c) ? (c as XlgReportType) : 'health';
  return { view: 'builder', type };
}

/** why a report type cannot be built on this app (a translation key), or null */
export function offReason(app: XlgReportAppLike, type?: string): string | null {
  const project = app.project, meta = app._custom && project && project.key === 'custom' ? app._custom.meta : null;
  if (type === 'vessel' && !(meta && meta.layout && meta.layout.vessels && meta.day0)) return 'ws.xlgrep.no_vessel';
  if (type === 'scenario' && !(app.scenarios || []).length) return 'ws.xlgrep.no_scenario';
  return null;
}

/** project.ext.F116 with the sections of `key` replaced by `sections` (an empty list removes them) */
export const addSections = (ext: XlgReportExt | null | undefined, key: string, sections: XlgReportSection[]): XlgReportExt => ({
  ...(ext || {}),
  added: [...((ext && ext.added) || []).filter(x => x.key !== key), ...sections.map(section => ({ key, section }))],
});

/** the model with the sections other windows added to the report at its end; the same model when none */
export function withAdded<M extends XlgReportModel>(model: M | null, project: { ext?: { F116?: XlgReportExt } } | null | undefined): M | null {
  const added = (project && project.ext && project.ext.F116 && project.ext.F116.added) || [];
  return model && added.length ? { ...model, sections: [...model.sections, ...added.map(x => x.section).filter((s): s is XlgReportSection => !!s)] } : model;
}

/** the report model of `type` on the CPM the screens show (cpm = api.cpm()), or null when the type is off or the schedule does not solve */
export function reportModelFor(app: XlgReportAppLike, cpm: unknown, type: string, openName?: string): XlgReportModel | null {
  return withAdded(baseModel(app, cpm as { ok?: boolean; [key: string]: unknown } | null | undefined, type, openName), app.project);
}

function baseModel(app: XlgReportAppLike, cpm: { ok?: boolean; [key: string]: unknown } | null | undefined, type: string, openName?: string): XlgReportModel | null {
  const project = app.project;
  if (!project || !cpm || !cpm.ok || offReason(app, type)) return null;
  if (type === 'health') {
    const scheme = activeScheme(project, null, '');
    return healthModel({ project: project as never, cpm: cpm as never, scheme: scheme as never, findings: runHealth(project, cpm, scheme, app.healthOpts ? app.healthOpts() : {}), fmtDate: (d: number) => app.fmtDate!(d) }) as unknown as XlgReportModel;
  }
  if (type === 'dcma14') return dcma14Model({ project: project as never, cpm: cpm as never }) as unknown as XlgReportModel;
  if (type === 'vessel') return vesselModel({ project: project as never, cpm: cpm as never, meta: app._custom!.meta as never }) as unknown as XlgReportModel;
  // the F80 plans: same engine, same plan per scenario as the Scenarios window and its Excel book
  const scenarios = app.scenarios || [], engine = scenarioEngine(app);
  const withCal = (p: { calendars?: unknown; [key: string]: unknown }): { calendars?: unknown; [key: string]: unknown } => (p.calendars ? p : { ...p, calendars: project.calendars });
  const plan = (raw: { calendars?: unknown; [key: string]: unknown }, order: unknown): { makespan: number; critical?: Set<string> } =>
    (planFor(app, raw, { engine, order, p: withCal(raw) }) as { res: { makespan: number; critical?: Set<string> } }).res;
  const entries = [{ name: openName, project, res: plan(project, app.order) }, ...scenarios.map(s => ({ name: s.name, creator: s.creator, project: withCal(s.project), base: s.base, res: plan(s.project, s.order) }))];
  const resOf = new Map(entries.map(e => [e.project, e.res]));
  const solve = (p: { calendars?: unknown; [key: string]: unknown }): { makespan: number; finish: string; critical: number | string; cost: number | null } => {
    const r = resOf.get(p)!;
    let cost: number | null = null;
    try { cost = (E.computeCosts(p, r) as { total: number }).total; } catch (e) { bestEffort('report: no cost model')(e); }
    return { makespan: app.span!(r), finish: app.fmtDate!(E.finishDayOf(r.makespan)), critical: r.critical ? r.critical.size : '', cost };
  };
  return scenarioModel({ entries: entries as never, solve: solve as never, unit: app.unit!() }) as unknown as XlgReportModel;
}

/** the model with only the ticked sections (off = Set of section indices left out); the kept sections are the same objects, so their numbers stay the screen's */
export const withSections = <M extends XlgReportModel>(model: M | null, off: Set<number> | null | undefined): M | null =>
  (model && off && off.size ? { ...model, sections: model.sections.filter((_, i) => !off.has(i)) } : model);

/** A4 pages of the preview: page 1 = title + first section, then one page per section (the order the Word / PDF writers print) */
export const pagesOf = (model: XlgReportModel | null | undefined): XlgReportPage[] =>
  (model ? model.sections.map((s, i) => ({ n: i + 1, heading: s.heading || model.title, model: { title: i ? '' : model.title, subtitle: i ? '' : (model.subtitle || ''), sections: [s] } })) : []);

/** slides of the deck, one per pptx slide (io/pptxWrite.js pptxParts: a title slide, then one slide per section) */
export const slidesOf = (model: XlgReportModel | null | undefined): XlgReportPage[] =>
  (model ? [{ n: 1, heading: model.title, title: true, model: { title: model.title, subtitle: model.subtitle || '', sections: [] } },
    ...model.sections.map((s, i) => ({ n: i + 2, heading: s.heading || model.title, model: { title: '', subtitle: '', sections: [s] } }))] : []);

/** file name base of a report: <export base>-<type> */
export const reportBase = (app: XlgReportAppLike, type: string): string => (app.exportBase ? app.exportBase() : 'schedule') + '-' + type;
