// Intelligent Scheduling S7 (docs/roadmap/intelligent-scheduling.md; PRD rev B SOLIS-010 cost versions, 074 monthly snapshots; board IS17). Pure.
// Owner Q3 (2026-11-09, PRD proposal): a cost version stands behind the generated task costs. A version is the priced scope of one BoQ revision
// (items by cost item code: qty and unit rate); a schedule binds one, and each generated task's cost becomes the sum of its BoQ rows (gen.rows) at
// that version's rates. A monthly snapshot is a frozen version plus the task dates of that day, kept for claims.
//   costVersion(boq, { id, name, source }) -> { id, name, source, frozen: false, items: { code: { qty, unitCost } }, total, n }
//   bindCost(project, boq, version) -> { project, changed }   gen.cost of every generated task re-priced; project.gen.costVersion = version id
//   compareCost(a, b) -> { rows: [{ code, a, b, change, state: 'same' | 'changed' | 'new' | 'gone' }], delta }
//   snapshot(project, cpm, boq, { id, name, at }) -> frozen version with dates: { S, F } of every task
const round = (v) => Math.round(v * 100) / 100;

export function costVersion(boq, { id, name, source = '' } = {}) {
  const items = {};
  for (const s of (boq && boq.scope) || []) {
    const it = items[s.code] || (items[s.code] = { qty: 0, unitCost: +(((boq.costItems || {})[s.code] || {}).unitCost) || 0 });
    it.qty += +s.qty || 0;
  }
  const total = round(Object.values(items).reduce((t, i) => t + i.qty * i.unitCost, 0));
  return { id, name, source: source || ((boq && boq.boq && boq.boq.file) || ''), frozen: false, items, total, n: ((boq && boq.scope) || []).length };
}

export function bindCost(project, boq, version) {
  const row = new Map(((boq && boq.scope) || []).map(s => [s.id, s])), changed = [];
  const activities = project.activities.map(a => {
    if (!a.gen || !a.gen.rows) return a;
    const cost = round(a.gen.rows.reduce((t, id) => { const s = row.get(id); return t + (s ? (+s.qty || 0) * ((version.items[s.code] || {}).unitCost || 0) : 0); }, 0));
    if (cost === a.gen.cost) return a;
    changed.push({ id: a.id, from: a.gen.cost, to: cost });
    return { ...a, gen: { ...a.gen, cost } };
  });
  return { project: { ...project, activities, gen: { ...(project.gen || {}), costVersion: version.id } }, changed };
}

export function compareCost(a, b) {
  const codes = [...new Set([...Object.keys(a.items), ...Object.keys(b.items)])].sort();
  const val = (v, c) => (v.items[c] ? round(v.items[c].qty * v.items[c].unitCost) : null);
  const rows = codes.map(code => { const x = val(a, code), y = val(b, code); return { code, a: x, b: y, change: round((y || 0) - (x || 0)), state: x == null ? 'new' : y == null ? 'gone' : x === y ? 'same' : 'changed' }; });
  return { rows, delta: round(b.total - a.total) };
}

export function snapshot(project, cpm, boq, { id, name, at = '' } = {}) {
  const v = costVersion(boq, { id, name, source: 'snapshot' }), S = {}, F = {};
  for (const x of project.activities) { const s = cpm.S ? cpm.S[x.id] : cpm.ES[x.id]; if (s != null) { S[x.id] = s; F[x.id] = cpm.F ? cpm.F[x.id] : cpm.EF[x.id]; } }
  return { ...v, frozen: true, at, dates: { S, F } };
}
