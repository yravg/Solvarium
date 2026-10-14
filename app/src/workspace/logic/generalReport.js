// General Report (spend report) window, S-02: the controls become the script lines a script would use, ONE session runs them, and the table the
// maker stored as the current document comes back. The window never builds a table itself, so it cannot disagree with PROJSETSPENDREP* / PROJMAKESPENDREP*
// (cmdRegB.js, spendReport.js). Pure: no React, no DOM.
import { createSession } from './cmdSession.js';
import { structureList } from './structures.js';
import { COMMON_FIELDS, PERIODS } from './spendReport.js';
import { registry } from './cmdRegistry.js';
import { periodGrid } from './reportGrid.js';
import { ROLES } from '../registry.js';

export { COMMON_FIELDS, PERIODS };
/** the row sets a maker bound in the engine builds: a structure (WBS maker for a WBS / RBS, OBS maker for an OBS), phases, departments, operations, the open project, materials, resources */
export const KINDS = ['struct', 'phase', 'dept', 'oper', 'proj', 'mat', 'res'];
/** options the engine keeps and warns about, shown off with the reason (the mock: "Kept, not applied yet"). USERFIELDS left this list: it has a switch (def.userFields, off by default) */
export const KEPT = [];
// ASSUMED: setting up a report writes the session's report parameters, so it takes the role of the other write commands (planner); the mock marks it as an owner decision
export const MIN_ROLE = 'planner';

export const defaults = () => ({ kind: 'struct', structure: 'struct_main', codes: '', unit: 'WEEK', cumulative: false, mats: 'none', costs: 'none', common: ['CostTotal', 'WorkLoadSum'], resField: '', delBlankRow: true, delBlankCol: true, plan: true, actual: true, range: false, from: '', to: '', userFields: false });
export const canBuild = (role) => ROLES.indexOf(role) >= ROLES.indexOf(MIN_ROLE);
const yn = (v) => (v ? 'Y' : 'N');
const list = (s) => String(s || '').split(/[\s,;]+/).filter(Boolean);

/** the structures a report can follow: [{ code, label, type }] */
export const structuresOf = (project, kind) => structureList(project).filter(s => kind !== 'dept' || s.type === 'OBS').map(s => ({ code: s.code, type: s.type, label: s.name + ' (' + s.type + ')' }));
/** the maker commands that exist but have no script binding, from the live registry: the window shows them disabled */
export const unboundMakers = () => registry().filter(e => /^PROJMAKESPENDREP/.test(e.name) && e.status === 'unsupported').map(e => e.name);

/** what is missing before a report can be built: '' when nothing, else a key of the window's messages */
export function problem(def, project) {
  const cols = (def.mats !== 'none' && def.mats.length) + (def.costs !== 'none' && def.costs.length) + def.common.length + (def.resField ? 1 : 0);
  if (!cols) return 'columns';
  if (def.kind !== 'struct' && !list(def.codes).length) return 'codes';
  if (def.kind === 'dept' && project && !structuresOf(project, 'dept').length) return 'obs';
  if (def.kind === 'mat' && def.mats === 'none') return 'mat_cols';
  if (def.range && ((!def.from && !def.to) || (def.from && def.to && def.from > def.to))) return 'range';
  if (!def.plan && !def.actual) return 'plan_actual';
  return '';
}

