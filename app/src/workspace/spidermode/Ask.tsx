// Spider's Yes / No run-time prompts (SM-007).
import React from 'react';
import { tr } from '../../i18n/index.ts';
import { useDialog } from '../p6bp/dlg.ts';
import { ASK } from './keys.js';

export interface SpiderAskProps {
  what: string;
  onAnswer: (yes: boolean) => void;
}

export default function Ask({ what, onAnswer }: SpiderAskProps) {
  const promptKey = (ASK as Record<string, string | undefined>)[what];
  const ref = useDialog(!!promptKey, () => onAnswer(false));
  if (!promptKey) return null;
  return (
    <div className="p6bp-layer">
      <div className="p6bp-back" onClick={() => onAnswer(false)} />
      <div className="p6bp-dlg" role="dialog" aria-modal="true" aria-labelledby="sp-ask-title" ref={ref} data-testid="sp-ask">
        <h2 id="sp-ask-title">{tr('ws.spmode.p_title')}</h2>
        <p>{tr(promptKey)}</p>
        <div className="p6bp-actions">
          <button type="button" data-testid="sp-ask-yes" data-default="true" onClick={() => onAnswer(true)}>{tr('ws.spmode.yes')}</button>
          <button type="button" data-testid="sp-ask-no" onClick={() => onAnswer(false)}>{tr('ws.spmode.no')}</button>
        </div>
      </div>
    </div>
  );
}
