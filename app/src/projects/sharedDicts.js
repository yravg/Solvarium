import { readDictionaries } from '../io/slvDictionaries.js';

export const SHARED_DICTS_SCHEMA = 3;

export const SHARED_DICT_KINDS = [
  { key: 'calendars', kind: 'calendar', label: 'Calendars' },
  { key: 'resources', kind: 'resource', label: 'Resources' },
  { key: 'roles', kind: 'role', label: 'Roles' },
  { key: 'resourceRates', kind: 'resource_rate', label: '5-Tier Rates' },
  { key: 'curves', kind: 'curve', label: 'Curves' },
  { key: 'costAccounts', kind: 'cost_account', label: 'Cost Accounts' },
  { key: 'stepTemplates', kind: 'step_template', label: 'Step Templates' },
  { key: 'codeTypes', kind: 'code_type', label: 'Codes' },
  { key: 'udfDefs', kind: 'udf_def', label: 'UDFs' },
];

const KIND_TO_KEY = Object.fromEntries(SHARED_DICT_KINDS.map((k) => [k.kind, k.key]));
const clone = (v) => JSON.parse(JSON.stringify(v == null ? null : v));

export function createEmptySharedDicts() {
  return {
    schema_version: SHARED_DICTS_SCHEMA,
    calendars: [],
    resources: [],
    roles: [],
    resourceRates: [],
    curves: [],
    costAccounts: [],
    stepTemplates: [],
    codeTypes: [],
    udfDefs: [],
    financialPeriods: [],
    usageIndex: {},
    backupSnapshot: null,
    updatedAt: null,
  };
}

export function normalizeSharedDicts(raw) {
  const base = createEmptySharedDicts();
  if (!raw || typeof raw !== 'object') return base;
  return {
    ...base,
    schema_version: SHARED_DICTS_SCHEMA,
    calendars: Array.isArray(raw.calendars) ? clone(raw.calendars) : [],
    resources: Array.isArray(raw.resources) ? clone(raw.resources) : [],
    roles: Array.isArray(raw.roles) ? clone(raw.roles) : [],
    resourceRates: Array.isArray(raw.resourceRates) ? clone(raw.resourceRates) : [],
    curves: Array.isArray(raw.curves) ? clone(raw.curves) : [],
    costAccounts: Array.isArray(raw.costAccounts || raw.cost_accounts) ? clone(raw.costAccounts || raw.cost_accounts) : [],
    stepTemplates: Array.isArray(raw.stepTemplates || raw.step_templates) ? clone(raw.stepTemplates || raw.step_templates) : [],
    codeTypes: Array.isArray(raw.codeTypes || raw.code_types) ? clone(raw.codeTypes || raw.code_types) : [],
    udfDefs: Array.isArray(raw.udfDefs || raw.udf_defs) ? clone(raw.udfDefs || raw.udf_defs) : [],
    financialPeriods: Array.isArray(raw.financialPeriods || raw.financial_periods) ? clone(raw.financialPeriods || raw.financial_periods) : [],
    usageIndex: raw.usageIndex && typeof raw.usageIndex === 'object' ? clone(raw.usageIndex) : (raw.usage_index ? clone(raw.usage_index) : {}),
    backupSnapshot: raw.backupSnapshot ? clone(raw.backupSnapshot) : null,
    updatedAt: raw.updatedAt || null,
  };
}

export function usageKey(kind, id) {
  return `${kind}:${id}`;
}

export function extractLocalDictionaries(project) {
  const p = project || {};
  const d = readDictionaries(p);
  const calendars = Array.isArray(p.calendars)
    ? p.calendars.map((c) => ({ id: String(c.id || c.code || c.name), name: String(c.name || c.id || 'Calendar'), hoursPerDay: Number(c.hoursPerDay || c.hours_per_day || 8) }))
    : (p.calendars && typeof p.calendars === 'object'
      ? Object.entries(p.calendars).map(([id, c]) => ({ id: String(id), name: String((c && c.name) || id), hoursPerDay: Number((c && (c.hoursPerDay || c.hours_per_day)) || 8) }))
      : []);
  const resources = (p.resources || []).map((r) => ({ id: String(r.id), name: String(r.name || r.id), cap: Number(r.cap || r.maxUnits || 1), rate: Number(r.rate || r.cost || 0) }));
  const roles = (d.roles || []).map((r) => ({ id: String(r.id), name: String(r.name || r.id), defaultRate: Number(r.defaultRate || 0) }));
  const resourceRates = [];
  for (const [resId, rows] of Object.entries(d.resourceRates || {})) {
    for (const row of (rows || [])) {
      resourceRates.push({ id: String(row.id || `${resId}@${row.effectiveDate}`), resourceId: String(resId), name: `${resId} (${row.effectiveDate || 'base'})`, effectiveDate: row.effectiveDate || '', pricePerUnit1: Number(row.pricePerUnit1 || 0) });
    }
  }
  const curves = Array.isArray(p.curves || (p.ext && p.ext.F210 && p.ext.F210.curves))
    ? (p.curves || p.ext.F210.curves).map((c) => ({ id: String(c.id || c.name), name: String(c.name || c.id) }))
    : [];
  const costAccounts = (d.costAccounts || []).map((a) => ({ id: String(a.id), code: String(a.code || a.id), name: String(a.name || a.code || a.id), parentId: a.parentId || null, budget: Number(a.budget || 0) }));
  const stepTemplates = (d.stepTemplates || []).map((t) => ({ id: String(t.id), name: String(t.name || t.id), steps: clone(t.steps || []) }));
  const codeTypes = Array.isArray(p.codeTypes || p.activityCodes)
    ? (p.codeTypes || p.activityCodes).map((c, i) => ({ id: String(c.id || `CODE-${i + 1}`), name: String(c.name || c.id || `Code ${i + 1}`) }))
    : [];
  const udfDefs = Array.isArray(p.udfDefs || p.userFields)
    ? (p.udfDefs || p.userFields).map((u, i) => ({ id: String(u.id || u.key || `UDF-${i + 1}`), name: String(u.name || u.label || u.id || `UDF ${i + 1}`) }))
    : [];
  return { calendars, resources, roles, resourceRates, curves, costAccounts, stepTemplates, codeTypes, udfDefs };
}

