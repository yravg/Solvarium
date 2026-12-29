import React, { useEffect, useState } from 'react';
import { tr } from '../i18n/index.ts';
import { PLANS, priceFor, formatMoney, currencyForCountry, normCountry } from './plans.js';
import { billing, tierOf, PLAN_EVENT, type BillingInvoice, type BillingProvider, type BillingSubscription } from './checkout.ts';
import { acceptance } from '../help/legal.ts';
import { openHostedBilling, type HostedBillingClient } from './hosted.ts';

export interface LegalDocRef {
  id: string;
  title: string;
  version: string;
}

export interface PricingProps {
  provider?: BillingProvider;
  onBilling?: () => void;
  legal?: LegalDocRef[];
  onLegal?: (id: string) => void;
  country?: string;
}

export interface BillingProps {
  provider?: BillingProvider;
}

// Pricing and Billing (T-13-02), shown in the help overlay. Checkout runs on the sandbox provider:
// no card is taken and no money moves until decision D3 picks a hosted provider.
const day = (iso: string | null | undefined): string => (iso ? String(iso).slice(0, 10) : '');
const money = (cents: number, cur?: string): string => formatMoney(cents / 100, cur || 'USD');
// The buyer's billing country, guessed from the browser language (id-ID -> ID); the buyer can change it at checkout.
export const guessCountry = (): string => { try { const l = (typeof navigator !== 'undefined' && (navigator.languages && navigator.languages[0] || navigator.language)) || ''; const m = /[-_]([A-Za-z]{2})$/.exec(l); return m ? m[1].toUpperCase() : (/^id\b/i.test(l) ? 'ID' : ''); } catch { return ''; } };

// Re-read the subscription whenever any screen changes the plan.
function useSubscription(provider: BillingProvider): [BillingSubscription | null, () => void] {
  const [sub, setSub] = useState<BillingSubscription | null>(() => provider.subscription());
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const on = () => setSub(provider.subscription());
    window.addEventListener(PLAN_EVENT, on);
    return () => window.removeEventListener(PLAN_EVENT, on);
  }, [provider]);
  return [sub, () => setSub(provider.subscription())];
}

const SandboxNote = () => <div className="card" data-testid="billing-sandbox" style={{ background: 'var(--card-2)', borderColor: 'var(--warn-line)', fontSize: 11.5 }}>{tr('billing.sandbox_note')}</div>;

