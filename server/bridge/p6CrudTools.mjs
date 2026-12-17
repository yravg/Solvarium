import { E, obj, out, str, int, num, bool, arr, date, PROJECT, ann, load, check, dateOf, finishOf, plan } from './tools.mjs';
import { addDays, daysBetween } from '../../app/src/io/xlsxGantt.js';
import { serializeProject } from '../../app/src/projects/store.js';
import { fail } from './core.mjs';
import { snapshotSlvModules, restoreSlvModules } from './slvEnvelope.mjs';
import { ENTITY_CRUD_OPERATIONS, buildEntityCrudTools } from './slvCrudEntities.mjs';
import { DICT_CRUD_OPERATIONS, buildDictCrudTools } from './slvCrudDicts.mjs';
import { ANALYSIS_CRUD_OPERATIONS, buildAnalysisExportTools } from './slvAnalysisExport.mjs';

const SINCE = '1.7.0';
const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const BASELINE_SLOTS = ['project', 'primary', 'secondary', 'tertiary'];

function saveProject(ws, id, rec, p) {
  check(p);
  const next = { ...rec, project: serializeProject(p) };
  ws.save(id, next);
  return next;
}

function findAct(p, id) {
  const a = (p.activities || []).find(x => x.id === id);
  if (!a) fail('not_found', 'no activity ' + id);
  return a;
}

