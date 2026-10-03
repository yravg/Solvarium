// The shared context menu (U06): grouped items with shortcut hints, greyed items with the reason, keyboard (arrows, Enter, Esc), kept inside
// the window. Rendered once by QuickAccess; opened through quick/menuApi.js.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getQuick } from '../logic/quick.js';
import { stepMenu } from '../logic/contextMenu.js';
import { clampPos } from './rowDom.js';

export default function ContextMenu({ menu }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ x: menu.x, y: menu.y });
  const [at, setAt] = useState(() => stepMenu(menu.items, -1, 1));
  const close = () => getQuick().closeMenu();
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) setPos(clampPos(menu.x, menu.y, el.offsetWidth, el.offsetHeight, window.innerWidth, window.innerHeight));
    if (el) el.focus();
  }, [menu]);
  useEffect(() => {
    const down = (e) => { if (ref.current && !ref.current.contains(e.target)) close(); };
    const onScroll = () => close();
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    window.addEventListener('wheel', onScroll, { passive: true });
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('blur', close); window.removeEventListener('resize', close); window.removeEventListener('wheel', onScroll); };
  }, []);
  const run = (it) => {
    if (it.disabled) return;
    close();
    if (it.run) it.run();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt(a => stepMenu(menu.items, a, e.key === 'ArrowDown' ? 1 : -1)); return; }
    if (e.key === 'Enter') { e.preventDefault(); const it = menu.items[at]; if (it && it.type === 'item') run(it); return; }
    if (e.key === 'Tab') e.preventDefault();
  };
  return (
    <div ref={ref} className="wq-cm" role="menu" tabIndex={-1} data-testid="wq-cm" aria-label={menu.title || undefined} style={{ left: pos.x, top: pos.y }} onKeyDown={onKey} onContextMenu={e => e.preventDefault()}>
      {menu.title ? <div className="wq-cm-title" data-testid="wq-cm-title">{menu.title}</div> : null}
      {menu.items.map((it, i) => it.type === 'head'
        ? <div key={'h' + i} className="wq-cm-head">{it.title}</div>
        : (
          <button type="button" key={it.key + i} role="menuitem" className={'wq-cm-item' + (i === at ? ' at' : '') + (it.disabled ? ' off' : '') + (it.danger ? ' danger' : '')} data-testid={'wq-cm-' + it.key}
            aria-disabled={it.disabled ? 'true' : undefined} title={it.disabled ? it.reason : undefined} onMouseEnter={() => !it.disabled && setAt(i)} onClick={() => run(it)}>
            <span className="ck">{it.on ? '\u2713' : ''}</span>
            <span className="l">{it.label}</span>
            {it.disabled && it.reason ? <span className="r">{it.reason}</span> : it.hint ? <kbd>{it.hint}</kbd> : null}
          </button>
        ))}
    </div>
  );
}