export function Pricing({ provider = billing(), onBilling, legal = [], onLegal, country: country0 }: PricingProps) {
  const [sub, refresh] = useSubscription(provider);
  const [email, setEmail] = useState('');
  const [step, setStep] = useState<'pay' | 'done' | null>(null); // null | 'pay' | 'done'
  const [buy, setBuy] = useState('pro'); // the plan being bought: 'plus' | 'pro'
  const [agreed, setAgreed] = useState(false);
  const [country, setCountry] = useState(() => normCountry(country0) || guessCountry());
  const [hosted, setHosted] = useState<HostedBillingClient | null>(null); // the hosted API when signed in to an organisation; null keeps the local sandbox
  const [quote, setQuote] = useState<Record<string, any> | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { let off = false; openHostedBilling().then((h) => { if (!off) setHosted(h); }).catch(() => {}); return () => { off = true; }; }, []);
  useEffect(() => { let off = false; setQuote(null); if (hosted) hosted.quote(country).then((q) => { if (!off) setQuote(q); }).catch(() => {}); return () => { off = true; }; }, [hosted, country]);
  const tier = tierOf(sub);
  const termsVersion = agreed ? acceptance(legal as any) : null;
  const pay = async () => {
    if (hosted) {
      const r = await hosted.checkout({ tier: buy, email, termsVersion, country });
      if (!r.ok) return setMsg(tr('billing.hosted_error', { error: r.error }));
      if (r.checkoutUrl) { window.location.assign(r.checkoutUrl); return; }
      return setMsg(tr('billing.hosted_sandbox'));
    }
    const r = await provider.checkout({ tier: buy, email, termsVersion, country }); refresh(); if (r.ok) setStep('done');
  };
  const card = (key: string, price: string, lines: string[], action: React.ReactNode) => (
    <div className="card" data-testid={'plan-' + key} style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '12px 14px', borderColor: tier === key ? 'var(--accent)' : undefined }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}><b style={{ fontSize: 15 }}>{tr('billing.plan_' + key)}</b>{tier === key ? <span className="tag">{tr('billing.current')}</span> : null}</div>
      <b className="mono" style={{ fontSize: 18 }}>{price}</b>
      {lines.map((l) => <span key={l} className="cap">{l}</span>)}
      <div style={{ flexGrow: 1 }} />
      {action}
    </div>
  );
  const cur = quote ? quote.currency : currencyForCountry(country), price = priceFor(buy, cur)!, priceText = formatMoney(price.amount, cur);
  const buyCard = (k: string) => card(k, formatMoney(priceFor(k, cur)!.amount, cur) + ' / ' + tr('billing.month'), [tr('billing.pro_slots')],
    tier === k ? <button className="btn sm" type="button" onClick={onBilling}>{tr('billing.manage')}</button>
      : <button className="btn primary sm" type="button" data-testid={k === 'pro' ? 'pricing-upgrade' : 'pricing-upgrade-' + k} onClick={() => { setBuy(k); setStep('pay'); }}>{tr('projects.upgrade')}</button>);
  return (
    <div data-testid="pricing" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {!quote || quote.provider === 'sandbox' ? <SandboxNote /> : null}
      <span style={{ fontSize: 12.5 }}>{tr('billing.every_feature')}</span>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10 }}>
        {card('free', '0', [tr('billing.free_slots', { n: (PLANS.free as any).activeLimit, a: (PLANS.free as any).archivesPerWeek })], null)}
        {buyCard('plus')}
        {buyCard('pro')}
        {card('team', '—', [tr('billing.team_later')], null)}
      </div>
      {step === 'pay' && tier !== buy ? (
        <div className="card" data-testid="checkout" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 14px', maxWidth: 460 }}>
          <b>{tr('billing.checkout_title', { plan: tr('billing.plan_' + buy), price: priceText })}</b>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}><span className="lbl">{tr('billing.email')}</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} style={{ font: 'inherit', padding: '6px 9px', border: '1px solid var(--line)', borderRadius: 8 }} /></label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}><span className="lbl">{tr('billing.country')}</span>
            <input type="text" maxLength={2} value={country} data-testid="checkout-country" onChange={(e) => setCountry(e.target.value.toUpperCase())} style={{ font: 'inherit', padding: '6px 9px', border: '1px solid var(--line)', borderRadius: 8, width: 70 }} /></label>
          <span className="cap" data-testid="checkout-currency">{quote ? tr('billing.hosted_via', { price: priceText, provider: quote.provider }) : tr('billing.charged_in', { currency: price.currency })}</span>
          <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12 }}>
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} data-testid="checkout-accept" />
            <span>{tr('legal.accept')} {legal.map((d, i) => <React.Fragment key={d.id}>{i ? ' · ' : ''}<a href={'#legal-' + d.id} data-testid={'checkout-legal-' + d.id} onClick={(e) => { e.preventDefault(); if (onLegal) onLegal(d.id); }}>{d.title}</a> <span className="mono cap">v{d.version}</span></React.Fragment>)}</span>
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn primary sm" type="button" data-testid="checkout-pay" disabled={!agreed || !legal.length} onClick={pay}>{hosted ? tr('billing.pay_hosted') : tr('billing.pay_sandbox')}</button>
            <button className="btn ghost sm" type="button" onClick={() => setStep(null)}>{tr('projects.cancel')}</button>
          </div>
        </div>
      ) : null}
      {msg ? <div className="card" data-testid="checkout-msg" style={{ fontSize: 12.5 }}>{msg}</div> : null}
      {step === 'done' && tier === buy ? <div className="card" data-testid="checkout-done" style={{ fontSize: 12.5 }}>{tr('billing.upgraded', { plan: tr('billing.plan_' + buy) })}</div> : null}
    </div>
  );
}

