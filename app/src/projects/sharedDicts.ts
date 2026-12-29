import { readDictionaries } from '../io/slvDictionaries.ts';
import type { DictionaryProject } from '../io/slvDictionaries.ts';

export const SHARED_DICTS_SCHEMA = 3;

export type SharedDictKey = 'calendars' | 'resources' | 'roles' | 'resourceRates' | 'curves' | 'costAccounts' | 'stepTemplates' | 'codeTypes' | 'udfDefs';
export type SharedDictKind = 'calendar' | 'resource' | 'role' | 'resource_rate' | 'curve' | 'cost_account' | 'step_template' | 'code_type' | 'udf_def';

export interface SharedDictKindSpec {
  key: SharedDictKey;
  kind: SharedDictKind;
  label: string;
}

export interface SharedDictItem {
  id: string;
  name: string;
  [k: string]: unknown;
}

export interface SharedUsageEntry {
  projectId: string;
  projectName: string;
  entityCount: number;
  entities: string[];
}

export interface SharedBackupSnapshot {
  savedAt: string;
  projectName: string;
  data: SharedDictsState;
}

export interface SharedDictsState {
  schema_version: number;
  calendars: SharedDictItem[];
  resources: SharedDictItem[];
  roles: SharedDictItem[];
  resourceRates: SharedDictItem[];
  curves: SharedDictItem[];
  costAccounts: SharedDictItem[];
  stepTemplates: SharedDictItem[];
  codeTypes: SharedDictItem[];
  udfDefs: SharedDictItem[];
  financialPeriods: SharedDictItem[];
  usageIndex: Record<string, SharedUsageEntry[]>;
  backupSnapshot: SharedBackupSnapshot | null;
  updatedAt: string | null;
}

export interface SharedDictRow {
  kind: SharedDictKind;
  kindLabel: string;
  key: SharedDictKey;
  id: string;
  name: string;
  item: SharedDictItem;
  usages: SharedUsageEntry[];
  refCount: number;
}

export const SHARED_DICT_KINDS: readonly SharedDictKindSpec[] = [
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

const KIND_TO_KEY = Object.fromEntries(SHARED_DICT_KINDS.map((k) => [k.kind, k.key])) as Record<string, SharedDictKey>;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v == null ? null : v)) as T;

