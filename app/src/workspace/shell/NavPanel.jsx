// Docked navigator panel (U03): open / fold to a 28 px strip / close, pin or auto-hide; its content, NavBody, is a lazy chunk loaded when the panel is
// first opened.
import React, { lazy, useEffect, useRef } from 'react';
import { tr } from '../../i18n/index.js';
import { G } from './glyphs.jsx';
import { usePanels } from './adapter.js';
import { LazyBody } from './LazyBody.jsx';

const NavBody = lazy(() => import('./NavBody.jsx'));
const TAB_KEY = { wbs: 'ws.nav.tab_wbs', obs: 'ws.nav.tab_obs', views: 'ws.nav.tab_views', recent: 'ws.nav.tab_recent' };

// The docked panel: header (fold, close), body, and the 28 px strip with a vertical label when folded.
export default function NavPanel({ app }) {
  const P = usePanels(), st = P.get('nav'), ref = useRef(null);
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
        <span className="ttl">{tr('ws.nav.title')}</span>
        <button type="button" className={'ib' + (st.pinned ? ' on' : '')} title={st.pinned ? tr('ws.nav.unpin') : tr('ws.nav.pin')} aria-label={st.pinned ? tr('ws.nav.unpin') : tr('ws.nav.pin')} aria-pressed={st.pinned ? 'true' : 'false'} data-testid="nav-pin" onClick={() => P.patch('nav', { pinned: !st.pinned })}><G n="pin" s={14} /></button>
        <button type="button" className="ib" title={tr('ws.nav.fold')} aria-label={tr('ws.nav.fold')} data-testid="nav-fold" onClick={() => P.patch('nav', { folded: true })}><G n="left" s={14} /></button>
        <button type="button" className="ib" title={tr('ws.nav.close')} aria-label={tr('ws.nav.close')} data-testid="nav-close" onClick={() => P.patch('nav', { open: false })}><G n="close" s={14} /></button>
      </div>
      <LazyBody name={tr('ws.nav.title')}><NavBody app={app} /></LazyBody>
    </aside>
  );
}
