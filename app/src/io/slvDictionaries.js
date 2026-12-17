import { engineApi } from '../engine/engineApi.js';
import { buildSlvDocument } from './slvFormat.js';

const clone = (v) => JSON.parse(JSON.stringify(v == null ? null : v));

export const ACCRUAL_TYPES = ['Start of Activity', 'Uniform over Activity', 'End of Activity'];
export const RATE_SOURCES = ['resource', 'role', 'override'];

export function readDictionaries(project) {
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

export function writeDictionaries(project, patch) {
  const next = clone(project || {});
  const cur = readDictionaries(next);
  const merged = { ...cur, ...clone(patch || {}) };
  next.dictionaries = merged;
  next.stepTemplates = clone(merged.stepTemplates);
  next.resourceRates = clone(merged.resourceRates);
  next.roles = clone(merged.roles);
  next.shifts = clone(merged.shifts);
  next.costAccounts = clone(merged.costAccounts);
  next.expenses = clone(merged.expenses);
  return next;
}

export function upsertStepTemplate(project, tpl) {
  const dicts = readDictionaries(project);
  const list = dicts.stepTemplates;
  const id = tpl.id || `ST-${String(list.length + 1).padStart(2, '0')}`;
  const clean = {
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

export function duplicateStepTemplate(project, templateId) {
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

export function deleteStepTemplate(project, templateId) {
  const dicts = readDictionaries(project);
  const list = dicts.stepTemplates.filter((x) => x.id !== templateId);
  return writeDictionaries(project, { stepTemplates: list });
}

export function bulkAssignSteps(project, templateId, activityIds) {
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

export function upsertResourceRateTier(project, resourceId, tierRow) {
  const dicts = readDictionaries(project);
  const map = dicts.resourceRates;
  const rows = Array.isArray(map[resourceId]) ? map[resourceId] : [];
  const row = {
    id: tierRow.id || `RR-${rows.length + 1}`,
    effectiveDate: String(tierRow.effectiveDate || '2026-01-01'),
    pricePerUnit1: Number(tierRow.pricePerUnit1 ?? 0),
    pricePerUnit2: Number(tierRow.pricePerUnit2 ?? 0),
    pricePerUnit3: Number(tierRow.pricePerUnit3 ?? 0),
    pricePerUnit4: Number(tierRow.pricePerUnit4 ?? 0),
    pricePerUnit5: Number(tierRow.pricePerUnit5 ?? 0),
    overtimeFactor: Number(tierRow.overtimeFactor ?? 1.5),
    rateSource: RATE_SOURCES.includes(tierRow.rateSource) ? tierRow.rateSource : 'resource',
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

export function deleteResourceRateTier(project, resourceId, rowId) {
  const dicts = readDictionaries(project);
  const map = dicts.resourceRates;
  map[resourceId] = (map[resourceId] || []).filter((r) => r.id !== rowId);
  return writeDictionaries(project, { resourceRates: map });
}

export function upsertRole(project, role) {
  const dicts = readDictionaries(project);
  const list = dicts.roles;
  const id = role.id || `ROLE-${String(list.length + 1).padStart(2, '0')}`;
  const clean = { id, name: String(role.name || id), defaultRate: Number(role.defaultRate ?? 0), maxUnits: Number(role.maxUnits ?? 8) };
  const idx = list.findIndex((r) => r.id === id);
  if (idx >= 0) list[idx] = clean;
  else list.push(clean);
  return { project: writeDictionaries(project, { roles: list }), role: clean };
}

export function upsertShift(project, shift) {
  const dicts = readDictionaries(project);
  const list = dicts.shifts;
  const id = shift.id || `SH-${String(list.length + 1).padStart(2, '0')}`;
  const clean = { id, name: String(shift.name || id), startHour: Number(shift.startHour ?? 8), hoursPerShift: Number(shift.hoursPerShift ?? 8) };
  const idx = list.findIndex((s) => s.id === id);
  if (idx >= 0) list[idx] = clean;
  else list.push(clean);
  return { project: writeDictionaries(project, { shifts: list }), shift: clean };
}

export function computeRateCostRollup(project, asOfIso = '2026-01-01', tier = 1) {
  const wasmOut = engineApi.slvCostRollup(buildSlvDocument(project), 0, () => null);
  if (wasmOut && wasmOut.ok && Number.isFinite(wasmOut.totalCost)) {
    return { ok: true, totalCost: wasmOut.totalCost, byResource: wasmOut.byResource || {}, engine: engineApi.lastEngine || 'wasm' };
  }
  const dicts = readDictionaries(project);
  const tierKey = `pricePerUnit${Math.min(5, Math.max(1, Number(tier) || 1))}`;
  const byResource = {};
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

export function upsertCostAccount(project, acct) {
  const dicts = readDictionaries(project);
  const list = dicts.costAccounts;
  const id = acct.id || `CA-${String(list.length + 1).padStart(2, '0')}`;
  const clean = {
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

export function indentCostAccount(project, accountId, dir = 1) {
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

export function deleteCostAccount(project, accountId) {
  const dicts = readDictionaries(project);
  const list = dicts.costAccounts
    .filter((c) => c.id !== accountId)
    .map((c) => (c.parentId === accountId ? { ...c, parentId: null } : c));
  return writeDictionaries(project, { costAccounts: list });
}

export function costAccountTreeRows(costAccounts, expenses = []) {
  const byParent = new Map();
  for (const c of costAccounts || []) {
    const pk = c.parentId || '__root__';
    if (!byParent.has(pk)) byParent.set(pk, []);
    byParent.get(pk).push(c);
  }
  const expByAcct = new Map();
  for (const e of expenses || []) {
    const k = e.costAccountId || '';
    if (!k) continue;
    expByAcct.set(k, (expByAcct.get(k) || 0) + Number(e.budgetedCost || 0));
  }
  const out = [];
  const walk = (parentId, depth) => {
    let subTotal = 0;
    for (const node of byParent.get(parentId) || []) {
      const row = { ...node, depth, ownExpenses: expByAcct.get(node.id) || 0, rolledBudget: Number(node.budget || 0) };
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

export function collectProjectExpenses(project) {
  const dicts = readDictionaries(project);
  const rows = [...(dicts.expenses || [])];
  const seen = new Set(rows.map((e) => e.id));
  for (const a of (project && project.activities) || []) {
    for (const e of a.expenses || []) {
      const id = e.id || `${a.id}-EXP-${rows.length + 1}`;
      if (seen.has(id)) continue;
      seen.add(id);
      rows.push({
        id,
        activityId: a.id,
        name: String(e.name || 'Expense'),
        costAccountId: String(e.costAccountId || ''),
        accrualType: ACCRUAL_TYPES.includes(e.accrualType) ? e.accrualType : ACCRUAL_TYPES[1],
        budgetedCost: Number(e.budgetedCost ?? 0),
        actualCost: Number(e.actualCost ?? 0),
        remainingCost: Number(e.remainingCost ?? Math.max(0, Number(e.budgetedCost ?? 0) - Number(e.actualCost ?? 0))),
      });
    }
  }
  return rows;
}

export function upsertProjectExpense(project, exp) {
  const rows = collectProjectExpenses(project);
  const id = exp.id || `EXP-${String(rows.length + 1).padStart(3, '0')}`;
  const clean = {
    id,
    activityId: String(exp.activityId || ((project && project.activities && project.activities[0] && project.activities[0].id) || '')),
    name: String(exp.name || id),
    costAccountId: String(exp.costAccountId || ''),
    accrualType: ACCRUAL_TYPES.includes(exp.accrualType) ? exp.accrualType : ACCRUAL_TYPES[1],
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

export function deleteProjectExpense(project, expenseId) {
  const rows = collectProjectExpenses(project).filter((r) => r.id !== expenseId);
  const next = writeDictionaries(project, { expenses: rows });
  next.activities = (next.activities || []).map((a) => ({
    ...a,
    expenses: rows.filter((r) => r.activityId === a.id),
  }));
  return next;
}
