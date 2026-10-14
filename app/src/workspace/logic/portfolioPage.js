// F18 Portfolio page (board L-07): the portfolio levelling choice next to the other levelling options. It edits the SAME record as F75 (ext.F75.prog: sharedLevelling,
// levelMode, sharedMaterials, sharedFinancing, priority), so there is one source of truth; the plan itself is the one F75 shows (portfolio.js planDates). Pure.
//
//   portfolioPage(prog, facts, { project }) -> { inPortfolio, scope, mode, share, rows, ties, single, over, activityError }
//   rows: ranked members { id, name, own, priority, offset, pools } (offset = days the member starts after its own start on the plan shown; pools = pool ids another member also uses)
//   ties: [{ priority, names }] members that share one priority number (their order is the programme list order, see portfolio.js ranked())
import { planDates, ranked } from './portfolio.js';
import { demoLoader } from './portfolioDemo.js';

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
  for (const x of prog.parked || []) { // left out with the In box: listed unticked at its own start, outside the plan
    const f = facts[x.member.id], mine = f && f.status === 'ok' ? Object.keys(f.caps || {}) : [];
    rows.push({ id: x.member.id, name: x.member.name || x.member.id, own: x.member.src === 'open', out: true, priority: x.priority == null ? null : x.priority, offset: 0, pools: mine.filter(r => uses[r]).sort() });
  }
  const by = new Map();
  for (const r of rows) if (!r.out && r.priority != null) (by.get(r.priority) || by.set(r.priority, []).get(r.priority)).push(r.name);
  return {
    ...base, scope: prog.sharedLevelling ? 'members' : 'own', mode: prog.levelMode === 'activity' ? 'activity' : 'member',
    share: { materials: !!prog.sharedMaterials, financing: !!prog.sharedFinancing }, rows, single: prog.members.length < 2,
    ties: [...by].filter(([, names]) => names.length > 1).map(([priority, names]) => ({ priority, names })),
    over: plan.ok && plan.shared ? plan.shared.over : 0, activityError: plan.ok && plan.shared ? plan.shared.activityError || null : null,
  };
}

/**
 * The "In" checkbox of a member's row. off = take it out of the programme with everything that pointed at it (priority, cross-project links, a pool reserve held for it) and
 * park all of that in prog.parked, so the row stays listed and ticking it again puts it back as it was; on = restore it, or (the open project only) list it as a new member as the
 * Portfolio window's "add the open project" does.
 */
export function toggleMember(prog, id, on, open = {}) {
  if (!prog || !Array.isArray(prog.members)) return prog;
  const has = prog.members.find(m => m.id === id), parked = prog.parked || [], p = parked.find(x => x.member.id === id);
  if (on) {
    if (has) return prog;
    if (p) {
      const members = [...prog.members]; members.splice(Math.min(p.at, members.length), 0, p.member);
      const priority = { ...prog.priority }; if (p.priority != null) priority[id] = p.priority;
      const rest = parked.filter(x => x !== p), { parked: _drop, ...keep } = prog; // eslint-disable-line no-unused-vars
      return { ...keep, members, priority, links: [...prog.links, ...p.links], reserves: { ...(prog.reserves || {}), ...p.reserves }, ...(rest.length ? { parked: rest } : {}) };
    }
    return id === 'open' ? { ...prog, members: [...prog.members, { id: 'open', name: open.name || 'Open project', src: 'open', version: 'Update 1', dataDate: null, start: open.start, progress: 0, node: null }] } : prog;
  }
  if (!has) return prog;
  const priority = { ...prog.priority }, reserves = { ...(prog.reserves || {}) }, mine = {};
  delete priority[id];
  for (const r of Object.keys(reserves)) if (reserves[r].member === id) { mine[r] = reserves[r]; delete reserves[r]; }
  const touches = (l) => l.from.member === id || l.to.member === id;
  return { ...prog, members: prog.members.filter(m => m !== has), priority, links: prog.links.filter(l => !touches(l)), reserves,
    parked: [...parked, { member: has, at: prog.members.indexOf(has), priority: prog.priority[id] == null ? null : prog.priority[id], links: prog.links.filter(touches), reserves: mine }] };
}
/** the open project's own In box (it may not be listed at all) */
export const toggleOpen = (prog, on, open) => toggleMember(prog, 'open', on, open);

/** the facts the page reads: every member, and every parked one (shown unticked, its pools next to the others) */
export const pageMembers = (prog) => (prog ? [...prog.members, ...(prog.parked || []).map(x => x.member)] : []);

/** the loader of a member: the open project from the app, any other from the demo / store loader */
export const memberLoader = (E, app) => { const dl = demoLoader(E); return (spec) => (spec.src === 'open' ? { ...app.project, startDate: app.state.startDate } : dl(spec)); };
