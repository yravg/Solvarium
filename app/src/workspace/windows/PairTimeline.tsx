import React, { useState } from 'react';
import { pairTimeline, pairLabels as L } from '../logic/pairTimeline.ts';

export interface PairScenario {
  id?: string;
  name: string;
}

export interface PairBar {
  left: number;
  right: number;
  ms?: boolean;
  label: string;
}

export interface PairTimelineRow {
  id: string;
  name: string;
  moved?: boolean;
  bars: Array<PairBar | null | undefined>;
}

export interface PairTimelineProps {
  pair: PairScenario[];
  plans: unknown;
  start: string | number | null | undefined;
}

export default function PairTimeline({ pair, plans, start }: PairTimelineProps) {
  const [only, filter] = useState(false);
  const [query, search] = useState('');
  const [page, move] = useState(0);
  const { data, min, span, ticks } = pairTimeline(pair, plans, start) as {
    data: PairTimelineRow[];
    min: number;
    span: number;
    ticks: string[];
  };
  const rows = data.filter((r) => (!only || r.moved) && `${r.id} ${r.name}`.toLowerCase().includes(query.toLowerCase()));
  const n = 80;
  const at = Math.min(page, Math.max(0, Math.ceil(rows.length / n) - 1));
  const colors = ['var(--accent)', 'var(--text)'];
  return (
    <details data-testid="pair-timeline">
      <summary style={{ cursor: 'pointer' }}>{`${L.title} · ${rows.length} / ${data.length}`}</summary>
      <div className="c4-row" style={{ flexWrap: 'wrap' }}>
        {pair.map((s, i) => <b key={i} style={{ color: colors[i] }}>{(i ? 'B · ' : 'A · ') + s.name}</b>)}
        <label><input type="checkbox" checked={only} onChange={(e) => { filter(e.target.checked); move(0); }} />{L.diff}</label>
        <input placeholder={L.filter} aria-label={L.filter} value={query} onChange={(e) => { search(e.target.value); move(0); }} />
        {rows.length > n && (
          <>
            <button className="c4-btn" disabled={!at} onClick={() => move(at - 1)}>{L.prev}</button>
            {`${at + 1}/${Math.ceil(rows.length / n)}`}
            <button className="c4-btn" disabled={(at + 1) * n >= rows.length} onClick={() => move(at + 1)}>{L.next}</button>
          </>
        )}
      </div>
      <div style={{ maxHeight: 360, overflow: 'auto' }}>
        <table className="c4-tbl" style={{ minWidth: 760, width: '100%' }}>
          <thead style={{ position: 'sticky', top: 0, zIndex: 1, background: 'var(--card)' }}>
            <tr>
              <th>{L.filter}</th>
              <th style={{ minWidth: 480 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>{ticks.map((d, i) => <span key={i}>{d}</span>)}</div>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(at * n, (at + 1) * n).map((r) => (
              <tr key={r.id}>
                <td style={{ maxWidth: 245, whiteSpace: 'normal' }}>{r.id + ' · ' + r.name}</td>
                <td>
                  {r.bars.map((b, i) => (
                    <div key={i} style={{ position: 'relative', height: 15, marginInline: 6, background: 'repeating-linear-gradient(90deg,var(--line) 0 1px, transparent 1px 25%)' }}>
                      {b && (
                        <span
                          role="img"
                          aria-label={pair[i].name + ' · ' + b.label}
                          title={pair[i].name + ' · ' + b.label}
                          data-kind={b.ms ? 'milestone' : 'task'}
                          style={{
                            position: 'absolute',
                            top: 3,
                            left: `${(100 * (b.left - min + (b.ms ? 0.5 : 0))) / span}%`,
                            width: b.ms ? 9 : `${(100 * (b.right - b.left + 1)) / span}%`,
                            minWidth: 2,
                            height: 9,
                            background: colors[i],
                            transform: b.ms ? 'translateX(-50%) rotate(45deg)' : undefined,
                          }}
                        />
                      )}
                    </div>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p>{L.empty}</p>}
      </div>
    </details>
  );
}
