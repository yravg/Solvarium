// PlanLab scenarios (SCN-001, 003, 004, 005): a scenario is a named, edited copy of a project with a parent. Pure over engine projects
// ({ activities: [{ id, name, dur, preds: [{ id, type, lag }], req, cal, wbs }] }), no React, no engine call except the injected `solve`.
//
//   scenarioMeta(scenarios, { name, creator, dataDate, parent })   the record fields every scenario carries: id, name, parent, creator, dataDate, createdAt
//   changeSet(base, other)       what `other` changes against `base`, one item per field / link / activity, each with a stable key
//   groupByActivity(items)       [{ id, name, items }] for the "Review edits" list
//   applyItems(base, other, keys)  base with the chosen items taken from `other`. Merge into the parent = applyItems(parent, scenario, keys);
//                                  undo of one item inside the scenario = applyItems(scenario, parent, keys) (the same call, sides swapped)
//   compareRows(list, solve, cost)  finish / delta days / cost per scenario against the first row
//   bookTables(entries, solve, unit)  the Summary and Changes sheets of the Excel scenario book (io/xlsxGantt.js scenariosToGanttWorkbook)
const FIELDS = ['name', 'dur', 'cal', 'wbs'];
const byId = (p) => new Map((p.activities || []).map(a => [a.id, a]));
const linkKey = (l) => l.id + ':' + (l.type || 'FS');
const lagOf = (l) => +l.lag || 0;
const reqOf = (a) => a.req || {};

export function scenarioMeta(scenarios, { name, creator = 'user', dataDate = null, parent = null } = {}) {
  const id = 'sc' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const taken = new Set((scenarios || []).map(s => s.name));
  const want = String(name || '').trim();
  let nm = want || 'Scenario ' + ((scenarios || []).length + 1), i = 2;
  while (taken.has(nm)) nm = (want || 'Scenario') + ' ' + i++;
  return { id, name: nm, parent, creator, dataDate, createdAt: Date.now() };
}

export function changeSet(base, other) {
  const A = byId(base), B = byId(other), items = [];
  for (const [id, b] of B) {
    const a = A.get(id);
    if (!a) { items.push({ key: id + '|add', id, name: b.name, kind: 'added', field: 'activity', before: null, after: b.name }); continue; }
    for (const f of FIELDS) if ((a[f] ?? null) !== (b[f] ?? null)) items.push({ key: id + '|' + f, id, name: b.name, kind: 'changed', field: f, before: a[f] ?? null, after: b[f] ?? null });
    const ra = reqOf(a), rb = reqOf(b);
    for (const r of new Set([...Object.keys(ra), ...Object.keys(rb)])) if ((ra[r] || 0) !== (rb[r] || 0)) items.push({ key: id + '|req:' + r, id, name: b.name, kind: 'changed', field: 'req ' + r, before: ra[r] || 0, after: rb[r] || 0 });
    const la = new Map((a.preds || []).map(l => [linkKey(l), l])), lb = new Map((b.preds || []).map(l => [linkKey(l), l]));
    for (const [k, l] of lb) {
      if (!la.has(k)) items.push({ key: id + '|link:' + k, id, name: b.name, kind: 'added', field: 'link ' + k, before: null, after: lagOf(l) });
      else if (lagOf(la.get(k)) !== lagOf(l)) items.push({ key: id + '|link:' + k, id, name: b.name, kind: 'changed', field: 'lag ' + k, before: lagOf(la.get(k)), after: lagOf(l) });
    }
    for (const [k, l] of la) if (!lb.has(k)) items.push({ key: id + '|link:' + k, id, name: b.name, kind: 'removed', field: 'link ' + k, before: lagOf(l), after: null });
  }
  for (const [id, a] of A) if (!B.has(id)) items.push({ key: id + '|add', id, name: a.name, kind: 'removed', field: 'activity', before: a.name, after: null });
  return items;
}

