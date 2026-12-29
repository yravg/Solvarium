import {
  wasmParityMspFinishDay,
  wasmParityMspPresentBatch,
} from '../../engine/analysisWasmBridge.ts';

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
  const tasks = network.tasks || [];
  if (tasks.length > 0) {
    const n = tasks.length;
    const st = new Uint8Array(n);
    const dur = new Float64Array(n);
    const hpd = new Float64Array(n);
    const asMs = new Float64Array(n);
    const aeMs = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const t = tasks[i];
      st[i] = t.status === 'NotStart' ? 0 : t.status === 'Complete' ? 2 : 1;
      dur[i] = t.dur || 0;
      hpd[i] = (network.calMeta[t.cal] && network.calMeta[t.cal].hoursPerDay) || 8;
      asMs[i] = t.actStart != null ? t.actStart : NaN;
      aeMs[i] = t.actEnd != null ? t.actEnd : NaN;
    }
    const w = wasmParityMspPresentBatch(zero, st, dur, hpd, asMs, aeMs);
    if (w) {
      for (let i = 0; i < n; i++) {
        const task = tasks[i];
        const a = byId.get(meta.taskIdMap[task.id]);
        if (!a || task.status === 'NotStart') continue;
        const source = meta.actuals[a.id];
        a.actualStart = source.actStart;
        a.actualFinish = source.actFinish;
        a.pctComplete = task.mspPercent;
        a.physicalPercentComplete = source.pct;
        a.remDur = w[i * 3];
        if (!Number.isNaN(w[i * 3 + 1])) a.actStart = w[i * 3 + 1];
        if (!Number.isNaN(w[i * 3 + 2])) a.actFinish = w[i * 3 + 2];
        if (task.resume != null) a.resume = task.resume;
        if (task.suspend != null) a.suspend = task.suspend;
      }
      return;
    }
  }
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
  const acts = project.activities || [];
  if (acts.length >= 16) {
    const actS = new Float64Array(acts.length);
    const actF = new Float64Array(acts.length);
    for (let i = 0; i < acts.length; i++) {
      const id = acts[i].id;
      actS[i] = result.S?.[id] ?? NaN;
      actF[i] = result.F?.[id] ?? NaN;
    }
    const w = wasmParityMspFinishDay(end, true, actS, actF);
    if (w != null) return w;
  }
  const endsWithMilestone = project.activities.some(
    (a: Fields) => result.F?.[a.id] === end && result.S?.[a.id] === end,
  );
  return endsWithMilestone ? end : end - 1;
}
