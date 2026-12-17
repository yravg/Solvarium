import { E, obj, out, str, int, num, bool, arr, date, PROJECT, ann, plan } from './tools.mjs';
import { fail } from './core.mjs';

const SINCE = '1.8.0';
const DIFF_ROW = out({ field: str('field name'), before: {}, after: {} }, ['field']);

function fmtDiff(field, before, after) {
  return { field, before: before ?? null, after: after ?? null };
}

function ensureExt(p) {
  if (!p.ext || typeof p.ext !== 'object') p.ext = {};
  return p.ext;
}

function ensureBaselines(p) {
  const ext = ensureExt(p);
  if (!ext.baselines || typeof ext.baselines !== 'object') {
    ext.baselines = { slots: { project: null, primary: null, secondary: null, tertiary: null }, items: [] };
  }
  if (!ext.baselines.slots) ext.baselines.slots = { project: null, primary: null, secondary: null, tertiary: null };
  if (!Array.isArray(ext.baselines.items)) ext.baselines.items = [];
  return ext.baselines;
}

function snapshotActivities(p, rec) {
  const cpm = plan(p, 'cpm', rec);
  return (p.activities || []).map(a => ({
    id: a.id,
    name: a.name,
    dur: a.dur,
    wbs: a.wbs || '',
    cal: a.cal || p.defaultCal || 'wd5',
    es: cpm.es ? cpm.es[a.id] ?? 0 : 0,
    ef: cpm.ef ? cpm.ef[a.id] ?? a.dur : a.dur,
    req: { ...(a.req || {}) },
  }));
}

function ensureDict(p, key) {
  const ext = ensureExt(p);
  if (!ext.dictionaries || typeof ext.dictionaries !== 'object') ext.dictionaries = {};
  if (!Array.isArray(ext.dictionaries[key])) ext.dictionaries[key] = [];
  return ext.dictionaries[key];
}

function opBaselineAdd(p, rec, a) {
  const bl = ensureBaselines(p);
  const id = a.baselineId || ('BL-' + String(bl.items.length + 1).padStart(2, '0'));
  if (bl.items.some(b => b.id === id)) fail('invalid_input', 'baseline ' + id + ' already exists');
  const item = {
    id,
    name: a.name || id,
    type: a.type || 'Initial Planning',
    createdAt: new Date().toISOString(),
    activities: snapshotActivities(p, rec),
  };
  bl.items.push(item);
  if (a.slot) bl.slots[a.slot] = id;
  return {
    target: id,
    changes: [fmtDiff('baseline', null, { id, name: item.name, activities: item.activities.length })],
    summary: 'added baseline ' + id + ' (' + item.activities.length + ' activities)',
    result: { baselineId: id, name: item.name, type: item.type, activities: item.activities.length, slots: { ...bl.slots } },
  };
}

function opBaselineConvert(p, rec, a) {
  const bl = ensureBaselines(p);
  const id = a.baselineId || ('BL-CONV-' + String(bl.items.length + 1).padStart(2, '0'));
  if (bl.items.some(b => b.id === id)) fail('invalid_input', 'baseline ' + id + ' already exists');
  const item = {
    id,
    name: a.name || (rec.name ? rec.name + ' Baseline' : id),
    type: a.type || 'Converted Project',
    sourceProject: a.sourceName || rec.name || null,
    createdAt: new Date().toISOString(),
    activities: snapshotActivities(p, rec),
  };
  bl.items.push(item);
  if (a.slot) bl.slots[a.slot] = id;
  return {
    target: id,
    changes: [fmtDiff('baseline.convert', null, id)],
    summary: 'converted schedule to baseline ' + id,
    result: { baselineId: id, name: item.name, type: item.type, activities: item.activities.length, slots: { ...bl.slots } },
  };
}

function opBaselineCopy(p, rec, a) {
  const bl = ensureBaselines(p);
  const src = bl.items.find(b => b.id === a.sourceId);
  if (!src) fail('not_found', 'no baseline ' + a.sourceId);
  const targetId = a.targetId || (src.id + '-COPY');
  if (bl.items.some(b => b.id === targetId)) fail('invalid_input', 'baseline ' + targetId + ' already exists');
  const copy = {
    ...structuredClone(src),
    id: targetId,
    name: a.name || (src.name + ' (Copy)'),
    createdAt: new Date().toISOString(),
  };
  bl.items.push(copy);
  return {
    target: targetId,
    changes: [fmtDiff('baseline.copy', src.id, targetId)],
    summary: 'copied baseline ' + src.id + ' -> ' + targetId,
    result: { sourceId: src.id, baselineId: targetId, name: copy.name, activities: (copy.activities || []).length },
  };
}

function opBaselineDelete(p, rec, a) {
  const bl = ensureBaselines(p);
  const idx = bl.items.findIndex(b => b.id === a.baselineId);
  if (idx < 0) fail('not_found', 'no baseline ' + a.baselineId);
  const [removed] = bl.items.splice(idx, 1);
  const clearedSlots = [];
  for (const slot of Object.keys(bl.slots)) {
    if (bl.slots[slot] === a.baselineId) {
      bl.slots[slot] = null;
      clearedSlots.push(slot);
    }
  }
  return {
    target: removed.id,
    changes: [fmtDiff('baseline', removed.id, null)],
    summary: 'deleted baseline ' + removed.id,
    result: { deleted: removed.id, clearedSlots, count: bl.items.length },
  };
}