export function Billing({ provider = billing() }: BillingProps) {
  const [localSub, refresh] = useSubscription(provider);
  const [hosted, setHosted] = useState<HostedBillingClient | null>(null); // signed in to an organisation: the server's billing summary replaces the local sandbox
  const [server, setServer] = useState<Record<string, any> | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { let off = false; openHostedBilling().then(async (h) => { const sm = h && await h.summary(); if (!off && sm) { setHosted(h); setServer(sm); } }).catch(() => {}); return () => { off = true; }; }, []);
  const ss = server && server.subscription;
  const sub: BillingSubscription | null = server ? (ss && server.tier !== 'free' ? { tier: server.tier, status: 'active', renewsAt: ss.renews_at, cancelAtPeriodEnd: !!ss.cancel_at_period_end, provider: server.provider, currency: server.currency } : null) : localSub;
  const tier = tierOf(sub);
  const invoices: BillingInvoice[] = server ? server.invoices.map((i: any) => ({ id: i.id, amountCents: i.amount_cents, currency: i.currency, issuedAt: i.issued_at, provider: (server.invoiceProviders || {})[i.id] })) : provider.invoices();
  const act = (fn: () => Promise<unknown>) => async () => { await fn(); refresh(); };
  const change = (what: 'cancel' | 'resume') => async () => {
    if (!hosted) return;
    const r = await hosted[what]();
    if (r.ok) { setServer(r.summary); setMsg(''); } else setMsg(r.error === 'resume_not_supported' ? tr('billing.resume_new_checkout') : tr('billing.hosted_error', { error: r.error }));
  };
  return (
    <div data-testid="billing" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {hosted && sub && sub.provider !== 'sandbox' ? null : <SandboxNote />}
      {msg ? <div className="card" data-testid="billing-msg" style={{ fontSize: 12.5 }}>{msg}</div> : null}
      <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, flexGrow: 1 }}>
          <b data-testid="billing-plan">{tr('billing.plan_' + tier)}</b>
          <span className="cap" data-testid="billing-status">{tier === 'free' || !sub ? tr('billing.free_slots', { n: (PLANS.free as any).activeLimit, a: (PLANS.free as any).archivesPerWeek })
            : sub.cancelAtPeriodEnd ? tr('billing.ends_on', { date: day(sub.renewsAt) }) : tr('billing.renews_on', { date: day(sub.renewsAt) })}</span>
        </div>
        {tier !== 'free' && sub ? (sub.cancelAtPeriodEnd
          ? <button className="btn sm" type="button" data-testid="billing-resume" onClick={hosted ? change('resume') : act(() => provider.resume())}>{tr('billing.resume')}</button>
          : <button className="btn ghost sm" type="button" data-testid="billing-cancel" onClick={hosted ? change('cancel') : act(() => provider.cancel())}>{tr('billing.cancel_period_end')}</button>) : null}
      </div>
      {tier !== 'free' && sub && sub.cancelAtPeriodEnd ? <span className="cap">{tr('billing.cancel_effect')}</span> : null}
      {sub && sub.provider ? <span className="cap mono" data-testid="billing-provider">{tr('billing.via', { provider: sub.provider, currency: sub.currency || 'USD' })}</span> : null}
      {sub && sub.termsVersion ? <span className="cap mono" data-testid="billing-accepted">{tr('legal.accepted', { versions: sub.termsVersion })}</span> : null}
      <div className="lbl">{tr('billing.invoices')}</div>
      {invoices.length ? (
        <table className="mono" data-testid="billing-invoices" style={{ fontSize: 12, borderCollapse: 'collapse' }}>
          <tbody>{invoices.map((i) => (
            <tr key={i.id} data-testid={'invoice-' + i.id} style={{ borderBottom: '1px solid var(--line)' }}>
              <td style={{ padding: '4px 8px' }}>{day(i.issuedAt)}</td><td style={{ padding: '4px 8px' }}>{i.id}</td>
              <td style={{ padding: '4px 8px', textAlign: 'right' }}>{money(i.amountCents, i.currency)}</td><td style={{ padding: '4px 8px' }}>{tr('billing.paid')}{i.provider ? ' · ' + i.provider : ''}</td>
            </tr>
          ))}</tbody>
        </table>
      ) : <span className="cap">{tr('billing.no_invoices')}</span>}
    </div>
  );
}