export function computeWhereUsed(shared, projectsList) {
  const idx = {};
  const bump = (kind, id, projectId, projectName, entityId) => {
    if (!id) return;
    const key = usageKey(kind, String(id));
    if (!idx[key]) idx[key] = [];
    let row = idx[key].find((u) => u.projectId === projectId);
    if (!row) {
      row = { projectId, projectName: projectName || projectId, entityCount: 0, entities: [] };
      idx[key].push(row);
    }
    row.entityCount += 1;
    if (entityId && row.entities.length < 12 && !row.entities.includes(String(entityId))) {
      row.entities.push(String(entityId));
    }
  };

  for (const entry of (projectsList || [])) {
    const project = entry && entry.project ? entry.project : entry;
    if (!project) continue;
    const pid = String(entry.id || project.id || project.code || project.name || 'active');
    const pname = String(entry.name || project.name || pid);
    const d = readDictionaries(project);
    for (const a of (project.activities || [])) {
      if (a.calendarId || a.cal) bump('calendar', a.calendarId || a.cal, pid, pname, a.id);
      if (a.costAccountId) bump('cost_account', a.costAccountId, pid, pname, a.id);
      if (a.req && typeof a.req === 'object') {
        for (const [rid, qty] of Object.entries(a.req)) {
          if (Number(qty) > 0) bump('resource', rid, pid, pname, a.id);
        }
      }
      for (const asgn of (a.assignments || [])) {
        if (asgn.resourceId || asgn.resource_id) bump('resource', asgn.resourceId || asgn.resource_id, pid, pname, a.id);
        if (asgn.roleId || asgn.role_id) bump('role', asgn.roleId || asgn.role_id, pid, pname, a.id);
        if (asgn.curveId || asgn.curve_id) bump('curve', asgn.curveId || asgn.curve_id, pid, pname, a.id);
      }
      for (const st of (a.steps || [])) {
        if (st.templateId) bump('step_template', st.templateId, pid, pname, a.id);
      }
      for (const exp of (a.expenses || [])) {
        if (exp.costAccountId) bump('cost_account', exp.costAccountId, pid, pname, a.id);
      }
      if (a.codes && typeof a.codes === 'object') {
        for (const cid of Object.keys(a.codes)) bump('code_type', cid, pid, pname, a.id);
      }
      if (a.udf && typeof a.udf === 'object') {
        for (const uid of Object.keys(a.udf)) bump('udf_def', uid, pid, pname, a.id);
      }
    }
    for (const exp of (d.expenses || [])) {
      if (exp.costAccountId) bump('cost_account', exp.costAccountId, pid, pname, exp.activityId || exp.id);
    }
    for (const r of (project.resources || [])) {
      if (r.roleId) bump('role', r.roleId, pid, pname, r.id);
    }
  }
  return idx;
}

export function withFreshUsage(shared, projectsList) {
  const norm = normalizeSharedDicts(shared);
  return { ...norm, usageIndex: computeWhereUsed(norm, projectsList) };
}

export function whereUsed(shared, kind, id, projectsList) {
  const idx = projectsList ? computeWhereUsed(shared, projectsList) : (normalizeSharedDicts(shared).usageIndex || {});
  return idx[usageKey(kind, id)] || [];
}

export function canDeleteSharedItem(shared, kind, id, projectsList) {
  const usages = whereUsed(shared, kind, id, projectsList);
  return { ok: usages.length === 0, usages };
}

