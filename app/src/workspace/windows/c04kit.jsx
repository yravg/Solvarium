// Small UI kit shared by the c04 windows (F10 F18 F19 F23 F25 F41 F44): sections, chips, buttons, radios, tabs and the app-change hook.
import React from 'react';
import './c04.css';
import { replayJ12051 } from '../logic/levelResults.js';
import { reportFailure } from '../../util/safe.js';
import { tr } from '../../i18n/index.js';

/** Re-render when the schedule on screen changes (an edit, a levelling, a profile switch) even when the host does not re-render the window. */
export function useAppRev(api) {
  const [, tick] = React.useReducer(n => n + 1, 0);
  React.useEffect(() => {
    let last = sig(api);
    const h = setInterval(() => { const s = sig(api); if (s !== last) { last = s; tick(); } }, 250);
    return () => clearInterval(h);
  }, [api]);
  return sig(api);
}
const ids = new WeakMap(); let seq = 0;
const idOf = (o) => { if (!o || typeof o !== 'object') return 0; if (!ids.has(o)) ids.set(o, ++seq); return ids.get(o); };
export function sig(api) {
  const a = api.app; if (!a || !a.state) return '';
  const st = a.state;
  return [st.editRev, st.calcRev || 0, st.display, st.anim && st.anim.phase, idOf(a.project), idOf(a.leveled), idOf(a.baseline), a.calcProfile ? a.calcProfile() : ''].join('|');
}

/** select the activities and switch to the Gantt */
export function showInGantt(api, idList) {
  if (idList && idList.length) api.select(idList);
  api.goTab('gantt');
}

export const Chip = ({ kind, children, testid, title }) => <span className={'c4-chip' + (kind ? ' ' + kind : '')} data-testid={testid} title={title}>{children}</span>;
export const Btn = ({ kind, children, ...p }) => <button type="button" className={'c4-btn' + (kind ? ' ' + kind : '')} {...p}>{children}</button>;
export function Sec({ title, kind, right, children, testid }) {
  return (
    <section className={'c4-sec' + (kind ? ' ' + kind : '')} data-testid={testid}>
      {title != null ? <h4>{title}{right ? <span className="c4-grow" /> : null}{right}</h4> : null}
      {children}
    </section>
  );
}
export const Kpi = ({ label, value, sub, testid }) => <div className="c4-kpi" data-testid={testid}><span>{label}</span><b>{value}</b>{sub ? <span>{sub}</span> : null}</div>;
export function Check({ checked, onChange, label, sub, off, testid }) {
  return (
    <label className={'c4-check' + (off ? ' off' : '')}>
      <input type="checkbox" checked={!!checked} disabled={!!off} onChange={(e) => onChange && onChange(e.target.checked)} data-testid={testid} />
      <span>{label}{sub ? <small>{sub}</small> : null}</span>
    </label>
  );
}
/** options: [{ v, label, no (not in SchedMate: shown, not selectable), title, tag (badge after the label), sub (reason line under it) }] */
export function Radio({ value, options, onChange, testid, stack }) {
  return (
    <div className={'c4-radio' + (stack ? ' stack' : '')} data-testid={testid}>
      {options.map(o => (
        <label key={o.v} className={(o.v === value ? 'on' : '') + (o.no ? ' no' : '')} title={o.title || ''}>
          <input type="radio" checked={o.v === value} disabled={!!o.no} onChange={() => onChange(o.v)} data-testid={testid ? testid + '-' + o.v : undefined} />
          {o.tag || o.sub ? <span>{o.label}{o.tag ? <> <span className="c4-tag good">{o.tag}</span></> : null}{o.sub ? <small className="c4-rsub">{o.sub}</small> : null}</span> : o.label}
        </label>
      ))}
    </div>
  );
}
export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="c4-tabs" role="tablist" aria-label={tr('ws.a11y.sections')}>
      {tabs.map(t => <button key={t.v} type="button" role="tab" className="c4-tab" aria-selected={t.v === value} onClick={() => onChange(t.v)} data-testid={'tab-' + t.v}>{t.label}</button>)}
    </div>
  );
}
export const Bar = ({ pct }) => <div className="c4-bar"><i style={{ width: Math.max(0, Math.min(100, pct || 0)) + '%' }} /></div>;
export const signed = (v, digits = 0) => (v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toLocaleString('en-GB', { maximumFractionDigits: digits, minimumFractionDigits: digits }));
export const money = (cur, v) => (v == null ? '—' : (v < 0 ? '−' : '') + (cur || '£') + Math.abs(v).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
/** the run log key of the open project + version */
export function runKey(api) {
  const a = api.app, c = a._custom && a.project && a.project.key === 'custom' ? a._custom.proj : null;
  return c ? c.code + '|' + c.label : (a.project ? (a.project.key || 'p') + '|' + (a.project.name || '') : '-');
}

/** the j12051_2 project text and the stored best order (the embedded copy of the single-file build, else the files of the app) */
export function j227Sources(api) {
  const app = api.app, order = app._fileBest && app._fileBest.order;
  const emb = typeof window !== 'undefined' && window.__AIRL_EMBED__;
  const text = emb && emb.sm ? Promise.resolve(emb.sm) : fetch('/uploads/j12051_2.sm').then(r => (r.ok ? r.text() : null));
  const ord = order ? Promise.resolve(order) : fetch('/best-order-227.json').then(r => (r.ok ? r.json() : null)).then(j => j && j.order);
  return Promise.all([text, ord]).then(([t, o]) => (t && o ? { text: t, order: o } : null));
}

let j227 = null; // the j12051_2 replay, once per page (the stored order through plain airl())
export function useJ227(api) {
  const [v, setV] = React.useState(j227);
  React.useEffect(() => {
    if (j227) return;
    const app = api.app, order = app._fileBest && app._fileBest.order;
    const emb = typeof window !== 'undefined' && window.__AIRL_EMBED__;
    const text = emb && emb.sm ? Promise.resolve(emb.sm) : fetch('/uploads/j12051_2.sm').then(r => (r.ok ? r.text() : null));
    const ord = order ? Promise.resolve(order) : fetch('/best-order-227.json').then(r => (r.ok ? r.json() : null)).then(j => j && j.order);
    Promise.all([text, ord]).then(([t, o]) => { if (t && o) { j227 = replayJ12051(app.E, t, o); setV(j227); } }).catch(e => reportFailure(app, tr('ws.act.failed_calc'), e));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}

