// Links window (Spider help 205) and the extra Link Table columns (197). Pure.
//   pairLinks(project, pred, succ)       the links already drawn between two activities (the Links window lists them)
//   linksWindowFor(project, pred, succ)  true when a new link would be the 2nd or later one: Spider then opens the Links window
//   nextFreeType(project, pred, succ)    the first link type not yet used between the pair (FS, SS, FF, SF), or null
//   extraCells(project, rows, ctx)       { key -> { index, ident, primary, resDep, switchState } }, ctx = { driving: Set(key), resDeps: [{pred, succ}] }
// ASSUMED (help is silent): Index is 1.. in link-list order and only shown when a pair has more than one link; Identifier = the 1-based position in the
// link list (creation order is not stored); Primary = the link that drives the successor (driving); State of Switch is shown only for a link out of a
// Switch activity: 'Yes' / 'No' / 'Always' is the link condition and "taken" says whether the branch is considered now.
import * as LK from './links.js';
import { switchState } from './switches.js';
import { dphOf } from './activityTypes.js';

export const pairLinks = (project, pred, succ) => LK.linkList(project).filter(l => l.pred === pred && l.succ === succ);
export const linksWindowFor = (project, pred, succ) => pairLinks(project, pred, succ).length > 0;
export function nextFreeType(project, pred, succ) {
  const used = new Set(pairLinks(project, pred, succ).map(l => l.type));
  return ['FS', 'SS', 'FF', 'SF'].find(t => !used.has(t)) || null;
}
export function extraCells(project, rows, ctx = {}) {
  const driving = ctx.driving || new Set(), res = new Set((ctx.resDeps || []).map(r => r.pred + '>' + r.succ));
  const byId = new Map(project.activities.map(a => [a.id, a])), seen = new Map(), total = new Map();
  for (const r of rows) total.set(r.pred + '>' + r.succ, (total.get(r.pred + '>' + r.succ) || 0) + 1);
  const out = {};
  rows.forEach((r, i) => {
    const pk = r.pred + '>' + r.succ, k = (seen.get(pk) || 0) + 1;
    seen.set(pk, k);
    const pa = byId.get(r.pred), isSw = pa && dphOf(pa) === 'Switch';
    let sw = '';
    if (isSw) {
      const cond = (project.activities.find(a => a.id === r.succ).preds || []).concat(project.activities.find(a => a.id === r.succ).predsOff || []).find(p => p.id === r.pred && (p.type || 'FS') === r.type);
      const c = (cond && cond.cond) || 'Always', taken = c === 'Always' || c === switchState(project, pa);
      sw = c + ' / ' + (taken ? 'taken' : 'not taken');
    }
    out[r.key] = { index: total.get(pk) > 1 ? k : '', ident: i + 1, primary: !!(r.use && driving.has(r.key)), resDep: res.has(pk), switchState: sw };
  });
  return out;
}
