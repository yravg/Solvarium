// F72 "Generate by AI": one-shot prompt templates that ask the connected model for the locations of a time-location chart
// (start / finish location and team per activity, the axis range and the control points). Pure: the window passes
// `ask(system, messages) -> { text }` (app.modelChatOf().chat) and saves the returned patch through its own save path.
// The model never writes the project: every id is checked against the activities and every number is validated here.
export const LOC_TEMPLATES = [
  { id: 'linear', name: 'Linear works (road, pipeline, rail)', prompt: 'The project is linear: place every activity along a chainage axis in metres from 0 at the first station to the end of the alignment. Reverse-direction work gets a finish lower than its start. Add one control point per structure, crossing or station named in the activities.' },
  { id: 'floors', name: 'Building floors', prompt: 'The project is a multi-storey building: the axis is the floor level (0 = ground, 1 = first floor, -1 = basement). Vertical trades (structure, MEP risers) run upward floor by floor; finishes follow. Add one control point per named level or roof.' },
  { id: 'zones', name: 'Site zones or areas', prompt: 'The project is split into site zones or areas (read them from the activity names and WBS). Give each zone an equal stretch of the axis in order of first work, place every activity in its zone, and add one control point at the boundary of each zone with the zone name.' },
  { id: 'offshore', name: 'Offshore / plant areas', prompt: 'The project is an offshore or plant installation: the axis runs through the areas (jackets, decks, modules, pipelines, tie-ins) in installation order. Place every activity in its area, vessels and crews as the team, and add one control point per area.' },
  { id: 'custom', name: 'Describe it yourself', prompt: '' },
];
const MAX_ACTS = 400;

/** The system brief: how to answer, the axis in use, the activity catalog. `extra` = the planner's own words. */
export function locationsBrief(project, fields, template, extra = '') {
  const tpl = LOC_TEMPLATES.find(x => x.id === template) || LOC_TEMPLATES[0];
  const acts = project.activities.filter(a => a.dur > 0);
  const v = (k, id) => (fields && fields[k] && fields[k].values && fields[k].values[id] != null ? fields[k].values[id] : '');
  return ['You place the activities of a construction schedule on the location axis of a time-location (linear) chart.',
    'Answer with JSON only, no prose: {"axis":{"min":<number>,"max":<number>,"unit":"<short unit>"},"points":[{"x":<number>,"caption":"<name>"}],"activities":[{"id":"<id>","xs":<start location>,"xf":<finish location>,"team":"<crew or trade>"}]}.',
    'Use only the activity ids listed. Every listed activity gets xs and xf inside the axis. Keep an existing location when it already fits. At most 40 points, captions under 40 characters.',
    tpl.prompt, extra ? 'Planner: ' + String(extra).slice(0, 600) : '',
    `Project: ${project.name || ''}, ${acts.length} activities${acts.length > MAX_ACTS ? ' (first ' + MAX_ACTS + ' listed)' : ''}.`, 'Activities (id | name | wbs | current xs | xf | team):',
    ...acts.slice(0, MAX_ACTS).map(a => `${a.id} | ${String(a.name || '').replace(/\s+/g, ' ')} | ${a.wbs || ''} | ${v('xs', a.id)} | ${v('xf', a.id)} | ${v('team', a.id)}`)].filter(Boolean).join('\n');
}

const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : typeof x === 'string' && x.trim() !== '' && Number.isFinite(+x) ? +x : null);
/** The model text -> { axis, points, rows } with only valid, known entries; { error } when nothing usable came back. */
export function parseLocations(text, project) {
  const m = String(text || '').match(/\{[\s\S]*\}/); let j = null;
  try { j = m && JSON.parse(m[0]); } catch (e) { return { error: 'unreadable' }; }
  if (!j || typeof j !== 'object') return { error: 'unreadable' };
  const ids = new Set(project.activities.map(a => a.id));
  const rows = (Array.isArray(j.activities) ? j.activities : []).map(r => r && ids.has(String(r.id)) ? { id: String(r.id), xs: num(r.xs), xf: num(r.xf), team: typeof r.team === 'string' ? r.team.trim().slice(0, 40) : '' } : null)
    .filter(r => r && r.xs != null && r.xf != null);
  if (!rows.length) return { error: 'empty' };
  const points = (Array.isArray(j.points) ? j.points : []).map(p => p && num(p.x) != null ? { x: num(p.x), caption: String(p.caption || '').slice(0, 40) } : null).filter(Boolean).slice(0, 40);
  const lo = Math.min(...rows.flatMap(r => [r.xs, r.xf])), hi = Math.max(...rows.flatMap(r => [r.xs, r.xf]));
  const ax = j.axis || {}, min = num(ax.min), max = num(ax.max);
  const axis = { min: min != null && min <= lo ? min : lo, max: max != null && max >= hi ? max : hi, unit: typeof ax.unit === 'string' ? ax.unit.slice(0, 8) : '' };
  if (axis.max <= axis.min) axis.max = axis.min + 1;
  return { axis, points, rows };
}

