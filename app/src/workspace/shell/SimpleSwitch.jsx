import React, { useEffect } from 'react'; // Simple | Full switch: beside the Mode button in Full, in the same place in Simple; Ctrl+Shift+M flips it
import { tr, addStrings } from '../../i18n/index.js';
import simpleStrings from '../../i18n/ws/simple.js';
import { isModeKey } from '../logic/simpleMode.js';

addStrings(simpleStrings);

let current = null, mounted = 0;
const onKey = (e) => { if (current && current.simpleToggle && isModeKey(e) && !e.repeat) { e.preventDefault(); current.simpleToggle(); } };

export default function SimpleSwitch({ app }) {
  current = app;
  useEffect(() => {
    current = app;
    if (mounted++ === 0 && typeof window !== 'undefined') window.addEventListener('keydown', onKey, true);
    return () => { if (--mounted === 0 && typeof window !== 'undefined') window.removeEventListener('keydown', onKey, true); };
  }, [app]);
  if (!app || !app.simpleSet) return null;
  const on = app.simpleOn();
  return (
    <div className="seg simple-switch" role="radiogroup" aria-label={tr('ws.simple.switch')} title={tr('ws.simple.switch_tip')} data-testid="simple-switch">
      <button type="button" role="radio" aria-checked={on} className={'pill' + (on ? ' on' : '')} data-testid="simple-switch-simple" onClick={() => app.simpleSet(true)}>{tr('ws.simple.simple')}</button>
      <button type="button" role="radio" aria-checked={!on} className={'pill' + (!on ? ' on' : '')} data-testid="simple-switch-full" onClick={() => app.simpleSet(false)}>{tr('ws.simple.full')}</button>
    </div>
  );
}
