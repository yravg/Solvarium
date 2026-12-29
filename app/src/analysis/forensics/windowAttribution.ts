import { engineApi } from '../../engine/engineApi.js';
import { addDaysIso, dataDateIso, daysBetweenIso, finishActivity, finishIso, prep, wdDiff } from './rev.ts';
import { windowPaths } from './windows.ts';

export type DelayParty = 'employer' | 'contractor' | 'neutral';

export interface WindowAttributionEvent {
  id: string;
  title?: string;
  date?: string;
  from?: string;
  to?: string;
  tag?: string;
  via?: string;
  fragnet?: {
    acts?: Array<{ id: string; dur?: number }>;
    ties?: Array<{ from?: string; to?: string }>;
  };
}

export interface WindowAttributionRow {
  n: number;
  label: string;
  fromLabel: string;
  toLabel: string;
  fromDd: string;
  toDd: string;
  totalDelayWd: number;
  employerWd: number;
  contractorWd: number;
  neutralWd: number;
  concurrentWd: number;
  compensableWd: number;
  netEotWd: number;
  unattributedWd: number;
  concurrencyFlag: boolean;
  overlapFrom: string | null;
  overlapTo: string | null;
  onPathEventIds: string[];
}

export interface WindowAttributionTotals {
  totalDelayWd: number;
  employerWd: number;
  contractorWd: number;
  neutralWd: number;
  concurrentWd: number;
  compensableWd: number;
  netEotWd: number;
  unattributedWd: number;
  concurrentWindows: number;
}

export interface WindowAttributionSummary {
  mip: string;
  windows: WindowAttributionRow[];
  totals: WindowAttributionTotals;
}

const DAY_MS = 86400000;

export function normalizeParty(tag: unknown): DelayParty {
  const s = String(tag || '').trim().toLowerCase();
  if (s === 'employer' || s === 'excusable' || s === 'compensable' || s === 'owner' || s === 'client') return 'employer';
  if (s === 'contractor' || s === 'non-excusable' || s === 'inexcusable') return 'contractor';
  return 'neutral';
}

function isWorkDay(rev: any, day: number): boolean {
  const cal = rev.project?.calendars?.[rev.project?.defaultCal];
  if (cal?.isWork && day >= 0 && day < cal.isWork.length) return !!cal.isWork[day];
  const ms = Date.parse(rev.startDate + 'T00:00:00Z') + day * DAY_MS;
  const wd = new Date(ms).getUTCDay();
  return wd !== 0 && wd !== 6;
}

function addWorkDaysIso(rev: any, iso: string, wd: number): string {
  let day = daysBetweenIso(rev.startDate, iso);
  if (!Number.isFinite(day)) return iso;
  let rem = Number.isFinite(wd) ? Math.min(100000, Math.max(0, Math.round(wd))) : 0;
  while (rem > 0) {
    if (isWorkDay(rev, day)) {
      rem -= 1;
      if (rem === 0) break;
    }
    day += 1;
  }
  return addDaysIso(rev.startDate, day);
}

export function resolveEventVias(ev: WindowAttributionEvent): string[] {
  const own = new Set((ev.fragnet?.acts || []).map(a => a.id));
  const out: string[] = [];
  if (ev.via && String(ev.via).trim()) out.push(String(ev.via).trim());
  for (const t of ev.fragnet?.ties || []) {
    if (t.to && !own.has(t.to)) out.push(String(t.to).trim());
    if (t.from && !own.has(t.from)) out.push(String(t.from).trim());
  }
  return [...new Set(out)];
}

export function resolveEventSpan(ev: WindowAttributionEvent, rev: any): [string, string] | null {
  const s = String(ev.from || ev.date || '').trim();
  if (!s) return null;
  let e = String(ev.to || '').trim();
  if (!e) {
    const dur = (ev.fragnet?.acts || []).reduce((acc, a) => acc + Math.max(0, Number(a.dur) || 0), 0);
    e = dur > 0 ? addWorkDaysIso(rev, s, dur) : s;
  }
  return s <= e ? [s, e] : [e, s];
}

