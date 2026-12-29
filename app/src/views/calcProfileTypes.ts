import { engineApi } from '../engine/engineApi.js';

export type CalcProfileId = 'solvarium' | 'p6' | 'msp';
export type DateDisplayMode = 'recorded' | 'recalculated';

export interface CalcProfileSpec {
  id: CalcProfileId;
  label: string;
  shortLabel: string;
  progressMode: 'Retained logic' | 'Progress override' | 'Actual dates';
  lagCal: 'rcal_Predecessor' | 'rcal_Successor' | 'rcal_24hr' | 'rcal_Project';
  criticalType: 'CT_TotFloat' | 'CT_DrivPath';
  milestoneRule: 'predecessor' | 'calendar-start';
  ruleSummary: string;
}

export interface ProjectCalcProfileState {
  profile: CalcProfileId;
  dateMode: DateDisplayMode;
  progressMode: CalcProfileSpec['progressMode'];
  lagCal: CalcProfileSpec['lagCal'];
  criticalType: CalcProfileSpec['criticalType'];
  milestoneRule: CalcProfileSpec['milestoneRule'];
}

export interface RecordedDateDelta {
  id: string;
  name: string;
  recordedStartDay: number;
  recordedFinishDay: number;
  calcStartDay: number;
  calcFinishDay: number;
  startShiftDays: number;
  finishShiftDays: number;
}

export interface RecordedComparisonSummary {
  hasRecorded: boolean;
  source: string;
  totalCompared: number;
  shiftedCount: number;
  maxShiftDays: number;
  deltas: RecordedDateDelta[];
}

export const CALC_PROFILES: Record<CalcProfileId, CalcProfileSpec> = {
  solvarium: {
    id: 'solvarium',
    label: 'Solvarium',
    shortLabel: 'Solvarium',
    progressMode: 'Retained logic',
    lagCal: 'rcal_Predecessor',
    criticalType: 'CT_TotFloat',
    milestoneRule: 'predecessor',
    ruleSummary: 'Retained logic · Pred lag cal · TF ≤ 0',
  },
  p6: {
    id: 'p6',
    label: 'Primavera P6',
    shortLabel: 'Primavera P6',
    progressMode: 'Retained logic',
    lagCal: 'rcal_Predecessor',
    criticalType: 'CT_DrivPath',
    milestoneRule: 'predecessor',
    ruleSummary: 'Retained logic · Pred lag cal · Longest path',
  },
  msp: {
    id: 'msp',
    label: 'MS Project',
    shortLabel: 'MS Project',
    progressMode: 'Progress override',
    lagCal: 'rcal_Successor',
    criticalType: 'CT_TotFloat',
    milestoneRule: 'calendar-start',
    ruleSummary: 'Progress override · Succ lag cal · TF ≤ 0',
  },
};

export const CALC_PROFILE_LIST: CalcProfileSpec[] = [
  CALC_PROFILES.solvarium,
  CALC_PROFILES.p6,
  CALC_PROFILES.msp,
];

const DAY_MS = 86400000;

function parseIsoDayMs(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '').trim());
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3]);
}

function parseFlexibleDateMs(raw: unknown): number | null {
  if (raw == null) return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw > 1e10 ? raw : null;
  }
  const s = String(raw).trim();
  if (!s) return null;
  const iso = parseIsoDayMs(s);
  if (iso != null) return iso;
  const dmy = /^(\d{2})\.(\d{2})\.(\d{4})/.exec(s);
  if (dmy) return Date.UTC(+dmy[3], +dmy[2] - 1, +dmy[1]);
  const parsed = Date.parse(s);
  return Number.isFinite(parsed) ? parsed : null;
}

function dayOffsetFromMs(day0Ms: number, targetMs: number): number {
  const utcDay = Date.UTC(
    new Date(targetMs).getUTCFullYear(),
    new Date(targetMs).getUTCMonth(),
    new Date(targetMs).getUTCDate(),
  );
  return Math.round((utcDay - day0Ms) / DAY_MS);
}

function msToIso(ms: number): string {
  const d = new Date(ms);
  return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : '';
}

