// The workspace window host (U02): wraps the main view area of the App and renders state.ws around it. Docked zones (left, right,
// bottom) reflow the main view; centre tabs sit over it behind a tab strip; floats live in a layer over the whole workspace.
// Dragging a title shows dock hints and the dock / tab target preview, otherwise the window floats freely (no snapping); Esc cancels. Pure geometry: logic/dock.js.
import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import './ws.css';
import { FEATURES } from './features.js';
import * as D from './logic/dock.js';
import * as SH from './logic/shell.js';
import { tr, addStrings } from '../i18n/index.js';
import * as HP from './logic/homePane.js';
import { tabKindBadge, clampSplitWidth } from './logic/homeWorkTabs.js';
import hubStrings from '../i18n/ws/hub.json' with { type: 'json' };
import LazyWindow from './LazyWindow.jsx';
import { isFocusTab } from './logic/focusTabs.js';
import { savedSpiderActive } from '../analysis/gantt/spiderView.ts';
import { Icon } from './icons.jsx';
import { LeftRailHost } from './shell/LeftRail.jsx';
import { FavStar } from './shell/Favs.jsx';
import WindowHelpPopover from '../onboarding/WindowHelpPopover.jsx';
import InspectorPanel from './shell/InspectorPanel.jsx';
import BottomPanel from './shell/BottomPanel.jsx';
import { OPEN_EVENT } from './open.js';
import UnsavedPrompt from './shell/UnsavedPrompt.jsx';
import UnsavedBanner from './quick/UnsavedBanner.jsx';
import BenchmarkDialog from '../views/BenchmarkDialog.tsx';
import { runAct } from './shell/barActions.ts';
import { useUiMode } from './shell/useUiMode.js';
import { usesCenterWindowMenu } from './logic/viewTabs.ts';
const HomePanePlus = React.lazy(() => import('./HomePanePlus.jsx')); // HOD-023: loads with the first work pane
import { getPanels, toggleMaximise } from './logic/panels.js';
import { isP6ClassicActive, isP6ChromeClassic } from './logic/ganttPanes.js';
import * as HN from './logic/headerNav.js';
import { openDemoProject } from '../projects/demo.ts';
import { onRuntimeChange } from './registry.js';
import { watchEngineRules } from '../plugins/engineList.js';

addStrings(hubStrings); // home-hub: the work pane strings (tiny, so they ride with the host)

const ZONE_LABEL = { left: 'ws.win.dock_left', right: 'ws.win.dock_right', bottom: 'ws.win.dock_bottom', center: 'ws.win.dock_center' };
const HINT_ICON = { left: 'left', right: 'right', bottom: 'down', center: 'tabs' };

function targetLabel(t) {
  if (!t) return '';
  if (t.kind === 'dock') return tr('ws.win.drop_' + t.zone);
  if (t.kind === 'half') return tr('ws.win.drop_half_' + t.side);
  if (t.kind === 'quarter') return tr('ws.win.drop_quarter');
  if (t.kind === 'max') return tr('ws.win.drop_max');
  if (t.kind === 'tab') return tr('ws.win.drop_tab');
  return '';
}

function DockMenu({ app, g, onClose }) {
  const item = (zone) => (
    <button type="button" key={zone} data-testid={'ws-dockto-' + g.active + '-' + zone} onClick={() => { onClose(); app.wsDock(g.gid, zone); }}>
      {tr(ZONE_LABEL[zone])}{g.mode === 'dock' && g.zone === zone ? <small>{tr('ws.shell.on')}</small> : null}
    </button>
  );
  return (
    <div className="ws-dockmenu" role="menu" onPointerDown={e => e.stopPropagation()}>
      {D.ZONES.map(item)}
      {g.mode === 'dock' ? <button type="button" data-testid={'ws-dockto-' + g.active + '-float'} onClick={() => { onClose(); app.wsDrop(g.gid, { kind: 'float' }); }}>{tr('ws.win.float')}</button> : null}
    </div>
  );
}

