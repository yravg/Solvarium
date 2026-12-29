// F13 · Milestone history, largest finish movements and the snapshot matrix (MIP 3.3).
import { prep, finishIso, dataDateIso, isActual, tfWd, wdDiff, milestoneIds, isLOE } from './rev.ts';
import { matchActivities } from './diff.ts';
import { rowsMd } from './xlsx.ts';
import { wasmForensicsSnapshotMatrix, wasmForensicsTopMovements } from '../../engine/analysisWasmBridge.ts';

export const MIP_HISTORY = 'MIP 3.3';

export interface MilestoneCell {
  iso: string | null;
  actual: boolean;
  moved: boolean;
}

export interface MilestoneGridRow {
  id: string;
  name: string;
  cells: MilestoneCell[];
  delta: number | null;
}

export interface MilestoneGridResult {
  cols: Array<{ label: string; dd: string }>;
  rows: MilestoneGridRow[];
  vs: string;
}

export interface FinishMovementRow {
  id: string;
  was: string | null;
  name: string;
  wasIso: string | null;
  nowIso: string | null;
  dF: number;
  dTF: number | null;
}

export type SnapFieldKey = 'critical' | 'negative' | 'constrained' | 'zero' | 'near';
export type SnapCellState = 'present' | 'absent' | 'not in file';
export type SnapMove = 'entered' | 'left' | null;

export interface SnapFieldSpec {
  label: string;
  test: (r: any, id: string, thr: number) => boolean;
}

export interface SnapshotMatrixRow {
  id: string;
  name: string;
  cells: SnapCellState[];
  moves: SnapMove[];
}

export interface SnapshotMatrixResult {
  field: SnapFieldKey;
  label: string;
  cols: string[];
  rows: SnapshotMatrixRow[];
  counts: number[];
}

