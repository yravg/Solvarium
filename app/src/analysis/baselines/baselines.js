import {
  activityBudgetCost,
  computeFullBaselineEvm,
  nextBaselineId,
  solveLiveDates,
  syncActivityBaselineFields,
} from './baselineSync.ts';
import { effectiveActualCost, effectivePct, normalizeStatus } from '../progress/progressModel.ts';

export const BASELINE_SLOTS = ['project', 'primary', 'secondary', 'tertiary'];
export const BASELINE_TYPES = [
  'Contract Baseline',
  'Mid-Project Status',
  'Weekly Snapshot',
  'Scenario Study',
  'Customer Sign-Off',
];

const num = (v) => (Number.isFinite(+v) ? +v : 0);

function snapActivity(a, live, rates) {
  const dur = num(a.dur ?? a.origDur ?? 0);
  const start = live && a.id in live.starts ? live.starts[a.id] : num(a.es ?? a.start ?? 0);
  const finish = live && a.id in live.finishes ? live.finishes[a.id] : num(a.ef ?? a.finish ?? (start + dur));
  const rem = a.remain != null && Number.isFinite(+a.remain) ? +a.remain : (a.remDur != null && Number.isFinite(+a.remDur) ? +a.remDur : dur);
  const ac = effectiveActualCost(a, null);
  return {
    id: a.id,
    name: a.name || a.id,
    wbs: a.wbs || '1.0',
    dur,
    remDur: rem,
    start,
    finish,
    cost: activityBudgetCost(a, rates),
    status: normalizeStatus(a),
    pct: effectivePct(a),
    actStart: a.actStart ?? null,
    actFinish: a.actFinish ?? null,
    actualCost: ac > 0 ? ac : null,
    asg: Array.isArray(a.asg) ? a.asg.map((g) => ({ ...g })) : [],
  };
}

export function readBaselines(project) {
  const raw = (project && project.ext && project.ext.F209) || null;
  const list = Array.isArray(raw && raw.list) ? raw.list : [];
  const slots = {
    project: (raw && raw.slots && raw.slots.project) || (list[0] ? list[0].id : null),
    primary: (raw && raw.slots && raw.slots.primary) || null,
    secondary: (raw && raw.slots && raw.slots.secondary) || null,
    tertiary: (raw && raw.slots && raw.slots.tertiary) || null,
  };
  const evmSlot = BASELINE_SLOTS.includes(raw && raw.evmSlot) ? raw.evmSlot : 'project';
  return { list, slots, evmSlot };
}

function writeF209(project, nextF209) {
  return syncActivityBaselineFields({ ...project, ext: { ...(project.ext || {}), F209: nextF209 } });
}

export function snapshotProject(project, opts = {}) {
  const live = solveLiveDates(project);
  const rates = Object.fromEntries((project.resources || []).map((r) => [r.id, num(r.rate)]));
  const acts = (project.activities || []).map((a) => snapActivity(a, live, rates));
  const maxFinish = acts.reduce((m, a) => Math.max(m, a.finish), 0);
  const bcws = acts.reduce((s, a) => s + a.cost, 0);
  const id = opts.id || `BL-${String(opts.seq || 0).padStart(2, '0')}`;
  return {
    id,
    name: opts.name || `${project.code || project.name || 'Project'} — ${id}`,
    type: BASELINE_TYPES.includes(opts.type) ? opts.type : BASELINE_TYPES[0],
    dataDate: opts.dataDateIso || String(project.dataDate || 0),
    dataDateDay: num(project.dataDate),
    finishDay: maxFinish,
    activityCount: acts.length,
    bcws,
    activities: acts,
  };
}

export function addBaselineCopy(project, opts = {}) {
  const cur = readBaselines(project);
  const id = nextBaselineId(cur.list, opts.id);
  const bl = snapshotProject(project, { ...opts, id });
  const list = [...cur.list, bl];
  const slots = { ...cur.slots };
  if (!slots.project) slots.project = bl.id;
  return { project: writeF209(project, { ...cur, list, slots }), baseline: bl };
}

