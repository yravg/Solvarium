import React, { useEffect } from 'react'; // Simple | Full switch: beside the Mode button in Full, in the same place in Simple; Ctrl+Shift+M flips it
import { tr, addStrings } from '../../i18n/index.ts';
import simpleStrings from '../../i18n/ws/simple.json' with { type: 'json' };
import { isModeKey } from '../logic/simpleMode.ts';

addStrings(simpleStrings);

export interface SimpleSwitchApp {
  simpleToggle?: () => void;
  simpleSet?: (on: boolean) => void;
  simpleOn?: () => boolean;
}

export interface SimpleSwitchProps {
  app?: SimpleSwitchApp | null;
}

let current: SimpleSwitchApp | null | undefined = null;
let mounted = 0;
const onKey = (e: KeyboardEvent): void => {
  if (current && current.simpleToggle && isModeKey(e) && !e.repeat) {
    e.preventDefault();
    current.simpleToggle();
  }
};

export function useSimpleKey(app?: SimpleSwitchApp | null): void {
  current = app;
  useEffect(() => {
    current = app;
    if (mounted++ === 0 && typeof window !== 'undefined') window.addEventListener('keydown', onKey, true);
    return () => {
      if (--mounted === 0 && typeof window !== 'undefined') window.removeEventListener('keydown', onKey, true);
    };
  }, [app]);
}

export default function SimpleSwitch({ app }: SimpleSwitchProps): React.ReactElement | null {
  useSimpleKey(app);
  if (!app || !app.simpleSet || !app.simpleOn) return null;
  const on = app.simpleOn();
  return (
    <div className="seg simple-switch" role="radiogroup" aria-label={tr('ws.simple.switch')} title={tr('ws.simple.switch_tip')} data-testid="simple-switch">
      <button type="button" role="radio" aria-checked={on} className={'pill' + (on ? ' on' : '')} data-testid="simple-switch-simple" aria-label={tr('ws.simple.simple') + ' ' + tr('ws.simple.q_mode')} title={tr('ws.ph.fric_simple_tip')} onClick={() => app.simpleSet?.(true)}>{tr('ws.simple.simple')}</button>
      <button type="button" role="radio" aria-checked={!on} className={'pill' + (!on ? ' on' : '')} data-testid="simple-switch-full" aria-label={tr('ws.simple.full') + ' ' + tr('ws.simple.q_mode')} title={tr('ws.ph.fric_full_tip')} onClick={() => app.simpleSet?.(false)}>{tr('ws.simple.full')}</button>
    </div>
  );
}
