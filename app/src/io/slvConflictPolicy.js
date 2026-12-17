import { engineApi } from '../engine/engineApi.js';
import { buildSlvDocument } from './slvFormat.js';

export const IMPORT_MODES = ['create_new', 'replace_existing', 'merge_update'];
export const DICT_POLICIES = ['keep', 'update', 'copy'];
export const DICT_KINDS = [
  'calendars',
  'resources',
  'roles',
  'codes',
  'udfs',
  'costAccounts',
  'stepTemplates',
];

const clone = (v) => JSON.parse(JSON.stringify(v == null ? null : v));

function dictItems(project, kind) {
  const p = project || {};
  const d = p.dictionaries || {};
  if (kind === 'calendars') return Object.entries(p.calendars || {}).map(([id, v]) => ({ id, name: (v && v.name) || id, value: v }));
  if (kind === 'resources') return (p.resources || []).map((r) => ({ id: r.id, name: r.name || r.id, value: r }));
  if (kind === 'roles') return (d.roles || p.roles || []).map((r) => ({ id: r.id, name: r.name || r.id, value: r }));
  if (kind === 'codes') return (p.activityCodes || d.codes || []).map((c) => ({ id: c.id || c.name, name: c.name || c.id, value: c }));
  if (kind === 'udfs') return (p.userFields || p.udfs || d.udfs || []).map((u) => ({ id: u.id || u.key || u.name, name: u.name || u.label || u.id, value: u }));
  if (kind === 'costAccounts') return (d.costAccounts || p.costAccounts || []).map((c) => ({ id: c.id || c.code, name: c.name || c.code || c.id, value: c }));
  if (kind === 'stepTemplates') return (d.stepTemplates || p.stepTemplates || []).map((s) => ({ id: s.id || s.name, name: s.name || s.id, value: s }));
  return [];
}

export function defaultDictPolicies() {
  const out = {};
  for (const k of DICT_KINDS) out[k] = 'keep';
  return out;
}

export function previewImportConflicts(existingProject, incomingProject, policy = {}) {
  const policies = { ...defaultDictPolicies(), ...(policy.dictionaries || policy) };
  const wasmOut = engineApi.slvMergePreview(
    buildSlvDocument(existingProject),
    buildSlvDocument(incomingProject),
    { mode: policy.mode || 'merge_update', dictionaries: policies },
    () => null,
  );
  if (wasmOut && wasmOut.ok && Array.isArray(wasmOut.conflicts)) {
    return { ...wasmOut, engine: engineApi.lastEngine || 'wasm' };
  }
  const conflicts = [];
  const summary = { totalConflicts: 0, addedActivities: 0, updatedActivities: 0, unchangedActivities: 0, byDict: {} };
  for (const kind of DICT_KINDS) {
    const ex = new Map(dictItems(existingProject, kind).map((x) => [String(x.id), x]));
    const inc = dictItems(incomingProject, kind);
    let count = 0;
    for (const item of inc) {
      const k = String(item.id);
      if (ex.has(k)) {
        count++;
        conflicts.push({
          dict: kind,
          id: k,
          existingName: ex.get(k).name,
          incomingName: item.name,
          action: policies[kind] || 'keep',
        });
      }
    }
    summary.byDict[kind] = count;
    summary.totalConflicts += count;
  }
  const exActs = new Map(((existingProject && existingProject.activities) || []).map((a) => [String(a.id), a]));
  for (const a of (incomingProject && incomingProject.activities) || []) {
    const prev = exActs.get(String(a.id));
    if (!prev) summary.addedActivities++;
    else if (JSON.stringify(prev) !== JSON.stringify(a)) summary.updatedActivities++;
    else summary.unchangedActivities++;
  }
  return { ok: true, conflicts, summary, policies, engine: 'js' };
}

function mergeArrayDict(existingArr, incomingArr, action, idFn = (x) => String(x.id || x.code || x.name)) {
  const out = clone(existingArr || []);
  const byId = new Map(out.map((item, idx) => [idFn(item), idx]));
  for (const inc of incomingArr || []) {
    const id = idFn(inc);
    const idx = byId.get(id);
    if (idx === undefined) {
      byId.set(id, out.length);
      out.push(clone(inc));
    } else if (action === 'update') {
      out[idx] = clone(inc);
    } else if (action === 'copy') {
      let n = 1;
      let nextId = `${id}_copy`;
      while (byId.has(nextId)) { n++; nextId = `${id}_copy${n}`; }
      const copy = clone(inc);
      if ('id' in copy) copy.id = nextId;
      else if ('code' in copy) copy.code = nextId;
      if (copy.name) copy.name = `${copy.name} (Copy)`;
      byId.set(nextId, out.length);
      out.push(copy);
    }
  }
  return out;
}

