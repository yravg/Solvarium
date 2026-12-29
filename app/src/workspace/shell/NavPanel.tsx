// Docked navigator panel (U03): open / fold to a 28 px strip / close, pin or auto-hide.
import React, { lazy, useEffect, useRef, useState } from 'react';
import { tr } from '../../i18n/index.ts';
import { G as RawG } from './glyphs.jsx';
import { usePanels } from './adapter.js';
import { LazyBody } from './LazyBody.tsx';
import { NAV_W } from '../logic/panels.js';

const G = RawG as unknown as (props: { n: string; s?: number; cls?: string; style?: any }) => React.ReactElement | null;

export interface NavPanelProps {
  app: any;
}

const NavBody = lazy(() => import('./NavBody.jsx')) as unknown as (props: { app: any; tabOverride?: any; onCount?: any }) => React.ReactElement | null;
const TAB_KEY: Record<string, string> = { wbs: 'ws.nav.tab_wbs', obs: 'ws.nav.tab_obs', views: 'ws.nav.tab_views', recent: 'ws.nav.tab_recent' };

export default function NavPanel({ app }: NavPanelProps) {
  const P = usePanels(), st = P.get('nav'), ref = useRef<HTMLElement | null>(null);
  const [vis, setVis] = useState<number | null>(null);
  const n = app.project && app.project.activities ? app.project.activities.length : null;
  const drag = (e: any): void => {
    e.preventDefault();
    const base = st.w, x0 = e.clientX;
    let cur = base;
    const mv = (ev: PointerEvent): void => { cur = Math.max(NAV_W[0], Math.min(NAV_W[1], base + (ev.clientX - x0))); if (ref.current) ref.current.style.width = cur + 'px'; };
    const up = (): void => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); P.patch('nav', { w: cur }); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  useEffect(() => {
    if (!st.open || st.pinned || st.folded) return undefined;
    const out = (e: PointerEvent): void => {
      const target = e.target as Element | null;
      if (ref.current && target && !ref.current.contains(target) && !target.closest('.ws-rail')) P.patch('nav', { open: false });
    };
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') P.patch('nav', { open: false }); };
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
    <aside className="ws-nav" ref={ref} style={{ width: st.w }} data-testid="nav-panel" data-pinned={st.pinned ? '1' : '0'} aria-label={tr('ws.nav.title')}>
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