const pick = (all, one, v) => (v === 'all' ? [all + ' ();'] : Array.isArray(v) && v.length ? [one + ' (' + v.join(', ') + ');'] : []);
/** the lines of the script the window runs, in the order a script would use them */
export function scriptLines(def, project) {
  // options at their default are left out, so a report that uses none of the new ones keeps the script it always had
  const o = ['PERIOD : ' + def.unit, ...(def.range ? ['FROMTO : Y', ...(def.from ? ['DATEFROM : ' + def.from] : []), ...(def.to ? ['DATETO : ' + def.to] : [])] : []), 'CUMULATIVE : ' + yn(def.cumulative),
    ...(def.actual ? [] : ['ACTUAL : N']), ...(def.plan ? [] : ['PLAN : N']), ...(def.userFields && ((project && project.ext && project.ext.F49 && project.ext.F49.fields) || []).some(f => f.type === 'number') ? ['USERFIELDS : Y'] : []), 'DELBLANKROW : ' + yn(def.delBlankRow), 'DELBLANKCOL : ' + yn(def.delBlankCol)];
  const L = ['PROJSETSPENDREPRESET ();', 'PROJSETSPENDREP (' + o.join(', ') + ');',
    ...pick('PROJSETSPENDREPMATALL', 'PROJSETSPENDREPMAT', def.mats), ...pick('PROJSETSPENDREPCOSTALL', 'PROJSETSPENDREPCOST', def.costs)];
  if (def.common.length) L.push('PROJSETSPENDREPCOMMON (' + COMMON_FIELDS.filter(f => def.common.includes(f)).join(', ') + ');');
  if (def.resField) L.push('PROJSETSPENDREPRESALL (' + def.resField + ');');
  const codes = list(def.codes), s = project ? structureList(project).find(x => x.code === def.structure) : null;
  L.push(def.kind === 'phase' ? 'PROJMAKESPENDREPPHASE (' + [...codes, def.structure].join(', ') + ');'
    : def.kind === 'dept' ? 'PROJMAKESPENDREPDEPT (' + [...codes, def.structure].join(', ') + ');'
    : def.kind === 'proj' ? 'PROJMAKESPENDREPPROJ (' + codes.join(', ') + ');'
    : def.kind === 'mat' ? 'PROJMAKESPENDREPMAT (' + codes.join(', ') + ');'
    : def.kind === 'oper' ? 'PROJMAKESPENDREPOPER (' + codes.join(', ') + ');'
    : def.kind === 'res' ? 'PROJMAKESPENDREPRES (' + codes.join(', ') + ');'
    : (s && s.type === 'OBS' ? 'PROJMAKESPENDREPOBS (' : 'PROJMAKESPENDREPWBS (') + def.structure + ');');
  return L;
}

const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
/** a period group name _MM_DD_YY as the mock's header shows it: 19 JAN 26 */
export const periodLabel = (g) => { const m = /^_(\d\d)_(\d\d)_(\d\d)$/.exec(g); return m ? m[2] + ' ' + (MON[+m[1] - 1] || m[1]) + ' ' + m[3] : g; };
/** how many periods a plan of `makespan` days from startIso spans, for the loading line; null when the plan length is not known */
export function periodCount(unit, startIso, makespan) {
  if (!(makespan > 0) || !startIso) return null;
  const end = new Date(Date.parse(startIso + 'T00:00:00Z') + (Math.ceil(makespan) - 1) * 864e5).toISOString().slice(0, 10), g = periodGrid({ start: startIso, end, unit: String(unit).toLowerCase() });
  return g.ok ? g.periods.length : null;
}
/** the kind of each preview row: 'act' (an activity of the project), 'res' (a resource right under an activity that uses it), else 'node' (a group, project, material ...).
 *  ponytail: read from the codes, as the document keeps no row kinds; an activity id equal to a group code would read as an activity */
export function rowKinds(project, rows) {
  const acts = new Map(project.activities.map(a => [a.id, a]));
  let last = null;
  return rows.map((r) => {
    const code = String(r[0]), a = acts.get(code);
    if (a) { last = a; return 'act'; }
    if (last && (last.req || {})[code] > 0) return 'res';
    last = null; return 'node';
  });
}
/** the result document a report left in the F70 sheet (the first SPENDREP_ one), or null: a viewer can still open and export it */
export const savedReport = (docs) => (docs || []).find(d => /^SPENDREP_/.test(d.code)) || null;

/** two-level header of the preview: columns named _MM_DD_YY_<field> are grouped by period (ASSUMED: any other name is its own group) */
export function headerGroups(cols) {
  const out = [];
  for (const c of cols.slice(2)) {
    const m = /^(_\d\d_\d\d_\d\d)_(.+)$/.exec(c), g = m ? m[1] : '', f = m ? m[2] : c, last = out[out.length - 1];
    if (last && last.group === g && g) last.fields.push(f); else out.push({ group: g, fields: [f] });
  }
  return out;
}

/** build: validate, run the script in one session, read the current document. -> { ok, script, table, warnings, notes, error, exit, session } */
export function buildReport(def, env) {
  const script = scriptLines(def, env.project).join('\n') + '\n', p = problem(def, env.project);
  if (p) return { ok: false, script, error: p, problem: p };
  const session = createSession({ ...env, spendUserFields: !!def.userFields }), r = session.run(script), c = session.state.c07, doc = c && c.docs[c.cur];
  const bad = r.log.find(l => l.status === 'error' || l.status === 'refused');
  if (bad || !doc) return { ok: false, script, error: bad ? bad.message : 'no document', exit: r.exit, log: r.log };
  const mk = r.log[r.log.length - 1];
  return { ok: true, script, exit: r.exit, doc, warnings: r.log.flatMap(l => l.warnings || []), notes: mk.notes || [], plan: (session.plan() || {}).kind || 'cpm', session };
}
