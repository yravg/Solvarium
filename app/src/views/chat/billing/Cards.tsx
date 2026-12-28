// Cards above the composer (CH04, CH05): server gate cards, the low-balance banner and the out-of-credits card.
import { useEffect } from 'react';
import type { ReactElement } from 'react';
import { tr, useLocale, useMe } from './base.tsx';
import { gateView, walletOf, isLow, isOut } from './logic.ts';
import type { BillingMe, BillingMode, GateCtaAction, GateInput } from './logic.ts';

const TOAST_MS = 8000;

export interface GateCardProps {
  api?: unknown;
  gate: GateInput | null | undefined;
  onAction?: (action: GateCtaAction, gate: GateInput | null | undefined) => void;
  onDismiss?: () => void;
}

export function GateCard({ gate, onAction, onDismiss }: GateCardProps): ReactElement | null {
  useLocale();
  const v = gateView(gate);
  const toast = !!(v && v.toast);
  useEffect(() => {
    if (!toast || !onDismiss) return undefined;
    const id = setTimeout(onDismiss, TOAST_MS);
    return () => clearTimeout(id);
  }, [toast, gate, onDismiss]);
  if (!v) return null;
  const cta = v.cta;
  const btn = cta ? <button type="button" className={toast ? undefined : 'bt'} onClick={() => onAction && onAction(cta.action, gate)} data-testid="cbill-gate-cta">{cta.label || tr(cta.labelKey)}</button> : null;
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

export interface CreditNoticeProps {
  api?: unknown;
  me?: BillingMe | null;
  mode?: BillingMode | string;
  onTopUp?: () => void;
  onUseKey?: () => void;
}

export function LowBalanceBanner({ me, mode, onTopUp, onUseKey }: CreditNoticeProps): ReactElement | null {
  useLocale();
  const { me: m } = useMe(me);
  const w = walletOf(m);
  const md = mode || (m && m.mode) || 'credits';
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

export function OutOfCredits({ me, mode, onTopUp, onUseKey }: CreditNoticeProps): ReactElement | null {
  useLocale();
  const { me: m } = useMe(me);
  const w = walletOf(m);
  const md = mode || (m && m.mode) || 'credits';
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