/** The ext.F72 patch for save(): rows merge over the existing xs / xf / team values, the axis and points replace. */
export function locationsPatch(latest, parsed, names) {
  const fl = (latest && latest.fields) || {}, f = (k, text) => ({ ...(fl[k] || {}), name: (fl[k] && fl[k].name) || names[k], ...(text ? { text: true } : {}), values: { ...((fl[k] && fl[k].values) || {}) } });
  const xs = f('xs'), xf = f('xf'), team = f('team', true);
  for (const r of parsed.rows) { xs.values[r.id] = r.xs; xf.values[r.id] = r.xf; if (r.team) team.values[r.id] = r.team; }
  return { fields: { ...fl, xs, xf, team }, xStart: 'xs', xFinish: 'xf', xMin: parsed.axis.min, xMax: parsed.axis.max, points: parsed.points };
}

/** One call. -> { patch, n, points } or { error } (message text, never thrown). */
export async function generateLocations(project, latest, template, extra, ask, names) {
  let text = '';
  try { text = ((await ask(locationsBrief(project, (latest && latest.fields) || {}, template, extra), [{ role: 'user', content: 'Place the activities.' }])) || {}).text || ''; }
  catch (e) { return { error: String((e && e.message) || e).slice(0, 160) }; }
  const p = parseLocations(text, project);
  if (p.error) return p;
  return { patch: locationsPatch(latest, p, names), n: p.rows.length, points: p.points.length };
}

// ------------------------------------------------------------------------------------------------ saved layouts (ext.F72.layouts)
// A layout = the location setup of the chart (fields, axis, points, series, deliveries, refs, zones) under a name. Generate by AI saves one on
// its own; the planner saves the manual state too. Picked from the top bar of the window; `layoutId` names the one on screen, null = modified.
const LAYOUT_KEYS = ['fields', 'xStart', 'xFinish', 'xMin', 'xMax', 'series', 'seriesStyle', 'points', 'deliveries', 'refs', 'zones', 'free'];
const MAX_LAYOUTS = 30;
// entries saved by the earlier side panel carry a name only: their id is the name
export const layoutsOf = (latest) => (Array.isArray(latest && latest.layouts) ? latest.layouts.filter(l => l && l.setup && (typeof l.id === 'string' || typeof l.name === 'string')).map(l => (typeof l.id === 'string' ? l : { ...l, id: l.name })) : []);
/** latest (+ an optional patch applied first) -> { layouts, layoutId } with a NEW entry on top; nothing existing is replaced. */
export function snapshotLayout(latest, name, source = 'manual', patch = null) {
  const cur = { ...(latest || {}), ...(patch || {}) }, setup = {};
  for (const k of LAYOUT_KEYS) if (cur[k] !== undefined) setup[k] = cur[k];
  const id = 'L' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const l = { id, name: String(name || '').trim().slice(0, 80) || id, source: source === 'ai' ? 'ai' : 'manual', at: new Date().toISOString(), setup };
  return { layouts: [l, ...layoutsOf(latest)].slice(0, MAX_LAYOUTS), layoutId: id };
}
/** The save() patch that puts a saved layout on screen, or null for an unknown id. */
export function applyLayout(latest, id) {
  const l = layoutsOf(latest).find(x => x.id === id); if (!l) return null;
  const patch = { layoutId: id }; for (const k of LAYOUT_KEYS) patch[k] = l.setup[k];
  return patch;
}
export const removeLayout = (latest, id) => ({ layouts: layoutsOf(latest).filter(l => l.id !== id), layoutId: (latest && latest.layoutId) === id ? null : (latest && latest.layoutId) || null });
export const renameLayout = (latest, id, name) => ({ layouts: layoutsOf(latest).map(l => (l.id === id && String(name || '').trim() ? { ...l, name: String(name).trim().slice(0, 80) } : l)) });