function opBaselineRestore(p, rec, a) {
  const bl = ensureBaselines(p);
  const idx = bl.items.findIndex(b => b.id === a.baselineId);
  if (idx < 0) fail('not_found', 'no baseline ' + a.baselineId);
  const item = bl.items[idx];
  const ext = ensureExt(p);
  if (!Array.isArray(ext.restoredBaselines)) ext.restoredBaselines = [];
  ext.restoredBaselines.push({
    id: item.id,
    name: item.name,
    restoredAt: new Date().toISOString(),
    activities: structuredClone(item.activities || []),
  });
  if (a.detach !== false) {
    bl.items.splice(idx, 1);
    for (const slot of Object.keys(bl.slots)) {
      if (bl.slots[slot] === item.id) bl.slots[slot] = null;
    }
  }
  return {
    target: item.id,
    changes: [fmtDiff('baseline.restore', item.id, 'restored')],
    summary: 'restored baseline ' + item.id + ' as standalone snapshot',
    result: { baselineId: item.id, detached: a.detach !== false, activities: (item.activities || []).length },
  };
}

function opBaselineRevert(p, rec, a) {
  const bl = ensureBaselines(p);
  const item = bl.items.find(b => b.id === a.baselineId);
  if (!item) fail('not_found', 'no baseline ' + a.baselineId);
  const snapById = new Map((item.activities || []).map(x => [x.id, x]));
  let reverted = 0;
  for (const act of p.activities || []) {
    const s = snapById.get(act.id);
    if (!s) continue;
    act.dur = s.dur;
    if (s.name) act.name = s.name;
    if (s.wbs !== undefined) act.wbs = s.wbs;
    if (s.cal && p.calendars && p.calendars[s.cal]) act.cal = s.cal;
    if (s.req) act.req = { ...s.req };
    reverted++;
  }
  return {
    target: item.id,
    changes: [fmtDiff('schedule', 'current', 'reverted:' + item.id)],
    summary: 'reverted ' + reverted + ' activities from baseline ' + item.id,
    result: { baselineId: item.id, reverted },
  };
}

function opCalendarAdd(p, rec, a) {
  if (!p.calendars || typeof p.calendars !== 'object') p.calendars = {};
  if (p.calendars[a.id]) fail('invalid_input', 'calendar ' + a.id + ' already exists');
  const ref = Object.values(p.calendars)[0] || { day0: 0, horizon: 3650 };
  const week = Array.isArray(a.week) && a.week.length === 7 ? a.week.map(v => (v ? 1 : 0)) : [1, 1, 1, 1, 1, 0, 0];
  p.calendars[a.id] = E.makeCalendar(a.id, a.name, week, ref.day0 || 0, ref.horizon || 3650, {
    nonWorkDays: a.exceptions || [],
    workDays: a.workExceptions || [],
  });
  if (a.scope) p.calendars[a.id].scope = a.scope;
  if (a.hoursPerDay !== undefined) p.calendars[a.id].hoursPerDay = a.hoursPerDay;
  return {
    target: a.id,
    changes: [fmtDiff('calendar', null, { id: a.id, name: a.name, week })],
    summary: 'added calendar ' + a.id + ' (' + a.name + ')',
    result: { id: a.id, name: a.name, week, scope: a.scope || 'project' },
  };
}

function opCalendarCopy(p, rec, a) {
  const src = p.calendars && p.calendars[a.sourceId];
  if (!src) fail('not_found', 'no calendar ' + a.sourceId);
  if (p.calendars[a.targetId]) fail('invalid_input', 'calendar ' + a.targetId + ' already exists');
  const name = a.name || (src.name + ' (Copy)');
  p.calendars[a.targetId] = E.makeCalendar(a.targetId, name, [...(src.week || [1, 1, 1, 1, 1, 0, 0])], src.day0 || 0, src.horizon || 3650, {
    nonWorkDays: [...(src.exceptions || [])],
    workDays: [...(src.workExceptions || [])],
  });
  return {
    target: a.targetId,
    changes: [fmtDiff('calendar.copy', a.sourceId, a.targetId)],
    summary: 'copied calendar ' + a.sourceId + ' -> ' + a.targetId,
    result: { sourceId: a.sourceId, id: a.targetId, name },
  };
}

function opCalendarRename(p, rec, a) {
  const cal = p.calendars && p.calendars[a.id];
  if (!cal) fail('not_found', 'no calendar ' + a.id);
  const before = cal.name;
  cal.name = a.name;
  return {
    target: a.id,
    changes: [fmtDiff('name', before, a.name)],
    summary: 'renamed calendar ' + a.id + ': ' + before + ' -> ' + a.name,
    result: { id: a.id, name: a.name },
  };
}

function opCalendarConvert(p, rec, a) {
  const cal = p.calendars && p.calendars[a.id];
  if (!cal) fail('not_found', 'no calendar ' + a.id);
  const before = cal.scope || 'project';
  cal.scope = a.scope;
  return {
    target: a.id,
    changes: [fmtDiff('scope', before, a.scope)],
    summary: 'converted calendar ' + a.id + ' scope: ' + before + ' -> ' + a.scope,
    result: { id: a.id, scope: a.scope },
  };
}

function opCalendarDelete(p, rec, a) {
  if (!p.calendars || !p.calendars[a.id]) fail('not_found', 'no calendar ' + a.id);
  if (Object.keys(p.calendars).length <= 1) fail('invalid_input', 'cannot delete the last calendar');
  const usedBy = (p.activities || []).filter(act => act.cal === a.id).map(act => act.id);
  if (usedBy.length && !a.reassignTo) {
    fail('invalid_input', 'calendar ' + a.id + ' is used by ' + usedBy.length + ' activity(s); provide reassignTo');
  }
  if (a.reassignTo) {
    if (!p.calendars[a.reassignTo] || a.reassignTo === a.id) fail('not_found', 'no replacement calendar ' + a.reassignTo);
    for (const act of p.activities || []) {
      if (act.cal === a.id) act.cal = a.reassignTo;
    }
    if (p.defaultCal === a.id) p.defaultCal = a.reassignTo;
  }
  delete p.calendars[a.id];
  return {
    target: a.id,
    changes: [fmtDiff('calendar', a.id, null)],
    summary: 'deleted calendar ' + a.id + (usedBy.length ? ' (reassigned ' + usedBy.length + ')' : ''),
    result: { deleted: a.id, reassigned: usedBy.length },
  };
}

