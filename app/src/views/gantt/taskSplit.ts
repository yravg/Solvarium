export interface TaskSegment {
  start: number;
  finish: number;
}

export interface SplitGap {
  index: number;
  from: number;
  to: number;
  widthDays: number;
}

export interface SlvSplitSegmentLike {
  start_min: number;
  end_min: number;
}

export interface ActivitySplitLike {
  id: string;
  name?: string;
  dur?: number;
  milestone?: boolean;
  segments?: TaskSegment[];
  splits?: SlvSplitSegmentLike[];
  [key: string]: unknown;
}

export interface ActivitySegmentsSummary {
  segments: TaskSegment[];
  gaps: SplitGap[];
  spanStart: number;
  spanFinish: number;
  workDays: number;
  isSplit: boolean;
}

export interface SplitOptions {
  splitDay?: number;
  gapDays?: number;
  schedStart?: number;
  schedFinish?: number;
}

export function normalizeSegments(raw: readonly TaskSegment[] | undefined | null): TaskSegment[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const cleaned: TaskSegment[] = [];
  for (const seg of raw) {
    if (!seg || !Number.isFinite(Number(seg.start)) || !Number.isFinite(Number(seg.finish))) continue;
    const start = Math.round(Number(seg.start));
    const finish = Math.round(Number(seg.finish));
    if (finish > start) cleaned.push({ start, finish });
  }
  cleaned.sort((a, b) => a.start - b.start || a.finish - b.finish);
  const merged: TaskSegment[] = [];
  for (const seg of cleaned) {
    const prev = merged[merged.length - 1];
    if (prev && seg.start <= prev.finish) {
      prev.finish = Math.max(prev.finish, seg.finish);
    } else {
      merged.push({ ...seg });
    }
  }
  return merged;
}

export function hasSplitSegments(activity: ActivitySplitLike | null | undefined): boolean {
  if (!activity) return false;
  return normalizeSegments(activity.segments).length >= 2;
}

export function getActivitySegments(
  activity: ActivitySplitLike | null | undefined,
  schedStart = 0,
  schedFinish?: number,
): ActivitySegmentsSummary {
  const s0 = Number.isFinite(schedStart) ? Math.round(schedStart) : 0;
  const dur = Math.max(0, Math.round(Number(activity?.dur || 0)));
  const f0 = Number.isFinite(schedFinish) ? Math.max(s0, Math.round(schedFinish as number)) : s0 + dur;

  const existing = normalizeSegments(activity?.segments);
  const segments: TaskSegment[] =
    existing.length >= 2
      ? existing
      : f0 > s0
        ? [{ start: s0, finish: f0 }]
        : dur > 0
          ? [{ start: s0, finish: s0 + dur }]
          : [];

  const gaps: SplitGap[] = [];
  for (let i = 0; i + 1 < segments.length; i++) {
    const from = segments[i].finish;
    const to = segments[i + 1].start;
    if (to > from) {
      gaps.push({ index: i, from, to, widthDays: to - from });
    }
  }

  const spanStart = segments.length ? segments[0].start : s0;
  const spanFinish = segments.length ? segments[segments.length - 1].finish : f0;
  const workDays = segments.reduce((sum, seg) => sum + (seg.finish - seg.start), 0);

  return {
    segments,
    gaps,
    spanStart,
    spanFinish,
    workDays,
    isSplit: segments.length >= 2,
  };
}