// home-hub HUB-007: on Home, a feature that works on a schedule shows why it is empty instead of the built-in sample
const needsOpen = (app, id) => HP.showsNeeds(app.wsFeature(id), app.state && app.state.datasetKey, app.project);
function NeedsSchedule({ app, name, id }) {
  const [busy, setBusy] = useState(false);
  const rows = (app.state && app.state.projRows ? app.state.projRows : []).slice(0, 3);
  const reopen = (ok) => { if (ok && app.wsOpen) setTimeout(() => app.wsOpen(id), 80); };
  const useDemo = () => {
    if (busy) return;
    setBusy(true);
    openDemoProject(app, { key: 'demo-riv' }).then(reopen).finally(() => setBusy(false));
  };
  const openRow = (p) => {
    if (busy || !app.projOpen) return;
    setBusy(true);
    Promise.resolve(app.projOpen(p)).then(reopen).finally(() => setBusy(false));
  };
  return (
    <div className="ws-needs" role="status" data-testid={'ws-needs-' + id}>
      <b>{tr('ws.hub.needs_title')}</b>
      <span>{tr('ws.hub.needs_text', { name })}</span>
      <div className="ws-needs-act">
        <button type="button" className="btn primary sm" data-testid={'ws-needs-demo-' + id} disabled={busy} onClick={useDemo}>{busy ? tr('ws.hub.needs_loading') : tr('ws.hub.needs_demo')}</button>
        <button type="button" className="btn sm" data-testid={'ws-needs-open-' + id} onClick={() => app.setState({ tab: 'projects', menu: null })}>{tr('ws.hub.needs_open')}</button>
      </div>
      {rows.length ? (
        <div className="ws-needs-rec">
          <small>{tr('ws.hub.needs_recent')}</small>
          <div className="ws-needs-list">
            {rows.map(p => <button key={p.id} type="button" className="btn ghost sm" data-testid={'ws-needs-proj-' + p.id} disabled={busy} onClick={() => openRow(p)}>{p.name}</button>)}
          </div>
        </div>
      ) : null}
    </div>
  );
}
// HUB-005: keys on a pane tab (Left / Right / Delete / Esc), the rules in logic/homePane.js
const focusComposer = () => { const t = document.querySelector('[data-testid="home-cmp-text"]'); if (t) t.focus(); };
function paneKey(app, g, e) {
  const r = HP.tabKey(e, g.keys, g.active);
  if (!r) return;
  e.preventDefault(); e.stopPropagation();
  if (r.to) { app.wsSetActive(g.gid, r.to); setTimeout(() => { const b = document.querySelector('[data-testid="ws-tab-' + r.to + '"]'); if (b) b.focus(); }, 0); }
  else if (r.close) app.wsClose(r.close);
  else if (r.composer) focusComposer();
}

const HP_VIEWS = [['full', 0], ['1280', 1280], ['820', 820], ['390', 390]];
const HP_ZOOMS = [75, 100, 125];

const F203_TAB = {
  gantt: { tag: 'GANTT', tone: 'scr', lbl: 'ws.home.od.view_gantt_full' },
  data: { tag: 'TABLE', tone: 'scr', lbl: 'ws.home.od.view_data_full' },
  dash: { tag: 'DASH', tone: 'scr', lbl: 'ws.home.od.view_dash_full' },
  sim: { tag: 'SIM', tone: 'scr', lbl: 'ws.home.od.view_sim_full' },
};