export function computeWindowAttribution(revsInput: any[], events: WindowAttributionEvent[] = []): WindowAttributionSummary {
  if (revsInput.length >= 2 && engineApi.enabled()) {
    const revisions = revsInput.map(r => ({ label: r.label || '', startDate: r.startDate, project: engineApi.analysisProjectInput(r.project) }));
    const result = engineApi.analysisCall('analysis_forensics_windows', { revisions, events }, null);
    if (result.ok) return result;
  }
  const prepped = (revsInput || []).map(r => prep(r));
  const ordered = prepped
    .map((r, i) => ({ dd: dataDateIso(r), i, r }))
    .sort((a, b) => a.dd.localeCompare(b.dd) || a.i - b.i)
    .map(x => x.r);

  const totals: WindowAttributionTotals = {
    totalDelayWd: 0,
    employerWd: 0,
    contractorWd: 0,
    neutralWd: 0,
    concurrentWd: 0,
    compensableWd: 0,
    netEotWd: 0,
    unattributedWd: 0,
    concurrentWindows: 0,
  };
  const windows: WindowAttributionRow[] = [];

  for (let i = 1; i < ordered.length; i++) {
    const A = ordered[i - 1];
    const B = ordered[i];
    const fromDd = dataDateIso(A);
    const toDd = dataDateIso(B);
    const paths = windowPaths(A, B);
    const fa = finishActivity(A);
    const fb = finishActivity(B);
    const faIso = fa ? finishIso(A, fa) : null;
    const fbIso = fb ? finishIso(B, fb) : null;
    const rawDf = faIso && fbIso ? wdDiff(B, faIso, fbIso) : 0;
    const totalDelayWd = Number.isFinite(rawDf) ? Number(rawDf) : 0;

    const onPath = new Set<string>([
      ...paths.before.map((c: any) => c.id),
      ...paths.before.map((c: any) => c.now).filter(Boolean),
      ...paths.after.map((c: any) => c.id),
    ]);

    const wStartRaw = daysBetweenIso(B.startDate, fromDd);
    const wEndRaw = daysBetweenIso(B.startDate, toDd);
    const wStart = Number.isFinite(wStartRaw) ? wStartRaw : 0;
    const wEnd = Number.isFinite(wEndRaw) ? Math.max(wStart, wEndRaw) : wStart;

    const empDays = new Set<number>();
    const conDays = new Set<number>();
    const neuDays = new Set<number>();
    const onPathEventIds: string[] = [];


    for (const ev of events || []) {
      const span = resolveEventSpan(ev, B);
      if (!span) continue;
      const [es, ee] = span;
      if (es > toDd || ee < fromDd) continue;
      const vias = resolveEventVias(ev);
      if (!vias.some(v => onPath.has(v))) continue;

      const party = normalizeParty(ev.tag);
      onPathEventIds.push(ev.id);


      const d0Raw = daysBetweenIso(B.startDate, es);
      const d1Raw = daysBetweenIso(B.startDate, ee);
      const d0 = Math.max(wStart, Number.isFinite(d0Raw) ? d0Raw : wStart);
      const d1 = Math.min(i + 1 < ordered.length ? wEnd - 1 : wEnd, Number.isFinite(d1Raw) ? d1Raw : d0);
      const bucket = party === 'employer' ? empDays : party === 'contractor' ? conDays : neuDays;
      for (let d = d0; d <= d1; d++) {
        if (isWorkDay(B, d)) bucket.add(d);
      }
    }

    const overlapDays = [...empDays].filter(d => conDays.has(d)).sort((a, b) => a - b);
    const concurrentWd = overlapDays.length;
    const concurrencyFlag = concurrentWd > 0;
    const overlapFrom = overlapDays.length ? addDaysIso(B.startDate, overlapDays[0]) : null;
    const overlapTo = overlapDays.length ? addDaysIso(B.startDate, overlapDays[overlapDays.length - 1]) : null;

    const employerWd = empDays.size;
    const contractorWd = conDays.size;
    const neutralWd = neuDays.size;
    const compensableWd = Math.max(0, employerWd - concurrentWd);
    const netEotWd = new Set([...empDays, ...neuDays]).size;
    const unionCount = new Set([...empDays, ...conDays, ...neuDays]).size;
    const unattributedWd = Math.max(0, totalDelayWd - unionCount);

    totals.totalDelayWd += totalDelayWd;
    totals.employerWd += employerWd;
    totals.contractorWd += contractorWd;
    totals.neutralWd += neutralWd;
    totals.concurrentWd += concurrentWd;
    totals.compensableWd += compensableWd;
    totals.netEotWd += netEotWd;
    totals.unattributedWd += unattributedWd;
    if (concurrencyFlag) totals.concurrentWindows += 1;

    windows.push({
      n: i,
      label: 'W' + i,
      fromLabel: A.label || ('Rev ' + i),
      toLabel: B.label || ('Rev ' + (i + 1)),
      fromDd,
      toDd,
      totalDelayWd,
      employerWd,
      contractorWd,
      neutralWd,
      concurrentWd,
      compensableWd,
      netEotWd,
      unattributedWd,
      concurrencyFlag,
      overlapFrom,
      overlapTo,
      onPathEventIds,
    });
  }

  return { mip: 'MIP 3.3', windows, totals };
}
