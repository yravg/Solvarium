import { useEffect } from 'react';
import { getPanels, INSP_KEYS, nextHeight } from '../logic/panels.js';
import { goTab } from '../logic/headerNav.js';

export interface PanelSectionState {
  open?: boolean;
  folded?: boolean;
  max?: boolean;
  kpi?: string;
  density?: string;
  h?: number;
  tab?: string;
  [key: string]: unknown;
}

export interface PanelsStoreLike {
  get: (section: string) => PanelSectionState;
  patch: (section: string, patch: Record<string, unknown>) => void;
  view: (section: string, tab: string) => Record<string, unknown>;
  patchView: (section: string, tab: string, patch: Record<string, unknown>) => void;
  all: () => Record<string, PanelSectionState>;
  subscribe: (fn: () => void) => () => void;
  version: () => number;
}

export interface PanelKeyEventLike {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}

export interface PanelKeyContext {
  chord?: boolean;
  inDock?: boolean;
}

export type PanelKeyMatch =
  | { do: 'bottom-tab'; tab: string }
  | { do: 'bottom-cycle' }
  | { do: 'insp-tab'; tab: string }
  | { do: 'bottom-max' }
  | { do: 'nav' }
  | { do: 'pane'; n: number }
  | { do: 'rail'; n: number }
  | { do: 'inspector' }
  | { do: 'bottom' }
  | { do: 'materials' };

export interface NavInputEventLike {
  type?: string;
  key?: string;
  button?: number;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
}

export type NavInputMatch = { do: 'back' | 'forward' };

export interface ShellKeysAppLike {
  state: {
    tab: string;
    gantt?: { view?: string; showMaterials?: boolean };
  };
  setState: (patch: Record<string, unknown>) => void;
  gtSet?: (key: string, value: boolean) => void;
  toastUndo?: (msg: string) => void;
  _wsPaneToggle?: (n: number) => void;
  _wsRailGo?: (n: number) => boolean;
}

export function toggleNav(P: PanelsStoreLike): void {
  const n = P.get('nav');
  if (!n.open) P.patch('nav', { open: true, folded: false });
  else if (n.folded) P.patch('nav', { folded: false });
  else P.patch('nav', { open: false });
}

export const toggleInspector = (P: PanelsStoreLike): void => P.patch('insp', { open: !P.get('insp').open, folded: false });
export const toggleBottom = (P: PanelsStoreLike): void => P.patch('bottom', { open: !P.get('bottom').open });

export const BOTTOM_KEYS: Record<string, string> = {
  D: 'pred', F: 'succ', A: 'assign', G: 'general', T: 'status', R: 'report',
  P: 'problems', L: 'log', S: 'resources', E: 'eva', C: 'console', N: 'notes',
};
const CHORD = ['report', 'problems', 'log', 'resources', 'eva', 'console', 'notes', 'pred', 'succ', 'assign'] as const;
export const chordTab = (k: string | number): string => CHORD[(Number(k) + 9) % 10];

const typing = (el: EventTarget | null): boolean => {
  if (!el || typeof el !== 'object') return false;
  const h = el as HTMLElement;
  return Boolean(h.isContentEditable || (h.tagName && /^(INPUT|TEXTAREA|SELECT)$/.test(h.tagName)));
};

export function matchPanelKey(e: PanelKeyEventLike, ctx: PanelKeyContext = {}): PanelKeyMatch | null {
  const k = e.key, c = !!(e.ctrlKey || e.metaKey), a = !!e.altKey, s = !!e.shiftKey;
  if (ctx.chord && !c && !a && !s && /^[0-9]$/.test(k)) return { do: 'bottom-tab', tab: chordTab(k) };
  if (c && s && !a && (k === 'j' || k === 'J')) return { do: 'bottom-cycle' };
  const inspKeys = INSP_KEYS as Record<string, string>;
  if (c && a && !s && e.code && /^Key[A-Z]$/.test(e.code) && inspKeys[e.code.slice(3)]) {
    return { do: 'insp-tab', tab: inspKeys[e.code.slice(3)] };
  }
  if (s && !c && !a && k === 'Escape') return { do: 'bottom-max' };
  if (a && !c && !s && k === '0') return { do: 'nav' };
  if (a && !c && !s && /^[1-9]$/.test(k)) return ctx.inDock ? { do: 'pane', n: Number(k) } : { do: 'rail', n: Number(k) };
  if (a && !c && !s && (k === 'i' || k === 'I')) return { do: 'inspector' };
  if (c && !a && !s && (k === 'j' || k === 'J')) return { do: 'bottom' };
  if (c && !a && !s && (k === 'm' || k === 'M')) return { do: 'materials' };
  if (a && s && !c) {
    const L = e.code && /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : String(k).toUpperCase();
    if (BOTTOM_KEYS[L]) return { do: 'bottom-tab', tab: BOTTOM_KEYS[L] };
  }
  return null;
}

export function matchNavInput(e: NavInputEventLike): NavInputMatch | null {
  if (e.type === 'keydown' || e.type === 'keyup') {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return null;
    return e.key === 'ArrowLeft' ? { do: 'back' } : e.key === 'ArrowRight' ? { do: 'forward' } : null;
  }
  if (e.button === 3) return { do: 'back' };
  return e.button === 4 ? { do: 'forward' } : null;
}

export function bottomHeight(app: Pick<ShellKeysAppLike, 'state'>, P: PanelsStoreLike, patch?: Record<string, unknown>): void {
  const el = document.querySelector('[data-testid="bp-panel"]');
  const host = el && el.parentElement;
  const hostH = host ? host.clientHeight : 800;
  const p = (patch || nextHeight(P.get('bottom'), hostH)) as Record<string, unknown>;
  P.patch('bottom', { open: true, ...p });
  if (p.h) P.patchView('bottom', app.state.tab, { tab: P.view('bottom', app.state.tab).tab, h: p.h });
}

export function useShellKeys(app: ShellKeysAppLike): void {
  useEffect(() => {
    let chordUntil = 0, goUntil = 0;
    const onKey = (e: KeyboardEvent): void => {
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !typing(e.target)) {
        if (Date.now() < goUntil && /^[a-zA-Z]$/.test(e.key)) {
          goUntil = 0;
          const t: string | null = goTab(e.key);
          if (t) { e.preventDefault(); app.setState({ tab: t, menu: null }); }
          return;
        }
        if ((e.key === 'g' || e.key === 'G') && !e.shiftKey) { goUntil = Date.now() + 1500; return; }
      }
      const targetEl = e.target as Element | null;
      const m = matchPanelKey(e, {
        chord: Date.now() < chordUntil,
        inDock: !!(targetEl && typeof targetEl.closest === 'function' && targetEl.closest('.ws-insp')),
      });
      if (!m) return;
      if (m.do !== 'bottom' && typing(e.target)) return;
      if (m.do === 'materials') {
        const g = app.state.gantt || {};
        if (app.state.tab === 'gantt' && (g.view === undefined || g.view === 'act' || g.view === 'mat')) return;
        if (app.gtSet) {
          e.preventDefault();
          app.gtSet('showMaterials', !g.showMaterials);
          if (app.toastUndo) app.toastUndo(g.showMaterials ? 'Material rows hidden' : 'Material rows shown on the Gantt');
        }
        return;
      }
      const P = getPanels() as PanelsStoreLike;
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
