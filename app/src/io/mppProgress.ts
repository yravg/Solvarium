export interface NativeMppTask {
  stop: number | null;
  resume: number | null;
  splitParts: [number, number][];
}

export interface NativeMppProgress {
  statusDate: number | null;
  tasks: Record<string, NativeMppTask>;
}

const DAY = 86400000;
const MINUTE = 60000;

export function mppTime(value: unknown): number | null {
  if (typeof value !== 'string' || !value) return null;
  const time = Date.parse(value.endsWith('Z') ? value : value + 'Z');
  return Number.isFinite(time) ? time : null;
}

export const mppIso = (time: number | null | undefined): string | undefined =>
  time == null ? undefined : new Date(time).toISOString();

export function mppSplit(task: NativeMppTask | undefined, origin: number, start: number, finish: number) {
  const day = (time: number) => Math.max(0, Math.floor((time - origin) / DAY));
  const endDay = (time: number) => Math.max(0, Math.ceil((time - origin) / DAY));
  const { stop, resume } = task ?? {};
  const interrupted = stop != null && resume != null && start < stop && stop < resume && resume < finish;
  const mppSplitParts = task?.splitParts.length ? task.splitParts :
    interrupted ? [[start, stop], [resume, finish]] as [number, number][] : [];
  const gaps = mppSplitParts.slice(1).map(([nextStart], index): [number, number] =>
    [mppSplitParts[index][1], nextStart]);
  const segments: { start: number; finish: number }[] = [];
  for (const [s, f] of mppSplitParts) {
    const current = { start: day(s), finish: endDay(f) };
    const prior = segments.at(-1);
    if (prior && current.start <= prior.finish) {
      prior.finish = Math.max(prior.finish, current.finish);
    } else if (current.start < current.finish) {
      segments.push(current);
    }
  }
  const closedDays: number[] = [];
  for (const [s, f] of gaps) {
    for (let i = endDay(s); i < day(f); i++) closedDays.push(i);
  }
  return { mppSplitParts, gaps, segments, closedDays };
}

export function mppMinuteShifts(
  calendar: { mppGaps?: [number, number][] },
  date: number,
  working: boolean,
  fallback: [number, number][],
): [number, number][] {
  if (!working) return [];
  if (!calendar.mppGaps) return fallback;
  const gaps = calendar.mppGaps;
  let low = 0, high = gaps.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (gaps[mid][1] <= date) low = mid + 1;
    else high = mid;
  }
  let shifts: [number, number][] = [[480, 720], [780, 1020]];
  for (let i = low; i < gaps.length; i++) {
    const [from, to] = gaps[i];
    if (from >= date + DAY) break;
    const left = Math.floor((from - date) / MINUTE);
    const right = Math.ceil((to - date) / MINUTE);
    shifts = shifts.flatMap(([start, finish]) => {
      if (right <= start || left >= finish) return [[start, finish]];
      const remaining: [number, number][] = [];
      if (left > start) remaining.push([start, left]);
      if (right < finish) remaining.push([right, finish]);
      return remaining;
    });
  }
  return shifts;
}

export function mppReplayDataDate(nativeDate: number | null | undefined, currentDate: number): number {
  return nativeDate != null && Math.floor(nativeDate / DAY) === Math.floor(currentDate / DAY)
    ? nativeDate : currentDate;
}
