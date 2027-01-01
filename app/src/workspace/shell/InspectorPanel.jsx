// Docked context inspector (U04), the mock's right dock (docs/prds/four-panel-layout-mock.html): nine panes (Filters, Display, Properties, Why?, Notes,
// Agent, Loading, Tags, Expectations) open side by side, each one folds to a strip, closes and resizes on its left edge; the icon rail on the right
// toggles them. The dock never takes more than 40 % of the window beside the 96 px the Gantt keeps: opening another pane folds the oldest to a strip.
// The content of a pane, InspectorBody, is a lazy chunk loaded when the first pane is opened. Open with Alt+I.
import React, { lazy, useEffect, useRef, useState } from 'react';
import { tr } from '../../i18n/index.ts';
import { openHelp } from '../../help/open.js';
import { G } from './glyphs.jsx';
import { usePanels, selectedIds } from './adapter.js';
import { LazyBody } from './LazyBody.tsx';
import DockAgentHead from '../../views/DockAgentHead.tsx';
import RailActions from '../quick/RailActions.tsx';
import { useBus } from '../components/useBus.js';
import { INSP_PANES, INSP_W, INSP_KEYS, PANE_FOLD, togglePane, fitPanes, paneW } from '../logic/panels.js';
import { dockCount } from '../logic/dockFilter.ts';
import * as I from '../logic/inspector.ts';
import { formatToolbarTip } from '../../onboarding/p6Tooltips.ts';