export function normalizeProfileId(raw: unknown): CalcProfileId {
  const s = String(raw || '').toLowerCase();
  if (s === 'p6' || s === 'primavera' || s === 'primaverap6') return 'p6';
  if (s === 'msp' || s === 'msproject') return 'msp';
  return 'solvarium';
}

export function resolveRustProfileDefaults(id: CalcProfileId): CalcProfileSpec {
  const base = CALC_PROFILES[id];
  const fromRust = engineApi.p6ProfileDefaults(id) as Record<string, unknown> | null;
  if (!fromRust || typeof fromRust !== 'object' || typeof fromRust.progressMode !== 'string') return base;
  const progressMode =
    fromRust.progressMode === 'Progress override' || fromRust.progressMode === 'Actual dates'
      ? (fromRust.progressMode as CalcProfileSpec['progressMode'])
      : 'Retained logic';
  const lagCal =
    fromRust.lagCal === 'rcal_Successor' ||
    fromRust.lagCal === 'rcal_24hr' ||
    fromRust.lagCal === 'rcal_Project'
      ? (fromRust.lagCal as CalcProfileSpec['lagCal'])
      : 'rcal_Predecessor';
  const criticalType =
    fromRust.criticalType === 'CT_DrivPath' ? 'CT_DrivPath' : 'CT_TotFloat';
  return {
    ...base,
    progressMode,
    lagCal,
    criticalType,
  };
}

export function inferDefaultProfileForKind(kind: unknown): CalcProfileId {
  const k = String(kind || '').toUpperCase();
  if (k === 'XER' || k === 'P6XML') return 'p6';
  if (k === 'MSPXML' || k === 'MPP') return 'msp';
  return 'solvarium';
}

export function getProjectCalcProfile(project: Record<string, unknown> | null | undefined): ProjectCalcProfileState {
  const ext = (project?.ext || {}) as Record<string, unknown>;
  const saved = (ext.calcProfile || {}) as Record<string, unknown>;
  const profile = normalizeProfileId(saved.profile);
  const spec = resolveRustProfileDefaults(profile);
  const dateMode: DateDisplayMode = saved.dateMode === 'recorded' ? 'recorded' : 'recalculated';
  return {
    profile,
    dateMode,
    progressMode: (saved.progressMode as CalcProfileSpec['progressMode']) || spec.progressMode,
    lagCal: (saved.lagCal as CalcProfileSpec['lagCal']) || spec.lagCal,
    criticalType: (saved.criticalType as CalcProfileSpec['criticalType']) || spec.criticalType,
    milestoneRule: (saved.milestoneRule as CalcProfileSpec['milestoneRule']) || spec.milestoneRule,
  };
}

export function withProjectCalcProfile(
  project: Record<string, unknown>,
  patch: Partial<{ profile: CalcProfileId; dateMode: DateDisplayMode }>,
): Record<string, unknown> {
  const cur = getProjectCalcProfile(project);
  const nextProfile = patch.profile ? normalizeProfileId(patch.profile) : cur.profile;
  const spec = resolveRustProfileDefaults(nextProfile);
  const nextDateMode: DateDisplayMode = patch.dateMode === 'recorded' || patch.dateMode === 'recalculated'
    ? patch.dateMode
    : cur.dateMode;

  const nextCalcProfile: ProjectCalcProfileState = {
    profile: nextProfile,
    dateMode: nextDateMode,
    progressMode: spec.progressMode,
    lagCal: spec.lagCal,
    criticalType: spec.criticalType,
    milestoneRule: spec.milestoneRule,
  };

  const ext = (project.ext || {}) as Record<string, unknown>;
  const f19 = (ext.F19 || {}) as Record<string, unknown>;
  const p6 = {
    ...((f19.p6 || {}) as Record<string, unknown>),
    progress: spec.progressMode,
    lagCal: spec.lagCal,
    criticalType: spec.criticalType,
  };

  return {
    ...project,
    ext: {
      ...ext,
      calcProfile: nextCalcProfile,
      F19: { ...f19, p6 },
    },
  };
}

