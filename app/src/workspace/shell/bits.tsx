// Small shared pieces of the shell panels: date stamp, #mention chips, the resource histogram.
import React, { useMemo } from 'react';
import { tr } from '../../i18n/index.ts';
import * as I from '../logic/inspector.ts';
import * as H from '../logic/histogram.ts';

export interface ChipsProps {
  text: string;
  project: unknown;
  onPick: (id: string) => void;
  people?: unknown;
}

export interface HistogramProps {
  series: number[];
  cap: number;
  avail?: number[] | null;
  color?: string;
  mark?: Set<number> | null;
  cursor?: number | null;
  width?: number;
  height?: number;
  testid?: string;
}

const pad = (n: number): string => String(n).padStart(2, '0');
export const stamp = (ms: number | string | Date): string => {
  const d = new Date(ms);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
};

export function Chips({ text, project, onPick, people }: ChipsProps) {
  return (
    <>
      {(I.mentions(text, project, people as any) as Array<{ t: string; v: string; known?: boolean; id?: string }>).map((m, i) => (
        m.t === 'text' ? <span key={i}>{m.v}</span>
          : m.t === 'person' ? <span key={i} className={'mention person' + (m.known ? '' : ' off')} data-testid="mention-person">@{m.v}</span>
          : m.id ? <button type="button" key={i} className="mention" onClick={() => onPick(m.id!)}>#{m.v}</button>
          : <span key={i} className="mention off">#{m.v}</span>
      ))}
    </>
  );
}

export function Histogram({ series, cap, avail = null, color, mark, cursor = null, width = 280, height = 96, testid }: HistogramProps) {
  const g = useMemo(() => (H.histogramGeometry as any)(series, cap, width, height, 2, avail), [series, cap, avail, width, height]) as {
    bars: Array<{ t: number; x: number; y: number; w: number; h: number; u: number; over: boolean }>;
    steps: Array<{ x: number; y: number }>;
    capY: number;
  };
  return (
    <svg className="ws-hist" viewBox={'0 0 ' + width + ' ' + height} width="100%" height={height} role="img" data-testid={testid} aria-label={tr('ws.insp.hist_aria', { cap })}>
      {g.bars.map((b) => <rect key={b.t} x={b.x} y={b.y} width={b.w} height={b.h} fill={b.over ? 'var(--bad)' : color || 'var(--ink)'} opacity={mark && !mark.has(b.t) ? 0.35 : 1}><title>{'day ' + b.t + ': ' + b.u}</title></rect>)}
      {cursor != null && g.bars[cursor] ? <rect x={g.bars[cursor].x - 0.5} y={0} width={Math.max(2, g.bars[cursor].w + 1)} height={height} fill="var(--bad)" opacity=".22" data-testid="hist-cursor" /> : null}
      {g.steps.length ? <polyline points={g.steps.map((p) => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' ')} fill="none" stroke="var(--ink)" strokeDasharray="4 3" strokeWidth="1.2" data-testid="hist-avail" /> : <line x1="0" x2={width} y1={g.capY} y2={g.capY} stroke="var(--ink)" strokeDasharray="4 3" strokeWidth="1.2" />}
      <text x={width - 2} y={Math.max(9, g.capY - 3)} textAnchor="end" fontSize="9" fill="var(--ink)">{tr('ws.insp.limit', { cap })}</text>
    </svg>
  );
}