function opCalendarSet(p, rec, a) {
  const cal = p.calendars && p.calendars[a.id];
  if (!cal) fail('not_found', 'no calendar ' + a.id);
  const changes = [];
  const week = Array.isArray(a.week) && a.week.length === 7 ? a.week.map(v => (v ? 1 : 0)) : [...(cal.week || [1, 1, 1, 1, 1, 0, 0])];
  const name = a.name !== undefined ? a.name : cal.name;
  const exceptions = a.exceptions !== undefined ? [...a.exceptions] : [...(cal.exceptions || [])];
  const workExceptions = a.workExceptions !== undefined ? [...a.workExceptions] : [...(cal.workExceptions || [])];
  if (a.name !== undefined && a.name !== cal.name) changes.push(fmtDiff('name', cal.name, a.name));
  if (a.week !== undefined) changes.push(fmtDiff('week', cal.week, week));
  if (a.exceptions !== undefined) changes.push(fmtDiff('exceptions', cal.exceptions, exceptions));
  if (a.workExceptions !== undefined) changes.push(fmtDiff('workExceptions', cal.workExceptions, workExceptions));
  const next = E.makeCalendar(cal.id, name, week, cal.day0 || 0, cal.horizon || 3650, { nonWorkDays: exceptions, workDays: workExceptions });
  if (a.hoursPerDay !== undefined) {
    changes.push(fmtDiff('hoursPerDay', cal.hoursPerDay, a.hoursPerDay));
    next.hoursPerDay = a.hoursPerDay;
  } else if (cal.hoursPerDay !== undefined) {
    next.hoursPerDay = cal.hoursPerDay;
  }
  if (a.scope !== undefined) {
    changes.push(fmtDiff('scope', cal.scope, a.scope));
    next.scope = a.scope;
  } else if (cal.scope !== undefined) {
    next.scope = cal.scope;
  }
  p.calendars[a.id] = next;
  return {
    target: a.id,
    changes,
    summary: changes.map(c => c.field).join(', ') || 'no change',
    result: { id: a.id, name: next.name, week: next.week, changes },
  };
}

function opResourceAdd(p, rec, a) {
  if (!Array.isArray(p.resources)) p.resources = [];
  if (p.resources.some(r => r.id === a.id)) fail('invalid_input', 'resource ' + a.id + ' already exists');
  const res = {
    id: a.id,
    name: a.name,
    cap: a.cap ?? 1,
    type: a.type || 'labor',
    unit: a.unit || 'u/d',
    cal: a.cal || null,
    costPerUnit: a.costPerUnit ?? 0,
    role: a.role || null,
  };
  p.resources.push(res);
  return {
    target: res.id,
    changes: [fmtDiff('resource', null, res)],
    summary: 'added resource ' + res.id + ' (' + res.name + ', cap ' + res.cap + ')',
    result: { resource: res, count: p.resources.length },
  };
}

function opResourceSet(p, rec, a) {
  const res = (p.resources || []).find(r => r.id === a.id);
  if (!res) fail('not_found', 'no resource ' + a.id);
  const changes = [];
  for (const k of ['name', 'cap', 'type', 'unit', 'cal', 'costPerUnit', 'role']) {
    if (a[k] !== undefined && res[k] !== a[k]) {
      changes.push(fmtDiff(k, res[k], a[k]));
      res[k] = a[k];
    }
  }
  return {
    target: res.id,
    changes,
    summary: changes.map(c => c.field + ': ' + c.after).join(', ') || 'no change',
    result: { resource: res, changes },
  };
}

function opResourceDelete(p, rec, a) {
  const idx = (p.resources || []).findIndex(r => r.id === a.id);
  if (idx < 0) fail('not_found', 'no resource ' + a.id);
  const usedBy = (p.activities || []).filter(act => act.req && act.req[a.id] > 0).map(act => act.id);
  if (usedBy.length && !a.force) {
    fail('invalid_input', 'resource ' + a.id + ' is assigned to ' + usedBy.length + ' activity(s); pass force: true or merge first');
  }
  if (a.force) {
    for (const act of p.activities || []) {
      if (act.req) delete act.req[a.id];
      if (act.assignments) delete act.assignments[a.id];
    }
  }
  const [removed] = p.resources.splice(idx, 1);
  return {
    target: removed.id,
    changes: [fmtDiff('resource', removed, null)],
    summary: 'deleted resource ' + removed.id,
    result: { deleted: removed.id, clearedAssignments: usedBy.length, count: p.resources.length },
  };
}

