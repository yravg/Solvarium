// Composer billing row pieces (CH04, CH05): balance chip, key chip and the "Use Solvarium credits | Use my API key" switch.
import React from 'react';
import { putMe } from '../../../chat/api.js';
import { tr, useLocale, Ic, useMe, refreshMe } from './base.jsx';
import { walletOf, balanceTone, formatCredits, keyChipText, keyChipTone, switchMode } from './logic.js';
import { KeySheet } from './KeySheet.jsx';

export function BalanceChip({ api, me, onOpen }) {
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

const keyWord = (w) => (w === 'unset' ? tr('ws.cbill.key_unset') : w === 'invalid' ? tr('ws.cbill.key_invalid') : w === 'connected' ? tr('ws.cbill.key_connected') : w);
/** byok: { status, provider, hint } from GET me (or the host's local model setup); falls back to me.byok. */
export function KeyChip({ api, byok, me, onOpen }) {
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

/**
 * mode: 'credits' | 'byok' (controlled by the host; defaults to me.mode). onChange(mode) after the rules of CHS-062 allow it.
 * With no key the key sheet opens (onNeedKey, or the sheet here) and the mode stays until a key passes its test.
 */
export function BillingSwitch({ api, me, mode, streaming = false, byok, store, onChange, onNeedKey }) {
  useLocale();
  const { status, me: m } = useMe(me);
  const cur = mode || (m && m.mode) || 'credits';
  const b = byok !== undefined ? byok : (m && m.byok) || null;
  const [sheet, setSheet] = React.useState(false);
  const apply = (next) => {
    if (next === cur) return;
    if (onChange) onChange(next);
    if (status === 'ready') putMe({ mode: next }).then(r => { if (r.ok) refreshMe(); });
  };
  const pick = (target) => {
    const r = switchMode(target, { current: cur, streaming, byok: b });
    if (r.locked) return;
    if (r.openKeySheet) { if (onNeedKey) onNeedKey(); else setSheet(true); return; }
    apply(r.mode);
  };
  return (
    <span className="cbill cb-in">
      <span className={'c-seg' + (streaming ? ' lk' : '')} role="group" aria-label={tr('ws.cbill.billing')} title={streaming ? tr('ws.cbill.switch_locked') : undefined} data-testid="cbill-switch">
        <button type="button" aria-pressed={cur === 'credits'} aria-disabled={streaming || undefined} onClick={() => pick('credits')} data-testid="cbill-mode-credits"><Ic n="coin" />{tr('ws.cbill.use_credits')}</button>
        <button type="button" aria-pressed={cur === 'byok'} aria-disabled={streaming || undefined} onClick={() => pick('byok')} data-testid="cbill-mode-byok"><Ic n="key" />{tr('ws.cbill.use_key')}</button>
      </span>
      {sheet ? <KeySheet api={api} store={store} byok={b} onClose={() => setSheet(false)} onSaved={() => { setSheet(false); apply('byok'); }} /> : null}
    </span>
  );
}
