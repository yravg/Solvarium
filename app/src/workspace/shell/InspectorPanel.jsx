// Docked context inspector (U04), a Power-BI-style dock: any number of panes (Properties, Why?, Notes, Agent, Loading, Tags, Expectations) open side
// by side, each one folds to a strip, closes and resizes on its left edge; the icon column on the right opens and closes them. The dock never takes
// more than 45 % of the window: opening another pane folds the oldest to a strip. The content of a pane, InspectorBody, is a lazy chunk loaded
// when the first pane is opened. Open with Alt+I.
import React, { lazy, useEffect, useRef, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { G } from './glyphs.jsx';
import { usePanels, selectedIds } from './adapter.js';
import { LazyBody } from './LazyBody.jsx';
import { INSP_TABS, INSP_W, INSP_KEYS, PANE_FOLD, togglePane, fitPanes } from '../logic/panels.js';
import * as I from '../logic/inspector.js';

const InspectorBody = lazy(() => import('./InspectorBody.jsx'));
const TAB_ICON = { props: 'rows', why: 'help', notes: 'plan', agent: 'automation', loading: 'resources', tags: 'pin', expect: 'check' };
const TAB_KEY = { props: 'ws.insp.tab_props', why: 'ws.insp.tab_why', notes: 'ws.insp.tab_notes', agent: 'ws.insp.tab_agent', loading: 'ws.insp.tab_loading', tags: 'ws.insp.tab_tags', expect: 'ws.insp.tab_expect' };
const SHARE = 0.45; // the dock's share of the window width
export default function InspectorPanel({ app, v }) {
  const P = usePanels(), st = P.get('insp'), view = app.state.tab, mem = P.view('insp', view);
  const focus = st.panes.includes(mem.tab) ? mem.tab : st.panes[st.panes.length - 1];
  const [live, setLive] = useState(null), [vw, setVw] = useState(typeof window === 'undefined' ? 1600 : window.innerWidth), startX = useRef(0);
  useEffect(() => { const f = () => setVw(window.innerWidth); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  const fold = fitPanes(st, Math.round(vw * SHARE));
  useEffect(() => { if (st.open && fold.join() !== st.fold.join()) P.patch('insp', { fold }); });
  const ids = selectedIds(app), shown = st.pinned && st.pinId ? st.pinId : ids[0] || null;
  if (!st.open) return null;
  if (st.folded) {
    return (
      <button type="button" className="rail-stub ws-insp-strip" data-testid="insp-strip" title={tr('ws.insp.unfold')} aria-label={tr('ws.insp.unfold')} onClick={() => P.patch('insp', { folded: false })} style={{ width: 28 }}>
        <span>{'‹'}</span><span className="rail-stub-lbl">{tr('ws.insp.title').toUpperCase() + (shown ? ' · ' + shown : '')}</span>
      </button>
    );
  }
  const wOf = (k) => (live && live.k === k ? live.w : st.pw[k] || st.w);
  const split = (k) => (e) => {
    e.preventDefault(); startX.current = e.clientX; const base = wOf(k); let cur = base;
    const mv = (ev) => { cur = Math.max(INSP_W[0], Math.min(INSP_W[1], base - (ev.clientX - startX.current))); setLive({ k, w: cur }); };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); setLive(null); P.patch('insp', { pw: { ...st.pw, [k]: cur } }); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  const detach = () => { P.patch('insp', { open: false }); app.wsOpen('U04'); };
  const pin = () => P.patch('insp', st.pinned ? { pinned: false, pinId: '' } : { pinned: true, pinId: shown || '' });
  const click = (k) => { if (!st.panes.includes(k) || k !== focus) { P.patchView('insp', view, { tab: k }); P.patch('insp', { open: true, folded: false }); return; } P.patch('insp', togglePane(st, k)); };
  const unfold = (k) => P.patchView('insp', view, { tab: k }); // brings it back as the newest pane (the oldest folds if there is no room)
  const order = INSP_TABS.filter(k => st.panes.includes(k)), firstOpen = order.find(k => !fold.includes(k));
  const notesN = shown ? I.notesOf(app.wsApi().ext('U04'), shown).length : 0;
  return (
    <aside className="ws-insp" data-testid="insp-panel" aria-label={tr('ws.insp.title')} data-tab={focus} data-panes={order.join(',')}>
      {order.map(k => (fold.includes(k) ? (
        <button type="button" key={k} className="ws-insp-fstrip" data-testid={'insp-fstrip-' + k} style={{ width: PANE_FOLD }} title={tr('ws.insp.unfold_pane', { name: tr(TAB_KEY[k]) })} aria-label={tr('ws.insp.unfold_pane', { name: tr(TAB_KEY[k]) })} onClick={() => unfold(k)}>
          <G n={TAB_ICON[k]} s={15} /><span className="lbl">{tr(TAB_KEY[k])}</span>
        </button>
      ) : (
        <section key={k} className={'ws-insp-pane' + (k === focus ? ' focus' : '')} style={{ width: wOf(k) }} data-testid={'insp-pane-' + k} aria-label={tr(TAB_KEY[k])}>
          <div className="ws-insp-split" onPointerDown={split(k)} role="separator" aria-orientation="vertical" aria-label={tr('ws.insp.resize')} data-testid={k === firstOpen ? 'insp-split' : 'insp-split-' + k} />
          <div className="ws-insp-main">
            <div className="ws-pan-hd">
              <span className="ttl">{tr(TAB_KEY[k])}{shown ? ' · ' + shown : ''}</span>
              {order.length > 1 ? <button type="button" className="ib" title={tr('ws.insp.fold_pane')} aria-label={tr('ws.insp.fold_pane')} data-testid={'insp-pane-fold-' + k} onClick={() => P.patch('insp', { fold: [...st.fold.filter(x => x !== k), k] })}><G n="right" s={14} /></button> : null}
              <button type="button" className="ib" title={tr('ws.insp.close_pane')} aria-label={tr('ws.insp.close_pane')} data-testid={'insp-pane-close-' + k} onClick={() => P.patch('insp', togglePane(st, k))}><G n="close" s={14} /></button>
            </div>
            <div className="ws-insp-body"><LazyBody name={tr('ws.insp.title')}><InspectorBody app={app} v={v} tab={k} shownId={st.pinned && st.pinId ? st.pinId : null} primary={k === focus} /></LazyBody></div>
          </div>
        </section>
      )))}
      <div className="ws-insp-icons" role="toolbar" aria-orientation="vertical" aria-label={tr('ws.insp.panes')}>
        {INSP_TABS.map(k => {
          const key = Object.keys(INSP_KEYS).find(x => INSP_KEYS[x] === k), n = k === 'notes' ? notesN : 0, on = st.panes.includes(k);
          return <button type="button" key={k} className={'ib' + (on ? ' on' : '')} aria-pressed={on ? 'true' : 'false'} aria-selected={k === focus ? 'true' : 'false'} title={tr(TAB_KEY[k]) + (key ? ' \u00b7 Ctrl+Alt+' + key : '')} aria-label={tr(TAB_KEY[k]) + (n ? ' ' + n : '')} data-testid={'insp-tab-' + k} onClick={() => click(k)}><G n={TAB_ICON[k]} s={15} />{n ? <b className="bd nt" data-testid="insp-badge-notes">{n}</b> : null}</button>;
        })}
        <span className="grow" />
        <button type="button" className={'ib' + (st.pinned ? ' on' : '')} title={tr('ws.insp.pin')} aria-label={tr('ws.insp.pin')} aria-pressed={st.pinned ? 'true' : 'false'} data-testid="insp-pin" onClick={pin}><G n="pin" s={14} /></button>
        <button type="button" className="ib" title={tr('ws.insp.detach')} aria-label={tr('ws.insp.detach')} data-testid="insp-detach" onClick={detach}><G n="float" s={14} /></button>
        <button type="button" className="ib" title={tr('ws.insp.fold')} aria-label={tr('ws.insp.fold')} data-testid="insp-fold" onClick={() => P.patch('insp', { folded: true })}><G n="right" s={14} /></button>
        <button type="button" className="ib" title={tr('ws.nav.close')} aria-label={tr('ws.nav.close')} data-testid="insp-close" onClick={() => P.patch('insp', { open: false })}><G n="close" s={14} /></button>
      </div>
    </aside>
  );
}
