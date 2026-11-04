// F187 Building Explorer (IFC / BIM 3D step 4, board BM13): four tabs (src/bim/explorer.js), a three-state dot per node, the toolbar
// (show, hide, lock, isolate, expand all, collapse all, filter), the right-click menu (Select, Add to Selection, Isolate, Hide, Show,
// Zoom To, Lock; also Shift+F10 / the menu key on the active row) and a virtualised tree (only the visible rows are in the DOM).
// A node click selects its elements in every view (root = all); a 3D pick opens the path to that element here.
// Keyboard on the tree: arrows move, Right / Left open / close, Space toggles the dot, Enter selects, Home / End.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { G } from '../shell/glyphs.jsx';
import { TABS, buildTree, rows as flatRows, dot, groupKeys } from '../../bim/explorer.js';

const ROW = 22;
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const TOOLS = [['show', 'g-eye'], ['hide', 'hide-left'], ['lock', 'g-lock'], ['isolate', 'spotlight'], ['expand', 'expand'], ['collapse', 'collapse']];

function pathTo(root, id) { // group keys from the root down to the first leaf of element id, or null
  const out = [];
  const go = (n) => {
    if (n.kind === 'element') return n.id === id;
    out.push(n.key);
    if (n.children.some(go)) return true;
    out.pop(); return false;
  };
  return go(root) ? out : null;
}

const MENU = ['Select', 'Add to Selection', 'Isolate', 'Hide', 'Show', 'Zoom To', 'Lock'];

function Menu({ at, node, locked, onPick, onClose }) {
  const ref = React.useRef(null);
  const close = React.useRef(onClose); close.current = onClose;
  React.useEffect(() => { // once per open: focus the first item; a press outside closes
    const b = ref.current && ref.current.querySelector('button'); if (b) b.focus();
    const out = (e) => { if (ref.current && !ref.current.contains(e.target)) close.current(); };
    document.addEventListener('mousedown', out);
    return () => document.removeEventListener('mousedown', out);
  }, []);
  const allLocked = node.ids.length > 0 && node.ids.every(i => locked.has(i));
  const key = (e) => {
    const items = [...ref.current.querySelectorAll('button')], i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') items[(i + 1) % items.length].focus();
    else if (e.key === 'ArrowUp') items[(i - 1 + items.length) % items.length].focus();
    else if (e.key === 'Home') items[0].focus();
    else if (e.key === 'End') items[items.length - 1].focus();
    else if (e.key === 'Escape' || e.key === 'Tab') onClose();
    else return;
    e.preventDefault(); e.stopPropagation();
  };
  return (
    <div ref={ref} className="bim-menu-ctx" role="menu" aria-label={node.label} style={{ left: at[0], top: at[1] }} data-testid="bim-be-menu" onKeyDown={key}>
      {MENU.map(m => <button type="button" role="menuitem" key={m} data-testid={'bim-be-m-' + slug(m)} onClick={() => onPick(m)}>{m === 'Lock' && allLocked ? 'Unlock' : m}</button>)}
    </div>
  );
}