function ensureBaselines(p) {
  if (!p.ext || typeof p.ext !== 'object') p.ext = {};
  if (!p.ext.baselines || typeof p.ext.baselines !== 'object') {
    p.ext.baselines = {
      slots: { project: null, primary: null, secondary: null, tertiary: null },
      items: [],
    };
  }
  if (!p.ext.baselines.slots) p.ext.baselines.slots = { project: null, primary: null, secondary: null, tertiary: null };
  if (!Array.isArray(p.ext.baselines.items)) p.ext.baselines.items = [];
  return p.ext.baselines;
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

function weightedStepPct(steps) {
  if (!Array.isArray(steps) || !steps.length) return 0;
  let totalW = 0;
  let doneW = 0;
  for (const s of steps) {
    const w = Number.isFinite(+s.weight) && +s.weight > 0 ? +s.weight : 1;
    const pct = s.complete ? 100 : Math.max(0, Math.min(100, Number(s.pctComplete) || 0));
    totalW += w;
    doneW += w * (pct / 100);
  }
  return totalW > 0 ? Math.round((doneW / totalW) * 1000) / 10 : 0;
}

function formatDiff(field, before, after) {
  return { field, before: before ?? null, after: after ?? null };
}

function opActivitySet(p, rec, a) {
  const act = findAct(p, a.activity);
  const changes = [];
  const setField = (k, v) => {
    if (v === undefined) return;
    const before = act[k];
    if (JSON.stringify(before) !== JSON.stringify(v)) {
      act[k] = v;
      changes.push(formatDiff(k, before, v));
    }
  };
  if (a.cal !== undefined && (!p.calendars || !p.calendars[a.cal])) {
    fail('not_found', 'no calendar ' + a.cal);
  }
  setField('name', a.name);
  if (a.dur !== undefined) setField('dur', Math.max(0, Math.round(a.dur)));
  setField('wbs', a.wbs);
  setField('cal', a.cal);
  setField('taskType', a.taskType);
  setField('durationType', a.durationType);
  setField('pctType', a.pctType);
  setField('notes', a.notes);
  setField('priority', a.priority);
  if (a.remDur !== undefined) setField('remDur', Math.max(0, Math.round(a.remDur)));
  if (a.pctComplete !== undefined) setField('pctComplete', Math.max(0, Math.min(100, a.pctComplete)));
  if (a.actStart !== undefined) setField('actStart', a.actStart);
  if (a.actFinish !== undefined) setField('actFinish', a.actFinish);
  if (a.udf !== undefined) {
    const before = act.udf || {};
    act.udf = { ...before, ...a.udf };
    changes.push(formatDiff('udf', before, act.udf));
  }
  if (a.constraint !== undefined) {
    const before = act.cstr ? { ...act.cstr } : null;
    if (a.constraint === 'none') {
      act.cstr = null;
    } else {
      if (!a.constraintDate) fail('invalid_input', 'constraintDate is required when constraint is not none');
      act.cstr = { type: a.constraint, day: daysBetween(rec.startDate, a.constraintDate) };
    }
    changes.push(formatDiff('cstr', before, act.cstr));
  }
  return {
    target: act.id,
    changes,
    summary: changes.map(c => c.field + ': ' + JSON.stringify(c.before) + ' -> ' + JSON.stringify(c.after)).join(', ') || 'no change',
    result: { activity: act.id, changes },
  };
}

function opActivityAdd(p, rec, a) {
  if ((p.activities || []).some(x => x.id === a.id)) fail('invalid_input', 'activity ' + a.id + ' already exists');
  const cal = a.cal || p.defaultCal || Object.keys(p.calendars || {})[0] || 'wd5';
  if (p.calendars && !p.calendars[cal]) fail('not_found', 'no calendar ' + cal);
  const byId = new Set((p.activities || []).map(x => x.id));
  const preds = [];
  for (const pr of a.preds || []) {
    if (!byId.has(pr.id)) fail('not_found', 'no predecessor ' + pr.id);
    preds.push({ id: pr.id, type: pr.type || 'FS', lag: Math.round(pr.lag || 0) });
  }
  const req = {};
  const resIds = new Set((p.resources || []).map(r => r.id));
  for (const [rk, rv] of Object.entries(a.req || {})) {
    if (!resIds.has(rk)) fail('not_found', 'no resource ' + rk);
    if (+rv > 0) req[rk] = +rv;
  }
  const act = {
    id: a.id,
    name: a.name,
    dur: Math.max(0, Math.round(a.dur ?? 1)),
    preds,
    req,
    crash: null,
    cal,
    ...(a.wbs ? { wbs: a.wbs } : {}),
    ...(a.taskType ? { taskType: a.taskType } : {}),
    ...(a.notes ? { notes: a.notes } : {}),
  };
  p.activities.push(act);
  return {
    target: act.id,
    changes: [formatDiff('activity', null, { id: act.id, name: act.name, dur: act.dur })],
    summary: 'added ' + act.id + ' (' + act.name + ', ' + act.dur + 'd)',
    result: { activity: act.id, activities: p.activities.length },
  };
}

function opActivityDelete(p, rec, a) {
  const idx = (p.activities || []).findIndex(x => x.id === a.activity);
  if (idx < 0) fail('not_found', 'no activity ' + a.activity);
  if (p.activities.length <= 1) fail('invalid_input', 'cannot delete the last remaining activity');
  const [removed] = p.activities.splice(idx, 1);
  let removedLinks = 0;
  for (const act of p.activities) {
    if (!Array.isArray(act.preds)) continue;
    const before = act.preds.length;
    act.preds = act.preds.filter(l => l.id !== a.activity);
    removedLinks += before - act.preds.length;
  }
  return {
    target: removed.id,
    changes: [formatDiff('activity', { id: removed.id, name: removed.name }, null)],
    summary: 'deleted ' + removed.id + ' (' + removedLinks + ' links removed)',
    result: { deleted: removed.id, removedLinks, activities: p.activities.length },
  };
}

function opActivityDissolve(p, rec, a) {
  const idx = (p.activities || []).findIndex(x => x.id === a.activity);
  if (idx < 0) fail('not_found', 'no activity ' + a.activity);
  if (p.activities.length <= 1) fail('invalid_input', 'cannot dissolve the last remaining activity');
  const [removed] = p.activities.splice(idx, 1);
  const incoming = Array.isArray(removed.preds) ? removed.preds : [];
  let addedLinks = 0;
  let removedLinks = 0;
  for (const act of p.activities) {
    if (!Array.isArray(act.preds)) continue;
    const matched = act.preds.filter(l => l.id === a.activity);
    if (!matched.length) continue;
    act.preds = act.preds.filter(l => l.id !== a.activity);
    removedLinks += matched.length;
    for (const outLink of matched) {
      for (const inLink of incoming) {
        if (inLink.id === act.id) continue;
        if (act.preds.some(x => x.id === inLink.id && (x.type || 'FS') === (inLink.type || 'FS'))) continue;
        act.preds.push({
          id: inLink.id,
          type: inLink.type || outLink.type || 'FS',
          lag: (inLink.lag || 0) + (outLink.lag || 0),
        });
        addedLinks++;
      }
    }
  }
  return {
    target: removed.id,
    changes: [formatDiff('dissolve', { id: removed.id, preds: incoming.length }, { addedLinks, removedLinks })],
    summary: 'dissolved ' + removed.id + ' (+' + addedLinks + ' links, -' + removedLinks + ' links)',
    result: { dissolved: removed.id, addedLinks, removedLinks, activities: p.activities.length },
  };
}

function opAssignmentSet(p, rec, a) {
  const act = findAct(p, a.activity);
  if (!(p.resources || []).some(r => r.id === a.resource)) fail('not_found', 'no resource ' + a.resource);
  if (!act.req || typeof act.req !== 'object') act.req = {};
  if (!act.assignments || typeof act.assignments !== 'object') act.assignments = {};
  const prevUnits = act.req[a.resource] ?? 0;
  const prevMeta = act.assignments[a.resource] ? { ...act.assignments[a.resource] } : {};
  const nextMeta = { ...prevMeta };
  const changes = [];
  if (a.units !== undefined) {
    if (a.units < 0) fail('invalid_input', 'units must be >= 0');
    act.req[a.resource] = a.units;
    nextMeta.units = a.units;
    if (prevUnits !== a.units) changes.push(formatDiff('units', prevUnits, a.units));
  } else if (act.req[a.resource] === undefined) {
    act.req[a.resource] = 1;
    nextMeta.units = 1;
    changes.push(formatDiff('units', 0, 1));
  }
  for (const k of ['curve', 'lag', 'rateSource', 'costPerUnit', 'remUnits', 'actUnits']) {
    if (a[k] !== undefined && prevMeta[k] !== a[k]) {
      nextMeta[k] = a[k];
      changes.push(formatDiff(k, prevMeta[k], a[k]));
    }
  }
  act.assignments[a.resource] = nextMeta;
  return {
    target: act.id + ' / ' + a.resource,
    changes,
    summary: changes.map(c => c.field + ': ' + c.after).join(', ') || 'no change',
    result: { activity: act.id, resource: a.resource, assignment: nextMeta, changes },
  };
}

function opAssignmentAdd(p, rec, a) {
  const act = findAct(p, a.activity);
  if (!(p.resources || []).some(r => r.id === a.resource)) fail('not_found', 'no resource ' + a.resource);
  if (!act.req || typeof act.req !== 'object') act.req = {};
  if (act.req[a.resource] > 0) fail('invalid_input', 'resource ' + a.resource + ' is already assigned to ' + a.activity);
  const units = a.units !== undefined ? a.units : 1;
  if (units <= 0) fail('invalid_input', 'units must be > 0');
  act.req[a.resource] = units;
  if (!act.assignments || typeof act.assignments !== 'object') act.assignments = {};
  const meta = {
    units,
    ...(a.curve ? { curve: a.curve } : {}),
    ...(a.lag !== undefined ? { lag: a.lag } : {}),
    ...(a.rateSource ? { rateSource: a.rateSource } : {}),
  };
  act.assignments[a.resource] = meta;
  return {
    target: act.id + ' / ' + a.resource,
    changes: [formatDiff('assignment', null, meta)],
    summary: 'assigned ' + a.resource + ' (' + units + ' u/d) to ' + act.id,
    result: { activity: act.id, resource: a.resource, assignment: meta },
  };
}

function opAssignmentRemove(p, rec, a) {
  const act = findAct(p, a.activity);
  const had = Boolean((act.req && act.req[a.resource] !== undefined) || (act.assignments && act.assignments[a.resource]));
  if (!had) fail('not_found', 'resource ' + a.resource + ' is not assigned to ' + a.activity);
  const prev = { units: act.req ? act.req[a.resource] : 0, ...(act.assignments ? act.assignments[a.resource] : {}) };
  if (act.req) delete act.req[a.resource];
  if (act.assignments) delete act.assignments[a.resource];
  return {
    target: act.id + ' / ' + a.resource,
    changes: [formatDiff('assignment', prev, null)],
    summary: 'removed ' + a.resource + ' from ' + act.id,
    result: { activity: act.id, resource: a.resource, removed: true },
  };
}

function opCalendarDay(p, rec, a) {
  const cal = p.calendars && p.calendars[a.calendar];
  if (!cal) fail('not_found', 'no calendar ' + a.calendar);
  const dayOffset = daysBetween(rec.startDate, a.date);
  const nonWork = new Set(cal.exceptions || []);
  const work = new Set(cal.workExceptions || []);
  const wasNonWork = nonWork.has(dayOffset);
  const wasWork = work.has(dayOffset);
  if (a.working) {
    nonWork.delete(dayOffset);
    work.add(dayOffset);
  } else {
    work.delete(dayOffset);
    nonWork.add(dayOffset);
  }
  const exceptions = [...nonWork].sort((x, y) => x - y);
  const workExceptions = [...work].sort((x, y) => x - y);
  p.calendars[a.calendar] = E.makeCalendar(cal.id, cal.name, cal.week, cal.day0, cal.horizon, { nonWorkDays: exceptions, workDays: workExceptions });
  return {
    target: a.calendar + ' @ ' + a.date,
    changes: [formatDiff('working', wasWork ? true : wasNonWork ? false : null, a.working)],
    summary: a.date + ' -> ' + (a.working ? 'working' : 'non-working'),
    result: { calendar: a.calendar, date: a.date, dayOffset, working: a.working, exceptions, workExceptions },
  };
}

function opCalendarWeekday(p, rec, a) {
  const cal = p.calendars && p.calendars[a.calendar];
  if (!cal) fail('not_found', 'no calendar ' + a.calendar);
  const idx = WEEKDAYS.indexOf(String(a.weekday).toLowerCase());
  if (idx < 0) fail('invalid_input', 'weekday must be one of ' + WEEKDAYS.join(', '));
  const week = [...(cal.week || [1, 1, 1, 1, 1, 0, 0])];
  const before = Boolean(week[idx]);
  week[idx] = a.working ? 1 : 0;
  p.calendars[a.calendar] = E.makeCalendar(cal.id, cal.name, week, cal.day0, cal.horizon, { nonWorkDays: cal.exceptions || [], workDays: cal.workExceptions || [] });
  return {
    target: a.calendar + ' / ' + a.weekday,
    changes: [formatDiff(a.weekday, before, a.working)],
    summary: a.weekday + ': ' + (before ? 'work' : 'off') + ' -> ' + (a.working ? 'work' : 'off'),
    result: { calendar: a.calendar, weekday: a.weekday, working: a.working, week },
  };
}

function opStepAdd(p, rec, a) {
  const act = findAct(p, a.activity);
  if (!Array.isArray(act.steps)) act.steps = [];
  const stepId = a.stepId || ('S' + String(act.steps.length + 1).padStart(2, '0'));
  if (act.steps.some(s => s.id === stepId)) fail('invalid_input', 'step ' + stepId + ' already exists on ' + act.id);
  const step = {
    id: stepId,
    name: a.name,
    weight: a.weight !== undefined ? a.weight : 1,
    complete: Boolean(a.complete),
    pctComplete: a.complete ? 100 : (a.pctComplete ?? 0),
  };
  act.steps.push(step);
  return {
    target: act.id + ' / ' + step.id,
    changes: [formatDiff('step', null, step)],
    summary: 'added step ' + step.id + ' (' + step.name + ')',
    result: { activity: act.id, step, steps: act.steps.length, weightedPct: weightedStepPct(act.steps) },
  };
}

function opStepSet(p, rec, a) {
  const act = findAct(p, a.activity);
  const step = (act.steps || []).find(s => s.id === a.stepId);
  if (!step) fail('not_found', 'no step ' + a.stepId + ' on ' + act.id);
  const changes = [];
  for (const k of ['name', 'weight', 'complete', 'pctComplete']) {
    if (a[k] !== undefined && step[k] !== a[k]) {
      changes.push(formatDiff(k, step[k], a[k]));
      step[k] = a[k];
    }
  }
  if (a.complete === true && step.pctComplete !== 100) {
    changes.push(formatDiff('pctComplete', step.pctComplete, 100));
    step.pctComplete = 100;
  }
  return {
    target: act.id + ' / ' + step.id,
    changes,
    summary: changes.map(c => c.field + ': ' + c.after).join(', ') || 'no change',
    result: { activity: act.id, step, weightedPct: weightedStepPct(act.steps) },
  };
}

function opStepDelete(p, rec, a) {
  const act = findAct(p, a.activity);
  if (!Array.isArray(act.steps)) fail('not_found', 'no step ' + a.stepId + ' on ' + act.id);
  const idx = act.steps.findIndex(s => s.id === a.stepId);
  if (idx < 0) fail('not_found', 'no step ' + a.stepId + ' on ' + act.id);
  const [removed] = act.steps.splice(idx, 1);
  return {
    target: act.id + ' / ' + removed.id,
    changes: [formatDiff('step', removed, null)],
    summary: 'deleted step ' + removed.id,
    result: { activity: act.id, deleted: removed.id, steps: act.steps.length, weightedPct: weightedStepPct(act.steps) },
  };
}

function opProgressUpdate(p, rec, a) {
  const act = findAct(p, a.activity);
  const prev = {
    status: act.status || 'not_started',
    remDur: act.remDur ?? act.dur,
    pctComplete: act.pctComplete ?? 0,
    actStart: act.actStart ?? null,
    actFinish: act.actFinish ?? null,
  };
  const changes = [];
  if (a.status !== undefined && a.status !== prev.status) {
    act.status = a.status;
    changes.push(formatDiff('status', prev.status, a.status));
  }
  if (a.remDur !== undefined) {
    const nextRem = Math.max(0, Math.round(a.remDur));
    if (nextRem !== prev.remDur) {
      act.remDur = nextRem;
      changes.push(formatDiff('remDur', prev.remDur, nextRem));
    }
  }
  if (a.pctComplete !== undefined) {
    const nextPct = Math.max(0, Math.min(100, a.pctComplete));
    if (nextPct !== prev.pctComplete) {
      act.pctComplete = nextPct;
      changes.push(formatDiff('pct', prev.pctComplete, nextPct));
    }
  }
  if (a.actStart !== undefined && a.actStart !== prev.actStart) {
    act.actStart = a.actStart;
    changes.push(formatDiff('actStart', prev.actStart, a.actStart));
  }
  if (a.actFinish !== undefined && a.actFinish !== prev.actFinish) {
    act.actFinish = a.actFinish;
    changes.push(formatDiff('actFinish', prev.actFinish, a.actFinish));
  }
  if (act.pctComplete === 100 && act.status !== 'complete') {
    act.status = 'complete';
    act.remDur = 0;
  } else if (act.pctComplete > 0 && (!act.status || act.status === 'not_started')) {
    act.status = 'in_progress';
  }
  if (a.dataDate) rec.dataDate = a.dataDate;
  const progress = {
    status: act.status || 'not_started',
    remDur: act.remDur ?? act.dur,
    pctComplete: act.pctComplete ?? 0,
    actStart: act.actStart ?? null,
    actFinish: act.actFinish ?? null,
  };
  return {
    target: act.id,
    changes,
    summary: changes.map(c => c.field + ': ' + c.before + ' -> ' + c.after).join(', ') || 'no change',
    result: { activity: act.id, progress, changes },
  };
}

function opProgressApplyActuals(p, rec, a) {
  const dd = a.dataDate || rec.dataDate || rec.startDate;
  const ddOffset = daysBetween(rec.startDate, dd);
  const cpm = plan(p, 'cpm', rec);
  const updated = [];
  for (const act of p.activities || []) {
    if (act.status === 'complete') continue;
    const es = cpm.es ? (cpm.es[act.id] ?? 0) : 0;
    const ef = cpm.ef ? (cpm.ef[act.id] ?? (es + act.dur)) : (es + act.dur);
    if (es >= ddOffset) continue;
    if (ef <= ddOffset) {
      act.status = 'complete';
      act.actStart = act.actStart || dateOf(rec, es);
      act.actFinish = dateOf(rec, Math.max(es, ef - 1));
      act.remDur = 0;
      act.pctComplete = 100;
      updated.push({ id: act.id, status: 'complete', remDur: 0, pctComplete: 100 });
    } else {
      const elapsed = Math.max(1, ddOffset - es);
      const rem = Math.max(0, act.dur - elapsed);
      const pct = act.dur > 0 ? Math.min(99, Math.round((elapsed / act.dur) * 100)) : 100;
      act.status = 'in_progress';
      act.actStart = act.actStart || dateOf(rec, es);
      act.remDur = rem;
      act.pctComplete = pct;
      updated.push({ id: act.id, status: 'in_progress', remDur: rem, pctComplete: pct });
    }
  }
  rec.dataDate = dd;
  return {
    target: dd,
    changes: [formatDiff('dataDate', rec.dataDate, dd), formatDiff('updatedCount', 0, updated.length)],
    summary: 'applied actuals to ' + dd + ' (' + updated.length + ' activities updated)',
    result: { dataDate: dd, updatedCount: updated.length, updated },
  };
}

function opBaselineList(p) {
  const bl = ensureBaselines(p);
  return {
    target: 'baselines',
    changes: [],
    summary: bl.items.length + ' baseline(s)',
    result: {
      slots: { ...bl.slots },
      baselines: bl.items.map(b => ({
        id: b.id,
        name: b.name,
        type: b.type || 'Initial Planning',
        createdAt: b.createdAt,
        activities: (b.activities || []).length,
      })),
    },
  };
}

function opBaselineAssign(p, rec, a) {
  const bl = ensureBaselines(p);
  if (!BASELINE_SLOTS.includes(a.slot)) fail('invalid_input', 'slot must be one of ' + BASELINE_SLOTS.join(', '));
  let targetId = a.baselineId ?? null;
  if (targetId !== null) {
    let found = bl.items.find(b => b.id === targetId);
    if (!found && a.snapshot) {
      found = {
        id: targetId,
        name: a.name || targetId,
        type: a.type || 'Customer Sign-off',
        createdAt: new Date().toISOString(),
        activities: snapshotActivities(p, rec),
      };
      bl.items.push(found);
    }
    if (!found) fail('not_found', 'no baseline ' + targetId);
  }
  const before = bl.slots[a.slot];
  bl.slots[a.slot] = targetId;
  return {
    target: a.slot + ' -> ' + (targetId || 'none'),
    changes: [formatDiff(a.slot, before, targetId)],
    summary: 'slot ' + a.slot + ': ' + (before || 'none') + ' -> ' + (targetId || 'none'),
    result: { slot: a.slot, baselineId: targetId, slots: { ...bl.slots } },
  };
}

function opBaselineUpdate(p, rec, a) {
  const bl = ensureBaselines(p);
  let item = bl.items.find(b => b.id === a.baselineId);
  const current = snapshotActivities(p, rec);
  if (!item) {
    if (!a.create) fail('not_found', 'no baseline ' + a.baselineId + ' (pass create: true to snapshot)');
    item = {
      id: a.baselineId,
      name: a.name || a.baselineId,
      type: a.type || 'Updated Baseline',
      createdAt: new Date().toISOString(),
      activities: [],
    };
    if (!a.dryRun) bl.items.push(item);
  }
  const addNew = a.addNew !== false;
  const deleteRemoved = a.deleteRemoved === true;
  const updateDates = a.updateDates !== false;
  const updateAssignments = a.updateAssignments !== false;
  const prevById = new Map((item.activities || []).map(x => [x.id, x]));
  const currById = new Map(current.map(x => [x.id, x]));
  const nextList = [];
  const diffs = [];
  let added = 0;
  let modified = 0;
  let deleted = 0;

  for (const c of current) {
    const prev = prevById.get(c.id);
    if (!prev) {
      if (addNew) {
        nextList.push(c);
        added++;
        diffs.push({ activity: c.id, action: 'add', detail: 'dur=' + c.dur });
      }
      continue;
    }
    const merged = { ...prev };
    let changed = false;
    if (updateDates && (prev.dur !== c.dur || prev.es !== c.es || prev.ef !== c.ef)) {
      merged.dur = c.dur;
      merged.es = c.es;
      merged.ef = c.ef;
      changed = true;
    }
    if (updateAssignments && JSON.stringify(prev.req || {}) !== JSON.stringify(c.req || {})) {
      merged.req = { ...c.req };
      changed = true;
    }
    if (changed) {
      modified++;
      diffs.push({ activity: c.id, action: 'modify', detail: 'dur ' + prev.dur + ' -> ' + merged.dur });
    }
    nextList.push(merged);
  }
  for (const prev of item.activities || []) {
    if (!currById.has(prev.id)) {
      if (deleteRemoved) {
        deleted++;
        diffs.push({ activity: prev.id, action: 'delete', detail: 'removed from schedule' });
      } else {
        nextList.push(prev);
      }
    }
  }
  if (!a.dryRun) {
    item.activities = nextList;
    item.updatedAt = new Date().toISOString();
  }
  return {
    target: a.baselineId,
    changes: [formatDiff('baseline', { count: (item.activities || []).length }, { added, modified, deleted })],
    summary: 'add: ' + added + ', mod: ' + modified + ', del: ' + deleted,
    result: { baselineId: a.baselineId, dryRun: Boolean(a.dryRun), added, modified, deleted, diffs },
  };
}

function matchWhere(act, cond) {
  const actual = act[cond.field];
  const val = cond.value;
  switch (cond.op) {
    case 'eq': return String(actual ?? '') === String(val ?? '');
    case 'neq': return String(actual ?? '') !== String(val ?? '');
    case 'gt': return Number(actual) > Number(val);
    case 'gte': return Number(actual) >= Number(val);
    case 'lt': return Number(actual) < Number(val);
    case 'lte': return Number(actual) <= Number(val);
    case 'contains': return String(actual ?? '').toLowerCase().includes(String(val ?? '').toLowerCase());
    case 'startsWith': return String(actual ?? '').toLowerCase().startsWith(String(val ?? '').toLowerCase());
    default: fail('invalid_input', 'unsupported where op ' + cond.op);
  }
}

function opGlobalChangeRun(p, rec, a) {
  const where = a.where || [];
  const thenOps = a.then || [];
  if (!thenOps.length) fail('invalid_input', 'globalchange requires at least one then action');
  const diffs = [];
  const warnings = [];
  let matched = 0;
  let updated = 0;
  for (const act of p.activities || []) {
    if (!where.every(c => matchWhere(act, c))) continue;
    matched++;
    let rowChanged = false;
    for (const step of thenOps) {
      const before = act[step.field];
      let after = before;
      if (step.field === 'cal' && p.calendars && !p.calendars[step.value]) {
        warnings.push(act.id + ': calendar ' + step.value + ' not found');
        continue;
      }
      if (step.op === 'set') after = step.value;
      else if (step.op === 'add') after = Math.max(0, Math.round(Number(before || 0) + Number(step.value || 0)));
      else if (step.op === 'multiply') after = Math.max(0, Math.round(Number(before || 0) * Number(step.value || 1)));
      else if (step.op === 'prefix') after = String(step.value ?? '') + String(before ?? '');
      else if (step.op === 'suffix') after = String(before ?? '') + String(step.value ?? '');
      else fail('invalid_input', 'unsupported then op ' + step.op);
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        if (!a.dryRun) act[step.field] = after;
        diffs.push({ activity: act.id, field: step.field, before: before ?? null, after });
        rowChanged = true;
      }
    }
    if (rowChanged) updated++;
  }
  return {
    target: a.name || 'global-change',
    changes: diffs.map(d => formatDiff(d.activity + '.' + d.field, d.before, d.after)),
    summary: updated + ' updated' + (warnings.length ? ', ' + warnings.length + ' warning' : ''),
    result: { name: a.name || 'global-change', dryRun: Boolean(a.dryRun), matched, updated, warnings, diffs },
  };
}

