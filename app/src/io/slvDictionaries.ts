import { engineApi } from '../engine/engineApi.js';
import { buildSlvDocument } from './slvFormat.js';

export type AccrualType = 'Start of Activity' | 'Uniform over Activity' | 'End of Activity';
export type RateSource = 'resource' | 'role' | 'override';

export interface StepTemplateItem {
  id: string;
  name: string;
  weight: number;
  description: string;
}

export interface StepTemplate {
  id: string;
  name: string;
  steps: StepTemplateItem[];
}

export interface ResourceRateTier {
  id: string;
  effectiveDate: string;
  pricePerUnit1: number;
  pricePerUnit2: number;
  pricePerUnit3: number;
  pricePerUnit4: number;
  pricePerUnit5: number;
  overtimeFactor: number;
  rateSource: RateSource;
  roleId: string;
  shiftId: string;
  [k: string]: unknown;
}

export interface RoleRecord {
  id: string;
  name: string;
  defaultRate: number;
  maxUnits: number;
}

export interface ShiftRecord {
  id: string;
  name: string;
  startHour: number;
  hoursPerShift: number;
}

export interface CostAccount {
  id: string;
  code: string;
  name: string;
  parentId: string | null;
  budget: number;
}

export interface CostAccountTreeRow extends CostAccount {
  depth: number;
  ownExpenses: number;
  rolledBudget: number;
}

export interface ProjectExpense {
  id: string;
  activityId: string;
  name: string;
  costAccountId: string;
  accrualType: AccrualType;
  budgetedCost: number;
  actualCost: number;
  remainingCost: number;
}

export interface ProjectDictionaries {
  stepTemplates: StepTemplate[];
  resourceRates: Record<string, ResourceRateTier[]>;
  roles: RoleRecord[];
  shifts: ShiftRecord[];
  costAccounts: CostAccount[];
  expenses: ProjectExpense[];
  shared: Record<string, unknown>;
}

export interface DictionaryActivity {
  id: string;
  dur?: number;
  req?: Record<string, number>;
  steps?: Array<{ id: string; name: string; weight: number; complete: boolean; templateId?: string }>;
  expenses?: Partial<ProjectExpense>[];
  [k: string]: unknown;
}

export interface DictionaryResource {
  id: string;
  rate?: number;
  roleId?: string;
  shiftId?: string;
  rateSource?: string;
  [k: string]: unknown;
}

export interface DictionaryProject {
  dictionaries?: Partial<ProjectDictionaries>;
  stepTemplates?: StepTemplate[];
  resourceRates?: Record<string, ResourceRateTier[]>;
  roles?: RoleRecord[];
  shifts?: ShiftRecord[];
  costAccounts?: CostAccount[];
  expenses?: ProjectExpense[];
  activities?: DictionaryActivity[];
  resources?: DictionaryResource[];
  [k: string]: unknown;
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v == null ? null : v)) as T;

export const ACCRUAL_TYPES: readonly AccrualType[] = ['Start of Activity', 'Uniform over Activity', 'End of Activity'];
export const RATE_SOURCES: readonly RateSource[] = ['resource', 'role', 'override'];

export function readDictionaries(project: DictionaryProject | null | undefined): ProjectDictionaries {
  const p = project || {};
  const d = p.dictionaries || {};
  return {
    stepTemplates: clone(d.stepTemplates || p.stepTemplates || []),
    resourceRates: clone(d.resourceRates || p.resourceRates || {}),
    roles: clone(d.roles || p.roles || []),
    shifts: clone(d.shifts || p.shifts || []),
    costAccounts: clone(d.costAccounts || p.costAccounts || []),
    expenses: clone(d.expenses || p.expenses || []),
    shared: clone(d.shared || {}),
  };
}

export function writeDictionaries(project: DictionaryProject | null | undefined, patch: Partial<ProjectDictionaries> | null | undefined): DictionaryProject {
  const next = clone(project || {});
  const cur = readDictionaries(next);
  const merged: ProjectDictionaries = { ...cur, ...clone(patch || {}) };
  next.dictionaries = merged;
  next.stepTemplates = clone(merged.stepTemplates);
  next.resourceRates = clone(merged.resourceRates);
  next.roles = clone(merged.roles);
  next.shifts = clone(merged.shifts);
  next.costAccounts = clone(merged.costAccounts);
  next.expenses = clone(merged.expenses);
  return next;
}

