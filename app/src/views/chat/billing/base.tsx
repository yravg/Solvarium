// Shared pieces of the chat billing UI: strings, glyphs, the GET me cache and the sheet dialog (focus trap, Esc, focus return).
import { useEffect, useId, useRef, useState } from 'react';
import type { ReactElement, ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { tr, addStrings, useLocale } from '../../../i18n/index.js';
import strings from '../../../i18n/ws/chatbill.json' with { type: 'json' };
import { getMe } from '../../../chat/api.ts';
import { readAccount } from '../../../projects/account.ts';
import { bestEffort } from '../../../util/safe.ts';
import type { BillingMe } from './logic.ts';
import './billing.css';

addStrings(strings);
export { tr, useLocale };

const P = {
  coin: <><circle cx="12" cy="12" r="8" /><path d="M12 8v8M9.5 10h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3H15" /></>,
  key: <><circle cx="8" cy="15" r="4" /><path d="M11 12l8-8M16 7l3 3" /></>,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.5l4.5 4.5L19 7" />,
  back: <path d="M15 6l-6 6 6 6" />,
  chevr: <path d="M9 6l6 6-6 6" />,
  globe: <><circle cx="12" cy="12" r="8" /><path d="M4 12h16M12 4c3 3 3 13 0 16M12 4c-3 3-3 13 0 16" /></>,
} as const;

export type BillingIconName = keyof typeof P;

export function Ic({ n, s = 14, w = 1.8 }: { n: BillingIconName; s?: number; w?: number }): ReactElement {
  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}>{P[n]}</svg>;
}

export interface MeCacheState {
  status: 'loading' | 'ready' | 'offline';
  me: BillingMe | null;
}

let cache: MeCacheState = { status: 'loading', me: null };
let inflight: Promise<MeCacheState> | null = null;
const subs = new Set<(c: MeCacheState) => void>();
const publish = (c: MeCacheState): MeCacheState => { cache = c; subs.forEach(f => f(c)); return c; };

export function refreshMe(): Promise<MeCacheState> {
  if (!inflight) {
    inflight = getMe()
      .then(
        (r: { ok?: boolean; data?: BillingMe }) => publish(r.ok && r.data ? { status: 'ready', me: r.data } : { status: 'offline', me: null }),
        () => publish({ status: 'offline', me: null }),
      )
      .finally(() => { inflight = null; });
  }
  return inflight;
}

export function useMe(meProp?: BillingMe | null): MeCacheState {
  const own = meProp === undefined;
  const [c, setC] = useState<MeCacheState>(cache);
  useEffect(() => {
    if (!own) return undefined;
    subs.add(setC);
    if (cache.status === 'loading') refreshMe(); else setC(cache);
    return () => { subs.delete(setC); };
  }, [own]);
  if (!own) return { status: meProp ? 'ready' : 'offline', me: meProp || null };
  return c;
}

export function useSignIn(): (() => void) | null {
  const [state, setState] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    readAccount().then((a: { state: string }) => { if (live) setState(a.state); }, bestEffort('credits sheet: account state unknown, no sign-in button'));
    return () => { live = false; };
  }, []);
  return state === 'signed-out' ? () => window.location.assign('/login' + window.location.search) : null;
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function useTrap(ref: RefObject<HTMLElement | null>, open: boolean, onEsc?: () => void): void {
  const escRef = useRef(onEsc);
  escRef.current = onEsc;
  useEffect(() => {
    if (!open) return undefined;
    const back = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    const host = ref.current;
    if (!host) return undefined;
    const first = host.querySelector<HTMLElement>('[data-autofocus]') || host.querySelector<HTMLElement>(FOCUSABLE);
    (first || host).focus();
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') { e.stopPropagation(); if (escRef.current) escRef.current(); return; }
      if (e.key !== 'Tab') return;
      const f = Array.from(host.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(x => x.getClientRects().length);
      if (!f.length) { e.preventDefault(); return; }
      const a = f[0];
      const z = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === a || document.activeElement === host)) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    host.addEventListener('keydown', onKey);
    return () => {
      host.removeEventListener('keydown', onKey);
      if (back && back.focus && document.contains(back)) back.focus();
    };
  }, [open, ref]);
}

export interface SheetProps {
  title: string;
  onClose?: () => void;
  onBack?: () => void;
  backLabel?: string;
  foot?: ReactNode;
  wide?: boolean;
  testid?: string;
  children?: ReactNode;
}

export function Sheet({ title, onClose, onBack, backLabel, foot, wide = false, testid, children }: SheetProps): ReactElement | null {
  const ref = useRef<HTMLDivElement | null>(null);
  const id = useId();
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
    document.body,
  );
}