export function createEmptySharedDicts(): SharedDictsState {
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

export function normalizeSharedDicts(raw: Record<string, unknown> | SharedDictsState | null | undefined): SharedDictsState {
  const base = createEmptySharedDicts();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;
  return {
    ...base,
    schema_version: SHARED_DICTS_SCHEMA,
    calendars: Array.isArray(r.calendars) ? clone(r.calendars as SharedDictItem[]) : [],
    resources: Array.isArray(r.resources) ? clone(r.resources as SharedDictItem[]) : [],
    roles: Array.isArray(r.roles) ? clone(r.roles as SharedDictItem[]) : [],
    resourceRates: Array.isArray(r.resourceRates) ? clone(r.resourceRates as SharedDictItem[]) : [],
    curves: Array.isArray(r.curves) ? clone(r.curves as SharedDictItem[]) : [],
    costAccounts: Array.isArray(r.costAccounts || r.cost_accounts) ? clone((r.costAccounts || r.cost_accounts) as SharedDictItem[]) : [],
    stepTemplates: Array.isArray(r.stepTemplates || r.step_templates) ? clone((r.stepTemplates || r.step_templates) as SharedDictItem[]) : [],
    codeTypes: Array.isArray(r.codeTypes || r.code_types) ? clone((r.codeTypes || r.code_types) as SharedDictItem[]) : [],
    udfDefs: Array.isArray(r.udfDefs || r.udf_defs) ? clone((r.udfDefs || r.udf_defs) as SharedDictItem[]) : [],
    financialPeriods: Array.isArray(r.financialPeriods || r.financial_periods) ? clone((r.financialPeriods || r.financial_periods) as SharedDictItem[]) : [],
    usageIndex: r.usageIndex && typeof r.usageIndex === 'object' ? clone(r.usageIndex as Record<string, SharedUsageEntry[]>) : (r.usage_index ? clone(r.usage_index as Record<string, SharedUsageEntry[]>) : {}),
    backupSnapshot: r.backupSnapshot ? clone(r.backupSnapshot as SharedBackupSnapshot) : null,
    updatedAt: (r.updatedAt as string | null) || null,
  };
}

export function usageKey(kind: string, id: string | number): string {
  return `${kind}:${id}`;
}

export function extractLocalDictionaries(project: DictionaryProject | null | undefined): Record<SharedDictKey, SharedDictItem[]> {
  const p = (project || {}) as Record<string, unknown>;
  const d = readDictionaries(project);
  const rawCals = p.calendars;
  const calendars: SharedDictItem[] = Array.isArray(rawCals)
    ? (rawCals as Array<Record<string, unknown>>).map((c) => ({ id: String(c.id || c.code || c.name), name: String(c.name || c.id || 'Calendar'), hoursPerDay: Number(c.hoursPerDay || c.hours_per_day || 8) }))
    : (rawCals && typeof rawCals === 'object'
      ? Object.entries(rawCals as Record<string, Record<string, unknown>>).map(([id, c]) => ({ id: String(id), name: String((c && c.name) || id), hoursPerDay: Number((c && (c.hoursPerDay || c.hours_per_day)) || 8) }))
      : []);
  const resources: SharedDictItem[] = ((p.resources as Array<Record<string, unknown>>) || []).map((r) => ({ id: String(r.id), name: String(r.name || r.id), cap: Number(r.cap || r.maxUnits || 1), rate: Number(r.rate || r.cost || 0) }));
  const roles: SharedDictItem[] = (d.roles || []).map((r) => ({ id: String(r.id), name: String(r.name || r.id), defaultRate: Number(r.defaultRate || 0) }));
  const resourceRates: SharedDictItem[] = [];
  for (const [resId, rows] of Object.entries(d.resourceRates || {})) {
    for (const row of (rows || [])) {
      resourceRates.push({ id: String(row.id || `${resId}@${row.effectiveDate}`), resourceId: String(resId), name: `${resId} (${row.effectiveDate || 'base'})`, effectiveDate: row.effectiveDate || '', pricePerUnit1: Number(row.pricePerUnit1 || 0) });
    }
  }
  const rawExt = p.ext as Record<string, Record<string, unknown>> | undefined;
  const rawCurves = p.curves || (rawExt && rawExt.F210 && rawExt.F210.curves);
  const curves: SharedDictItem[] = Array.isArray(rawCurves)
    ? (rawCurves as Array<Record<string, unknown>>).map((c) => ({ id: String(c.id || c.name), name: String(c.name || c.id) }))
    : [];
  const costAccounts: SharedDictItem[] = (d.costAccounts || []).map((a) => ({ id: String(a.id), code: String(a.code || a.id), name: String(a.name || a.code || a.id), parentId: a.parentId || null, budget: Number(a.budget || 0) }));
  const stepTemplates: SharedDictItem[] = (d.stepTemplates || []).map((t) => ({ id: String(t.id), name: String(t.name || t.id), steps: clone(t.steps || []) }));
  const rawCodes = p.codeTypes || p.activityCodes;
  const codeTypes: SharedDictItem[] = Array.isArray(rawCodes)
    ? (rawCodes as Array<Record<string, unknown>>).map((c, i) => ({ id: String(c.id || `CODE-${i + 1}`), name: String(c.name || c.id || `Code ${i + 1}`) }))
    : [];
  const rawUdfs = p.udfDefs || p.userFields;
  const udfDefs: SharedDictItem[] = Array.isArray(rawUdfs)
    ? (rawUdfs as Array<Record<string, unknown>>).map((u, i) => ({ id: String(u.id || u.key || `UDF-${i + 1}`), name: String(u.name || u.label || u.id || `UDF ${i + 1}`) }))
    : [];
  return { calendars, resources, roles, resourceRates, curves, costAccounts, stepTemplates, codeTypes, udfDefs };
}

export function computeWhereUsed(_shared: SharedDictsState | null | undefined, projectsList: ReadonlyArray<Record<string, unknown>> | null | undefined): Record<string, SharedUsageEntry[]> {
  const idx: Record<string, SharedUsageEntry[]> = {};
  const bump = (kind: string, id: unknown, projectId: string, projectName: string, entityId: unknown): void => {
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
    const project = (entry && entry.project ? entry.project : entry) as DictionaryProject | null | undefined;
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
      for (const asgn of ((a.assignments as Array<Record<string, unknown>>) || [])) {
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
        for (const cid of Object.keys(a.codes as Record<string, unknown>)) bump('code_type', cid, pid, pname, a.id);
      }
      if (a.udf && typeof a.udf === 'object') {
        for (const uid of Object.keys(a.udf as Record<string, unknown>)) bump('udf_def', uid, pid, pname, a.id);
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

export function withFreshUsage(shared: SharedDictsState | Record<string, unknown> | null | undefined, projectsList: ReadonlyArray<Record<string, unknown>> | null | undefined): SharedDictsState {
  const norm = normalizeSharedDicts(shared);
  return { ...norm, usageIndex: computeWhereUsed(norm, projectsList) };
}

export function whereUsed(shared: SharedDictsState | Record<string, unknown> | null | undefined, kind: string, id: string | number, projectsList?: ReadonlyArray<Record<string, unknown>> | null): SharedUsageEntry[] {
  const idx = projectsList ? computeWhereUsed(normalizeSharedDicts(shared), projectsList) : (normalizeSharedDicts(shared).usageIndex || {});
  return idx[usageKey(kind, id)] || [];
}

export function canDeleteSharedItem(shared: SharedDictsState | Record<string, unknown> | null | undefined, kind: string, id: string | number, projectsList?: ReadonlyArray<Record<string, unknown>> | null): { ok: boolean; usages: SharedUsageEntry[] } {
  const usages = whereUsed(shared, kind, id, projectsList);
  return { ok: usages.length === 0, usages };
}

export function upsertSharedItem(shared: SharedDictsState | Record<string, unknown> | null | undefined, kind: string, item: Partial<SharedDictItem> | null | undefined): { ok: boolean; error?: string; shared: SharedDictsState; item?: SharedDictItem } {
  const norm = normalizeSharedDicts(shared);
  const key = KIND_TO_KEY[kind];
  if (!key) return { ok: false, error: `Unknown dictionary kind: ${kind}`, shared: norm };
  const list = norm[key];
  const id = String((item && item.id) || `${kind.toUpperCase()}-${list.length + 1}`).trim();
  const clean: SharedDictItem = { ...clone(item || {}), id, name: String((item && item.name) || id).trim() };
  const i = list.findIndex((x) => String(x.id) === id);
  if (i >= 0) list[i] = clean;
  else list.push(clean);
  norm.updatedAt = new Date().toISOString();
  return { ok: true, shared: norm, item: clean };
}

export function deleteSharedItem(
  shared: SharedDictsState | Record<string, unknown> | null | undefined,
  kind: string,
  id: string | number,
  { replacementId = '', projectsList = null }: { replacementId?: string; projectsList?: ReadonlyArray<Record<string, unknown>> | null } = {},
): { ok: boolean; error?: string; deleted?: boolean; shared: SharedDictsState; reassignedTo?: string | null; usages: SharedUsageEntry[] } {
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

export function previewProjectMigration(shared: SharedDictsState | Record<string, unknown> | null | undefined, project: DictionaryProject | null | undefined): {
  counts: Record<string, { newCount: number; existingCount: number; items: SharedDictItem[] }>;
  totalNew: number;
  totalExisting: number;
} {
  const norm = normalizeSharedDicts(shared);
  const local = extractLocalDictionaries(project);
  const counts: Record<string, { newCount: number; existingCount: number; items: SharedDictItem[] }> = {};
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

export function migrateProjectToShared(
  shared: SharedDictsState | Record<string, unknown> | null | undefined,
  project: DictionaryProject | null | undefined,
  projectMeta: { id?: string; name?: string } = {},
  allProjects: ReadonlyArray<Record<string, unknown>> = [],
): { shared: SharedDictsState; report: Record<string, number>; totalMigrated: number; backupAt: string } {
  const norm = normalizeSharedDicts(shared);
  const backupAt = new Date().toISOString();
  const backup = clone({ ...norm, backupSnapshot: null });
  const local = extractLocalDictionaries(project);
  const report: Record<string, number> = {};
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
  norm.backupSnapshot = { savedAt: backupAt, projectName: String(projectMeta.name || (project && project.name) || 'Project'), data: backup };
  norm.updatedAt = backupAt;
  const projList = allProjects.length ? allProjects : [{ id: projectMeta.id || 'active', name: projectMeta.name || (project && project.name) || 'Active Project', project }];
  norm.usageIndex = computeWhereUsed(norm, projList);
  return { shared: norm, report, totalMigrated, backupAt };
}

export function restoreSharedBackup(shared: SharedDictsState | Record<string, unknown> | null | undefined): { ok: boolean; error?: string; shared: SharedDictsState } {
  const norm = normalizeSharedDicts(shared);
  if (!norm.backupSnapshot || !norm.backupSnapshot.data) {
    return { ok: false, error: 'No migration backup snapshot available.', shared: norm };
  }
  const restored = normalizeSharedDicts(norm.backupSnapshot.data);
  restored.backupSnapshot = null;
  restored.updatedAt = new Date().toISOString();
  return { ok: true, shared: restored };
}

export function listAllSharedRows(shared: SharedDictsState | Record<string, unknown> | null | undefined): SharedDictRow[] {
  const norm = normalizeSharedDicts(shared);
  const rows: SharedDictRow[] = [];
  for (const { key, kind, label } of SHARED_DICT_KINDS) {
    for (const item of (norm[key] || [])) {
      const usages = norm.usageIndex[usageKey(kind, item.id)] || [];
      const refCount = usages.reduce((acc, u) => acc + Number(u.entityCount || 0), 0);
      rows.push({ kind, kindLabel: label, key, id: String(item.id), name: String(item.name || item.id), item, usages, refCount });
    }
  }
  return rows;
}
