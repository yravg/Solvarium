// F116 Reports in the add-in host (XLG-235, boards 21-23): which view a ribbon command opens, the report model of the open schedule (the functions the
// screens call, moved here from F116Window so F159 Export center writes the same files), the sections the builder keeps, and the A4 pages / slides the
// previews list. Only reportModelFor reads the app; the rest is pure.
// Add to report (F151): another window keeps sections on the project (project.ext.F116 = { added: [{ key, section }] }, addSections); every report
// type ends with them (withAdded), so the builder ticks them like its own and F159 writes them too.
import * as E from '../../engine/engine.js';
import { bestEffort } from '../../util/safe.js';
import { healthModel, dcma14Model, vesselModel, scenarioModel } from '../../analysis/xlg/reportModel.js';
import { runHealth } from '../../agent/dcma.js';
import { activeScheme } from './healthView.js';
import { planFor, scenarioEngine } from './scenarioPlan.js';

export const TYPES = ['health', 'dcma14', 'vessel', 'scenario'];
// ribbon slugs (xlhost/ribbon.js: Report menu, PDF, Deck) -> { view, type }
export function viewOfCmd(cmd) {
  if (cmd === 'pdf' || cmd === 'deck') return { view: cmd, type: 'health' };
  const type = cmd === 'dcma' ? 'dcma14' : TYPES.includes(cmd) ? cmd : 'health';
  return { view: 'builder', type };
}

/** why a report type cannot be built on this app (a translation key), or null */
export function offReason(app, type) {
  const project = app.project, meta = app._custom && project && project.key === 'custom' ? app._custom.meta : null;
  if (type === 'vessel' && !(meta && meta.layout && meta.layout.vessels && meta.day0)) return 'ws.xlgrep.no_vessel';
  if (type === 'scenario' && !(app.scenarios || []).length) return 'ws.xlgrep.no_scenario';
  return null;
}

/** project.ext.F116 with the sections of `key` replaced by `sections` (an empty list removes them) */
export const addSections = (ext, key, sections) => ({ ...(ext || {}), added: [...((ext && ext.added) || []).filter(x => x.key !== key), ...sections.map(section => ({ key, section }))] });

/** the model with the sections other windows added to the report at its end; the same model when none */
export function withAdded(model, project) {
  const added = (project && project.ext && project.ext.F116 && project.ext.F116.added) || [];
  return model && added.length ? { ...model, sections: [...model.sections, ...added.map(x => x.section)] } : model;
}

/** the report model of `type` on the CPM the screens show (cpm = api.cpm()), or null when the type is off or the schedule does not solve */
export function reportModelFor(app, cpm, type, openName) {
  return withAdded(baseModel(app, cpm, type, openName), app.project);
}

function baseModel(app, cpm, type, openName) {
  const project = app.project;
  if (!cpm || !cpm.ok || offReason(app, type)) return null;
  if (type === 'health') { const scheme = activeScheme(project); return healthModel({ project, cpm, scheme, findings: runHealth(project, cpm, scheme, app.healthOpts ? app.healthOpts() : {}), fmtDate: (d) => app.fmtDate(d) }); }
  if (type === 'dcma14') return dcma14Model({ project, cpm });
  if (type === 'vessel') return vesselModel({ project, cpm, meta: app._custom.meta });
  // the F80 plans: same engine, same plan per scenario as the Scenarios window and its Excel book
  const scenarios = app.scenarios || [], engine = scenarioEngine(app), withCal = (p) => (p.calendars ? p : { ...p, calendars: project.calendars });
  const plan = (raw, order) => planFor(app, raw, { engine, order, p: withCal(raw) }).res;
  const entries = [{ name: openName, project, res: plan(project, app.order) }, ...scenarios.map(s => ({ name: s.name, creator: s.creator, project: withCal(s.project), base: s.base, res: plan(s.project, s.order) }))];
  const resOf = new Map(entries.map(e => [e.project, e.res]));
  const solve = (p) => { const r = resOf.get(p); let cost = null; try { cost = E.computeCosts(p, r).total; } catch (e) { bestEffort('report: no cost model')(e); } return { makespan: app.span(r), finish: app.fmtDate(E.finishDayOf(r.makespan)), critical: r.critical ? r.critical.size : '', cost }; };
  return scenarioModel({ entries, solve, unit: app.unit() });
}

/** the model with only the ticked sections (off = Set of section indices left out); the kept sections are the same objects, so their numbers stay the screen's */
export const withSections = (model, off) => (model && off && off.size ? { ...model, sections: model.sections.filter((_, i) => !off.has(i)) } : model);

/** A4 pages of the preview: page 1 = title + first section, then one page per section (the order the Word / PDF writers print) */
export const pagesOf = (model) => (model ? model.sections.map((s, i) => ({ n: i + 1, heading: s.heading || model.title, model: { title: i ? '' : model.title, subtitle: i ? '' : model.subtitle, sections: [s] } })) : []);

/** slides of the deck, one per pptx slide (io/pptxWrite.js pptxParts: a title slide, then one slide per section) */
export const slidesOf = (model) => (model ? [{ n: 1, heading: model.title, title: true, model: { title: model.title, subtitle: model.subtitle, sections: [] } },
  ...model.sections.map((s, i) => ({ n: i + 2, heading: s.heading || model.title, model: { title: '', subtitle: '', sections: [s] } }))] : []);

/** file name base of a report: <export base>-<type> */
export const reportBase = (app, type) => (app.exportBase ? app.exportBase() : 'schedule') + '-' + type;
