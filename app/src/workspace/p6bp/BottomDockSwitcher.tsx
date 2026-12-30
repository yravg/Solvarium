import React from 'react';
import { tr, addStrings } from '../../i18n/index.ts';
import w3b from '../../i18n/ws/p6Wave3b.json' with { type: 'json' };
import '../windows/p6Wave3b.css';

addStrings(w3b);

export type BottomDockModeId = 'details' | 'table' | 'gantt' | 'trace' | 'profile' | 'sheet';

export interface BottomDockSwitcherProps {
  mode: string;
  onPick: (mode: BottomDockModeId) => void;
  onSplit?: () => void;
}

const MODES: Array<{ id: BottomDockModeId; key: string; feature: string }> = [
  { id: 'details', key: 'ws.w3b.dock_details', feature: 'PXO51' },
  { id: 'table', key: 'ws.w3b.dock_table', feature: 'SLV28' },
  { id: 'gantt', key: 'ws.w3b.dock_gantt', feature: 'SLV28' },
  { id: 'trace', key: 'ws.w3b.dock_trace', feature: 'PXO53' },
  { id: 'profile', key: 'ws.w3b.dock_profile', feature: 'PXO35' },
  { id: 'sheet', key: 'ws.w3b.dock_sheet', feature: 'PXO36' },
];

export default function BottomDockSwitcher({ mode, onPick, onSplit }: BottomDockSwitcherProps) {
  return (
    <div className="p6w3-dock-sw" data-testid="p6bp-dock-switcher" data-feature="PXO51" role="group" aria-label={tr('ws.w3b.dock_aria')}>
      {MODES.map((m) => (
        <button
          key={m.id}
          type="button"
          className={'btn sm' + (mode === m.id ? ' on' : '')}
          aria-pressed={mode === m.id ? 'true' : 'false'}
          data-testid={'p6bp-mode-' + m.id}
          data-feature={m.feature}
          onClick={() => onPick(m.id)}
        >
          {tr(m.key)}
        </button>
      ))}
      {onSplit ? (
        <button type="button" className="btn sm ghost" data-testid="p6bp-split-view" data-feature="PXO52" onClick={onSplit}>
          {tr('ws.w3b.dock_split')}
        </button>
      ) : null}
    </div>
  );
}
