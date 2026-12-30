// Draggable inner splitter. The ratio is kept per user on the panels store.
import React, { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { tr, addStrings } from '../../i18n/index.ts';
import pack from '../../i18n/ws/p6bpfix2.json' with { type: 'json' };
import { getPanels } from '../logic/panels.js';
import { SPLIT_HI, SPLIT_LO, dragSplit, readSplit, stepSplit, writeSplit } from './split.ts';
import type { SplitId } from './split.ts';

addStrings(pack);

export interface PaneSplitProps {
  id: SplitId | string;
  testId?: string;
  rootTestId?: string;
  left: ReactNode;
  right: ReactNode;
  minHeight?: number;
  className?: string;
  style?: CSSProperties;
}

export default function PaneSplit({ id, testId, rootTestId, left, right, minHeight, className, style }: PaneSplitProps) {
  const P = getPanels();
  const [pct, setPct] = useState(() => readSplit(P, id));
  const move = (n: number) => setPct(writeSplit(P, id, n));
  const drag = (e: React.SyntheticEvent<HTMLDivElement> & { button?: number; clientX: number }) => {
    if (e.button != null && e.button !== 0) return;
    const host = e.currentTarget.parentElement;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    const go = (ev: { clientX: number }) => { const n = dragSplit(ev.clientX, rect.left, rect.width); if (n != null) move(n); };
    const up = () => { window.removeEventListener('pointermove', go); window.removeEventListener('pointerup', up); };
    go(e);
    window.addEventListener('pointermove', go);
    window.addEventListener('pointerup', up);
  };
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const n = stepSplit(pct, e.key);
    if (n == null) return;
    e.preventDefault();
    move(n);
  };
  return (
    <div className={className} data-testid={rootTestId} style={{ display: 'flex', flex: 1, minWidth: 0, minHeight: minHeight || 0, alignItems: 'stretch', ...style }}>
      <div className="p6bp-split-pane" style={{ width: pct + '%' }}>{left}</div>
      <div
        className="p6bp-split"
        role="separator"
        aria-orientation="vertical"
        aria-valuemin={SPLIT_LO}
        aria-valuemax={SPLIT_HI}
        aria-valuenow={pct}
        aria-label={tr('ws.p6bpfix2.split')}
        tabIndex={0}
        data-testid={testId}
        onPointerDown={drag}
        onKeyDown={onKey}
      />
      <div className="p6bp-split-pane" style={{ flex: 1, minWidth: 0 }}>{right}</div>
    </div>
  );
}