function WinFrame({ app, ws, g, style, cls = '', strip = true, dragging, onTitleDown, grips }) {
  const [menu, setMenu] = useState(false);
  const [hpView, setHpView] = useState('full');
  const [hpZoom, setHpZoom] = useState(100);
  const focused = g.keys.includes(ws.focus);
  const api = app.wsApi();
  const f203v = app.state && app.state.f203View && F203_TAB[app.state.f203View];
  const name = (k) => (ws.wins[k].id === 'F203' && f203v ? tr(f203v.lbl) : app.wsFeatureName(ws.wins[k].id));
  const act = ws.wins[g.active];
  const isHome = g.zone === 'home';
  const many = strip && (g.keys.length > 1 || isHome);
  const showSub = isHome && act && act.id !== 'F202' && act.id !== 'F203';
  const vpW = (HP_VIEWS.find(v => v[0] === hpView) || HP_VIEWS[0])[1], zf = hpZoom / 100;
  const stageStyle = showSub && (vpW || hpZoom !== 100)
    ? { width: vpW ? vpW + 'px' : (100 / zf) + '%', height: (100 / zf) + '%', transform: 'scale(' + zf + ')', transformOrigin: '0 0' }
    : undefined;
  const btn = (testid, label, icon, onClick, x) => (
    <button type="button" className={'ws-tbtn' + (x ? ' x' : '')} data-testid={testid + '-' + g.active} title={label} aria-label={label} onClick={onClick}><Icon n={icon} s={13} /></button>
  );
  return (
    <div className={'ws-win' + (focused ? ' focused' : '') + (g.max ? ' max' : '') + (dragging ? ' dragging' : '') + cls} style={style} data-ws-gid={g.gid}
      data-testid={'ws-win-' + g.active} data-mode={g.max ? 'max' : g.mode} data-zone={g.zone || ''} role={g.mode === 'float' || g.max ? 'dialog' : 'region'}
      aria-label={name(g.active)} tabIndex={-1} onPointerDownCapture={() => { if (ws.focus !== g.active) app.wsFocus(g.active); }}>
      <div className="ws-title" data-ws-title={g.gid} title={tr('ws.win.title_hint')} onPointerDown={e => onTitleDown(e, g, null)} onDoubleClick={e => { if (!e.target.closest('button')) app.wsToggleMax(g.gid); }}>
        <span className="grip" />
        {many ? (
          <div className="ws-tabs" role="tablist">
            {g.keys.map(k => {
              const b = isHome ? (ws.wins[k].id === 'F203' && f203v ? { tag: f203v.tag, tone: f203v.tone } : tabKindBadge(ws.wins[k].id)) : null;
              return (
                <button type="button" key={k} role="tab" className={'ws-tab' + (isHome && ws.wins[k].id === 'F202' ? ' is-pinned' : '')} aria-selected={k === g.active ? 'true' : 'false'} data-testid={'ws-tab-' + k}
                  onClick={() => app.wsSetActive(g.gid, k)} onPointerDown={e => { e.stopPropagation(); onTitleDown(e, g, k); }}
                  onAuxClick={e => { if (e.button === 1) { e.preventDefault(); app.wsClose(k); } }} onMouseDown={e => { if (e.button === 1) e.preventDefault(); }}
                  onKeyDown={isHome ? e => paneKey(app, g, e) : undefined}>
                  {b ? <span className={'hp-kind is-' + b.tone}>{b.tag}</span> : null}
                  <span className="lbl">{name(k)}</span>
                  <span className="fid" data-testid={'ws-tab-fid-' + k}>{ws.wins[k].id}</span>
                  <span className="tx" title={tr('ws.win.close_tab', { name: name(k) })} onClick={e => { e.stopPropagation(); app.wsClose(k); }} onPointerDown={e => e.stopPropagation()}>×</span>
                </button>
              );
            })}
          </div>
        ) : (
          <><span className="nm">{name(g.active)}</span><span className="fid" data-testid={'ws-win-fid-' + g.active}>{act.id}</span></>
        )}
        {isHome ? <React.Suspense fallback={null}><HomePanePlus app={app} /></React.Suspense> : null}
        <span className="sp" />
        {isHome ? <button type="button" className="hp-act-btn" data-testid="ws-home-browser" title={tr('ws.home.od.pane_browser_tip')} onClick={() => app.wsOpen('F203')}>{tr('ws.home.od.pane_browser')}</button> : null}
        <WindowHelpPopover app={app} featureId={act.id} feature={app.wsFeature && app.wsFeature(act.id)} winKey={g.active} />
        <FavStar app={app} item={act.id} name={name(g.active)} testid={'ws-fav-star-' + g.active} />
        <div style={{ position: 'relative', display: 'flex' }}>
          <button type="button" className="ws-tbtn txt" data-testid={'ws-dock-' + g.active} aria-haspopup="menu" aria-expanded={menu ? 'true' : 'false'} title={tr('ws.win.dock')} aria-label={tr('ws.win.dock')} onClick={() => setMenu(m => !m)}>
            <Icon n="dock" s={13} /><Icon n="down" s={9} />
          </button>
          {menu ? <DockMenu app={app} g={g} onClose={() => setMenu(false)} /> : null}
        </div>
        {g.mode === 'dock' && !g.max ? btn('ws-float', isHome ? tr('ws.home.od.pane_popout') : tr('ws.win.float'), 'float', () => (g.zone === 'home' ? app.wsFloat(g.active) : app.wsDrop(g.gid, { kind: 'float' }))) : null}
        {g.mode === 'float' && !g.max ? btn('ws-min', tr('ws.win.minimise'), 'min', () => app.wsMin(g.gid, true)) : null}
        {btn('ws-max', g.max ? tr('ws.win.restore') : tr('ws.win.maximise'), g.max ? 'restore' : 'max', () => app.wsToggleMax(g.gid))}
        {btn('ws-close', tr('ws.win.close'), 'close', () => app.wsClose(g.active), true)}
      </div>
      {showSub ? (
        <div className="hp-sub" data-testid="hp-sub">
          <span className="hp-route"><i className="hp-kind is-scr">{act.id}</i>{name(g.active)}</span>
          <span className="hp-sub-sp" />
          <span className="home-seg" role="group" aria-label={tr('ws.home.od.web_view')}>
            {HP_VIEWS.map(([k]) => <button key={k} type="button" aria-pressed={hpView === k} data-testid={'hp-view-' + k} onClick={() => setHpView(k)}>{k === 'full' ? tr('ws.home.od.web_full') : k}</button>)}
          </span>
          <span className="home-seg" role="group" aria-label={tr('ws.home.od.web_zoom')}>
            {HP_ZOOMS.map(k => <button key={k} type="button" aria-pressed={hpZoom === k} data-testid={'hp-zoom-' + k} onClick={() => setHpZoom(k)}>{k}%</button>)}
          </span>
        </div>
      ) : null}
      <div className={'ws-body' + (stageStyle ? ' hp-scaled' : '')}>
        {g.keys.map(k => (
          <div className="ws-pane" key={k} hidden={k !== g.active} data-testid={'ws-pane-' + k} style={k === g.active ? stageStyle : undefined}>
            {isHome && needsOpen(app, ws.wins[k].id) ? <NeedsSchedule app={app} name={name(k)} id={ws.wins[k].id} /> : <LazyWindow feature={app.wsFeature(ws.wins[k].id)} api={api} props={ws.wins[k].props}
              win={{ key: k, id: ws.wins[k].id, gid: g.gid, mode: g.max ? 'max' : g.mode, zone: g.zone, focused: ws.focus === k, active: k === g.active }}
              close={() => app.wsClose(k)} />}
          </div>
        ))}
      </div>
      {grips}
    </div>
  );
}

