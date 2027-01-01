// The shared context menu (U06): grouped items with shortcut hints, greyed items with the reason, keyboard (arrows, Enter, Esc), kept inside
// the window. Rendered once by QuickAccess; opened through quick/menuApi.js.
// T-02-08 (UX-12): also the ribbon's ☰ Menus dropdown. Optional props: `onClose` (default: the quick store's closeMenu), `menu.testid` /
// `menu.label`, `menu.anchor` (the opener element), and items with `sub: [items]` open a nested menu of the same component (Right / Enter / Space opens, Left / Esc closes it).
// PM-023 (P6 Mode): `split: true` with `sub` and `run` = the caption runs, the arrow (click or Right) opens the nested menu; `keep: true` runs without
// closing the menu; `accel: '1'` = that key runs the item while its menu has focus.
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getQuick } from '../logic/quick.js';
import { stepMenu } from '../logic/contextMenu.js';
import { clampPos } from './rowDom.ts';
import { G } from '../shell/glyphs.jsx';
import './quick.css'; // T-02-08: the ribbon's Menus dropdown renders it outside QuickCore, so it brings its own styles

export default function ContextMenu({ menu, onClose, onDone, treeId }) {
  const id = useId();
  const tree = treeId || id;
  const ref = useRef(null);
  const [pos, setPos] = useState({ x: menu.x, y: menu.y });
  const [at, setAt] = useState(() => stepMenu(menu.items, -1, 1));
  const [sub, setSub] = useState(null); // { i, x, y } = the open nested menu of item i
  const close = onClose || (() => getQuick().closeMenu());
  const done = onDone || close; // a leaf of a nested menu closes the whole tree
  // T-17-14 (QA-16): real focus follows the active item (screen readers announce it), and closing gives focus back to the opener
  const opener = useRef(typeof document !== 'undefined' ? document.activeElement : null);
  useEffect(() => () => {
    const back = opener.current, a = document.activeElement;
    if (back && back.isConnected && back !== document.body && (!a || a === document.body || !a.isConnected) && typeof back.focus === 'function') back.focus({ preventScroll: true }); // focus() on a connected element does not throw
  }, []);
  useEffect(() => { const el = ref.current, b = el && el.querySelector(':scope > [data-cm-idx="' + at + '"]'); if (b && el.contains(document.activeElement) && !(sub && sub.i === at)) b.focus({ preventScroll: true }); }, [at, pos]);
  useLayoutEffect(() => {
    const el = ref.current;
    // a nested menu with no room on the right opens to the left of its parent (`flipX` = the parent's left edge); measured at x = 0 first,
    // because a fixed box pushed against the right edge shrinks and would report a width it does not keep
    if (el && menu.flipX != null) el.style.left = '0px';
    const x = el && menu.flipX != null && menu.x + el.offsetWidth > window.innerWidth - 8 ? menu.flipX - el.offsetWidth + 4 : menu.x;
    const p = el ? clampPos(x, menu.y, el.offsetWidth, el.offsetHeight, window.innerWidth, window.innerHeight) : null;
    if (p && menu.flipX != null) el.style.left = p.x + 'px'; // React only rewrites `left` when the value changes
    if (p) setPos(p);
    if (el) el.focus();
  }, [menu]);
  useEffect(() => {
    if (menu.nested) return undefined; // the root menu owns the outside-click / blur / resize / wheel close
    const insideTree = (target) => target instanceof Element && target.closest('[data-menu-tree]')?.getAttribute('data-menu-tree') === tree;
    const down = (e) => { if (ref.current && !insideTree(e.target) && !(menu.anchor && menu.anchor.contains(e.target))) close(); }; // a press on the opener (`anchor`) is its own toggle
    const onScroll = (e) => { if (!insideTree(e.target)) close(); };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    window.addEventListener('wheel', onScroll, { passive: true });
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('blur', close); window.removeEventListener('resize', close); window.removeEventListener('wheel', onScroll); };
  }, []);
  const openSub = (i) => {
    const b = ref.current && ref.current.querySelector(':scope > [data-cm-idx="' + i + '"]'), r = b && b.getBoundingClientRect();
    if (r) setSub({ i, x: r.right - 4, y: r.top - 5, flipX: r.left });
  };
  const run = (it, i, e) => {
    if (it.disabled) return;
    if (it.sub && (!it.split || (e && e.target && e.target.closest && e.target.closest('.sub')))) { if (sub && sub.i === i) setSub(null); else { setAt(i); openSub(i); } return; }
    if (!it.keep) done();
    if (it.run) it.run();
  };
  const onKey = (e) => {
    if (e.target.closest && e.target.closest('.wq-cm') !== ref.current) return; // a key of the nested menu: it handles its own
    const it = menu.items[at];
    if (e.key === 'Escape' || (e.key === 'ArrowLeft' && menu.nested)) { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); setSub(null); setAt(a => stepMenu(menu.items, a, e.key === 'ArrowDown' ? 1 : -1)); return; }
    if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); setSub(null); setAt(stepMenu(menu.items, -1, e.key === 'Home' ? 1 : -1)); return; }
    if (e.key === 'ArrowRight' && it && it.sub) { e.preventDefault(); e.stopPropagation(); if (!it.disabled) openSub(at); return; }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); if (it && it.type === 'item') run(it, at); return; }
    if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
      const j = menu.items.findIndex(x => x.accel && !x.disabled && x.accel.toLowerCase() === e.key.toLowerCase());
      if (j >= 0) { e.preventDefault(); e.stopPropagation(); setAt(j); run(menu.items[j], j); return; }
    }
    if (e.key === 'Tab') e.preventDefault();
  };
  const subOf = sub && menu.items[sub.i];
  // one object per opened submenu: a new object on every render would re-run its layout effect and pull focus back to the menu box
  const subMenu = React.useMemo(() => (subOf && subOf.sub ? { x: sub.x, y: sub.y, flipX: sub.flipX, items: subOf.sub, label: subOf.label, testid: subOf.subTestid, nested: true, scroll: true } : null), [sub, subOf]);
  return createPortal(
    <div ref={ref} className="wq-cm" role="menu" tabIndex={-1} data-menu-tree={tree} data-testid={menu.testid || 'wq-cm'} aria-label={menu.title || menu.label || undefined} style={{ left: pos.x, top: pos.y, ...(menu.scroll ? { maxHeight: 'calc(100vh - 16px)', overflowY: 'auto' } : null), ...(menu.width ? { width: menu.width } : null) }} onKeyDown={onKey} onContextMenu={e => e.preventDefault()}>
      {menu.title ? <div className="wq-cm-title" data-testid="wq-cm-title">{menu.title}</div> : null}
      {menu.items.map((it, i) => it.type === 'head'
        ? <div key={'h' + i} className="wq-cm-head" role="presentation">{it.title}</div>
        : (
          <button type="button" key={it.key + i} role={it.role || "menuitem" /* role="menuitem" */} tabIndex={i === at ? 0 : -1} data-cm-idx={i} className={'wq-cm-item' + (i === at ? ' at' : '') + (it.disabled ? ' off' : '') + (it.locked ? ' locked' : '') + (it.danger ? ' danger' : '') + (it.sep ? ' sep' : '') + (it.split ? ' split' : '')} data-testid={it.testid || 'wq-cm-' + it.key}
            aria-disabled={it.disabled || it.locked ? 'true' : undefined} aria-checked={it.role === 'menuitemcheckbox' || it.role === 'menuitemradio' ? (it.on ? 'true' : 'false') : undefined} aria-haspopup={it.sub ? 'menu' : undefined} aria-expanded={it.sub ? (sub && sub.i === i ? 'true' : 'false') : undefined}
            title={it.disabled || it.locked ? it.reason : undefined} data-tip={it.locked ? it.reason : undefined} onMouseEnter={() => { if (it.disabled) return; setAt(i); if (it.sub && !it.split) openSub(i); else if (sub && sub.i !== i) setSub(null); }} onClick={(e) => run(it, i, e)}>
            <span className="ck">{it.on ? '\u2713' : it.locked ? <G n="lock" s={11} /> : ''}</span>
            <span className="ico">{it.icon ? <G n={it.icon.startsWith('p6:') ? it.icon : 'p6:' + it.icon} s={16} /> : null}</span>
            <span className="l">{it.label}{it.note && !it.disabled ? <em>{it.note}</em> : null}</span>
            {it.badge ? <span className="nw">{it.badge}</span> : null}
            {it.locked ? <span className="r">{it.locked}</span> : it.disabled && it.reason ? <span className="r">{it.reason}</span> : it.hint ? <kbd>{it.hint}</kbd> : null}
            {it.sub ? <span className="sub" aria-hidden="true">{'\u25B8'}</span> : null}
          </button>
        ))}
      {subMenu ? <ContextMenu key={sub.i} menu={subMenu} onClose={() => setSub(null)} onDone={done} treeId={tree} /> : null}
    </div>,
    document.body,
  );
}
