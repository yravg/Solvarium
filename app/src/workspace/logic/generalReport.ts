// General Report (spend report) window, S-02: the controls become the script lines a script would use, ONE session runs them, and the table the
// maker stored as the current document comes back. The window never builds a table itself, so it cannot disagree with PROJSETSPENDREP* / PROJMAKESPENDREP*
// (cmdRegB.js, spendReport.js). Pure: no React, no DOM.
import { createSession } from './cmdSession.js';
import { structureList } from './structures.ts';
import { COMMON_FIELDS, PERIODS } from './spendReport.ts';
import { registry } from './cmdRegistry.js';
import { periodGrid } from './reportGrid.ts';
import { ROLES } from '../registry.js';

export { COMMON_FIELDS, PERIODS };

export type GeneralReportKind = 'struct' | 'phase' | 'dept' | 'oper' | 'proj' | 'mat' | 'res';

export interface GeneralReportDef {
  kind: GeneralReportKind | string;
  structure: string;
  codes: string;
  unit: string;
  cumulative: boolean;
  mats: 'none' | 'all' | string[];
  costs: 'none' | 'all' | string[];
  common: string[];
  resField: string;
  delBlankRow: boolean;
  delBlankCol: boolean;
  plan: boolean;
  actual: boolean;
  range: boolean;
  from: string;
  to: string;
  userFields: boolean;
}

export interface HeaderGroup {
  group: string;
  fields: string[];
}

/** the row sets a maker bound in the engine builds: a structure (WBS maker for a WBS / RBS, OBS maker for an OBS), phases, departments, operations, the open project, materials, resources */
export const KINDS: readonly GeneralReportKind[] = ['struct', 'phase', 'dept', 'oper', 'proj', 'mat', 'res'];
/** options the engine keeps and warns about, shown off with the reason (the mock: "Kept, not applied yet"). USERFIELDS left this list: it has a switch (def.userFields, off by default) */
export const KEPT: readonly string[] = [];
// ASSUMED: setting up a report writes the session's report parameters, so it takes the role of the other write commands (planner); the mock marks it as an owner decision
export const MIN_ROLE = 'planner';

export const defaults = (): GeneralReportDef => ({ kind: 'struct', structure: 'struct_main', codes: '', unit: 'WEEK', cumulative: false, mats: 'none', costs: 'none', common: ['CostTotal', 'WorkLoadSum'], resField: '', delBlankRow: true, delBlankCol: true, plan: true, actual: true, range: false, from: '', to: '', userFields: false });
export const canBuild = (role: string): boolean => ROLES.indexOf(role) >= ROLES.indexOf(MIN_ROLE);
const yn = (v: unknown): 'Y' | 'N' => (v ? 'Y' : 'N');
const list = (s: unknown): string[] => String(s || '').split(/[\s,;]+/).filter(Boolean);

/** the structures a report can follow: [{ code, label, type }] */
export const structuresOf = (project: any, kind: string): Array<{ code: string; type: string; label: string }> => structureList(project).filter((s: any) => kind !== 'dept' || s.type === 'OBS').map((s: any) => ({ code: s.code, type: s.type, label: s.name + ' (' + s.type + ')' }));
/** the maker commands that exist but have no script binding, from the live registry: the window shows them disabled */
export const unboundMakers = (): string[] => registry().filter((e: any) => /^PROJMAKESPENDREP/.test(e.name) && e.status === 'unsupported').map((e: any) => e.name);

/** what is missing before a report can be built: '' when nothing, else a key of the window's messages */
export function problem(def: GeneralReportDef, project?: any): string {
  const cols = (def.mats !== 'none' ? def.mats.length : 0) + (def.costs !== 'none' ? def.costs.length : 0) + def.common.length + (def.resField ? 1 : 0);
  if (!cols) return 'columns';
  if (def.kind !== 'struct' && !list(def.codes).length) return 'codes';
  if (def.kind === 'dept' && project && !structuresOf(project, 'dept').length) return 'obs';
  if (def.kind === 'mat' && def.mats === 'none') return 'mat_cols';
  if (def.range && ((!def.from && !def.to) || (def.from && def.to && def.from > def.to))) return 'range';
  if (!def.plan && !def.actual) return 'plan_actual';
  return '';
}

