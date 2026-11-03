// ALICE materials (G7, docs/roadmap/alice-parity.md): reusable stock and consumables, over a.alice.materials ({ name, action, amount }) and the pool
// project.alice.materials ({ name, type: 'Reusable' | 'Consumable', qty, unitCost }).
// Reusable: an operation that Requires it takes `amount` units from its start until the operation of the same element that Supplies it back
// finishes (no Supplies: held to the end, warned). At most `qty` units are held on any day. resolveStock repairs a plan the way the exclusion
// groups do: the first over-limit hold waits (soft FS, run 'mat') for the earliest-ending hold already running, then the plan is levelled again.
// Consumable: totals and cost (amount x unitCost); a stock limit on consumables is not modelled (no source shows deliveries).
import { airl, makeOrder, findCycle } from '../../engine/engine.js';

const pool = (p) => new Map(((p.alice && p.alice.materials) || []).map(m => [m.name, m]));
const elementOf = (a) => (a.alice && a.alice.element) || a.wbs;

function holds(project, res) {
  const out = [], warnings = [], pm = pool(project), acts = project.activities;
  for (const a of acts) for (const m of (a.alice && a.alice.materials) || []) {
    if (m.action !== 'Requires' || !/^reusable$/i.test((pm.get(m.name) || {}).type || '')) continue;
    const back = acts.filter(b => elementOf(b) === elementOf(a) && (b.alice?.materials || []).some(x => x.name === m.name && x.action === 'Supplies') && b.id !== a.id).sort((x, y) => res.F[x.id] - res.F[y.id])[0];
    if (!back) warnings.push(`${a.id}: requires ${m.name} but no operation of ${elementOf(a)} Supplies it back; held to the end`);
    out.push({ material: m.name, units: Number.isFinite(m.amount) ? m.amount : 1, take: a.id, give: back ? back.id : null, from: res.S[a.id], to: back ? res.F[back.id] : res.makespan });
  }
  return { holds: out, warnings };
}

export function stockCheck(project, res) {
  const pm = pool(project), { holds: hs, warnings } = holds(project, res), violations = [];
  for (const [name, m] of pm) {
    if (!/^reusable$/i.test(m.type || '') || m.qty == null) continue;
    const mine = hs.filter(h => h.material === name);
    for (let t = 0; t <= res.makespan; t++) {
      const use = mine.filter(h => h.from <= t && t < h.to).reduce((s, h) => s + h.units, 0);
      if (use > m.qty) { violations.push({ material: name, day: t, use, qty: m.qty }); break; }
    }
  }
  const tot = new Map();
  for (const a of project.activities) for (const m of (a.alice && a.alice.materials) || []) {
    if (m.action !== 'Requires' || /^reusable$/i.test((pm.get(m.name) || {}).type || '')) continue;
    tot.set(m.name, (tot.get(m.name) || 0) + (Number.isFinite(m.amount) ? m.amount : 0));
  }
  const consumables = [...tot].map(([name, total]) => ({ name, total, cost: total * ((pm.get(name) || {}).unitCost || 0) }));
  return { violations, consumables, warnings };
}

export function resolveStock(project, { maxIter = 200 } = {}) {
  let p = { ...project, activities: project.activities.map(a => ({ ...a, preds: a.preds.filter(l => l.run !== 'mat') })) };
  for (let k = 0; k < maxIter; k++) {
    const order = makeOrder(p, 'LST'), res = airl(p, order);
    if (!res.ok) return { ok: false, why: 'no plan', project: p };
    const chk = stockCheck(p, res);
    if (!chk.violations.length) return { ok: true, project: p, order, res, check: chk };
    const v = chk.violations[0], m = pool(p).get(v.material), { holds: hs } = holds(p, res);
    const active = hs.filter(h => h.material === v.material && h.from <= v.day && v.day < h.to).sort((x, y) => x.from - y.from || x.to - y.to);
    const late = active[active.length - 1]; // the last one to start waits for the earliest-ending other hold
    const free = active.filter(h => h !== late && h.give).sort((x, y) => x.to - y.to)[0];
    if (!free || active.reduce((s, h) => s + h.units, 0) <= m.qty) return { ok: false, why: 'cannot repair', project: p, check: chk };
    const acts = p.activities.map(a => (a.id === late.take ? { ...a, preds: [...a.preds, { id: free.give, type: 'FS', lag: 0, soft: true, run: 'mat' }] } : a));
    if (findCycle(acts)) return { ok: false, why: 'loop', project: p, check: chk };
    p = { ...p, activities: acts };
  }
  return { ok: false, why: 'iterations', project: p };
}