export function groupByActivity(items) {
  const g = new Map();
  for (const it of items) { if (!g.has(it.id)) g.set(it.id, { id: it.id, name: it.name, items: [] }); g.get(it.id).items.push(it); }
  return [...g.values()];
}

const clone = (a) => ({ ...a, preds: (a.preds || []).map(l => ({ ...l })), req: { ...reqOf(a) } });

export function applyItems(base, other, keys) {
  const want = new Set(keys), items = changeSet(base, other).filter(i => want.has(i.key));
  const A = new Map((base.activities || []).map(a => [a.id, clone(a)])), B = byId(other);
  const order = (base.activities || []).map(a => a.id);
  for (const it of items) {
    const tail = it.key.slice(it.id.length + 1), b = B.get(it.id);
    if (tail === 'add') {
      if (it.kind === 'added') { A.set(it.id, { ...clone(b), preds: [] }); order.push(it.id); } // its links are set below, once every added activity exists
      else A.delete(it.id);
      continue;
    }
    const a = A.get(it.id); if (!a) continue;
    if (FIELDS.includes(tail)) { if (b[tail] === undefined) delete a[tail]; else a[tail] = b[tail]; }
    else if (tail.startsWith('req:')) { const r = tail.slice(4), v = reqOf(b)[r] || 0; if (v) a.req[r] = v; else delete a.req[r]; }
    else if (tail.startsWith('link:')) {
      const k = tail.slice(5), bl = (b.preds || []).find(l => linkKey(l) === k);
      a.preds = a.preds.filter(l => linkKey(l) !== k);
      if (bl) a.preds.push({ ...bl });
    }
  }
  for (const it of items) if (it.kind === 'added' && it.field === 'activity') A.get(it.id).preds = (B.get(it.id).preds || []).map(l => ({ ...l }));
  for (const a of A.values()) a.preds = a.preds.filter(l => A.has(l.id)); // a removed activity leaves no dangling link
  return { ...base, activities: order.filter(id => A.has(id)).map(id => A.get(id)) };
}

// entries: [{ name, parentName, creator, dataDate, project, base }], the first one is the reference of the change columns.
// solve(project) -> { makespan (in `unit`), finish (date text), critical (count), cost (number | null) }. Row 1 of each table is its header.
export function bookTables(entries, solve, unit = 'd') {
  const r = entries.map(e => solve(e.project)), d = (a, b) => (a == null || b == null ? '' : Math.round(a - b));
  const edits = entries.map(e => (e.base ? changeSet({ activities: e.base }, e.project) : null));
  return [
    { name: 'Summary', rows: [['Scenario', 'Parent', 'Created by', 'Data date', 'Activities', 'Finish', 'Duration (' + unit + ')', 'Change (' + unit + ')', 'Cost', 'Cost change', 'Critical activities', 'Edits'],
      ...entries.map((e, i) => [e.name, e.parentName || '', e.creator || '', e.dataDate || '', (e.project.activities || []).length, r[i].finish, r[i].makespan, i ? d(r[i].makespan, r[0].makespan) : '', r[i].cost == null ? '' : Math.round(r[i].cost), i ? d(r[i].cost, r[0].cost) : '', r[i].critical, edits[i] ? edits[i].length : ''])] },
    { name: 'Changes', rows: [['Scenario', 'Activity ID', 'Activity', 'Change', 'Field', 'Before', 'After'],
      ...entries.flatMap((e, i) => (edits[i] || []).map(c => [e.name, c.id, c.name, c.kind, c.field, c.before, c.after]))] },
  ];
}

export function compareRows(list, solve, cost = null) {
  const rows = list.map(r => { const res = solve(r.project); return { name: r.name, finish: res.makespan, cost: cost ? cost(r.project, res) : null }; });
  return rows.map((r, i) => ({ ...r, delta: i ? r.finish - rows[0].finish : 0, costDelta: i && r.cost != null && rows[0].cost != null ? r.cost - rows[0].cost : null }));
}
