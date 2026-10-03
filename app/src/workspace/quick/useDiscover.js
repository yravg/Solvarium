// Discoverability effects of the quick-access layer (U12): shortcuts in tooltips, text alternatives for icon-only buttons, the F1 context
// (what the user pointed at), the first-steps flags, and the tip chip of the strip. Everything can be switched off in the U12 window
// (prefs airl.ws.U12.*): tips, shortcuts in tooltips, reduce hints.
import { useEffect, useRef } from 'react';
import { getLocale } from '../../i18n/index.js';
import { getQuick } from '../logic/quick.js';
import { tooltipIndex, TOOLTIP_ALIASES, withShortcut, nextTip, tickFlag } from '../logic/discover.js';
import { effectiveKeys } from '../logic/keys.js';
import { builtinKeys } from '../logic/commands.js';

const nameOf = (el) => {
  if (!el || !el.getAttribute) return '';
  const own = el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('placeholder');
  const t = own || (el.textContent || '').replace(/\s+/g, ' ').trim();
  return t.replace(/\s*\((?:[A-Za-z]+\+)*[A-Za-z0-9?]+\)$/, '').slice(0, 80); // without the shortcut a tooltip appended
};

export default function useDiscover({ app, build, keymap, platform, ready, qs }) {
  const prefs = app.wsApi().prefs('U12');
  const lastHover = useRef(null);
  const cache = useRef({ k: '', idx: null, byId: null });

  // F1 asks "what is the user pointing at": the focused control, else the one under the pointer
  const q = getQuick();
  q.hooks.helpAt = () => {
    const f = document.activeElement, el = f && f !== document.body ? f : lastHover.current;
    const btn = el && el.closest ? (el.closest('button, [role="button"], a, input, select, textarea, [title], [aria-label]') || el) : el;
    const frame = el && el.closest ? el.closest('[data-ws-gid]') : null;
    const fid = frame ? ((frame.getAttribute('data-testid') || '').replace(/^ws-win-/, '').replace(/#\d+$/, '')) : null;
    q.help({ label: nameOf(btn), tab: app.state.tab, featureId: fid || null });
  };

  useEffect(() => {
    const index = () => {
      const key = getLocale() + '|' + keymap.version() + '|' + platform;
      if (cache.current.k !== key) { const cmds = build(); cache.current = { k: key, idx: tooltipIndex(cmds, TOOLTIP_ALIASES), byId: new Map(cmds.map(c => [c.id, c])) }; }
      return cache.current;
    };
    const over = (e) => {
      const t = e.target;
      if (!t || !t.closest) return;
      lastHover.current = t;
      if (!ready || prefs.get('tooltips', true) === false) return;
      const el = t.closest('button, [role="button"], a');
      if (!el || el.closest('[data-wq-capture]') || el.getAttribute('data-wq-tip')) return;
      const name = nameOf(el);
      if (!name) return;
      const { idx, byId } = index();
      const id = idx.get(String(name).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()) || idx.get(String(el.textContent || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim());
      const cmd = id && byId.get(id);
      if (!cmd) return;
      const keys = effectiveKeys(cmd, keymap);
      if (!keys.length) return;
      el.setAttribute('title', withShortcut(el.getAttribute('title') || name, keys, platform));
      el.setAttribute('data-wq-tip', '1');
    };
    document.addEventListener('mouseover', over, true);
    return () => document.removeEventListener('mouseover', over, true);
  }, [ready, platform]);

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
