// COM-004: "Ask the community" from the calc log (F10), a window's error boundary, the DCMA result, the Spider parity card and an extension
// that stopped. It opens the composer F176 with { ask: { from, info } }; community/ask.js turns that into the channel, type, title, body and
// pack, and the composer adds the calc stamp. Nothing is sent until the reader presses Post. Main bundle: tiny, the composer itself is lazy.
import React from 'react';
import { tr } from '../i18n/index.ts';
import { openFeature } from '../workspace/open.js';

export interface AskButtonProps {
  from: string;
  info?: Record<string, unknown>;
  className?: string;
}

export default function AskButton({ from, info, className = 'btn sm ghost' }: AskButtonProps) {
  return (
    <button type="button" className={className} title={tr('ws.com.ask_tip')} onClick={() => openFeature('F176', { ask: { from, info: info || {} } })} data-testid={'ask-' + from}>
      {tr('ws.com.ask')}
    </button>
  );
}
