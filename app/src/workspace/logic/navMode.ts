// E-07 Navigation mode: the grouped ribbon (default, owner decision D11) or the project tree of Projects, Portfolios and Documents with a pane of
// launchers. A setting, never a replacement: the choice is kept per browser, the ribbon stays one click away. Pure logic + the stored choice.
// ASSUMED (Spider's tree and pane layout is not documented here): the launcher groups follow the project window of a classic scheduling desktop (SPIDER_GROUPS below),
// a Document is a report exported from this browser (the Recent exports list), a Portfolio is the programme of every project (F75) with its projects as children,
// and a project that fails to open stays in the list with its reason.
import { useEffect, useState } from 'react';
import { bestEffort } from '../../util/safe.ts';
import { readSolvKey } from '../../util/storageMigrate.ts';

export type NavMode = 'ribbon' | 'tree';

export interface NavTreeItem {
  key: string;
  kind: 'project' | 'portfolio' | 'member' | 'document';
  id: string;
  label: string;
  count: number | null;
  state: 'open' | 'failed' | 'idle';
  reason: string;
  current?: boolean;
  children?: NavTreeItem[];
  report?: string;
  at?: string;
}

export interface NavTreeSection {
  id: 'projects' | 'portfolios' | 'documents';
  count: number;
  items: NavTreeItem[];
}

export interface VisibleTreeRow {
  key: string;
  level: 1 | 2 | 3;
  section: string;
  item?: NavTreeItem;
}

export interface NavLauncher {
  type: 'tab' | 'win';
  key?: string;
  id?: string;
  lk?: string;
  icon: string;
  props?: Record<string, unknown> | null;
  sub?: string;
  tab?: string;
}

export const MODES: readonly NavMode[] = ['ribbon', 'tree'];
const KEY = 'solv.navmode', OLD_KEY = 'schedmate.navmode', EVT = 'schedmate:navmode';
const store = (): Storage | null => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };

export function readNavMode(st: Storage | null = store()): NavMode {
  try { const v = st && readSolvKey(KEY, OLD_KEY, st); return MODES.includes(v as NavMode) ? (v as NavMode) : 'ribbon'; } catch { return 'ribbon'; }
}
export function setNavMode(mode: NavMode | string, st: Storage | null = store()): NavMode {
  if (!MODES.includes(mode as NavMode)) return readNavMode(st);
  const valid = mode as NavMode;
  try { if (st) st.setItem(KEY, valid); } catch (e) { bestEffort('storage blocked: the choice stays in memory only')(e); }
  mem = valid;
  if (typeof window !== 'undefined' && window.dispatchEvent) window.dispatchEvent(new CustomEvent(EVT));
  return valid;
}
let mem: NavMode | null = null; // when storage is blocked the choice still holds for the session
export function useNavMode(): NavMode {
  const [m, set] = useState<NavMode>(() => mem || readNavMode());
  useEffect(() => { const f = () => set(mem && !store() ? mem : readNavMode()); window.addEventListener(EVT, f); return () => window.removeEventListener(EVT, f); }, []);
  return m;
}

// ---- the tree
/**
 * rows: the project rows of the projects store; activeId: the open project; failed: { projectId: reason }; hidden: [projectId]; docs: recent exports.
 * -> [{ id: 'projects' | 'portfolios' | 'documents', count, items: [{ key, kind, id, label, count, state: 'open' | 'failed' | 'idle', reason, children? }] }]
 * Sample and demo projects are not listed, unless one is open. current = { name, count }: the plan on screen when it is not a saved project (a demo, an import), listed first.
 */
