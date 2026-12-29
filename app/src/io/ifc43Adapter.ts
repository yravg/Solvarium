import { makeCalendar } from '../engine/engine.js';
import { engineApi } from '../engine/engineApi.js';
import { downloadFile } from '../util/download.js';

export const IFC43_FORMAT_META = {
  id: 'ifc',
  label: 'IFC 4.3 (.ifc)',
  ext: '.ifc',
} as const;

export interface IfcPredRecord {
  id: string;
  type: 'FS' | 'SS' | 'FF' | 'SF';
  lag: number;
}

export interface IfcCalendarRecord {
  id: string;
  name: string;
  workDays: boolean[];
  hoursPerDay: number;
  holidays: string[];
}

export interface IfcTaskRecord {
  id: string;
  name: string;
  wbs: string;
  dur: number;
  isMilestone: boolean;
  pct?: number | null;
  status?: string | null;
  cal?: string | null;
  startIso?: string | null;
  finishIso?: string | null;
  recordedStart?: string | null;
  recordedFinish?: string | null;
  actualStart?: string | null;
  actualFinish?: string | null;
  remDur?: number | null;
  critical?: boolean | null;
  totalFloat?: number | null;
  freeFloat?: number | null;
  cstrType?: string | null;
  cstrDate?: string | null;
  baselineStart?: string | null;
  baselineFinish?: string | null;
  suspendIso?: string | null;
  resumeIso?: string | null;
  note?: string | null;
  codes?: Record<string, string>;
  preds: IfcPredRecord[];
}

export interface IfcSchedulePayload {
  projectName: string;
  projectCode: string;
  startIso: string;
  dataDateIso?: string | null;
  hoursPerDay: number;
  defaultCal?: string | null;
  calendars: IfcCalendarRecord[];
  activities: IfcTaskRecord[];
}

export interface IfcWriteOutput {
  ok: boolean;
  schema: string;
  ifc: string;
  entityCount: number;
  taskCount: number;
  wbsCount: number;
  relCount: number;
  calendarCount: number;
  warnings: string[];
  error?: string;
}

export interface IfcReadOutput {
  ok: boolean;
  schema: string;
  projectName: string;
  projectCode: string;
  startIso: string;
  dataDateIso?: string | null;
  hoursPerDay: number;
  calendars: IfcCalendarRecord[];
  activities: IfcTaskRecord[];
  wbsNodes: string[];
  warnings: string[];
  errors: string[];
}

export interface IfcImportResult {
  project: Record<string, unknown>;
  meta: Record<string, unknown>;
  raw: IfcReadOutput;
}

export interface IfcRoundTripReport {
  ok: boolean;
  schema: string;
  tasksBefore: number;
  tasksAfter: number;
  linksBefore: number;
  linksAfter: number;
  milestonesBefore: number;
  milestonesAfter: number;
  wbsBefore: number;
  wbsAfter: number;
  text: string;
}

const DAY_MS = 86400000;

function addDaysIso(baseIso: string, delta: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(baseIso || ''));
  const t0 = m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : Date.UTC(2026, 0, 5);
  return new Date(t0 + Math.round(delta) * DAY_MS).toISOString().slice(0, 10);
}

function diffDaysIso(baseIso: string, targetIso: string): number {
  const m1 = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(baseIso || ''));
  const m2 = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(targetIso || ''));
  if (!m1 || !m2) return 0;
  const t1 = Date.UTC(+m1[1], +m1[2] - 1, +m1[3]);
  const t2 = Date.UTC(+m2[1], +m2[2] - 1, +m2[3]);
  return Math.round((t2 - t1) / DAY_MS);
}

export function isIfcScheduleBytes(bytes: Uint8Array | ArrayBuffer, name = ''): boolean {
  const ext = (String(name || '').match(/\.([^.]+)$/)?.[1] || '').toLowerCase();
  if (ext === 'ifc') return true;
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
  const head = new TextDecoder('latin1').decode(u8.subarray(0, 256)).replace(/^\xEF\xBB\xBF/, '').trimStart();
  return head.startsWith('ISO-10303-21');
}