export function attachRecordedDates(
  project: Record<string, unknown>,
  meta: Record<string, unknown> | null | undefined,
  startISO: string,
  kind = '',
): Record<string, unknown> {
  if (!project || !Array.isArray(project.activities)) return project;
  const day0Str = /^\d{4}-\d{2}-\d{2}/.test(String(meta?.day0 || project.startDate || startISO || ''))
    ? String(meta?.day0 || project.startDate || startISO).slice(0, 10)
    : '2024-07-15';
  const day0Ms = parseIsoDayMs(day0Str) ?? Date.UTC(2024, 6, 15);

  const p6Exact = project.p6Exact as { day0?: string; rows?: Record<string, Array<number | null>> } | undefined;
  const p6Day0Ms = p6Exact?.day0 ? (parseIsoDayMs(p6Exact.day0) ?? day0Ms) : day0Ms;
  const metaP6Dates = (meta?.p6Dates || {}) as Record<string, { start?: unknown; finish?: unknown; ES?: unknown; EF?: unknown }>;
  const spiderActs = ((project.spiderSource as { activities?: Array<Record<string, unknown>> } | undefined)?.activities) || [];
  const spiderByCode = new Map(spiderActs.map((r) => [String(r.Code || ''), r]));

  let count = 0;
  const nextActivities = (project.activities as Array<Record<string, unknown>>).map((a) => {
    const id = String(a.id || '');
    const dur = Math.max(0, Math.round(Number(a.dur ?? 0)));
    if (a.recordedStart && a.recordedFinish && Number.isFinite(Number(a.recordedStartDay)) && Number.isFinite(Number(a.recordedFinishDay))) {
      count++;
      return a;
    }

    let startMs: number | null = null;
    let finishMs: number | null = null;

    if (p6Exact?.rows?.[id]) {
      const row = p6Exact.rows[id];
      const es = row[0] ?? row[4] ?? row[6] ?? row[8];
      const ef = row[1] ?? row[5] ?? row[7] ?? row[9];
      if (typeof es === 'number') startMs = p6Day0Ms + es;
      if (typeof ef === 'number') finishMs = p6Day0Ms + ef;
    }

    if (startMs == null && metaP6Dates[id]) {
      const md = metaP6Dates[id];
      startMs = parseFlexibleDateMs(md.ES ?? md.start);
      finishMs = parseFlexibleDateMs(md.EF ?? md.finish);
    }

    if (startMs == null && spiderByCode.has(id)) {
      const sr = spiderByCode.get(id)!;
      startMs = parseFlexibleDateMs(sr.Start ?? sr.AsapStart);
      finishMs = parseFlexibleDateMs(sr.Fin ?? sr.AsapFin);
    }

    if (startMs == null && (a.recordedStart || a.earlyStart || a.startISO)) {
      startMs = parseFlexibleDateMs(a.recordedStart ?? a.earlyStart ?? a.startISO);
      finishMs = parseFlexibleDateMs(a.recordedFinish ?? a.earlyFinish ?? a.finishISO);
    }

    if (startMs == null || !Number.isFinite(startMs)) return a;
    if (finishMs != null && !Number.isFinite(finishMs)) finishMs = null;
    const sDay = dayOffsetFromMs(day0Ms, startMs);
    const fDayRaw = finishMs != null ? dayOffsetFromMs(day0Ms, finishMs) : sDay + dur;
    const finishDate = finishMs != null ? new Date(finishMs) : null;
    const isExclusiveMidnight =
      finishDate != null &&
      Number.isFinite(finishDate.getTime()) &&
      finishDate.getUTCHours() === 0 &&
      finishDate.getUTCMinutes() === 0 &&
      fDayRaw - sDay === dur;
    const fDayExclusive = dur === 0 ? sDay : Math.max(sDay + 1, isExclusiveMidnight ? fDayRaw : fDayRaw + 1);
    count++;
    return {
      ...a,
      recordedStart: msToIso(startMs),
      recordedFinish: finishMs != null ? msToIso(finishMs) : msToIso(day0Ms + Math.max(sDay, fDayExclusive - 1) * DAY_MS),
      recordedStartDay: sDay,
      recordedFinishDay: fDayExclusive,
    };
  });

  const ext = (project.ext || {}) as Record<string, unknown>;
  const existingProfile = ext.calcProfile as Record<string, unknown> | undefined;
  const defaultProf = inferDefaultProfileForKind(kind);
  const nextProject: Record<string, unknown> = {
    ...project,
    activities: nextActivities,
    ext: {
      ...ext,
      ...(count > 0 ? { recordedDates: { source: kind || 'IMPORT', day0: day0Str, count } } : {}),
    },
  };
  if (!existingProfile && kind) {
    return withProjectCalcProfile(nextProject, {
      profile: defaultProf,
      dateMode: count > 0 ? 'recalculated' : 'recalculated',
    });
  }
  return nextProject;
}

