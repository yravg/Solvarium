export function lastWorkedDay(activity: { dur: number; kind?: string }, start: number, end: number): number {
  const spansWork = activity.dur > 0 || (activity.kind === 'LOE' && end > start);
  return spansWork && end > 0 ? end - 1 : end;
}
