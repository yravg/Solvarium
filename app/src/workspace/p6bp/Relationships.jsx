// Relationships tab: predecessors and successors side by side, each with its own column menu (P6BP-071, P6BP-072).
import React, { useState } from 'react';
import { addStrings } from '../../i18n/index.js';
import pack from '../../i18n/ws/p6bp3.js';
import Links from './Links.jsx';

addStrings(pack);

export default function Relationships({ api }) {
  const t = api.t;
  const prefs = api.prefs('P6BP');
  const saved = prefs.get('rel-split', 50);
  const [pct, setPct] = useState(typeof saved === 'number' ? Math.min(80, Math.max(20, saved)) : 50);
  const move = (n) => {
    const next = Math.min(80, Math.max(20, n));
    setPct(next);
    prefs.set('rel-split', next);
  };
  const drag = (e) => {
    const host = e.currentTarget.parentElement;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    const x = e.clientX;
    const go = (ev) => move((ev.clientX - rect.left) / rect.width * 100);
    const up = () => { window.removeEventListener('pointermove', go); window.removeEventListener('pointerup', up); };
    go(e);
    window.addEventListener('pointermove', go);
    window.addEventListener('pointerup', up);
  };
  return (
    <div data-testid="p6bp-rel" style={{ display: 'flex', minHeight: 180, alignItems: 'stretch' }}>
      <div style={{ width: pct + '%', minWidth: 0 }}>
        <Links api={api} side="pred" gridId="relationships" prefKey="rel-pred" testId="p6bp-rel-pred" />
      </div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t('ws.p6bp3.split')}
        tabIndex={0}
        onPointerDown={drag}
        onKeyDown={e => { if (e.key === 'ArrowLeft') move(pct - 2); if (e.key === 'ArrowRight') move(pct + 2); }}
        style={{ width: 8, cursor: 'col-resize', background: 'var(--line)', flex: 'none' }}
      />
      <div style={{ flex: 1, minWidth: 0 }}>
        <Links api={api} side="succ" gridId="relationships" prefKey="rel-succ" testId="p6bp-rel-succ" />
      </div>
    </div>
  );
}
