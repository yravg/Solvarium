// Small shared bits of the c10 windows (F08 F27 F29 F33 F37 F38 F42 F47): the c04 kit, a gauge, a debounced search box and file reading.
import React from 'react';
import './c10.css';

import { Btn as C4Btn } from './c04kit.jsx';
export { Chip, Sec, Kpi, Tabs, Bar, Radio, Check, useAppRev } from './c04kit.jsx';
/** the c04 button with a `testid` prop */
export const Btn = ({ testid, ...p }) => <C4Btn data-testid={testid} {...p} />;

export const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
/** read a File as text (null on failure) */
export const readFile = (file) => (file && file.text ? file.text().catch(() => null) : Promise.resolve(null));
export function copyText(text) { try { return navigator.clipboard.writeText(text).then(() => true, () => false); } catch { return Promise.resolve(false); } }

/** a value against its target: value null = not measured; dir 'min' (higher is better) or 'max' */
export function Gauge({ label, value, target, unit = '%', note, dir = 'min', testid, na }) {
  const measured = value != null;
  const met = measured && (dir === 'min' ? value >= target : value <= target);
  return (
    <div className={'c10-gauge' + (!measured ? ' na' : met ? ' good' : ' bad')} data-testid={testid}>
      <div className="c10-gauge-h"><span>{label}</span><span className="c4-muted">{na || ''}</span></div>
      <b>{measured ? value + unit : '—'}</b>
      <div className="c4-bar"><i style={{ width: measured ? Math.min(100, dir === 'min' ? value / Math.max(target, 1) * 100 : 100 - value / Math.max(target, 1) * 100) + '%' : '0%' }} /></div>
      <small className="c4-muted">{note}</small>
    </div>
  );
}

export const STATUS_KIND = { pass: 'good', fail: 'bad', warn: 'warn', skip: 'na', built: 'good', partial: 'warn', missing: 'bad', na: 'na', retired: 'na' };
