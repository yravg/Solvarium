// Two-segment switch in the dock header: Activity Details and the old Bottom panel.
import React from 'react';
import { tr } from '../../i18n/index.js';

const ITEMS = [['p6', 'ws.p6bp.panel'], ['classic', 'ws.bp.title']];

export default function PanelSwitch({ panel, onPick }) {
  const onKey = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const i = Math.max(0, ITEMS.findIndex(([id]) => id === panel));
    onPick(ITEMS[(i + (e.key === 'ArrowRight' ? 1 : ITEMS.length - 1)) % ITEMS.length][0]);
  };
  return (
    <div className="ws-bp-switch" role="tablist" data-testid="bp-panel-switch" aria-label={tr('ws.p6bp.panel')} onKeyDown={onKey}>
      {ITEMS.map(([id, key]) => (
        <button type="button" key={id} role="tab" aria-selected={panel === id ? 'true' : 'false'} data-testid={'bp-panel-' + id} onClick={() => onPick(id)}>{tr(key)}</button>
      ))}
    </div>
  );
}
