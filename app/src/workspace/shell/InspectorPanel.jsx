// Docked context inspector (U04): the chrome (pin, detach, fold, resize, icon column) in the main layout; its content, InspectorBody, is a lazy
// chunk loaded when the panel is first opened. Open with Alt+I.
import React, { lazy, useRef, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { G } from './glyphs.jsx';
import { usePanels, selectedIds } from './adapter.js';
import { LazyBody } from './LazyBody.jsx';
import { INSP_TABS, INSP_W, INSP_KEYS } from '../logic/panels.js';
import * as I from '../logic/inspector.js';

const InspectorBody = lazy(() => import('./InspectorBody.jsx'));
const TAB_ICON = { props: 'rows', why: 'help', notes: 'plan', agent: 'automation', loading: 'resources', tags: 'pin', expect: 'check' };
const TAB_KEY = { props: 'ws.insp.tab_props', why: 'ws.insp.tab_why', notes: 'ws.insp.tab_notes', agent: 'ws.insp.tab_agent', loading: 'ws.insp.tab_loading', tags: 'ws.insp.tab_tags', expect: 'ws.insp.tab_expect' };
export default function InspectorPanel({ app }) {
  const P = usePanels(), st = P.get('insp'), view = app.state.tab, mem = P.view('insp', view);
  const tab = INSP_TABS.includes(mem.tab) ? mem.tab : 'props', w = Math.max(INSP_W[0], Math.min(INSP_W[1], mem.w || st.w));
  const [live, setLive] = useState(null), startX = useRef(0);
  const ids = selectedIds(app), shown = st.pinned && st.pinId ? st.pinId : ids[0] || null;
  if (!st.open) return null;
  if (st.folded) {
    return (
      <button type="button" className="rail-stub ws-insp-strip" data-testid="insp-strip" title={tr('ws.insp.unfold')} aria-label={tr('ws.insp.unfold')} onClick={() => P.patch('insp', { folded: false })} style={{ width: 28 }}>
        <span>{'‹'}</span><span className="rail-stub-lbl">{tr('ws.insp.title').toUpperCase() + (shown ? ' · ' + shown : '')}</span>
      </button>
    );
  }
  const split = (e) => {
    e.preventDefault(); startX.current = e.clientX; const base = w; let cur = w;
    const mv = (ev) => { cur = Math.max(INSP_W[0], Math.min(INSP_W[1], base - (ev.clientX - startX.current))); setLive(cur); };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); setLive(null); P.patchView('insp', view, { tab, w: cur }); P.patch('insp', { w: cur }); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  const detach = () => { P.patch('insp', { open: false }); app.wsOpen('U04'); };
  const pin = () => P.patch('insp', st.pinned ? { pinned: false, pinId: '' } : { pinned: true, pinId: shown || '' });
  return (
    <aside className="ws-insp" style={{ width: live || w }} data-testid="insp-panel" aria-label={tr('ws.insp.title')} data-tab={tab}>
      <div className="ws-insp-split" onPointerDown={split} role="separator" aria-orientation="vertical" aria-label={tr('ws.insp.resize')} data-testid="insp-split" />
      <div className="ws-insp-main">
        <div className="ws-pan-hd">
          <span className="ttl">{tr(TAB_KEY[tab])}{shown ? ' · ' + shown : ''}</span>
          <button type="button" className={'ib' + (st.pinned ? ' on' : '')} title={tr('ws.insp.pin')} aria-label={tr('ws.insp.pin')} aria-pressed={st.pinned ? 'true' : 'false'} data-testid="insp-pin" onClick={pin}><G n="pin" s={14} /></button>
          <button type="button" className="ib" title={tr('ws.insp.detach')} aria-label={tr('ws.insp.detach')} data-testid="insp-detach" onClick={detach}><G n="float" s={14} /></button>
          <button type="button" className="ib" title={tr('ws.insp.fold')} aria-label={tr('ws.insp.fold')} data-testid="insp-fold" onClick={() => P.patch('insp', { folded: true })}><G n="right" s={14} /></button>
          <button type="button" className="ib" title={tr('ws.nav.close')} aria-label={tr('ws.nav.close')} data-testid="insp-close" onClick={() => P.patch('insp', { open: false })}><G n="close" s={14} /></button>
        </div>
        <div className="ws-insp-body"><LazyBody name={tr('ws.insp.title')}><InspectorBody app={app} tab={tab} shownId={st.pinned && st.pinId ? st.pinId : null} /></LazyBody></div>
      </div>
      <div className="ws-insp-icons" role="tablist" aria-orientation="vertical">
        {INSP_TABS.map((k, i) => {
          const key = Object.keys(INSP_KEYS).find(x => INSP_KEYS[x] === k), n = k === 'notes' && shown ? I.notesOf(app.wsApi().ext('U04'), shown).length : 0;
          return <button type="button" key={k} role="tab" className={'ib' + (tab === k ? ' on' : '')} aria-selected={tab === k ? 'true' : 'false'} title={tr(TAB_KEY[k]) + (key ? ' \u00b7 Ctrl+Alt+' + key : '')} aria-label={tr(TAB_KEY[k]) + (n ? ' ' + n : '')} data-testid={'insp-tab-' + k} onClick={() => P.patchView('insp', view, { tab: k })}><G n={TAB_ICON[k]} s={15} />{n ? <b className="bd nt" data-testid="insp-badge-notes">{n}</b> : null}</button>;
        })}
      </div>
    </aside>
  );
}
