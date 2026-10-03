// Keyboard of the shell panels. Alt+1..9 jump to the numbered rail slot, Alt+I toggles the inspector, Ctrl+J the bottom dock.
// The window host owns F2, F6, Alt(+Shift)+arrows, Ctrl+Alt+1..9, Alt+Shift+Enter and Esc: none of those are used here.
import { useEffect } from 'react';
import { getPanels } from '../logic/panels.js';

// Navigator slot: closed -> open, folded -> unfolded, open -> closed.
export function toggleNav(P) {
  const n = P.get('nav');
  if (!n.open) P.patch('nav', { open: true, folded: false });
  else if (n.folded) P.patch('nav', { folded: false });
  else P.patch('nav', { open: false });
}
export const toggleInspector = (P) => P.patch('insp', { open: !P.get('insp').open, folded: false });
export const toggleBottom = (P) => P.patch('bottom', { open: !P.get('bottom').open });

const typing = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

// Pure: which action a key event means (null for none). Node tests use it.
export function matchPanelKey(e) {
  const k = e.key, c = !!(e.ctrlKey || e.metaKey), a = !!e.altKey, s = !!e.shiftKey;
  if (a && !c && !s && /^[1-9]$/.test(k)) return { do: 'rail', n: Number(k) };
  if (a && !c && !s && (k === 'i' || k === 'I')) return { do: 'inspector' };
  if (c && !a && !s && (k === 'j' || k === 'J')) return { do: 'bottom' };
  return null;
}

export function useShellKeys(app) {
  useEffect(() => {
    const onKey = (e) => {
      const m = matchPanelKey(e);
      if (!m) return;
      if (m.do !== 'bottom' && typing(e.target)) return; // Alt+digit types characters on some layouts
      const P = getPanels();
      if (m.do === 'rail') { if (app._wsRailGo && app._wsRailGo(m.n)) e.preventDefault(); }
      else if (m.do === 'inspector') { e.preventDefault(); toggleInspector(P); }
      else { e.preventDefault(); toggleBottom(P); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
