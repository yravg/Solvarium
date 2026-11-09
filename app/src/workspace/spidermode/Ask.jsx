// Spider's Yes / No run-time prompts (SM-007), in the look and focus trap of p6bp/Confirm.jsx (that file holds the P6 prompt table and is
// another agent's while P6 Mode M5 runs; fold these rows into it once free). Esc and the backdrop are No; Yes is the default button.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { useDialog } from '../p6bp/dlg.js';
import { ASK } from './keys.js';

export default function Ask({ what, onAnswer }) {
  const ref = useDialog(!!ASK[what], () => onAnswer(false));
  if (!ASK[what]) return null;
  return (
    <div className="p6bp-layer">
      <div className="p6bp-back" onClick={() => onAnswer(false)} />
      <div className="p6bp-dlg" role="dialog" aria-modal="true" aria-labelledby="sp-ask-title" ref={ref} data-testid="sp-ask">
        <h2 id="sp-ask-title">{tr('ws.spmode.p_title')}</h2>
        <p>{tr(ASK[what])}</p>
        <div className="p6bp-actions">
          <button type="button" data-testid="sp-ask-yes" data-default="true" onClick={() => onAnswer(true)}>{tr('ws.spmode.yes')}</button>
          <button type="button" data-testid="sp-ask-no" onClick={() => onAnswer(false)}>{tr('ws.spmode.no')}</button>
        </div>
      </div>
    </div>
  );
}
