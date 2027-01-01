// Quick access core (lazy chunk of quick/QuickAccess.jsx, mounted once in App.jsx): the global key dispatcher for the command registry
// (Spider's hot keys, every screen's hotkey, the user's remaps), the overlays (command palette Ctrl+K, shortcut overlay ?, go to Ctrl+G,
// find bar Ctrl+F / F7, context menu), the mini toolbar over a selection, multi-select (Ctrl / Shift + click on Gantt rows), the
// breadcrumb strip with back / forward, focus mode and the first-run hint. It renders nothing it does not need: the strip is one row.
// Keys the window host owns (F2, F6, Alt+arrows in a window, Ctrl+Alt+n, Alt+Shift+Enter, Ctrl+Alt+U, F11) are left to it.
import { matchPanelKey, matchNavInput } from '../shell/keys.ts';
import { matchShellKey } from '../logic/shell.js';
import React, { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import './quick.css';
import { tr } from '../../i18n/index.js';
import '../../i18n/ws/w3reg.js';
import LazyBoundary from '../../views/LazyBoundary.tsx';
import { bestEffort } from '../../util/safe.js';
import { getQuick } from '../logic/quick.js';
import { p6OwnsEvent } from '../p6mode/keys.js';
import { spiderOwnsEvent } from '../spidermode/keys.js';
import { buildCommands, searchPalette, stateOf } from '../logic/commands.js';
import { splitActivityAt, joinActivitySegments, updateProjectActivitySplit } from '../../views/gantt/taskSplit.ts';
import { getPanels } from '../logic/panels.js';
import * as K from '../logic/keys.js';
import { navHistory, Z } from './QuickAccess.jsx';
import { takeSnap, sameSnap, changeKinds } from '../logic/viewSnap.js';
import { navStep, readScroll, openVer } from '../logic/viewNav.ts';
import { rowMenuGroups } from '../logic/contextMenu.js';
import { findMatchDetails } from '../logic/selectionOps.js';
import * as O from '../logic/appOps.js';
import { applyBuiltin, layoutLocked, unlockLayout } from '../logic/presetOps.js';
import { rowIdOf, visibleRows, paintSelection, rowsRect } from './rowDom.ts';
import { openContextMenu } from './menuApi.ts';
import Extras from './Extras.jsx';
import TipLayer, { SEL, clean, plain, featureOfFrame } from './TipLayer.jsx';
import useDiscover from './useDiscover.ts';
import { whatIsThis } from './whatIs.ts';
import { contextModel } from '../logic/tips.js';
import { tooltipIndex, TOOLTIP_ALIASES } from '../logic/discover.js';

// The overlays and layers are lazy chunks (the single-file build is a lite edition): the eager part is the key dispatcher, the tooltip layer and the stores.
const Palette = React.lazy(() => import('./Palette.jsx'));
const CommandPalette = React.lazy(() => import('../../commands/CommandPalette.tsx'));
const USE_LEGACY_PALETTE = typeof location !== 'undefined' && /[?&]palette=legacy\b/.test(location.search || '');
const ShortcutOverlay = React.lazy(() => import('./ShortcutOverlay.jsx'));
const GoTo = React.lazy(() => import('./GoTo.jsx'));
const FindBar = React.lazy(() => import('./FindBar.jsx'));
const ContextMenu = React.lazy(() => import('./ContextMenu.jsx'));
const MiniToolbar = React.lazy(() => import('./MiniToolbar.jsx'));
const QuickStrip = React.lazy(() => import('./QuickStrip.jsx'));
const HelpCard = React.lazy(() => import('./HelpCard.jsx'));
const ViewTabs = React.lazy(() => import('./ViewTabs.jsx'));
const DndLayer = React.lazy(() => import('./DndLayer.jsx'));

const platform = K.detectPlatform();
const history = navHistory;
let anchor = null; // the row a Shift+click range starts from
const NO_MENU = 'input, textarea, select, [contenteditable="true"], [data-wq-capture], .wq-cm, [data-testid="gantt-scale"]'; // own menu, or text editing
const OVERLAY_KEYS = ['Ctrl+K', 'Ctrl+G', 'Ctrl+F', 'F7', 'F3', 'Shift+F3']; // still answered while an overlay is open

export default function QuickAccess({ app, v }) {
  const quick = getQuick();
  useSyncExternalStore(quick.subscribe, quick.version, quick.version);
  const keymap = K.getKeymap();
  useSyncExternalStore(keymap.subscribe, keymap.version, keymap.version);
  const qs = quick.get();
  const appRef = useRef(app); appRef.current = app;
  const vRef = useRef(v); vRef.current = v;
  const ready = !!app.state.ready;

  const views = () => [...((vRef.current && vRef.current.mainTabs) || []), ...((vRef.current && vRef.current.labTabs) || [])].map(t => ({ key: t.key, label: t.label }));
  const build = () => buildCommands({ app: appRef.current, features: appRef.current.wsFeatures ? appRef.current.wsFeatures() : [], views: views(), role: appRef.current.wsRole ? appRef.current.wsRole() : 'planner', projects: appRef.current.state.projRows || [] });
  const cmds = useMemo(() => (qs.open === 'palette' || qs.open === 'overlay' ? build() : null), [qs.open, qs.rev, app.state.role, app.state.tab, app.state.projRows]);

  // hooks other layers call (the shared context menu, Shift+F10, copy total)
  quick.hooks.ctx = () => ({ cmds: build(), app: appRef.current, keymap, platform });
  quick.hooks.rowMenuAt = (a) => {
    const ids = O.selIds(a), r = rowsRect(ids.length ? ids : []) || { left: window.innerWidth / 3, bottom: window.innerHeight / 3 };
    openRowMenu(a, r.left + 40, r.bottom - 4, ids);
  };
  quick.hooks.copyTotal = () => { const c = build().find(x => x.id === 'copy-total'); if (c) c.run(appRef.current); };

  function openRowMenu(a, x, y, ids) {
    const title = ids.length === 1 ? ids[0] + ' ' + ((a.project.activities.find(z => z.id === ids[0]) || {}).name || '') : tr('ws.q.mt_n', { n: ids.length });
    openContextMenu({ x, y, title, groups: rowMenuGroups(tr, {
      assign: () => quick.mt('assign'), duration: () => quick.mt('duration'), delay: () => quick.mt('delay'),
    }) });
  }

  // ---- the key dispatcher ----
  useEffect(() => {
    const onKey = (e) => {
      const a = appRef.current;
      if (!a.state.ready || e.isComposing) return;
      if (p6OwnsEvent(e)) return; // P6 Mode: the menu bar's one listener owns these keys (PM-020)
      if (spiderOwnsEvent(e)) return; // Spider Mode: the Spider bar's listener owns its keys (SM-005)
      if (e.target && e.target.closest && e.target.closest('[data-wq-capture]')) return; // a key-capture field records the key, it does not run it
      if (e.target?.closest?.('[data-gantt-menu-scope]')) return;
      const combo = K.fromEvent(e, platform);
      if (!combo) return;
      const q = getQuick(), s = q.get();
      const stop = () => { e.preventDefault(); e.stopPropagation(); };
      if (combo === 'Esc') {
        if (s.menu) { stop(); q.closeMenu(); } else if (s.open) { stop(); q.close(); } else if (s.focusMode) { stop(); q.focus(false); }
        else {
          // UX-013: Escape clears the row selection when no field owns the keyboard (the bar's own x does the same);
          // an input keeps its cancel key, and a focused window or panel keeps Esc like before
          const el = document.activeElement;
          const idle = !el || el === document.body || (el.closest && !!el.closest('[data-testid="gantt-scroll"]') && !K.isTypingTarget(el));
          if (idle && O.selIds(a).length) { stop(); O.setSel(a, []); }
        }
        return;
      }
      if (s.open && !OVERLAY_KEYS.includes(combo)) return; // an overlay owns the keyboard
      if (s.menu) return;
      if (K.isShellKey(combo) && combo !== 'Alt+Left' && combo !== 'Alt+Right') return; // the window host owns it
      if (document.querySelector('[data-pin-combo="' + combo + '"]') && !(e.target && e.target.closest && e.target.closest('[data-testid="f24"]'))) return; // a pinned Quick button owns its key (QuickPins.jsx): Alt+C, Alt+T, Alt+M, Ctrl+E
      if (matchPanelKey(e)) return; // the panel keys (Alt+1..9, Alt+I, Ctrl+J, Alt+Shift+letter) belong to the shell (shell/keys.js)
      if (!/\+/.test(combo) && combo.length === 1 && combo !== '?') return; // plain typing
      const typing = K.isTypingTarget(e.target);
      if (typing && !K.worksWhileTyping(combo) && combo !== 'Ctrl+G') return;
      if ((combo === 'Alt+Left' || combo === 'Alt+Right')) {
        if (e.target && e.target.closest && e.target.closest('[data-ws-gid]')) return; // snapping a window
        stop(); navStep(a, history, combo === 'Alt+Left' ? -1 : 1); return;
      }
      const list = build(), hit = (K.bindingIndex(list, keymap).get(combo) || [])[0];
      if (!hit || hit.owner || (hit.onlyTab && a.state.tab !== hit.onlyTab) || (!hit.run && (matchShellKey(e) || (e.target && e.target.closest && e.target.closest('[data-ws-gid], [data-ws-harness]'))))) return; // a not-available command (Spider's Shift+Alt+1 level, Ctrl+W autofit) never takes a key the window host runs (Alt+Shift+1 opens a header group) or a focused window handles (F09 Ctrl+W)
      const own = e.target && e.target.closest && (e.target.closest('[data-testid="f71"]') ? ['F10'] : e.target.closest('[data-testid="f207"]') ? ['Ctrl+Z', 'Ctrl+K'] : e.target.closest('[data-testid="dash-editor"]') ? ['Ctrl+Z'] : e.target.closest('[data-testid="f21-keys"], [data-testid="pbs-table-tab"]') ? ['Alt+Ins', 'Ctrl+Alt+Ins'] : e.target.closest('[data-testid="f24"]') ? ['Alt+C'] : e.target.closest('[data-testid="f14-root"]') ? ['Ctrl+F8'] : e.target.closest('[data-testid="f11-root"]') ? ['Ctrl+S'] : e.target.closest('[data-testid="f10"]') ? ['F8', 'F9', 'Ctrl+F8', 'Ctrl+F9'] : e.target.closest('[data-testid="f09-grid"], [data-diagram-pane], [data-testid="gantt-scale"]') ? ['Shift+F10'] : e.target.closest('[data-testid="bim-be-tree"], [data-testid="bim-canvas"], [data-testid="bim-props"]') ? ['Shift+F10'] : e.target.closest('[data-testid^="gt-bar-"]') ? ['Shift+F10', 'Enter', 'Ctrl+D', 'Ctrl+X', 'Ctrl+V'] : null);
      if (own && own.includes(combo)) return; // the phase window (F21: Alt+Ins, Ctrl+Alt+Ins), the script editor (F10), the dashboard tile editor (Ctrl+Z: its own undo), the calculation report (F8 / F9) and a focused Gantt bar (Shift+F10, Enter opens Properties, Ctrl+D / X / V) run these keys themselves, with their own progress toast
      if (hit.plainOnly) {
        const el = document.activeElement, idle = !el || el === document.body || (el.closest && !!el.closest('[data-testid="gantt-scroll"]') && !K.isTypingTarget(el));
        if (!idle) return;
        if ((combo === 'Ctrl+C' || combo === 'Ctrl+X') && String(window.getSelection ? window.getSelection() : '').length) return; // text selected: the browser copies it
      }
      stop();
      const st = stateOf(hit, a);
      if (!st.ok) { a.toastUndo(hit.label + ': ' + st.reason); return; }
      hit.run(a);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  // ---- multi-select (Ctrl / Shift + click) and the row context menu ----
  useEffect(() => {
    const onClick = (e) => {
      const a = appRef.current;
      if (!a.state.ready || a.state.tab !== 'gantt') return;
      const id = rowIdOf(e.target);
      if (!id) return;
      if (!(e.ctrlKey || e.metaKey || e.shiftKey)) { anchor = id; return; } // a plain click only sets the range anchor
      e.preventDefault(); e.stopPropagation();
      const cur = O.selIds(a);
      if (e.shiftKey && anchor && anchor !== id) {
        const rows = visibleRows().map(r => r.id), i = rows.indexOf(anchor), j = rows.indexOf(id);
        if (i >= 0 && j >= 0) { O.setSel(a, rows.slice(Math.min(i, j), Math.max(i, j) + 1)); return; }
      }
      anchor = id;
      O.setSel(a, cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]);
    };
    // anything else (a window title bar, a header button, a panel, a tab): the shared menu of logic/tips.js. It runs in the bubble phase and leaves a
    // control alone that opened its own menu (Gantt bars and columns, the window kit's api.contextMenu); Shift + right-click keeps the browser's
    const anyMenu = (e) => {
      const a = appRef.current, t = e.target;
      if (!a.state.ready || e.defaultPrevented || e.shiftKey || !t || !t.closest || t.closest(NO_MENU) || String(window.getSelection ? window.getSelection() : '').length) return;
      const el = t.closest(SEL) || t, featureId = featureOfFrame(t), f = featureId && a.wsFeature ? a.wsFeature(featureId) : null;
      const name = plain(el.getAttribute('data-wq-title') || el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent);
      const cmds = build(), tidx = tooltipIndex(cmds, TOOLTIP_ALIASES), cid = name && (tidx.get(clean(name)) || tidx.get(clean(el.textContent))), cmd = cid && cmds.find(c => c.id === cid);
      const label = el.hasAttribute('data-ws-title') && f ? f.name : name;
      const helpEl = t.closest('[data-help]'), ctxEl = t.closest('[data-ctx]');
      const scopes = [helpEl && helpEl.getAttribute('data-help'), ctxEl && ctxEl.getAttribute('data-ctx'), featureId || a.state.tab]; // inside a window: its own page, never the tab's
      e.preventDefault();
      const items = contextModel({ app: a, t: tr, el, featureId, label, cmd: cmd || null, keys: cmd ? K.effectiveKeys(cmd, keymap) : null, help: () => whatIsThis(a, scopes) });
      quick.menu({ x: e.clientX, y: e.clientY, title: label || '', items });
    };
    // the Gantt keeps its own menus (bar, row, column, group); this one takes a right-click on a selection of several rows, and the Data tab's rows
    const onMenu = (e) => {
      const a = appRef.current;
      if (!a.state.ready) return;
      const id = a.state.tab === 'gantt' || a.state.tab === 'data' ? rowIdOf(e.target) : null;
      if (!id) return;
      let ids = O.selIds(a);
      if (a.state.tab === 'gantt' && !(ids.length > 1 && ids.includes(id))) return;
      e.preventDefault();
      const x = e.clientX, y = e.clientY;
      if (!ids.includes(id)) { ids = [id]; O.setSel(a, ids); setTimeout(() => openRowMenu(a, x, y, ids), 0); return; } // after the selection state landed: item states read it
      openRowMenu(a, x, y, ids);
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('contextmenu', onMenu, true);
    document.addEventListener('contextmenu', anyMenu);
    return () => { document.removeEventListener('click', onClick, true); document.removeEventListener('contextmenu', onMenu, true); document.removeEventListener('contextmenu', anyMenu); };
  }, []);

  // ---- navigation history: the whole viewing condition (viewSnap.js), one step per settled change ----
  const last = useRef({ tab: null, id: null, ver: null }), memo = useRef(null), record = useRef(null);
  quick.hooks.navStep = (dir) => navStep(appRef.current, history, dir); // the Back / Forward commands of the registry (commands.js)
  record.current = () => {
    const a = appRef.current;
    if (!a.state.ready) return;
    const st = a.state, ids = O.selIds(a), c = a._custom && a._custom.proj && st.datasetKey === 'custom' ? a._custom.proj : null;
    const act = ids.length === 1 && (st.tab === 'gantt' || st.tab === 'data') && a.project ? a.project.activities.find(x => x.id === ids[0]) : null;
    const ver = c ? c.cutoffId : null, lc = last.current;
    if (a.histPrefs) history.setMax(a.histPrefs().backSteps);
    const scroll = st.tab === 'gantt' ? readScroll() : null, m = memo.current;
    const snap = m && m.g === st.gantt && m.ws === st.ws && m.tab === st.tab && m.sel === st.selection && m.ver === ver ? { ...m.snap, scroll: scroll ? { x: Math.round(scroll.x), y: Math.round(scroll.y) } : null } : takeSnap(st, { scroll, ver: openVer(a) });
    memo.current = { g: st.gantt, ws: st.ws, tab: st.tab, sel: st.selection, ver, snap };
    const tabLabel = (views().find(t => t.key === st.tab) || { label: st.tab }).label;
    const cur = history.peek(0);
    let e = null;
    if (ver !== lc.ver && lc.ver !== null && ver) e = { kind: 'ver', tab: st.tab, ver, id: c.id, label: tr('ws.q.hist_version', { v: c.label || '' }) };
    else if (act) { if (act.id !== lc.id || st.tab !== lc.tab) e = { kind: 'act', tab: st.tab, id: act.id, label: act.id + ' ' + act.name }; }
    else if (st.tab !== lc.tab || lc.id) e = { kind: 'tab', tab: st.tab, label: tabLabel };
    if (!e && (!cur || !cur.snap || !sameSnap(cur.snap, snap))) { const k = cur && cur.snap ? changeKinds(cur.snap, snap)[0] : 'tab'; e = { kind: 'view', tab: st.tab, ...(act ? { id: act.id } : null), label: tr('ws.bk.k_' + k, { tab: tabLabel }) }; }
    last.current = { tab: st.tab, id: act ? act.id : null, ver };
    const pass = !!e && e.kind === 'tab' && !!a._navPass && a._navPass !== a._navPassUsed && Date.now() - a._navPass < 1500; // only the screen the group click lands on
    if (pass) a._navPassUsed = a._navPass;
    if (e) history.push({ ...e, snap, ...(pass ? { pass: true } : null) });
  };
  useEffect(() => { if (ready && record.current) record.current(); });
  useEffect(() => { // the Gantt scroll is no React state: one step when a scroll gesture ends (120 ms still). Mouse buttons 4 / 5 go back / forward (Alt+Left / Right are in the key dispatcher)
    let t = 0;
    const onScroll = (e) => { if (e.target && e.target.matches && e.target.matches('[data-testid="gantt-scroll"]')) { clearTimeout(t); t = setTimeout(() => record.current && record.current(), 120); } };
    const onMouse = (e) => {
      const m = matchNavInput(e);
      if (!m) return;
      e.preventDefault(); // the browser's own Back would leave the app
      const a = appRef.current, s = getQuick().get();
      if (e.type !== 'mouseup' || !a.state.ready || s.open || s.menu || K.isTypingTarget(document.activeElement)) return;
      navStep(a, history, m.do === 'back' ? -1 : 1);
    };
    document.addEventListener('scroll', onScroll, true);
    const types = ['mousedown', 'mouseup', 'auxclick'];
    types.forEach(ty => window.addEventListener(ty, onMouse, true));
    return () => { clearTimeout(t); document.removeEventListener('scroll', onScroll, true); types.forEach(ty => window.removeEventListener(ty, onMouse, true)); };
  }, []);

  // ---- paint multi-selection and find matches; focus mode class ----
  const ids = O.selIds(app);
  const matchDetails = useMemo(() => (qs.open === 'find' && app.project ? findMatchDetails(app.project, qs.find.q, qs.find.scope, { restrict: qs.find.restrict, caseSensitive: qs.find.caseSensitive }) : []), [qs.open, qs.find.q, qs.find.scope, qs.find.restrict, qs.find.caseSensitive, app.project]);
  const matches = useMemo(() => matchDetails.map(m => m.id), [matchDetails]);
  quick.hooks.findMatchSet = qs.open === 'find' && matches.length ? new Set(matches) : null;
  if (qs.open !== 'find') quick.hooks.findCurrent = null;
  useEffect(() => { paintSelection(ids, qs.open === 'find' ? matches : null); });
  useEffect(() => { document.documentElement.classList.toggle('ws-focus', !!qs.focusMode); return () => document.documentElement.classList.remove('ws-focus'); }, [qs.focusMode]);
  useEffect(() => { document.documentElement.classList.toggle('ws-chrome-min', !!qs.chromeMin); return () => document.documentElement.classList.remove('ws-chrome-min'); }, [qs.chromeMin]);

  // workspace presets (U09): the note with its own undo fades, a locked layout answers a drag with one-click unlock, a viewer starts on the read-only preset
  const effRole = ready ? (O.canEditNow(app) ? app.wsRole() : 'viewer') : 'planner';
  const locked = ready && layoutLocked(app);
  const lockedRef = useRef(false); lockedRef.current = locked;
  useEffect(() => { document.documentElement.classList.toggle('ws-locked', !!locked); return () => document.documentElement.classList.remove('ws-locked'); }, [locked]);
  useEffect(() => {
    const down = (e) => {
      if (!lockedRef.current || !e.target || !e.target.closest) return;
      if (e.target.closest('.ws-grip, .ws-tab') || (e.target.closest('[data-ws-title]') && !e.target.closest('button'))) {
        e.stopPropagation(); e.preventDefault();
        const a = appRef.current; // the lock refused the drag: say so, and let a planner lift it (a viewer cannot)
        if (!O.canEditNow(a)) { if (a.toastNote) a.toastNote(tr('ws.ps.lock_viewer_drag'), 5000); }
        else if (a.toastAction) a.toastAction(tr('ws.ps.lock_dragged'), () => unlockLayout(a), 8000, tr('ws.ps.lock_unlock'));
      }
    };
    window.addEventListener('pointerdown', down, true);
    return () => window.removeEventListener('pointerdown', down, true);
  }, []);
  useEffect(() => { if (!qs.note) return undefined; const t = setTimeout(() => getQuick().undoNote(null), 9000); return () => clearTimeout(t); }, [qs.note]);
  useEffect(() => {
    // only on a workspace with nothing open: a role change in a busy workspace locks the layout (above) but moves nothing
    if (!ready || effRole !== 'viewer' || app.state.tab === 'projects' || Object.keys((app.state.ws && app.state.ws.wins) || {}).length) return; // Projects home is no project to arrange (E-05: sign-out lands there as a viewer)
    let done = false; try { done = !!sessionStorage.getItem('airl.ws.U09.viewer'); sessionStorage.setItem('airl.ws.U09.viewer', '1'); } catch (e) { bestEffort('no session storage: apply once per mount')(e); }
    if (!done && app.wsApi().prefs('U09').get('active', null) !== 'viewer') applyBuiltin(app, 'viewer');
  }, [ready, effRole]);

  const { tip } = useDiscover({ app, build, keymap, platform, ready, qs });
  useEffect(() => { // the first-run tip lives in the tooltip of Search (the mock has no tip pill in the strip)
    const b = document.querySelector('[data-testid="hdr-search"]'); if (!b) return;
    const base = tr('ws.hdr.search_title');
    b.title = tip ? base + ' · ' + tr('ws.dc.tip_' + tip.id, { key: tip.key ? K.formatCombo(tip.key) : '' }) : base;
  });

  useEffect(() => {
    const onFloatPaths = () => {
      const a = appRef.current;
      if (!a || !a.state || !a.state.ready) return;
      const P = getPanels();
      const insp = P.get('insp');
      const nextPanes = insp.panes.includes('why') ? insp.panes : [...insp.panes, 'why'];
      P.patchView('insp', a.state.tab || 'gantt', { tab: 'why' });
      P.patch('insp', { open: true, folded: false, panes: nextPanes, fold: (insp.fold || []).filter(x => x !== 'why') });
    };
    const onSplitOrJoin = (kind) => (e) => {
      const a = appRef.current;
      if (!a || !a.project || !a.wsApi) return;
      const api = a.wsApi();
      if (api.role && api.role() === 'viewer') return;
      const ids = O.selIds(a);
      const id = (e && e.detail && e.detail.id) || ids[0] || (a.project.activities && a.project.activities[0] && a.project.activities[0].id);
      if (!id) return;
      const act = (a.project.activities || []).find(x => x.id === id);
      if (!act) return;
      const dd = a.displayData ? a.displayData() : null;
      const schedStart = dd && dd.S && dd.S[id] != null ? dd.S[id] : 0;
      const schedFinish = dd && dd.F && dd.F[id] != null ? dd.F[id] : undefined;
      const res = kind === 'split' ? splitActivityAt(act, { gapDays: 2, schedStart, schedFinish }) : joinActivitySegments(act);
      if (!res.ok) { if (a.toastNote) a.toastNote(res.error); return; }
      const nextProj = updateProjectActivitySplit(a.project, id, () => res.activity);
      api.commit(nextProj, (kind === 'split' ? 'Split ' : 'Join ') + id);
    };
    const onSplit = onSplitOrJoin('split');
    const onJoin = onSplitOrJoin('join');
    window.addEventListener('ops-open-float-paths', onFloatPaths);
    window.addEventListener('ops-split-task', onSplit);
    window.addEventListener('ops-join-task', onJoin);
    return () => {
      window.removeEventListener('ops-open-float-paths', onFloatPaths);
      window.removeEventListener('ops-split-task', onSplit);
      window.removeEventListener('ops-join-task', onJoin);
    };
  }, []);

  if (!ready) return null;
  const prefs = app.wsApi().prefs('U06');
  const showStrip = prefs.get('strip', true) !== false;
  const showMini = prefs.get('mini', true) !== false && app.state.tab === 'gantt' && ids.length > 0 && !qs.open && !qs.menu;
  const onClose = () => quick.close();
  return (
    <>
      {app.state.tab === 'home' ? null : <div className="wq-toprow" data-testid="wq-toprow">
        <Z><ViewTabs app={app} /></Z>
        {showStrip ? <Z><QuickStrip app={app} history={history} rev={app.state.editRev} tip={tip} /></Z> : null}
      </div>}{/* HOM-002: no document row on Home */}
      {qs.open === 'palette' && cmds ? <LazyBoundary name="palette">{USE_LEGACY_PALETTE ? <Palette cmds={cmds} app={app} keymap={keymap} platform={platform} onClose={onClose} /> : <CommandPalette cmds={cmds} app={app} mode="full" keymap={keymap} platform={platform} stateOf={stateOf} effectiveKeys={K.effectiveKeys} formatCombo={K.formatCombo} searchLegacy={searchPalette} onClose={onClose} />}</LazyBoundary> : null}
      {qs.open === 'overlay' && cmds ? <LazyBoundary name="shortcuts"><ShortcutOverlay cmds={cmds} keymap={keymap} platform={platform} app={app} onClose={onClose} /></LazyBoundary> : null}
      {qs.open === 'goto' ? <LazyBoundary name="go to"><GoTo app={app} history={history} onClose={onClose} /></LazyBoundary> : null}
      {qs.open === 'help' ? <LazyBoundary name="help"><HelpCard ctx={qs.helpCtx || {}} app={app} onClose={onClose} /></LazyBoundary> : null}
      {qs.open === 'find' ? <LazyBoundary name="find"><FindBar app={app} matches={matches} matchDetails={matchDetails} cursor={ids.length ? ids[ids.length - 1] : null} order={app.project.activities.map(a => a.id)} onClose={onClose} /></LazyBoundary> : null}
      {qs.menu ? <LazyBoundary name="menu"><ContextMenu menu={qs.menu} /></LazyBoundary> : null}
      {showMini ? <Z><MiniToolbar app={app} ids={ids} /></Z> : null}
      <TipLayer app={app} build={build} keymap={keymap} platform={platform} ready={ready} />
      <Z><DndLayer app={app} /></Z>
      <Extras app={app} v={v} />
    </>
  );
}
