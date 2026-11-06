// P6BP W3 resource assignments. One row per assignment on a.asg[]; a.req stays the engine's summed view, derived here.
// a.primary is the resource id (the same field General reads). Pure: every edit returns a new project.

const TYPE_LABEL = { RT_Labor: 'Labor', RT_Equip: 'Nonlabor', RT_Nonlabor: 'Nonlabor', RT_Mat: 'Material' };
const num = (v) => { const n = +v; return Number.isFinite(n) ? n : 0; };

/** Engine demand from assignment rows. Same rounding the XER import used when it summed target_qty_per_hr into a.req. */
export function deriveDemand(asg) {
  const req = {}, reqRaw = {};
  let frac = 0;
  for (const g of asg || []) {
    if (!g.rsrc) continue;
    const u = num(g.unitsPerDay);
    if (!(u > 0)) continue;
    req[g.rsrc] = (req[g.rsrc] || 0) + u;
  }
  for (const k of Object.keys(req)) {
    const raw = +req[k].toFixed(6), u = Math.max(1, Math.round(raw));
    if (Math.abs(raw - u) > 1e-6) { reqRaw[k] = raw; frac++; }
    req[k] = u;
  }
  const actQty = {};
  for (const g of asg || []) {
    if (!g.rsrc || !(num(g.actual) > 0)) continue;
    actQty[g.rsrc] = +((actQty[g.rsrc] || 0) + num(g.actual)).toFixed(6);
  }
  return { req, reqRaw: Object.keys(reqRaw).length ? reqRaw : null, actQty: Object.keys(actQty).length ? actQty : null, frac };
}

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

export function assignResource(project, actId, rsrcId) {
  if (!(project.resources || []).some(r => r.id === rsrcId)) return { error: 'no resource ' + rsrcId };
  return replaceAct(project, actId, a => applyDemand({ ...a, asg: [...ensureAsg(a), blank(rsrcId, '', 1)] }));
}
export function addRole(project, actId, roleId) {
  return replaceAct(project, actId, a => applyDemand({ ...a, asg: [...ensureAsg(a), blank('', roleId || '', 0)] }));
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
/** Fill the resource on a role row. The resource must carry that role. Units become 1 when the row had none. */
export function assignByRole(project, actId, index, rsrcId) {
  const res = (project.resources || []).find(r => r.id === rsrcId);
  return replaceAct(project, actId, a => {
    const asg = ensureAsg(a), row = asg[index];
    if (!row) return { error: 'no assignment' };
    if (!row.role) return { error: 'this row has no role' };
    if (!res || String(res.role || '') !== String(row.role)) return { error: 'that resource does not hold this role' };
    asg[index] = { ...row, rsrc: rsrcId, unitsPerDay: num(row.unitsPerDay) > 0 ? row.unitsPerDay : 1 };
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
const NUM_FIELDS = ['unitsPerDay', 'lag', 'budgeted', 'actual', 'remaining', 'start', 'finish'];
export function setAssignment(project, actId, index, patch) {
  return replaceAct(project, actId, a => {
    const asg = ensureAsg(a);
    if (!asg[index]) return { error: 'no assignment' };
    const row = { ...asg[index] };
    for (const [k, v] of Object.entries(patch || {})) {
      if (k === 'role') { row.role = v == null ? '' : String(v); continue; }
      if (!NUM_FIELDS.includes(k)) continue;
      if (v === '' || v == null) { row[k] = k === 'unitsPerDay' || k === 'lag' || k === 'actual' ? 0 : null; continue; }
      const n = +v;
      if (!Number.isFinite(n)) return { error: k + ' must be a number' };
      row[k] = k === 'lag' || k === 'start' || k === 'finish' ? Math.round(n) : n;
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
      type: res ? (typeLabel(res.type) || 'Labor') : '',
      primary: !!(g.rsrc && a.primary === g.rsrc),
      unitsPerDay: num(g.unitsPerDay), lag: g.lag || 0,
      start: g.start != null ? g.start : es + (g.lag || 0),
      finish: g.finish != null ? g.finish : ef + (g.lag || 0),
      budgeted, actual, remaining,
    };
  });
}
