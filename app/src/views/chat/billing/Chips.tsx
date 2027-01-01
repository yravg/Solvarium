// Composer billing row pieces (CH04, CH05): balance chip, key chip and the "Use Solvarium credits | Use my API key" switch.
import { useState } from 'react';
import type { ReactElement } from 'react';
import { putMe } from '../../../chat/api.ts';
import { tr, useLocale, Ic, useMe, refreshMe } from './base.tsx';
import { walletOf, balanceTone, formatCredits, keyChipText, keyChipTone, switchMode } from './logic.ts';
import type { BillingMe, BillingMode, ByokInfo } from './logic.ts';
import { KeySheet } from './KeySheet.tsx';
import type { ModelStoreLike } from './KeySheet.tsx';

export interface BalanceChipProps {
  api?: unknown;
  me?: BillingMe | null;
  onOpen?: () => void;
}

export function BalanceChip({ me, onOpen }: BalanceChipProps): ReactElement {
  useLocale();
  const { status, me: m } = useMe(me);
  const w = walletOf(m);
  if (status === 'loading') return <span className="cbill cb-in"><span className="c-chip off" aria-busy="true" data-testid="cbill-balance"><i />{tr('ws.cbill.loading')}</span></span>;
  if (!w) return <span className="cbill cb-in"><button type="button" className="c-chip off" onClick={onOpen} data-testid="cbill-balance" data-offline="1"><i />{tr('ws.cbill.sign_in_credits')}</button></span>;
  const tone = balanceTone(w.balance, 'credits');
  return (
    <span className="cbill cb-in">
      <button type="button" className={'c-chip' + (tone ? ' ' + tone : '')} onClick={onOpen} title={tr('ws.cbill.balance_tip')} data-testid="cbill-balance" data-tone={tone || 'ok'}>
        <i />{tr('ws.cbill.credits_n', { n: formatCredits(w.balance) })}
      </button>
    </span>
  );
}

const keyWord = (w: string): string => (w === 'unset' ? tr('ws.cbill.key_unset') : w === 'invalid' ? tr('ws.cbill.key_invalid') : w === 'connected' ? tr('ws.cbill.key_connected') : w);

export interface KeyChipProps {
  api?: unknown;
  byok?: ByokInfo | null;
  me?: BillingMe | null;
  onOpen?: () => void;
}

export function KeyChip({ byok, me, onOpen }: KeyChipProps): ReactElement {
  useLocale();
  const { me: m } = useMe(byok !== undefined ? null : me);
  const b = byok !== undefined ? byok : (m && m.byok) || null;
  const tone = keyChipTone(b);
  return (
    <span className="cbill cb-in">
      <button type="button" className={'c-chip ' + tone} onClick={onOpen} title={tr('ws.cbill.key_tip')} data-testid="cbill-keychip" data-tone={tone}>
        <i />{keyChipText(b).map(keyWord).join(' · ')}
      </button>
    </span>
  );
}

export interface BillingSwitchProps {
  api?: unknown;
  me?: BillingMe | null;
  mode?: BillingMode | string;
  streaming?: boolean;
  byok?: ByokInfo | null;
  store?: ModelStoreLike | null;
  onChange?: (mode: BillingMode) => void;
  onNeedKey?: () => void;
}

export function BillingSwitch({ api, me, mode, streaming = false, byok, store, onChange, onNeedKey }: BillingSwitchProps): ReactElement {
  useLocale();
  const { status, me: m } = useMe(me);
  const cur: BillingMode = (mode || (m && m.mode) || 'credits') === 'byok' ? 'byok' : 'credits';
  const b = byok !== undefined ? byok : (m && m.byok) || null;
  const [sheet, setSheet] = useState(false);
  const apply = (next: BillingMode): void => {
    if (next === cur) return;
    if (onChange) onChange(next);
    if (status === 'ready') putMe({ mode: next }).then((r: { ok?: boolean }) => { if (r.ok) refreshMe(); });
  };
  const pick = (target: BillingMode): void => {
    const r = switchMode(target, { current: cur, streaming, byok: b });
    if (r.locked) return;
    if (r.openKeySheet) { if (onNeedKey) onNeedKey(); else setSheet(true); return; }
    apply(r.mode);
  };
  return (
    <span className="cbill cb-in">
      <span className={'c-seg' + (streaming ? ' lk' : '')} role="group" aria-label={tr('ws.cbill.billing') + ' ' + tr('ws.cbill.q_mode')} title={streaming ? tr('ws.cbill.switch_locked') : undefined} data-testid="cbill-switch">
        <button type="button" aria-pressed={cur === 'credits'} aria-disabled={streaming || undefined} onClick={() => pick('credits')} data-testid="cbill-mode-credits"><Ic n="coin" />{tr('ws.cbill.use_credits')}</button>
        <button type="button" aria-pressed={cur === 'byok'} aria-disabled={streaming || undefined} onClick={() => pick('byok')} data-testid="cbill-mode-byok"><Ic n="key" />{tr('ws.cbill.use_key')}</button>
      </span>
      {sheet ? <KeySheet api={api} store={store} byok={b} onClose={() => setSheet(false)} onSaved={() => { setSheet(false); apply('byok'); }} /> : null}
    </span>
  );
}
