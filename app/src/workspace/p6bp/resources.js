// P6BP W3 resource assignments. One row per assignment on a.asg[]; a.req stays the engine's summed view, derived here.
// a.primary is the resource id (the same field General reads). Pure: every edit returns a new project.

import { deriveDemand } from '../../io/assignments.ts';
import { defaultUnits } from '../../analysis/alice/assignDefault.ts';
import { amountVars, evalAmount } from '../../analysis/alice/formula.ts';

const TYPE_LABEL = { RT_Labor: 'Labor', RT_Equip: 'Nonlabor', RT_Nonlabor: 'Nonlabor', RT_Mat: 'Material' };
const num = (v) => { const n = +v; return Number.isFinite(n) ? n : 0; };
export { deriveDemand };

/** Rows for an activity that has only a.req (built-in projects, edits made before assignments existed). */
export function ensureAsg(a) {
  if (Array.isArray(a.asg)) return a.asg.map(g => ({ ...g }));
  const raw = a.reqRaw || {}, qty = a.actQty || {};
  return Object.entries(a.req || {}).filter(([, u]) => num(u) > 0).map(([rsrc, u]) => ({
    rsrc, role: '', unitsPerDay: raw[rsrc] > 0 ? raw[rsrc] : num(u), rate0: raw[rsrc] > 0 ? raw[rsrc] : num(u),
    lag: 0, start: null, finish: null, budgeted: null, actual: num(qty[rsrc]), remaining: null,
  }));
}

export function applyDemand(a) {
  const d = deriveDemand(a.asg || []);
  const next = { ...a, req: d.req };
  if (d.reqRaw) next.reqRaw = d.reqRaw; else delete next.reqRaw;
  if (d.actQty) next.actQty = d.actQty; else delete next.actQty;
  return next;
}

/** Copy with an asg shadow. a.req is unchanged when the shadow was derived from it. */
export function shadowAsg(project) {
  return { ...project, activities: (project.activities || []).map(a => applyDemand({ ...a, asg: ensureAsg(a) })) };
}

function replaceAct(project, id, fn) {
  const a = (project.activities || []).find(x => x.id === id);
  if (!a) return { error: 'no activity ' + id };
  const next = fn(a);
  if (next && next.error) return next;
  return { project: { ...project, activities: project.activities.map(x => (x.id === id ? next : x)) } };
}
const blank = (rsrc, role, units) => ({ rsrc, role: role || '', unitsPerDay: units, lag: 0, start: null, finish: null, budgeted: null, actual: 0, remaining: null });
// P6 Add Role: 8 per day, lag 0, dates left empty so the grid shows the activity dates.
// shortcut: budgeted units are 8 x the activity duration; upgrade when a role has its own rate.
export const ROLE_RATE = 8;

