// Row 13 windows (F130..F133, Solvarium Contract): which contract and Exhibit C pack the windows read, the open schedule as one more
// forecast source, the live driving path into a CD milestone, and the Excel sheets the windows export. The numbers come from the pure cores
// (analysis/xlg/cdRegister.js, cdMonitor.js, cdRisk.js, excChecks.js); nothing here computes a CD.
import { PFCC, PFDD } from '../../analysis/xlg/contractDemo.ts';
import { drivingPath } from '../../analysis/xlg/cdMonitor.ts';
import { defaultDriver } from '../../analysis/xlg/cdRegister.ts';
import { isoAddDays } from '../../util/dates.ts';

export interface ContractBundle {
  contract: any;
  pack: any;
  demo: boolean;
  packDemo: boolean;
  state: Record<string, any>;
}

export interface ContractSheet {
  name: string;
  page?: string;
  rows: unknown[][];
}

// the user's additions, kept on the project (api.setExt: saved with the version, undoable): { history: [entry], driver, evidence: { [check]: [file] }, ticks: { [check]: who } }
export const EXT = 'F130';

/** the contract model and the Exhibit C pack of the open project, else the synthetic demo (PFCC / PFDD) */
export function contractOf(api: any): ContractBundle {
  const p = api.project();
  return { contract: (p && p.contract) || PFCC, pack: (p && p.exhibitC) || PFDD, demo: !(p && p.contract), packDemo: !(p && p.exhibitC), state: api.ext(EXT) || {} };
}
/** the saved driver while the contract still has that source (the open schedule can drop out), else the contract's default */
export const driverOf = (c: any, state: any): string => ((c.sources || []).some((s: any) => s.id === (state && state.driver)) ? state.driver : defaultDriver(c)) || '';
export const saveState = (api: any, state: any, patch: Record<string, any>, label?: string): any => api.setExt(EXT, { ...(state || {}), ...patch }, label);

const finishIso = (cpm: any, day0: string, id: string): string => isoAddDays(day0, Math.max(cpm.S[id], cpm.F[id] - 1));

/** CD milestones that map (P6 or Spider code) to an activity of the open schedule get its finish as source 'open'; no match = the contract as it was */
export function withOpenSchedule(c: any, project: any, cpm: any, day0?: string, { label, stamp }: { label?: string; stamp?: string } = {}): any {
  if (!project || !cpm || !cpm.F || !day0) return c;
  const ids = new Set<string>(project.activities.map((a: any) => a.id)), fc: Record<string, string> = {};
  for (const [key, m] of Object.entries<any>(c.cds || {})) {
    const id = !m.actual && m.maps ? [m.maps.p6, m.maps.spider].find((x: any) => ids.has(x)) : null;
    if (id != null) fc[key] = finishIso(cpm, day0, id);
  }
  if (!Object.keys(fc).length) return c;
  const forecasts: Record<string, any> = { ...(c.forecasts || {}) };
  for (const [k, iso] of Object.entries(fc)) forecasts[k] = { ...forecasts[k], open: iso };
  return { ...c, sources: [...(c.sources || []), { id: 'open', label, stamp, status: 'open schedule', dataDate: isoAddDays(day0, project.dataDate | 0) }], forecasts };
}

/** the milestone of a CD in the open schedule (P6 code, else Spider code), or null */
export function liveTarget(c: any, project: any, key?: unknown): string | null {
  const m = (typeof key === 'string' && (c.cds || {})[key] || {}).maps, ids = new Set<string>(project ? project.activities.map((a: any) => a.id) : []);
  return m ? [m.p6, m.spider].find((x: any) => ids.has(x)) || null : null;
}

/** the longest path into `target` on the open schedule, with the drag to that milestone (re-solve with the duration at 0) */
export function livePath(E: any, project: any, cpm: any, day0?: string, target?: unknown): any[] {
  if (!day0 || typeof target !== 'string' || !target) return [];
  const acts = project.activities.map((a: any) => ({ id: a.id, name: a.name, finish: finishIso(cpm, day0, a.id), tf: cpm.TF[a.id], preds: (a.preds || []).map((p: any) => p.id) }));
  const base = E.solveCPM(project), by = new Map<string, any>(project.activities.map((a: any) => [a.id, a]));
  return drivingPath(acts, target).map((r: any) => {
    if (!base.ok || !(by.get(r.id).dur > 0)) return { ...r, drag: base.ok ? 0 : null };
    const z = E.solveCPM(project, { durOverride: { [r.id]: 0 } });
    return { ...r, drag: z.ok ? base.F[target] - z.F[target] : null };
  });
}

const MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
/** 2026-07-31 -> 31 Jul 2026 (the board's format) */
export const dmy = (iso: string | number | null | undefined): string => { const s = iso == null ? '' : String(iso); return s ? `${s.slice(8, 10)} ${MON[+s.slice(5, 7) - 1]} ${s.slice(0, 4)}` : '—'; };
// three significant figures as the board writes them: USD 2.39 M, USD 42.0 M, USD 315 k
export const usdM = (v: number | string | null | undefined): string => (v == null ? '—' : 'USD ' + (Math.abs(+v) >= 1e6 ? (Math.round(+v / 1e4) / 100).toPrecision(3) + ' M' : Math.round(+v / 1e3) + ' k'));

/** the register and the CD history as two sheets (writeXlsx input) */
export const registerSheets = (rows: any[], history: any[]): ContractSheet[] => [
  { name: 'CD register', rows: [['CD', 'NTP', 'Platforms', 'Basis', 'Required', 'Stated', 'Delta d', 'Actual', 'Forecast', 'Status', 'Days', 'P6', 'Spider', 'LD ref'],
    ...rows.map((r) => [r.key, r.ntp, r.platforms, r.basis, r.required, r.stated, r.delta, r.actual || '', r.forecast || '', r.status, r.days, (r.maps || {}).p6 || '', (r.maps || {}).spider || '', r.ldRef || ''])] },
  { name: 'CD history', rows: [['CD', 'Date', 'Source', 'Change', 'Effect'], ...history.map((h) => [h.cd, h.date, h.source, h.change, h.effect || ''])] },
];

/** the 60-day look-ahead in the Exhibit C format, one A4 landscape sheet */
export const lookAheadSheet = (la: { from: string | number; to: string | number; rows: any[] }, title?: string): ContractSheet => ({ name: 'Look-ahead', page: 'A4',
  rows: [[title || ''], [`${la.from} to ${la.to}`], [], ['Cat', 'Activity', 'Start', 'Required finish', 'Status', 'Remarks'], ...la.rows.map((r) => [r.cat, r.activity, r.start, r.finish, r.status, r.remarks])] });