export function treeModel({
  rows = [],
  activeId = null,
  current = null,
  failed = {},
  hidden = [],
  docs = [],
  isDemo = () => false,
}: {
  rows?: any[];
  activeId?: string | null;
  current?: { name: string; count: number | null } | null;
  failed?: Record<string, string>;
  hidden?: string[];
  docs?: any[];
  isDemo?: (p: any) => boolean;
} = {}): NavTreeSection[] {
  const mine = rows.filter(p => !hidden.includes(p.id) && (!isDemo(p) || p.id === activeId));
  const latest = (p: any) => (p.cutoffs || []).reduce((a: any, b: any) => (!a || b.cutoff_date > a.cutoff_date ? b : a), null);
  const projects: NavTreeItem[] = [
    ...(current ? [{ key: 'p:current', kind: 'project' as const, id: '', label: current.name, count: current.count, state: 'open' as const, reason: '', current: true }] : []),
    ...mine.map(p => ({ key: 'p:' + p.id, kind: 'project' as const, id: p.id, label: p.name || p.code, count: (latest(p) || {}).activity_count ?? null, state: (failed[p.id] ? 'failed' : p.id === activeId ? 'open' : 'idle') as 'open' | 'failed' | 'idle', reason: failed[p.id] || '' })),
  ];
  const portfolios: NavTreeItem[] = mine.length ? [{ key: 'f:all', kind: 'portfolio', id: 'all', label: '', count: mine.length, state: 'idle', reason: '', children: projects.map(p => ({ ...p, key: 'fp:' + p.id, kind: 'member' as const })) }] : [];
  const documents: NavTreeItem[] = (docs || []).slice(0, 20).map((d, i) => ({ key: 'd:' + i, kind: 'document', id: String(i), label: d.name || d.report || '', count: null, state: d.ok === false ? 'failed' : 'idle', reason: d.error || '', report: d.report || '', at: d.at || '' }));
  return [{ id: 'projects', count: projects.length, items: projects }, { id: 'portfolios', count: portfolios.length, items: portfolios }, { id: 'documents', count: documents.length, items: documents }];
}

/** the rows a keyboard walks: sections and the items of an expanded section or portfolio, in order -> [{ key, level, section, item? }] */
export function visibleRows(model: NavTreeSection[], open: Record<string, boolean>): VisibleTreeRow[] {
  const out: VisibleTreeRow[] = [];
  for (const s of model) {
    out.push({ key: 's:' + s.id, level: 1, section: s.id });
    if (!open['s:' + s.id]) continue;
    for (const it of s.items) {
      out.push({ key: it.key, level: 2, section: s.id, item: it });
      if (it.children && open[it.key]) for (const c of it.children) out.push({ key: c.key, level: 3, section: s.id, item: c });
    }
  }
  return out;
}
/** the parent row of a row (for ArrowLeft on a closed node or a leaf) */
export function parentKey(rows: VisibleTreeRow[], key: string): string | null {
  const i = rows.findIndex(r => r.key === key); if (i < 0) return null;
  for (let j = i - 1; j >= 0; j--) if (rows[j].level < rows[i].level) return rows[j].key;
  return null;
}
/** treeview keys. ArrowUp / ArrowDown / Home / End move; ArrowRight opens a closed node, else steps into it; ArrowLeft closes an open node, else steps out.
 *  -> { focus: key to focus, open: true | false to set the node's open state | undefined } or null for a key that does nothing */
export function treeKey(rows: VisibleTreeRow[], open: Record<string, boolean>, key: string, k: string): { focus: string; open?: boolean } | null {
  const i = rows.findIndex(r => r.key === key), cur = rows[i];
  if (!cur) return null;
  const parent = cur.level === 1 || !!(cur.item && cur.item.children && cur.item.children.length), isOpen = !!open[cur.key];
  if (k === 'ArrowDown') return { focus: rows[Math.min(i + 1, rows.length - 1)].key };
  if (k === 'ArrowUp') return { focus: rows[Math.max(i - 1, 0)].key };
  if (k === 'Home') return { focus: rows[0].key };
  if (k === 'End') return { focus: rows[rows.length - 1].key };
  if (k === 'ArrowRight') return !parent ? null : !isOpen ? { focus: cur.key, open: true } : i + 1 < rows.length && rows[i + 1].level > cur.level ? { focus: rows[i + 1].key } : null;
  if (k === 'ArrowLeft') { if (parent && isOpen) return { focus: cur.key, open: false }; const p = parentKey(rows, cur.key); return p ? { focus: p } : null; }
  return null;
}

