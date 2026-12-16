export const BASELINE_SLOTS = ['project', 'primary', 'secondary', 'tertiary'];
export const BASELINE_TYPES = [
  'Contract Baseline',
  'Mid-Project Status',
  'Weekly Snapshot',
  'Scenario Study',
  'Customer Sign-Off',
];

const num = (v) => (Number.isFinite(+v) ? +v : 0);

function actCost(a) {
  const c = num(a.cost || a.fixedCost || a.budgetCost);
  if (c > 0) return c;
  const dur = Math.max(0, num(a.dur));
  const units = Object.values(a.req || {}).reduce((s, v) => s + num(v), 0);
  return Math.round(dur * Math.max(1, units) * 100);
}

function actPct(a) {
  if (a.status === 'Complete' || a.done) return 100;
  if (Number.isFinite(+a.pctComplete)) return Math.max(0, Math.min(100, +a.pctComplete));
  if (Number.isFinite(+a.pct)) return Math.max(0, Math.min(100, +a.pct));
  const orig = num(a.origDur || a.dur);
  const rem = Number.isFinite(+a.remDur) ? +a.remDur : orig;
  return orig > 0 ? Math.max(0, Math.min(100, Math.round(((orig - rem) / orig) * 100))) : 0;
}

function snapActivity(a) {
  const start = num(a.es ?? a.start ?? 0);
  const dur = num(a.dur ?? a.origDur ?? 0);
  const finish = num(a.ef ?? a.finish ?? (start + dur));
  return {
    id: a.id,
    name: a.name || a.id,
    wbs: a.wbs || '1.0',
    dur,
    remDur: Number.isFinite(+a.remDur) ? +a.remDur : dur,
    start,
    finish,
    cost: actCost(a),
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
  return { ...project, ext: { ...(project.ext || {}), F209: nextF209 } };
}

export function snapshotProject(project, opts = {}) {
  const acts = (project.activities || []).map(snapActivity);
  const maxFinish = acts.reduce((m, a) => Math.max(m, a.finish), 0);
  const bcws = acts.reduce((s, a) => s + a.cost, 0);
  const id = opts.id || `BL-${String(opts.seq || 0).padStart(2, '0')}`;
  return {
    id,
    name: opts.name || `${project.code || project.name || 'Project'} — ${id}`,
    type: BASELINE_TYPES.includes(opts.type) ? opts.type : BASELINE_TYPES[0],
    dataDate: opts.dataDateIso || String(project.dataDate || 0),
    finishDay: maxFinish,
    activityCount: acts.length,
    bcws,
    activities: acts,
  };
}

export function addBaselineCopy(project, opts = {}) {
  const cur = readBaselines(project);
  const seq = cur.list.length;
  const bl = snapshotProject(project, { ...opts, seq });
  const list = [...cur.list, bl];
  const slots = { ...cur.slots };
  if (!slots.project) slots.project = bl.id;
  return { project: writeF209(project, { ...cur, list, slots }), baseline: bl };
}

export function convertProjectToBaseline(project, sourceProject, opts = {}) {
  const cur = readBaselines(project);
  const seq = cur.list.length;
  const bl = snapshotProject(sourceProject || project, {
    ...opts,
    name: opts.name || `${(sourceProject && sourceProject.name) || 'Converted'} (Baseline)`,
    seq,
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
    return { ...a, dur: snap.dur, remDur: snap.remDur, es: snap.start, ef: snap.finish };
  });
  return { ok: true, project: { ...project, activities }, baseline: bl };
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
  const curActs = (project.activities || []).map(snapActivity);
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
  const cur = readBaselines(project);
  const slot = BASELINE_SLOTS.includes(slotOverride) ? slotOverride : cur.evmSlot;
  const blId = cur.slots[slot];
  const bl = cur.list.find((x) => x.id === blId) || null;
  const blMap = new Map(((bl && bl.activities) || []).map((a) => [a.id, a]));
  const dd = num(project.dataDate);
  let bcws = 0;
  let bcwp = 0;
  let acwp = 0;
  const wbsMap = new Map();
  let curMaxFinish = 0;
  for (const a of project.activities || []) {
    const snap = blMap.get(a.id);
    const bac = snap ? snap.cost : actCost(a);
    const start = snap ? snap.start : num(a.es ?? a.start);
    const finish = snap ? snap.finish : num(a.ef ?? a.finish ?? (start + num(a.dur)));
    curMaxFinish = Math.max(curMaxFinish, num(a.ef ?? a.finish ?? (num(a.es) + num(a.dur))));
    const plannedRatio = finish <= start ? (dd >= finish ? 1 : 0) : Math.max(0, Math.min(1, (dd - start) / (finish - start)));
    const pv = Math.round(bac * plannedRatio);
    const ev = Math.round(bac * (actPct(a) / 100));
    const ac = Number.isFinite(+a.actualCost) ? +a.actualCost : Math.round(ev * 1.04);
    bcws += pv;
    bcwp += ev;
    acwp += ac;
    const w = a.wbs || '1.0';
    const prev = wbsMap.get(w) || { wbs: w, bcws: 0, bcwp: 0, acwp: 0 };
    prev.bcws += pv;
    prev.bcwp += ev;
    prev.acwp += ac;
    wbsMap.set(w, prev);
  }
  const spi = bcws > 0 ? +(bcwp / bcws).toFixed(2) : 1;
  const cpi = acwp > 0 ? +(bcwp / acwp).toFixed(2) : 1;
  const blFinish = bl ? bl.finishDay : curMaxFinish;
  const finishVarDays = blFinish - curMaxFinish;
  const byWbs = [...wbsMap.values()].map((r) => ({
    ...r,
    spi: r.bcws > 0 ? +(r.bcwp / r.bcws).toFixed(2) : 1,
    cpi: r.acwp > 0 ? +(r.bcwp / r.acwp).toFixed(2) : 1,
  }));
  return { slot, baselineId: bl ? bl.id : null, baselineName: bl ? bl.name : 'None', bcws, bcwp, acwp, spi, cpi, finishVarDays, byWbs };
}

export function baselineBarMetrics(project, slot = 'primary') {
  const cur = readBaselines(project);
  const blId = cur.slots[slot] || cur.slots.project;
  const bl = cur.list.find((x) => x.id === blId);
  if (!bl) return {};
  const blMap = new Map(bl.activities.map((a) => [a.id, a]));
  const out = {};
  for (const a of project.activities || []) {
    const snap = blMap.get(a.id);
    if (!snap) continue;
    const es = num(a.es ?? a.start);
    const ef = num(a.ef ?? a.finish ?? (es + num(a.dur)));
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