function mergeCalendars(existingCals, incomingCals, action) {
  const out = clone(existingCals || {});
  for (const [id, cal] of Object.entries(incomingCals || {})) {
    if (!(id in out)) out[id] = clone(cal);
    else if (action === 'update') out[id] = clone(cal);
    else if (action === 'copy') {
      let n = 1;
      let nextId = `${id}_copy`;
      while (nextId in out) { n++; nextId = `${id}_copy${n}`; }
      const copy = clone(cal);
      if (copy && typeof copy === 'object') {
        copy.id = nextId;
        if (copy.name) copy.name = `${copy.name} (Copy)`;
      }
      out[nextId] = copy;
    }
  }
  return out;
}

export function applyImportWithPolicy(existingProject, incomingProject, mode = 'replace_existing', dictPolicies = {}) {
  const safeMode = IMPORT_MODES.includes(mode) ? mode : 'replace_existing';
  const policies = { ...defaultDictPolicies(), ...dictPolicies };
  const rollbackSnapshot = clone(existingProject || null);

  if (safeMode === 'create_new' || safeMode === 'replace_existing' || !existingProject) {
    const next = clone(incomingProject || {});
    return {
      ok: true,
      mode: safeMode,
      project: next,
      rollbackSnapshot,
      appliedPolicies: policies,
      engine: 'js',
    };
  }

  const wasmOut = engineApi.slvMergeApply(
    buildSlvDocument(existingProject),
    buildSlvDocument(incomingProject),
    { mode: safeMode, dictionaries: policies },
    () => null,
  );
  if (wasmOut && wasmOut.ok && wasmOut.doc && wasmOut.doc.project && Array.isArray(wasmOut.doc.project.activities)) {
    return {
      ok: true,
      mode: safeMode,
      project: wasmOut.doc.project,
      rollbackSnapshot,
      appliedPolicies: policies,
      engine: engineApi.lastEngine || 'wasm',
    };
  }

  const next = clone(existingProject);
  const inc = clone(incomingProject || {});
  next.calendars = mergeCalendars(next.calendars, inc.calendars, policies.calendars);
  next.resources = mergeArrayDict(next.resources, inc.resources, policies.resources, (x) => String(x.id));
  next.activityCodes = mergeArrayDict(next.activityCodes, inc.activityCodes, policies.codes, (x) => String(x.id || x.name));
  next.userFields = mergeArrayDict(next.userFields, inc.userFields, policies.udfs, (x) => String(x.id || x.key || x.name));

  const nextDicts = { ...(next.dictionaries || {}) };
  const incDicts = inc.dictionaries || {};
  nextDicts.roles = mergeArrayDict(nextDicts.roles || next.roles, incDicts.roles || inc.roles, policies.roles, (x) => String(x.id));
  nextDicts.costAccounts = mergeArrayDict(nextDicts.costAccounts || next.costAccounts, incDicts.costAccounts || inc.costAccounts, policies.costAccounts, (x) => String(x.id || x.code));
  nextDicts.stepTemplates = mergeArrayDict(nextDicts.stepTemplates || next.stepTemplates, incDicts.stepTemplates || inc.stepTemplates, policies.stepTemplates, (x) => String(x.id || x.name));
  next.dictionaries = nextDicts;
  next.roles = clone(nextDicts.roles);
  next.costAccounts = clone(nextDicts.costAccounts);
  next.stepTemplates = clone(nextDicts.stepTemplates);

  const actMap = new Map((next.activities || []).map((a, i) => [String(a.id), i]));
  for (const a of inc.activities || []) {
    const id = String(a.id);
    if (actMap.has(id)) next.activities[actMap.get(id)] = { ...next.activities[actMap.get(id)], ...a };
    else {
      actMap.set(id, next.activities.length);
      next.activities.push(a);
    }
  }
  return {
    ok: true,
    mode: safeMode,
    project: next,
    rollbackSnapshot,
    appliedPolicies: policies,
    engine: 'js',
  };
}
