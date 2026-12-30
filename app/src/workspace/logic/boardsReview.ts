// S03 Review edits: a draft (a pending agent proposal or a scenario) against the live plan, one hunk per activity. Pure: the window (F84Review.tsx) commits the kept result.
//   hunksOf(live, draft)             -> [{ id, name, kind: 'changed' | 'added' | 'removed', fields: [{ field, before, after }] }]
//   keptProject(live, draft, undone) -> the draft with the undone hunks back as they are live
//   impactOf(E, live, kept)          -> { ok, finish, critical, overDays: [before, after], S0, F0, S1, F1 } or { ok: false }
//   guardsOf(live, kept)             -> { loops, openEnds, oos }
import { findOpenEnds, loopBlock } from '../../analysis/quality/integrity.ts';
import { outOfSequence } from '../../analysis/forensics/oos.ts';

export interface ReviewActivity {
  id: string;
  name?: string;
  dur?: number;
  preds?: unknown[];
  req?: Record<string, number>;
  cal?: string;
  [key: string]: unknown;
}

export interface ReviewProject {
  activities?: ReviewActivity[];
  resources?: Array<{ id: string; cap: number; [key: string]: unknown }>;
  calendars?: Record<string, unknown> | unknown;
  horizon?: number;
  [key: string]: unknown;
}

export interface ReviewFieldDiff {
  field: string;
  before: unknown;
  after: unknown;
}

export interface ReviewHunk {
  id: string;
  name: string;
  kind: 'changed' | 'added' | 'removed';
  fields: ReviewFieldDiff[];
}

export interface ReviewCpmResult {
  ok: boolean;
  makespan: number;
  critical: Set<string>;
  S: Record<string, number>;
  F: Record<string, number>;
}

export type ReviewImpactResult =
  | { ok: false }
  | { ok: true; finish: [number, number]; critical: [number, number]; overDays: [number, number]; before: ReviewCpmResult; after: ReviewCpmResult };

export interface ReviewGuardsResult {
  loops: number;
  openEnds: number;
  oos: number;
}

const FIELDS: Record<string, (a: ReviewActivity) => unknown> = {
  dur: (a) => a.dur,
  preds: (a) => JSON.stringify(a.preds || []),
  req: (a) => JSON.stringify(a.req || {}),
  cal: (a) => a.cal,
};
const byId = (p: ReviewProject): Map<string, ReviewActivity> => new Map((p.activities || []).map(a => [a.id, a]));

export function hunksOf(live: ReviewProject, draft: ReviewProject): ReviewHunk[] {
  const was = byId(live), now = byId(draft), out: ReviewHunk[] = [];
  for (const a of draft.activities || []) {
    const b = was.get(a.id);
    if (!b) { out.push({ id: a.id, name: a.name || a.id, kind: 'added', fields: [{ field: 'dur', before: null, after: a.dur }] }); continue; }
    const fields: ReviewFieldDiff[] = Object.keys(FIELDS)
      .filter(f => FIELDS[f](a) !== FIELDS[f](b))
      .map(f => ({ field: f, before: f === 'dur' || f === 'cal' ? b[f] : FIELDS[f](b), after: f === 'dur' || f === 'cal' ? a[f] : FIELDS[f](a) }));
    if (fields.length) out.push({ id: a.id, name: a.name || a.id, kind: 'changed', fields });
  }
  for (const b of live.activities || []) if (!now.has(b.id)) out.push({ id: b.id, name: b.name || b.id, kind: 'removed', fields: [{ field: 'dur', before: b.dur, after: null }] });
  return out;
}

export function keptProject<P extends ReviewProject>(live: P, draft: ReviewProject, undone: Set<string>): P {
  const was = byId(live), now = byId(draft);
  const kept = (draft.activities || []).filter(a => !(undone.has(a.id) && !was.has(a.id))).map(a => (undone.has(a.id) ? was.get(a.id)! : a));
  const back = (live.activities || []).filter(a => undone.has(a.id) && !now.has(a.id));
  return { ...live, activities: [...kept, ...back] };
}

function overDays(project: ReviewProject, res: ReviewCpmResult): number {
  const use = new Map<string, number[]>();
  for (const a of project.activities || []) for (const [r, n] of Object.entries(a.req || {})) {
    let u = use.get(r);
    if (!u) { u = []; use.set(r, u); }
    for (let t = res.S[a.id]; t < res.F[a.id]; t++) u[t] = (u[t] || 0) + n;
  }
  let days = 0;
  for (const r of project.resources || []) days += (use.get(r.id) || []).filter(x => x > r.cap).length;
  return days;
}

export function impactOf(E: { solveCPM?: (p: ReviewProject) => ReviewCpmResult; [key: string]: unknown }, live: ReviewProject, kept: ReviewProject): ReviewImpactResult {
  const cal = { calendars: live.calendars, horizon: Math.max(live.horizon || 0, kept.horizon || 0) };
  let a: ReviewCpmResult, b: ReviewCpmResult;
  try { a = E.solveCPM!(live); b = E.solveCPM!({ ...kept, ...cal }); } catch { return { ok: false }; }
  if (!a || !a.ok || !b || !b.ok) return { ok: false };
  return { ok: true, finish: [a.makespan, b.makespan], critical: [a.critical.size, b.critical.size], overDays: [overDays(live, a), overDays(kept, b)], before: a, after: b };
}

const openCount = (p: ReviewProject): number => findOpenEnds(p as never).n;
export function guardsOf(live: ReviewProject, kept: ReviewProject): ReviewGuardsResult {
  const withCal = { ...kept, calendars: live.calendars };
  return { loops: loopBlock(kept as never) ? 1 : 0, openEnds: Math.max(0, openCount(kept) - openCount(live)), oos: outOfSequence(withCal as never).length - outOfSequence(live as never).length };
}
