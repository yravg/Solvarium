// The shortcut overlay (U12 SP-UX-12-01): press ? to see every bound shortcut in four columns by area (Navigate, Edit, Calculate,
// Windows), searchable, generated from the command registry (never typed by hand). Esc closes; "Open the full sheet" opens F28.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { overlayColumns, AREAS } from '../logic/commands.js';

export default function ShortcutOverlay({ cmds, keymap, platform, app, onClose }) {
  const [q, setQ] = useState('');
  const inp = useRef(null);
  useEffect(() => { if (inp.current) inp.current.focus(); }, []);
  const cols = useMemo(() => overlayColumns(cmds, keymap, platform), [cmds, keymap, platform]);
  const t = q.trim().toLowerCase();
  const match = (r) => !t || r.label.toLowerCase().includes(t) || r.keys.some(k => k.toLowerCase().includes(t));
  const total = AREAS.reduce((n, a) => n + cols[a].filter(match).length, 0);
  return (
    <div className="wq-scrim" data-testid="wq-overlay-scrim" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="wq-sov" role="dialog" aria-modal="true" aria-label={tr('ws.dc.overlay_title')} data-testid="wq-overlay" onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } }}>
        <div className="wq-sov-top">
          <b>{tr('ws.dc.overlay_title')}</b>
          <input ref={inp} value={q} onChange={e => setQ(e.target.value)} placeholder={tr('ws.dc.overlay_search')} aria-label={tr('ws.dc.overlay_search')} data-testid="wq-overlay-search" />
          <span className="n" data-testid="wq-overlay-count">{tr('ws.dc.overlay_n', { n: total })}</span>
          <button type="button" className="btn sm" data-testid="wq-overlay-sheet" onClick={() => { onClose(); app.wsOpen('F28'); }}>{tr('ws.dc.overlay_sheet')}</button>
          <kbd>Esc</kbd>
        </div>
        <div className="wq-sov-cols">
          {AREAS.map(a => {
            const rows = cols[a].filter(match);
            return (
              <section key={a} data-testid={'wq-overlay-col-' + a}>
                <h4>{tr('ws.dc.area_' + a)}</h4>
                {rows.length === 0 ? <div className="e">{tr('ws.dc.overlay_none')}</div> : null}
                {rows.map(r => (
                  <div className="r" key={r.id} data-testid={'wq-overlay-row-' + r.id}><span>{r.label}</span><span className="k">{r.keys.map(k => <kbd key={k}>{k}</kbd>)}</span></div>
                ))}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