export function upsertStepTemplate(
  project: DictionaryProject | null | undefined,
  tpl: { id?: string; name?: string; steps?: Array<Partial<StepTemplateItem>> },
): { project: DictionaryProject; template: StepTemplate } {
  const dicts = readDictionaries(project);
  const list = dicts.stepTemplates;
  const id = tpl.id || `ST-${String(list.length + 1).padStart(2, '0')}`;
  const clean: StepTemplate = {
    id,
    name: String(tpl.name || id),
    steps: (tpl.steps || []).map((s, i) => ({
      id: s.id || `${id}-S${i + 1}`,
      name: String(s.name || `Step ${i + 1}`),
      weight: Math.max(0, Number(s.weight ?? 1)),
      description: String(s.description || ''),
    })),
  };
  const idx = list.findIndex((x) => x.id === id);
  if (idx >= 0) list[idx] = clean;
  else list.push(clean);
  return { project: writeDictionaries(project, { stepTemplates: list }), template: clean };
}

export function duplicateStepTemplate(
  project: DictionaryProject | null | undefined,
  templateId: string,
): { project: DictionaryProject | null | undefined; template: StepTemplate | null } {
  const dicts = readDictionaries(project);
  const orig = dicts.stepTemplates.find((x) => x.id === templateId);
  if (!orig) return { project, template: null };
  const copy = {
    ...clone(orig),
    id: `ST-${String(dicts.stepTemplates.length + 1).padStart(2, '0')}`,
    name: `${orig.name} (Copy)`,
  };
  return upsertStepTemplate(project, copy);
}

export function deleteStepTemplate(project: DictionaryProject | null | undefined, templateId: string): DictionaryProject {
  const dicts = readDictionaries(project);
  const list = dicts.stepTemplates.filter((x) => x.id !== templateId);
  return writeDictionaries(project, { stepTemplates: list });
}

export function bulkAssignSteps(
  project: DictionaryProject | null | undefined,
  templateId: string,
  activityIds: ReadonlyArray<string | number> | null | undefined,
): { ok: boolean; error?: string; project: DictionaryProject | null | undefined; count: number; template?: StepTemplate } {
  const dicts = readDictionaries(project);
  const tpl = dicts.stepTemplates.find((x) => x.id === templateId);
  if (!tpl) return { ok: false, error: 'Step template not found', project, count: 0 };
  const target = new Set((activityIds || []).map(String));
  const next = clone(project || {});
  let count = 0;
  next.activities = (next.activities || []).map((a) => {
    if (!target.has(String(a.id))) return a;
    count++;
    const existing = Array.isArray(a.steps) ? a.steps : [];
    const added = (tpl.steps || []).map((s, i) => ({
      id: `${a.id}-${tpl.id}-${existing.length + i + 1}`,
      name: s.name,
      weight: Number(s.weight ?? 1),
      complete: false,
      templateId: tpl.id,
    }));
    return { ...a, steps: [...existing, ...added] };
  });
  return { ok: true, project: next, count, template: tpl };
}

export function upsertResourceRateTier(
  project: DictionaryProject | null | undefined,
  resourceId: string,
  tierRow: Partial<ResourceRateTier>,
): { project: DictionaryProject; row: ResourceRateTier } {
  const dicts = readDictionaries(project);
  const map = dicts.resourceRates;
  const rows = Array.isArray(map[resourceId]) ? map[resourceId] : [];
  const rateSource: RateSource = RATE_SOURCES.includes(tierRow.rateSource as RateSource) ? (tierRow.rateSource as RateSource) : 'resource';
  const row: ResourceRateTier = {
    id: tierRow.id || `RR-${rows.length + 1}`,
    effectiveDate: String(tierRow.effectiveDate || '2026-01-01'),
    pricePerUnit1: Number(tierRow.pricePerUnit1 ?? 0),
    pricePerUnit2: Number(tierRow.pricePerUnit2 ?? 0),
    pricePerUnit3: Number(tierRow.pricePerUnit3 ?? 0),
    pricePerUnit4: Number(tierRow.pricePerUnit4 ?? 0),
    pricePerUnit5: Number(tierRow.pricePerUnit5 ?? 0),
    overtimeFactor: Number(tierRow.overtimeFactor ?? 1.5),
    rateSource,
    roleId: String(tierRow.roleId || ''),
    shiftId: String(tierRow.shiftId || ''),
  };
  const idx = rows.findIndex((r) => r.id === row.id);
  if (idx >= 0) rows[idx] = row;
  else rows.push(row);
  rows.sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
  map[resourceId] = rows;
  const next = writeDictionaries(project, { resourceRates: map });
  next.resources = (next.resources || []).map((r) => (
    r.id === resourceId
      ? { ...r, rate: row.pricePerUnit1 || r.rate || 0, roleId: row.roleId || r.roleId, shiftId: row.shiftId || r.shiftId, rateSource: row.rateSource }
      : r
  ));
  return { project: next, row };
}

export function deleteResourceRateTier(project: DictionaryProject | null | undefined, resourceId: string, rowId: string): DictionaryProject {
  const dicts = readDictionaries(project);
  const map = dicts.resourceRates;
  map[resourceId] = (map[resourceId] || []).filter((r) => r.id !== rowId);
  return writeDictionaries(project, { resourceRates: map });
}

