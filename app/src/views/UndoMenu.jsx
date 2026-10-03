// Toolbar Undo (F31, SP-AA-06): the Undo button and a caret that lists the last 20 steps of the open version, newest first. A row undoes back through
// it (or, for a step that was undone, redoes up to it); "Open Undo table" opens the full list and logbook (F31). The timeline is state/history.js.
import React from 'react';
import { tr } from '../i18n/index.js';
import { menuRows } from '../workspace/logic/undoHistory.js';

const hhmm = (ms) => { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };

export default function UndoMenu({ app, ribbon }) {
  const [open, setOpen] = React.useState(false);
  const [, tick] = React.useReducer(n => n + 1, 0);
  const box = React.useRef(null);
  React.useEffect(() => { const h = setInterval(tick, 400); return () => clearInterval(h); }, []); // the timeline is not React state
  React.useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (!app.histInfo || !app.histSync) return null;
  const info = app.histInfo(), rows = open ? menuRows(app.histSync(), 20) : [];
  const go = (r) => { app.undoTo(r.target); setOpen(false); };
  return (
    <div className={'split' + (ribbon ? ' rb-undo' : '')} style={{ position: 'relative' }} ref={box}>
      <button type="button" className={ribbon ? 'cmd rb-cmd' : 'btn'} disabled={!info.canUndo} onClick={() => app.undo()} data-testid="hdr-undo" title={tr('ws.undo.menu_undo_tip') + (info.label ? ': ' + info.label : '')}>{ribbon ? <svg width="20" height="20" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 3L2 6l3 3M2 6h7a4 4 0 010 8H6" /></svg> : null}<span>{tr('ws.undo.undo')}</span></button>
      <button type="button" className={(ribbon ? 'rb-caret' : 'btn caret') + (open ? ' on' : '')} onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open ? 'true' : 'false'} aria-label={tr('ws.undo.menu_title')} title={tr('ws.undo.menu_title')} data-testid="hdr-undo-caret" style={{ borderLeft: '1px solid var(--ink-line-2)' }}>{'▾'}</button>
      {open ? (
        <div className="export-menu left" role="menu" data-testid="hdr-undo-menu" style={{ width: 300 }}>
          <div className="menu-hd">{tr('ws.undo.menu_title')}</div>
          {rows.length ? rows.map(r => (
            <button key={r.id} type="button" role="menuitem" className="export-item" onClick={() => go(r)} data-testid={'hdr-undo-row-' + (r.index + 1)} style={r.applied ? undefined : { opacity: 0.55 }}>
              <span>{r.label}</span><span style={{ float: 'right', fontFamily: 'var(--font-mono)', fontSize: 10 }}>{r.applied ? tr('ws.undo.menu_back', { n: r.steps }) : tr('ws.undo.menu_redo', { n: r.steps })} · {hhmm(r.at)}</span>
            </button>
          )) : <div className="menu-hd" style={{ opacity: 0.7 }} data-testid="hdr-undo-empty">{tr('ws.undo.menu_empty')}</div>}
          <button type="button" role="menuitem" className="export-item" onClick={() => { setOpen(false); if (app.wsOpen) app.wsOpen('F31'); }} data-testid="hdr-undo-table">{tr('ws.undo.menu_table')}</button>
        </div>
      ) : null}
    </div>
  );
}
