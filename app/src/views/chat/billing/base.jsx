// Shared pieces of the chat billing UI: strings, glyphs, the GET me cache and the sheet dialog (focus trap, Esc, focus return).
import React from 'react';
import { createPortal } from 'react-dom';
import { tr, addStrings, useLocale } from '../../../i18n/index.js';
import strings from '../../../i18n/ws/chatbill.json' with { type: 'json' };
import { getMe } from '../../../chat/api.js';
import { readAccount } from '../../../projects/account.js';
import { bestEffort } from '../../../util/safe.js';
import './billing.css';

addStrings(strings);
export { tr, useLocale };

// Board glyphs (docs/design/chat-shell-canvas/chat-ui.mjs G): 24-unit strokes.
const P = {
  coin: <><circle cx="12" cy="12" r="8" /><path d="M12 8v8M9.5 10h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3H15" /></>,
  key: <><circle cx="8" cy="15" r="4" /><path d="M11 12l8-8M16 7l3 3" /></>,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.5l4.5 4.5L19 7" />,
  back: <path d="M15 6l-6 6 6 6" />,
  chevr: <path d="M9 6l6 6-6 6" />,
  globe: <><circle cx="12" cy="12" r="8" /><path d="M4 12h16M12 4c3 3 3 13 0 16M12 4c-3 3-3 13 0 16" /></>,
};
export function Ic({ n, s = 14, w = 1.8 }) {
  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}>{P[n]}</svg>;
}

// ---------------------------------------------------------------- GET me, shared by every component on the page
// status: 'loading' | 'ready' | 'offline' (no server, signed out or 404: the local-first path, no numbers shown).
let cache = { status: 'loading', me: null };
let inflight = null;
const subs = new Set();
const publish = (c) => { cache = c; subs.forEach(f => f(c)); return c; };
export function refreshMe() {
  if (!inflight) inflight = getMe().then(r => publish(r.ok && r.data ? { status: 'ready', me: r.data } : { status: 'offline', me: null }), () => publish({ status: 'offline', me: null })).finally(() => { inflight = null; });
  return inflight;
}
/** A component's view of me: the host's `me` prop when given (null = offline), else the shared fetch. */
export function useMe(meProp) {
  const own = meProp === undefined;
  const [c, setC] = React.useState(cache);
  React.useEffect(() => {
    if (!own) return undefined;
    subs.add(setC);
    if (cache.status === 'loading') refreshMe(); else setC(cache);
    return () => { subs.delete(setC); };
  }, [own]);
  if (!own) return { status: meProp ? 'ready' : 'offline', me: meProp || null };
  return c;
}

/** Sign in from a credits sheet: asks the accounts API when the sheet opens (the page may have loaded while the API was down, which hides
 *  every other sign-in), and gives a handler that goes to /login only when the visitor is signed out; null with no API or when signed in. */
export function useSignIn() {
  const [state, setState] = React.useState(null);
  React.useEffect(() => {
    let live = true;
    readAccount().then(a => { if (live) setState(a.state); }, bestEffort('credits sheet: account state unknown, no sign-in button'));
    return () => { live = false; };
  }, []);
  return state === 'signed-out' ? () => window.location.assign('/login' + window.location.search) : null;
}

// ---------------------------------------------------------------- dialogs
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
/** Focus trap for a modal: first focus inside, Tab cycles, Esc calls onEsc, focus returns to the opener on close. */
export function useTrap(ref, open, onEsc) {
  const escRef = React.useRef(onEsc);
  escRef.current = onEsc;
  React.useEffect(() => {
    if (!open) return undefined;
    const back = typeof document !== 'undefined' ? document.activeElement : null;
    const host = ref.current;
    if (!host) return undefined;
    const first = host.querySelector('[data-autofocus]') || host.querySelector(FOCUSABLE);
    (first || host).focus();
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); if (escRef.current) escRef.current(); return; }
      if (e.key !== 'Tab') return;
      const f = [...host.querySelectorAll(FOCUSABLE)].filter(x => x.getClientRects().length);
      if (!f.length) { e.preventDefault(); return; }
      const a = f[0], z = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === a || document.activeElement === host)) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    host.addEventListener('keydown', onKey);
    return () => { host.removeEventListener('keydown', onKey); if (back && back.focus && document.contains(back)) back.focus(); };
  }, [open]);
}

/** Right-hand sheet over a 24 % scrim (boards CH04, CH05). onBack shows the back arrow (Back to wallet). */
export function Sheet({ title, onClose, onBack, backLabel, foot, wide = false, testid, children }) {
  const ref = React.useRef(null);
  const id = React.useId();
  useTrap(ref, true, onClose);
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="cbill cb-layer">
      <div className="c-scr" onClick={onClose} aria-hidden="true" />
      <div ref={ref} className={'c-sh' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} data-testid={testid}>
        <div className="c-shh">
          {onBack ? <button type="button" className="ib" aria-label={backLabel || tr('ws.cbill.back_wallet')} onClick={onBack} data-testid="cbill-back"><Ic n="back" /></button> : null}
          <h2 id={id}>{title}</h2>
          <button type="button" className="x" aria-label={tr('ws.cbill.close')} onClick={onClose} data-testid="cbill-close"><Ic n="x" /></button>
        </div>
        <div className="c-shb">{children}</div>
        {foot ? <div className="c-shf">{foot}</div> : null}
      </div>
    </div>,
    document.body);
}