const InspectorBody = lazy(() => import('./InspectorBody.tsx'));
const SessionRail = lazy(() => import('../../views/SessionRail.tsx')); // home-hub SES-001: the Session rail, a chunk of its own (X-003); on Home it heads the right panel (owner 2026-11-03)
const PANE_ICON = { filters: 'filter', display: 'display', props: 'sliders', why: 'route', notes: 'note', agent: 'spark', loading: 'bars', tags: 'tag', expect: 'check' };
export const PANE_KEY = { filters: 'ws.insp.filters', display: 'ws.insp.display', props: 'ws.insp.tab_props', why: 'ws.insp.tab_why', notes: 'ws.insp.tab_notes', agent: 'ws.insp.tab_agent', loading: 'ws.insp.tab_loading', tags: 'ws.insp.tab_tags', expect: 'ws.insp.tab_expect' };
const OF_ACT = ['props', 'why', 'notes', 'loading', 'tags', 'expect']; // the panes about the selected activity: its id sits in the header
const BODY_ID = { props: 'insp-props', notes: 'insp-notes', expect: 'insp-expect', tags: 'insp-tags' };
export default function InspectorPanel({ app, v }) {
  const P = usePanels(), st = P.get('insp'), view = app.state.tab, mem = P.view('insp', view), [fdef] = useBus('filterDef', null);
  const focus = st.panes.includes(mem.tab) ? mem.tab : st.panes[st.panes.length - 1];
  const [live, setLive] = useState(null), [vw, setVw] = useState(typeof window === 'undefined' ? 1600 : window.innerWidth), [pmenu, setPmenu] = useState(null), startX = useRef(0), panesBtn = useRef(null);
  useEffect(() => { app._wsPanesMenu = () => setPmenu(cur => { if (cur) return null; const r = panesBtn.current && panesBtn.current.getBoundingClientRect(); return r ? { top: Math.max(8, Math.min(r.top, window.innerHeight - 580)), right: window.innerWidth - r.left + 6 } : { top: 200, right: 54 }; }); return () => { app._wsPanesMenu = null; }; }, [app]);
  useEffect(() => {
    if (!pmenu) return undefined;
    const off = (e) => { if (!e.target.closest || !e.target.closest('[data-testid="insp-panes-menu"], [data-testid="insp-panes"]')) setPmenu(null); }, esc = (e) => { if (e.key === 'Escape') setPmenu(null); };
    window.addEventListener('pointerdown', off); window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('pointerdown', off); window.removeEventListener('keydown', esc); };
  }, [pmenu]);
  useEffect(() => { const f = () => setVw(window.innerWidth); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  const avail = Math.max(0, Math.round((vw - 96) * 0.4)); // the mock's fit(): 40 % of the window less the 96 px the Gantt keeps
  const tabbed = st.tabbed, fold = tabbed ? [] : fitPanes(st, avail); // tabs: every open pane shares one column, so nothing folds
  useEffect(() => {
    if (!st.open || live || fold.join() === st.fold.join()) return;
    fold.filter(k => !st.fold.includes(k)).forEach(k => app.toastNote(tr('ws.dk.fit_note', { name: tr(PANE_KEY[k]) }))); // the mock's notice on an automatic fold
    P.patch('insp', { fold });
  });
  const ids = selectedIds(app), shown = st.pinned && st.pinId ? st.pinId : ids[0] || null;
  const notesN = shown ? I.notesOf(app.wsApi().ext('U04'), shown).length : 0, filtersN = dockCount(fdef);
  const [homeOn, setHomeOn] = useState(false), home = app.state.tab === 'home', open = st.open && (!home || homeOn); // Home shows the icon strip until a pane is picked there (owner 2026-11-03)
  const isOpen = (k) => open && st.panes.includes(k);
  // an open pane (folded or not) closes; a closed one opens as the newest, alone when the dock was closed (the mock: nothing else comes back with it)
  const click = (k) => { if (home && !homeOn) { setHomeOn(true); if (st.open && st.panes.includes(k)) { P.patchView('insp', view, { tab: k }); return; } } if (tabbed && isOpen(k) && k !== focus) { P.patchView('insp', view, { tab: k }); return; } if (isOpen(k)) { P.patch('insp', togglePane(st, k)); return; } if (!st.open) P.patch('insp', { panes: [k], fold: [] }); P.patchView('insp', view, { tab: k }); P.patch('insp', { open: true, folded: false }); };
  useEffect(() => { app._wsPaneToggle = (n) => click(INSP_PANES[n - 1]); return () => { app._wsPaneToggle = null; }; }); // Alt+1..9 from the keyboard (shell/keys.js): the same toggle as the rail button
  const icons = (
    <div className="ws-insp-icons" role="toolbar" aria-orientation="vertical" aria-label={tr('ws.insp.panes')}>
      {home ? <span className="srl-slot" data-testid="srail-slot" /> : null}
      {INSP_PANES.map(k => {
        // the dock seat owns the qualifier: every icon announces its word plus "(inspector)" so no two seats share a name
        const n = k === 'notes' ? notesN : k === 'filters' ? filtersN : 0, on = isOpen(k) && !fold.includes(k), name = tr(PANE_KEY[k]) + ' ' + tr('ws.insp.q_pane');
        const tip = formatToolbarTip('insp:' + k, isOpen(k) ? tr('ws.insp.open_close', { name }) : name);
        const aria = formatToolbarTip('insp:' + k, name + (n ? ' ' + n : ''));
        return <button type="button" key={k} className={'ib' + (on ? ' on' : isOpen(k) ? ' fold' : '')} aria-pressed={on ? 'true' : 'false'} aria-selected={k === focus ? 'true' : 'false'} title={tip} aria-label={aria} data-testid={'insp-tab-' + k} onClick={() => click(k)}><G n={PANE_ICON[k]} s={19} />{n ? <b className="bd nt" data-testid={'insp-badge-' + k}>{n}</b> : null}</button>;
      })}
      <span className="hr" />
      <button type="button" ref={panesBtn} className={'ib' + (pmenu ? ' on' : '')} title={formatToolbarTip('insp:panes', tr('ws.dk.panes_menu'))} aria-label={formatToolbarTip('insp:panes', tr('ws.insp.panes_short'))} aria-expanded={pmenu ? 'true' : 'false'} data-testid="insp-panes" onClick={() => app._wsPanesMenu && app._wsPanesMenu()}><G n="panes" s={19} /></button>
      <span className="fab-slot" data-testid="insp-fab-slot" />
      <span className="grow" />
      <RailActions app={app} />
      <button type="button" className="ib" title={formatToolbarTip('insp:help', tr('ws.dk.help'))} aria-label={formatToolbarTip('insp:help', tr('ws.dk.help'))} data-testid="insp-help" onClick={() => openHelp('help')}><G n="help" s={19} /></button>
      {pmenu ? <div className="ws-ctx ws-pmenu" role="menu" data-testid="insp-panes-menu" style={{ position: 'fixed', top: pmenu.top, right: pmenu.right }} onPointerDown={e => e.stopPropagation()}>
        <div className="hd">{tr('ws.insp.panes_cap')}</div>
        {INSP_PANES.map((k, i) => {
          const key = Object.keys(INSP_KEYS).find(x => INSP_KEYS[x] === k);
          return <button type="button" key={k} role="menuitemcheckbox" aria-checked={isOpen(k) ? 'true' : 'false'} title={tr('ws.dk.pm_keys', { n: i + 1 }) + (key ? ' · Ctrl+Alt+' + key : '')} data-testid={'insp-pm-' + k} onClick={() => { click(k); setPmenu(null); }}><span className="ck">{isOpen(k) ? <G n="check" s={13} /> : null}</span><G n={PANE_ICON[k]} s={14} /> {tr(PANE_KEY[k])}<span className="kb">{'Alt+' + (i + 1)}</span></button>;
        })}
        <hr />
        <button type="button" role="menuitemcheckbox" aria-checked={tabbed ? 'false' : 'true'} data-testid="insp-side" onClick={() => { P.patch('insp', { tabbed: !tabbed }); setPmenu(null); }}><span className="ck">{tabbed ? null : <G n="check" s={13} />}</span><G n="panes" s={14} /> {tr('ws.insp.side')}</button>
        {tabbed ? null : <button type="button" role="menuitem" data-testid="insp-fold-all" onClick={() => { P.patch('insp', { open: true, folded: false, fold: st.panes.slice() }); setPmenu(null); }}><G n="chevr" s={14} /> {tr('ws.insp.fold_all')}</button>}
        <button type="button" role="menuitem" data-testid="insp-close" onClick={() => { P.patch('insp', { open: false }); setPmenu(null); }}><G n="x" s={14} /> {tr('ws.insp.close_all')}</button>
        {st.open ? <>
          <hr />
          <button type="button" role="menuitemcheckbox" aria-checked={st.pinned ? 'true' : 'false'} data-testid="insp-pin" onClick={() => { P.patch('insp', st.pinned ? { pinned: false, pinId: '' } : { pinned: true, pinId: shown || '' }); setPmenu(null); }}><span className="ck">{st.pinned ? <G n="check" s={13} /> : null}</span><G n="pin" s={14} /> {tr('ws.insp.pin')}</button>
          <button type="button" role="menuitem" data-testid="insp-detach" onClick={() => { P.patch('insp', { open: false }); setPmenu(null); app.wsOpen('U04'); }}><span className="ck" /><G n="float" s={14} /> {tr('ws.insp.detach')}</button>
        </> : null}
      </div> : null}
    </div>
  );
  // Home: the Session rail on top of the right panel, the picked panes under it
  const homeCol = (main) => (home ? <div className={'ws-insp-home' + (main ? ' has-panes' : '')} data-testid="insp-home">
    <React.Suspense fallback={null}><SessionRail app={app} v={v} width={vw} inline /></React.Suspense>
    {main ? <div className="ws-insp-row">{main}</div> : null}
  </div> : main);
  if (!open) return <aside className="ws-insp ws-insp-closed" data-testid="insp-panel" aria-label={tr('ws.insp.title')}>{homeCol(null)}{icons}</aside>;
  const wOf = (k) => (live && live.k === k ? live.w : tabbed ? st.w : paneW(st, k));
  const split = (k) => (e) => {
    e.preventDefault(); startX.current = e.clientX; const base = wOf(k); let cur = base;
    const mv = (ev) => { cur = Math.max(INSP_W[0], Math.min(INSP_W[1], base - (ev.clientX - startX.current))); setLive({ k, w: cur }); };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); setLive(null); P.patch('insp', tabbed ? { w: cur } : { pw: { ...st.pw, [k]: cur } }); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  const unfold = (k) => P.patchView('insp', view, { tab: k }); // brings it back as the newest pane (the oldest folds if there is no room)
  const order = INSP_PANES.filter(k => st.panes.includes(k)), firstOpen = tabbed ? focus : order.find(k => !fold.includes(k));
  const pinned = st.pinned && st.pinId ? st.pinId : null, one = !!shown && (ids.length <= 1 || !!pinned) && !!app.project && app.project.activities.some(a => a.id === shown); // a body shows an activity only for one selection
  const tabKey = (e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return; e.preventDefault(); const n = order[(order.indexOf(e.currentTarget.dataset.k) + d + order.length) % order.length]; unfold(n); e.currentTarget.parentNode.querySelector('[data-k="' + n + '"]').focus(); };
  const rest = !st.byView[view] && order.every(k => k === 'props' || k === 'agent'); // the dock as it starts, nothing picked on this screen: b1-screens.css may hide an empty Properties
  const panes = (tabbed ? [focus] : order).map(k => (fold.includes(k) ? ( // tabs: only the front pane is mounted, so a hidden pane costs nothing and no control exists twice
        <button type="button" key={k} className="ws-insp-fstrip" data-testid={'insp-fstrip-' + k} title={tr('ws.insp.unfold_pane', { name: tr(PANE_KEY[k]) })} aria-label={tr('ws.insp.unfold_pane', { name: tr(PANE_KEY[k]) })} onClick={() => unfold(k)}>
          <G n={PANE_ICON[k]} s={16} /><span className="lbl">{tr(PANE_KEY[k])}</span><span className="ch"><G n="chevl" s={14} /></span>
        </button>
      ) : (
        <div key={k} role="region" className={'ws-insp-pane' + (k === focus ? ' focus' : '')} style={tabbed ? undefined : { width: wOf(k) }} data-testid={'insp-pane-' + k} aria-label={tr(PANE_KEY[k])}>
          <div className="ws-insp-split" onPointerDown={split(k)} role="separator" aria-orientation="vertical" aria-label={tr('ws.insp.resize')} data-testid={k === firstOpen ? 'insp-split' : 'insp-split-' + k} />
          <div className="ws-pan-hd">
            <div className="ttl">{tabbed ? null : <G n={PANE_ICON[k]} s={15} />}{tabbed ? null : tr(PANE_KEY[k])}{OF_ACT.includes(k) && one ? <em>{shown}</em> : null}</div>
            {k === 'agent' ? <DockAgentHead app={app} /> : null}
            {tabbed ? null : <button type="button" className="ib" title={tr('ws.dk.fold')} aria-label={tr('ws.dk.fold')} data-testid={'insp-pane-fold-' + k} onClick={() => P.patch('insp', { fold: [...fold.filter(x => x !== k), k] })}><G n="chevr" s={14} /></button>}
            <button type="button" className="ib" title={tr('ws.dk.close')} aria-label={tr('ws.dk.close')} data-testid={'insp-pane-close-' + k} onClick={() => P.patch('insp', togglePane(st, k))}><G n="x" s={14} /></button>
          </div>
          <div className={'ws-insp-body' + (k === 'agent' ? ' agent' : '')} data-testid={one ? BODY_ID[k] : undefined}><LazyBody name={tr('ws.insp.title')}><InspectorBody app={app} v={v} tab={k} shownId={pinned} primary={k === focus} docked /></LazyBody></div>
        </div>
      )));
  return (
    <aside className="ws-insp" data-testid="insp-panel" aria-label={tr('ws.insp.title')} data-tab={focus} data-panes={order.join(',')} data-mode={tabbed ? 'tabs' : 'side'}>
      {homeCol(tabbed ? (
        <div className="ws-insp-col" data-rest={rest ? '' : undefined} style={{ width: wOf(focus) }}>
          <div className="ws-dtabs" role="tablist" aria-label={tr('ws.insp.panes')}>
            {order.map(k => <button type="button" key={k} role="tab" data-k={k} className="ws-dtab" aria-selected={k === focus ? 'true' : 'false'} tabIndex={k === focus ? 0 : -1} data-testid={'insp-dtab-' + k} onClick={() => unfold(k)} onKeyDown={tabKey}><G n={PANE_ICON[k]} s={13} />{tr(PANE_KEY[k])}</button>)}
          </div>
          {panes}
        </div>
      ) : panes)}
      {icons}
    </aside>
  );
}
