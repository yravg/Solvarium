// F187 Building Explorer (IFC / BIM 3D step 4, board BM13): four tabs (src/bim/explorer.js), a three-state dot per node, the toolbar
// (show, hide, lock, isolate, expand all, collapse all, filter), the right-click menu (Select, Add to Selection, Isolate, Hide, Show,
// Zoom To, Lock; also Shift+F10 / the menu key on the active row) and a virtualised tree (only the visible rows are in the DOM).
// A node click selects its elements in every view (root = all); a 3D pick opens the path to that element here.
// Keyboard on the tree: arrows move, Right / Left open / close, Space toggles the dot, Enter selects, Home / End.
import React, { useState, useEffect, useMemo, useRef } from 'react';
import type { KeyboardEvent, MouseEvent, ReactElement, SyntheticEvent } from 'react';
import BimMenu from './BimMenu.tsx';
import { tr } from '../../i18n/index.js';
import { G as RawG } from '../shell/glyphs.jsx';
const G = RawG as unknown as (p: { n: string; s?: number; style?: unknown; cls?: string }) => ReactElement | null;
import { TABS, buildTree, rows as flatRows, dot, groupKeys } from '../../bim/explorer.ts';

interface ExplorerNode {
  key: string;
  label: string;
  kind: string;
  id?: string;
  ids: string[];
  children: ExplorerNode[];
}

interface ExplorerTree {
  root: ExplorerNode | null;
  empty?: string;
}

interface ExplorerRow {
  node: ExplorerNode;
  depth: number;
}

export interface BimExplorerProps {
  data: unknown;
  hidden: Set<string>;
  onHidden: (next: Set<string>) => void;
  selected: string[];
  onSelect: (ids: string[]) => void;
  locked: Set<string>;
  onLocked: (next: Set<string>) => void;
  onZoom: (ids: string[]) => void;
}

const ROW = 22;
const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const TOOLS: readonly [string, string][] = [['show', 'g-eye'], ['hide', 'hide-left'], ['lock', 'g-lock'], ['isolate', 'spotlight'], ['expand', 'expand'], ['collapse', 'collapse']];

function pathTo(root: ExplorerNode, id: string): string[] | null { // group keys from the root down to the first leaf of element id, or null
  const out: string[] = [];
  const go = (n: ExplorerNode): boolean => {
    if (n.kind === 'element') return n.id === id;
    out.push(n.key);
    if (n.children.some(go)) return true;
    out.pop(); return false;
  };
  return go(root) ? out : null;
}

const MENU: readonly string[] = ['Select', 'Add to Selection', 'Isolate', 'Hide', 'Show', 'Zoom To', 'Lock'];

