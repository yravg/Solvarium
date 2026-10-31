// Small helpers shared by the c09 risk windows (F43 F60 F63 F66): number / select inputs, downloads and plain SVG charts. Built on the c04 kit.
import React from 'react';
import { writeXlsx, download, XLSX_MIME } from '../../analysis/quality/xlsx.js';

export { useAppRev, showInGantt, Chip, Btn, Sec, Kpi, Check, Radio, Tabs, Bar, signed, money } from './c04kit.jsx';

const IN = { fontSize: 12.5, padding: '3px 6px', border: '1px solid var(--line-2)', borderRadius: 5, background: '#fff', color: 'inherit' };
/** A number input that commits on blur / Enter (so one typing session is one edit); invalid text goes back to the stored value. */
// nullable: an empty field is "no value" (onChange(null)); otherwise an empty field is a typing error and the stored value comes back
export function Num({ value, onChange, width = 72, testid, disabled, min, max, step, nullable, label }) {
  const [v, setV] = React.useState(value == null ? '' : String(value));
  React.useEffect(() => setV(value == null ? '' : String(value)), [value]);
  const done = () => {
    const n = +v;
    if (nullable && v.trim() === '') { if (value != null) onChange(null); return; }
    if (v.trim() === '' || !Number.isFinite(n) || (min != null && n < min) || (max != null && n > max)) return setV(value == null ? '' : String(value));
    if (n !== value) onChange(n);
  };
  return <input type="number" style={{ ...IN, width }} value={v} disabled={disabled} min={min} max={max} step={step} aria-label={label} data-testid={testid} onChange={e => setV(e.target.value)} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />;
}
export const Sel = ({ value, options, onChange, testid, disabled, label }) => (
  <select style={IN} value={value} disabled={disabled} aria-label={label} data-testid={testid} onChange={e => onChange(e.target.value)}>{options.map(o => <option key={o.v} value={o.v}>{o.label}</option>)}</select>
);
export const Txt = ({ value, onChange, width = 110, testid, placeholder, label }) => {
  const [v, setV] = React.useState(value == null ? '' : String(value));
  React.useEffect(() => setV(value == null ? '' : String(value)), [value]);
  return <input type="text" style={{ ...IN, width }} value={v} placeholder={placeholder} aria-label={label} data-testid={testid} onChange={e => setV(e.target.value)} onBlur={() => v !== value && onChange(v)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />;
};

export const saveText = (api, name, text, mime = 'text/csv') => api.app.downloadText(name, text, mime);
export const saveXlsx = (name, sheets) => download(name, writeXlsx(sheets), XLSX_MIME);

/** Horizontal bars: rows [{ label, value, sub }], value 0..max. */
export function HBars({ rows, max, color = 'var(--bad-ink)', fmt = (v) => v.toFixed(2), testid }) {
  const m = max || Math.max(1e-9, ...rows.map(r => Math.abs(r.value)));
  return (
    <div data-testid={testid}>
      {rows.map(r => (
        <div key={r.label} style={{ display: 'grid', gridTemplateColumns: '120px 1fr 56px', gap: 8, alignItems: 'center', fontSize: 12, padding: '2px 0' }}>
          <span title={r.sub || ''} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.label}</span>
          <span style={{ background: 'var(--track)', borderRadius: 3, height: 10, overflow: 'hidden' }}><i style={{ display: 'block', height: '100%', width: Math.min(100, Math.abs(r.value) / m * 100) + '%', background: r.value < 0 ? 'var(--ok)' : color }} /></span>
          <span className="c4-mono" style={{ textAlign: 'right' }}>{fmt(r.value)}</span>
        </div>
      ))}
    </div>
  );
}

/** Line chart over x: series [{ name, color, pts: [[x, y]] }], y 0..100 (percent). */
export function Lines({ series, w = 520, h = 160, xLabels, testid, yMax = 100 }) {
  const xs = series.flatMap(s => s.pts.map(p => p[0])), x0 = Math.min(...xs), x1 = Math.max(...xs), X = (x) => 30 + (x1 === x0 ? 0.5 : (x - x0) / (x1 - x0)) * (w - 40), Y = (y) => 10 + (1 - y / yMax) * (h - 30);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ maxWidth: w }} data-testid={testid}>
      {[0, 25, 50, 75, 100].map(g => <g key={g}><line x1="30" x2={w - 10} y1={Y(g * yMax / 100)} y2={Y(g * yMax / 100)} stroke="var(--track)" /><text x="2" y={Y(g * yMax / 100) + 3} fontSize="9" fill="var(--dim)">{Math.round(g * yMax / 100)}</text></g>)}
      {series.map(s => (
        <g key={s.name}>
          <polyline fill="none" stroke={s.color} strokeWidth="2" points={s.pts.map(p => X(p[0]) + ',' + Y(p[1])).join(' ')} />
          {s.pts.map((p, i) => <circle key={i} cx={X(p[0])} cy={Y(p[1])} r="3.5" fill={s.color} data-testid={testid && testid + '-pt-' + s.name + '-' + i} />)}
        </g>
      ))}
      {xLabels ? xLabels.map(([x, l]) => <text key={x + l} x={X(x)} y={h - 4} fontSize="9" fill="#6B6B6B" textAnchor={x === xLabels[xLabels.length - 1][0] && xLabels.length > 1 ? "end" : x === xLabels[0][0] ? "start" : "middle"}>{l}</text>) : null}
    </svg>
  );
}
