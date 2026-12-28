// Shared bits of the field-book windows F122-F125 (HLV and PLV books, canvas rows 8-9): the book edits kept on the project
// (api.ext of the book's window), the empty state with "Load sample book", a plain table and the three-layer bar.
import React, { useState, useCallback } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { useAppRev, Btn as RawBtn } from './c04kit.jsx';
import { fmt, fmtDay } from '../../analysis/xlg/fieldTime.js';

const Btn = RawBtn as unknown as (props: Record<string, unknown>) => ReactElement | null;

export { fmt, fmtDay };
export const n0 = (v: number | string | null | undefined): string =>
  v == null ? '—' : Number(v).toLocaleString('en-GB', { maximumFractionDigits: 0 });
export const n1 = (v: number | string | null | undefined, dp = 1): string =>
  v == null ? '—' : Number(v).toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });

export interface BookApi {
  ext: <T = Record<string, unknown>>(fid: string) => T | null | undefined;
  setExt: <T = unknown>(fid: string, next: T, label?: string) => unknown;
}

export interface BookEmptyProps {
  t: (key: string, params?: Record<string, unknown>) => string;
  onLoad: () => void;
  testid: string;
  what: string;
}

export interface BookTableCol<R extends Record<string, unknown> = Record<string, unknown>> {
  k: string;
  label: ReactNode;
  f?: (row: R) => ReactNode;
  num?: boolean;
}

export interface BookTableProps<R extends Record<string, unknown> = Record<string, unknown>> {
  cols: BookTableCol<R>[];
  rows: R[];
  testid: string;
  rowKey?: (row: R) => string | number;
  rowClass?: (row: R) => string | undefined;
}

export interface LayerSpan {
  t0: number;
  t1: number;
}

export interface LayersProps {
  x: (moment: number) => number;
  base?: LayerSpan | null;
  actual?: LayerSpan | null;
  forecast?: LayerSpan[] | null;
  cut?: number | null;
  w: number;
  h?: number;
  ticks?: number[];
}

/** the book edits { loaded, ... } on the project; save(next, label) writes them with an undo snapshot */
export function useBook<T = Record<string, unknown>>(api: BookApi, fid: string): [T | null, (next: T, label?: string) => unknown] {
  useAppRev(api);
  const [, setTick] = useState(0);
  const st = (api.ext<T>(fid) || null) as T | null;
  const save = useCallback(
    (next: T, label?: string) => {
      const r = api.setExt(fid, next, label);
      setTick((x) => x + 1);
      return r;
    },
    [api, fid],
  );
  return [st, save];
}

export function Empty({ t, onLoad, testid, what }: BookEmptyProps) {
  return (
    <div className="c4-note" data-testid={testid + '-empty'}>
      <p>{t('ws.fieldbook.empty', { what })}</p>
      <Btn kind="primary" onClick={onLoad} data-testid={testid + '-load'} title={t('ws.fieldbook.load_tip')} data-help={t('ws.fieldbook.load_tip')}>{t('ws.fieldbook.load')}</Btn>
    </div>
  );
}

/** cols [{ k, label, f (row -> cell), num }] */
export function Tbl<R extends Record<string, unknown> = Record<string, unknown>>({ cols, rows, testid, rowKey, rowClass }: BookTableProps<R>) {
  return (
    <table className="c4-tbl" data-testid={testid}>
      <thead><tr>{cols.map((c) => <th key={c.k} style={c.num ? { textAlign: 'right' } : undefined}>{c.label}</th>)}</tr></thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={rowKey ? rowKey(r) : i} className={rowClass ? rowClass(r) : undefined} data-testid={testid + '-row'}>
            {cols.map((c) => <td key={c.k} style={c.num ? { textAlign: 'right' } : undefined}>{c.f ? c.f(r) : (r[c.k] as ReactNode)}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** One row, three layers: baseline thin, actual solid, forecast hatched (a list of parts); x maps a moment to px */
export function Layers({ x, base, actual, forecast, cut, w, h = 14, ticks = [] }: LayersProps) {
  const seg = (s: LayerSpan | null | undefined, y: number, hh: number, p: Record<string, string | number | undefined>) =>
    s ? <rect x={x(s.t0)} y={y} width={Math.max(1, x(s.t1) - x(s.t0))} height={hh} {...p} /> : null;
  return (
    <svg width={w} height={h} aria-hidden="true" style={{ display: 'block' }}>
      <defs><pattern id="fb-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2" height="4" fill="#2F6FB0" fillOpacity="0.6" /></pattern></defs>
      {seg(base, h - 3, 2, { fill: '#7A8594' })}
      {seg(actual, 2, h - 6, { fill: '#2F6FB0' })}
      {(forecast || []).map((s, i) => <React.Fragment key={i}>{seg(s, 2, h - 6, { fill: 'url(#fb-hatch)', stroke: '#2F6FB0', strokeWidth: 0.5 })}</React.Fragment>)}
      {ticks.map((t, i) => <rect key={i} x={x(t) - 1} y={0} width={2} height={h} fill="#C0392B" />)}
      {cut != null ? <line x1={x(cut)} x2={x(cut)} y1={0} y2={h} stroke="var(--bad)" strokeDasharray="2 2" /> : null}
    </svg>
  );
}
