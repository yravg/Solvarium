// Intelligent Scheduling S7 (docs/roadmap/intelligent-scheduling.md; PRD rev B SOLIS-052 task activities, 053 daily output Sum / Max; board IS10). Pure.
// A generated task can hold activities (formwork, rebar, pour, a pump paid per working day). Each quantity row takes qty / daily output / crew days;
// the task duration follows the largest (Max, the default) or the total (Sum), rounded up to whole working days (at least 1); Off keeps the duration
// typed by hand. A time-based row (no quantity) costs its rate per working day of the task and follows every duration change.
//   actDays(row) -> days (unrounded) | null            row = { name, qty, unit, dailyOutput, crew, unitCost, timeBased? }
//   taskDuration(rows, mode) -> { raw, days } | null   mode 'max' | 'sum' | 'off' (null: nothing to compute from)
//   taskCost(rows, days) -> { qtyCost, timeCost, total }
//   applyActivities(project, ids, mode) -> { project, changed: [{ id, from, to }] }   rows kept on the activity as a.genActs
//   rowsBehind(project, boq, id) -> { rows, qty, cost }  the BoQ rows a generated task was made from (gen.rows), with unit rates
export const actDays = (r) => (r.timeBased || !(+r.dailyOutput > 0) || !(+r.qty > 0) ? null : +r.qty / +r.dailyOutput / Math.max(1, +r.crew || 1));
const up = (x) => Math.max(1, Math.ceil(x - 1e-9));

export function taskDuration(rows, mode = 'max') {
  const d = (rows || []).map(actDays).filter(v => v != null);
  if (mode === 'off' || !d.length) return null;
  const raw = mode === 'sum' ? d.reduce((t, v) => t + v, 0) : Math.max(...d);
  return { raw, days: up(raw) };
}

export function taskCost(rows, days) {
  let qtyCost = 0, timeCost = 0;
  for (const r of rows || []) { if (r.timeBased) timeCost += (+r.unitCost || 0) * days; else qtyCost += (+r.qty || 0) * (+r.unitCost || 0); }
  return { qtyCost, timeCost, total: qtyCost + timeCost };
}

export function applyActivities(project, ids, mode = 'max') {
  const want = new Set(ids), changed = [];
  const activities = project.activities.map(a => {
    if (!want.has(a.id) || !a.genActs) return a;
    const t = taskDuration(a.genActs.rows, mode);
    if (!t || t.days === a.dur) return a.genActs.mode === mode ? a : { ...a, genActs: { ...a.genActs, mode } };
    changed.push({ id: a.id, from: a.dur, to: t.days });
    return { ...a, dur: t.days, genActs: { ...a.genActs, mode } };
  });
  return { project: { ...project, activities }, changed };
}

export function rowsBehind(project, boq, id) {
  const a = (project.activities || []).find(x => x.id === id), ids = new Set((a && a.gen && a.gen.rows) || []);
  const rows = ((boq && boq.scope) || []).filter(s => ids.has(s.id)).map(s => ({ ...s, unitCost: ((boq.costItems || {})[s.code] || {}).unitCost ?? null }));
  return { rows, qty: rows.reduce((t, s) => t + (+s.qty || 0), 0), cost: rows.reduce((t, s) => t + (+s.qty || 0) * (+s.unitCost || 0), 0) };
}