function opResourceMerge(p, rec, a) {
  if (a.sourceId === a.targetId) fail('invalid_input', 'sourceId and targetId must differ');
  const srcIdx = (p.resources || []).findIndex(r => r.id === a.sourceId);
  if (srcIdx < 0) fail('not_found', 'no source resource ' + a.sourceId);
  if (!(p.resources || []).some(r => r.id === a.targetId)) fail('not_found', 'no target resource ' + a.targetId);
  let moved = 0;
  for (const act of p.activities || []) {
    if (act.req && act.req[a.sourceId] !== undefined) {
      act.req[a.targetId] = (act.req[a.targetId] || 0) + act.req[a.sourceId];
      delete act.req[a.sourceId];
      moved++;
    }
    if (act.assignments && act.assignments[a.sourceId]) {
      act.assignments[a.targetId] = { ...act.assignments[a.sourceId], ...(act.assignments[a.targetId] || {}), units: act.req[a.targetId] };
      delete act.assignments[a.sourceId];
    }
  }
  p.resources.splice(srcIdx, 1);
  return {
    target: a.sourceId + '->' + a.targetId,
    changes: [fmtDiff('resource.merge', a.sourceId, a.targetId)],
    summary: 'merged resource ' + a.sourceId + ' into ' + a.targetId + ' (' + moved + ' assignments)',
    result: { sourceId: a.sourceId, targetId: a.targetId, movedAssignments: moved, count: p.resources.length },
  };
}

function opResourceLimit(p, rec, a) {
  const res = (p.resources || []).find(r => r.id === a.id);
  if (!res) fail('not_found', 'no resource ' + a.id);
  if (!Array.isArray(res.limits)) res.limits = [];
  const idx = res.limits.findIndex(l => l.effectiveDate === a.effectiveDate);
  const entry = { effectiveDate: a.effectiveDate, maxUnitsPerDay: a.maxUnitsPerDay };
  if (idx >= 0) res.limits[idx] = entry;
  else res.limits.push(entry);
  res.limits.sort((x, y) => x.effectiveDate.localeCompare(y.effectiveDate));
  if (a.updateCap) res.cap = a.maxUnitsPerDay;
  return {
    target: res.id + '@' + a.effectiveDate,
    changes: [fmtDiff('limits', null, entry)],
    summary: 'set resource limit ' + res.id + ' @ ' + a.effectiveDate + ' = ' + a.maxUnitsPerDay,
    result: { id: res.id, limits: [...res.limits] },
  };
}

function opRateSet(p, rec, a) {
  const res = (p.resources || []).find(r => r.id === a.resource);
  if (!res) fail('not_found', 'no resource ' + a.resource);
  if (!Array.isArray(res.rates)) res.rates = [];
  const tier = a.tier || 1;
  const eff = a.effectiveDate || rec.startDate || '2026-01-01';
  const entry = {
    effectiveDate: eff,
    tier,
    pricePerUnit: a.pricePerUnit,
    overtimeFactor: a.overtimeFactor ?? 1.5,
  };
  const idx = res.rates.findIndex(r => r.effectiveDate === eff && r.tier === tier);
  if (idx >= 0) res.rates[idx] = entry;
  else res.rates.push(entry);
  res.rates.sort((x, y) => x.effectiveDate.localeCompare(y.effectiveDate) || x.tier - y.tier);
  if (tier === 1) res.costPerUnit = a.pricePerUnit;
  return {
    target: res.id + '/T' + tier + '@' + eff,
    changes: [fmtDiff('rate.T' + tier, null, entry)],
    summary: 'set tier ' + tier + ' rate on ' + res.id + ' = ' + a.pricePerUnit,
    result: { resource: res.id, rate: entry, rates: [...res.rates] },
  };
}

function opAccountAdd(p, rec, a) {
  const list = ensureDict(p, 'accounts');
  if (list.some(x => x.id === a.id)) fail('invalid_input', 'cost account ' + a.id + ' already exists');
  if (a.parentId && !list.some(x => x.id === a.parentId)) fail('not_found', 'no parent cost account ' + a.parentId);
  const acc = {
    id: a.id,
    code: a.code || a.id,
    name: a.name,
    parentId: a.parentId || null,
    description: a.description || null,
  };
  list.push(acc);
  return {
    target: acc.id,
    changes: [fmtDiff('account', null, acc)],
    summary: 'added cost account ' + acc.id + ' (' + acc.name + ')',
    result: { account: acc, count: list.length },
  };
}

function opAccountSet(p, rec, a) {
  const list = ensureDict(p, 'accounts');
  const acc = list.find(x => x.id === a.id);
  if (!acc) fail('not_found', 'no cost account ' + a.id);
  const changes = [];
  for (const k of ['code', 'name', 'parentId', 'description']) {
    if (a[k] !== undefined && acc[k] !== a[k]) {
      changes.push(fmtDiff(k, acc[k], a[k]));
      acc[k] = a[k];
    }
  }
  return {
    target: acc.id,
    changes,
    summary: changes.map(c => c.field + ': ' + c.after).join(', ') || 'no change',
    result: { account: acc, changes },
  };
}

function opAccountDelete(p, rec, a) {
  const list = ensureDict(p, 'accounts');
  const idx = list.findIndex(x => x.id === a.id);
  if (idx < 0) fail('not_found', 'no cost account ' + a.id);
  const ext = ensureExt(p);
  const used = (ext.expenses || []).filter(e => e.accountId === a.id);
  if (used.length && !a.force) {
    fail('invalid_input', 'cost account ' + a.id + ' is referenced by ' + used.length + ' expense(s); pass force: true');
  }
  if (a.force) {
    for (const e of used) e.accountId = null;
  }
  const [removed] = list.splice(idx, 1);
  return {
    target: removed.id,
    changes: [fmtDiff('account', removed, null)],
    summary: 'deleted cost account ' + removed.id,
    result: { deleted: removed.id, count: list.length },
  };
}

