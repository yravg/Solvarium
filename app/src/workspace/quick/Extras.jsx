// Small always-mounted pieces of the quick-access layer that render only when they have something to say: the focus-mode pill.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { getQuick } from '../logic/quick.js';

export default function Extras() {
  const qs = getQuick().get();
  return (
    <>
      {qs.focusMode ? (
        <div className="wq-focus-pill" role="status" data-testid="wq-focus-pill">
          <span>{tr('ws.ps.focus_on')}</span>
          <button type="button" className="btn sm" data-testid="wq-focus-exit" onClick={() => getQuick().focus(false)}>{tr('ws.ps.focus_exit')} <kbd>Esc</kbd></button>
        </div>
      ) : null}
    </>
  );
}
