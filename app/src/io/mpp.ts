import { parseMPPSync } from '../../vendor/tsmpp/parse-mpp.js';
import { mspxmlToProject, isMSPXML } from './mspxml.ts';
import * as E from '../engine/engine.js';
import { engineApi } from '../engine/engineApi.js';
import { tr } from '../i18n/index.js';
import { mppIso, mppSplit, mppTime } from './mppProgress.ts';
import type { NativeMppProgress, NativeMppTask } from './mppProgress.ts';

export interface MppImportOptions {
  name?: string;
}

export interface MppImportResult {
  project: Record<string, any>;
  meta: Record<string, any>;
}

const LINK: Record<string | number, string> = { 0: 'FF', 1: 'FS', 2: 'SF', 3: 'SS', FF: 'FF', FS: 'FS', SF: 'SF', SS: 'SS' };
const day0Of = (iso: unknown): number | null => {
  const s = String(iso || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  return Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
};
const daysBetween = (a: unknown, b: unknown): number => {
  const A = day0Of(a), B = day0Of(b);
  if (A == null || B == null) return 0;
  return Math.max(0, Math.round((B - A) / 86400000));
};
const isoDay = (v: unknown): string => String(v || '').slice(0, 10);

export function isOleCompound(bytes: Uint8Array | ArrayBuffer | ArrayLike<number> | null | undefined): boolean {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array((bytes || 0) as any);
  return b.length >= 4 && b[0] === 0xD0 && b[1] === 0xCF && b[2] === 0x11 && b[3] === 0xE0;
}

export function afterMppDecoderReady(name: string, run: () => void): void {
  if (/\.mpp$/i.test(name)) {
    void engineApi.load().then(run);
  } else {
    run();
  }
}

function nativeMppProgress(bytes: Uint8Array): NativeMppProgress | null {
  try {
    const raw = engineApi.decodeMppProgress(bytes);
    if (!raw) return null;
    const result = JSON.parse(raw) as { ok: boolean; progress?: NativeMppProgress };
    return result.ok ? (result.progress ?? null) : null;
  } catch {
    return null;
  }
}

export function mppDataToProject(data: Record<string, any>, o: MppImportOptions = {}): MppImportResult {
  if (!data || !Array.isArray(data.tasks)) throw new Error('The .mpp file has no tasks.');
  const startISO = isoDay(data.startDate) || isoDay((data.tasks.find((t: Record<string, any>) => t.startDate) || {}).startDate) || '2024-07-15';
  const day0Ms = day0Of(startISO) ?? Date.UTC(2024, 6, 15);
  const jsDow = new Date(day0Ms).getUTCDay();
  const day0 = jsDow === 0 ? 6 : jsDow - 1;
  const wk5 = [true, true, true, true, true, false, false], wk7 = [true, true, true, true, true, true, true];
  const tasks: Record<string, any>[] = data.tasks.filter((t: Record<string, any>) => t && (t.name || t.startDate || t.finishDate));
  if (!tasks.length) throw new Error('The .mpp file has no dated tasks to import.');
  const idOf = (t: Record<string, any>) => 'T' + t.id;
  const byUid = new Map<any, Record<string, any>>(tasks.map((t) => [t.id, t]));
  let maxDay = 30;
  const taskSplits = new Map<string, ReturnType<typeof mppSplit>>();
  const activities = tasks.map((t) => {
    const start = isoDay(t.startDate) || startISO;
    const finish = isoDay(t.finishDate) || start;
    const sDay = Math.max(0, daysBetween(startISO, start));
    const fDay = Math.max(sDay, daysBetween(startISO, finish));
    maxDay = Math.max(maxDay, fDay + 30);
    const dur = t.isMilestone || t.isSummary ? 0 : Math.max(0, Math.round(t.durationDays != null ? t.durationDays : Math.max(0, fDay - sDay)));
    const preds = (t.predecessors || []).map((p: Record<string, any>) => {
      const pred = byUid.get(p.taskId);
      if (!pred) return null;
      const type = LINK[p.type] || LINK[Number(p.type)] || 'FS';
      return { id: idOf(pred), type, lag: 0 };
    }).filter(Boolean);
    const parent = t.parentId != null && byUid.has(t.parentId) ? idOf(byUid.get(t.parentId)!) : 'W';
    const actualStart = t.actualStart || null, actualFinish = t.actualFinish || null;
    const native = t.nativeProgress as NativeMppTask | undefined;
    const split = mppSplit(native, day0Ms, mppTime(actualStart || t.startDate) ?? day0Ms,
      mppTime(actualFinish || t.finishDate) ?? day0Ms);
    const id = idOf(t);
    if (!t.isSummary && (split.gaps.length || native?.stop != null || native?.resume != null)) taskSplits.set(id, split);
    const pctComplete = actualFinish ? 100 : Math.max(0, Math.min(100, Number(t.percentComplete) || 0));
    const complete = pctComplete === 100;
    const remDur = complete ? 0 : Math.max(0, t.remainingDurationDays ?? dur * (1 - pctComplete / 100));
    const progress: { status?: string; actualStart?: string | null; actualFinish?: string | null; pctComplete?: number; physicalPercentComplete?: number; actStart?: number; actFinish?: number; remDur?: number; remain?: number } = !t.isSummary && (actualStart || pctComplete) ? {
      status: complete ? 'Complete' : 'Active', actualStart, actualFinish, pctComplete,
      physicalPercentComplete: t.physicalPercentComplete ?? pctComplete,
      actStart: daysBetween(startISO, actualStart || start), remDur,
      ...(complete ? { actFinish: daysBetween(startISO, actualFinish || finish) + (dur ? 1 : 0) } : { remain: remDur }),
    } : {};
    return {
      ...progress,
      ...(native?.stop != null ? { suspend: native.stop } : {}),
      ...(native?.resume != null ? { resume: native.resume } : {}),
      ...(split.segments.length > 1 ? { segments: split.segments } : {}),
      ...(split.mppSplitParts.length ? { mppSplitParts: split.mppSplitParts } : {}),
      recordedStart: t.startDate, recordedFinish: t.finishDate, id, name: String(t.name || id), dur, preds, req: {}, crash: null, cal: 'wd5', wbs: parent,
    };
  });
  const horizon = Math.max(60, maxDay);
  const project = {
    startDate: startISO,
    dataDate: daysBetween(startISO, data.statusDate),
    mppStatusDate: mppTime(data.statusDate),
    name: String(o.name || data.name || 'MPP'),
    activities,
    resources: [],
    calendars: {
      wd5: E.makeCalendar('wd5', '5-day week', wk5, day0, horizon),
      all7: E.makeCalendar('all7', '24/7', wk7, day0, horizon),
    } as Record<string, ReturnType<typeof E.makeCalendar> & { mppGaps?: [number, number][] }>,
    defaultCal: 'wd5',
    horizon,
    dayCost: 0,
  };
  for (const activity of activities) {
    const split = taskSplits.get(activity.id);
    if (!split) continue;
    const cal = 'mpp-' + activity.id;
    project.calendars[cal] = {
      ...E.makeCalendarWithExceptions(cal, 'MS Project · ' + activity.id, wk5, day0, horizon, split.closedDays, []),
      mppGaps: split.gaps,
    };
    activity.cal = cal;
  }
  const active = activities.filter(a => a.status === 'Active');
  for (const a of active) {
    if (a.resume != null) continue;
    const worked = Math.max(0, Math.round(a.dur - (a.remDur ?? 0)));
    const restart = E.addWork(project.calendars.wd5, a.actStart ?? 0, worked);
    Object.assign(a, { resume: day0Ms + restart * 86400000 + 8 * 3600000 });
  }
  if (active.length || taskSplits.size || project.mppStatusDate != null) Object.assign(project, { mspProgress: true });
  return {
    project,
    meta: { kind: 'MPP', source: 'mpp', name: project.name, startISO, day0: startISO, dataDate: isoDay(data.statusDate), undatedTasks: data.undatedTasks || 0, taskCount: activities.length },
  };
}

export function mppToProject(bytes: Uint8Array | ArrayBuffer | ArrayLike<number>, o: MppImportOptions = {}): MppImportResult {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array((bytes || 0) as any);
  const probe = engineApi.inspectMpp(b);
  const head = new TextDecoder('latin1').decode(b.subarray(0, 4096)).replace(/^\xEF\xBB\xBF/, '').trimStart();
  if ((probe && probe.isXml) || isMSPXML(head) || /^\s*<\?xml/i.test(head) || /^\s*<Project\b/i.test(head)) {
    return mspxmlToProject(new TextDecoder('utf-8').decode(b), o);
  }
  if (!(probe ? probe.isOle : isOleCompound(b))) throw new Error('Not a Microsoft Project .mpp file (expected an OLE compound document).');
  let data: Record<string, any>;
  try {
    data = parseMPPSync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  } catch (err: any) {
    const msg = String(err && err.message || err);
    if (/password|Encrypted/i.test(msg)) throw new Error('This .mpp is password-protected. Save a copy without a password, or save as XML.');
    if (/Props14|MPP12|MPP9|Project 2010/i.test(msg)) throw new Error('This .mpp is an older Project format. Open it in Microsoft Project and save as Project 2010 or later, or as XML.');
    throw new Error(tr('import.mpp_xml'));
  }
  const native = nativeMppProgress(b);
  if (native) {
    data.statusDate = mppIso(native.statusDate) ?? data.statusDate;
    for (const task of data.tasks) task.nativeProgress = native.tasks[task.id];
  }
  return mppDataToProject(data, o);
}