const pick = (all: string, one: string, v: 'none' | 'all' | string[]): string[] => (v === 'all' ? [all + ' ();'] : Array.isArray(v) && v.length ? [one + ' (' + v.join(', ') + ');'] : []);
/** the lines of the script the window runs, in the order a script would use them */
export function scriptLines(def: GeneralReportDef, project?: any): string[] {
  // options at their default are left out, so a report that uses none of the new ones keeps the script it always had
  const o = ['PERIOD : ' + def.unit, ...(def.range ? ['FROMTO : Y', ...(def.from ? ['DATEFROM : ' + def.from] : []), ...(def.to ? ['DATETO : ' + def.to] : [])] : []), 'CUMULATIVE : ' + yn(def.cumulative),
    ...(def.actual ? [] : ['ACTUAL : N']), ...(def.plan ? [] : ['PLAN : N']), ...(def.userFields && ((project && project.ext && project.ext.F49 && project.ext.F49.fields) || []).some((f: any) => f.type === 'number') ? ['USERFIELDS : Y'] : []), 'DELBLANKROW : ' + yn(def.delBlankRow), 'DELBLANKCOL : ' + yn(def.delBlankCol)];
  const L = ['PROJSETSPENDREPRESET ();', 'PROJSETSPENDREP (' + o.join(', ') + ');',
    ...pick('PROJSETSPENDREPMATALL', 'PROJSETSPENDREPMAT', def.mats), ...pick('PROJSETSPENDREPCOSTALL', 'PROJSETSPENDREPCOST', def.costs)];
  if (def.common.length) L.push('PROJSETSPENDREPCOMMON (' + COMMON_FIELDS.filter((f: string) => def.common.includes(f)).join(', ') + ');');
  if (def.resField) L.push('PROJSETSPENDREPRESALL (' + def.resField + ');');
  const codes = list(def.codes), s = project ? structureList(project).find((x: any) => x.code === def.structure) : null;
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
export const periodLabel = (g: string): string => { const m = /^_(\d\d)_(\d\d)_(\d\d)$/.exec(g); return m ? m[2] + ' ' + (MON[+m[1] - 1] || m[1]) + ' ' + m[3] : g; };
/** how many periods a plan of `makespan` days from startIso spans, for the loading line; null when the plan length is not known */
export function periodCount(unit: string, startIso: string | null | undefined, makespan?: number | null): number | null {
  if (!((makespan ?? 0) > 0) || !startIso) return null;
  const end = new Date(Date.parse(startIso + 'T00:00:00Z') + (Math.ceil(makespan!) - 1) * 864e5).toISOString().slice(0, 10), g = (periodGrid as any)({ start: startIso, end, unit: String(unit).toLowerCase() });
  return g.ok ? g.periods.length : null;
}
/** the kind of each preview row: 'act' (an activity of the project), 'res' (a resource right under an activity that uses it), else 'node' (a group, project, material ...).
 *  ponytail: read from the codes, as the document keeps no row kinds; an activity id equal to a group code would read as an activity */
export function rowKinds(project: any, rows: unknown[][]): Array<'act' | 'res' | 'node'> {
  const acts = new Map<string, any>(project.activities.map((a: any) => [a.id, a]));
  let last: any = null;
  return rows.map((r) => {
    const code = String(r[0]), a = acts.get(code);
    if (a) { last = a; return 'act'; }
    if (last && (last.req || {})[code] > 0) return 'res';
    last = null; return 'node';
  });
}
/** the result document a report left in the F70 sheet (the first SPENDREP_ one), or null: a viewer can still open and export it */
export const savedReport = (docs: any[] | null | undefined): any => (docs || []).find((d: any) => /^SPENDREP_/.test(String(d && d.code || ''))) || null;

/** two-level header of the preview: columns named _MM_DD_YY_<field> are grouped by period (ASSUMED: any other name is its own group) */
export function headerGroups(cols: string[]): HeaderGroup[] {
  const out: HeaderGroup[] = [];
  for (const c of cols.slice(2)) {
    const m = /^(_\d\d_\d\d_\d\d)_(.+)$/.exec(c), g = m ? m[1] : '', f = m ? m[2] : c, last = out[out.length - 1];
    if (last && last.group === g && g) last.fields.push(f); else out.push({ group: g, fields: [f] });
  }
  return out;
}

/** build: validate, run the script in one session, read the current document. -> { ok, script, table, warnings, notes, error, exit, session } */
export function buildReport(def: GeneralReportDef, env: Record<string, any>): Record<string, any> {
  const script = scriptLines(def, env.project).join('\n') + '\n', p = problem(def, env.project);
  if (p) return { ok: false, script, error: p, problem: p };
  const session: any = createSession({ ...env, spendUserFields: !!def.userFields }), r: any = session.run(script), c: any = session.state.c07, doc = c && c.docs[c.cur];
  const bad = r.log.find((l: any) => l.status === 'error' || l.status === 'refused');
  if (bad || !doc) return { ok: false, script, error: bad ? bad.message : 'no document', exit: r.exit, log: r.log };
  const mk: any = r.log[r.log.length - 1];
  return { ok: true, script, exit: r.exit, doc, warnings: r.log.flatMap((l: any) => l.warnings || []), notes: mk.notes || [], plan: ((session.plan() as any) || {}).kind || 'cpm', session };
}
