// Right-click / Shift+F10 on the Activity Details panel.
import React, { useEffect, useRef } from 'react';
import { tr } from '../../i18n/index.js';
import { menuFor, tabKey } from './tabs.js';

export default function Menu({ dock, x, y, onClose, onHide, onCustomize, onColumns }) {
  const ref = useRef(null);
  const m = menuFor(dock);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } };
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown);
    const first = ref.current && ref.current.querySelector('button');
    if (first) first.focus();
    return () => { document.removeEventListener('keydown', onKey, true); document.removeEventListener('pointerdown', onDown); };
  }, [onClose]);
  const grid = m.grid ? tr(tabKey(dock)) : '';
  return (
    <div className="p6bp-menu" role="menu" ref={ref} data-testid="p6bp-menu" style={{ left: x, top: y }}>
      <button type="button" role="menuitem" data-testid="p6bp-hide" onClick={onHide}>{tr('ws.p6bp.hide')}</button>
      <button type="button" role="menuitem" data-testid="p6bp-customize" onClick={onCustomize}>{tr('ws.p6bp.customize')}</button>
      {m.columns ? <button type="button" role="menuitem" data-testid="p6bp-columns" onClick={onColumns}>{tr('ws.p6bp.columns', { grid })}</button> : null}
    </div>
  );
}