export function splitActivityAt<T extends ActivitySplitLike>(
  activity: T,
  options: SplitOptions = {},
): { ok: true; activity: T; segments: TaskSegment[] } | { ok: false; error: string } {
  if (!activity) return { ok: false, error: 'No activity selected' };
  const dur = Math.max(0, Math.round(Number(activity.dur || 0)));
  if (activity.milestone || dur < 2) {
    return { ok: false, error: 'Activity duration must be at least 2 days to split' };
  }

  const gapDays = Math.max(1, Math.round(Number(options.gapDays ?? 2)));
  const summary = getActivitySegments(activity, options.schedStart ?? 0, options.schedFinish);
  if (summary.segments.length === 0) {
    return { ok: false, error: 'Activity has no active span to split' };
  }

  let targetIdx = -1;
  let splitPoint = 0;

  if (typeof options.splitDay === 'number' && Number.isFinite(options.splitDay)) {
    const reqDay = Math.round(options.splitDay);
    targetIdx = summary.segments.findIndex((seg) => reqDay > seg.start && reqDay < seg.finish);
    if (targetIdx >= 0) {
      splitPoint = reqDay;
    }
  }

  if (targetIdx < 0) {
    let bestSpan = 1;
    summary.segments.forEach((seg, idx) => {
      const len = seg.finish - seg.start;
      if (len > bestSpan) {
        bestSpan = len;
        targetIdx = idx;
      }
    });
    if (targetIdx < 0) {
      return { ok: false, error: 'No segment is wide enough (minimum 2 days) to split further' };
    }
    const targetSeg = summary.segments[targetIdx];
    splitPoint = targetSeg.start + Math.floor((targetSeg.finish - targetSeg.start) / 2);
  }

  const nextSegments: TaskSegment[] = [];
  summary.segments.forEach((seg, idx) => {
    if (idx < targetIdx) {
      nextSegments.push({ ...seg });
    } else if (idx === targetIdx) {
      nextSegments.push({ start: seg.start, finish: splitPoint });
      nextSegments.push({ start: splitPoint + gapDays, finish: seg.finish + gapDays });
    } else {
      nextSegments.push({ start: seg.start + gapDays, finish: seg.finish + gapDays });
    }
  });

  const normalized = normalizeSegments(nextSegments);
  const nextActivity: T = {
    ...activity,
    splittable: true,
    segments: normalized,
  };
  return { ok: true, activity: nextActivity, segments: normalized };
}

export function joinActivitySegments<T extends ActivitySplitLike>(
  activity: T,
  gapIndex?: number,
): { ok: true; activity: T; segments: TaskSegment[] } | { ok: false; error: string } {
  if (!activity) return { ok: false, error: 'No activity selected' };
  const current = normalizeSegments(activity.segments);
  if (current.length < 2) {
    return { ok: false, error: 'Activity is not split' };
  }

  if (typeof gapIndex === 'number' && Number.isInteger(gapIndex) && gapIndex >= 0 && gapIndex < current.length - 1) {
    const gapWidth = current[gapIndex + 1].start - current[gapIndex].finish;
    const next: TaskSegment[] = [];
    for (let i = 0; i < current.length; i++) {
      if (i < gapIndex) {
        next.push({ ...current[i] });
      } else if (i === gapIndex) {
        next.push({ start: current[i].start, finish: current[i + 1].finish - gapWidth });
      } else if (i === gapIndex + 1) {
        continue;
      } else {
        next.push({ start: current[i].start - gapWidth, finish: current[i].finish - gapWidth });
      }
    }
    const normalized = normalizeSegments(next);
    if (normalized.length <= 1) {
      const cleaned = { ...activity };
      delete cleaned.segments;
      return { ok: true, activity: cleaned, segments: normalized };
    }
    return { ok: true, activity: { ...activity, segments: normalized }, segments: normalized };
  }

  const totalWork = current.reduce((sum, seg) => sum + (seg.finish - seg.start), 0);
  const start = current[0].start;
  const cleaned = { ...activity };
  delete cleaned.segments;
  return {
    ok: true,
    activity: cleaned,
    segments: [{ start, finish: start + totalWork }],
  };
}

export function updateProjectActivitySplit<
  P extends { activities: ActivitySplitLike[]; [key: string]: unknown },
>(
  project: P,
  activityId: string,
  updater: (act: ActivitySplitLike) => ActivitySplitLike,
): P {
  return {
    ...project,
    activities: (project.activities || []).map((a) => (a.id === activityId ? updater(a) : a)),
  };
}

export function toSlvSplitSegments(
  segments: readonly TaskSegment[] | undefined | null,
  minsPerDay = 480,
): SlvSplitSegmentLike[] {
  const m = minsPerDay > 0 ? minsPerDay : 480;
  return normalizeSegments(segments).map((seg) => ({
    start_min: Math.round(seg.start * m),
    end_min: Math.round(seg.finish * m),
  }));
}

export const SPLIT_UI_LABELS = {
  splitBtn: 'Split',
  joinBtn: 'Join',
  splitSectionTitle: 'Task Split Segments',
  floatPathsBtn: 'Float Paths',
  floatPathsTab: 'Float Paths',
  cmdPaletteBtn: 'Cmd+K',
} as const;

export function fromSlvSplitSegments(
  splits: readonly SlvSplitSegmentLike[] | undefined | null,
  minsPerDay = 480,
): TaskSegment[] {
  if (!Array.isArray(splits) || splits.length === 0) return [];
  const m = minsPerDay > 0 ? minsPerDay : 480;
  return normalizeSegments(
    splits.map((s) => ({
      start: Math.round(Number(s.start_min || 0) / m),
      finish: Math.round(Number(s.end_min || 0) / m),
    })),
  );
}
