// Shared bits of the field-book windows F122-F125 (HLV and PLV books, canvas rows 8-9): the book edits kept on the project
// (api.ext of the book's window), the empty state with "Load sample book", a plain table and the three-layer bar.
import React from 'react';
import { useAppRev, Btn } from './c04kit.jsx';
import { fmt, fmtDay } from '../../analysis/xlg/fieldTime.js';

export { fmt, fmtDay };
export const n0 = (v) => (v == null ? '—' : Number(v).toLocaleString('en-GB', { maximumFractionDigits: 0 }));
export const n1 = (v, dp = 1) => (v == null ? '—' : Number(v).toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp }));

/** the book edits { loaded, ... } on the project; save(next, label) writes them with an undo snapshot */
export function useBook(api, fid) {
  useAppRev(api);
  const [, force] = React.useReducer(x => x + 1, 0);
  const st = api.ext(fid) || null;
  const save = React.useCallback((next, label) => { const r = api.setExt(fid, next, label); force(); return r; }, [api, fid]);
  return [st, save];
}

export function Empty({ t, onLoad, testid, what }) {
  return (
    <div className="c4-note" data-testid={testid + '-empty'}>
      <p>{t('ws.fieldbook.empty', { what })}</p>
      <Btn kind="primary" onClick={onLoad} data-testid={testid + '-load'} title={t('ws.fieldbook.load_tip')} data-help={t('ws.fieldbook.load_tip')}>{t('ws.fieldbook.load')}</Btn>
    </div>
  );
}

/** cols [{ k, label, f (row -> cell), num }] */
export function Tbl({ cols, rows, testid, rowKey, rowClass }) {
  return (
    <table className="c4-tbl" data-testid={testid}>
      <thead><tr>{cols.map(c => <th key={c.k} style={c.num ? { textAlign: 'right' } : null}>{c.label}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={rowKey ? rowKey(r) : i} className={rowClass ? rowClass(r) : undefined} data-testid={testid + '-row'}>{cols.map(c => <td key={c.k} style={c.num ? { textAlign: 'right' } : null}>{c.f ? c.f(r) : r[c.k]}</td>)}</tr>)}</tbody>
    </table>
  );
}

/** One row, three layers: baseline thin, actual solid, forecast hatched (a list of parts); x maps a moment to px */
export function Layers({ x, base, actual, forecast, cut, w, h = 14, ticks = [] }) {
  const seg = (s, y, hh, p) => (s ? <rect x={x(s.t0)} y={y} width={Math.max(1, x(s.t1) - x(s.t0))} height={hh} {...p} /> : null);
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
