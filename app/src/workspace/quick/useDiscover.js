// Discoverability effects of the quick-access layer (U12): text alternatives for icon-only buttons, the F1 context
// (what the user pointed at), the first-steps flags, and the tip chip of the strip. Everything can be switched off in the U12 window
// (prefs airl.ws.U12.*): tips, shortcuts in tooltips, reduce hints.
import { useEffect, useRef } from 'react';
import { getQuick } from '../logic/quick.js';
import { nextTip, tickFlag } from '../logic/discover.js';
import { stripKeys } from '../logic/tips.js';
import { effectiveKeys } from '../logic/keys.js';
import { builtinKeys } from '../logic/commands.js';

const nameOf = (el) => {
  if (!el || !el.getAttribute) return '';
  const own = el.getAttribute('aria-label') || el.getAttribute('data-wq-title') || el.getAttribute('title') || el.getAttribute('placeholder');
  return stripKeys(own || el.textContent).slice(0, 80); // without the shortcut a tooltip appended
};

export default function useDiscover({ app, build, keymap, platform, ready, qs }) {
  const prefs = app.wsApi().prefs('U12');
  const lastHover = useRef(null);

  // F1 asks "what is the user pointing at": the focused control, else the one under the pointer
  const q = getQuick();
  q.hooks.helpAt = () => {
    const f = document.activeElement, el = f && f !== document.body ? f : lastHover.current;
    const btn = el && el.closest ? (el.closest('button, [role="button"], a, input, select, textarea, [title], [aria-label]') || el) : el;
    const frame = el && el.closest ? el.closest('[data-ws-gid]') : null;
    const fid = frame ? ((frame.getAttribute('data-testid') || '').replace(/^ws-win-/, '').replace(/#\d+$/, '')) : null;
    q.help({ label: nameOf(btn), tab: app.state.tab, featureId: fid || null });
  };

  // the tooltip itself is quick/TipLayer.jsx; here only the element F1 will ask about is remembered
  useEffect(() => {
    const over = (e) => { lastHover.current = e.target; };
    document.addEventListener('mouseover', over, true);
    return () => document.removeEventListener('mouseover', over, true);
  }, []);

  // icon-only buttons get their title as the accessible name (text alternative)
  useEffect(() => {
    if (!ready) return undefined;
    const id = requestAnimationFrame(() => {
      for (const b of document.querySelectorAll('button:not([aria-label]), [role="button"]:not([aria-label])')) {
        if ((b.textContent || '').trim()) continue;
        const t = b.getAttribute('title');
        if (t) b.setAttribute('aria-label', t);
      }
    });
    return () => cancelAnimationFrame(id);
  });

  // what the user has tried (the onboarding checklist reads these)
  useEffect(() => {
    if (qs.open === 'palette') tickFlag('palette');
    if (qs.open === 'overlay') tickFlag('hotkeys');
  }, [qs.open]);
  useEffect(() => { if (app.state.ws && app.state.ws.wins && app.state.ws.wins.F28) tickFlag('hotkeys'); }, [app.state.ws]);

  // the tip chip: one tip at a time, never blocks, remembered when dismissed, off with "show tips" or "reduce hints"
  if (!ready || prefs.get('tips', true) === false || prefs.get('reduce', false)) return { tip: null };
  const dismissed = prefs.get('tipsDismissed', []);
  const t = nextTip(dismissed);
  if (!t) return { tip: null };
  const key = t.cmd ? (effectiveKeys({ id: t.cmd, keys: builtinKeys(t.cmd) }, keymap)[0] || '') : '';
  return { tip: { id: t.id, key, dismiss: () => { prefs.set('tipsDismissed', [...dismissed, t.id]); app.setState(s => ({ wsRev: (s.wsRev || 0) + 1 })); } } };
}
