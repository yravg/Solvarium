// Small shared bits of the c10 windows (F08 F27 F29 F33 F37 F38 F42 F47): the c04 kit, a gauge, a debounced search box and file reading.
import React from 'react';
import './c10.css';

import { Btn as C4Btn } from './c04kit.jsx';
import { tr } from '../../i18n/index.js';
import { helpFor, scopeOf } from '../logic/helpFor.js';
import { openHelp } from '../../help/open.js';
export { Chip, Sec, Kpi, Tabs, Bar, Radio, Check, useAppRev } from './c04kit.jsx';

/** hover + right-click hints for a control: `title` and `data-tip` = what it is (+ its shortcut), `data-ctx` = the scope helpFor() / the context menu resolve ("What is this?") */
export function tipProps(key, scope, hot) {
  if (!key) return scope ? { 'data-ctx': scope } : {};
  const s = tr(key) + (hot ? ' (' + hot + ')' : '');
  return { title: s, 'data-tip': s, 'data-ctx': scope || undefined };
}
/** the root of a window: tooltip ws.<f>.tip_win and the window's own scope */
export const winTip = (id, hot) => tipProps('ws.' + id.toLowerCase() + '.tip_win', id, hot);
/** "What is this?": the help-centre page or workspace window helpFor(scope) names */
export function whatIsThis(api, scope) {
  const h = helpFor(scope);
  if (h.help) openHelp('help', h.help); else api.open(h.open, h.props);
  return h;
}
/** context-menu entries for a scope; the first is always "What is this?" */
export const ctxItems = (api, scope) => [{ id: 'what-is-this', label: tr('ws.help.what_is'), run: () => whatIsThis(api, scope) }];
/** onContextMenu for a window root: hands the nearest scope's entries to the shared menu when the kit provides api.contextMenu, else leaves the browser menu alone */
export const onCtx = (api) => (e) => { if (typeof api.contextMenu !== 'function') return; e.preventDefault(); api.contextMenu({ x: e.clientX, y: e.clientY, items: ctxItems(api, scopeOf(e.target)) }); };

/** the c04 button with a `testid` prop and a tooltip: tip = i18n key, hot = shortcut, scope = context scope */
export const Btn = ({ testid, tip, hot, scope, ...p }) => <C4Btn data-testid={testid} {...tipProps(tip, scope, hot)} {...p} />;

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

export const STATUS_KIND = { pass: 'good', fail: 'bad', warn: 'warn', skip: 'na', built: 'good', partial: 'warn', missing: 'bad', na: 'na', retired: 'na', todo: 'na' };