export function upsertSharedItem(shared, kind, item) {
  const norm = normalizeSharedDicts(shared);
  const key = KIND_TO_KEY[kind];
  if (!key) return { ok: false, error: `Unknown dictionary kind: ${kind}`, shared: norm };
  const list = norm[key];
  const id = String((item && item.id) || `${kind.toUpperCase()}-${list.length + 1}`).trim();
  const clean = { ...clone(item || {}), id, name: String((item && item.name) || id).trim() };
  const i = list.findIndex((x) => String(x.id) === id);
  if (i >= 0) list[i] = clean;
  else list.push(clean);
  norm.updatedAt = new Date().toISOString();
  return { ok: true, shared: norm, item: clean };
}

export function deleteSharedItem(shared, kind, id, { replacementId = '', projectsList = null } = {}) {
  const norm = normalizeSharedDicts(shared);
  const key = KIND_TO_KEY[kind];
  if (!key) return { ok: false, error: `Unknown dictionary kind: ${kind}`, shared: norm, usages: [] };
  const guard = canDeleteSharedItem(norm, kind, id, projectsList);
  const rep = String(replacementId || '').trim();
  if (!guard.ok && !rep) {
    return {
      ok: false,
      error: `Cannot delete ${kind}:${id} — referenced by ${guard.usages.length} project(s). Select a replacement or detach first.`,
      shared: norm,
      usages: guard.usages,
    };
  }
  const before = norm[key].length;
  norm[key] = norm[key].filter((x) => String(x.id) !== String(id));
  const deleted = norm[key].length < before;
  const oldKey = usageKey(kind, id);
  const oldUsages = norm.usageIndex[oldKey] || guard.usages || [];
  delete norm.usageIndex[oldKey];
  if (rep && oldUsages.length) {
    const repKey = usageKey(kind, rep);
    const merged = [...(norm.usageIndex[repKey] || [])];
    for (const u of oldUsages) {
      const ex = merged.find((m) => m.projectId === u.projectId);
      if (ex) ex.entityCount += u.entityCount;
      else merged.push(clone(u));
    }
    norm.usageIndex[repKey] = merged;
  }
  norm.updatedAt = new Date().toISOString();
  return { ok: true, deleted, shared: norm, reassignedTo: rep || null, usages: oldUsages };
}

export function previewProjectMigration(shared, project) {
  const norm = normalizeSharedDicts(shared);
  const local = extractLocalDictionaries(project);
  const counts = {};
  let totalNew = 0;
  let totalExisting = 0;
  for (const { key } of SHARED_DICT_KINDS) {
    const existingIds = new Set((norm[key] || []).map((x) => String(x.id)));
    const items = local[key] || [];
    const added = items.filter((x) => !existingIds.has(String(x.id)));
    counts[key] = { newCount: added.length, existingCount: items.length - added.length, items: added };
    totalNew += added.length;
    totalExisting += items.length - added.length;
  }
  return { counts, totalNew, totalExisting };
}

export function migrateProjectToShared(shared, project, projectMeta = {}, allProjects = []) {
  const norm = normalizeSharedDicts(shared);
  const backupAt = new Date().toISOString();
  const backup = clone({ ...norm, backupSnapshot: null });
  const local = extractLocalDictionaries(project);
  const report = {};
  let totalMigrated = 0;
  for (const { key } of SHARED_DICT_KINDS) {
    const existingIds = new Set((norm[key] || []).map((x) => String(x.id)));
    let n = 0;
    for (const item of (local[key] || [])) {
      if (!existingIds.has(String(item.id))) {
        norm[key].push(clone(item));
        existingIds.add(String(item.id));
        n++;
      }
    }
    report[key] = n;
    totalMigrated += n;
  }
  norm.backupSnapshot = { savedAt: backupAt, projectName: projectMeta.name || (project && project.name) || 'Project', data: backup };
  norm.updatedAt = backupAt;
  const projList = allProjects.length ? allProjects : [{ id: projectMeta.id || 'active', name: projectMeta.name || (project && project.name) || 'Active Project', project }];
  norm.usageIndex = computeWhereUsed(norm, projList);
  return { shared: norm, report, totalMigrated, backupAt };
}

export function restoreSharedBackup(shared) {
  const norm = normalizeSharedDicts(shared);
  if (!norm.backupSnapshot || !norm.backupSnapshot.data) {
    return { ok: false, error: 'No migration backup snapshot available.', shared: norm };
  }
  const restored = normalizeSharedDicts(norm.backupSnapshot.data);
  restored.backupSnapshot = null;
  restored.updatedAt = new Date().toISOString();
  return { ok: true, shared: restored };
}

export function listAllSharedRows(shared) {
  const norm = normalizeSharedDicts(shared);
  const rows = [];
  for (const { key, kind, label } of SHARED_DICT_KINDS) {
    for (const item of (norm[key] || [])) {
      const usages = norm.usageIndex[usageKey(kind, item.id)] || [];
      const refCount = usages.reduce((acc, u) => acc + Number(u.entityCount || 0), 0);
      rows.push({ kind, kindLabel: label, key, id: String(item.id), name: String(item.name || item.id), item, usages, refCount });
    }
  }
  return rows;
}