export function convertProjectToBaseline(project, sourceProject, opts = {}) {
  const cur = readBaselines(project);
  const id = nextBaselineId(cur.list, opts.id);
  const bl = snapshotProject(sourceProject || project, {
    ...opts,
    name: opts.name || `${(sourceProject && sourceProject.name) || 'Converted'} (Baseline)`,
    id,
  });
  const list = [...cur.list, bl];
  const slots = { ...cur.slots };
  if (!slots.project) slots.project = bl.id;
  return { project: writeF209(project, { ...cur, list, slots }), baseline: bl };
}

export function restoreBaselineToProject(project, blId) {
  const cur = readBaselines(project);
  const bl = cur.list.find((x) => x.id === blId);
  if (!bl) return { ok: false, error: 'Baseline not found: ' + blId };
  const byId = new Map(bl.activities.map((a) => [a.id, a]));
  const activities = (project.activities || []).map((a) => {
    const snap = byId.get(a.id);
    if (!snap) return a;
    const status = snap.status || 'NotStart';
    const pct = Number.isFinite(+snap.pct) ? +snap.pct : status === 'Complete' ? 100 : 0;
    const next = {
      ...a,
      dur: snap.dur,
      remDur: snap.remDur,
      es: snap.start,
      ef: snap.finish,
      status,
      done: status === 'Complete',
      pct,
      pctComplete: pct,
      percentComplete: pct,
      phys: pct,
      p6: { ...(a.p6 || {}), phys: pct, remain: snap.remDur },
    };
    if (status === 'NotStart') {
      delete next.remain;
      delete next.actStart;
      delete next.actFinish;
      delete next.actualStart;
      delete next.actualFinish;
    } else {
      next.remain = snap.remDur;
      if (snap.actStart != null) { next.actStart = snap.actStart; next.actualStart = snap.actStart; }
      else { delete next.actStart; delete next.actualStart; }
      if (snap.actFinish != null) { next.actFinish = snap.actFinish; next.actualFinish = snap.actFinish; }
      else { delete next.actFinish; delete next.actualFinish; }
    }
    if (snap.actualCost != null && Number.isFinite(+snap.actualCost)) {
      next.actualCost = +snap.actualCost;
      next.actCost = +snap.actualCost;
    } else {
      delete next.actualCost;
      delete next.actCost;
    }
    return next;
  });
  const restoredDd = bl.dataDateDay != null && Number.isFinite(+bl.dataDateDay) ? +bl.dataDateDay : project.dataDate;
  return { ok: true, project: { ...project, dataDate: restoredDd, activities }, baseline: bl };
}

export function deleteBaseline(project, blId) {
  const cur = readBaselines(project);
  const list = cur.list.filter((x) => x.id !== blId);
  const slots = { ...cur.slots };
  for (const s of BASELINE_SLOTS) if (slots[s] === blId) slots[s] = null;
  return { project: writeF209(project, { ...cur, list, slots }) };
}

export function assignBaselineSlot(project, slot, blId) {
  if (!BASELINE_SLOTS.includes(slot)) return { ok: false, error: 'Invalid slot: ' + slot };
  const cur = readBaselines(project);
  if (blId && !cur.list.some((x) => x.id === blId)) return { ok: false, error: 'Baseline not found: ' + blId };
  const slots = { ...cur.slots, [slot]: blId || null };
  return { ok: true, project: writeF209(project, { ...cur, slots }) };
}

export function setEvmBaselineSlot(project, slot) {
  if (!BASELINE_SLOTS.includes(slot)) return { ok: false, error: 'Invalid slot: ' + slot };
  const cur = readBaselines(project);
  return { ok: true, project: writeF209(project, { ...cur, evmSlot: slot }) };
}