export const P6_CRUD_OPERATIONS = Object.freeze({
  'activity.set': opActivitySet,
  'activity.add': opActivityAdd,
  'activity.delete': opActivityDelete,
  'activity.dissolve': opActivityDissolve,
  'assignment.set': opAssignmentSet,
  'assignment.add': opAssignmentAdd,
  'assignment.remove': opAssignmentRemove,
  'calendar.day': opCalendarDay,
  'calendar.weekday': opCalendarWeekday,
  'step.add': opStepAdd,
  'step.set': opStepSet,
  'step.delete': opStepDelete,
  'progress.update': opProgressUpdate,
  'progress.applyactuals': opProgressApplyActuals,
  'baseline.list': opBaselineList,
  'baseline.assign': opBaselineAssign,
  'baseline.update': opBaselineUpdate,
  'globalchange.run': opGlobalChangeRun,
  ...ENTITY_CRUD_OPERATIONS,
  ...DICT_CRUD_OPERATIONS,
  ...ANALYSIS_CRUD_OPERATIONS,
});

const DIFF_ROW = out({ field: str('field name'), before: {}, after: {} }, ['field']);

function runMutating(opKey, args, ws, skipSave = false) {
  const { rec, p } = load(ws, args.project);
  const slvSnap = snapshotSlvModules(p, rec);
  const res = P6_CRUD_OPERATIONS[opKey](p, rec, args);
  restoreSlvModules(p, rec, slvSnap);
  if (!skipSave) saveProject(ws, args.project, rec, p);
  return { project: args.project, ...res.result };
}

