// P6BP W3 resource assignments. One row per assignment on a.asg[]; a.req stays the engine's summed view, derived here.
import { deriveDemand } from '../../io/assignments.ts';
import { defaultUnits } from '../../analysis/alice/assignDefault.ts';
import { amountVars, evalAmount } from '../../analysis/alice/formula.ts';

export interface AssignmentEntry {
  rsrc: string;
  role: string;
  unitsPerDay: number;
  rate0?: number;
  lag: number;
  start: number | null;
  finish: number | null;
  budgeted: number | null;
  actual: number;
  remaining: number | null;
  rateSource?: string;
  overtimeFactor?: number;
  overrideRate?: number | null;
  curve?: string;
  formula?: string;
  formulaError?: string;
  [key: string]: any;
}

export interface AssignmentRow {
  i: number;
  rsrc: string;
  role: string;
  rsrcName: string;
  rsrcId: string;
  type: string;
  primary: boolean;
  unitsPerDay: number;
  formulaError: string;
  lag: number;
  start: number;
  finish: number;
  budgeted: number;
  actual: number;
  remaining: number;
  rateSource: string;
  overtimeFactor: number;
  curve: string;
}

export interface RoleFilterState {
  scope: string;
  filter: string;
}

const TYPE_LABEL: Record<string, string> = { RT_Labor: 'Labor', RT_Equip: 'Nonlabor', RT_Nonlabor: 'Nonlabor', RT_Mat: 'Material' };
const num = (v: unknown): number => { const n = +(v as number); return Number.isFinite(n) ? n : 0; };
export { deriveDemand };

export function ensureAsg(a: Record<string, any>): AssignmentEntry[] {
  if (Array.isArray(a.asg)) return a.asg.map((g: any) => ({ ...g }));
  const raw = a.reqRaw || {}, qty = a.actQty || {};
  return Object.entries(a.req || {}).filter(([, u]) => num(u) > 0).map(([rsrc, u]) => ({
    rsrc, role: '', unitsPerDay: raw[rsrc] > 0 ? raw[rsrc] : num(u), rate0: raw[rsrc] > 0 ? raw[rsrc] : num(u),
    lag: 0, start: null, finish: null, budgeted: null, actual: num(qty[rsrc]), remaining: null,
  }));
}

export function applyDemand(a: Record<string, any>): Record<string, any> {
  const d = deriveDemand(a.asg || []);
  const next: Record<string, any> = { ...a, req: d.req };
  if (d.reqRaw) next.reqRaw = d.reqRaw; else delete next.reqRaw;
  if (d.actQty) next.actQty = d.actQty; else delete next.actQty;
  return next;
}

export function shadowAsg(project: Record<string, any>): Record<string, any> {
  return { ...project, activities: (project.activities || []).map((a: any) => applyDemand({ ...a, asg: ensureAsg(a) })) };
}

function replaceAct(project: Record<string, any>, id: string, fn: (a: Record<string, any>) => any): { project?: Record<string, any>; error?: string } {
  const a = (project.activities || []).find((x: any) => x.id === id);
  if (!a) return { error: 'no activity ' + id };
  const next = fn(a);
  if (next && next.error) return next;
  return { project: { ...project, activities: project.activities.map((x: any) => (x.id === id ? next : x)) } };
}
const blank = (rsrc: string, role: string, units: number): AssignmentEntry => ({ rsrc, role: role || '', unitsPerDay: units, lag: 0, start: null, finish: null, budgeted: null, actual: 0, remaining: null });
export const ROLE_RATE = 8;

