// Shared bits of the vessel profile windows F140-F143 (XLG-207..230): tabs, KPI row, a basis chip and the table / chart pieces of the field and
// risk kits. Strings ws.xlgrates.*.
import React, { isValidElement } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import { addStrings } from '../../i18n/index.js';
import xlgrates from '../../i18n/ws/xlgrates.json' with { type: 'json' };
export { Err, Note } from './fieldkit.tsx';
export { Btn, Kpi, Sec, HBars, Lines, useAppRev, Num, Txt, Sel } from './c09kit.tsx';
addStrings(xlgrates);

/** the time bases the cores use (rate basis field) */
export const BASIS: Record<string, string> = { cal: 'calendar day', prod: 'production h', direct: 'direct h' };

export const muted: CSSProperties = { fontSize: 11, color: 'var(--muted)' };
const cell = (v: unknown): ReactNode => (v == null || v === '' ? '-' : isValidElement(v) ? v : String(v));

export interface F140TableProps<Row extends Record<string, unknown> = Record<string, unknown>> {
  cols: Array<[string, string]>;
  rows: Row[];
  testid: string;
  empty?: string;
  caption?: string;
  onRow?: (row: Row, index: number) => void;
  sel?: number;
  hot?: (row: Row, key: string) => string | null | undefined;
}

/** cols: [[key, label]]; rows: objects whose values are text, numbers or elements. Empty rows show `empty`. */
export function Table<Row extends Record<string, unknown> = Record<string, unknown>>({ cols, rows, testid, empty, caption, onRow, sel, hot }: F140TableProps<Row>) {
  if (!rows.length) return <div style={muted} data-testid={testid + '-empty'}>{empty}</div>;
  return (
    <table data-testid={testid} style={{ borderCollapse: 'collapse', fontSize: 11, width: '100%' }}>
      {caption ? <caption style={{ textAlign: 'left', fontWeight: 600, padding: '2px 0' }}>{caption}</caption> : null}
      <thead><tr>{cols.map(([k, l]) => <th key={k} scope="col" style={{ textAlign: 'left', borderBottom: '1px solid var(--line-2)', padding: '2px 6px' }}>{l}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => (
        <tr key={i} data-testid={testid + '-row'} onClick={onRow ? () => onRow(r, i) : undefined} aria-selected={onRow ? sel === i : undefined}
          tabIndex={onRow ? 0 : undefined} onKeyDown={onRow ? (e: ReactKeyboardEvent<HTMLTableRowElement>) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onRow(r, i); } } : undefined}
          style={{ cursor: onRow ? 'pointer' : 'default', background: sel === i ? '#F0F0F0' : 'transparent' }}>
          {cols.map(([k]) => <td key={k} style={{ borderBottom: '1px solid var(--line)', padding: '2px 6px', background: hot ? hot(r, k) || undefined : undefined }}>{cell(r[k])}</td>)}
        </tr>))}</tbody>
    </table>
  );
}

export const ROOT: CSSProperties = { display: 'grid', gridTemplateRows: 'auto 1fr', gap: 8, height: '100%', minHeight: 0 };
export const PANE: CSSProperties = { display: 'grid', gap: 10, alignContent: 'start', overflow: 'auto', minHeight: 0, paddingRight: 4 };
export const GRID2: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 10, alignItems: 'start' };

export interface F140TabsProps {
  t: (key: string, vars?: Record<string, unknown>) => string;
  tabs: string[];
  tab: string;
  setTab: (tab: string) => void;
  id: string;
}

export function Tabs({ t, tabs, tab, setTab, id }: F140TabsProps) {
  return (
    <div role="tablist" aria-label={t('ws.xlgrates.tabs')} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {tabs.map((k) => (
        <button key={k} type="button" role="tab" aria-selected={tab === k} data-testid={id + '-tab-' + k} title={t('ws.xlgrates.d_' + k)} onClick={() => setTab(k)}
          style={{ padding: '4px 10px', border: '1px solid ' + (tab === k ? '#3F76A6' : '#D4D4D4'), borderRadius: 6, background: tab === k ? '#F0F0F0' : '#FFF', cursor: 'pointer', fontSize: 12 }}>
          {t('ws.xlgrates.t_' + k)}
        </button>
      ))}
    </div>
  );
}

export const Kpis = ({ children, testid }: { children?: ReactNode; testid?: string }) => <div className="c4-kpis" data-testid={testid} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{children}</div>;

/** every rate shows its basis; a rate without one is marked and never fed */
export const Basis = ({ t, basis }: { t: (key: string, vars?: Record<string, unknown>) => string; basis?: string | null }) => (
  <span title={t('ws.xlgrates.basis_tip')} style={{ fontSize: 10.5, padding: '0 5px', borderRadius: 4, border: '1px solid ' + (basis ? '#B9C9BE' : '#D9A58F'), background: basis ? '#EEF3EF' : '#FBEDE6' }}>
    {basis || t('ws.xlgrates.no_basis')}
  </span>
);

export interface F140ColsProps {
  label: string;
  values: Array<number | null | undefined>;
  labels?: string[];
  w?: number;
  h?: number;
  color?: string;
  testid?: string;
  mark?: ((index: number) => boolean) | null;
}

/** a vertical bar chart: values with labels (counts per bin, rates per day) */
export function Cols({ values, label, labels, w = 420, h = 120, color = 'var(--text)', testid, mark = null }: F140ColsProps) {
  const m = Math.max(1e-9, ...values.map((v) => v || 0));
  const bw = (w - 20) / Math.max(1, values.length);
  return (
    <svg viewBox={`0 0 ${w} ${h + 16}`} width="100%" style={{ maxWidth: w }} data-testid={testid} role="img" aria-label={label}>
      {values.map((v, i) => {
        const bh = (v || 0) / m * h;
        return <g key={i}><rect x={10 + i * bw + 1} y={h - bh} width={Math.max(1, bw - 2)} height={bh} fill={mark && mark(i) ? '#C5793A' : color}><title>{(labels ? labels[i] + ': ' : '') + v}</title></rect>
          {labels && values.length <= 12 ? <text x={10 + i * bw + bw / 2} y={h + 12} fontSize="9" textAnchor="middle" fill="var(--dim)">{labels[i]}</text> : null}</g>;
      })}
    </svg>
  );
}