// ASSUMED: an assign with no amount uses def_qty_per_hr when the resource has one, otherwise 1 (today's button).
export function assignResource(project, actId, rsrcId, units) {
  const res = (project.resources || []).find(r => r.id === rsrcId);
  if (!res) return { error: 'no resource ' + rsrcId };
  const u = units == null || units === '' ? (defaultUnits(res) ?? 1) : +units;
  if (!Number.isFinite(u) || u < 0) return { error: 'units' };
  return replaceAct(project, actId, a => applyDemand({ ...a, asg: [...ensureAsg(a), blank(rsrcId, '', u)] }));
}
export function addRole(project, actId, roleId) {
  return replaceAct(project, actId, a => {
    const units = ROLE_RATE * (a.dur || 0);
    return applyDemand({
      ...a,
      asg: [...ensureAsg(a), { rsrc: '', role: roleId || '', unitsPerDay: ROLE_RATE, lag: 0, start: null, finish: null, budgeted: units, actual: 0, remaining: units }],
    });
  });
}
export function removeAssignment(project, actId, index) {
  return replaceAct(project, actId, a => {
    const asg = ensureAsg(a);
    if (index < 0 || index >= asg.length) return { error: 'no assignment' };
    asg.splice(index, 1);
    const next = applyDemand({ ...a, asg });
    if (next.primary && !asg.some(g => g.rsrc === next.primary)) delete next.primary;
    return next;
  });
}
export function replaceResource(project, actId, index, rsrcId) {
  if (!(project.resources || []).some(r => r.id === rsrcId)) return { error: 'no resource ' + rsrcId };
  return replaceAct(project, actId, a => {
    const asg = ensureAsg(a);
    if (!asg[index]) return { error: 'no assignment' };
    asg[index] = { ...asg[index], rsrc: rsrcId };
    return applyDemand({ ...a, asg });
  });
}
/** Fill the resource on a role row. The resource must carry that role. Role, units and budgeted stay as they are. */
export function assignByRole(project, actId, index, rsrcId) {
  const res = (project.resources || []).find(r => r.id === rsrcId);
  return replaceAct(project, actId, a => {
    const asg = ensureAsg(a), row = asg[index];
    if (!row) return { error: 'no assignment' };
    if (!row.role) return { error: 'this row has no role' };
    if (!res || String(res.role || '') !== String(row.role)) return { error: 'that resource does not hold this role' };
    asg[index] = { ...row, rsrc: rsrcId };
    return applyDemand({ ...a, asg });
  });
}
export function setPrimary(project, actId, rsrcId, on) {
  return replaceAct(project, actId, a => {
    const next = { ...a, asg: ensureAsg(a) };
    if (on) next.primary = rsrcId;
    else if (next.primary === rsrcId) delete next.primary;
    return next;
  });
}
const NUM_FIELDS = ['unitsPerDay', 'lag', 'budgeted', 'actual', 'remaining', 'start', 'finish', 'overtimeFactor', 'overrideRate'];
// ASSUMED: on a plain assignment, num_crews is the primary resource's units when that row is a different
// assignment, otherwise the sum of the other rows. res.<id> is each other row's units per day. The row
// being edited is left out so a formula does not depend on itself. A bad formula keeps the previous amount.
function amountContext(a, asg, index) {
  const resources = {};
  asg.forEach((g, i) => { if (i !== index && g.rsrc && +g.unitsPerDay > 0) resources[g.rsrc] = +g.unitsPerDay; });
  let num_crews = 0;
  if (a.primary && resources[a.primary] != null) num_crews = resources[a.primary];
  else { const vals = Object.values(resources); num_crews = vals.length === 1 ? vals[0] : vals.reduce((s, n) => s + n, 0); }
  return amountVars({ num_crews, resources });
}
export function setAssignment(project, actId, index, patch) {
  return replaceAct(project, actId, a => {
    const asg = ensureAsg(a);
    if (!asg[index]) return { error: 'no assignment' };
    const row = { ...asg[index] };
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
        const res = (project.resources || []).find(r => r.id === row.rsrc);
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

export function typeLabel(type) { return TYPE_LABEL[type] || ''; }
export function roleName(project, id) {
  if (!id) return '';
  const r = (project.roles || []).find(x => String(x.id) === String(id));
  return r ? (r.name || r.code || r.id) : String(id);
}
export function resourceChoices(project, { display = 'all', q = '' } = {}) {
  const query = String(q || '').trim().toLowerCase();
  const want = display === 'labor' ? 'Labor' : display === 'nonlabor' ? 'Nonlabor' : display === 'material' ? 'Material' : '';
  return (project.resources || []).filter(r => {
    const label = typeLabel(r.type) || 'Labor';
    if (want && label !== want) return false;
    if (!query) return true;
    return String(r.id).toLowerCase().includes(query) || String(r.name || '').toLowerCase().includes(query);
  }).map(r => ({ id: r.id, name: r.name || r.id, type: typeLabel(r.type) || 'Labor', role: r.role || '' }));
}
export function resourcesForRole(project, roleId) {
  return (project.resources || []).filter(r => String(r.role || '') === String(roleId || '')).map(r => ({ id: r.id, name: r.name || r.id }));
}

export const ROLE_SCOPES = ['all', 'current'];
export const BY_ROLE_FILTERS = ['all_required', 'staffed', 'unstaffed', 'unstaffed_prof'];
export const BY_ROLE_DEFAULT = { scope: 'current', filter: 'all_required' };

/** Roles for Assign Roles. Current = a resource or an assignment already names the role. */
export function rolesForAssign(project, { scope = 'current', q = '' } = {}) {
  const used = new Set();
  for (const r of project.resources || []) if (r.role) used.add(String(r.role));
  for (const a of project.activities || []) for (const g of a.asg || []) if (g.role) used.add(String(g.role));
  const query = String(q || '').trim().toLowerCase();
  return (project.roles || []).filter(r => {
    if (scope === 'current' && !used.has(String(r.id))) return false;
    if (!query) return true;
    return (String(r.code || '') + ' ' + String(r.name || '') + ' ' + String(r.id)).toLowerCase().includes(query);
  }).map(r => ({ id: String(r.id), code: r.code || String(r.id), name: r.name || r.code || String(r.id) }));
}

/** Resources under "Role: …". One resource dictionary, so All and Current Project's Resources match. shortcut: no proficiency is stored, so unstaffed_prof lists nothing. */
export function byRoleGroup(project, roleId, { scope = 'current', filter = 'all_required' } = {}) {
  const resources = resourcesForRole(project, roleId).filter(() => scope === 'all' || scope === 'current');
  const staffed = resources.length > 0;
  if (filter === 'staffed') return { show: staffed, resources: staffed ? resources : [] };
  if (filter === 'unstaffed') return { show: !staffed, resources: [] };
  if (filter === 'unstaffed_prof') return { show: false, resources: [] };
  return { show: true, resources };
}

/** Grid rows. Budgeted defaults to units/time x duration; remaining defaults to budgeted - actual (0 when finished). */
export function assignmentRows(project, a, cpm) {
  if (!a) return [];
  const es = cpm && cpm.ES && cpm.ES[a.id] != null ? cpm.ES[a.id] : 0;
  const ef = cpm && cpm.EF && cpm.EF[a.id] != null ? cpm.EF[a.id] : es + (a.dur || 0);
  return ensureAsg(a).map((g, i) => {
    const res = g.rsrc ? (project.resources || []).find(r => r.id === g.rsrc) : null;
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