function extractCalendars(project: Record<string, unknown>): IfcCalendarRecord[] {
  const calsObj = (project.calendars || {}) as Record<string, Record<string, unknown>>;
  const out: IfcCalendarRecord[] = [];
  for (const [id, c] of Object.entries(calsObj)) {
    const week = Array.isArray(c?.week) && c.week.length === 7
      ? [
          Boolean(c.week[6]),
          Boolean(c.week[0]),
          Boolean(c.week[1]),
          Boolean(c.week[2]),
          Boolean(c.week[3]),
          Boolean(c.week[4]),
          Boolean(c.week[5]),
        ]
      : id === 'all7'
        ? [true, true, true, true, true, true, true]
        : id === 'wd6'
          ? [false, true, true, true, true, true, true]
          : [false, true, true, true, true, true, false];
    const hpd = Number(c?.hoursPerDay || c?.hpd || 8);
    const holidays = Array.isArray(c?.holidays)
      ? (c.holidays as unknown[]).map((x) => String(x)).filter((s) => /^\d{4}-\d{2}-\d{2}/.test(s))
      : [];
    out.push({
      id,
      name: String(c?.name || id),
      workDays: week,
      hoursPerDay: Number.isFinite(hpd) && hpd > 0 ? hpd : 8,
      holidays,
    });
  }
  if (!out.length) {
    out.push({
      id: String(project.defaultCal || 'wd5'),
      name: 'Standard 5-Day',
      workDays: [false, true, true, true, true, true, false],
      hoursPerDay: 8,
      holidays: [],
    });
  }
  return out;
}