function opStepTemplateAdd(p, rec, a) {
  const list = ensureDict(p, 'stepTemplates');
  const id = a.id || ('STPL-' + String(list.length + 1).padStart(2, '0'));
  if (list.some(x => x.id === id)) fail('invalid_input', 'step template ' + id + ' already exists');
  const tpl = {
    id,
    name: a.name,
    steps: a.steps.map((s, i) => ({
      id: s.id || ('S' + String(i + 1).padStart(2, '0')),
      name: s.name,
      weight: s.weight ?? 1,
    })),
  };
  list.push(tpl);
  return {
    target: id,
    changes: [fmtDiff('stepTemplate', null, tpl)],
    summary: 'added step template ' + id + ' (' + tpl.steps.length + ' steps)',
    result: { template: tpl, count: list.length },
  };
}

function opStepTemplateApply(p, rec, a) {
  const list = ensureDict(p, 'stepTemplates');
  const tpl = list.find(x => x.id === a.templateId);
  if (!tpl) fail('not_found', 'no step template ' + a.templateId);
  const byId = new Map((p.activities || []).map(x => [x.id, x]));
  let applied = 0;
  for (const actId of a.activities) {
    const act = byId.get(actId);
    if (!act) fail('not_found', 'no activity ' + actId);
    if (!Array.isArray(act.steps) || a.replace) act.steps = [];
    for (const st of tpl.steps) {
      if (!act.steps.some(x => x.id === st.id)) {
        act.steps.push({ id: st.id, name: st.name, weight: st.weight, complete: false, pctComplete: 0 });
      }
    }
    applied++;
  }
  return {
    target: tpl.id,
    changes: [fmtDiff('steps', null, { templateId: tpl.id, activities: applied })],
    summary: 'applied step template ' + tpl.id + ' to ' + applied + ' activity(s)',
    result: { templateId: tpl.id, applied, stepCount: tpl.steps.length },
  };
}

function opPeriodDelete(p, rec, a) {
  const list = ensureDict(p, 'financialPeriods');
  const idx = list.findIndex(x => x.id === a.id);
  if (idx < 0) fail('not_found', 'no financial period ' + a.id);
  if (list[idx].locked && !a.force) fail('invalid_input', 'financial period ' + a.id + ' is locked; pass force: true');
  const [removed] = list.splice(idx, 1);
  return {
    target: removed.id,
    changes: [fmtDiff('period', removed, null)],
    summary: 'deleted financial period ' + removed.id,
    result: { deleted: removed.id, count: list.length },
  };
}

export const DICT_CRUD_OPERATIONS = Object.freeze({
  'baseline.add': opBaselineAdd,
  'baseline.convert': opBaselineConvert,
  'baseline.copy': opBaselineCopy,
  'baseline.delete': opBaselineDelete,
  'baseline.restore': opBaselineRestore,
  'baseline.revert': opBaselineRevert,
  'calendar.add': opCalendarAdd,
  'calendar.copy': opCalendarCopy,
  'calendar.rename': opCalendarRename,
  'calendar.convert': opCalendarConvert,
  'calendar.delete': opCalendarDelete,
  'calendar.set': opCalendarSet,
  'resource.add': opResourceAdd,
  'resource.set': opResourceSet,
  'resource.delete': opResourceDelete,
  'resource.merge': opResourceMerge,
  'resource.limit': opResourceLimit,
  'rate.set': opRateSet,
  'account.add': opAccountAdd,
  'account.set': opAccountSet,
  'account.delete': opAccountDelete,
  'steptemplate.add': opStepTemplateAdd,
  'steptemplate.apply': opStepTemplateApply,
  'period.delete': opPeriodDelete,
});