export default function BimExplorer({ data, hidden, onHidden, selected, onSelect, locked, onLocked, onZoom }) {
  const [tab, setTab] = React.useState(TABS[0]);
  const trees = React.useMemo(() => Object.fromEntries(TABS.map(t => [t, buildTree(t, data)])), [data]);
  const [open, setOpen] = React.useState(() => Object.fromEntries(TABS.map(t => [t, new Set(trees[t].root ? [trees[t].root.key] : [])])));
  const [menu, setMenu] = React.useState(null), [filter, setFilter] = React.useState(''), [active, setActive] = React.useState(''), [top, setTop] = React.useState(0), [height, setHeight] = React.useState(300);
  const box = React.useRef(null);
  const tree = trees[tab], root = tree.root;
  const list = React.useMemo(() => (root ? flatRows(root, open[tab], filter) : []), [root, open, tab, filter]);
  const all = root ? root.ids : [];
  const sel = React.useMemo(() => new Set(selected), [selected]);
  const rowId = (n) => 'bim-be-r' + list.findIndex(r => r.node === n);

  React.useEffect(() => {
    const el = box.current; if (!el) return undefined;
    const ro = new ResizeObserver(() => setHeight(el.clientHeight)); ro.observe(el);
    return () => ro.disconnect();
  }, [root]);
  // a pick elsewhere (3D view) opens the path here and scrolls to the row
  React.useEffect(() => {
    if (!root || selected.length !== 1) return;
    const p = pathTo(root, selected[0]);
    if (p) setOpen(o => (p.every(k => o[tab].has(k)) ? o : { ...o, [tab]: new Set([...o[tab], ...p]) }));
  }, [selected, root, tab]);
  React.useEffect(() => {
    if (selected.length !== 1) return;
    const i = list.findIndex(r => r.node.kind === 'element' && r.node.id === selected[0]);
    if (i < 0) return;
    setActive(list[i].node.key);
    const el = box.current;
    if (el && (i * ROW < el.scrollTop || (i + 1) * ROW > el.scrollTop + el.clientHeight)) el.scrollTop = Math.max(0, i * ROW - el.clientHeight / 2);
  }, [list, selected]);

  const toggle = (n) => setOpen(o => { const s = new Set(o[tab]); if (s.has(n.key)) s.delete(n.key); else s.add(n.key); return { ...o, [tab]: s }; });
  const flip = (n) => { const h = new Set(hidden); if (dot(n, hidden) === 'hidden') n.ids.forEach(i => h.delete(i)); else n.ids.forEach(i => h.add(i)); onHidden(h); };
  const pick = (n) => { setActive(n.key); onSelect(n.ids); };
  const lockIds = (ids) => { if (!ids.length) return; const l = new Set(locked); if (ids.every(i => l.has(i))) ids.forEach(i => l.delete(i)); else ids.forEach(i => l.add(i)); onLocked(l); };
  const runMenu = (m, n) => {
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
  const tool = (k) => {
    if (k === 'show') { const h = new Set(hidden); (selected.length ? selected : all).forEach(i => h.delete(i)); onHidden(h); }
    else if (k === 'hide') { if (selected.length) onHidden(new Set([...hidden, ...selected])); }
    else if (k === 'lock') lockIds(selected);
    else if (k === 'isolate') { if (selected.length) onHidden(new Set(all.filter(i => !sel.has(i)))); }
    else if (k === 'expand') setOpen(o => ({ ...o, [tab]: new Set(groupKeys(root)) }));
    else if (k === 'collapse') setOpen(o => ({ ...o, [tab]: new Set([root.key]) }));
  };
  const key = (e) => {
    const i = Math.max(0, list.findIndex(r => r.node.key === active)), r = list[i];
    if (!r) return;
    const go = (j) => {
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
    else if (k === 'ContextMenu' || (k === 'F10' && e.shiftKey)) { const el = document.getElementById(rowId(r.node)), b = el ? el.getBoundingClientRect() : box.current.getBoundingClientRect(); setMenu({ at: [b.left + 24, b.bottom], node: r.node }); }
    else return;
    e.preventDefault();
  };

  const first = Math.max(0, Math.floor(top / ROW) - 5), last = Math.min(list.length, Math.ceil((top + height) / ROW) + 5);
  const act = list.find(r => r.node.key === active);
  return (
    <div className="bim-be" data-testid="bim-be">
      <div className="bim-be-tabs" role="tablist" aria-label={tr('ws.bim.be')}>
        {TABS.map(t => <button type="button" key={t} role="tab" aria-selected={t === tab} data-testid={'bim-be-tab-' + slug(t)} onClick={() => { setTab(t); setActive(''); }}>{t}</button>)}
      </div>
      <div className="bim-be-tools" role="toolbar" aria-label={tr('ws.bim.be_tools')}>
        {TOOLS.map(([k, i]) => <button type="button" key={k} className="bim-ib" data-testid={'bim-be-' + k} aria-disabled={!root ? 'true' : undefined}
          title={tr('ws.bim.be_' + k)} aria-label={tr('ws.bim.be_' + k)} onClick={!root ? undefined : () => tool(k)}><G n={'p6:' + i} s={14} /></button>)}
        <label className="bim-be-find"><G n="p6:filter" s={13} /><input type="search" value={filter} placeholder={tr('ws.bim.be_filter')} aria-label={tr('ws.bim.be_filter')} data-testid="bim-be-filter" onChange={e => setFilter(e.target.value)} /></label>
      </div>
      {!root ? <p className="bim-note" data-testid="bim-be-empty">{tr('ws.bim.' + tree.empty)}</p> : (
        <div ref={box} className="bim-be-tree" role="tree" tabIndex={0} aria-label={tab} aria-activedescendant={act ? rowId(act.node) : undefined} data-testid="bim-be-tree" data-rows={list.length}
          onScroll={e => setTop(e.currentTarget.scrollTop)} onKeyDown={key}>
          <div style={{ height: list.length * ROW, position: 'relative' }}>
            {list.slice(first, last).map((r, j) => {
              const n = r.node, d = dot(n, hidden), isOpen = open[tab].has(n.key) || !!filter;
              const on = n.kind === 'element' ? sel.has(n.id) : n.key === active && n.ids.length > 0 && n.ids.every(i => sel.has(i));
              return (
                <div key={n.key} id={'bim-be-r' + (first + j)} role="treeitem" aria-level={r.depth + 1} aria-selected={on} aria-expanded={n.children.length ? isOpen : undefined}
                  className={'bim-be-row' + (n.key === active ? ' act' : '')} style={{ top: (first + j) * ROW, paddingLeft: 4 + r.depth * 14 }} data-testid={'bim-be-row-' + slug(n.label)} data-dot={d} onClick={() => pick(n)} onContextMenu={e => { e.preventDefault(); setActive(n.key); setMenu({ at: [e.clientX, e.clientY], node: n }); }}>
                  <span className={'bim-be-tw' + (n.children.length ? '' : ' none')} aria-hidden="true" data-testid="bim-be-twist" onClick={e => { e.stopPropagation(); if (n.children.length) toggle(n); }}>{n.children.length ? (isOpen ? '▾' : '▸') : ''}</span>
                  <span className={'bim-dot ' + d} aria-hidden="true" title={tr('ws.bim.dot_' + d)} data-testid="bim-be-dot" onClick={e => { e.stopPropagation(); flip(n); }} />
                  <span className="bim-be-l">{n.label}</span>{n.ids.length && n.ids.every(i => locked.has(i)) ? <span className="bim-lk" title={tr('ws.bim.locked')} data-testid="bim-be-locked"><G n="p6:g-lock" s={11} /></span> : null}{n.kind !== 'element' ? <em>({n.ids.length})</em> : null}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {menu ? <Menu at={menu.at} node={menu.node} locked={locked} onPick={m => runMenu(m, menu.node)} onClose={() => { setMenu(null); if (box.current) box.current.focus(); }} /> : null}
    </div>
  );
}
