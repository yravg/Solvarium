// One confirm dialog for the P6 prompts. Esc and the backdrop are No. The default button takes focus.
import React, { useState } from 'react';
import { tr, addStrings } from '../../i18n/index.ts';
import pack from '../../i18n/ws/p6bp13a.json' with { type: 'json' };
import { useDialog } from './dlg.ts';
import { promptOf } from './prompts.ts';

addStrings(pack);

export interface ConfirmProps {
  action: string;
  onAnswer: (yes: boolean, skip: boolean) => void;
}

export default function Confirm({ action, onAnswer }: ConfirmProps) {
  const spec = promptOf(action);
  const [skip, setSkip] = useState(false);
  const send = (yes: boolean) => onAnswer(!!yes, !!(spec && spec.again && skip));
  const ref = useDialog(!!spec, () => send(false));
  if (!spec) return null;
  return (
    <div className="p6bp-layer">
      <div className="p6bp-back" onClick={() => send(false)} />
      <div className="p6bp-dlg" role="dialog" aria-modal="true" aria-labelledby="p6bp-confirm-title" ref={ref} data-testid="p6bp-confirm">
        <h2 id="p6bp-confirm-title">{tr('ws.p6bp13a.confirm')}</h2>
        <p>{spec.info ? <span aria-label={tr('ws.p6bp13a.info')}>i </span> : null}{tr(spec.key)}</p>
        {spec.again ? (
          <label>
            <input type="checkbox" data-testid="p6bp-confirm-skip" checked={skip} onChange={(e) => setSkip(e.target.checked)} />
            {tr('ws.p6bp13a.again')}
          </label>
        ) : null}
        <div className="p6bp-actions">
          <button type="button" data-testid="p6bp-confirm-yes" data-default={spec.def === 'yes' ? 'true' : undefined} onClick={() => send(true)}>{tr('ws.p6bp13a.yes')}</button>
          <button type="button" data-testid="p6bp-confirm-no" data-default={spec.def === 'no' ? 'true' : undefined} onClick={() => send(false)}>{tr('ws.p6bp13a.no')}</button>
        </div>
      </div>
    </div>
  );
}