export default function BimExplorer({ data, hidden, onHidden, selected, onSelect, locked, onLocked, onZoom }: BimExplorerProps) {
  const tabList = TABS as string[];
  const [tab, setTab] = useState<string>(tabList[0]);
  const trees = useMemo<Record<string, ExplorerTree>>(() => Object.fromEntries(tabList.map(t => [t, buildTree(t, data as never) as ExplorerTree])), [data]);
  const [open, setOpen] = useState<Record<string, Set<string>>>(() => Object.fromEntries(tabList.map(t => [t, new Set<string>(trees[t].root ? [trees[t].root!.key] : [])])));
  const [menu, setMenu] = useState<{ at: [number, number]; node: ExplorerNode } | null>(null);
  const [filter, setFilter] = useState<string>('');
  const [active, setActive] = useState<string>('');
  const [top, setTop] = useState<number>(0);
  const [height, setHeight] = useState<number>(300);
  const box = useRef<HTMLDivElement | null>(null);
  const tree = trees[tab], root = tree.root;
  const list = useMemo<ExplorerRow[]>(() => (root ? flatRows(root, open[tab], filter) as ExplorerRow[] : []), [root, open, tab, filter]);
  const all = root ? root.ids : [];
  const sel = useMemo(() => new Set(selected), [selected]);
  const rowId = (n: ExplorerNode): string => 'bim-be-r' + list.findIndex(r => r.node === n);

  useEffect(() => {
    const el = box.current; if (!el) return undefined;
    const ro = new ResizeObserver(() => setHeight(el.clientHeight)); ro.observe(el);
    return () => ro.disconnect();
  }, [root]);
  // a pick elsewhere (3D view) opens the path here and scrolls to the row
  useEffect(() => {
    if (!root || selected.length !== 1) return;
    const p = pathTo(root, selected[0]);
    if (p) setOpen(o => (p.every(k => o[tab].has(k)) ? o : { ...o, [tab]: new Set([...o[tab], ...p]) }));
  }, [selected, root, tab]);
  useEffect(() => {
    if (selected.length !== 1) return;
    const i = list.findIndex(r => r.node.kind === 'element' && r.node.id === selected[0]);
    if (i < 0) return;
    setActive(list[i].node.key);
    const el = box.current;
    if (el && (i * ROW < el.scrollTop || (i + 1) * ROW > el.scrollTop + el.clientHeight)) el.scrollTop = Math.max(0, i * ROW - el.clientHeight / 2);
  }, [list, selected]);

  const toggle = (n: ExplorerNode) => setOpen(o => { const s = new Set(o[tab]); if (s.has(n.key)) s.delete(n.key); else s.add(n.key); return { ...o, [tab]: s }; });
  const flip = (n: ExplorerNode) => { const h = new Set(hidden); if (dot(n, hidden) === 'hidden') n.ids.forEach(i => h.delete(i)); else n.ids.forEach(i => h.add(i)); onHidden(h); };
  const pick = (n: ExplorerNode) => { setActive(n.key); onSelect(n.ids); };
  const lockIds = (ids: string[]) => { if (!ids.length) return; const l = new Set(locked); if (ids.every(i => l.has(i))) ids.forEach(i => l.delete(i)); else ids.forEach(i => l.add(i)); onLocked(l); };
  const runMenu = (m: string, n: ExplorerNode) => {
    setMenu(null);
    if (m === 'Select') pick(n);
    else if (m === 'Add to Selection') onSelect([...new Set([...selected, ...n.ids])]);
    else if (m === 'Isolate') onHidden(new Set(all.filter(i => !n.ids.includes(i))));
    else if (m === 'Hide') onHidden(new Set([...hidden, ...n.ids]));
    else if (m === 'Show') { const h = new Set(hidden); n.ids.forEach(i => h.delete(i)); onHidden(h); }
    else if (m === 'Zoom To') onZoom(n.ids);
    else if (m === 'Lock') lockIds(n.ids);
    if (box.current) box.current.focus();
  };
  const tool = (k: string) => {
    if (!root) return;
    if (k === 'show') { const h = new Set(hidden); (selected.length ? selected : all).forEach(i => h.delete(i)); onHidden(h); }
    else if (k === 'hide') { if (selected.length) onHidden(new Set([...hidden, ...selected])); }
    else if (k === 'lock') lockIds(selected);
    else if (k === 'isolate') { if (selected.length) onHidden(new Set(all.filter(i => !sel.has(i)))); }
    else if (k === 'expand') setOpen(o => ({ ...o, [tab]: new Set(groupKeys(root) as string[]) }));
    else if (k === 'collapse') setOpen(o => ({ ...o, [tab]: new Set([root.key]) }));
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = Math.max(0, list.findIndex(r => r.node.key === active)), r = list[i];
    if (!r) return;
    const go = (j: number) => {
      const at = Math.min(list.length - 1, Math.max(0, j)), el = box.current, y = at * ROW;
      setActive(list[at].node.key);
      if (el && (y < el.scrollTop || y + ROW > el.scrollTop + el.clientHeight)) el.scrollTop = y;
    };
    const k = e.key;
    if (k === 'ArrowDown') go(active ? i + 1 : 0);
    else if (k === 'ArrowUp') go(i - 1);
    else if (k === 'Home') go(0);
    else if (k === 'End') go(list.length - 1);
    else if (k === 'ArrowRight') { if (r.node.children.length && !open[tab].has(r.node.key)) toggle(r.node); else go(i + 1); }
    else if (k === 'ArrowLeft') { if (open[tab].has(r.node.key)) toggle(r.node); else { const p = list.slice(0, i).reverse().find(x => x.depth < r.depth); if (p) go(list.indexOf(p)); } }
    else if (k === ' ') flip(r.node);
    else if (k === 'Enter') pick(r.node);
    else if (k === 'ContextMenu' || (k === 'F10' && e.shiftKey)) { const el = document.getElementById(rowId(r.node)), b = el ? el.getBoundingClientRect() : box.current!.getBoundingClientRect(); setMenu({ at: [b.left + 24, b.bottom], node: r.node }); }
    else return;
    e.preventDefault();
  };

  const first = Math.max(0, Math.floor(top / ROW) - 5), last = Math.min(list.length, Math.ceil((top + height) / ROW) + 5);
  const act = list.find(r => r.node.key === active);
  return (
    <div className="bim-be" data-testid="bim-be">
      <div className="bim-be-tabs" role="tablist" aria-label={tr('ws.bim.be')}>
        {tabList.map(t => <button type="button" key={t} role="tab" aria-selected={t === tab} data-testid={'bim-be-tab-' + slug(t)} onClick={() => { setTab(t); setActive(''); }}>{t}</button>)}
      </div>
      <div className="bim-be-tools" role="toolbar" aria-label={tr('ws.bim.be_tools')}>
        {TOOLS.map(([k, i]) => <button type="button" key={k} className="bim-ib" data-testid={'bim-be-' + k} aria-disabled={!root ? 'true' : undefined}
          title={tr('ws.bim.be_' + k)} aria-label={tr('ws.bim.be_' + k)} onClick={!root ? undefined : () => tool(k)}><G n={'p6:' + i} s={14} /></button>)}
        <label className="bim-be-find"><G n="p6:filter" s={13} /><input type="search" value={filter} placeholder={tr('ws.bim.be_filter')} aria-label={tr('ws.bim.be_filter')} data-testid="bim-be-filter" onChange={e => setFilter(e.target.value)} /></label>
      </div>
      {!root ? <p className="bim-note" data-testid="bim-be-empty">{tr('ws.bim.' + tree.empty)}</p> : (
        <div ref={box} className="bim-be-tree" role="tree" tabIndex={0} aria-label={tab} aria-activedescendant={act ? rowId(act.node) : undefined} data-testid="bim-be-tree" data-rows={list.length}
          onScroll={(e: SyntheticEvent<HTMLDivElement>) => setTop(e.currentTarget.scrollTop)} onKeyDown={key}>
          <div style={{ height: list.length * ROW, position: 'relative' }}>
            {list.slice(first, last).map((r, j) => {
              const n = r.node, d = dot(n, hidden), isOpen = open[tab].has(n.key) || !!filter;
              const on = n.kind === 'element' ? (n.id ? sel.has(n.id) : false) : n.key === active && n.ids.length > 0 && n.ids.every(i => sel.has(i));
              return (
                <div key={n.key} id={'bim-be-r' + (first + j)} role="treeitem" aria-level={r.depth + 1} aria-selected={on} aria-expanded={n.children.length ? isOpen : undefined}
                  className={'bim-be-row' + (n.key === active ? ' act' : '')} style={{ top: (first + j) * ROW, paddingLeft: 4 + r.depth * 14 }} data-testid={'bim-be-row-' + slug(n.label)} data-dot={d} onClick={() => pick(n)} onContextMenu={(e: MouseEvent<HTMLDivElement>) => { e.preventDefault(); setActive(n.key); setMenu({ at: [e.clientX ?? 0, e.clientY ?? 0], node: n }); }}>
                  <span className={'bim-be-tw' + (n.children.length ? '' : ' none')} aria-hidden="true" data-testid="bim-be-twist" onClick={e => { e.stopPropagation(); if (n.children.length) toggle(n); }}>{n.children.length ? (isOpen ? '▾' : '▸') : ''}</span>
                  <span className={'bim-dot ' + d} aria-hidden="true" title={tr('ws.bim.dot_' + d)} data-testid="bim-be-dot" onClick={e => { e.stopPropagation(); flip(n); }} />
                  <span className="bim-be-l">{n.label}</span>{n.ids.length && n.ids.every(i => locked.has(i)) ? <span className="bim-lk" title={tr('ws.bim.locked')} data-testid="bim-be-locked"><G n="p6:g-lock" s={11} /></span> : null}{n.kind !== 'element' ? <em>({n.ids.length})</em> : null}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {menu ? <BimMenu at={menu.at} label={menu.node.label} testid="bim-be-menu" prefix="bim-be-m-" items={MENU.map(m => ({ label: m, text: m === 'Lock' && menu.node.ids.length > 0 && menu.node.ids.every(i => locked.has(i)) ? tr('ws.bim.t_unlock') : m }))}
        onPick={m => runMenu(m, menu.node)} onClose={() => { setMenu(null); if (box.current) box.current.focus(); }} /> : null}
    </div>
  );
}
