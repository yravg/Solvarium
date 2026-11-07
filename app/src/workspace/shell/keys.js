// Keyboard of the shell panels. Alt+1..9 jump to the numbered rail slot (with the focus in the right dock they toggle its nine panes), Alt+I toggles the inspector, Ctrl+J the bottom dock.
// The window host owns F2, F6, Alt(+Shift)+arrows, Ctrl+Alt+1..9, Alt+Shift+Enter and Esc: none of those are used here.
import { useEffect } from 'react';
import { getPanels, BOTTOM_TABS, INSP_KEYS, nextHeight } from '../logic/panels.js';
import { goTab } from '../logic/headerNav.js';

// Navigator slot: closed -> open, folded -> unfolded, open -> closed.
export function toggleNav(P) {
  const n = P.get('nav');
  if (!n.open) P.patch('nav', { open: true, folded: false });
  else if (n.folded) P.patch('nav', { folded: false });
  else P.patch('nav', { open: false });
}
export const toggleInspector = (P) => P.patch('insp', { open: !P.get('insp').open, folded: false });
export const toggleBottom = (P) => P.patch('bottom', { open: !P.get('bottom').open });

export const BOTTOM_KEYS = { D: 'pred', F: 'succ', A: 'assign', G: 'general', T: 'status', R: 'report', P: 'problems', L: 'log', S: 'resources', E: 'eva', C: 'console', N: 'notes' };
// Ctrl+J then 1..7 keep the board's order (Report .. Notes); the three activity-detail tabs added later take 8, 9 and 0.
const CHORD = ['report', 'problems', 'log', 'resources', 'eva', 'console', 'notes', 'pred', 'succ', 'assign'];
export const chordTab = (k) => CHORD[(Number(k) + 9) % 10];
const typing = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

// Pure: which action a key event means (null for none). Node tests use it.
// ctx.chord: Ctrl+J was pressed a moment ago, so a number 1-7 picks a tab (the board's "Ctrl+J then a number"); ctx.inDock: the focus is inside the right dock.
export function matchPanelKey(e, ctx = {}) {
  const k = e.key, c = !!(e.ctrlKey || e.metaKey), a = !!e.altKey, s = !!e.shiftKey;
  if (ctx.chord && !c && !a && !s && /^[0-9]$/.test(k)) return { do: 'bottom-tab', tab: chordTab(k) };
  if (c && s && !a && (k === 'j' || k === 'J')) return { do: 'bottom-cycle' };
  if (c && a && !s && e.code && /^Key[A-Z]$/.test(e.code) && INSP_KEYS[e.code.slice(3)]) return { do: 'insp-tab', tab: INSP_KEYS[e.code.slice(3)] };
  if (s && !c && !a && k === 'Escape') return { do: 'bottom-max' };
  if (a && !c && !s && k === '0') return { do: 'nav' }; // the mock's Navigator shortcut (the Project Window keeps F2 and Ctrl+Alt+U)
  if (a && !c && !s && /^[1-9]$/.test(k)) return ctx.inDock ? { do: 'pane', n: Number(k) } : { do: 'rail', n: Number(k) }; // in the right dock the digit is its pane (the mock's Alt+1..9), elsewhere the left rail slot
  if (a && !c && !s && (k === 'i' || k === 'I')) return { do: 'inspector' };
  if (c && !a && !s && (k === 'j' || k === 'J')) return { do: 'bottom' };
  if (c && !a && !s && (k === 'm' || k === 'M')) return { do: 'materials' }; // F59 Expand materials: on the Gantt rows from any screen
  // Alt+Shift+letter opens a bottom-panel tab (Alt+Shift+arrows and Enter belong to the window host)
  if (a && s && !c) { const L = e.code && /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : String(k).toUpperCase(); if (BOTTOM_KEYS[L]) return { do: 'bottom-tab', tab: BOTTOM_KEYS[L] }; }
  return null;
}

