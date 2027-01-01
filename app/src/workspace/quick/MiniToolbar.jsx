// The floating mini toolbar over a selection (U06 SP-UX-06-01): Link, Unlink, Assign, Duration, Delay, Filter to selection, Clear. It sits
// above the selected rows of the Gantt, follows scrolling, and every button is the same command the menu and the keys run (one commit
// path, one undo step). Assign shows the resource peak after the assignment before it is made; Duration and Delay take a number.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { tr } from '../../i18n/index.ts';
import * as O from '../logic/appOps.js';
import { assignPreview } from '../logic/selectionOps.js';
import { getQuick } from '../logic/quick.js';
import { rowsRect, clampPos } from './rowDom.ts';
import { G } from '../shell/glyphs.jsx';

export default function MiniToolbar({ app, ids }) {
  const [pos, setPos] = useState(null);
  const [pop, setPop] = useState(null); // 'duration' | 'delay' | 'assign'
  const [val, setVal] = useState('');
  const [res, setRes] = useState('');
  const [units, setUnits] = useState('1');
  const ref = useRef(null);
  const edit = O.canEditNow(app);
  const key = ids.join('|');

  const place = () => {
    const r = rowsRect(ids), el = ref.current;
    if (!r || !el) { setPos(null); return; }
    const w = el.offsetWidth, h = el.offsetHeight;
    // UX-16: the bar stays inside the Gantt pane (never over the agent panel); centred on the pane's chart side, clamped to the pane
    const pane = document.querySelector('[data-testid="gantt-scroll"]'), b = pane ? pane.getBoundingClientRect() : null;
    if (b && b.width > w + 16) {
      const x = Math.max(b.left + 8, Math.min((r.left + r.right) / 2 - w / 2, b.right - w - 8));
      const y = r.top - h - 6 < Math.max(8, b.top) ? r.bottom + 6 : r.top - h - 6;
      const c = { x, y: Math.max(b.top, Math.min(y, b.bottom - h - 4)) };
      setPos(prev => (prev && prev.x === c.x && prev.y === c.y ? prev : c));
      return;
    }
    // too narrow for one row: stay between the navigator and the dock and wrap (the bar already flex-wraps), never cover a docked pane
    const edge = (sel, side) => { const e = document.querySelector(sel); return e ? e.getBoundingClientRect()[side] : null; };
    const minX = edge('[data-testid="nav-panel"]', 'right') ?? edge('[data-testid="ws-rail"]', 'right') ?? 0, maxX = edge('[data-testid="insp-panel"]', 'left') ?? window.innerWidth;
    el.style.maxWidth = Math.max(160, maxX - minX - 16) + 'px';
    const w2 = el.offsetWidth, h2 = el.offsetHeight;
    const x = Math.max(minX + 8, Math.min((r.left + r.right) / 2 - w2 / 2, maxX - w2 - 8));
    const y = r.top - h2 - 6 < 8 ? r.bottom + 6 : r.top - h2 - 6;
    const c = { x, y: Math.max(8, Math.min(y, window.innerHeight - h2 - 8)) };
    setPos(prev => (prev && prev.x === c.x && prev.y === c.y ? prev : c));
  };
  useLayoutEffect(place, [key, pop, app.state.editRev]);
  useEffect(() => {
    const sc = document.querySelector('[data-testid="gantt-scroll"]');
    const on = () => place();
    if (sc) sc.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(on) : null; // a pane or the dock opening resizes the chart: place again
    if (ro) for (const e of [sc, document.querySelector('[data-testid="insp-panel"]')]) if (e) ro.observe(e);
    return () => { if (sc) sc.removeEventListener('scroll', on); window.removeEventListener('resize', on); if (ro) ro.disconnect(); };
  }, [key]);
  useEffect(() => { setPop(null); }, [key]);
  // a context-menu item asked for one of the popovers (Assign, Duration, Delay)
  const asked = getQuick().get().mtOpen;
  useEffect(() => { if (asked) { setVal(''); setPop(asked); getQuick().mt(null); } }, [asked]);

  const resources = (app.project && app.project.resources) || [];
  useEffect(() => { if (!res && resources.length) setRes(resources[0].id); }, [resources.length]);
  const prev = pop === 'assign' && res && app.E ? assignPreview(app.project, app.E, ids, res, Number(units)) : null;
  const apply = () => {
    const ok = pop === 'duration' ? O.durationRows(app, val) : pop === 'delay' ? O.delayRows(app, val) : pop === 'assign' ? O.assignRows(app, res, units) : false;
    if (ok) { setPop(null); setVal(''); }
  };
  const btn = (id, label, glyph, onClick, disabled, why) => (
    <button type="button" className="wq-mt-btn" data-testid={'wq-mt-' + id} disabled={disabled} title={disabled ? why : label} onClick={onClick}><G n={glyph} s={13} />{label}</button>
  );
  const noEdit = !edit ? tr('ws.cmd.reason_viewer') : '';
  const need2 = ids.length < 2 ? tr('ws.cmd.reason_two') : '';
  return (
    <div className="wq-mt" ref={ref} role="toolbar" aria-label={tr('ws.q.mt_aria')} data-testid="wq-mini-toolbar" style={pos ? { left: pos.x, top: pos.y } : { left: -9999, top: 0 }}>
      <span className="wq-mt-n" data-testid="wq-mt-count">{tr('ws.q.mt_n', { n: ids.length })}</span>
      {btn('link', tr('ws.q.mt_link'), 'link', () => O.linkRows(app), !edit || ids.length < 2, noEdit || need2)}
      {btn('unlink', tr('ws.q.mt_unlink'), 'unlink', () => O.unlinkRows(app), !edit || ids.length < 2, noEdit || need2)}
      {btn('assign', tr('ws.q.mt_assign'), 'menu', () => setPop(p => (p === 'assign' ? null : 'assign')), !edit || !resources.length, noEdit || tr('ws.q.mt_nores'))}
      {btn('duration', tr('ws.q.mt_duration'), 'clock', () => { setVal(''); setPop(p => (p === 'duration' ? null : 'duration')); }, !edit, noEdit)}
      {btn('delay', tr('ws.q.mt_delay'), 'arrowr', () => { setVal(''); setPop(p => (p === 'delay' ? null : 'delay')); }, !edit, noEdit)}
      {btn('filter', tr('ws.q.mt_filter'), 'filter', () => O.filterToSelection(app), false, '')}
      {btn('clear', tr('ws.q.mt_clear'), 'x', () => { setPop(null); O.setSel(app, []); }, false, '')}
      {pop ? (
        <div className="wq-mt-pop" data-testid="wq-mt-pop" onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); apply(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setPop(null); } }}>
          {pop === 'assign' ? (
            <>
              <select value={res} onChange={e => setRes(e.target.value)} aria-label={tr('ws.q.mt_res')} data-testid="wq-mt-res">{resources.map(r => <option key={r.id} value={r.id}>{r.id} - {r.name}</option>)}</select>
              <input type="number" min="0" value={units} onChange={e => setUnits(e.target.value)} aria-label={tr('ws.q.mt_units')} data-testid="wq-mt-units" />
              {prev && prev.ok ? <span className={'wq-mt-peak' + (prev.over ? ' over' : '')} data-testid="wq-mt-peak">{tr('ws.q.mt_peak', { res, before: prev.before.peak, after: prev.after.peak, cap: prev.after.cap })}</span> : <span className="wq-mt-peak" data-testid="wq-mt-peak">{prev ? tr('ws.op.note_' + prev.note) : ''}</span>}
            </>
          ) : (
            <input autoFocus type="number" value={val} onChange={e => setVal(e.target.value)} placeholder={pop === 'duration' ? tr('ws.q.mt_dur_ph') : tr('ws.q.mt_delay_ph')} aria-label={pop === 'duration' ? tr('ws.q.mt_dur_ph') : tr('ws.q.mt_delay_ph')} data-testid="wq-mt-value" />
          )}
          <button type="button" className="btn sm primary" data-testid="wq-mt-apply" onClick={apply}>{tr('ws.q.mt_apply')}</button>
        </div>
      ) : null}
    </div>
  );
}
