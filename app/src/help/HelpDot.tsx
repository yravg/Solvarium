import React from 'react';
import { tr } from '../i18n/index.ts';
import { openHelp } from './open.js';

// "?" next to a control: opens the help centre at `to` ('guide#section'). `dark` on ink panels.
export interface HelpDotProps {
  to: string;
  dark?: boolean;
}

export default function HelpDot({ to, dark }: HelpDotProps) {
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); (openHelp as (a: string, b?: string | null) => void)('help', to); }} title={tr('help.open_guide')} aria-label={tr('help.open_guide')} data-testid={'help-dot-' + to.split('#')[0]}
      style={{ width: 17, height: 17, flex: 'none', borderRadius: '50%', border: '1px solid ' + (dark ? '#4A6B60' : '#C9BFAA'), background: 'transparent', color: dark ? 'var(--ink-muted)' : 'var(--muted)', font: "600 10px 'IBM Plex Mono',monospace", lineHeight: '15px', padding: 0, cursor: 'pointer' }}>?</button>
  );
}