// home-hub HUB-001 / 004 / 006: the work pane on the right of Home. Collapsed it is a strip with its show button; below 1100 px it slides over
// the page with a scrim, and Esc or a click on the scrim collapses it (the tabs stay).
function HomePaneDock({ app, g, width, hostW, frame, onSplitDown }) {
  const [railW, setRailW] = useState(0); // the Session rail sits in the right edge slot; the pane overlays when Home would keep under 600 px
  useEffect(() => {
    const el = document.querySelector('.ws-edge-slot[data-edge="right"]'), insp = document.querySelector('[data-testid="insp-panel"]'); // the Inspector strip takes room too
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const size = () => setRailW(el.offsetWidth + (insp ? insp.offsetWidth : 0));
    const ro = new ResizeObserver(size); ro.observe(el); if (insp) ro.observe(insp); size();
    return () => ro.disconnect();
  }, []);
  const over = HP.overlay(hostW || (typeof window === 'undefined' ? 1528 : window.innerWidth), width, railW);
  const shut = () => { app.wsMin(g.gid, true); focusComposer(); };
  if (g.min) {
    return (
      <div className="ws-dock hpane shut" data-testid="ws-dock-home" data-shut="1">
        <button type="button" className="ws-tbtn" data-testid="ws-home-show" aria-expanded="false" title={tr('ws.hub.show')} aria-label={tr('ws.hub.show')} onClick={() => app.wsMin(g.gid, false)}><Icon n="left" s={13} /></button>
      </div>
    );
  }
  const w = over ? HP.overlayWidth(width, hostW || window.innerWidth) : width;
  return (
    <>
      {over ? <button type="button" className="ws-scrim" data-testid="ws-home-scrim" aria-label={tr('ws.hub.close_scrim')} onClick={shut} /> : null}
      <div className={'ws-dock hpane' + (over ? ' ovl' : '')} style={{ width: w }} data-testid="ws-dock-home" data-overlay={over ? '1' : '0'} role="complementary" aria-label={tr('ws.hub.pane')}
        onKeyDown={e => { if (e.key === 'Escape' && !SH.escOwned(e.target)) { e.preventDefault(); e.stopPropagation(); if (over) shut(); else focusComposer(); } }}>
        <div className="ws-split" data-testid="ws-home-split" onPointerDown={e => onSplitDown(e, 'home')}
          onDoubleClick={() => app.wsDockSize('home', clampSplitWidth(Math.round((hostW || window.innerWidth) * 0.58), hostW || window.innerWidth))} />
        {frame(g)}
        <button type="button" className="ws-tbtn ws-home-hide" data-testid="ws-home-hide" aria-expanded="true" title={tr('ws.hub.hide')} aria-label={tr('ws.hub.hide')} onClick={shut}><Icon n="right" s={13} /></button>
      </div>
    </>
  );
}

