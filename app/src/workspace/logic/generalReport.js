// General Report (spend report) window, S-02: the controls become the script lines a script would use, ONE session runs them, and the table the
// maker stored as the current document comes back. The window never builds a table itself, so it cannot disagree with PROJSETSPENDREP* / PROJMAKESPENDREP*
// (cmdRegB.js, spendReport.js). Pure: no React, no DOM.
import { createSession } from './cmdSession.js';
import { structureList } from './structures.js';
import { COMMON_FIELDS, PERIODS } from './spendReport.js';
import { registry } from './cmdRegistry.js';
import { ROLES } from '../registry.js';

export { COMMON_FIELDS, PERIODS };
/** the row sets a maker bound in the engine builds: a structure (WBS maker for a WBS / RBS, OBS maker for an OBS), phases, operations, resources */
export const KINDS = ['struct', 'phase', 'oper', 'res'];
/** Spider options the engine keeps and warns about, shown off with the reason (the mock: "Kept, not applied yet") */
export const KEPT = ['FROMTO', 'ACTUAL', 'USERFIELDS'];
// ASSUMED: setting up a report writes the session's report parameters, so it takes the role of the other write commands (planner); the mock marks it as an owner decision
export const MIN_ROLE = 'planner';

export const defaults = () => ({ kind: 'struct', structure: 'struct_main', codes: '', unit: 'WEEK', cumulative: false, mats: 'none', costs: 'none', common: ['CostTotal', 'WorkLoadSum'], resField: '', delBlankRow: true, delBlankCol: true });
export const canBuild = (role) => ROLES.indexOf(role) >= ROLES.indexOf(MIN_ROLE);
const yn = (v) => (v ? 'Y' : 'N');
const list = (s) => String(s || '').split(/[\s,;]+/).filter(Boolean);

/** the structures a report can follow: [{ code, label, type }] */
export const structuresOf = (project) => structureList(project).map(s => ({ code: s.code, type: s.type, label: s.name + ' (' + s.type + ')' }));
/** the maker commands that exist but have no script binding, from the live registry: the window shows them disabled */
export const unboundMakers = () => registry().filter(e => /^PROJMAKESPENDREP/.test(e.name) && e.status === 'unsupported').map(e => e.name);

/** what is missing before a report can be built: '' when nothing, else a key of the window's messages */
export function problem(def) {
  const cols = (def.mats !== 'none' && def.mats.length) + (def.costs !== 'none' && def.costs.length) + def.common.length + (def.resField ? 1 : 0);
  if (!cols) return 'columns';
  if (def.kind !== 'struct' && !list(def.codes).length) return 'codes';
  return '';
}

const pick = (all, one, v) => (v === 'all' ? [all + ' ();'] : Array.isArray(v) && v.length ? [one + ' (' + v.join(', ') + ');'] : []);
/** the lines of the script the window runs, in the order a script would use them */
export function scriptLines(def, project) {
  const L = ['PROJSETSPENDREPRESET ();',
    'PROJSETSPENDREP (PERIOD : ' + def.unit + ', CUMULATIVE : ' + yn(def.cumulative) + ', DELBLANKROW : ' + yn(def.delBlankRow) + ', DELBLANKCOL : ' + yn(def.delBlankCol) + ');',
    ...pick('PROJSETSPENDREPMATALL', 'PROJSETSPENDREPMAT', def.mats), ...pick('PROJSETSPENDREPCOSTALL', 'PROJSETSPENDREPCOST', def.costs)];
  if (def.common.length) L.push('PROJSETSPENDREPCOMMON (' + COMMON_FIELDS.filter(f => def.common.includes(f)).join(', ') + ');');
  if (def.resField) L.push('PROJSETSPENDREPRESALL (' + def.resField + ');');
  const codes = list(def.codes), s = project ? structureList(project).find(x => x.code === def.structure) : null;
  L.push(def.kind === 'phase' ? 'PROJMAKESPENDREPPHASE (' + [...codes, def.structure].join(', ') + ');'
    : def.kind === 'oper' ? 'PROJMAKESPENDREPOPER (' + codes.join(', ') + ');'
    : def.kind === 'res' ? 'PROJMAKESPENDREPRES (' + codes.join(', ') + ');'
    : (s && s.type === 'OBS' ? 'PROJMAKESPENDREPOBS (' : 'PROJMAKESPENDREPWBS (') + def.structure + ');');
  return L;
}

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
  const script = scriptLines(def, env.project).join('\n') + '\n', p = problem(def);
  if (p) return { ok: false, script, error: p, problem: p };
  const session = createSession(env), r = session.run(script), c = session.state.c07, doc = c && c.docs[c.cur];
  const bad = r.log.find(l => l.status === 'error' || l.status === 'refused');
  if (bad || !doc) return { ok: false, script, error: bad ? bad.message : 'no document', exit: r.exit, log: r.log };
  const mk = r.log[r.log.length - 1];
  return { ok: true, script, exit: r.exit, doc, warnings: r.log.flatMap(l => l.warnings || []), notes: mk.notes || [], plan: (session.plan() || {}).kind || 'cpm', session };
}