export function upsertRole(project: DictionaryProject | null | undefined, role: Partial<RoleRecord>): { project: DictionaryProject; role: RoleRecord } {
  const dicts = readDictionaries(project);
  const list = dicts.roles;
  const id = role.id || `ROLE-${String(list.length + 1).padStart(2, '0')}`;
  const clean: RoleRecord = { id, name: String(role.name || id), defaultRate: Number(role.defaultRate ?? 0), maxUnits: Number(role.maxUnits ?? 8) };
  const idx = list.findIndex((r) => r.id === id);
  if (idx >= 0) list[idx] = clean;
  else list.push(clean);
  return { project: writeDictionaries(project, { roles: list }), role: clean };
}

export function upsertShift(project: DictionaryProject | null | undefined, shift: Partial<ShiftRecord>): { project: DictionaryProject; shift: ShiftRecord } {
  const dicts = readDictionaries(project);
  const list = dicts.shifts;
  const id = shift.id || `SH-${String(list.length + 1).padStart(2, '0')}`;
  const clean: ShiftRecord = { id, name: String(shift.name || id), startHour: Number(shift.startHour ?? 8), hoursPerShift: Number(shift.hoursPerShift ?? 8) };
  const idx = list.findIndex((s) => s.id === id);
  if (idx >= 0) list[idx] = clean;
  else list.push(clean);
  return { project: writeDictionaries(project, { shifts: list }), shift: clean };
}

export function computeRateCostRollup(
  project: DictionaryProject | null | undefined,
  asOfIso = '2026-01-01',
  tier = 1,
): { ok: true; totalCost: number; byResource: Record<string, { rate: number; units: number; cost: number }>; engine: string } {
  const wasmOut = engineApi.slvCostRollup(buildSlvDocument(project), 0, () => null) as { ok?: boolean; totalCost?: number; byResource?: Record<string, { rate: number; units: number; cost: number }> } | null;
  if (wasmOut && wasmOut.ok && Number.isFinite(wasmOut.totalCost)) {
    return { ok: true, totalCost: wasmOut.totalCost as number, byResource: wasmOut.byResource || {}, engine: engineApi.lastEngine || 'wasm' };
  }
  const dicts = readDictionaries(project);
  const tierKey = `pricePerUnit${Math.min(5, Math.max(1, Number(tier) || 1))}`;
  const byResource: Record<string, { rate: number; units: number; cost: number }> = {};
  let totalCost = 0;
  for (const r of (project && project.resources) || []) {
    const tiers = (dicts.resourceRates[r.id] || []).filter((t) => t.effectiveDate <= asOfIso);
    const active = tiers[tiers.length - 1] || (dicts.resourceRates[r.id] || [])[0] || null;
    const role = dicts.roles.find((rl) => rl.id === ((active && active.roleId) || r.roleId));
    let rate = Number(r.rate || 0);
    if (active) {
      if (active.rateSource === 'role' && role) rate = Number(role.defaultRate || 0);
      else rate = Number(active[tierKey] ?? active.pricePerUnit1 ?? rate);
    }
    let units = 0;
    for (const a of (project && project.activities) || []) {
      const q = Number((a.req && a.req[r.id]) || 0);
      if (q > 0) units += q * Math.max(1, Number(a.dur || 0)) * 8;
    }
    const cost = units * rate;
    byResource[r.id] = { rate, units, cost };
    totalCost += cost;
  }
  return { ok: true, totalCost, byResource, engine: 'js' };
}

export function upsertCostAccount(project: DictionaryProject | null | undefined, acct: Partial<CostAccount>): { project: DictionaryProject; account: CostAccount } {
  const dicts = readDictionaries(project);
  const list = dicts.costAccounts;
  const id = acct.id || `CA-${String(list.length + 1).padStart(2, '0')}`;
  const clean: CostAccount = {
    id,
    code: String(acct.code || id),
    name: String(acct.name || id),
    parentId: acct.parentId || null,
    budget: Number(acct.budget ?? 0),
  };
  const idx = list.findIndex((c) => c.id === id);
  if (idx >= 0) list[idx] = clean;
  else list.push(clean);
  return { project: writeDictionaries(project, { costAccounts: list }), account: clean };
}

export function indentCostAccount(project: DictionaryProject | null | undefined, accountId: string, dir = 1): DictionaryProject | null | undefined {
  const dicts = readDictionaries(project);
  const list = dicts.costAccounts;
  const idx = list.findIndex((c) => c.id === accountId);
  if (idx < 0) return project;
  const item = list[idx];
  if (dir > 0) {
    for (let i = idx - 1; i >= 0; i--) {
      if (list[i].parentId === item.parentId) {
        item.parentId = list[i].id;
        break;
      }
    }
  } else if (item.parentId) {
    const parent = list.find((c) => c.id === item.parentId);
    item.parentId = parent ? parent.parentId : null;
  }
  return writeDictionaries(project, { costAccounts: list });
}

