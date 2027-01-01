// Toolbar Undo (F31, SP-AA-06): the Undo button and a caret that lists the last 20 steps of the open version, newest first. A row undoes back through
// it (or, for a step that was undone, redoes up to it); "Open Undo table" opens the full list and logbook (F31). The timeline is state/history.js.
import type { CSSProperties, ReactElement } from 'react';
import React, { useEffect, useReducer, useRef, useState } from 'react';
import { tr } from '../i18n/index.js';
import { askFirst, spiderOpt } from '../util/userPrefs.ts';
import { G as RawG } from '../workspace/shell/glyphs.jsx';
import type { UndoMenuRow } from '../workspace/logic/undoHistory.ts';
import { menuRows } from '../workspace/logic/undoHistory.ts';

const G = RawG as (props: { n: string; s?: number; style?: CSSProperties; cls?: string }) => ReactElement | null;
const hhmm = (ms: number): string => { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };

export interface UndoMenuApp {
  histInfo?: () => { canUndo?: boolean; canRedo?: boolean; label?: string; redoLabel?: string };
  histSync?: () => Parameters<typeof menuRows>[0];
  undo: () => void;
  redo: () => void;
  undoTo: (target: number) => void;
  wsOpen?: (id: string) => void;
}

export interface UndoMenuProps {
  app: UndoMenuApp;
  ribbon?: boolean;
  strip?: boolean;
  tid?: string;
}

// `tid` prefixes the test ids (the header and the ribbon keep `hdr-undo`; the top strip passes `wq-undo`); `strip` = the quick strip's ghost button with a label.
export default function UndoMenu({ app, ribbon, strip, tid = 'hdr-undo' }: UndoMenuProps) {
  const [open, setOpen] = useState(false);
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => { const h = setInterval(tick, 400); return () => clearInterval(h); }, []); // the timeline is not React state
  useEffect(() => {
    if (!open) return undefined;
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node | null)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (!app.histInfo || !app.histSync) return null;
  const info = app.histInfo(), rows = open ? menuRows(app.histSync(), 20) : [];
  // UX-012: the same component renders in three regions (top bar, quick strip, ribbon);
  // qualify the accessible names with the region so no two controls on one screen share a name.
  const region = strip ? tr('ws.undo.q_strip') : ribbon ? tr('ws.undo.q_rib') : tr('ws.undo.q_top');
  const undoName = tr('ws.undo.undo') + ' ' + region;
  const menuName = tr('ws.undo.menu_title') + ' ' + region;
  const go = (r: UndoMenuRow) => { app.undoTo(r.target); setOpen(false); };
  return (
    <div className={'split' + (ribbon ? ' rb-undo' : '') + (strip ? ' sv-split' : '')} style={{ position: 'relative' }} ref={box}>
      <button type="button" className={ribbon ? 'cmd rb-cmd' : strip ? 'btn ghost' : 'btn'} disabled={!info.canUndo} onClick={() => { if (!spiderOpt('askUndo', false)) app.undo(); else askFirst('askUndo', false, tr('ws.e4.ask_undo'), { title: tr('ws.dlg.undo_title'), confirmLabel: tr('ws.dlg.undo_confirm'), tone: 'primary', testid: 'history-undo' }).then((yes) => { if (yes) app.undo(); }); }} data-testid={tid} aria-label={undoName} title={undoName + ' (Ctrl+Z)' + (info.label ? ': ' + info.label : '')}>{ribbon ? <G n="undo" s={18} /> : strip ? <G n="undo" s={14} /> : null}<span className={strip ? 'lbl' : undefined}>{tr('ws.undo.undo')}</span></button>
      <button type="button" className={(ribbon ? 'rb-caret' : strip ? 'btn ghost' : 'btn caret') + (open ? ' on' : '')} onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open ? 'true' : 'false'} aria-label={menuName} title={menuName} data-testid={tid + '-caret'} style={strip ? undefined : { borderLeft: '1px solid var(--ink-line-2)' }}>{ribbon ? <G n="chevd" s={10} /> : strip ? <G n="chevd" s={11} /> : '▾'}</button>
      {open ? (
        <div className="export-menu left" role="menu" data-testid={tid + '-menu'} style={{ width: 300 }}>
          <div className="menu-hd">{tr('ws.undo.menu_title')}</div>
          <button type="button" role="menuitem" className="export-item" disabled={!info.canRedo} onClick={() => { app.redo(); setOpen(false); }} data-testid={tid + '-redo'}>{tr('ws.undo.redo')}{info.redoLabel ? ': ' + info.redoLabel : ''}</button>
          {rows.length ? rows.map(r => (
            <button key={r.id} type="button" role="menuitem" className="export-item" onClick={() => go(r)} data-testid={tid + '-row-' + (r.index + 1)} style={r.applied ? undefined : { opacity: 0.55 }}>
              <span>{r.label}</span><span style={{ float: 'right', fontFamily: 'var(--font-mono)', fontSize: 10 }}>{r.applied ? tr('ws.undo.menu_back', { n: r.steps }) : tr('ws.undo.menu_redo', { n: r.steps })} · {hhmm(r.at)}</span>
            </button>
          )) : <div className="menu-hd" style={{ opacity: 0.7 }} data-testid={tid + '-empty'}>{tr('ws.undo.menu_empty')}</div>}
          <button type="button" role="menuitem" className="export-item" onClick={() => { setOpen(false); if (app.wsOpen) app.wsOpen('F31'); }} data-testid={tid + '-table'}>{tr('ws.undo.menu_table')}</button>
        </div>
      ) : null}
    </div>
  );
}
