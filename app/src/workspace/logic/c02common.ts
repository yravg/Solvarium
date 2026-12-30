// Shared by the c02 windows: which calculation a screen reads (the Spider minute CPM when the profile is Spider and the source is live,
// the day grid otherwise: the same choice as api.cpm()), the before / after effect of a pending edit, and the Spider-source row helpers
// every c02 feature uses to keep the source in step with the day grid. Pure.
import { spiderAnalysis } from '../../analysis/parity/api.ts';
import { spiderFingerprint, spiderResourceFingerprint } from '../../io/spider.js';
import { fmtDate as fmtMoment } from '../../analysis/parity/units.ts';

export interface SolvedRow {
  s: number;
  f: number;
  crit: boolean;
  tfH?: number;
  tfD?: number;
  hammock?: boolean;
  S?: number;
  F?: number;
}

export interface SolveResult {
  kind: 'spider' | 'day';
  ok: boolean;
  error?: string;
  finish?: number;
  rows: Map<string, any>;
  analysis?: any;
  cpm?: any;
}

export interface SolveEffect {
  moved: Array<{ id: string; name: string; s0: number; f0: number; s1: number; f1: number }>;
  finish0: number | undefined;
  finish1: number | undefined;
  removed: string[];
  added: string[];
}

export interface DateConstraintRow {
  id: string;
  name: string;
  type: string;
  day: number;
  date: string;
  editable: boolean;
}

const DAY = 86400000;
// solve(project, { E, spider, startUTC }) -> { kind: 'spider' | 'day', ok, error, finish (ms), rows: Map(id -> { s, f (ms), crit }) }
// Day-grid dates become UTC midnights of the start / last working day so both kinds compare and format the same way.
export function solve(project: any, { E, spider = false, startUTC = Date.UTC(2024, 6, 15) }: { E?: any; spider?: boolean; startUTC?: number } = {}): SolveResult {
  if (spider && project.spiderSource) {
    const a = spiderAnalysis(project);
    if (a && a.ok && !a.stale) {
      const rows = new Map<string, SolvedRow>();
      for (const r of a.rows) rows.set(r.code, { s: r.ES, f: r.EF, crit: !!r.critical, tfH: r.tfH, hammock: !!r.hammock });
      return { kind: 'spider', ok: true, finish: a.finish, rows, analysis: a };
    }
    if (a && !a.ok) return { kind: 'spider', ok: false, error: a.error, rows: new Map() };
  }
  const c = E.solveCPM(project);
  if (!c.ok) return { kind: 'day', ok: false, error: c.error, rows: new Map() };
  const rows = new Map<string, SolvedRow>();
  for (const x of project.activities) {
    const s = c.S[x.id], f = c.F[x.id];
    if (s == null) continue;
    rows.set(x.id, { s: startUTC + s * DAY, f: startUTC + Math.max(s, (x.dur > 0 || x.kind === 'LOE') && f > s ? f - 1 : f) * DAY, crit: c.critical.has(x.id), tfD: c.TF[x.id], S: s, F: f });
  }
  return { kind: 'day', ok: true, finish: startUTC + E.finishDayOf(c.makespan) * DAY, rows, cpm: c }; // the app's project finish (fmtDate(finishDayOf(makespan)))
}
// what a pending edit changes: [{ id, name, from, to }] for every activity whose start or finish moves, and the project finish
export function effect(before: SolveResult, after: SolveResult, project: any): SolveEffect {
  const names = new Map<string, string>((project.activities || []).map((a: any) => [a.id, a.name]));
  const moved: SolveEffect['moved'] = [];
  for (const [id, b] of before.rows) {
    const a = after.rows.get(id); if (!a) continue;
    if (a.s !== b.s || a.f !== b.f) moved.push({ id, name: names.get(id) || id, s0: b.s, f0: b.f, s1: a.s, f1: a.f });
  }
  return { moved, finish0: before.finish, finish1: after.finish, removed: [...before.rows.keys()].filter(k => !after.rows.has(k)), added: [...after.rows.keys()].filter(k => !before.rows.has(k)) };
}
// a moment for display: minutes (or seconds) for the Spider kind, the day for the day grid
export function fmtWhen(ms: number | null | undefined, kind: 'spider' | 'day' | string, display = 'h:mm'): string {
  if (ms == null) return '—';
  return fmtMoment(ms, kind === 'spider' ? display : 'd', { year4: true });
}