export function buildIfc43Input(
  project: Record<string, unknown>,
  cpm?: Record<string, unknown> | null,
  opts: { startISO?: string; projectCode?: string } = {},
): IfcSchedulePayload {
  const startIso = /^\d{4}-\d{2}-\d{2}/.test(String(opts.startISO || project.startDate || ''))
    ? String(opts.startISO || project.startDate).slice(0, 10)
    : '2026-01-05';
  const ddRaw = Number(project.dataDate);
  const dataDateIso = Number.isFinite(ddRaw) && ddRaw > 0 ? addDaysIso(startIso, ddRaw) : null;
  const acts = Array.isArray(project.activities) ? (project.activities as Array<Record<string, unknown>>) : [];
  const sMap = (cpm?.S || cpm?.ES || {}) as Record<string, number>;
  const fMap = (cpm?.F || cpm?.EF || {}) as Record<string, number>;
  const tfMap = (cpm?.TF || {}) as Record<string, number>;
  const critRaw = cpm?.critical;
  const critSet = critRaw instanceof Set
    ? critRaw
    : new Set(Array.isArray(critRaw) ? (critRaw as string[]) : []);

  const extObj = (project.ext || {}) as Record<string, any>;
  const f16Codes = (extObj.F16 && extObj.F16.codes && typeof extObj.F16.codes === 'object' ? extObj.F16.codes : {}) as Record<string, Record<string, string>>;
  const u04Notes = (extObj.U04 && typeof extObj.U04 === 'object' ? (extObj.U04.notes && typeof extObj.U04.notes === 'object' ? extObj.U04.notes : extObj.U04) : {}) as Record<string, Array<{ text?: string }>>;

  const activities: IfcTaskRecord[] = acts.map((a) => {
    const id = String(a.id || '');
    const dur = Math.max(0, Math.round(Number(a.dur ?? 0)));
    const isMilestone = dur === 0 || Boolean(a.isMilestone);
    const sDay = Number.isFinite(sMap[id]) ? sMap[id] : Number(a.recordedStartDay ?? 0);
    const fDay = Number.isFinite(fMap[id]) ? fMap[id] : Number(a.recordedFinishDay ?? (sDay + dur));
    const startDate = typeof a.recordedStart === 'string' && /^\d{4}-\d{2}-\d{2}/.test(a.recordedStart) && !Number.isFinite(sMap[id])
      ? a.recordedStart.slice(0, 10)
      : addDaysIso(startIso, sDay);
    const finishDate = typeof a.recordedFinish === 'string' && /^\d{4}-\d{2}-\d{2}/.test(a.recordedFinish) && !Number.isFinite(fMap[id])
      ? a.recordedFinish.slice(0, 10)
      : addDaysIso(startIso, isMilestone ? sDay : Math.max(sDay, fDay - 1));
    const pctNum = a.pct != null ? Number(a.pct) : a.phys != null ? Number(a.phys) : null;
    const remNum = a.remDur != null ? Math.max(0, Math.round(Number(a.remDur))) : a.remain != null ? Math.max(0, Math.round(Number(a.remain))) : null;
    const actStart = typeof a.actualStartISO === 'string'
      ? a.actualStartISO.slice(0, 10)
      : Number.isFinite(Number(a.actualStart)) && a.actualStart != null
        ? addDaysIso(startIso, Number(a.actualStart))
        : Number.isFinite(Number(a.actStart)) && a.actStart != null
          ? addDaysIso(startIso, Number(a.actStart))
          : null;
    const actFinish = typeof a.actualFinishISO === 'string'
      ? a.actualFinishISO.slice(0, 10)
      : Number.isFinite(Number(a.actualFinish)) && a.actualFinish != null
        ? addDaysIso(startIso, Number(a.actualFinish))
        : Number.isFinite(Number(a.actFinish)) && a.actFinish != null
          ? addDaysIso(startIso, isMilestone ? Number(a.actFinish) : Math.max(0, Number(a.actFinish) - 1))
          : null;
    const cstrObj = a.cstr && typeof a.cstr === 'object' ? (a.cstr as Record<string, unknown>) : null;
    const cstrType = cstrObj && typeof cstrObj.type === 'string' && cstrObj.type !== 'ASAP' ? cstrObj.type : null;
    const cstrDate = cstrType && cstrType !== 'ALAP' && cstrObj && Number.isFinite(Number(cstrObj.day))
      ? addDaysIso(startIso, Number(cstrObj.day))
      : null;
    const blStart = Number.isFinite(Number(a.blStart)) && a.blStart != null ? addDaysIso(startIso, Number(a.blStart)) : null;
    const blFinish = Number.isFinite(Number(a.blFinish)) && a.blFinish != null ? addDaysIso(startIso, isMilestone ? Number(a.blFinish) : Math.max(0, Number(a.blFinish) - 1)) : null;
    const suspendIso = Number.isFinite(Number(a.suspendDay)) && a.suspendDay != null ? addDaysIso(startIso, Number(a.suspendDay)) : null;
    const resumeIso = Number.isFinite(Number(a.resumeDay)) && a.resumeDay != null ? addDaysIso(startIso, Number(a.resumeDay)) : null;
    const noteArr = Array.isArray(u04Notes[id]) ? u04Notes[id] : [];
    const note = noteArr.map((n) => String(n?.text || '').trim()).filter(Boolean).join('\n') || null;
    const codes = f16Codes[id] && typeof f16Codes[id] === 'object' ? { ...f16Codes[id] } : {};
    const preds = Array.isArray(a.preds)
      ? (a.preds as Array<Record<string, unknown>>).map((p) => {
          const tRaw = String(p.type || 'FS').toUpperCase();
          const linkType: 'FS' | 'SS' | 'FF' | 'SF' =
            tRaw === 'SS' || tRaw === 'FF' || tRaw === 'SF' ? tRaw : 'FS';
          return { id: String(p.id || ''), type: linkType, lag: Math.round(Number(p.lag || 0)) };
        }).filter((p) => p.id.length > 0)
      : [];

    return {
      id,
      name: String(a.name || id),
      wbs: String(a.wbs || ''),
      dur,
      isMilestone,
      pct: pctNum != null && Number.isFinite(pctNum) ? pctNum : null,
      status: a.status ? String(a.status) : null,
      cal: a.cal ? String(a.cal) : null,
      startIso: startDate,
      finishIso: finishDate,
      recordedStart: startDate,
      recordedFinish: finishDate,
      actualStart: actStart,
      actualFinish: actFinish,
      remDur: remNum,
      critical: critSet.size ? critSet.has(id) : null,
      totalFloat: Number.isFinite(tfMap[id]) ? Math.round(tfMap[id]) : null,
      freeFloat: null,
      cstrType,
      cstrDate,
      baselineStart: blStart,
      baselineFinish: blFinish,
      suspendIso,
      resumeIso,
      note,
      codes,
      preds,
    };
  });

  return {
    projectName: String(project.name || 'Solvarium Schedule'),
    projectCode: String(opts.projectCode || project.code || 'SOLV-4D'),
    startIso,
    dataDateIso,
    hoursPerDay: 8,
    defaultCal: String(project.defaultCal || 'wd5'),
    calendars: extractCalendars(project),
    activities,
  };
}

