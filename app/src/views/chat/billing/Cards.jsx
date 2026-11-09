// Cards above the composer (CH04, CH05): server gate cards, the low-balance banner and the out-of-credits card.
import React from 'react';
import { tr, useLocale, useMe } from './base.jsx';
import { gateView, walletOf, isLow, isOut } from './logic.js';

const TOAST_MS = 8000;
/**
 * gate: the server's Gate JSON { code, message, cta }. The message shows as sent; the one button comes from cta
 * (onAction(action, gate) with action 'topup' | 'byok' | 'plans' | 'fixkey' | 'retry' | 'credits-once'). model_not_in_provider is a toast
 * that leaves after 8 s (onDismiss).
 */
export function GateCard({ api, gate, onAction, onDismiss }) {
  useLocale();
  const v = gateView(gate);
  const toast = !!(v && v.toast);
  React.useEffect(() => {
    if (!toast || !onDismiss) return undefined;
    const id = setTimeout(onDismiss, TOAST_MS);
    return () => clearTimeout(id);
  }, [toast, gate]);
  if (!v) return null;
  const btn = v.cta ? <button type="button" className={toast ? undefined : 'bt'} onClick={() => onAction && onAction(v.cta.action, gate)} data-testid="cbill-gate-cta">{v.cta.label || tr(v.cta.labelKey)}</button> : null;
  if (toast) return <div className="cbill"><div className="c-toast" role="status" data-testid="cbill-gate" data-code={v.code}>{v.message}{btn}</div></div>;
  return (
    <div className="cbill" data-testid="cbill-gate" data-code={v.code}>
      <div className={'c-card' + (v.tone === 'bad' ? '' : ' w')} role="alert">
        <div className="hd"><b>{tr(v.titleKey)}</b><span className="c-mono" style={{ color: 'var(--muted)' }}>{v.code}</span></div>
        <p>{v.message}</p>
        {btn ? <div className="ra">{btn}</div> : null}
      </div>
    </div>
  );
}

/** Low balance (1 to 9 credits) in credits mode only, never with a key (CHS-054). mode defaults to me.mode. */
export function LowBalanceBanner({ api, me, mode, onTopUp, onUseKey }) {
  useLocale();
  const { me: m } = useMe(me);
  const w = walletOf(m), md = mode || (m && m.mode) || 'credits';
  if (!w || !isLow(w.balance, md)) return null;
  return (
    <div className="cbill" data-testid="cbill-low">
      <div className="c-ban" role="status">{tr('ws.cbill.low')}
        <button type="button" className="lnk" onClick={onTopUp}>{tr('ws.cbill.top_up')}</button>·
        <button type="button" className="lnk" onClick={onUseKey}>{tr('ws.cbill.use_key')}</button>
      </div>
    </div>
  );
}

/** At 0 credits in credits mode: Send is off (the host reads canSend), the draft stays, Top up and Use my API key (CHS-055). */
export function OutOfCredits({ api, me, mode, onTopUp, onUseKey }) {
  useLocale();
  const { me: m } = useMe(me);
  const w = walletOf(m), md = mode || (m && m.mode) || 'credits';
  if (!w || !isOut(w.balance, md)) return null;
  return (
    <div className="cbill" data-testid="cbill-out">
      <div className="c-card w" role="alert"><b>{tr('ws.cbill.out_title')}</b><p>{tr('ws.cbill.out_body')}</p>
        <div className="ra"><button type="button" className="bt" onClick={onTopUp}>{tr('ws.cbill.top_up')}</button>
          <button type="button" className="bg" onClick={onUseKey}>{tr('ws.cbill.use_key')}</button></div>
      </div>
    </div>
  );
}
