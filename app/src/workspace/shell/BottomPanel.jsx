// Docked bottom panel (U05): the dock chrome (tab strip with badges, panel menu, snap heights, maximise, resize) under the main view; its content,
// BottomBody, is a lazy chunk loaded when the dock is first opened. Ctrl+J toggles it; the open tab and the height are remembered per main view.
import React, { lazy, useRef, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { G } from './glyphs.jsx';
import { usePanels, overloadDays } from './adapter.js';
import { problemsOf } from './problemsFeed.js';
import { useRuns } from './runs.js';
import { LazyBody } from './LazyBody.jsx';
import { BOTTOM_KEYS, chordTab } from './keys.js';
import { BOTTOM_TABS, BOTTOM_MIN, SNAPS, snapBottom, resetBottom, nextHeight } from '../logic/panels.js';
import * as PB from '../logic/problems.js';
import * as I from '../logic/inspector.js';

const BottomBody = lazy(() => import('./BottomBody.jsx'));
const TAB_KEY = { pred: 'ws.bp.tab_pred', succ: 'ws.bp.tab_succ', assign: 'ws.bp.tab_assign', report: 'ws.bp.tab_report', problems: 'ws.bp.tab_problems', log: 'ws.bp.tab_log', resources: 'ws.bp.tab_resources', eva: 'ws.bp.tab_eva', console: 'ws.bp.tab_console', notes: 'ws.bp.tab_notes' };
const KEY_OF = Object.fromEntries(Object.entries(BOTTOM_KEYS).map(([k, t]) => [t, 'Alt+Shift+' + k]));
const Badge = ({ n, tone, t }) => (n > 0 ? <b className={'bd ' + tone} data-testid={t}>{n}</b> : null);

function TabBadges({ id, pc, over, logN, notesN }) {
  if (id === 'problems') return <><Badge n={pc.error} tone="bad" t="bp-badge-errors" /><Badge n={pc.warn} tone="warn" t="bp-badge-warnings" /></>;
  if (id === 'resources') return <Badge n={over} tone="warn" t="bp-badge-overload" />;
  if (id === 'log') return <Badge n={logN} tone="nt" t="bp-badge-log" />;
  if (id === 'notes') return <Badge n={notesN} tone="nt" t="bp-badge-notes" />;
  return null;
}

export default function BottomPanel({ app }) {
  const P = usePanels(), st = P.get('bottom'), view = app.state.tab, mem = P.view('bottom', view);
  const runs = useRuns(app);   // records runs even while the dock is closed
  const [live, setLive] = useState(null), [menu, setMenu] = useState(false), host = useRef(null);
  if (!st.open) return null;
  const shown = BOTTOM_TABS.filter(t => !st.hidden.includes(t));
  const tab = shown.includes(mem.tab) ? mem.tab : shown[0], h = Math.max(BOTTOM_MIN, mem.h || st.h);
  const pc = PB.counts(problemsOf(app)), over = overloadDays(app);
  let logN = 0, notesN = 0;
  try { logN = app.histInfo ? app.histInfo().count | 0 : 0; notesN = I.notesOf(app.wsApi().ext('U05'), '_project').length; } catch { /* history or notes not ready */ }
  const hostH = () => { const el = host.current && host.current.parentElement; return el ? el.clientHeight : 800; };
  const setH = (px) => { const s = snapBottom(px, hostH()); P.patchView('bottom', view, { tab, h: s.h }); P.patch('bottom', { h: s.h, max: false }); };
  const drag = (e) => {
    if (e.button !== 0) return; e.preventDefault();
    const y0 = e.clientY, h0 = h; let cur = h0;
    const mv = (ev) => { const s = snapBottom(h0 + (y0 - ev.clientY), hostH()); cur = s.h; setLive({ h: s.h, snap: s.snap }); };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); setLive(null); P.patchView('bottom', view, { tab, h: cur }); P.patch('bottom', { h: cur }); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  return (
    <section className={'ws-bottom' + (st.max ? ' max' : '')} ref={host} style={st.max ? undefined : { height: live ? live.h : h }} data-testid="bp-panel" data-tab={tab} data-h={Math.round(live ? live.h : h)} aria-label={tr('ws.bp.title')}>
      <div className="ws-bp-grip" onPointerDown={drag} role="separator" aria-orientation="horizontal" aria-label={tr('ws.bp.resize')} title={tr('ws.bp.grip_hint')} data-testid="bp-grip" onDoubleClick={() => { const n = Math.abs(h - Math.round(hostH() / 2)) <= 18 && !st.max ? { max: true } : { max: false, h: Math.round(hostH() / 2) }; P.patch('bottom', n); if (n.h) P.patchView('bottom', view, { tab, h: n.h }); }}>{live && live.snap ? <span className="snap" data-testid="bp-snap">{live.snap}%</span> : null}</div>
      <div className="ws-bp-hd">
        <div className="ws-bp-tabs" role="tablist">
          {shown.map(k => <button type="button" key={k} role="tab" aria-selected={tab === k ? 'true' : 'false'} data-testid={'bp-tab-' + k} title={tr(TAB_KEY[k]) + ' · ' + KEY_OF[k] + ' · Ctrl+J ' + [...'0123456789'].find(d => chordTab(d) === k)} onClick={() => P.patchView('bottom', view, { tab: k })}>{tr(TAB_KEY[k])}<TabBadges id={k} pc={pc} over={over} logN={logN} notesN={notesN} /></button>)}
        </div>
        <div className="ws-bp-tools">
          <div style={{ position: 'relative' }}>
            <button type="button" className={'ib' + (menu ? ' on' : '')} title={tr('ws.bp.menu')} aria-label={tr('ws.bp.menu')} aria-haspopup="menu" aria-expanded={menu ? 'true' : 'false'} data-testid="bp-menu" onClick={() => setMenu(m => !m)}><G n="down" s={14} /></button>
            {menu ? (
              <div className="ws-ctx ws-bp-menu" role="menu" data-testid="bp-menu-list" onPointerDown={e => e.stopPropagation()}>
                {BOTTOM_TABS.map(k => <button type="button" role="menuitemcheckbox" aria-checked={!st.hidden.includes(k) ? 'true' : 'false'} key={k} data-testid={'bp-menu-' + k}
                  onClick={() => { const hid = st.hidden.includes(k) ? st.hidden.filter(x => x !== k) : [...st.hidden, k]; P.patch('bottom', { hidden: hid }); }}>
                  <span><i className="ck">{!st.hidden.includes(k) ? <G n="check" s={12} /> : null}</i>{tr(TAB_KEY[k])}</span><span className="kb">{KEY_OF[k]}</span></button>)}
                <div className="sep" />
                {[['row', 'ws.bp.follow_row'], ['cursor', 'ws.bp.follow_cursor']].map(([k, key]) => (
                  <button type="button" role="menuitemcheckbox" aria-checked={st.follow[k] ? 'true' : 'false'} key={k} data-testid={'bp-menu-follow-' + k} onClick={() => P.patch('bottom', { follow: { ...st.follow, [k]: !st.follow[k] } })}>
                    <span><i className="ck">{st.follow[k] ? <G n="check" s={12} /> : null}</i>{tr(key)}</span></button>))}
                <div className="sep" />
                {app.wsFeature && app.wsFeature('U05') ? <button type="button" role="menuitem" data-testid="bp-menu-float" onClick={() => { setMenu(false); P.patch('bottom', { open: false }); app.wsOpen('U05'); }}><span>{tr('ws.bp.float')}</span></button> : null}
                <button type="button" role="menuitem" data-testid="bp-menu-reset" onClick={() => { setMenu(false); P.patch('bottom', resetBottom()); }}><span>{tr('ws.bp.reset_dock')}</span></button>
                <button type="button" role="menuitem" data-testid="bp-menu-reset-views" onClick={() => { setMenu(false); P.patch('bottom', { byView: {} }); }}><span>{tr('ws.bp.reset_views')}</span></button>
                <div className="sep" /><button type="button" role="menuitem" data-testid="bp-menu-toggle" onClick={() => { setMenu(false); P.patch('bottom', { open: false }); }}><span>{tr('ws.bp.hide_dock')}</span><span className="kb">Ctrl+J</span></button>
              </div>
            ) : null}
          </div>
          {SNAPS.map(s => <button type="button" key={s} className="ib txt" title={tr('ws.bp.snap', { n: s })} aria-label={tr('ws.bp.snap', { n: s })} data-testid={'bp-snap-' + s} onClick={() => setH(Math.round(hostH() * s / 100))}>{s}</button>)}
          <button type="button" className={'ib' + (st.max ? ' on' : '')} title={st.max ? tr('ws.win.restore') : tr('ws.win.maximise')} aria-label={st.max ? tr('ws.win.restore') : tr('ws.win.maximise')} data-testid="bp-max" onClick={() => P.patch('bottom', { max: !st.max })}><G n={st.max ? 'restore' : 'max'} s={14} /></button>
          <button type="button" className="ib" title={tr('ws.nav.close')} aria-label={tr('ws.nav.close')} data-testid="bp-close" onClick={() => P.patch('bottom', { open: false })}><G n="close" s={14} /></button>
        </div>
      </div>
      <div className="ws-bp-body"><LazyBody name={tr('ws.bp.title')}><BottomBody app={app} tab={tab} runs={runs} /></LazyBody></div>
    </section>
  );
}
