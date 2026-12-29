// F18 Portfolio page (board L-07): the portfolio levelling choice next to the other levelling options. It edits the SAME record as F75 (ext.F75.prog: sharedLevelling,
// levelMode, sharedMaterials, sharedFinancing, priority), so there is one source of truth; the plan itself is the one F75 shows (portfolio.js planDates). Pure.
//
//   portfolioPage(prog, facts, { project }) -> { inPortfolio, scope, mode, share, rows, ties, single, over, activityError }
//   rows: ranked members { id, name, own, priority, offset, pools } (offset = days the member starts after its own start on the plan shown; pools = pool ids another member also uses)
//   ties: [{ priority, names }] members that share one priority number (their order is the programme list order, see portfolio.js ranked())
import { planDates, ranked } from './portfolio.ts';
import { demoLoader } from './portfolioDemo.ts';

export interface PortfolioMember {
  id: string;
  name?: string;
  src?: string;
  version?: string;
  dataDate?: unknown;
  start?: unknown;
  progress?: number;
  node?: unknown;
}

export interface PortfolioLink {
  from: { member: string };
  to: { member: string };
  [key: string]: unknown;
}

export interface ParkedMember {
  member: PortfolioMember;
  at: number;
  priority: number | null;
  links: PortfolioLink[];
  reserves: Record<string, { member: string; [key: string]: unknown }>;
}

export interface PortfolioProg {
  members: PortfolioMember[];
  priority: Record<string, number>;
  links: PortfolioLink[];
  reserves?: Record<string, { member: string; [key: string]: unknown }>;
  parked?: ParkedMember[];
  sharedLevelling?: boolean;
  levelMode?: string;
  sharedMaterials?: boolean;
  sharedFinancing?: boolean;
  [key: string]: unknown;
}

export interface PortfolioFact {
  status?: string;
  caps?: Record<string, number>;
}

export interface PortfolioPageRow {
  id: string;
  name: string;
  own: boolean;
  out?: boolean;
  priority: number | null;
  offset: number | null;
  pools: string[];
}

export interface PortfolioPageModel {
  inPortfolio: boolean;
  scope: 'own' | 'members';
  mode: 'member' | 'activity';
  share: { materials: boolean; financing: boolean };
  rows: PortfolioPageRow[];
  ties: Array<{ priority: number; names: string[] }>;
  single: boolean;
  over: number;
  activityError: string | null;
}

/** the open project is in a portfolio when F75 holds a programme that lists it, or its project properties flag it as a member (F23 Portfolio page) */
export function inPortfolio(project: { ext?: { F75?: { prog?: PortfolioProg }; F23?: { portfolio?: { member?: boolean; name?: string } } }; [key: string]: unknown } | null | undefined): boolean {
  const x = project && project.ext, prog = x && x.F75 && x.F75.prog, pf = x && x.F23 && x.F23.portfolio;
  return !!(prog && prog.members && prog.members.some(m => m.src === 'open') || pf && pf.member && String(pf.name || '').trim());
}

export function portfolioPage(
  prog: PortfolioProg | Record<string, unknown> | null | undefined,
  facts: Record<string, PortfolioFact> = {},
  { project }: { project?: { ext?: { F75?: { prog?: PortfolioProg }; F23?: { portfolio?: { member?: boolean; name?: string } } }; [key: string]: unknown } | null } = {},
): PortfolioPageModel {
  const p = prog as PortfolioProg | null | undefined;
  const base: PortfolioPageModel = { inPortfolio: inPortfolio(project), scope: 'own', mode: 'member', share: { materials: false, financing: false }, rows: [], ties: [], single: true, over: 0, activityError: null };
  if (!p || !Array.isArray(p.members)) return base;
  const plan = planDates(p, facts) as { ok?: boolean; dates?: Record<string, { offset: number }>; shared?: { over: number; activityError?: string | null } };
  const dates = plan.ok && plan.dates ? plan.dates : {};
  const uses: Record<string, Set<string>> = {};
  for (const m of p.members) { const f = facts[m.id]; if (f && f.status === 'ok') for (const r of Object.keys(f.caps || {})) (uses[r] || (uses[r] = new Set())).add(m.id); }
  const rows: PortfolioPageRow[] = (ranked(p) as PortfolioMember[]).map(m => {
    const f = facts[m.id], mine = f && f.status === 'ok' ? Object.keys(f.caps || {}) : [];
    return { id: m.id, name: m.name || m.id, own: m.src === 'open', priority: p.priority[m.id] == null ? null : p.priority[m.id], offset: dates[m.id] ? dates[m.id].offset : null, pools: mine.filter(r => uses[r].size > 1).sort() };
  });
  for (const x of p.parked || []) { // left out with the In box: listed unticked at its own start, outside the plan
    const f = facts[x.member.id], mine = f && f.status === 'ok' ? Object.keys(f.caps || {}) : [];
    rows.push({ id: x.member.id, name: x.member.name || x.member.id, own: x.member.src === 'open', out: true, priority: x.priority == null ? null : x.priority, offset: 0, pools: mine.filter(r => uses[r]).sort() });
  }
  const by = new Map<number, string[]>();
  for (const r of rows) if (!r.out && r.priority != null) { const arr = by.get(r.priority) || []; arr.push(r.name); by.set(r.priority, arr); }
  return {
    ...base, scope: p.sharedLevelling ? 'members' : 'own', mode: p.levelMode === 'activity' ? 'activity' : 'member',
    share: { materials: !!p.sharedMaterials, financing: !!p.sharedFinancing }, rows, single: p.members.length < 2,
    ties: [...by].filter(([, names]) => names.length > 1).map(([priority, names]) => ({ priority, names })),
    over: plan.ok && plan.shared ? plan.shared.over : 0, activityError: plan.ok && plan.shared ? plan.shared.activityError || null : null,
  };
}

