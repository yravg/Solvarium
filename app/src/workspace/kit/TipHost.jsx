// The global tooltip (owner requirement: every control says what it is, with its shortcut, and "What is this?" leads to its help). One listener on the
// document reads data-tip / data-ctx (logic/tips.js), so no control registers itself. The native title is lifted while the tip shows, so there is one tooltip.
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { readTip } from '../logic/tips.js';
import { getHotkeys, detectPlatform } from '../logic/hotkeys.js';
import { tr } from '../../i18n/index.js';

const SHOW_MS = 550;
export default function TipHost({ app }) {
  const [tip, setTip] = useState(null);
  const st = useRef({ timer: 0, el: null, title: null });
  useEffect(() => {
    const s = st.current;
    const hide = () => {
      clearTimeout(s.timer);
      if (s.el && s.title != null && !s.el.getAttribute('title')) s.el.setAttribute('title', s.title);
      s.el = null; s.title = null; setTip(null);
    };
    const show = (el, delay) => {
      const t = readTip(el, { hotkeys: getHotkeys(), platform: detectPlatform() });
      if (!t) { if (s.el) hide(); return; }
      const holder = el.closest('[data-tip]') || el.closest('[data-ctx]') || el;
      if (holder === s.el) return;
      hide();
      s.el = holder;
      s.timer = setTimeout(() => {
        const r = holder.getBoundingClientRect();
        s.title = holder.getAttribute('title'); if (s.title != null) holder.removeAttribute('title');
        const w = Math.min(280, window.innerWidth - 16);
        setTip({ ...t, x: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)), y: r.bottom + 6 > window.innerHeight - 90 ? Math.max(8, r.top - 74) : r.bottom + 6 });
      }, delay);
    };
    const over = (e) => { if (e.pointerType === 'touch' || !e.target.closest) return; if (e.target.closest('.kit-tip')) { clearTimeout(s.timer); return; } show(e.target, SHOW_MS); };
    const out = (e) => { if (e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.kit-tip')) return; if (s.el && (!e.relatedTarget || !s.el.contains(e.relatedTarget))) hide(); };
    const focus = (e) => { if (e.target.closest && e.target.matches && e.target.matches(':focus-visible')) show(e.target, 0); };
    const key = (e) => { if (e.key === 'Escape') hide(); };
    document.addEventListener('pointerover', over, true);
    document.addEventListener('pointerout', out, true);
    document.addEventListener('focusin', focus, true);
    document.addEventListener('focusout', hide, true);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('keydown', key, true);
    window.addEventListener('scroll', hide, true);
    return () => {
      hide();
      document.removeEventListener('pointerover', over, true); document.removeEventListener('pointerout', out, true); document.removeEventListener('focusin', focus, true);
      document.removeEventListener('focusout', hide, true); document.removeEventListener('pointerdown', hide, true); document.removeEventListener('keydown', key, true); window.removeEventListener('scroll', hide, true);
    };
  }, []);
  if (!tip) return null;
  return createPortal(
    <div className="kit-tip" role="tooltip" data-testid="kit-tip" style={{ left: tip.x, top: tip.y }}>
      <div className="kt-tx">{tip.text}{tip.key ? <kbd>{tip.key}</kbd> : null}</div>
      {tip.scope ? <button type="button" className="kt-what" data-testid="kit-tip-what" onClick={() => { app.wsApi().tip.whatIsThis(tip.scope); setTip(null); }}>{tr('ws.kit.what_is')}</button> : null}
    </div>,
    document.body,
  );
}