export const p6CrudTools = [
  {
    name: 'solv.activity.set', since: SINCE, title: 'Set P6 activity fields', annotations: ann.STAGE,
    description: 'Update fields on an existing activity in a staged project (name, duration, WBS, calendar, task/duration/pct type, constraints, progress, notes, UDFs).',
    input: obj({
      project: PROJECT,
      activity: str('Activity id', { minLength: 1 }),
      name: str('Activity name', { minLength: 1, maxLength: 240 }),
      dur: int('Original duration in working days', { minimum: 0 }),
      wbs: str('WBS code', { maxLength: 120 }),
      cal: str('Calendar id', { minLength: 1, maxLength: 64 }),
      taskType: { type: 'string', enum: ['TT_Task', 'TT_Rsrc', 'TT_LOE', 'TT_Mile', 'TT_FinMile', 'TT_WBS'] },
      durationType: { type: 'string', enum: ['DT_FixedDUR2', 'DT_FixedDrtn', 'DT_FixedRate', 'DT_FixedQty'] },
      pctType: { type: 'string', enum: ['duration', 'physical', 'units'] },
      constraint: { type: 'string', enum: ['SNET', 'SNLT', 'FNET', 'FNLT', 'MSO', 'MFO', 'none'] },
      constraintDate: date('Constraint date YYYY-MM-DD'),
      remDur: int('Remaining duration in working days', { minimum: 0 }),
      pctComplete: num('Percent complete 0..100', { minimum: 0, maximum: 100 }),
      actStart: date('Actual start date YYYY-MM-DD'),
      actFinish: date('Actual finish date YYYY-MM-DD'),
      priority: int('Activity priority', { minimum: 0, maximum: 100 }),
      notes: str('Notebook / notes text', { maxLength: 4000 }),
      udf: { type: 'object', description: 'User-defined field key/value pairs' },
    }, ['project', 'activity']),
    output: out({ project: PROJECT, activity: str('activity id'), changes: arr(DIFF_ROW) }, ['project', 'activity', 'changes']),
    run: (a, { ws }) => runMutating('activity.set', a, ws),
  },
  {
    name: 'solv.activity.add', since: SINCE, title: 'Add P6 activity', annotations: ann.STAGE,
    description: 'Add a new activity with optional predecessors, resource assignments, calendar, WBS, and task type to a staged project.',
    input: obj({
      project: PROJECT,
      id: str('Unique activity id', { minLength: 1, maxLength: 64 }),
      name: str('Activity name', { minLength: 1, maxLength: 240 }),
      dur: int('Duration in working days', { minimum: 0, default: 1 }),
      wbs: str('WBS code', { maxLength: 120 }),
      cal: str('Calendar id', { minLength: 1, maxLength: 64 }),
      taskType: { type: 'string', enum: ['TT_Task', 'TT_Rsrc', 'TT_LOE', 'TT_Mile', 'TT_FinMile', 'TT_WBS'] },
      preds: arr(obj({ id: str('Predecessor activity id', { minLength: 1 }), type: { type: 'string', enum: ['FS', 'SS', 'FF', 'SF'], default: 'FS' }, lag: int('Lag in days', { default: 0 }) }, ['id']), 'Predecessor relationships'),
      req: { type: 'object', additionalProperties: num('Units per day', { minimum: 0 }), description: 'Resource requirements map { resourceId: units }' },
      notes: str('Activity notes', { maxLength: 4000 }),
    }, ['project', 'id', 'name']),
    output: out({ project: PROJECT, activity: str('new activity id'), activities: int('total activity count') }, ['project', 'activity', 'activities']),
    run: (a, { ws }) => runMutating('activity.add', a, ws),
  },
  {
    name: 'solv.activity.delete', since: SINCE, title: 'Delete P6 activity', annotations: ann.STAGE,
    description: 'Delete an activity from a staged project and remove dangling predecessor links referencing it.',
    input: obj({ project: PROJECT, activity: str('Activity id to delete', { minLength: 1 }) }, ['project', 'activity']),
    output: out({ project: PROJECT, deleted: str('deleted activity id'), removedLinks: int('dangling links removed'), activities: int('remaining activities') }, ['project', 'deleted', 'activities']),
    run: (a, { ws }) => runMutating('activity.delete', a, ws),
  },
  {
    name: 'solv.activity.dissolve', since: SINCE, title: 'Dissolve P6 activity', annotations: ann.STAGE,
    description: 'Dissolve an activity like Primavera P6: remove it while re-linking its predecessors directly to its successors.',
    input: obj({ project: PROJECT, activity: str('Activity id to dissolve', { minLength: 1 }) }, ['project', 'activity']),
    output: out({ project: PROJECT, dissolved: str('dissolved activity id'), addedLinks: int('re-linked relationships added'), removedLinks: int('old links removed'), activities: int('remaining activities') }, ['project', 'dissolved', 'addedLinks', 'activities']),
    run: (a, { ws }) => runMutating('activity.dissolve', a, ws),
  },
  {
    name: 'solv.assignment.set', since: SINCE, title: 'Set P6 resource assignment', annotations: ann.STAGE,
    description: 'Update units, resource curve, lag, rate source, or remaining/actual units on an activity resource assignment.',
    input: obj({
      project: PROJECT,
      activity: str('Activity id', { minLength: 1 }),
      resource: str('Resource id', { minLength: 1 }),
      units: num('Units per day', { minimum: 0 }),
      curve: str('Resource curve code (e.g. LINEAR, BELL, FRONT, BACK, TRAP)', { maxLength: 32 }),
      lag: num('Assignment lag in days'),
      rateSource: { type: 'string', enum: ['resource', 'role', 'override'] },
      costPerUnit: num('Override cost per unit', { minimum: 0 }),
      remUnits: num('Remaining units', { minimum: 0 }),
      actUnits: num('Actual units', { minimum: 0 }),
    }, ['project', 'activity', 'resource']),
    output: out({ project: PROJECT, activity: str('activity id'), resource: str('resource id'), assignment: { type: 'object' }, changes: arr(DIFF_ROW) }, ['project', 'activity', 'resource', 'changes']),
    run: (a, { ws }) => runMutating('assignment.set', a, ws),
  },
  {
    name: 'solv.assignment.add', since: SINCE, title: 'Add P6 resource assignment', annotations: ann.STAGE,
    description: 'Assign a resource to an activity with units per day and optional curve, lag, and rate source.',
    input: obj({
      project: PROJECT,
      activity: str('Activity id', { minLength: 1 }),
      resource: str('Resource id', { minLength: 1 }),
      units: num('Units per day', { minimum: 0.01, default: 1 }),
      curve: str('Resource curve code', { maxLength: 32 }),
      lag: num('Assignment lag in days'),
      rateSource: { type: 'string', enum: ['resource', 'role', 'override'] },
    }, ['project', 'activity', 'resource']),
    output: out({ project: PROJECT, activity: str('activity id'), resource: str('resource id'), assignment: { type: 'object' } }, ['project', 'activity', 'resource', 'assignment']),
    run: (a, { ws }) => runMutating('assignment.add', a, ws),
  },
  {
    name: 'solv.assignment.remove', since: SINCE, title: 'Remove P6 resource assignment', annotations: ann.STAGE,
    description: 'Remove an assigned resource from an activity.',
    input: obj({ project: PROJECT, activity: str('Activity id', { minLength: 1 }), resource: str('Resource id', { minLength: 1 }) }, ['project', 'activity', 'resource']),
    output: out({ project: PROJECT, activity: str('activity id'), resource: str('resource id'), removed: { type: 'boolean' } }, ['project', 'activity', 'resource', 'removed']),
    run: (a, { ws }) => runMutating('assignment.remove', a, ws),
  },
  {
    name: 'solv.calendar.day', since: SINCE, title: 'Set P6 calendar date exception', annotations: ann.STAGE,
    description: 'Mark a specific calendar date as a non-working holiday or a working-day exception.',
    input: obj({
      project: PROJECT,
      calendar: str('Calendar id', { minLength: 1 }),
      date: date('Exception date YYYY-MM-DD'),
      working: bool('True for working override, false for holiday/non-working'),
      hours: num('Optional work hours for the day', { minimum: 0, maximum: 24 }),
    }, ['project', 'calendar', 'date', 'working']),
    output: out({ project: PROJECT, calendar: str('calendar id'), date: date('date'), dayOffset: int('day offset'), working: { type: 'boolean' }, exceptions: arr({ type: 'integer' }), workExceptions: arr({ type: 'integer' }) }, ['project', 'calendar', 'date', 'working']),
    run: (a, { ws }) => runMutating('calendar.day', a, ws),
  },
  {
    name: 'solv.calendar.weekday', since: SINCE, title: 'Set P6 calendar weekday rule', annotations: ann.STAGE,
    description: 'Toggle a weekday (mon..sun) as working or non-working on a project calendar.',
    input: obj({
      project: PROJECT,
      calendar: str('Calendar id', { minLength: 1 }),
      weekday: { type: 'string', enum: WEEKDAYS, description: 'Weekday name mon..sun' },
      working: bool('True for working weekday, false for off day'),
      hours: num('Optional shift hours', { minimum: 0, maximum: 24 }),
    }, ['project', 'calendar', 'weekday', 'working']),
    output: out({ project: PROJECT, calendar: str('calendar id'), weekday: str('weekday'), working: { type: 'boolean' }, week: arr({ type: 'integer' }) }, ['project', 'calendar', 'weekday', 'working', 'week']),
    run: (a, { ws }) => runMutating('calendar.weekday', a, ws),
  },
  {
    name: 'solv.step.add', since: SINCE, title: 'Add P6 activity step', annotations: ann.STAGE,
    description: 'Add a weighted activity step to an activity and compute weighted physical percent complete.',
    input: obj({
      project: PROJECT,
      activity: str('Activity id', { minLength: 1 }),
      stepId: str('Optional step id', { minLength: 1, maxLength: 32 }),
      name: str('Step name', { minLength: 1, maxLength: 200 }),
      weight: num('Step weight', { minimum: 0, default: 1 }),
      complete: bool('Whether step is complete', false),
      pctComplete: num('Step percent complete 0..100', { minimum: 0, maximum: 100, default: 0 }),
    }, ['project', 'activity', 'name']),
    output: out({ project: PROJECT, activity: str('activity id'), step: { type: 'object' }, steps: int('step count'), weightedPct: num('weighted step percent complete') }, ['project', 'activity', 'step', 'steps']),
    run: (a, { ws }) => runMutating('step.add', a, ws),
  },
  {
    name: 'solv.step.set', since: SINCE, title: 'Update P6 activity step', annotations: ann.STAGE,
    description: 'Update name, weight, completion flag, or percent complete on an activity step.',
    input: obj({
      project: PROJECT,
      activity: str('Activity id', { minLength: 1 }),
      stepId: str('Step id', { minLength: 1 }),
      name: str('Step name', { minLength: 1, maxLength: 200 }),
      weight: num('Step weight', { minimum: 0 }),
      complete: bool('Whether step is complete'),
      pctComplete: num('Step percent complete 0..100', { minimum: 0, maximum: 100 }),
    }, ['project', 'activity', 'stepId']),
    output: out({ project: PROJECT, activity: str('activity id'), step: { type: 'object' }, weightedPct: num('weighted step percent complete') }, ['project', 'activity', 'step', 'weightedPct']),
    run: (a, { ws }) => runMutating('step.set', a, ws),
  },
  {
    name: 'solv.step.delete', since: SINCE, title: 'Delete P6 activity step', annotations: ann.STAGE,
    description: 'Delete a step from an activity and recompute weighted step percent complete.',
    input: obj({ project: PROJECT, activity: str('Activity id', { minLength: 1 }), stepId: str('Step id', { minLength: 1 }) }, ['project', 'activity', 'stepId']),
    output: out({ project: PROJECT, activity: str('activity id'), deleted: str('deleted step id'), steps: int('remaining steps'), weightedPct: num('weighted step percent complete') }, ['project', 'activity', 'deleted', 'steps']),
    run: (a, { ws }) => runMutating('step.delete', a, ws),
  },
  {
    name: 'solv.progress.update', since: SINCE, title: 'Update P6 activity progress', annotations: ann.STAGE,
    description: 'Record actual start/finish dates, remaining duration, percent complete, status, and optional Data Date for an activity.',
    input: obj({
      project: PROJECT,
      activity: str('Activity id', { minLength: 1 }),
      status: { type: 'string', enum: ['not_started', 'in_progress', 'complete'] },
      actStart: date('Actual start date YYYY-MM-DD'),
      actFinish: date('Actual finish date YYYY-MM-DD'),
      remDur: int('Remaining duration in working days', { minimum: 0 }),
      pctComplete: num('Percent complete 0..100', { minimum: 0, maximum: 100 }),
      dataDate: date('Optional updated project Data Date YYYY-MM-DD'),
    }, ['project', 'activity']),
    output: out({ project: PROJECT, activity: str('activity id'), progress: { type: 'object' }, changes: arr(DIFF_ROW) }, ['project', 'activity', 'progress', 'changes']),
    run: (a, { ws }) => runMutating('progress.update', a, ws),
  },
  {
    name: 'solv.progress.applyactuals', since: SINCE, title: 'Apply P6 actuals to Data Date', annotations: ann.STAGE,
    description: 'Advance the project Data Date and auto-update actual starts, finishes, remaining durations, and percent complete up to the Data Date.',
    input: obj({
      project: PROJECT,
      dataDate: date('New Data Date YYYY-MM-DD'),
    }, ['project', 'dataDate']),
    output: out({ project: PROJECT, dataDate: date('applied data date'), updatedCount: int('activities updated'), updated: arr({ type: 'object' }) }, ['project', 'dataDate', 'updatedCount']),
    run: (a, { ws }) => runMutating('progress.applyactuals', a, ws),
  },
  {
    name: 'solv.baseline.list', since: SINCE, title: 'List P6 baselines and slots', annotations: ann.RO,
    description: 'List all stored baselines on a staged project and the 4 assigned slots (project, primary, secondary, tertiary).',
    input: obj({ project: PROJECT }, ['project']),
    output: out({ project: PROJECT, slots: { type: 'object' }, baselines: arr({ type: 'object' }) }, ['project', 'slots', 'baselines']),
    run: (a, { ws }) => runMutating('baseline.list', a, ws, true),
  },
  {
    name: 'solv.baseline.assign', since: SINCE, title: 'Assign P6 baseline slot', annotations: ann.STAGE,
    description: 'Assign a stored baseline (or snapshot the current schedule) to one of the 4 P6 baseline slots: project, primary, secondary, or tertiary.',
    input: obj({
      project: PROJECT,
      slot: { type: 'string', enum: BASELINE_SLOTS },
      baselineId: { type: ['string', 'null'], description: 'Baseline id to assign, or null to clear the slot' },
      snapshot: bool('Create the baseline snapshot from the current schedule if it does not exist yet', false),
      name: str('Optional baseline display name when snapshotting', { maxLength: 120 }),
      type: str('Optional baseline type label', { maxLength: 80 }),
    }, ['project', 'slot']),
    output: out({ project: PROJECT, slot: str('slot'), baselineId: { type: ['string', 'null'] }, slots: { type: 'object' } }, ['project', 'slot', 'slots']),
    run: (a, { ws }) => runMutating('baseline.assign', a, ws),
  },
  {
    name: 'solv.baseline.update', since: SINCE, title: 'Selectively update P6 baseline', annotations: ann.STAGE,
    description: 'Update a stored baseline from the current schedule with selective options (addNew, deleteRemoved, updateDates, updateAssignments) and dry-run diff preview.',
    input: obj({
      project: PROJECT,
      baselineId: str('Baseline id to update', { minLength: 1, maxLength: 64 }),
      create: bool('Create the baseline if it does not exist yet', false),
      name: str('Baseline name when creating', { maxLength: 120 }),
      type: str('Baseline type label', { maxLength: 80 }),
      addNew: bool('Include newly added activities', true),
      deleteRemoved: bool('Delete activities removed from current schedule', false),
      updateDates: bool('Update durations and dates on matching activities', true),
      updateAssignments: bool('Update resource assignments on matching activities', true),
      dryRun: bool('Preview diff counts without writing', false),
    }, ['project', 'baselineId']),
    output: out({ project: PROJECT, baselineId: str('baseline id'), dryRun: { type: 'boolean' }, added: int('added count'), modified: int('modified count'), deleted: int('deleted count'), diffs: arr({ type: 'object' }) }, ['project', 'baselineId', 'added', 'modified', 'deleted']),
    run: (a, { ws }) => runMutating('baseline.update', a, ws, Boolean(a.dryRun)),
  },
  {
    name: 'solv.globalchange.run', since: SINCE, title: 'Run P6 Global Change rule', annotations: ann.STAGE,
    description: 'Evaluate a P6 Global Change (Where filter + Then actions) across activities with optional dry-run preview.',
    input: obj({
      project: PROJECT,
      name: str('Global change rule name', { default: 'Global Change', maxLength: 120 }),
      where: arr(obj({
        field: str('Activity field (id, name, wbs, cal, dur, status, priority)', { minLength: 1 }),
        op: { type: 'string', enum: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'contains', 'startsWith'] },
        value: {},
      }, ['field', 'op']), 'Filter conditions (ANDed)'),
      then: arr(obj({
        field: str('Activity field to update (dur, cal, wbs, priority, notes, pctComplete, remDur, name)', { minLength: 1 }),
        op: { type: 'string', enum: ['set', 'add', 'multiply', 'prefix', 'suffix'] },
        value: {},
      }, ['field', 'op']), 'Actions to apply', { minItems: 1 }),
      dryRun: bool('Preview matched and updated activities without writing', false),
    }, ['project', 'then']),
    output: out({ project: PROJECT, name: str('rule name'), dryRun: { type: 'boolean' }, matched: int('matched activities'), updated: int('updated activities'), warnings: arr({ type: 'string' }), diffs: arr({ type: 'object' }) }, ['project', 'name', 'matched', 'updated']),
    run: (a, { ws }) => runMutating('globalchange.run', a, ws, Boolean(a.dryRun)),
  },
  ...buildEntityCrudTools(runMutating),
  ...buildDictCrudTools(runMutating),
  ...buildAnalysisExportTools(runMutating),
];

export const P6_CRUD_TOOL_NAMES = Object.freeze(p6CrudTools.map(t => t.name));
