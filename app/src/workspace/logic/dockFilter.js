// The Filters pane of the right dock (docs/prds/four-panel-layout-mock.html) over the one filter engine: its controls are conditions of the view
// bus 'filterDef' marked `dock: true`, evaluated by filterBuilder.evalFilter like any F24 filter. Pure.
import { parseDateLoose } from './selectionOps.js';

const FIELD = { critical: 'critical', tf: 'tf', resource: 'resource', wbs: 'wbs', after: 'start', before: 'finish' };
const dockOf = (def) => ((def && def.conds) || []).filter(c => c.dock);

/** The pane's values in a filter definition: { critical, tf, resource, wbs, after, before }, '' / false when not set. */
export function dockVals(def) {
  const by = (k) => dockOf(def).find(c => c.field === FIELD[k]);
  return { critical: !!by('critical'), tf: by('tf') ? by('tf').value : '', resource: by('resource') ? by('resource').value : '', wbs: by('wbs') ? by('wbs').value : '', after: by('after') ? by('after').value : '', before: by('before') ? by('before').value : '' };
}
/** How many filters of the pane are set (the badge on the rail): the mock counts the filters, not the WBS scope. */
export const dockCount = (def) => dockOf(def).filter(c => c.field !== FIELD.wbs).length;
/** An ISO date from what was typed: ISO, 15-Jul-24, 15 Jul 2024, 15/07/2024 (parseDateLoose), and 07/15/2024 when the project's date order (F50) is MDY. */
export const dockIso = (raw, order) => { const m = order === 'MDY' && /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(raw).trim()); return parseDateLoose(m ? m[2] + '/' + m[1] + '/' + m[3] : raw); };
/** Where a value of the pane is invalid ('date' for a date that does not parse, 'number' for a float that is not a number), else ''. */
export const dockError = (k, v, order) => (v === '' ? '' : (k === 'after' || k === 'before') && dockIso(v, order) == null ? 'date' : k === 'tf' && !Number.isFinite(+String(v).replace(',', '.')) ? 'number' : '');
/** `def` with the pane's conditions replaced by `vals`; conditions of other origin (F24) stay. */
export function dockDef(def, vals, order) {
  const conds = [];
  const add = (k, op, value) => conds.push({ join: 'AND', field: FIELD[k], op, value, dock: true });
  if (vals.critical) add('critical', '=', 'yes');
  if (vals.tf !== '' && !dockError('tf', vals.tf)) add('tf', '≤', String(vals.tf));
  if (vals.resource) add('resource', '=', vals.resource);
  if (vals.wbs) add('wbs', 'starts with', vals.wbs);
  if (vals.after !== '' && !dockError('after', vals.after)) add('after', '≥', vals.after);
  if (vals.before !== '' && !dockError('before', vals.before)) add('before', '≤', vals.before);
  return { ...(def || {}), conds: [...((def && def.conds) || []).filter(c => !c.dock), ...conds] };
}
/** The top-level WBS names of a project, in first-seen order (WBS levels are separated by ' / '). */
export const wbsTops = (project) => [...new Set(project.activities.map(a => String(a.wbs || '').split(' / ')[0]).filter(Boolean))];