// ---------------------------------------------------------------- date constraints (the two Spider has: NET = SNET -> StartDir, NLT = FNLT -> FinDir)
// day-grid days: SNET day = the start day; FNLT day = the EXCLUSIVE finish day (finish by the end of `date`), as the Spider import reads FinDir.
// The edited project goes through api.commit, whose Spider sync writes StartDir / FinDir (io/spiderEdit.js).
const isoDay = (iso: string, startIso: string): number => Math.round((Date.parse(iso + 'T00:00:00Z') - Date.parse(startIso + 'T00:00:00Z')) / DAY);
export function setDateConstraint(project: any, id: string, type: string, date: string | null | undefined, { startIso }: { startIso: string }): any {
  if (!['SNET', 'FNLT'].includes(type)) throw new Error('NET (SNET) or NLT (FNLT) only');
  return {
    ...project,
    activities: project.activities.map((a: any) => {
      if (a.id !== id) return a;
      const list = [a.cstr, a.cstr2].filter(c => c && c.type && c.type !== type);
      if (date) list.push({ type, day: isoDay(date, startIso) + (type === 'FNLT' ? 1 : 0) });
      const out = { ...a }; delete out.cstr; delete out.cstr2;
      if (list[0]) out.cstr = list[0]; if (list[1]) out.cstr2 = list[1];
      return out;
    }),
  };
}
export function dateConstraints(project: any, { startIso }: { startIso: string }): DateConstraintRow[] {
  const d0 = Date.parse(startIso + 'T00:00:00Z'), out: DateConstraintRow[] = [];
  for (const a of project.activities) for (const c of [a.cstr, a.cstr2]) {
    if (!c || !c.type) continue;
    const day = c.type === 'FNLT' || c.type === 'FNET' || c.type === 'FO' || c.type === 'MFO' ? c.day - 1 : c.day;
    out.push({ id: a.id, name: a.name, type: c.type, day: c.day, date: new Date(d0 + day * DAY).toISOString().slice(0, 10), editable: c.type === 'SNET' || c.type === 'FNLT' });
  }
  return out;
}

// ---------------------------------------------------------------- the Spider source rows
export const cloneSrc = <T>(src: T): T => JSON.parse(JSON.stringify(src));
export const actRowOf = (src: any, code: unknown): any => (src.activities || []).find((r: any) => String(r.Code) === String(code)) || null;
export const TYPE_TO_SPIDER: Record<string, string> = { FS: 'Finish-Start', SS: 'Start-Start', FF: 'Finish-Finish', SF: 'Start-Finish' };
export const SPIDER_TO_TYPE: Record<string, string> = { 'Finish-Start': 'FS', 'Start-Start': 'SS', 'Finish-Finish': 'FF', 'Start-Finish': 'SF' };
// the fingerprints follow an edit that was written to the day grid AND the source together (the source describes the edited day grid again)
export function restamp(before: any, after: any): any {
  const out = { ...after };
  if (before.spiderSource && before.spiderFp === spiderFingerprint(before)) out.spiderFp = spiderFingerprint(after);
  if (before.spiderSource && before.spiderFpR === spiderResourceFingerprint(before)) out.spiderFpR = spiderResourceFingerprint(after);
  return out;
}
// mean work day (hours) of a calendar of the source, as the importer reads it
export function hpdOf(src: any, calCode: unknown): number {
  const cal = (src.calendars || []).find((c: any) => String(c.Code) === String(calCode));
  const wk = cal && (src.weeks || []).find((w: any) => String(w.Code) === String(cal.WeekCode));
  const n = (v: unknown): number => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
  let h = cal ? n(cal.MeanWorkDay) || n(wk && wk.MeanWorkDay) : 0;
  if (!h && cal) { const wh = n(cal.WorkHours) || n(wk && wk.WorkHours), wd = n(cal.WorkDays) || n(wk && wk.WorkDays); h = wd ? wh / wd : 0; }
  return h || 8;
}
