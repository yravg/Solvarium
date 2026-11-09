// The P6 "Collapse to" dialog (View > Collapse To..., the P6 Display toolbar): the levels of the open structure, OK / Cancel.
// The look and keys of the shared P6 Confirm (p6bp-dlg, useDialog): OK takes focus, Enter in the list is OK, Esc and the backdrop are Cancel.
// Mounted on its own root so it works from the ribbon as well as from the P6 menu bar.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { tr } from '../../i18n/index.js';
import { useDialog } from '../p6bp/dlg.js';

function CollapseToDialog({ levels, def, onAnswer }) {
  const [pick, setPick] = useState(levels.includes(def) ? def : levels[levels.length - 1]);
  const ref = useDialog(true, () => onAnswer(null));
  return (
    <div className="p6bp-layer">
      <div className="p6bp-back" onClick={() => onAnswer(null)} />
      <div className="p6bp-dlg" role="dialog" aria-modal="true" aria-labelledby="p6-ct-title" ref={ref} data-testid="p6-collapse-to" style={{ width: 'min(320px, 92vw)' }}>
        <h2 id="p6-ct-title">{tr('ws.p6mode.ct_title')}</h2>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {tr('ws.p6mode.ct_level')}
          <select value={pick} data-testid="p6-collapse-to-level" onChange={(e) => setPick(Number(e.target.value))}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onAnswer(pick); } }}>
            {levels.map(n => <option key={n} value={n}>{tr('ws.p6mode.ct_level_n', { n })}</option>)}
          </select>
        </label>
        <div className="p6bp-actions">
          <button type="button" data-testid="p6-collapse-to-ok" data-default="true" onClick={() => onAnswer(pick)}>{tr('ws.p6mode.ok')}</button>
          <button type="button" data-testid="p6-collapse-to-cancel" onClick={() => onAnswer(null)}>{tr('ws.p6mode.cancel')}</button>
        </div>
      </div>
    </div>
  );
}

/** Show the dialog; `then(level)` runs on OK only. */
export function showCollapseTo({ levels, def }, then) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const answer = (n) => { setTimeout(() => { root.unmount(); host.remove(); }, 0); if (n != null) then(n); }; // unmount after the click that answered
  root.render(<CollapseToDialog levels={levels} def={def} onAnswer={answer} />);
}