export function assignResource(project: Record<string, any>, actId: string, rsrcId: string, units?: number | string | null) {
  const res = (project.resources || []).find((r: any) => r.id === rsrcId);
  if (!res) return { error: 'no resource ' + rsrcId };
  const u = units == null || units === '' ? (defaultUnits(res) ?? 1) : +units;
  if (!Number.isFinite(u) || u < 0) return { error: 'units' };
  return replaceAct(project, actId, a => applyDemand({ ...a, asg: [...ensureAsg(a), blank(rsrcId, '', u)] }));
}
export function addRole(project: Record<string, any>, actId: string, roleId: string) {
  return replaceAct(project, actId, a => {
    const units = ROLE_RATE * (a.dur || 0);
    return applyDemand({
      ...a,
      asg: [...ensureAsg(a), { rsrc: '', role: roleId || '', unitsPerDay: ROLE_RATE, lag: 0, start: null, finish: null, budgeted: units, actual: 0, remaining: units }],
    });
  });
}
export function removeAssignment(project: Record<string, any>, actId: string, index: number) {
  return replaceAct(project, actId, a => {
    const asg = ensureAsg(a);
    if (index < 0 || index >= asg.length) return { error: 'no assignment' };
    asg.splice(index, 1);
    const next = applyDemand({ ...a, asg });
    if (next.primary && !asg.some(g => g.rsrc === next.primary)) delete next.primary;
    return next;
  });
}
export function replaceResource(project: Record<string, any>, actId: string, index: number, rsrcId: string) {
  if (!(project.resources || []).some((r: any) => r.id === rsrcId)) return { error: 'no resource ' + rsrcId };
  return replaceAct(project, actId, a => {
    const asg = ensureAsg(a);
    if (!asg[index]) return { error: 'no assignment' };
    asg[index] = { ...asg[index], rsrc: rsrcId };
    return applyDemand({ ...a, asg });
  });
}
export function assignByRole(project: Record<string, any>, actId: string, index: number, rsrcId: string) {
  const res = (project.resources || []).find((r: any) => r.id === rsrcId);
  return replaceAct(project, actId, a => {
    const asg = ensureAsg(a), row = asg[index];
    if (!row) return { error: 'no assignment' };
    if (!row.role) return { error: 'this row has no role' };
    if (!res || String(res.role || '') !== String(row.role)) return { error: 'that resource does not hold this role' };
    asg[index] = { ...row, rsrc: rsrcId };
    return applyDemand({ ...a, asg });
  });
}
export function setPrimary(project: Record<string, any>, actId: string, rsrcId: string, on: boolean) {
  return replaceAct(project, actId, a => {
    const next: Record<string, any> = { ...a, asg: ensureAsg(a) };
    if (on) next.primary = rsrcId;
    else if (next.primary === rsrcId) delete next.primary;
    return next;
  });
}
const NUM_FIELDS = ['unitsPerDay', 'lag', 'budgeted', 'actual', 'remaining', 'start', 'finish', 'overtimeFactor', 'overrideRate'];
function amountContext(a: Record<string, any>, asg: AssignmentEntry[], index: number) {
  const resources: Record<string, number> = {};
  asg.forEach((g, i) => { if (i !== index && g.rsrc && +g.unitsPerDay > 0) resources[g.rsrc] = +g.unitsPerDay; });
  let num_crews = 0;
  if (a.primary && resources[a.primary] != null) num_crews = resources[a.primary];
  else { const vals = Object.values(resources); num_crews = vals.length === 1 ? vals[0] : vals.reduce((s, n) => s + n, 0); }
  return amountVars({ num_crews, resources });
}
export function setAssignment(project: Record<string, any>, actId: string, index: number, patch?: Record<string, any>) {
  return replaceAct(project, actId, a => {
    const asg = ensureAsg(a);
    if (!asg[index]) return { error: 'no assignment' };
    const row: AssignmentEntry = { ...asg[index] };
    for (const [k, v] of Object.entries(patch || {})) {
      if (k === 'role') { row.role = v == null ? '' : String(v); continue; }
      if (k === 'rateSource') { row.rateSource = ['resource', 'role', 'override'].includes(v) ? v : 'resource'; continue; }
      if (k === 'curve') { row.curve = v == null ? '' : String(v); continue; }
      if (k === 'unitsPerDay' && typeof v === 'string' && /[A-Za-z_]/.test(v)) {
        const got = evalAmount(v, amountContext(a, asg, index));
        row.formula = v.trim();
        if (!got.ok) row.formulaError = '#VALUE';
        else { row.unitsPerDay = got.value; delete row.formulaError; }
        continue;
      }
      if (k === 'unitsPerDay' && (v === '' || v == null)) {
        const res = (project.resources || []).find((r: any) => r.id === row.rsrc);
        const d = defaultUnits(res);
        row.unitsPerDay = d == null ? 0 : d;
        delete row.formula; delete row.formulaError;
        continue;
      }
      if (!NUM_FIELDS.includes(k)) continue;
      if (v === '' || v == null) { row[k] = k === 'lag' || k === 'actual' ? 0 : null; continue; }
      const n = +v;
      if (!Number.isFinite(n)) return { error: k + ' must be a number' };
      row[k] = k === 'lag' || k === 'start' || k === 'finish' ? Math.round(n) : n;
      const dur = Math.max(0, Number(a.dur) || 0);
      if (k === 'unitsPerDay') {
        delete row.formula; delete row.formulaError;
        const b = Math.round(n * dur * 100) / 100;
        row.budgeted = b;
        row.remaining = a.status === 'Complete' ? 0 : Math.max(0, Math.round((b - (Number(row.actual) || 0)) * 100) / 100);
      } else if (k === 'budgeted') {
        if (dur > 0) {
          row.unitsPerDay = Math.round((n / dur) * 1000) / 1000;
          delete row.formula; delete row.formulaError;
        }
        row.remaining = a.status === 'Complete' ? 0 : Math.max(0, Math.round((n - (Number(row.actual) || 0)) * 100) / 100);
      } else if (k === 'actual') {
        const b = row.budgeted != null ? Number(row.budgeted) : Math.round((Number(row.unitsPerDay) || 0) * dur * 100) / 100;
        row.remaining = a.status === 'Complete' ? 0 : Math.max(0, Math.round((b - n) * 100) / 100);
      }
    }
    asg[index] = row;
    return applyDemand({ ...a, asg });
  });
}

