// Docked navigator panel (U03): open / fold to a 28 px strip / close, pin or auto-hide; its content, NavBody, is a lazy chunk loaded when the panel is
// first opened.
import React, { lazy, useEffect, useRef, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { G } from './glyphs.jsx';
import { usePanels } from './adapter.js';
import { LazyBody } from './LazyBody.jsx';
import { NAV_W } from '../logic/panels.js';

const NavBody = lazy(() => import('./NavBody.jsx'));
const TAB_KEY = { wbs: 'ws.nav.tab_wbs', obs: 'ws.nav.tab_obs', views: 'ws.nav.tab_views', recent: 'ws.nav.tab_recent' };

// The docked panel: header (pin, fold = hide the panel, the rail slot then loses its marker), body, and the 28 px strip a saved layout can leave folded.
export default function NavPanel({ app }) {
  const P = usePanels(), st = P.get('nav'), ref = useRef(null), [vis, setVis] = useState(null); // vis: activities in the Gantt focus that match the filter (NavBody reports it)
  const n = app.project && app.project.activities ? app.project.activities.length : null;
  const drag = (e) => {
    e.preventDefault();
    const base = st.w, x0 = e.clientX;
    let cur = base;
    const mv = (ev) => { cur = Math.max(NAV_W[0], Math.min(NAV_W[1], base + (ev.clientX - x0))); if (ref.current) ref.current.style.width = cur + 'px'; };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); P.patch('nav', { w: cur }); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  // unpinned (auto-hide): the panel slides over the main view and goes away on an outside click or Esc; pinned keeps it docked
  useEffect(() => {
    if (!st.open || st.pinned || st.folded) return undefined;
    const out = (e) => { if (ref.current && !ref.current.contains(e.target) && !e.target.closest('.ws-rail')) P.patch('nav', { open: false }); };
    const esc = (e) => { if (e.key === 'Escape') P.patch('nav', { open: false }); };
    window.addEventListener('pointerdown', out); window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('pointerdown', out); window.removeEventListener('keydown', esc); };
  }, [st.open, st.pinned, st.folded]);
  if (!st.open) return null;
  if (st.folded) {
    return (
      <button type="button" className="rail-stub ws-nav-strip" data-testid="nav-strip" title={tr('ws.nav.unfold')} aria-label={tr('ws.nav.unfold')} onClick={() => P.patch('nav', { folded: false })} style={{ width: 28 }}>
        <span>{'›'}</span><span className="rail-stub-lbl">{tr('ws.nav.title').toUpperCase() + ' · ' + tr(TAB_KEY[st.tab]).toUpperCase()}</span>
      </button>
    );
  }
  return (
    <aside className={'ws-nav' + (st.pinned ? '' : ' over')} ref={ref} style={{ width: st.w }} data-testid="nav-panel" data-pinned={st.pinned ? '1' : '0'} aria-label={tr('ws.nav.title')}>
      <div className="ws-nav-hd">
        <span className="ttl"><G n="tree" s={15} />{tr('ws.nav.title')}{n != null ? <span className="n">{vis == null ? n : vis} / {n}</span> : null}</span>
        <span className="sp" />
        <button type="button" className="ib" title={st.pinned ? tr('ws.nav.unpin') : tr('ws.nav.pin')} aria-label={st.pinned ? tr('ws.nav.unpin') : tr('ws.nav.pin')} aria-pressed={st.pinned ? 'true' : 'false'} data-testid="nav-pin" onClick={() => P.patch('nav', { pinned: !st.pinned })}><G n="pin" s={14} /></button>
        <button type="button" className="ib" title={tr('ws.nav.fold')} aria-label={tr('ws.nav.fold')} data-testid="nav-fold" onClick={() => P.patch('nav', { open: false })}><G n="left" s={14} /></button>
      </div>
      <LazyBody name={tr('ws.nav.title')}><NavBody app={app} onCount={setVis} /></LazyBody>
      <div className="grip-v" role="separator" aria-orientation="vertical" aria-label={tr('ws.nav.title')} data-testid="nav-grip" onPointerDown={drag} />
    </aside>
  );
}