/**
 * The "In" checkbox of a member's row. off = take it out of the programme with everything that pointed at it (priority, cross-project links, a pool reserve held for it) and
 * park all of that in prog.parked, so the row stays listed and ticking it again puts it back as it was; on = restore it, or (the open project only) list it as a new member as the
 * Portfolio window's "add the open project" does.
 */
export function toggleMember<T extends PortfolioProg | Record<string, unknown> | null | undefined>(prog: T, id: string, on: boolean, open: { name?: string; start?: unknown } = {}): T {
  const pr = prog as PortfolioProg | null | undefined;
  if (!pr || !Array.isArray(pr.members)) return prog;
  const has = pr.members.find(m => m.id === id), parked = pr.parked || [], p = parked.find(x => x.member.id === id);
  if (on) {
    if (has) return prog;
    if (p) {
      const members = [...pr.members]; members.splice(Math.min(p.at, members.length), 0, p.member);
      const priority = { ...pr.priority }; if (p.priority != null) priority[id] = p.priority;
      const rest = parked.filter(x => x !== p), { parked: _drop, ...keep } = pr; // eslint-disable-line no-unused-vars
      return { ...keep, members, priority, links: [...pr.links, ...p.links], reserves: { ...(pr.reserves || {}), ...p.reserves }, ...(rest.length ? { parked: rest } : {}) } as T;
    }
    return (id === 'open' ? { ...pr, members: [...pr.members, { id: 'open', name: open.name || 'Open project', src: 'open', version: 'Update 1', dataDate: null, start: open.start, progress: 0, node: null }] } : prog) as T;
  }
  if (!has) return prog;
  const priority = { ...pr.priority }, reserves = { ...(pr.reserves || {}) }, mine: Record<string, { member: string; [key: string]: unknown }> = {};
  delete priority[id];
  for (const r of Object.keys(reserves)) if (reserves[r].member === id) { mine[r] = reserves[r]; delete reserves[r]; }
  const touches = (l: PortfolioLink): boolean => l.from.member === id || l.to.member === id;
  return {
    ...pr, members: pr.members.filter(m => m !== has), priority, links: pr.links.filter(l => !touches(l)), reserves,
    parked: [...parked, { member: has, at: pr.members.indexOf(has), priority: pr.priority[id] == null ? null : pr.priority[id], links: pr.links.filter(touches), reserves: mine }],
  } as T;
}
/** the open project's own In box (it may not be listed at all) */
export const toggleOpen = <T extends PortfolioProg | Record<string, unknown> | null | undefined>(prog: T, on: boolean, open?: { name?: string; start?: unknown }): T => toggleMember(prog, 'open', on, open);

/** the facts the page reads: every member, and every parked one (shown unticked, its pools next to the others) */
export const pageMembers = (prog: PortfolioProg | Record<string, unknown> | null | undefined): PortfolioMember[] => {
  const p = prog as PortfolioProg | null | undefined;
  return p && Array.isArray(p.members) ? [...p.members, ...(p.parked || []).map(x => x.member)] : [];
};

/** the loader of a member: the open project from the app, any other from the demo / store loader */
export const memberLoader = (E: unknown, app: { project: Record<string, unknown>; state: { startDate?: string } }): ((spec: PortfolioMember) => unknown) => {
  const dl = demoLoader(E) as (spec: PortfolioMember) => unknown;
  return (spec) => (spec.src === 'open' ? { ...app.project, startDate: app.state.startDate } : dl(spec));
};