export function exportProjectToIfc43(
  project: Record<string, unknown>,
  cpm?: Record<string, unknown> | null,
  opts: { startISO?: string; projectCode?: string } = {},
): IfcWriteOutput {
  const payload = buildIfc43Input(project, cpm, opts);
  const res = engineApi.ifc43Export(payload) as IfcWriteOutput | null;
  if (res && res.ok && typeof res.ifc === 'string') return res;
  throw new Error((res && res.error) || 'Rust IFC 4.3 WASM engine is not loaded; build WASM first.');
}

export function downloadIfc43Schedule(
  project: Record<string, unknown>,
  cpm?: Record<string, unknown> | null,
  opts: { startISO?: string; filename?: string } = {},
): IfcWriteOutput {
  const res = exportProjectToIfc43(project, cpm, opts);
  const base = String(opts.filename || project.code || project.name || 'schedule')
    .trim()
    .replace(/[^\w.-]+/g, '_')
    .replace(/\.ifc$/i, '') || 'schedule';
  downloadFile(base + '.ifc', new Blob([res.ifc], { type: 'application/x-step;charset=utf-8' }), 'application/x-step');
  return res;
}

export function importIfc43ToProject(
  textOrBytes: string | Uint8Array | ArrayBuffer,
  opts: { name?: string } = {},
): IfcImportResult {
  const text = typeof textOrBytes === 'string'
    ? textOrBytes
    : new TextDecoder('utf-8').decode(
        textOrBytes instanceof Uint8Array ? textOrBytes : new Uint8Array(textOrBytes),
      );
  const raw = engineApi.ifc43Parse(text) as IfcReadOutput | null;
  if (!raw || !raw.ok) {
    const detail = raw && Array.isArray(raw.errors) && raw.errors.length
      ? raw.errors.join('; ')
      : 'Rust IFC 4.3 WASM parser is not loaded or IFC file is invalid.';
    throw new Error(detail);
  }

  const startIso = /^\d{4}-\d{2}-\d{2}/.test(raw.startIso || '') ? raw.startIso.slice(0, 10) : '2026-01-05';
  const startDow = (new Date(startIso + 'T00:00:00Z').getUTCDay() + 6) % 7;
  const maxSpan = raw.activities.reduce((acc, a) => acc + Math.max(1, a.dur || 0) + 14, 180);
  const horizon = Math.max(365, maxSpan);

  const calendars: Record<string, unknown> = {};
  for (const c of raw.calendars) {
    const wdSun0 = Array.isArray(c.workDays) && c.workDays.length === 7
      ? c.workDays.map((v) => Boolean(v))
      : [false, true, true, true, true, true, false];
    const weekMon0 = [
      wdSun0[1],
      wdSun0[2],
      wdSun0[3],
      wdSun0[4],
      wdSun0[5],
      wdSun0[6],
      wdSun0[0],
    ];
    const exc = new Set<number>();
    for (const h of c.holidays || []) {
      const d = diffDaysIso(startIso, h);
      if (d >= 0 && d <= horizon) exc.add(d);
    }
    const cal = makeCalendar(
      c.id,
      c.name,
      weekMon0,
      startDow,
      horizon,
      exc.size ? { nonWorkDays: [...exc] } : undefined,
    ) as Record<string, unknown>;
    cal.hoursPerDay = c.hoursPerDay || 8;
    cal.holidays = c.holidays || [];
    calendars[c.id] = cal;
  }
  if (!calendars.wd5) {
    calendars.wd5 = makeCalendar('wd5', 'Standard 5-Day', [true, true, true, true, true, false, false], startDow, horizon);
  }
  if (!calendars.all7) {
    calendars.all7 = makeCalendar('all7', '7-Day', [true, true, true, true, true, true, true], startDow, horizon);
  }
  const defaultCal = (raw.calendars[0] && raw.calendars[0].id) || 'wd5';
  const dataDate = raw.dataDateIso ? Math.max(0, diffDaysIso(startIso, raw.dataDateIso)) : 0;

  const restoredCodes: Record<string, Record<string, string>> = {};
  const restoredNotes: Record<string, Array<{ id: string; text: string; by: string; src: string }>> = {};

  const activities = raw.activities.map((a) => {
    const recStart = a.recordedStart || a.startIso || null;
    const recFinish = a.recordedFinish || a.finishIso || null;
    const recStartDay = recStart ? diffDaysIso(startIso, recStart) : null;
    const recFinishDay = recFinish
      ? diffDaysIso(startIso, recFinish) + (a.isMilestone || a.dur === 0 ? 0 : 1)
      : null;
    const pct = a.pct == null ? 0 : Math.max(0, Math.min(100, Number(a.pct)));
    const status = a.status || (pct >= 100 ? 'Complete' : pct > 0 ? 'Active' : 'NotStart');
    const actStart = a.actualStart ? diffDaysIso(startIso, a.actualStart) : undefined;
    const actFinish = a.actualFinish
      ? diffDaysIso(startIso, a.actualFinish) + (a.isMilestone || a.dur === 0 ? 0 : 1)
      : undefined;
    const cstr = a.cstrType
      ? {
          type: a.cstrType,
          day: a.cstrDate ? Math.max(0, diffDaysIso(startIso, a.cstrDate)) : 0,
        }
      : undefined;
    const blStart = a.baselineStart ? Math.max(0, diffDaysIso(startIso, a.baselineStart)) : undefined;
    const blFinish = a.baselineFinish
      ? Math.max(0, diffDaysIso(startIso, a.baselineFinish) + (a.isMilestone || a.dur === 0 ? 0 : 1))
      : undefined;
    const suspendDay = a.suspendIso ? Math.max(0, diffDaysIso(startIso, a.suspendIso)) : undefined;
    const resumeDay = a.resumeIso ? Math.max(0, diffDaysIso(startIso, a.resumeIso)) : undefined;
    if (a.codes && Object.keys(a.codes).length) restoredCodes[a.id] = { ...a.codes };
    if (a.note && a.note.trim()) {
      restoredNotes[a.id] = [{ id: `ifc_${a.id}`, text: a.note.trim(), by: 'IFC', src: 'IFC' }];
    }
    return {
      id: a.id,
      name: a.name || a.id,
      wbs: a.wbs || '',
      dur: a.isMilestone ? 0 : Math.max(0, Math.round(a.dur || 0)),
      cal: a.cal && calendars[a.cal] ? a.cal : defaultCal,
      preds: (a.preds || []).map((p) => ({
        id: p.id,
        type: p.type || 'FS',
        lag: Math.round(Number(p.lag || 0)),
      })),
      req: {},
      pct,
      phys: pct,
      status,
      ...(a.remDur != null ? { remDur: Math.max(0, Math.round(a.remDur)), remain: Math.max(0, Math.round(a.remDur)) } : {}),
      ...(actStart != null ? { actStart, actualStart: actStart, actualStartISO: a.actualStart } : {}),
      ...(actFinish != null ? { actFinish, actualFinish: actFinish, actualFinishISO: a.actualFinish } : {}),
      ...(cstr ? { cstr } : {}),
      ...(blStart != null ? { blStart } : {}),
      ...(blFinish != null ? { blFinish } : {}),
      ...(suspendDay != null ? { suspendDay } : {}),
      ...(resumeDay != null ? { resumeDay } : {}),
      ...(recStart ? { recordedStart: recStart, recordedStartDay: recStartDay } : {}),
      ...(recFinish ? { recordedFinish: recFinish, recordedFinishDay: recFinishDay } : {}),
    };
  });

  const project: Record<string, unknown> = {
    key: 'custom',
    code: raw.projectCode || String(opts.name || 'IFC').replace(/\.[^.]+$/, ''),
    name: raw.projectName || String(opts.name || 'Imported IFC 4.3 Schedule').replace(/\.[^.]+$/, ''),
    startDate: startIso,
    dataDate,
    defaultCal,
    horizon,
    calendars,
    resources: [],
    activities,
    ext: {
      recordedDates: {
        source: 'IFC',
        schema: raw.schema,
        day0: startIso,
        count: activities.filter((a) => a.recordedStart != null).length,
      },
      ...(Object.keys(restoredCodes).length ? { F16: { codes: restoredCodes } } : {}),
      ...(Object.keys(restoredNotes).length ? { U04: { notes: restoredNotes } } : {}),
    },
  };

  const meta: Record<string, unknown> = {
    format: 'IFC',
    schema: raw.schema,
    day0: startIso,
    startDate: startIso,
    wbsNodes: raw.wbsNodes,
    warnings: raw.warnings || [],
  };

  return { project, meta, raw };
}

