// Planned dates of an imported schedule that has no logic: the constraint days (start-type or finish-type),
// then the actual start. Activities with neither get no entry and fall back to CPM early dates.

export interface ActivityConstraintDay {
  type?: string;
  day?: number;
}

export interface PlannedDateActivity {
  id: string;
  dur?: number;
  cstr?: ActivityConstraintDay | null;
  cstr2?: ActivityConstraintDay | null;
  actStart?: number;
  actFinish?: number;
}

export interface PlannedDateSpan {
  start: number;
  finish: number;
}

export function datesFromProject(project: { activities?: PlannedDateActivity[] } | null | undefined): Record<string, PlannedDateSpan> | null {
  const out: Record<string, PlannedDateSpan> = {};
  for (const a of (project && project.activities) || []) {
    const cs = [a.cstr, a.cstr2].filter((c): c is { type: string; day: number } => Boolean(c && c.type && typeof c.day === 'number' && Number.isFinite(c.day)));
    const s = cs.find(c => ['SNET', 'SO', 'MSO', 'SNLT'].includes(c.type)), f = cs.find(c => ['FNET', 'FO', 'MFO', 'FNLT'].includes(c.type));
    const dur = (a.dur ?? 0) | 0;
    if (s) out[a.id] = { start: s.day, finish: s.day + dur };
    else if (f) out[a.id] = { start: f.day - dur, finish: f.day };
    else if (typeof a.actStart === 'number' && Number.isFinite(a.actStart)) out[a.id] = { start: a.actStart, finish: typeof a.actFinish === 'number' && Number.isFinite(a.actFinish) ? a.actFinish : a.actStart + dur };
  }
  return Object.keys(out).length ? out : null;
}
