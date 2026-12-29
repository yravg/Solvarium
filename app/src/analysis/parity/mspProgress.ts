type Fields = Record<string, any>;
type Calendar = { add(start: number, duration: number, asStart: boolean): number };

export function applyMspReplay(
  task: Fields,
  row: Fields,
  calendar: Calendar,
  unitsPerHour: number,
  ms: (v: string) => number | null,
) {
  if (!row.msp_percent_complete || task.status === 'NotStart') return;
  task.mspPercent = Number(row.msp_percent_complete);
  task.suspend = ms(row.suspend_date);
  const start = task.actStart ?? ms(row.msp_start);
  const total = Math.round(Number(row.target_drtn_hr_cnt) * unitsPerHour);
  if (start == null) {
    if (task.actEnd != null) task.actStart = calendar.add(task.actEnd, -total, true);
    return;
  }
  task.actStart = start;
  if (task.status === 'Complete') {
    task.actEnd ??= total ? calendar.add(start, total, false) : start;
    return;
  }
  const worked = Math.max(0, total - task.dur);
  task.resume = ms(row.resume_date) ?? ms(row.suspend_date) ?? (worked ? calendar.add(start, worked, true) : start);
}

export function presentMspProgress(project: Fields, meta: Fields, network: Fields) {
  const zero = Date.parse(meta.day0 + 'T00:00:00Z');
  const day = (ms: number) => Math.max(0, Math.floor((ms - zero) / 86400000));
  const byId = new Map<string, Fields>(project.activities.map((a: Fields) => [a.id, a]));
  project.startDate = meta.day0;
  for (const task of network.tasks) {
    const a = byId.get(meta.taskIdMap[task.id]);
    if (!a || task.status === 'NotStart') continue;
    const source = meta.actuals[a.id];
    a.actualStart = source.actStart;
    a.actualFinish = source.actFinish;
    a.pctComplete = task.mspPercent;
    a.physicalPercentComplete = source.pct;
    a.remDur = task.dur / (60 * network.calMeta[task.cal].hoursPerDay);
    if (task.actStart != null) a.actStart = day(task.actStart);
    if (task.actEnd != null) a.actFinish = Math.max(a.actStart, Math.ceil((task.actEnd - zero) / 86400000));
    if (task.resume != null) a.resume = task.resume;
    if (task.suspend != null) a.suspend = task.suspend;
  }
}

export function mspFinishDay(project: Fields, result: Fields): number {
  const end = result.makespan;
  if (!project?.mspProgress || !end) return end;
  const endsWithMilestone = project.activities.some(
    (a: Fields) => result.F?.[a.id] === end && result.S?.[a.id] === end,
  );
  return endsWithMilestone ? end : end - 1;
}