export function previewUpdateBaseline(project, blId, options = {}) {
  const opts = { addNew: true, deleteRemoved: false, updateDates: true, updateAssignments: true, ...options };
  const cur = readBaselines(project);
  const bl = cur.list.find((x) => x.id === blId);
  if (!bl) return { ok: false, error: 'Baseline not found: ' + blId, rows: [] };
  const blMap = new Map(bl.activities.map((a) => [a.id, a]));
  const live = solveLiveDates(project);
  const rates = Object.fromEntries((project.resources || []).map((r) => [r.id, num(r.rate)]));
  const curActs = (project.activities || []).map((a) => snapActivity(a, live, rates));
  const curMap = new Map(curActs.map((a) => [a.id, a]));
  const rows = [];
  for (const a of curActs) {
    const old = blMap.get(a.id);
    if (!old) {
      rows.push({ id: a.id, action: 'Added', field: 'New Activity', before: '—', after: `${a.name} (${a.dur}d)`, selected: !!opts.addNew, snap: a });
      continue;
    }
    if (old.dur !== a.dur || old.remDur !== a.remDur) {
      rows.push({ id: a.id, action: 'Modified', field: 'Duration / Remaining', before: `${old.dur}d / ${old.remDur}d`, after: `${a.dur}d / ${a.remDur}d`, selected: !!opts.updateDates, snap: a });
    } else if (old.start !== a.start || old.finish !== a.finish) {
      rows.push({ id: a.id, action: 'Modified', field: 'Dates (Start / Finish)', before: `D${old.start}..D${old.finish}`, after: `D${a.start}..D${a.finish}`, selected: !!opts.updateDates, snap: a });
    } else if (old.cost !== a.cost) {
      rows.push({ id: a.id, action: 'Modified', field: 'Budgeted Cost', before: `$${old.cost}`, after: `$${a.cost}`, selected: !!opts.updateAssignments, snap: a });
    }
  }
  for (const old of bl.activities) {
    if (!curMap.has(old.id)) {
      rows.push({ id: old.id, action: 'Deleted', field: 'Removed Scope', before: old.name, after: 'Removed', selected: !!opts.deleteRemoved, snap: null });
    }
  }
  const counts = {
    added: rows.filter((r) => r.action === 'Added').length,
    modified: rows.filter((r) => r.action === 'Modified').length,
    deleted: rows.filter((r) => r.action === 'Deleted').length,
    selected: rows.filter((r) => r.selected).length,
  };
  return { ok: true, baseline: bl, rows, counts };
}

export function commitUpdateBaseline(project, blId, diffRows) {
  const cur = readBaselines(project);
  const idx = cur.list.findIndex((x) => x.id === blId);
  if (idx < 0) return { ok: false, error: 'Baseline not found: ' + blId };
  const bl = cur.list[idx];
  const map = new Map(bl.activities.map((a) => [a.id, { ...a }]));
  let applied = 0;
  for (const row of diffRows || []) {
    if (!row.selected) continue;
    applied++;
    if (row.action === 'Deleted') map.delete(row.id);
    else if (row.snap) map.set(row.id, { ...row.snap });
  }
  const activities = [...map.values()];
  const updated = {
    ...bl,
    activities,
    activityCount: activities.length,
    finishDay: activities.reduce((m, a) => Math.max(m, a.finish), 0),
    bcws: activities.reduce((s, a) => s + a.cost, 0),
  };
  const list = cur.list.slice();
  list[idx] = updated;
  return { ok: true, applied, baseline: updated, project: writeF209(project, { ...cur, list }) };
}

export function computeBaselineEvm(project, slotOverride) {
  return computeFullBaselineEvm(project, slotOverride);
}

export function baselineBarMetrics(project, slot = 'primary') {
  const cur = readBaselines(project);
  const blId = cur.slots[slot] || cur.slots.project;
  const bl = cur.list.find((x) => x.id === blId);
  if (!bl) return {};
  const blMap = new Map(bl.activities.map((a) => [a.id, a]));
  const live = solveLiveDates(project);
  const out = {};
  for (const a of project.activities || []) {
    const snap = blMap.get(a.id);
    if (!snap) continue;
    const es = a.id in live.starts ? live.starts[a.id] : num(a.es ?? a.start);
    const ef = a.id in live.finishes ? live.finishes[a.id] : num(a.ef ?? a.finish ?? (es + num(a.dur)));
    out[a.id] = {
      blStart: snap.start,
      blFinish: snap.finish,
      startVar: snap.start - es,
      finishVar: snap.finish - ef,
      durVar: snap.dur - num(a.dur),
    };
  }
  return out;
}