// Back / Forward through the view history (owner ask 5): Alt+Left / Alt+Right, and the mouse's fourth and fifth buttons (e.button 3 / 4). The history itself
// is quick/QuickCore.jsx + logic/viewNav.js; this is the one place that says which input means it. A text field keeps Alt+Arrow (QuickCore checks the target).
export function matchNavInput(e) {
  if (e.type === 'keydown' || e.type === 'keyup') {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return null;
    return e.key === 'ArrowLeft' ? { do: 'back' } : e.key === 'ArrowRight' ? { do: 'forward' } : null;
  }
  if (e.button === 3) return { do: 'back' };
  return e.button === 4 ? { do: 'forward' } : null;
}

// Dock height from the keyboard: the patch of nextHeight on the open view (the dock reads its height per view first).
export function bottomHeight(app, P, patch) {
  const el = document.querySelector('[data-testid="bp-panel"]'), host = el && el.parentElement, hostH = host ? host.clientHeight : 800;
  const p = patch || nextHeight(P.get('bottom'), hostH);
  P.patch('bottom', { open: true, ...p });
  if (p.h) P.patchView('bottom', app.state.tab, { tab: P.view('bottom', app.state.tab).tab, h: p.h });
}

export function useShellKeys(app) {
  useEffect(() => {
    let chordUntil = 0, goUntil = 0;
    const onKey = (e) => {
      // "G" then a letter opens a screen (the key column of the grouped header menus); only when no text field has the focus
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !typing(e.target)) {
        if (Date.now() < goUntil && /^[a-zA-Z]$/.test(e.key)) { goUntil = 0; const t = goTab(e.key); if (t) { e.preventDefault(); app.setState({ tab: t, menu: null }); } return; }
        if ((e.key === 'g' || e.key === 'G') && !e.shiftKey) { goUntil = Date.now() + 1500; return; }
      }
      const m = matchPanelKey(e, { chord: Date.now() < chordUntil, inDock: !!(e.target && e.target.closest && e.target.closest('.ws-insp')) });
      if (!m) return;
      if (m.do !== 'bottom' && typing(e.target)) return; // Alt+digit types characters on some layouts
      if (m.do === 'materials') { // the Gantt tab handles it itself in its activity / material views; elsewhere flip the same switch
        const g = app.state.gantt || {}; if (app.state.tab === 'gantt' && (g.view === undefined || g.view === 'act' || g.view === 'mat')) return;
        if (app.gtSet) { e.preventDefault(); app.gtSet('showMaterials', !g.showMaterials); if (app.toastUndo) app.toastUndo(g.showMaterials ? 'Material rows hidden' : 'Material rows shown on the Gantt'); }
        return;
      }
      const P = getPanels();
      if (m.do === 'pane') { if (app._wsPaneToggle) { e.preventDefault(); app._wsPaneToggle(m.n); } }
      else if (m.do === 'nav') { e.preventDefault(); toggleNav(P); }
      else if (m.do === 'rail') { if (app._wsRailGo && app._wsRailGo(m.n)) e.preventDefault(); }
      else if (m.do === 'inspector') { e.preventDefault(); toggleInspector(P); }
      else if (m.do === 'bottom-tab') { e.preventDefault(); chordUntil = 0; P.patch('bottom', { open: true, panel: 'classic' }); P.patchView('bottom', app.state.tab, { tab: m.tab }); }
      else if (m.do === 'insp-tab') { e.preventDefault(); P.patchView('insp', app.state.tab, { tab: m.tab }); P.patch('insp', { open: true, folded: false }); }
      else if (m.do === 'bottom-cycle') { e.preventDefault(); bottomHeight(app, P); }
      else if (m.do === 'bottom-max') { if (!P.get('bottom').open) return; e.preventDefault(); P.patch('bottom', { max: !P.get('bottom').max }); }
      else { e.preventDefault(); toggleBottom(P); chordUntil = P.get('bottom').open ? Date.now() + 1500 : 0; }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
