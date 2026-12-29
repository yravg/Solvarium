// Right-click / Shift+F10 on the Activity Details panel.
import React, { useEffect, useRef } from 'react';
import { tr } from '../../i18n/index.ts';
import { menuFor, tabKey } from './tabs.ts';

export interface P6BpMenuProps {
  dock: string;
  x: number;
  y: number;
  onClose: () => void;
  onHide: () => void;
  onCustomize: () => void;
  onColumns: () => void;
}

export default function Menu({ dock, x, y, onClose, onHide, onCustomize, onColumns }: P6BpMenuProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const m = menuFor(dock);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } };
    const onDown = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node | null)) onClose(); };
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
