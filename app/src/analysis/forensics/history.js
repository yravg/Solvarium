// F13 · Milestone history, largest finish movements and the snapshot matrix (MIP 3.3).
import { prep, finishIso, dataDateIso, isActual, tfWd, wdDiff, milestoneIds, isLOE } from './rev.js';
import { matchActivities } from './diff.js';

// milestone × revision grid; delta (wd) of the last revision against revision index `vs`
export function milestoneGrid(revs0, ids, vs) {
  const revs = revs0.map(prep), last = revs[revs.length - 1];
  const list = ids || milestoneIds(last);
  const cmp = revs[vs == null ? Math.max(0, revs.length - 2) : vs];
  const rows = list.map(id => {
    const cells = revs.map((r, i) => {
      if (!r.byId.has(id)) return { iso: null, actual: false, moved: false };
      const iso = finishIso(r, id), prev = i > 0 && revs[i - 1].byId.has(id) ? finishIso(revs[i - 1], id) : null;
      return { iso, actual: isActual(r, id), moved: prev != null && iso !== prev && !isActual(r, id) };
    });
    const a = cmp.byId.has(id) ? finishIso(cmp, id) : null, b = last.byId.has(id) ? finishIso(last, id) : null;
    return { id, name: (last.byId.get(id) || cmp.byId.get(id) || { name: id }).name, cells, delta: a && b ? wdDiff(last, a, b) : null };
  });
  return { cols: revs.map(r => ({ label: r.label, dd: dataDateIso(r) })), rows, vs: cmp.label };
}

// largest finish movements A → B: was, now, Δ finish (wd), Δ TF (wd); renumbered activities matched
export function finishMovements(A0, B0, top = 6) {
  const A = prep(A0), B = prep(B0), m = matchActivities(A, B);
  const rows = [];
  for (const [x, y] of m.pairs) {
    const b = B.byId.get(y);
    if (isLOE(b)) continue;
    const was = finishIso(A, x), now = finishIso(B, y), dF = wdDiff(B, was, now, b.cal);
    const tA = tfWd(A, x), tB = tfWd(B, y);
    if (!dF) continue;
    rows.push({ id: y, was: x !== y ? x : null, name: b.name, wasIso: was, nowIso: now, dF, dTF: tA != null && tB != null ? tB - tA : null });
  }
  rows.sort((p, q) => Math.abs(q.dF) - Math.abs(p.dF) || p.id.localeCompare(q.id));
  return rows.slice(0, top);
}

// snapshot matrix: activity × revision → 'present' | 'absent' | 'not in file' for a field
export const SNAP_FIELDS = {
  critical: { label: 'Critical', test: (r, id, thr) => { const t = tfWd(r, id); return t != null && t <= thr; } },
  negative: { label: 'Negative float', test: (r, id) => { const t = tfWd(r, id); return t != null && t < 0; } },
  constrained: { label: 'Constrained', test: (r, id) => { const a = r.byId.get(id); return !!((a.cstr && a.cstr.type) || (a.cstr2 && a.cstr2.type)); } },
  zero: { label: 'Zero float', test: (r, id) => tfWd(r, id) === 0 },
  near: { label: 'Near critical', test: (r, id) => { const t = tfWd(r, id); return t != null && t > 0 && t <= NEAR_WD; } },
};
export const NEAR_WD = 10; // near-critical band: 1..10 wd of total float
export function snapshotMatrix(revs0, field = 'critical', threshold = 0) {
  const revs = revs0.map(prep), f = SNAP_FIELDS[field];
  const ids = [...new Set(revs.flatMap(r => r.project.activities.filter(a => !isLOE(a)).map(a => a.id)))];
  const rows = ids.map(id => {
    const cells = revs.map(r => (!r.byId.has(id) ? 'not in file' : f.test(r, id, threshold) ? 'present' : 'absent'));
    const moves = cells.map((c, i) => (i === 0 ? null : c === 'present' && cells[i - 1] !== 'present' ? 'entered' : c !== 'present' && cells[i - 1] === 'present' ? 'left' : null));
    return { id, name: (revs.map(r => r.byId.get(id)).find(Boolean) || {}).name, cells, moves };
  }).filter(r => r.cells.includes('present'));
  return { field, label: f.label, cols: revs.map(r => r.label), rows, counts: revs.map((_, i) => rows.filter(r => r.cells[i] === 'present').length) };
}
