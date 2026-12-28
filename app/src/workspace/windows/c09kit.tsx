// Small helpers shared by the c09 risk windows (F43 F60 F63 F66): number / select inputs, downloads and plain SVG charts. Built on the c04 kit.
import React, { useEffect, useState } from 'react';
import type { ChangeEvent, CSSProperties, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { writeXlsx, download, XLSX_MIME } from '../../analysis/quality/xlsx.js';

export { useAppRev, showInGantt, Chip, Btn, Sec, Kpi, Check, Radio, Tabs, Bar, signed, money } from './c04kit.tsx';

const IN: CSSProperties = { fontSize: 12.5, padding: '3px 6px', border: '1px solid var(--line-2)', borderRadius: 5, background: '#fff', color: 'inherit' };

export interface C09NumProps {
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  width?: number;
  testid?: string;
  disabled?: boolean;
  min?: number;
  max?: number;
  step?: number;
  nullable?: boolean;
  label?: string;
}

/** A number input that commits on blur / Enter (so one typing session is one edit); invalid text goes back to the stored value. */
// nullable: an empty field is "no value" (onChange(null)); otherwise an empty field is a typing error and the stored value comes back
export function Num({ value, onChange, width = 72, testid, disabled, min, max, step, nullable, label }: C09NumProps) {
  const [v, setV] = useState<string>(value == null ? '' : String(value));
  useEffect(() => setV(value == null ? '' : String(value)), [value]);
  const done = () => {
    const n = +v;
    if (nullable && v.trim() === '') { if (value != null) onChange(null); return; }
    if (v.trim() === '' || !Number.isFinite(n) || (min != null && n < min) || (max != null && n > max)) return setV(value == null ? '' : String(value));
    if (n !== value) onChange(n);
  };
  return <input type="number" style={{ ...IN, width }} value={v} disabled={disabled} min={min} max={max} step={step} aria-label={label} data-testid={testid} onChange={(e: ChangeEvent<HTMLInputElement>) => setV(e.target.value)} onBlur={done} onKeyDown={(e: ReactKeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />;
}

export interface C09SelProps {
  value: string;
  options: Array<{ v: string; label: string }>;
  onChange: (value: string) => void;
  testid?: string;
  disabled?: boolean;
  label?: string;
}

export const Sel = ({ value, options, onChange, testid, disabled, label }: C09SelProps) => (
  <select style={IN} value={value} disabled={disabled} aria-label={label} data-testid={testid} onChange={(e: ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)}>{options.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}</select>
);

export interface C09TxtProps {
  value: string | null | undefined;
  onChange: (value: string) => void;
  width?: number;
  testid?: string;
  placeholder?: string;
  label?: string;
}

export const Txt = ({ value, onChange, width = 110, testid, placeholder, label }: C09TxtProps) => {
  const [v, setV] = useState<string>(value == null ? '' : String(value));
  useEffect(() => setV(value == null ? '' : String(value)), [value]);
  return <input type="text" style={{ ...IN, width }} value={v} placeholder={placeholder} aria-label={label} data-testid={testid} onChange={(e: ChangeEvent<HTMLInputElement>) => setV(e.target.value)} onBlur={() => { if (v !== value) onChange(v); }} onKeyDown={(e: ReactKeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />;
};

export const saveText = (api: { app: { downloadText: (name: string, text: string, mime: string) => unknown } }, name: string, text: string, mime = 'text/csv') => api.app.downloadText(name, text, mime);
export const saveXlsx = (name: string, sheets: unknown) => download(name, writeXlsx(sheets), XLSX_MIME);

export interface C09HBarRow {
  label: string;
  value: number;
  sub?: string;
}

export interface C09HBarsProps {
  rows: C09HBarRow[];
  max?: number;
  color?: string;
  fmt?: (value: number) => string;
  testid?: string;
}

/** Horizontal bars: rows [{ label, value, sub }], value 0..max. */
export function HBars({ rows, max, color = 'var(--bad-ink)', fmt = (v) => v.toFixed(2), testid }: C09HBarsProps) {
  const m = max || Math.max(1e-9, ...rows.map((r) => Math.abs(r.value)));
  return (
    <div data-testid={testid}>
      {rows.map((r) => (
        <div key={r.label} style={{ display: 'grid', gridTemplateColumns: '120px 1fr 56px', gap: 8, alignItems: 'center', fontSize: 12, padding: '2px 0' }}>
          <span title={r.sub || ''} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.label}</span>
          <span style={{ background: 'var(--track)', borderRadius: 3, height: 10, overflow: 'hidden' }}><i style={{ display: 'block', height: '100%', width: Math.min(100, Math.abs(r.value) / m * 100) + '%', background: r.value < 0 ? 'var(--ok)' : color }} /></span>
          <span className="c4-mono" style={{ textAlign: 'right' }}>{fmt(r.value)}</span>
        </div>
      ))}
    </div>
  );
}

export interface C09LineSeries {
  name: string;
  color: string;
  pts: Array<[number, number]>;
}

export interface C09LinesProps {
  series: C09LineSeries[];
  w?: number;
  h?: number;
  xLabels?: Array<[number, string]>;
  testid?: string;
  yMax?: number;
}

/** Line chart over x: series [{ name, color, pts: [[x, y]] }], y 0..100 (percent). */
export function Lines({ series, w = 520, h = 160, xLabels, testid, yMax = 100 }: C09LinesProps) {
  const xs = series.flatMap((s) => s.pts.map((p) => p[0]));
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const X = (x: number) => 30 + (x1 === x0 ? 0.5 : (x - x0) / (x1 - x0)) * (w - 40);
  const Y = (y: number) => 10 + (1 - y / yMax) * (h - 30);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ maxWidth: w }} data-testid={testid}>
      {[0, 25, 50, 75, 100].map((g) => <g key={g}><line x1="30" x2={w - 10} y1={Y(g * yMax / 100)} y2={Y(g * yMax / 100)} stroke="var(--track)" /><text x="2" y={Y(g * yMax / 100) + 3} fontSize="9" fill="var(--dim)">{Math.round(g * yMax / 100)}</text></g>)}
      {series.map((s) => (
        <g key={s.name}>
          <polyline fill="none" stroke={s.color} strokeWidth="2" points={s.pts.map((p) => X(p[0]) + ',' + Y(p[1])).join(' ')} />
          {s.pts.map((p, i) => <circle key={i} cx={X(p[0])} cy={Y(p[1])} r="3.5" fill={s.color} data-testid={testid && testid + '-pt-' + s.name + '-' + i} />)}
        </g>
      ))}
      {xLabels ? xLabels.map(([x, l]) => <text key={x + l} x={X(x)} y={h - 4} fontSize="9" fill="#6B6B6B" textAnchor={x === xLabels[xLabels.length - 1][0] && xLabels.length > 1 ? 'end' : x === xLabels[0][0] ? 'start' : 'middle'}>{l}</text>) : null}
    </svg>
  );
}