export function deleteCostAccount(project: DictionaryProject | null | undefined, accountId: string): DictionaryProject {
  const dicts = readDictionaries(project);
  const list = dicts.costAccounts
    .filter((c) => c.id !== accountId)
    .map((c) => (c.parentId === accountId ? { ...c, parentId: null } : c));
  return writeDictionaries(project, { costAccounts: list });
}

export function costAccountTreeRows(costAccounts: CostAccount[] | null | undefined, expenses: ProjectExpense[] = []): CostAccountTreeRow[] {
  const byParent = new Map<string, CostAccount[]>();
  for (const c of costAccounts || []) {
    const pk = c.parentId || '__root__';
    if (!byParent.has(pk)) byParent.set(pk, []);
    byParent.get(pk)!.push(c);
  }
  const expByAcct = new Map<string, number>();
  for (const e of expenses || []) {
    const k = e.costAccountId || '';
    if (!k) continue;
    expByAcct.set(k, (expByAcct.get(k) || 0) + Number(e.budgetedCost || 0));
  }
  const out: CostAccountTreeRow[] = [];
  const walk = (parentId: string, depth: number): number => {
    let subTotal = 0;
    for (const node of byParent.get(parentId) || []) {
      const row: CostAccountTreeRow = { ...node, depth, ownExpenses: expByAcct.get(node.id) || 0, rolledBudget: Number(node.budget || 0) };
      out.push(row);
      const childSum = walk(node.id, depth + 1);
      row.rolledBudget += row.ownExpenses + childSum;
      subTotal += row.rolledBudget;
    }
    return subTotal;
  };
  walk('__root__', 0);
  return out;
}

export function collectProjectExpenses(project: DictionaryProject | null | undefined): ProjectExpense[] {
  const dicts = readDictionaries(project);
  const rows: ProjectExpense[] = [...(dicts.expenses || [])];
  const seen = new Set(rows.map((e) => e.id));
  for (const a of (project && project.activities) || []) {
    for (const e of a.expenses || []) {
      const id = e.id || `${a.id}-EXP-${rows.length + 1}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const accrualType: AccrualType = ACCRUAL_TYPES.includes(e.accrualType as AccrualType) ? (e.accrualType as AccrualType) : ACCRUAL_TYPES[1];
      rows.push({
        id,
        activityId: a.id,
        name: String(e.name || 'Expense'),
        costAccountId: String(e.costAccountId || ''),
        accrualType,
        budgetedCost: Number(e.budgetedCost ?? 0),
        actualCost: Number(e.actualCost ?? 0),
        remainingCost: Number(e.remainingCost ?? Math.max(0, Number(e.budgetedCost ?? 0) - Number(e.actualCost ?? 0))),
      });
    }
  }
  return rows;
}

export function upsertProjectExpense(project: DictionaryProject | null | undefined, exp: Partial<ProjectExpense>): { project: DictionaryProject; expense: ProjectExpense } {
  const rows = collectProjectExpenses(project);
  const id = exp.id || `EXP-${String(rows.length + 1).padStart(3, '0')}`;
  const accrualType: AccrualType = ACCRUAL_TYPES.includes(exp.accrualType as AccrualType) ? (exp.accrualType as AccrualType) : ACCRUAL_TYPES[1];
  const clean: ProjectExpense = {
    id,
    activityId: String(exp.activityId || ((project && project.activities && project.activities[0] && project.activities[0].id) || '')),
    name: String(exp.name || id),
    costAccountId: String(exp.costAccountId || ''),
    accrualType,
    budgetedCost: Number(exp.budgetedCost ?? 0),
    actualCost: Number(exp.actualCost ?? 0),
    remainingCost: Number(exp.remainingCost ?? Math.max(0, Number(exp.budgetedCost ?? 0) - Number(exp.actualCost ?? 0))),
  };
  const idx = rows.findIndex((r) => r.id === id);
  if (idx >= 0) rows[idx] = clean;
  else rows.push(clean);
  const next = writeDictionaries(project, { expenses: rows });
  next.activities = (next.activities || []).map((a) => ({
    ...a,
    expenses: rows.filter((r) => r.activityId === a.id),
  }));
  return { project: next, expense: clean };
}

export function deleteProjectExpense(project: DictionaryProject | null | undefined, expenseId: string): DictionaryProject {
  const rows = collectProjectExpenses(project).filter((r) => r.id !== expenseId);
  const next = writeDictionaries(project, { expenses: rows });
  next.activities = (next.activities || []).map((a) => ({
    ...a,
    expenses: rows.filter((r) => r.activityId === a.id),
  }));
  return next;
}