// milestone × revision grid; delta (wd) of the last revision against revision index `vs`
export function milestoneGrid(revs0: any[], ids?: string[] | null, vs?: number | null): MilestoneGridResult {
  const revs = revs0.map(prep), last = revs[revs.length - 1];
  const list: string[] = ids || milestoneIds(last);
  const cmp = revs[vs == null ? Math.max(0, revs.length - 2) : vs];
  const rows: MilestoneGridRow[] = list.map(id => {
    const cells: MilestoneCell[] = revs.map((r, i) => {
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
export function finishMovements(A0: any, B0: any, top = 6): FinishMovementRow[] {
  const A = prep(A0), B = prep(B0), m = matchActivities(A, B);
  const rows: FinishMovementRow[] = [];
  for (const [x, y] of m.pairs) {
    const b = B.byId.get(y);
    if (isLOE(b)) continue;
    const was = finishIso(A, x), now = finishIso(B, y), dF = wdDiff(B, was, now, b.cal);
    const tA = tfWd(A, x), tB = tfWd(B, y);
    if (!dF) continue;
    rows.push({ id: y, was: x !== y ? x : null, name: b.name, wasIso: was, nowIso: now, dF, dTF: tA != null && tB != null ? tB - tA : null });
  }
  if (rows.length > 1) {
    rows.sort((p, q) => p.id.localeCompare(q.id));
    const dfArr = new Float64Array(rows.length);
    for (let i = 0; i < rows.length; i++) dfArr[i] = rows[i].dF;
    const wTop = wasmForensicsTopMovements(dfArr, top);
    if (wTop) return Array.from(wTop, (idx) => rows[idx]);
  }
  rows.sort((p, q) => Math.abs(q.dF) - Math.abs(p.dF) || p.id.localeCompare(q.id));
  return rows.slice(0, top);
}

// snapshot matrix: activity × revision → 'present' | 'absent' | 'not in file' for a field
export const SNAP_FIELDS: Record<SnapFieldKey, SnapFieldSpec> = {
  critical: { label: 'Critical', test: (r, id, thr) => { const t = tfWd(r, id); return t != null && t <= thr; } },
  negative: { label: 'Negative float', test: (r, id) => { const t = tfWd(r, id); return t != null && t < 0; } },
  constrained: { label: 'Constrained', test: (r, id) => { const a = r.byId.get(id); return !!((a.cstr && a.cstr.type) || (a.cstr2 && a.cstr2.type)); } },
  zero: { label: 'Zero float', test: (r, id) => tfWd(r, id) === 0 },
  near: { label: 'Near critical', test: (r, id) => { const t = tfWd(r, id); return t != null && t > 0 && t <= NEAR_WD; } },
};
export const NEAR_WD = 10; // near-critical band: 1..10 wd of total float
export function snapshotMatrix(revs0: any[], field: SnapFieldKey = 'critical', threshold = 0): SnapshotMatrixResult {
  const revs = revs0.map(prep), f = SNAP_FIELDS[field];
  const ids = [...new Set<string>(revs.flatMap(r => r.project.activities.filter((a: any) => !isLOE(a)).map((a: any) => a.id)))];
  const na = ids.length, nr = revs.length;
  const stateGrid = new Uint8Array(na * nr);
  for (let a = 0; a < na; a++) {
    const id = ids[a];
    for (let r = 0; r < nr; r++) {
      stateGrid[a * nr + r] = !revs[r].byId.has(id) ? 0 : f.test(revs[r], id, threshold) ? 2 : 1;
    }
  }
  const wSnap = wasmForensicsSnapshotMatrix(na, nr, stateGrid);
  if (wSnap) {
    const nActive = wSnap[0];
    const counts: number[] = Array.from({ length: nr }, (_, i) => wSnap[1 + i]);
    const cellLabel: SnapCellState[] = ['not in file', 'absent', 'present'];
    const moveLabel: SnapMove[] = [null, 'entered', 'left'];
    const rows: SnapshotMatrixRow[] = [];
    for (let k = 0; k < nActive; k++) {
      const off = 1 + nr + k * (1 + nr);
      const ai = wSnap[off], id = ids[ai];
      const cells: SnapCellState[] = Array.from({ length: nr }, (_, r) => cellLabel[stateGrid[ai * nr + r]]);
      const moves: SnapMove[] = Array.from({ length: nr }, (_, r) => moveLabel[wSnap[off + 1 + r]]);
      rows.push({ id, name: (revs.map(r => r.byId.get(id)).find(Boolean) || {}).name, cells, moves });
    }
    return { field, label: f.label, cols: revs.map(r => r.label), rows, counts };
  }
  const rows: SnapshotMatrixRow[] = ids.map(id => {
    const cells: SnapCellState[] = revs.map(r => (!r.byId.has(id) ? 'not in file' : f.test(r, id, threshold) ? 'present' : 'absent'));
    const moves: SnapMove[] = cells.map((c, i) => (i === 0 ? null : c === 'present' && cells[i - 1] !== 'present' ? 'entered' : c !== 'present' && cells[i - 1] === 'present' ? 'left' : null));
    return { id, name: (revs.map(r => r.byId.get(id)).find(Boolean) || {}).name, cells, moves };
  }).filter(r => r.cells.includes('present'));
  return { field, label: f.label, cols: revs.map(r => r.label), rows, counts: revs.map((_, i) => rows.filter(r => r.cells[i] === 'present').length) };
}

// exports (Hub T-31-10): the milestone grid, the movements and the matrix as CSV rows and one Markdown report
const NIV = 'not in this version';
export const gridRows = (g: MilestoneGridResult): unknown[][] => [['ID', 'Milestone', ...g.cols.map(c => `${c.label} (DD ${c.dd || '—'})`), `Δ wd vs ${g.vs}`],
  ...g.rows.map(r => [r.id, r.name, ...r.cells.map(c => (c.iso ? c.iso + (c.actual ? ' A' : '') : NIV)), r.delta ?? ''])];
export const movementRows = (mv: FinishMovementRow[]): unknown[][] => [['ID', 'Was ID', 'Activity', 'Was', 'Now', 'Δ finish (wd)', 'Δ TF (wd)'],
  ...mv.map(m => [m.id, m.was || '', m.name, m.wasIso, m.nowIso, m.dF, m.dTF ?? ''])];
export const matrixRows = (sm: SnapshotMatrixResult): unknown[][] => [['ID', 'Activity', ...sm.cols],
  ...sm.rows.map(r => [r.id, r.name, ...r.cells.map((c, i) => (c === 'present' ? 'yes' + (r.moves[i] ? ' (' + r.moves[i] + ')' : '') : c === 'not in file' ? NIV : r.moves[i] === 'left' ? 'no (left)' : 'no'))]),
  ['', 'Count', ...sm.counts]];
export function historyMd({ grid, movements, matrix, from, to }: { grid: MilestoneGridResult; movements?: FinishMovementRow[] | null; matrix?: SnapshotMatrixResult | null; from?: string; to?: string }): string {
  const out = ['# Milestone history', '', `${MIP_HISTORY} · ${grid.cols.length} versions · ${grid.cols.map(c => c.label).join(', ')}`, '', '## Milestone finish dates', '', rowsMd(gridRows(grid))];
  if (movements) out.push(`## Largest finish movements (${from} → ${to})`, '', movements.length ? rowsMd(movementRows(movements)) : 'No finish moved.\n');
  if (matrix) out.push(`## Snapshot matrix · ${matrix.label}`, '', matrix.rows.length ? rowsMd(matrixRows(matrix)) : `No activity is ${matrix.label.toLowerCase()} in these versions.\n`);
  return out.join('\n');
}
