// Split bars of a TIA impact (T-34-03, TIA-004): each row has the unimpacted bar (upper, outline) over the impacted bar (lower).
// One drawing for the TIA editor and the agent's fragnet answer. o = tia.js overlayRows(); ev = the event's day index, or null.
import React from 'react';
import type { ReactElement } from 'react';
import { sgn } from '../../../analysis/forensics/rev.js';

export interface OverlaySpan {
  s: number;
  f: number;
}

export interface OverlayRow {
  id: string;
  name?: string;
  before?: OverlaySpan | null;
  after: OverlaySpan;
  fragnet?: boolean;
  days?: number | null;
}

export interface OverlayData {
  t0: number;
  t1: number;
  rows: OverlayRow[];
  more?: number;
}

export interface OverlayBarsProps {
  o: OverlayData;
  ev?: number | null;
  evText?: string;
  label?: string;
  W?: number;
}

export default function OverlayBars({ o, ev = null, evText = '', label = '', W = 560 }: OverlayBarsProps): ReactElement {
  const LBL = 150, ROW = 22, span = Math.max(1, o.t1 - o.t0), x = (t: number): number => LBL + ((t - o.t0) / span) * (W - LBL - 8);
  const H = o.rows.length * ROW + 22;
  return (
    <div style={{ overflowX: 'auto' }}>
      <svg width={W} height={H} role="img" aria-label={label} style={{ display: 'block', fontFamily: 'var(--font-mono)' }}>
        {ev != null && ev >= o.t0 && ev <= o.t1 ? <g><line x1={x(ev)} y1={0} x2={x(ev)} y2={H} stroke="var(--bad)" strokeDasharray="3 3" /><text x={x(ev) + 3} y={H - 4} fontSize="9" fill="var(--bad)">{evText}</text></g> : null}
        {o.rows.map((r, i) => {
          const y = 4 + i * ROW, w = (s: OverlaySpan): number => Math.max(3, x(s.f) - x(s.s));
          return (
            <g key={r.id} data-row={r.id}>
              <text x={4} y={y + 13} fontSize="9.5" fill="var(--text-2)">{r.id} {r.name && r.name.length > 14 ? r.name.slice(0, 13) + '…' : r.name}</text>
              {r.before ? <rect x={x(r.before.s)} y={y + 2} width={w(r.before)} height={7} rx="2" fill="none" stroke="var(--dim)" data-bar="before" /> : null}
              <rect x={x(r.after.s)} y={y + 10} width={w(r.after)} height={7} rx="2" fill={r.fragnet ? '#E0A43A' : 'var(--bad)'} data-bar="after" />
              {r.days ? <text x={x(r.after.f) + 4} y={y + 17} fontSize="9" fill="var(--bad)">{sgn(r.days)} d</text> : null}
            </g>);
        })}
      </svg>
    </div>);
}