export function ifc43RoundTripCheck(
  project: Record<string, unknown>,
  cpm?: Record<string, unknown> | null,
  opts: { startISO?: string } = {},
): IfcRoundTripReport {
  const written = exportProjectToIfc43(project, cpm, opts);
  const imported = importIfc43ToProject(written.ifc, { name: String(project.name || 'schedule.ifc') });
  const beforeActs = Array.isArray(project.activities) ? (project.activities as Array<Record<string, unknown>>) : [];
  const afterActs = (imported.project.activities as Array<Record<string, unknown>>) || [];
  const linksBefore = beforeActs.reduce((s, a) => s + (Array.isArray(a.preds) ? a.preds.length : 0), 0);
  const linksAfter = afterActs.reduce((s, a) => s + (Array.isArray(a.preds) ? a.preds.length : 0), 0);
  const msBefore = beforeActs.filter((a) => Number(a.dur || 0) === 0).length;
  const msAfter = afterActs.filter((a) => Number(a.dur || 0) === 0).length;
  const wbsBefore = new Set(beforeActs.map((a) => String(a.wbs || '').trim()).filter(Boolean)).size;
  const wbsAfter = new Set(afterActs.map((a) => String(a.wbs || '').trim()).filter(Boolean)).size;
  const ok =
    written.ok &&
    imported.raw.ok &&
    beforeActs.length === afterActs.length &&
    linksBefore === linksAfter &&
    msBefore === msAfter;
  return {
    ok,
    schema: imported.raw.schema,
    tasksBefore: beforeActs.length,
    tasksAfter: afterActs.length,
    linksBefore,
    linksAfter,
    milestonesBefore: msBefore,
    milestonesAfter: msAfter,
    wbsBefore,
    wbsAfter,
    text: ok
      ? `IFC4X3_ADD2 round-trip OK (${afterActs.length} tasks, ${linksAfter} links, ${msAfter} milestones, ${wbsAfter} WBS)`
      : `IFC round-trip mismatch: tasks ${beforeActs.length}->${afterActs.length}, links ${linksBefore}->${linksAfter}`,
  };
}
