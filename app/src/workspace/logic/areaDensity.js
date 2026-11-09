// W19 area density (ALICE workflow W19, G45): how many people work in each area on each day, and which areas go above a limit. Pure.
//
// areasOf(project) -> { source: 'site'|'code'|'wbs', type?, of: Map<activityId, [area]> }
//   Area source, first that has anything: the site canvas blocks (ext.F193, read through cleanCanvas of site/canvas.js; an activity tied to
//   several blocks counts in each), else the first activity code type named like a location (the rule of dashboard/query.js timeloc:
//   loc / zone / area / level / floor / block / sector / section / chainage) with a value on some work activity, else the WBS.
//   Zero-duration activities (milestones) are in no area.
// areaDensity(project, { S, F }, { limit }) -> { source, type?, days, areas: [{ area, perDay, peak, peakDay, overDays, over }] }
//   S / F: start and finish day of each activity on the day grid; an activity works on days S <= d < F.
//   People of an activity: the sum of its req units over resources that are not equipment or material (kind equipment / material, or type
//   RT_Equip / RT_Nonlabor / RT_Mat). ASSUMED: a req unit of a labour or crew resource is one person (a crew counts its members elsewhere).
//   limit: a number for every area, or { [area]: number }; an area is over when its peak is above its limit (equal is fine); no limit flags nothing.
//   peakDay is the first day at the peak. overDays counts the days strictly above the limit. Areas sorted by name.
import { cleanCanvas } from '../../site/canvas.js';

const LOC = /loc|zone|area|level|floor|block|sector|section|chainage/i;
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const work = (project) => (project.activities || []).filter(a => a.dur > 0);

export function areasOf(project) {
  const of = new Map(), acts = work(project), ids = new Set(acts.map(a => a.id));
  const add = (id, area) => { if (!of.has(id)) of.set(id, []); if (!of.get(id).includes(area)) of.get(id).push(area); };
  const blocks = cleanCanvas(project.ext && project.ext.F193).blocks.filter(b => b.tasks.some(t => ids.has(t)));
  if (blocks.length) {
    for (const b of blocks) for (const t of b.tasks) if (ids.has(t)) add(t, b.name || b.id);
    return { source: 'site', of };
  }
  const codes = (project.ext && project.ext.F16 && project.ext.F16.codes) || {}, types = new Set();
  for (const a of acts) for (const [k, v] of Object.entries(codes[a.id] || {})) if (LOC.test(k) && v != null && String(v).trim()) types.add(k);
  const type = [...types].sort(cmp)[0];
  if (type) {
    for (const a of acts) { const v = (codes[a.id] || {})[type]; if (v != null && String(v).trim()) add(a.id, String(v).trim()); }
    return { source: 'code', type, of };
  }
  for (const a of acts) if (a.wbs) add(a.id, String(a.wbs));
  return { source: 'wbs', of };
}

const notPerson = (r) => !!r && (r.kind === 'equipment' || r.kind === 'material' || /^RT_(Equip|Nonlabor|Mat)/i.test(r.type || ''));

export function areaDensity(project, { S = {}, F = {} } = {}, { limit } = {}) {
  const { source, type, of } = areasOf(project), res = new Map((project.resources || []).map(r => [r.id, r]));
  let days = 0;
  const byArea = new Map();
  for (const a of work(project)) {
    const s = S[a.id], f = F[a.id], areas = of.get(a.id);
    if (!areas || !Number.isFinite(s) || !Number.isFinite(f) || f <= s) continue;
    let people = 0;
    for (const [rid, u] of Object.entries(a.req || {})) if (u > 0 && !notPerson(res.get(rid))) people += u;
    days = Math.max(days, f);
    for (const area of areas) {
      if (!byArea.has(area)) byArea.set(area, []);
      byArea.get(area).push({ s, f, people });
    }
  }
  const lim = (area) => { const v = typeof limit === 'number' ? limit : limit && limit[area]; return Number.isFinite(v) ? v : null; };
  const areas = [...byArea].sort((x, y) => cmp(x[0], y[0])).map(([area, list]) => {
    const perDay = new Array(days).fill(0);
    for (const { s, f, people } of list) for (let d = Math.max(0, s); d < f; d++) perDay[d] += people;
    const peak = Math.max(0, ...perDay), l = lim(area), overDays = l == null ? 0 : perDay.filter(v => v > l).length;
    return { area, perDay, peak, peakDay: perDay.indexOf(peak), overDays, over: overDays > 0 };
  });
  return { source, ...(type ? { type } : {}), days, areas };
}