export function typeLabel(type?: string): string { return (type && TYPE_LABEL[type]) || ''; }
export function roleName(project: Record<string, any>, id?: string): string {
  if (!id) return '';
  const r = (project.roles || []).find((x: any) => String(x.id) === String(id));
  return r ? (r.name || r.code || r.id) : String(id);
}
export function resourceChoices(project: Record<string, any>, { display = 'all', q = '' } = {}) {
  const query = String(q || '').trim().toLowerCase();
  const want = display === 'labor' ? 'Labor' : display === 'nonlabor' ? 'Nonlabor' : display === 'material' ? 'Material' : '';
  return (project.resources || []).filter((r: any) => {
    const label = typeLabel(r.type) || 'Labor';
    if (want && label !== want) return false;
    if (!query) return true;
    return String(r.id).toLowerCase().includes(query) || String(r.name || '').toLowerCase().includes(query);
  }).map((r: any) => ({ id: r.id, name: r.name || r.id, type: typeLabel(r.type) || 'Labor', role: r.role || '' }));
}
export function resourcesForRole(project: Record<string, any>, roleId?: string) {
  return (project.resources || []).filter((r: any) => String(r.role || '') === String(roleId || '')).map((r: any) => ({ id: r.id, name: r.name || r.id }));
}

export const ROLE_SCOPES: string[] = ['all', 'current'];
export const BY_ROLE_FILTERS: string[] = ['all_required', 'staffed', 'unstaffed', 'unstaffed_prof'];
export const BY_ROLE_DEFAULT: RoleFilterState = { scope: 'current', filter: 'all_required' };

export function rolesForAssign(project: Record<string, any>, { scope = 'current', q = '' } = {}) {
  const used = new Set<string>();
  for (const r of project.resources || []) if (r.role) used.add(String(r.role));
  for (const a of project.activities || []) for (const g of a.asg || []) if (g.role) used.add(String(g.role));
  const query = String(q || '').trim().toLowerCase();
  return (project.roles || []).filter((r: any) => {
    if (scope === 'current' && !used.has(String(r.id))) return false;
    if (!query) return true;
    return (String(r.code || '') + ' ' + String(r.name || '') + ' ' + String(r.id)).toLowerCase().includes(query);
  }).map((r: any) => ({ id: String(r.id), code: r.code || String(r.id), name: r.name || r.code || String(r.id) }));
}

export function byRoleGroup(project: Record<string, any>, roleId: string, { scope = 'current', filter = 'all_required' } = {}) {
  const resources = resourcesForRole(project, roleId).filter(() => scope === 'all' || scope === 'current');
  const staffed = resources.length > 0;
  if (filter === 'staffed') return { show: staffed, resources: staffed ? resources : [] };
  if (filter === 'unstaffed') return { show: !staffed, resources: [] };
  if (filter === 'unstaffed_prof') return { show: false, resources: [] };
  return { show: true, resources };
}

export function assignmentRows(project: Record<string, any>, a: Record<string, any> | null | undefined, cpm?: Record<string, any> | null): AssignmentRow[] {
  if (!a) return [];
  const es = cpm && cpm.ES && cpm.ES[a.id] != null ? cpm.ES[a.id] : 0;
  const ef = cpm && cpm.EF && cpm.EF[a.id] != null ? cpm.EF[a.id] : es + (a.dur || 0);
  return ensureAsg(a).map((g, i) => {
    const res = g.rsrc ? (project.resources || []).find((r: any) => r.id === g.rsrc) : null;
    const budgeted = g.budgeted != null ? g.budgeted : num(g.unitsPerDay) * (a.dur || 0);
    const actual = num(g.actual);
    const remaining = g.remaining != null ? g.remaining : (a.status === 'Complete' ? 0 : budgeted - actual);
    return {
      i, rsrc: g.rsrc || '', role: g.role || '',
      rsrcName: res ? (res.id + ' ' + (res.name || '')).trim() : roleName(project, g.role),
      rsrcId: g.rsrc || '',
      type: res ? (typeLabel(res.type) || 'Labor') : (g.role ? 'Labor' : ''),
      primary: !!(g.rsrc && a.primary === g.rsrc),
      unitsPerDay: num(g.unitsPerDay), formulaError: g.formulaError || '', lag: g.lag || 0,
      start: g.start != null ? g.start : es + (g.lag || 0),
      finish: g.finish != null ? g.finish : ef + (g.lag || 0),
      budgeted, actual, remaining,
      rateSource: g.rateSource || 'resource',
      overtimeFactor: g.overtimeFactor != null ? num(g.overtimeFactor) : 1,
      curve: g.curve || '',
    };
  });
}
