// F18 Portfolio page (board L-07): the portfolio levelling choice next to the other levelling options. It edits the SAME record as F75 (ext.F75.prog: sharedLevelling,
// levelMode, sharedMaterials, sharedFinancing, priority), so there is one source of truth; the plan itself is the one F75 shows (portfolio.js planDates). Pure.
//
//   portfolioPage(prog, facts, { project }) -> { inPortfolio, scope, mode, share, rows, ties, single, over, activityError }
//   rows: ranked members { id, name, own, priority, offset, pools } (offset = days the member starts after its own start on the plan shown; pools = pool ids another member also uses)
//   ties: [{ priority, names }] members that share one priority number (their order is the programme list order, see portfolio.js ranked())
import { planDates, ranked } from './portfolio.js';

/** the open project is in a portfolio when F75 holds a programme that lists it, or its project properties flag it as a member (F23 Portfolio page) */
export function inPortfolio(project) {
  const x = project && project.ext, prog = x && x.F75 && x.F75.prog, pf = x && x.F23 && x.F23.portfolio;
  return !!(prog && prog.members && prog.members.some(m => m.src === 'open') || pf && pf.member && String(pf.name || '').trim());
}

export function portfolioPage(prog, facts = {}, { project } = {}) {
  const base = { inPortfolio: inPortfolio(project), scope: 'own', mode: 'member', share: { materials: false, financing: false }, rows: [], ties: [], single: true, over: 0, activityError: null };
  if (!prog || !Array.isArray(prog.members)) return base;
  const plan = planDates(prog, facts), dates = plan.ok ? plan.dates : {}, uses = {};
  for (const m of prog.members) { const f = facts[m.id]; if (f && f.status === 'ok') for (const r of Object.keys(f.caps || {})) (uses[r] || (uses[r] = new Set())).add(m.id); }
  const rows = ranked(prog).map(m => {
    const f = facts[m.id], mine = f && f.status === 'ok' ? Object.keys(f.caps || {}) : [];
    return { id: m.id, name: m.name || m.id, own: m.src === 'open', priority: prog.priority[m.id] == null ? null : prog.priority[m.id], offset: dates[m.id] ? dates[m.id].offset : null, pools: mine.filter(r => uses[r].size > 1).sort() };
  });
  const by = new Map();
  for (const r of rows) if (r.priority != null) (by.get(r.priority) || by.set(r.priority, []).get(r.priority)).push(r.name);
  return {
    ...base, scope: prog.sharedLevelling ? 'members' : 'own', mode: prog.levelMode === 'activity' ? 'activity' : 'member',
    share: { materials: !!prog.sharedMaterials, financing: !!prog.sharedFinancing }, rows, single: prog.members.length < 2,
    ties: [...by].filter(([, names]) => names.length > 1).map(([priority, names]) => ({ priority, names })),
    over: plan.ok && plan.shared ? plan.shared.over : 0, activityError: plan.ok && plan.shared ? plan.shared.activityError || null : null,
  };
}

/**
 * The "In" checkbox of the open project's row: on = list it as a member (as the Portfolio window's "add the open project" does), off = take it out with everything that
 * pointed at it (priority, cross-project links, a pool reserve held for it). Other members stay as they are: they are put in or taken out in Portfolio (F75).
 */
export function toggleOpen(prog, on, open = {}) {
  if (!prog || !Array.isArray(prog.members)) return prog;
  const has = prog.members.find(m => m.src === 'open');
  if (on) return has ? prog : { ...prog, members: [...prog.members, { id: 'open', name: open.name || 'Open project', src: 'open', version: 'Update 1', dataDate: null, start: open.start, progress: 0, node: null }] };
  if (!has) return prog;
  const priority = { ...prog.priority }, reserves = { ...(prog.reserves || {}) };
  delete priority[has.id];
  for (const r of Object.keys(reserves)) if (reserves[r].member === has.id) delete reserves[r];
  return { ...prog, members: prog.members.filter(m => m !== has), priority, links: prog.links.filter(l => l.from.member !== has.id && l.to.member !== has.id), reserves };
}
