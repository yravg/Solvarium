// Links window (Spider help 205) and the extra Link Table columns (197). Pure.
//   pairLinks(project, pred, succ)       the links already drawn between two activities (the Links window lists them)
//   linksWindowFor(project, pred, succ)  true when a new link would be the 2nd or later one: Spider then opens the Links window
//   nextFreeType(project, pred, succ)    the first link type not yet used between the pair (FS, SS, FF, SF), or null
//   extraCells(project, rows, ctx)       { key -> { index, ident, primary, resDep, switchState } }, ctx = { driving: Set(key), resDeps: [{pred, succ}] }
// ASSUMED (help is silent): Index is 1.. in link-list order and only shown when a pair has more than one link; Identifier = the 1-based position in the
// link list (creation order is not stored); Primary = the link that drives the successor (driving); State of Switch is shown only for a link out of a
// Switch activity: 'Yes' / 'No' / 'Always' is the link condition and "taken" says whether the branch is considered now.
import * as LK from './links.ts';
import { switchState } from './switches.ts';
import { dphOf } from './activityTypes.js';

export interface LinkRowLike {
  key: string;
  pred: string;
  succ: string;
  type: string;
  use?: boolean;
}

export interface LinkExtraCell {
  index: number | '';
  ident: number;
  primary: boolean;
  resDep: boolean;
  switchState: string;
}

export interface LinkExtrasContext {
  driving?: Set<string>;
  resDeps?: Array<{ pred: string; succ: string }>;
}

export interface LinkExtrasProjectLike {
  activities: Array<{
    id: string;
    preds?: Array<{ id: string; type?: string; cond?: string }>;
    predsOff?: Array<{ id: string; type?: string; cond?: string }>;
    [key: string]: unknown;
  }>;
  [key: string]: unknown;
}

export const pairLinks = (project: unknown, pred: string, succ: string): LinkRowLike[] => (LK.linkList(project) as LinkRowLike[]).filter(l => l.pred === pred && l.succ === succ);
export const linksWindowFor = (project: unknown, pred: string, succ: string): boolean => pairLinks(project, pred, succ).length > 0;
export function nextFreeType(project: unknown, pred: string, succ: string): 'FS' | 'SS' | 'FF' | 'SF' | null {
  const used = new Set(pairLinks(project, pred, succ).map(l => l.type));
  return (['FS', 'SS', 'FF', 'SF'] as const).find(t => !used.has(t)) || null;
}
export function extraCells(project: LinkExtrasProjectLike, rows: LinkRowLike[], ctx: LinkExtrasContext = {}): Record<string, LinkExtraCell> {
  const driving = ctx.driving || new Set<string>(), res = new Set((ctx.resDeps || []).map(r => r.pred + '>' + r.succ));
  const byId = new Map(project.activities.map(a => [a.id, a])), seen = new Map<string, number>(), total = new Map<string, number>();
  for (const r of rows) total.set(r.pred + '>' + r.succ, (total.get(r.pred + '>' + r.succ) || 0) + 1);
  const out: Record<string, LinkExtraCell> = {};
  rows.forEach((r, i) => {
    const pk = r.pred + '>' + r.succ, k = (seen.get(pk) || 0) + 1;
    seen.set(pk, k);
    const pa = byId.get(r.pred), isSw = pa && dphOf(pa) === 'Switch';
    let sw = '';
    if (isSw) {
      const succAct = project.activities.find(a => a.id === r.succ);
      const cond = ((succAct && succAct.preds) || []).concat((succAct && succAct.predsOff) || []).find(p => p.id === r.pred && (p.type || 'FS') === r.type);
      const c = (cond && cond.cond) || 'Always', taken = c === 'Always' || c === switchState(project, pa);
      sw = c + ' / ' + (taken ? 'taken' : 'not taken');
    }
    out[r.key] = { index: (total.get(pk) || 0) > 1 ? k : '', ident: i + 1, primary: !!(r.use && driving.has(r.key)), resDep: res.has(pk), switchState: sw };
  });
  return out;
}
