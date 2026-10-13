// E-07 Navigation mode: the grouped ribbon (default, owner decision D11) or the Spider-style tree of Projects, Portfolios and Documents with a pane of
// launchers. A setting, never a replacement: the choice is kept per browser, the ribbon stays one click away. Pure logic + the stored choice.
// ASSUMED (Spider's tree and pane layout is not documented here): the launcher groups are the ribbon groups (headerNav GROUPS) plus a few windows that an edition can lock,
// a Document is a report exported from this browser (the Recent exports list), a Portfolio is the programme of every project (F75) with its projects as children,
// and a project that fails to open stays in the list with its reason.
import { useEffect, useState } from 'react';
import { bestEffort } from '../../util/safe.js';
import { GROUPS } from './headerNav.js';

export const MODES = ['ribbon', 'tree'];
const KEY = 'schedmate.navmode', EVT = 'schedmate:navmode';
const store = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };

export function readNavMode(st = store()) {
  try { const v = st && st.getItem(KEY); return MODES.includes(v) ? v : 'ribbon'; } catch { return 'ribbon'; }
}
export function setNavMode(mode, st = store()) {
  if (!MODES.includes(mode)) return readNavMode(st);
  try { if (st) st.setItem(KEY, mode); } catch (e) { bestEffort('storage blocked: the choice stays in memory only')(e); }
  mem = mode;
  if (typeof window !== 'undefined' && window.dispatchEvent) window.dispatchEvent(new CustomEvent(EVT));
  return mode;
}
let mem = null; // when storage is blocked the choice still holds for the session
export function useNavMode() {
  const [m, set] = useState(() => mem || readNavMode());
  useEffect(() => { const f = () => set(mem && !store() ? mem : readNavMode()); window.addEventListener(EVT, f); return () => window.removeEventListener(EVT, f); }, []);
  return m;
}

// ---- the tree
/**
 * rows: the project rows of the projects store; activeId: the open project; failed: { projectId: reason }; hidden: [projectId]; docs: recent exports.
 * -> [{ id: 'projects' | 'portfolios' | 'documents', count, items: [{ key, kind, id, label, count, state: 'open' | 'failed' | 'idle', reason, children? }] }]
 * Sample and demo projects are not listed, unless one is open. current = { name, count }: the plan on screen when it is not a saved project (a demo, an import), listed first.
 */
export function treeModel({ rows = [], activeId = null, current = null, failed = {}, hidden = [], docs = [], isDemo = () => false } = {}) {
  const mine = rows.filter(p => !hidden.includes(p.id) && (!isDemo(p) || p.id === activeId));
  const latest = (p) => (p.cutoffs || []).reduce((a, b) => (!a || b.cutoff_date > a.cutoff_date ? b : a), null);
  const projects = (current ? [{ key: 'p:current', kind: 'project', id: '', label: current.name, count: current.count, state: 'open', reason: '', current: true }] : []).concat(mine.map(p => ({ key: 'p:' + p.id, kind: 'project', id: p.id, label: p.name || p.code, count: (latest(p) || {}).activity_count ?? null, state: failed[p.id] ? 'failed' : p.id === activeId ? 'open' : 'idle', reason: failed[p.id] || '' })));
  const portfolios = mine.length ? [{ key: 'f:all', kind: 'portfolio', id: 'all', label: '', count: mine.length, state: 'idle', reason: '', children: projects.map(p => ({ ...p, key: 'fp:' + p.id, kind: 'member' })) }] : [];
  const documents = (docs || []).slice(0, 20).map((d, i) => ({ key: 'd:' + i, kind: 'document', id: String(i), label: d.name || d.report || '', count: null, state: d.ok === false ? 'failed' : 'idle', reason: d.error || '', report: d.report || '', at: d.at || '' }));
  return [{ id: 'projects', count: projects.length, items: projects }, { id: 'portfolios', count: portfolios.length, items: portfolios }, { id: 'documents', count: documents.length, items: documents }];
}

/** the rows a keyboard walks: sections and the items of an expanded section or portfolio, in order -> [{ key, level, section, item? }] */
export function visibleRows(model, open) {
  const out = [];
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
export function parentKey(rows, key) {
  const i = rows.findIndex(r => r.key === key); if (i < 0) return null;
  for (let j = i - 1; j >= 0; j--) if (rows[j].level < rows[i].level) return rows[j].key;
  return null;
}
/** treeview keys. ArrowUp / ArrowDown / Home / End move; ArrowRight opens a closed node, else steps into it; ArrowLeft closes an open node, else steps out.
 *  -> { focus: key to focus, open: true | false to set the node's open state | undefined } or null for a key that does nothing */
export function treeKey(rows, open, key, k) {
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
/** windows beside the screens that an edition can lock, per ribbon group (F51 crews, F64 funding, F66 Monte Carlo, F75 programme, F47 report templates) */
export const GROUP_WINDOWS = Object.freeze({ plan: ['F75'], resources: ['F51'], analyse: ['F64'], risk: ['F66'], report: ['F47'] });
/** a project is selected: the ribbon groups, each screen as a launcher, then its windows -> [{ id, items: [{ type: 'tab', key } | { type: 'win', id }] }]; tabKeys: the screens the app has */
export const projectLaunchers = (tabKeys) => GROUPS.map(g => ({ id: g.id, items: [...g.tabs.filter(k => tabKeys.includes(k)).map(key => ({ type: 'tab', key })), ...(GROUP_WINDOWS[g.id] || []).map(id => ({ type: 'win', id }))] })).filter(g => g.items.length);
/** a portfolio is selected: its own launchers, the F75 tabs */
export const PORTFOLIO_TABS = Object.freeze(['pbs', 'gantt', 'links', 'dash']);
export const portfolioLaunchers = () => [{ id: 'portfolio', items: PORTFOLIO_TABS.map(tab => ({ type: 'win', id: 'F75', tab })) }];