export function hasRecordedDates(project: Record<string, unknown> | null | undefined): boolean {
  if (!project || !Array.isArray(project.activities)) return false;
  return (project.activities as Array<Record<string, unknown>>).some(
    (a) => Number.isFinite(Number(a.recordedStartDay)) && Number.isFinite(Number(a.recordedFinishDay)),
  );
}

export function buildRecordedDisplayData(
  project: Record<string, unknown>,
  baseOut: Record<string, unknown>,
): Record<string, unknown> {
  if (!hasRecordedDates(project)) return baseOut;
  const baseS = (baseOut.S || {}) as Record<string, number>;
  const baseF = (baseOut.F || {}) as Record<string, number>;
  const S: Record<string, number> = { ...baseS };
  const F: Record<string, number> = { ...baseF };
  let makespan = 0;

  for (const a of (project.activities as Array<Record<string, unknown>>) || []) {
    const id = String(a.id || '');
    const rs = Number(a.recordedStartDay);
    const rf = Number(a.recordedFinishDay);
    if (Number.isFinite(rs) && Number.isFinite(rf)) {
      S[id] = rs;
      F[id] = rf;
    }
    if (Number.isFinite(F[id])) makespan = Math.max(makespan, F[id]);
  }

  return {
    ...baseOut,
    S,
    F,
    makespan: makespan || Number(baseOut.makespan || 0),
    dateMode: 'recorded',
  };
}

export function compareRecordedVsCpm(
  project: Record<string, unknown> | null | undefined,
  baseline: Record<string, unknown> | null | undefined,
): RecordedComparisonSummary {
  const ext = (project?.ext || {}) as Record<string, unknown>;
  const recMeta = (ext.recordedDates || {}) as Record<string, unknown>;
  const source = String(recMeta.source || 'Imported file');
  if (!project || !Array.isArray(project.activities) || !baseline) {
    return { hasRecorded: false, source, totalCompared: 0, shiftedCount: 0, maxShiftDays: 0, deltas: [] };
  }
  const sMap = (baseline.S || baseline.ES || {}) as Record<string, number>;
  const fMap = (baseline.F || baseline.EF || {}) as Record<string, number>;
  const deltas: RecordedDateDelta[] = [];
  let totalCompared = 0;
  let shiftedCount = 0;
  let maxShiftDays = 0;

  for (const a of project.activities as Array<Record<string, unknown>>) {
    const id = String(a.id || '');
    const rs = Number(a.recordedStartDay);
    const rf = Number(a.recordedFinishDay);
    if (!Number.isFinite(rs) || !Number.isFinite(rf)) continue;
    if (!Number.isFinite(sMap[id]) || !Number.isFinite(fMap[id])) continue;
    totalCompared++;
    const cs = sMap[id];
    const cf = fMap[id];
    const ss = cs - rs;
    const fs = cf - rf;
    if (ss !== 0 || fs !== 0) {
      shiftedCount++;
      maxShiftDays = Math.max(maxShiftDays, Math.abs(ss), Math.abs(fs));
      deltas.push({
        id,
        name: String(a.name || id),
        recordedStartDay: rs,
        recordedFinishDay: rf,
        calcStartDay: cs,
        calcFinishDay: cf,
        startShiftDays: ss,
        finishShiftDays: fs,
      });
    }
  }

  return {
    hasRecorded: totalCompared > 0,
    source,
    totalCompared,
    shiftedCount,
    maxShiftDays,
    deltas,
  };
}
