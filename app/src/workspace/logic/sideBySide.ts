// Side-by-side comparison of two versions (U08 SP-UX-08-03 / 08-04): both read-only on the day grid, dates from each version's own CPM,
// difference markers on the activities that moved, the finish delta in working days and the change count. The numbers come from the
// forensic revision tools (analysis/forensics/rev.ts CPM + working-day maths, diff.js diffRevisions), not from a second calculation.
// A side = { label, project, startDate } like a stored version ({ project, startDate } + the version label).
import { prep, startIso, finishIso, dataDateIso, daysBetweenIso, wdDiff, finishActivity } from '../../analysis/forensics/rev.ts';
import { diffRevisions } from '../../analysis/forensics/diff.ts';

export interface SideBySideRow {
  id: string;
  name: string;
  wbs: string;
  dur: number;
  s: string | null;
  f: string | null;
  ms: boolean;
}

export interface SideBySidePane {
  r: any;
  label: string;
  startDate: string;
  dataDate: string | null;
  rows: SideBySideRow[];
  finish: string | null;
  finishId: string | null;
  n: number;
}

export interface SideBySideAxis {
  from: string | null;
  to: string | null;
  days: number;
}

export interface SideBySideComparison {
  A: SideBySidePane;
  B: SideBySidePane;
  moved: Map<string, { ds: number; df: number }>;
  added: string[];
  removed: string[];
  finish: { a: string | null; b: string | null; wd: number | null };
  dataDate: { a: string | null; b: string | null };
  diffCount: number;
  changedIds: Set<string> | string[];
  redFlags: any[];
  axis: SideBySideAxis;
}

export function paneOf(side: any): SideBySidePane {
  const r = prep(side);
  const rows: SideBySideRow[] = r.project.activities.map((a: any) => ({ id: a.id, name: a.name, wbs: a.wbs || '', dur: a.dur, s: startIso(r, a.id), f: finishIso(r, a.id), ms: a.dur === 0 }));
  const fa = finishActivity(r);
  return { r, label: r.label || '', startDate: r.startDate, dataDate: dataDateIso(r), rows, finish: fa ? finishIso(r, fa) : null, finishId: fa, n: rows.length };
}

// base = the version compared against (the pinned baseline), cur = the one under review. Moved: calendar days the start and the finish
// shifted from base to cur (cur - base), for every activity in both. finish = the project finish of each and the delta in working days.
export function compare(baseSide: any, curSide: any): SideBySideComparison {
  const A = paneOf(baseSide), B = paneOf(curSide);
  const inA = new Map(A.rows.map(x => [x.id, x]));
  const moved = new Map<string, { ds: number; df: number }>();
  for (const b of B.rows) {
    const a = inA.get(b.id);
    if (!a || !a.s || !b.s) continue;
    const ds = daysBetweenIso(a.s, b.s), df = daysBetweenIso(a.f || a.s, b.f || b.s);
    if (ds !== 0 || df !== 0) moved.set(b.id, { ds, df });
  }
  const inB = new Set(B.rows.map(x => x.id));
  const diff = diffRevisions(A.r, B.r);
  const days = [...A.rows, ...B.rows].flatMap(x => [x.s, x.f]).filter((d): d is string => Boolean(d)).sort();
  return {
    A, B, moved,
    added: B.rows.filter(b => !inA.has(b.id)).map(b => b.id), removed: A.rows.filter(a => !inB.has(a.id)).map(a => a.id),
    finish: { a: A.finish, b: B.finish, wd: A.finish && B.finish ? wdDiff(B.r, A.finish, B.finish) : null },
    dataDate: { a: A.dataDate, b: B.dataDate },
    diffCount: diff.total, changedIds: diff.changedIds, redFlags: diff.redFlags,
    axis: { from: days[0] || null, to: days[days.length - 1] || null, days: days.length ? daysBetweenIso(days[0], days[days.length - 1]) + 1 : 0 },
  };
}

// Bar position on the shared axis in percent: { left, width } for an activity's start / finish ISO dates (a finish is a whole day).
export function barBox(axis: SideBySideAxis, s: string | null | undefined, f: string | null | undefined, ms?: boolean): { left: number; width: number } | null {
  if (!s || !axis.days || !axis.from) return null;
  const x = daysBetweenIso(axis.from, s), w = ms ? 0 : Math.max(1, daysBetweenIso(s, f || s) + 1);
  return { left: (x / axis.days) * 100, width: Math.max(ms ? 0 : 0.6, (w / axis.days) * 100) };
}

// "+6 wd", "-3 wd", "same"
export const deltaText = (wd: number | null | undefined): string => (wd == null ? '' : wd === 0 ? '0 wd' : (wd > 0 ? '+' : '-') + Math.abs(wd) + ' wd');
