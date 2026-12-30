// F01 Links page edits that the day grid alone cannot hold, as pure functions over a project:
//   setLinkSource(project, pred, succ, type, patch)   unit / calendar / 2nd lag of one link, written on the Spider source link row, then the day grid's
//                                                      lag of that link is renewed from what the source now describes, so the Spider view stays live (not stale)
//   setSuccLink(project, pred, succ, type, patch)      type / lag of a link seen from its predecessor (the successor row): the successor's pred entry
// patch for setLinkSource = { calendar?: code, lagUnit?: 'Hour' | 'Day' (volume lag: '% of volume' | 'Unit of volume'), lagRaw?: number (the Lag value on the link row), lag2?: '' | number }. A blank lag2 switches the second lag off (f_Double = No).
// Every result is { project } or { error }.
import { spiderToProject } from '../../io/spider.js';
import { cloneSrc } from './c02common.ts';

export const LAG_UNITS: string[] = ['Hour', 'Day'];
export const VOLUME_UNITS: string[] = ['% of volume', 'Unit of volume'];
const TYPES = ['FS', 'SS', 'FF', 'SF'] as const;
export type LinkTypeCode = (typeof TYPES)[number];

export interface SpiderLinkRow {
  PredCode?: unknown;
  SuccCode?: unknown;
  f_UseInSched?: unknown;
  TypeSF?: unknown;
  Calen?: string;
  LagType?: unknown;
  LagUnit?: string;
  Lag?: string;
  f_Double?: string;
  f_Lag2?: string;
  f_LagUnit2?: string;
  f_LagType2?: string;
  [key: string]: unknown;
}

export interface SpiderSourceLike {
  links?: SpiderLinkRow[];
  calendars?: Array<{ Code?: unknown }>;
  [key: string]: unknown;
}

export interface LinkEditPred {
  id: string;
  type?: string;
  lag?: number;
  spider?: unknown;
  [key: string]: unknown;
}

export interface LinkEditProject {
  activities?: Array<{ id: string; preds?: LinkEditPred[]; [key: string]: unknown }>;
  spiderSource?: SpiderSourceLike;
  [key: string]: unknown;
}

export interface LinkSourcePatch {
  calendar?: string;
  lagUnit?: string;
  lagRaw?: number | string;
  lag2?: number | string;
}

export interface SuccLinkPatch {
  type?: string;
  lag?: number | string;
}

export type LinkEditResult<P = LinkEditProject> = { project: P; error?: undefined } | { error: string; project?: undefined };

const TYPE_TO_SPIDER: Record<string, string> = { FS: 'Finish-Start', SS: 'Start-Start', FF: 'Finish-Finish', SF: 'Start-Finish' };
const str = (v: unknown): string => (v == null ? '' : String(v));
const sameLink = (x: LinkEditPred, pred: string, type?: string): boolean => x.id === pred && (x.type || 'FS') === (type || 'FS');

/** the live Spider link row of pred -> succ with this type */
export const findLinkRow = (src: SpiderSourceLike | null | undefined, pred: string, succ: string, type?: string): SpiderLinkRow | undefined =>
  ((src && src.links) || []).find(l => str(l.PredCode) === pred && str(l.SuccCode) === succ && str(l.f_UseInSched || 'Yes') !== 'No' && (str(l.TypeSF) || TYPE_TO_SPIDER.FS) === TYPE_TO_SPIDER[type || 'FS']);

export function setLinkSource<P extends LinkEditProject>(project: P, pred: string, succ: string, type: string, patch: LinkSourcePatch): LinkEditResult<P> {
  const src = project.spiderSource;
  if (!src) return { error: 'Unit, calendar and 2nd lag belong to a Spider link: this project has no Spider source' };
  const out = cloneSrc(src) as SpiderSourceLike, row = findLinkRow(out, pred, succ, type);
  if (!row) return { error: 'Link ' + pred + ' > ' + succ + ' is not in the Spider source' };
  if (patch.calendar !== undefined) {
    if (!(out.calendars || []).some(c => str(c.Code) === patch.calendar)) return { error: 'Unknown calendar ' + patch.calendar };
    row.Calen = patch.calendar;
  }
  const volume = str(row.LagType || 'Time') === 'Volume';
  if (patch.lagUnit !== undefined) {
    if (volume) { // a volume lag is counted in % of the reference volume or in units of it (the import reads any other LagUnit as units)
      if (!(VOLUME_UNITS as readonly string[]).includes(patch.lagUnit)) return { error: 'The lag of ' + pred + ' > ' + succ + ' is a volume lag: its unit is % of volume or Unit of volume' };
      row.LagUnit = patch.lagUnit === 'Unit of volume' ? 'Hour' : patch.lagUnit;
    } else if (!(LAG_UNITS as readonly string[]).includes(patch.lagUnit)) return { error: 'Lag unit must be Hour or Day' };
    else row.LagUnit = patch.lagUnit;
  }
  if (patch.lagRaw !== undefined) { // the lag as Spider holds it (4000 units, 20 %): the Lag column of a volume-lag row
    const v = String(patch.lagRaw).trim();
    if (v === '' || Number.isNaN(+v)) return { error: 'The volume lag of ' + pred + ' > ' + succ + ' must be a number' };
    row.Lag = v;
  }
  if (patch.lag2 !== undefined) {
    const v = String(patch.lag2).trim();
    if (v === '') row.f_Double = 'No';
    else if (Number.isNaN(+v)) return { error: 'The 2nd lag must be a number' };
    else { row.f_Double = 'Yes'; row.f_Lag2 = v; row.f_LagUnit2 = str(row.f_LagUnit2) || 'Hour'; row.f_LagType2 = str(row.f_LagType2) || 'Time'; }
  }
  // the day grid lag of this link, as the source now describes it (the import's own rule: the later of the two lags holds)
  const conv = spiderToProject(out) as { project: LinkEditProject };
  const e = (((conv.project.activities || []).find(a => a.id === succ) || { preds: [] }).preds || []).find(x => sameLink(x, pred, type));
  const activities = (project.activities || []).map(a => (a.id !== succ ? a : { ...a, preds: (a.preds || []).map(x => (sameLink(x, pred, type) && e ? { ...x, lag: e.lag, ...(e.spider ? { spider: e.spider } : {}) } : x)) }));
  return { project: { ...project, activities, spiderSource: out } };
}

export function setSuccLink<P extends LinkEditProject>(project: P, pred: string, succ: string, type: string, patch: SuccLinkPatch): LinkEditResult<P> {
  const s = (project.activities || []).find(a => a.id === succ);
  if (!s) return { error: 'no activity ' + succ };
  const to = patch.type === undefined ? type : patch.type;
  if (!(TYPES as readonly string[]).includes(to)) return { error: 'Link type must be FS, SS, FF or SF' };
  const lag = patch.lag === undefined ? undefined : String(patch.lag).trim() === '' ? NaN : +patch.lag;
  if (lag !== undefined && Number.isNaN(lag)) return { error: 'Lag must be a number. Use a negative number for lead.' };
  if (lag !== undefined && Math.round(lag) !== lag) return { error: 'Lag of ' + succ + ' must be whole working days' };
  if (to !== type && (s.preds || []).some(x => sameLink(x, pred, to))) return { error: succ + ' already has a ' + to + ' link from ' + pred };
  const activities = (project.activities || []).map(a => (a.id !== succ ? a : { ...a, preds: (a.preds || []).map(x => (sameLink(x, pred, type) ? { ...x, type: to, ...(lag === undefined ? {} : { lag }) } : x)) }));
  return { project: { ...project, activities } };
}
