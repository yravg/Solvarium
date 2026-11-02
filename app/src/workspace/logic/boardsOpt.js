// S13 result of an optimisation: what the board reads beside the existing Evaluation and Compare tables. Pure; a, b = projects, ra, rb = their CPM results (S, F, TF, critical, makespan).
//   evalTotal(rows)             -> { before, after, delta } of the money rows (the finish row is days, not money)
//   critRows(a, ra, b, rb)      -> activities that joined or left the critical path: { id, name, a, b }, each 'critical' or the float in days
//   resultGuards(a, ra, b, rb)  -> { pass, loops, finish, edits, linksAdded }
//   measures(a, ra, b, rb, h)   -> rows of the Compare table: critical, start changes, links added, health (h(project, res) -> score or null)
import { loopBlock } from '../../analysis/quality/integrity.js';
import { hunksOf } from './boardsReview.js';

export function evalTotal(rows) {
  const money = rows.filter(r => r.key !== 'finish'), sum = (k) => Math.round(money.reduce((s, r) => s + r[k], 0) * 100) / 100;
  const before = sum('before'), after = sum('after');
  return { before, after, delta: Math.round((after - before) * 100) / 100 };
}

const crit = (r, id) => (r.critical && r.critical.has(id));
const state = (r, id) => (crit(r, id) ? 'critical' : r.TF ? r.TF[id] : null);
export function critRows(a, ra, b, rb) {
  const inA = new Map(a.activities.map(x => [x.id, x]));
  return b.activities.filter(x => inA.has(x.id) && !!crit(ra, x.id) !== !!crit(rb, x.id)).map(x => ({ id: x.id, name: x.name, a: state(ra, x.id), b: state(rb, x.id) }));
}

const links = (p) => p.activities.reduce((n, x) => n + (x.preds || []).length, 0);
export function resultGuards(a, ra, b, rb) {
  const loops = loopBlock(b) ? 1 : 0;
  return { pass: !loops && !!rb.ok, loops, finish: rb.makespan - ra.makespan, edits: hunksOf(a, b).length, linksAdded: links(b) - links(a) };
}

export function measures(a, ra, b, rb, health) {
  const starts = b.activities.filter(x => ra.S[x.id] !== undefined && ra.S[x.id] !== rb.S[x.id]).length;
  const row = (key, x, y) => ({ key, a: x, b: y, delta: x == null || y == null ? null : y - x });
  return [row('critical', ra.critical.size, rb.critical.size), row('starts', 0, starts), row('links', links(a), links(b)), row('health', health(a, ra), health(b, rb))];
}