export function buildDictCrudTools(runMutating) {
  return [
    {
      name: 'solv.baseline.add', since: SINCE, title: 'Add baseline snapshot', annotations: ann.STAGE,
      description: 'Snapshot the current schedule into a new named baseline and optionally assign it to a slot.',
      input: obj({
        project: PROJECT,
        baselineId: str('Optional baseline id', { maxLength: 64 }),
        name: str('Baseline display name', { maxLength: 120 }),
        type: str('Baseline type label', { maxLength: 80 }),
        slot: { type: 'string', enum: ['project', 'primary', 'secondary', 'tertiary'] },
      }, ['project']),
      output: out({ project: PROJECT, baselineId: str('baseline id'), name: str('name'), type: str('type'), activities: int('activity count'), slots: { type: 'object' } }, ['project', 'baselineId', 'activities']),
      run: (a, { ws }) => runMutating('baseline.add', a, ws),
    },
    {
      name: 'solv.baseline.convert', since: SINCE, title: 'Convert schedule to baseline', annotations: ann.STAGE,
      description: 'Convert the current schedule (or a named source) into a stored baseline entry.',
      input: obj({
        project: PROJECT,
        baselineId: str('Optional baseline id', { maxLength: 64 }),
        name: str('Baseline name', { maxLength: 120 }),
        type: str('Baseline type', { maxLength: 80 }),
        sourceName: str('Source project label', { maxLength: 120 }),
        slot: { type: 'string', enum: ['project', 'primary', 'secondary', 'tertiary'] },
      }, ['project']),
      output: out({ project: PROJECT, baselineId: str('baseline id'), name: str('name'), activities: int('activity count'), slots: { type: 'object' } }, ['project', 'baselineId', 'activities']),
      run: (a, { ws }) => runMutating('baseline.convert', a, ws),
    },
    {
      name: 'solv.baseline.copy', since: SINCE, title: 'Copy stored baseline', annotations: ann.STAGE,
      description: 'Duplicate an existing stored baseline under a new baseline id.',
      input: obj({
        project: PROJECT,
        sourceId: str('Source baseline id', { minLength: 1 }),
        targetId: str('New baseline id', { maxLength: 64 }),
        name: str('New baseline name', { maxLength: 120 }),
      }, ['project', 'sourceId']),
      output: out({ project: PROJECT, sourceId: str('source id'), baselineId: str('new id'), name: str('name'), activities: int('activity count') }, ['project', 'sourceId', 'baselineId']),
      run: (a, { ws }) => runMutating('baseline.copy', a, ws),
    },
    {
      name: 'solv.baseline.delete', since: SINCE, title: 'Delete stored baseline', annotations: ann.STAGE,
      description: 'Delete a stored baseline and clear any slots pointing to it.',
      input: obj({ project: PROJECT, baselineId: str('Baseline id', { minLength: 1 }) }, ['project', 'baselineId']),
      output: out({ project: PROJECT, deleted: str('deleted id'), clearedSlots: arr({ type: 'string' }), count: int('remaining baselines') }, ['project', 'deleted', 'count']),
      run: (a, { ws }) => runMutating('baseline.delete', a, ws),
    },
    {
      name: 'solv.baseline.restore', since: SINCE, title: 'Restore baseline as standalone snapshot', annotations: ann.STAGE,
      description: 'Restore a baseline into a standalone snapshot record and optionally detach it from the baseline list.',
      input: obj({
        project: PROJECT,
        baselineId: str('Baseline id', { minLength: 1 }),
        detach: bool('Remove from active baselines list after restoring', true),
      }, ['project', 'baselineId']),
      output: out({ project: PROJECT, baselineId: str('baseline id'), detached: { type: 'boolean' }, activities: int('activity count') }, ['project', 'baselineId', 'activities']),
      run: (a, { ws }) => runMutating('baseline.restore', a, ws),
    },
    {
      name: 'solv.baseline.revert', since: SINCE, title: 'Revert schedule to baseline', annotations: ann.STAGE,
      description: 'Revert activity durations, names, WBS, calendars, and resource requirements back to a stored baseline snapshot.',
      input: obj({ project: PROJECT, baselineId: str('Baseline id', { minLength: 1 }) }, ['project', 'baselineId']),
      output: out({ project: PROJECT, baselineId: str('baseline id'), reverted: int('activities reverted') }, ['project', 'baselineId', 'reverted']),
      run: (a, { ws }) => runMutating('baseline.revert', a, ws),
    },
    {
      name: 'solv.calendar.add', since: SINCE, title: 'Add calendar', annotations: ann.STAGE,
      description: 'Create a new project or shared calendar with weekly pattern, exceptions, and hours per day.',
      input: obj({
        project: PROJECT,
        id: str('Calendar id', { minLength: 1, maxLength: 64 }),
        name: str('Calendar name', { minLength: 1, maxLength: 120 }),
        week: arr({ type: 'integer', minimum: 0, maximum: 1 }, '7-element mon..sun working pattern', { minItems: 7, maxItems: 7 }),
        exceptions: arr({ type: 'integer' }, 'Non-working day offsets'),
        workExceptions: arr({ type: 'integer' }, 'Working day exception offsets'),
        hoursPerDay: num('Working hours per day', { minimum: 1, maximum: 24 }),
        scope: { type: 'string', enum: ['project', 'global', 'resource'], default: 'project' },
      }, ['project', 'id', 'name']),
      output: out({ project: PROJECT, id: str('calendar id'), name: str('name'), week: arr({ type: 'integer' }), scope: str('scope') }, ['project', 'id', 'name', 'week']),
      run: (a, { ws }) => runMutating('calendar.add', a, ws),
    },
    {
      name: 'solv.calendar.copy', since: SINCE, title: 'Copy calendar', annotations: ann.STAGE,
      description: 'Clone an existing calendar with its week pattern and exceptions under a new id.',
      input: obj({
        project: PROJECT,
        sourceId: str('Source calendar id', { minLength: 1 }),
        targetId: str('New calendar id', { minLength: 1, maxLength: 64 }),
        name: str('New calendar name', { maxLength: 120 }),
      }, ['project', 'sourceId', 'targetId']),
      output: out({ project: PROJECT, sourceId: str('source id'), id: str('new id'), name: str('name') }, ['project', 'sourceId', 'id', 'name']),
      run: (a, { ws }) => runMutating('calendar.copy', a, ws),
    },
    {
      name: 'solv.calendar.rename', since: SINCE, title: 'Rename calendar', annotations: ann.STAGE,
      description: 'Rename an existing calendar.',
      input: obj({ project: PROJECT, id: str('Calendar id', { minLength: 1 }), name: str('New name', { minLength: 1, maxLength: 120 }) }, ['project', 'id', 'name']),
      output: out({ project: PROJECT, id: str('calendar id'), name: str('name') }, ['project', 'id', 'name']),
      run: (a, { ws }) => runMutating('calendar.rename', a, ws),
    },
    {
      name: 'solv.calendar.convert', since: SINCE, title: 'Convert calendar scope', annotations: ann.STAGE,
      description: 'Convert a calendar between project, global, and resource scopes.',
      input: obj({ project: PROJECT, id: str('Calendar id', { minLength: 1 }), scope: { type: 'string', enum: ['project', 'global', 'resource'] } }, ['project', 'id', 'scope']),
      output: out({ project: PROJECT, id: str('calendar id'), scope: str('scope') }, ['project', 'id', 'scope']),
      run: (a, { ws }) => runMutating('calendar.convert', a, ws),
    },
    {
      name: 'solv.calendar.delete', since: SINCE, title: 'Delete calendar', annotations: ann.STAGE,
      description: 'Delete a calendar with safe-delete guard; pass reassignTo to migrate referenced activities.',
      input: obj({
        project: PROJECT,
        id: str('Calendar id', { minLength: 1 }),
        reassignTo: str('Replacement calendar id for referenced activities', { maxLength: 64 }),
      }, ['project', 'id']),
      output: out({ project: PROJECT, deleted: str('deleted id'), reassigned: int('activities reassigned') }, ['project', 'deleted', 'reassigned']),
      run: (a, { ws }) => runMutating('calendar.delete', a, ws),
    },
    {
      name: 'solv.calendar.set', since: SINCE, title: 'Update calendar properties', annotations: ann.STAGE,
      description: 'Update calendar name, weekly pattern, exceptions, hoursPerDay, or scope.',
      input: obj({
        project: PROJECT,
        id: str('Calendar id', { minLength: 1 }),
        name: str('Calendar name', { minLength: 1, maxLength: 120 }),
        week: arr({ type: 'integer', minimum: 0, maximum: 1 }, '7-element mon..sun working pattern', { minItems: 7, maxItems: 7 }),
        exceptions: arr({ type: 'integer' }, 'Non-working day offsets'),
        workExceptions: arr({ type: 'integer' }, 'Working exception offsets'),
        hoursPerDay: num('Working hours per day', { minimum: 1, maximum: 24 }),
        scope: { type: 'string', enum: ['project', 'global', 'resource'] },
      }, ['project', 'id']),
      output: out({ project: PROJECT, id: str('calendar id'), name: str('name'), week: arr({ type: 'integer' }), changes: arr(DIFF_ROW) }, ['project', 'id', 'changes']),
      run: (a, { ws }) => runMutating('calendar.set', a, ws),
    },
    {
      name: 'solv.resource.add', since: SINCE, title: 'Add resource', annotations: ann.STAGE,
      description: 'Add a labor, nonlabor, or material resource to the project dictionary.',
      input: obj({
        project: PROJECT,
        id: str('Resource id', { minLength: 1, maxLength: 64 }),
        name: str('Resource name', { minLength: 1, maxLength: 160 }),
        cap: num('Default max units per day', { minimum: 0.01, default: 1 }),
        type: { type: 'string', enum: ['labor', 'nonlabor', 'material'], default: 'labor' },
        unit: str('Unit label', { maxLength: 24 }),
        cal: str('Shift calendar id', { maxLength: 64 }),
        costPerUnit: num('Default price per unit', { minimum: 0, default: 0 }),
        role: str('Primary role id', { maxLength: 64 }),
      }, ['project', 'id', 'name']),
      output: out({ project: PROJECT, resource: { type: 'object' }, count: int('resource count') }, ['project', 'resource', 'count']),
      run: (a, { ws }) => runMutating('resource.add', a, ws),
    },
    {
      name: 'solv.resource.set', since: SINCE, title: 'Update resource', annotations: ann.STAGE,
      description: 'Update name, capacity, type, shift calendar, role, or default unit rate on a resource.',
      input: obj({
        project: PROJECT,
        id: str('Resource id', { minLength: 1 }),
        name: str('Resource name', { minLength: 1, maxLength: 160 }),
        cap: num('Max units per day', { minimum: 0.01 }),
        type: { type: 'string', enum: ['labor', 'nonlabor', 'material'] },
        unit: str('Unit label', { maxLength: 24 }),
        cal: str('Shift calendar id', { maxLength: 64 }),
        costPerUnit: num('Default price per unit', { minimum: 0 }),
        role: str('Primary role id', { maxLength: 64 }),
      }, ['project', 'id']),
      output: out({ project: PROJECT, resource: { type: 'object' }, changes: arr(DIFF_ROW) }, ['project', 'resource', 'changes']),
      run: (a, { ws }) => runMutating('resource.set', a, ws),
    },
    {
      name: 'solv.resource.delete', since: SINCE, title: 'Delete resource', annotations: ann.STAGE,
      description: 'Delete a resource with safe-delete guard; pass force: true to strip active assignments.',
      input: obj({
        project: PROJECT,
        id: str('Resource id', { minLength: 1 }),
        force: bool('Remove active assignments referencing this resource', false),
      }, ['project', 'id']),
      output: out({ project: PROJECT, deleted: str('deleted id'), clearedAssignments: int('cleared assignments'), count: int('remaining resources') }, ['project', 'deleted', 'count']),
      run: (a, { ws }) => runMutating('resource.delete', a, ws),
    },
    {
      name: 'solv.resource.merge', since: SINCE, title: 'Merge resources', annotations: ann.STAGE,
      description: 'Merge sourceId resource assignments into targetId and delete sourceId.',
      input: obj({
        project: PROJECT,
        sourceId: str('Source resource id to merge away', { minLength: 1 }),
        targetId: str('Target resource id to keep', { minLength: 1 }),
      }, ['project', 'sourceId', 'targetId']),
      output: out({ project: PROJECT, sourceId: str('source id'), targetId: str('target id'), movedAssignments: int('assignments moved'), count: int('remaining resources') }, ['project', 'sourceId', 'targetId', 'movedAssignments']),
      run: (a, { ws }) => runMutating('resource.merge', a, ws),
    },
    {
      name: 'solv.resource.limit', since: SINCE, title: 'Set effective-dated resource limit', annotations: ann.STAGE,
      description: 'Set or update an effective-dated availability limit (max units/day) on a resource.',
      input: obj({
        project: PROJECT,
        id: str('Resource id', { minLength: 1 }),
        effectiveDate: date('Effective start date YYYY-MM-DD'),
        maxUnitsPerDay: num('Max units per day', { minimum: 0 }),
        updateCap: bool('Also update default capacity cap', false),
      }, ['project', 'id', 'effectiveDate', 'maxUnitsPerDay']),
      output: out({ project: PROJECT, id: str('resource id'), limits: arr({ type: 'object' }) }, ['project', 'id', 'limits']),
      run: (a, { ws }) => runMutating('resource.limit', a, ws),
    },
    {
      name: 'solv.rate.set', since: SINCE, title: 'Set 5-tier effective-dated resource rate', annotations: ann.STAGE,
      description: 'Configure a 5-tier effective-dated resource rate (tier 1..5, pricePerUnit, overtimeFactor).',
      input: obj({
        project: PROJECT,
        resource: str('Resource id', { minLength: 1 }),
        tier: int('Rate tier 1..5', { minimum: 1, maximum: 5, default: 1 }),
        effectiveDate: date('Effective date YYYY-MM-DD'),
        pricePerUnit: num('Price per unit', { minimum: 0 }),
        overtimeFactor: num('Overtime multiplier', { minimum: 1, default: 1.5 }),
      }, ['project', 'resource', 'pricePerUnit']),
      output: out({ project: PROJECT, resource: str('resource id'), rate: { type: 'object' }, rates: arr({ type: 'object' }) }, ['project', 'resource', 'rate']),
      run: (a, { ws }) => runMutating('rate.set', a, ws),
    },
    {
      name: 'solv.account.add', since: SINCE, title: 'Add cost account', annotations: ann.STAGE,
      description: 'Add a hierarchical cost account entry to the enterprise dictionary.',
      input: obj({
        project: PROJECT,
        id: str('Cost account id', { minLength: 1, maxLength: 64 }),
        code: str('Account short code', { maxLength: 64 }),
        name: str('Account name', { minLength: 1, maxLength: 160 }),
        parentId: str('Parent cost account id', { maxLength: 64 }),
        description: str('Account description', { maxLength: 500 }),
      }, ['project', 'id', 'name']),
      output: out({ project: PROJECT, account: { type: 'object' }, count: int('account count') }, ['project', 'account', 'count']),
      run: (a, { ws }) => runMutating('account.add', a, ws),
    },
    {
      name: 'solv.account.set', since: SINCE, title: 'Update cost account', annotations: ann.STAGE,
      description: 'Update code, name, parent, or description on a cost account.',
      input: obj({
        project: PROJECT,
        id: str('Cost account id', { minLength: 1 }),
        code: str('Account short code', { maxLength: 64 }),
        name: str('Account name', { minLength: 1, maxLength: 160 }),
        parentId: { type: ['string', 'null'] },
        description: str('Account description', { maxLength: 500 }),
      }, ['project', 'id']),
      output: out({ project: PROJECT, account: { type: 'object' }, changes: arr(DIFF_ROW) }, ['project', 'account', 'changes']),
      run: (a, { ws }) => runMutating('account.set', a, ws),
    },
    {
      name: 'solv.account.delete', since: SINCE, title: 'Delete cost account', annotations: ann.STAGE,
      description: 'Delete a cost account with safe-delete check against expenses.',
      input: obj({
        project: PROJECT,
        id: str('Cost account id', { minLength: 1 }),
        force: bool('Detach from referencing expenses before deleting', false),
      }, ['project', 'id']),
      output: out({ project: PROJECT, deleted: str('deleted id'), count: int('remaining accounts') }, ['project', 'deleted', 'count']),
      run: (a, { ws }) => runMutating('account.delete', a, ws),
    },
    {
      name: 'solv.steptemplate.add', since: SINCE, title: 'Add step template', annotations: ann.STAGE,
      description: 'Add a reusable weighted activity step template to the enterprise dictionary.',
      input: obj({
        project: PROJECT,
        id: str('Optional template id', { maxLength: 64 }),
        name: str('Template name', { minLength: 1, maxLength: 160 }),
        steps: arr(obj({
          id: str('Optional step id', { maxLength: 32 }),
          name: str('Step name', { minLength: 1, maxLength: 160 }),
          weight: num('Step weight', { minimum: 0, default: 1 }),
        }, ['name']), 'Weighted template steps', { minItems: 1 }),
      }, ['project', 'name', 'steps']),
      output: out({ project: PROJECT, template: { type: 'object' }, count: int('template count') }, ['project', 'template', 'count']),
      run: (a, { ws }) => runMutating('steptemplate.add', a, ws),
    },
    {
      name: 'solv.steptemplate.apply', since: SINCE, title: 'Apply step template to activities', annotations: ann.STAGE,
      description: 'Bulk-assign a weighted step template across one or more activities.',
      input: obj({
        project: PROJECT,
        templateId: str('Step template id', { minLength: 1 }),
        activities: arr({ type: 'string', minLength: 1 }, 'Target activity ids', { minItems: 1 }),
        replace: bool('Replace existing steps on each target activity', false),
      }, ['project', 'templateId', 'activities']),
      output: out({ project: PROJECT, templateId: str('template id'), applied: int('activities updated'), stepCount: int('steps per template') }, ['project', 'templateId', 'applied']),
      run: (a, { ws }) => runMutating('steptemplate.apply', a, ws),
    },
    {
      name: 'solv.period.delete', since: SINCE, title: 'Delete financial period', annotations: ann.STAGE,
      description: 'Delete a financial period from the project dictionary (blocks locked periods unless force: true).',
      input: obj({
        project: PROJECT,
        id: str('Financial period id', { minLength: 1 }),
        force: bool('Allow deleting a locked period', false),
      }, ['project', 'id']),
      output: out({ project: PROJECT, deleted: str('deleted period id'), count: int('remaining periods') }, ['project', 'deleted', 'count']),
      run: (a, { ws }) => runMutating('period.delete', a, ws),
    },
  ];
}