// ---- the launcher pane
// A launcher is { type: 'tab', key, icon } (a screen of the app) or { type: 'win', id, lk, icon, props?, sub? } (a window, optionally on a given view or tab).
// The right pane lays them out in the groups of the project window of a classic scheduling desktop, by what each one is for. ASSUMED: the group of a launcher that
// has no namesake there (the portfolio, comparison, Simulate, Assure ...) is the last group, More tools, so nothing is left out and nothing is locked out.
const T = (key: string): NavLauncher => ({ type: 'tab', key, icon: key });
const W = (lk: string, id: string, props?: Record<string, unknown>): NavLauncher => ({ type: 'win', id, lk, icon: lk, props: props || null, sub: props ? lk : '' });
export const SPIDER_GROUPS: readonly [string, NavLauncher[]][] = Object.freeze([
  ['diagrams', [T('gantt'), W('rgantt', 'F14', { tab: 'gantt' }), W('mgantt', 'F68'), W('wbs', 'F55', { view: 'wbs' }), W('obs', 'F55', { view: 'obs' }), W('network', 'F55', { view: 'network' }), W('tl', 'F72'), W('map', 'F72', { view: 'map' }), T('dash')]],
  ['actlinks', [T('data'), W('links', 'F15'), W('interrupt', 'F69')]],
  ['resources', [W('res', 'F17'), W('crews', 'F51', { tab: 'crews' }), W('skills', 'F51', { tab: 'skills' }), W('rcentres', 'F17', { tab: 'centres' }), W('rperiods', 'F57', { tab: 'avail' }), W('overtime', 'F57', { tab: 'overtime' }), W('rprod', 'F57', { tab: 'production' }), W('rload', 'F14', { tab: 'hist' }), W('teams', 'F51', { tab: 'teams' })]],
  ['cost', [T('timecost'), W('ccomp', 'F32'), W('ccent', 'F58'), W('cper', 'F77'), W('fund', 'F64')]],
  ['materials', [W('mat', 'F59')]],
  ['assignments', [W('assign', 'F11')]],
  ['calendars', [W('cal', 'F03')]],
  ['performance', [W('pinput', 'F34', { tab: 'input' }), W('parch', 'F34', { tab: 'archive' }), W('pmat', 'F34', { tab: 'mat' }), W('eva', 'F46')]],
  ['filters', [W('filters', 'F24'), W('formulas', 'F49'), W('scripts', 'F71'), W('execs', 'F100')]],
  ['templates', [W('rtempl', 'F47'), T('reports'), W('genrep', 'F99')]],
  ['risk', [T('risk'), W('mc', 'F66'), W('succ', 'F43'), W('rresults', 'F98'), W('trend', 'F62', { tab: 'trend' }), W('switch', 'F61')]],
  ['other', [W('layouts', 'F20'), W('logbook', 'F31'), W('signals', 'F52', { tab: 'signals' }), W('markers', 'F52', { tab: 'markers' }), W('books', 'F48', { tab: 'books' }), W('variance', 'F62', { tab: 'variance' })]],
  ['structures', [W('struct', 'F21')]],
]);
/** a project is selected: the groups above, then More tools = every screen of the app that has no place above + the portfolio and comparison windows
 *  -> [{ id, items }]; tabKeys: the screens the app has, in their order. A screen the app lacks is left out. */
export function projectLaunchers(tabKeys: string[]): Array<{ id: string; items: NavLauncher[] }> {
  const placed = new Set(SPIDER_GROUPS.flatMap(([, items]) => items.filter(i => i.type === 'tab').map(i => i.key)));
  const have = (items: NavLauncher[]) => items.filter(i => i.type !== 'tab' || (i.key != null && tabKeys.includes(i.key)));
  const more = [...tabKeys.filter(k => !placed.has(k)).map(T), W('portfolio', 'F75'), W('pexp', 'F78'), W('compare', 'F36')];
  return [...SPIDER_GROUPS.map(([id, items]) => ({ id, items: have(items) })), { id: 'more', items: more }].filter(g => g.items.length);
}
/** the header line of the pane for a project: 'code [version] - name' from the Spider source when the plan has one, else the project name */
export function projectTitle(project: Record<string, any> | null | undefined, fallback = ''): string {
  const s = project && project.spiderSource && project.spiderSource.project;
  if (s && (s.Name || s.Code)) return [s.Code, s.Version ? '[' + s.Version + ']' : '', s.Name ? '- ' + s.Name : ''].filter(Boolean).join(' ');
  return fallback;
}
/** a portfolio is selected: its own launchers, the F75 tabs */
export const PORTFOLIO_TABS = Object.freeze(['pbs', 'gantt', 'links', 'dash'] as const);
export const portfolioLaunchers = (): Array<{ id: string; items: NavLauncher[] }> => [{ id: 'portfolio', items: PORTFOLIO_TABS.map(tab => ({ type: 'win', id: 'F75', tab, icon: 'pf_' + tab })) }];
