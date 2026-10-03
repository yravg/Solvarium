// The unsaved-changes prompt (F02 SP-04-10): Save / Discard / Cancel, naming the open views. Raised by app.wsGuard (state/wsWindows.js).
import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../../i18n/index.js';

export default function UnsavedPrompt({ app }) {
  const u = app.state.wsUnsaved, first = useRef(null);
  useEffect(() => {
    if (!u) return undefined;
    if (first.current && !first.current.disabled) first.current.focus();
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); app.wsUnsavedChoice('cancel'); } };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [!!u]);
  if (!u) return null;
  const project = u.code ? u.code + (u.version ? ' [' + u.version + ']' : '') : u.name || tr('ws.un.this_project');
  const choose = (c) => app.wsUnsavedChoice(c);
  return createPortal(
    <div className="ws-modal-scrim" data-testid="ws-unsaved">
      <div className="ws-modal" role="alertdialog" aria-modal="true" aria-labelledby="ws-un-title" aria-describedby="ws-un-body">
        <h3 id="ws-un-title">{tr('ws.un.title', { project })}</h3>
        <p id="ws-un-body" data-testid="ws-unsaved-body">{tr('ws.un.body', { project, n: u.views.length, views: u.views.join(', ') })}</p>
        {u.accepts ? <p className="note" data-testid="ws-unsaved-accepts">{tr('ws.un.accepts', { n: u.accepts })}</p> : null}
        {!u.canSave ? <p className="note" data-testid="ws-unsaved-nosave">{tr('ws.un.cant_save')}</p> : null}
        <div className="acts">
          <button type="button" ref={first} className="btn primary" disabled={!u.canSave} title={u.canSave ? undefined : tr('ws.un.cant_save')} data-testid="ws-unsaved-save" onClick={() => choose('save')}>{tr('ws.un.save')}</button>
          <button type="button" className="btn" data-testid="ws-unsaved-discard" onClick={() => choose('discard')}>{tr('ws.un.discard')}</button>
          <button type="button" className="btn ghost" data-testid="ws-unsaved-cancel" onClick={() => choose('cancel')}>{tr('ws.un.cancel')}</button>
        </div>
        <div className="note">{tr('ws.un.note')}</div>
      </div>
    </div>,
    document.body,
  );
}