export default function WindowHost({ app, v, children }) {
  const layerRef = useRef(null), hostRef = useRef(null);
  const [drag, setDrag] = useState(null);
  const [split, setSplit] = useState(null);
  const dragRef = useRef(null); // the live drag (source of truth); `drag` state only re-renders the preview
  const vRef = useRef(v); vRef.current = v; app._wsLastV = v;
  const listeners = useRef(null);
  if (!app._wsFeatureList) app.wsSetFeatureList(FEATURES);
  // dev server only: UI tests register temporary descriptors (scripts/test-ws-w1-ui.mjs); never in a build
  if (import.meta.env && import.meta.env.DEV && typeof window !== 'undefined') { window.__wsApp = app; window.__wsReact = React; }
  // floats may go anywhere in the browser viewport, over the header rows too (Spider style); the layer itself keeps the workspace box
  app._wsHostSize = () => {
    const el = hostRef.current;
    if (!el || !el.clientWidth) return null;
    const r = el.getBoundingClientRect(), de = document.documentElement;
    return { w: el.clientWidth, h: el.clientHeight, bounds: { x0: -r.left, y0: -r.top, x1: de.clientWidth - r.left, y1: de.clientHeight - r.top } };
  };
  const ws = app.state.ws || D.emptyWs();
  const pkey = app.wsProjectKey();

  useEffect(() => { app.wsLoadFor(pkey); }, [pkey]);
  // the screen last used in each header group (Alt+Shift+1..6 reopens it)
  useEffect(() => { const P = getPanels(), last = P.get('header').last, n = HN.rememberLast(last, app.state.tab); if (n !== last && n[HN.groupOf(app.state.tab)] !== last[HN.groupOf(app.state.tab)]) P.patch('header', { last: n }); }, [app.state.tab]);
  // browser unload guard while dirty (F02 SP-04-10) and the tab name the unsaved prompt lists
  useEffect(() => { app.wsInstallUnloadGuard(); }, []);
  // PLG-003 / PLG-011: installed extensions register their x: windows and commands after the first paint (a lazy chunk; with none installed
  // nothing changes); PLG-031: their engine rules follow the same registry (engineList.js watchEngineRules)
  useEffect(() => {
    let stop = null, gone = false;
    const off = onRuntimeChange((e) => app.wsRuntimeChanged(e));
    import('../plugins/extBoot.js').then(m => m.bootAll(app)).then(b => { const offRules = watchEngineRules(app, b.registry), all = () => { b.off(); offRules(); }; if (gone) all(); else stop = all; }).catch(() => { /* no extension store (blocked storage): the app runs without extensions */ });
    return () => { gone = true; off(); if (stop) stop(); };
  }, []);
  app._wsTabMap = () => Object.fromEntries([...((vRef.current && vRef.current.mainTabs) || []), ...((vRef.current && vRef.current.labTabs) || [])].map(t => [t.key, t]));
  app._wsTabLabel = () => { const cur = [...((vRef.current && vRef.current.mainTabs) || []), ...((vRef.current && vRef.current.labTabs) || [])].find(t => t.on); return cur ? cur.label : ''; };

  // Spider-style window title: '<View> - <code> [<version>] - <name> - There are N activities in the project'
  useEffect(() => {
    try {
      const info = app.state.ready ? app.wsShellInfo() : null, tabs = [...(v.mainTabs || []), ...(v.labTabs || [])], cur = tabs.find(t => t.on);
      document.title = info ? SH.windowTitle({ view: cur && cur.label, code: info.code, version: info.version, name: info.name, count: info.count }) : 'Solvarium';
    } catch { /* title is cosmetic */ }
  });

  // The workspace shrank (window resize): floats come back inside.
  // The layer is position: fixed (so floats escape the workspace clip and sit over the header) and placed on the workspace box.
  const [box, setBox] = useState(null);
  const hostH = box ? box.height : 0; // UX-01: the bottom dock never takes the main view's last MAIN_MIN pixels
  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return undefined;
    const sync = () => {
      const r = el.getBoundingClientRect();
      setBox(b => (b && b.left === r.left && b.top === r.top && b.width === r.width && b.height === r.height ? b : { left: r.left, top: r.top, width: r.width, height: r.height }));
      const s = app.state.ws, h = app.wsHostSize(), B = h.bounds;
      if (s && B && s.groups.some(g => g.mode === 'float' && (g.x < B.x0 || g.y < B.y0 || g.x + g.w > B.x1 || g.y + g.h > B.y1))) app.wsFitHost();
    };
    sync();
    window.addEventListener('resize', sync);
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(sync);
    if (ro) ro.observe(el);
    return () => { window.removeEventListener('resize', sync); if (ro) ro.disconnect(); };
  }, []);

  // Open requests from outside the App instance (Projects home, rails): workspace/open.js
  useEffect(() => {
    const onOpen = (e) => { const d = e.detail || {}; if (d.id) app.wsOpen(d.id, d.props); };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);

  const endDrag = () => {
    const l = listeners.current;
    if (l) { window.removeEventListener('pointermove', l.move); window.removeEventListener('pointerup', l.up); window.removeEventListener('pointercancel', l.up); }
    listeners.current = null;
    setDrag(null); setSplit(null);
  };

  // Keyboard: F2 / Ctrl+Alt+U Project Window, F11 Main window, F6 views, Alt(+Shift)+arrows snap, Ctrl+Alt+n focus, Alt+Shift+Enter maximise, Esc.
  useEffect(() => {
    const onKey = (e) => {
      if (app.wsBindKey && app.wsBindKey(e)) return; // a key combination bound to a script (S-03)
      const a = SH.matchShellKey(e);
      if (!a) return;
      const st = app.state, cur = st.ws || D.emptyWs();
      const g = cur.focus ? D.groupOf(cur, cur.focus) : null;
      const frame = g ? document.querySelector('[data-ws-gid="' + g.gid + '"]') : null;
      const el = document.activeElement, inFrame = !!(frame && el && frame.contains(el)), idle = !el || el === document.body;
      if (a === 'esc') {
        if (dragRef.current) { e.preventDefault(); endDrag(); return; }
        if (st.menu || st.exportOpen || st.twOpen) { app.setState({ menu: null, exportOpen: false, twOpen: false }); return; } // Esc closes every popover
        if (SH.escOwned(el)) return; // a text field, menu or modal keeps its own Esc
        const top = SH.topFloatKey(cur);
        if (top) { e.preventDefault(); app.wsClose(top); return; } // the topmost floating window, wherever the focus is
        if (!g || !g.max) return;
        if (!inFrame && !idle) return;
        e.preventDefault(); app.wsClose(g.active); return;
      }
      if (a === 'project-window') {
        e.preventDefault();
        const k = app.wsKeyOf('U01');
        if (k && cur.focus === k) app.wsClose(k); else app.wsOpen('U01');
        return;
      }
      if (a === 'next-view' || a === 'prev-view') {
        const tabs = ((vRef.current && vRef.current.mainTabs) || []).map(t => t.key);
        if (!tabs.length) return;
        e.preventDefault(); app.setState({ tab: SH.cycleTab(tabs, st.tab, a === 'next-view' ? 1 : -1), menu: null }); return;
      }
      if (a.startsWith('snap-')) {
        if (!g || (!e.shiftKey && !inFrame)) return;
        e.preventDefault(); app.wsKeySnap(a.slice(5)); return;
      }
      if (a.startsWith('focus-')) {
        const pn = getPanels(), tg = SH.focusTarget(Number(a.slice(6)), D.visibleOrder(cur), SH.panelOrder({ nav: pn.get('nav').open && !pn.get('nav').folded, insp: pn.get('insp').open && !pn.get('insp').folded, bottom: pn.get('bottom').open }));
        if (!tg) return;
        e.preventDefault();
        if (tg.kind === 'panel') { // the panels after the windows: Navigator, main view, Inspector, Report
          const el = document.querySelector({ nav: '[data-testid="nav-body"]', main: '.ws-main', insp: '[data-testid="insp-panel"]', bottom: '[data-testid="bp-panel"]' }[tg.id]);
          if (el) { if (el.tabIndex < 0 && !el.hasAttribute('tabindex')) el.tabIndex = -1; el.focus(); }
          return;
        }
        app.wsFocus(tg.key);
        setTimeout(() => { const f = document.querySelector('[data-testid="ws-win-' + tg.key + '"]'); if (f) f.focus(); }, 0);
        return;
      }
      if (a === 'home-pane') { // HUB-005: Ctrl+\ shows or hides the work pane on Home
        const hg = st.tab === 'home' && cur.groups.find(x => x.mode === 'dock' && x.zone === 'home');
        if (!hg) return;
        e.preventDefault(); app.wsMin(hg.gid, !hg.min);
        if (hg.min) setTimeout(() => { const f = document.querySelector('[data-testid="ws-dock-home"] .ws-win'); if (f) f.focus(); }, 0); else focusComposer();
        return;
      }
      if (a === 'max' && g) { e.preventDefault(); app.wsToggleMax(g.gid); return; }
      if (a.startsWith('group-')) {
        const t = HN.groupTarget(HN.groupByNumber(Number(a.slice(6))), getPanels().get('header').last);
        if (t) { e.preventDefault(); app.setState({ tab: t, menu: null }); }
        return;
      }
      if (a === 'home') { e.preventDefault(); app.setState({ tab: 'projects', menu: null }); return; }
      if (a === 'maximise-ui') { e.preventDefault(); const P = getPanels(); toggleMaximise(P.all()).forEach(([sec, p]) => P.patch(sec, p)); return; }
      if (a === 'save-layout') { e.preventDefault(); app.wsSaveCurrentLayout(); return; }
      if (a === 'save' || a.startsWith('calc-')) { // F9 / Ctrl+F9 / Ctrl+F8 / F8 and Ctrl+S: a window that handled the key itself (F19, F20) keeps it
        if (e.defaultPrevented) return;
        e.preventDefault();
        runAct(app, a === 'save' ? { do: 'save' } : { do: 'calc', cmd: a.slice(5) }, {});
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const track = (move, up) => {
    listeners.current = { move, up };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  const layerBox = () => layerRef.current.getBoundingClientRect();
  const titleRects = (box, self) => [...document.querySelectorAll('[data-ws-title]')].filter(el => el.dataset.wsTitle !== self).map(el => {
    const r = el.getBoundingClientRect();
    return { gid: el.dataset.wsTitle, rect: { x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height } };
  });

  // Title (or tab, key != null) pressed: a drag starts after a few pixels; the window follows (a docked one as a ghost).
  const onTitleDown = (e, g, key) => {
    if (e.button !== 0 || !layerRef.current) return;
    if (!key && e.target.closest('button, input, select, textarea, a, [data-nodrag]')) return;
    const box = layerBox(), frame = e.currentTarget.closest('[data-ws-gid]'), fr = frame.getBoundingClientRect();
    const floating = g.mode === 'float' && !g.max && (!key || g.keys.length === 1);
    const size = floating ? { w: g.w, h: g.h } : { w: Math.min(fr.width, 560), h: Math.min(fr.height, 420) };
    const orig = floating ? { x: g.x, y: g.y, ...size } : { x: e.clientX - box.left - Math.min(e.clientX - fr.left, size.w - 60), y: e.clientY - box.top - 16, ...size };
    const d0 = { kind: 'move', gid: g.gid, key: key && g.keys.length > 1 ? key : null, sx: e.clientX, sy: e.clientY, orig, rect: orig, floating, started: false, target: null, ownTitle: fr };
    dragRef.current = d0;
    track((ev) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = ev.clientX - d.sx, dy = ev.clientY - d.sy;
      if (!d.started && Math.hypot(dx, dy) < (d.key ? 14 : 5)) return;
      const b = layerBox(), H = { w: b.width, h: b.height }, p = { x: ev.clientX - b.left, y: ev.clientY - b.top };
      // free float (Spider style): no magnetism, no edge snaps; only the dock hints and another window's title bar are drop targets
      const rect = D.clampRect({ ...d.orig, x: d.orig.x + dx, y: d.orig.y + dy }, app.wsHostSize(), { dragging: true });
      const target = D.dropTarget(p, { host: H, titles: titleRects(b, d.key ? null : d.gid), self: d.key ? null : d.gid, dock: (app.state.ws || D.emptyWs()).dock, edges: false });
      const next = { ...d, started: true, rect, target };
      dragRef.current = next; setDrag(next);
    }, () => {
      const d = dragRef.current;
      endDrag(); dragRef.current = null;
      if (!d || !d.started) return;
      const t = d.target || { kind: 'float' };
      if (d.key && t.kind === 'tab' && t.gid === d.gid) return; // released on its own tab strip: nothing changes
      app.wsDrop(d.gid, t.kind === 'float' ? { kind: 'float', rect: d.rect } : t, d.key);
    });
  };

  const onGripDown = (e, g, edge) => {
    if (e.button !== 0) return;
    e.stopPropagation(); e.preventDefault();
    const orig = { x: g.x, y: g.y, w: g.w, h: g.h };
    dragRef.current = { kind: 'resize', gid: g.gid, edge, sx: e.clientX, sy: e.clientY, orig, rect: orig, started: false };
    track((ev) => {
      const d = dragRef.current;
      if (!d) return;
      const rect = D.clampRect(D.resizeRect(d.orig, d.edge, ev.clientX - d.sx, ev.clientY - d.sy), app.wsHostSize());
      const next = { ...d, started: true, rect };
      dragRef.current = next; setDrag(next);
    }, () => {
      const d = dragRef.current;
      endDrag(); dragRef.current = null;
      if (d && d.started) app.wsResize(d.gid, d.rect);
    });
  };

  const onSplitDown = (e, zone) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY, base = ws.dock[zone];
    let px = base;
    dragRef.current = { kind: 'split' };
    track((ev) => {
      px = zone === 'left' ? base + (ev.clientX - sx) : zone === 'right' || zone === 'home' ? base - (ev.clientX - sx) : base - (ev.clientY - sy);
      px = zone === 'home' ? clampSplitWidth(px, box ? box.width : window.innerWidth) : Math.max(D.DOCK_MIN, px);
      setSplit({ zone, px });
    }, () => { endDrag(); dragRef.current = null; app.wsDockSize(zone, px); });
  };

  const docked = (z) => ws.groups.find(g => g.mode === 'dock' && g.zone === z && !g.max) || null;
  const Lg = docked('left'), Rg = docked('right'), Bg = docked('bottom'), Cg = docked('center');
  const Hg = app.state.tab === 'home' ? docked('home') : null; // the work pane: Home only (Q2), its tabs stay stored on the other tabs
  // DOM order stays stable (by group id) and z-index does the stacking: moving a node on pointerdown would swallow the click.
  const floats = ws.groups.filter(g => (g.mode === 'float' || g.max) && !g.min);
  const zRank = new Map([...floats].sort((a, b) => a.z - b.z).map((g, i) => [g.gid, i]));
  const mins = ws.groups.filter(g => g.mode === 'float' && g.min && !g.max);
  const sizeOf = (z) => (split && split.zone === z ? split.px : ws.dock[z]);
  // UX-01 (strict review 2026-10-05): a docked bottom window keeps at least D.MAIN_MIN px (about 12 Gantt rows) for the main view; with less
  // room it folds to its title bar (maximise or float it from there) instead of zeroing the grid
  const bottomH = (want) => (hostH ? D.bottomDockHeight(want, hostH) : want);
  const moving = drag && drag.started && drag.kind === 'move';
  const frame = (g, extra = {}) => <WinFrame key={g.gid} app={app} ws={ws} g={g} onTitleDown={onTitleDown} {...extra} />;

  const floatStyle = (g, i) => {
    const live = drag && drag.started && drag.gid === g.gid && ((drag.kind === 'move' && drag.floating && !drag.key) || drag.kind === 'resize');
    const r = live ? drag.rect : g;
    return g.max ? { zIndex: 10 + i } : { left: r.x, top: r.y, width: r.w, height: r.h, zIndex: 10 + i };
  };
  const grips = (g) => (g.max ? null : ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map(ed => <div key={ed} className={'ws-grip ' + ed} data-testid={'ws-grip-' + ed + '-' + g.active} onPointerDown={e => onGripDown(e, g, ed)} />));

  const t = moving ? drag.target : null;
  const ghost = moving && !(drag.floating && !drag.key);
  const P = getPanels();
  useSyncExternalStore(P.subscribe, P.version, P.version);
  const hdrP = P.get('header') || {};
  const wsMode = hdrP.mode || 'solvarium';
  const wsSimpleOn = !!(app.state && app.state.simple && app.state.simple.on);
  const centerWindowMenu = usesCenterWindowMenu(wsMode, useUiMode(), wsSimpleOn);
  const wsGanttSkin = app.state && app.state.gantt && app.state.gantt.p6Skin;
  const wsP6Skin = isP6ClassicActive(wsMode, hdrP.p6Skin, wsGanttSkin, wsSimpleOn) ? 'classic' : 'modern';
  const wsP6Chrome = isP6ChromeClassic(wsMode, hdrP.p6Chrome, hdrP.p6Skin, wsSimpleOn) ? 'classic' : 'modern';
  const wsGanttTheme = (app.state && app.state.gantt && app.state.gantt.ganttTheme) || hdrP.ganttTheme || 'p6-default';
  useEffect(() => {
    const el = document.documentElement;
    el.dataset.wsMode = wsMode;
    el.dataset.p6Chrome = wsP6Chrome;
    if (wsMode === 'p6' && !wsSimpleOn) el.dataset.ganttTheme = wsGanttTheme;
    else delete el.dataset.ganttTheme;
    return () => { delete el.dataset.wsMode; delete el.dataset.p6Chrome; delete el.dataset.ganttTheme; };
  }, [wsMode, wsP6Chrome, wsGanttTheme, wsSimpleOn]);
  return (
    <div className="ws-host" data-testid="ws-host" data-mode={wsMode} data-p6-skin={wsP6Skin} data-p6-chrome={wsP6Chrome} ref={hostRef}>
      <UnsavedPrompt app={app} />
      <BenchmarkDialog app={app} />
      <LeftRailHost app={app} />
      <div className="ws-edge-slot" data-edge="left" />
      {Lg ? <div className="ws-dock left" style={{ width: sizeOf('left') }} data-testid="ws-dock-left">{frame(Lg)}<div className="ws-split" onPointerDown={e => onSplitDown(e, 'left')} /></div> : null}
      <div className="ws-center">
        {Cg && !centerWindowMenu && !isFocusTab(app.state.tab) ? (
          <div className="ws-cstrip" role="tablist" data-testid="ws-center-strip">
            <button type="button" role="tab" className="tab" aria-selected={Cg.min ? 'true' : 'false'} data-testid="ws-center-main" onClick={() => app.wsMin(Cg.gid, true)}>{tr('ws.win.main_view')}</button>
            {Cg.keys.map(k => (
              <button type="button" role="tab" key={k} className="tab" aria-selected={!Cg.min && Cg.active === k ? 'true' : 'false'} data-testid={'ws-center-tab-' + k}
                onClick={() => app.wsSetActive(Cg.gid, k)} onAuxClick={e => { if (e.button === 1) app.wsClose(k); }}>{app.wsFeatureName(ws.wins[k].id)}</button>
            ))}
          </div>
        ) : null}
        <UnsavedBanner app={app} />
        <div className="ws-main">
          {children}
          {Cg && !Cg.min && !isFocusTab(app.state.tab) ? <div className="ws-cover">{frame(Cg, { strip: false })}</div> : null}
        </div>
        {Bg ? <div className={'ws-dock bottom' + (bottomH(sizeOf('bottom')) <= D.DOCK_FOLDED ? ' folded' : '')} style={{ height: bottomH(sizeOf('bottom')) }} data-testid="ws-dock-bottom" data-folded={bottomH(sizeOf('bottom')) <= D.DOCK_FOLDED ? '1' : '0'}><div className="ws-split" onPointerDown={e => onSplitDown(e, 'bottom')} />{frame(Bg)}</div> : null}
        <div className="ws-edge-slot" data-edge="bottom" />
        {app.state.tab === 'home' || isFocusTab(app.state.tab) || savedSpiderActive(app.state) ? null : <BottomPanel app={app} />}{/* HOM-002: Home is a page; its panes keep their stored state */}
      </div>
      {Hg ? <HomePaneDock app={app} g={Hg} width={sizeOf('home')} hostW={box ? box.width : 0} frame={frame} onSplitDown={onSplitDown} /> : null}
      {Rg ? <div className="ws-dock right" style={{ width: sizeOf('right') }} data-testid="ws-dock-right"><div className="ws-split" onPointerDown={e => onSplitDown(e, 'right')} />{frame(Rg)}</div> : null}
      <div className="ws-edge-slot" data-edge="right" />
      {isFocusTab(app.state.tab) ? null : <InspectorPanel app={app} v={v} />}{/* Home keeps the right panel like every other tab (owner 2026-11-03) */}
      <div className="ws-layer" ref={layerRef} data-testid="ws-layer" style={box || undefined}>
        {floats.map(g => frame(g, { style: floatStyle(g, zRank.get(g.gid)), dragging: drag && drag.started && drag.gid === g.gid, grips: grips(g) }))}
        {moving ? D.dockHints({ w: layerRef.current.clientWidth, h: layerRef.current.clientHeight }).map(h => (
          <div key={h.zone} className={'ws-hint' + (t && t.kind === 'dock' && t.zone === h.zone ? ' on' : '')} style={{ left: h.x, top: h.y }} data-testid={'ws-hint-' + h.zone}><Icon n={HINT_ICON[h.zone]} s={16} /></div>
        )) : null}
        {t && t.preview ? <div className="ws-preview" data-testid="ws-snap-preview" data-kind={t.kind} style={{ left: t.preview.x, top: t.preview.y, width: t.preview.w, height: t.preview.h }}><span className="ws-preview-lbl">{targetLabel(t)}</span></div> : null}
        {ghost ? (
          <div className="ws-ghost" style={{ left: drag.rect.x, top: drag.rect.y, width: drag.rect.w, height: Math.min(drag.rect.h, 160) }} data-testid="ws-ghost">
            <div className="ws-title"><span className="grip" /><span className="nm">{app.wsFeatureName(ws.wins[drag.key || (D.groupById(ws, drag.gid) || {}).active]?.id)}</span></div>
          </div>
        ) : null}
        {mins.length ? (
          <div className="ws-tray" data-testid="ws-tray">
            {mins.map(g => <button type="button" key={g.gid} data-testid={'ws-restore-' + g.active} title={tr('ws.win.restore_win', { name: app.wsFeatureName(ws.wins[g.active].id) })} onClick={() => app.wsFocus(g.active)}>{app.wsFeatureName(ws.wins[g.active].id)}<span>{ws.wins[g.active].id}</span></button>)}
          </div>
        ) : null}
      </div>
    </div>
  );
}
