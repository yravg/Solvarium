// Credits wallet sheet and its states (CH04): wallet, organisation, top-up (pending / paid / failed), usage and plans.
// Numbers come only from the server (chat/api.js); offline or signed out the sheet says so and shows none.
// Credits appear only after GET topup reports paid (polling); the browser return of the payment page is never trusted (CHS-057).
import React from 'react';
import { getWallet, postTopup, getTopup, getUsage, getUsageRuns, usageCsvUrl } from '../../../chat/api.js';
import { getLocale } from '../../../i18n/index.js';
import { tr, useLocale, Sheet, useMe, refreshMe, useSignIn } from './base.jsx';
import { PACKS, packOf, METHODS, methodsFor, fixMethod, formatRp, formatPackCredits, formatCredits, walletOf, split, PLAN_ORDER, PLAN_LINES, planPrice } from './logic.js';
import { bestEffort } from '../../../util/safe.js';
import { groupOf, contactLink } from '../../../billing/catalog.js';
import { formatMoney } from '../../../billing/plans.js';

const POLL_MS = 2000;
const pad = (n) => String(n).padStart(2, '0');
function when(iso, now = Date.now()) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const t = pad(d.getHours()) + ':' + pad(d.getMinutes());
  const day0 = new Date(now); day0.setHours(0, 0, 0, 0);
  if (d >= day0) return tr('ws.cbill.today_at', { t });
  if (d >= day0 - 86400000) return tr('ws.cbill.yesterday_at', { t });
  return d.toLocaleDateString(getLocale() === 'id' ? 'id-ID' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + ', ' + t;
}
const signed = (n) => (n > 0 ? '+' + formatCredits(n) : formatCredits(n));
const tok = (n) => (n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(n || 0));
const days = (iso) => { if (!iso) return null; const ms = new Date(iso) - Date.now(); return isNaN(ms) ? null : Math.max(0, Math.ceil(ms / 86400000)); };

function Offline({ onSignIn: given }) {
  const own = useSignIn();
  const onSignIn = given || own;
  return (
    <div className="c-mid" data-testid="cbill-offline">
      <b>{tr('ws.cbill.sign_in_credits')}</b>
      <span className="mu">{tr('ws.cbill.offline_body')}</span>
      {onSignIn ? <button type="button" className="bt" onClick={onSignIn}>{tr('ws.cbill.sign_in')}</button> : null}
    </div>
  );
}
const Loading = () => <p className="c-small" aria-busy="true">{tr('ws.cbill.loading')}</p>;

// ---------------------------------------------------------------- wallet
function WalletBody({ me, scope, setScope, onPlans }) {
  const [rows, setRows] = React.useState(null);
  const [fail, setFail] = React.useState(false);
  const [n, setN] = React.useState(0);
  React.useEffect(() => {
    let live = true;
    setRows(null); setFail(false);
    getWallet(scope).then(r => { if (!live) return; if (r.ok && r.data) setRows(Array.isArray(r.data.rows) ? r.data.rows.slice(0, 10) : []); else setFail(true); });
    return () => { live = false; };
  }, [scope, n]);
  const org = scope === 'org';
  const w = walletOf(me, scope) || { balance: 0, starter: 0, monthly: 0, purchased: 0 };
  const sp = split(w);
  const left = days(w.starterExpiresAt);
  return <>
    {me.balance.org ? (
      <div className="c-seg" role="group" aria-label={tr('ws.cbill.wallet')} data-testid="cbill-scope">
        <button type="button" aria-pressed={!org} onClick={() => setScope('personal')}>{tr('ws.cbill.personal')}</button>
        <button type="button" aria-pressed={org} onClick={() => setScope('org')} data-testid="cbill-scope-org">{tr('ws.cbill.organisation')}</button>
      </div>) : null}
    <div className="c-bal"><span className="cap">{tr(org ? 'ws.cbill.org_balance' : 'ws.cbill.balance')}</span>
      <b data-testid="cbill-bal">{formatCredits(w.balance)} <small>{tr('ws.cbill.credits_word')}</small></b></div>
    <div className="c-split" role="img" aria-label={tr('ws.cbill.split_aria', { s: formatCredits(w.starter || 0), p: formatCredits((w.purchased || 0) + (w.monthly || 0)) })}>
      {sp.starter ? <i style={{ width: sp.starter + '%', background: 'var(--accent-soft)', boxShadow: 'inset 0 0 0 1px var(--accent)' }} /> : null}
      {sp.paid ? <i style={{ width: sp.paid + '%', background: 'var(--accent)' }} /> : null}
    </div>
    <div className="c-leg">
      {org ? <><span>{tr('ws.cbill.org_shared', { n: formatCredits(w.purchased || 0) })}</span><span>{tr('ws.cbill.starter_personal')}</span></>
        : <><span>{left != null && w.starter ? tr('ws.cbill.starter_exp', { n: w.starter, d: left }) : tr('ws.cbill.starter_left', { n: w.starter || 0 })}</span>
          {w.monthly ? <span>{tr('ws.cbill.monthly_n', { n: formatCredits(w.monthly) })}</span> : null}
          <span>{tr('ws.cbill.purchased_n', { n: formatCredits(w.purchased || 0) })}</span></>}
    </div>
    {me.plan ? <div className="c-plr"><span>{tr('ws.cbill.plan_is')} <b>{tr('ws.cbill.plan_' + me.plan)}</b></span>
      <button type="button" className="lnk" onClick={onPlans} data-testid="cbill-see-plans">{tr('ws.cbill.see_plans')}</button></div> : null}
    <div><span className="cap">{tr('ws.cbill.last10')}</span>
      {fail ? <p className="c-small" role="alert">{tr('ws.cbill.load_failed')} <button type="button" className="lnk" onClick={() => setN(x => x + 1)}>{tr('ws.cbill.try_again')}</button></p>
        : !rows ? <Loading />
          : !rows.length ? <p className="c-small">{tr('ws.cbill.no_rows')}</p>
            : <div className="c-led" data-testid="cbill-ledger">{rows.map((r, i) => (
              <div key={i}><span>{r.note || tr('ws.cbill.k_' + r.kind)}{r.model ? ' · ' + r.model : ''}<small>{when(r.at)}</small></span>
                <em className={r.credits > 0 ? 'p' : undefined}>{signed(r.credits)}</em></div>))}</div>}
    </div>
  </>;
}

// ---------------------------------------------------------------- top-up
function TopUpView({ scope, onClose, onBack, onPaid }) {
  useLocale();
  const { me } = useMe();
  const [phase, setPhase] = React.useState('pick'); // pick | pending | paid | failed | expired
  const [pack, setPack] = React.useState('p50');
  const [method, setMethod] = React.useState('qris');
  const [order, setOrder] = React.useState(null);
  const [credits, setCredits] = React.useState(0);
  const [err, setErr] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const p = packOf(pack);
  const pickPack = (id) => { setPack(id); setMethod(m => fixMethod(id, m)); };

  const check = React.useCallback(async () => {
    if (!order) return;
    const r = await getTopup(order.orderId);
    if (!r.ok || !r.data) return;
    if (r.data.status === 'paid') { await refreshMe(); setCredits(r.data.credits || 0); setPhase('paid'); if (onPaid) onPaid({ orderId: order.orderId, credits: r.data.credits || 0 }); }
    else if (r.data.status === 'failed' || r.data.status === 'expired') setPhase(r.data.status);
  }, [order]);
  React.useEffect(() => {
    if (phase !== 'pending') return undefined;
    const id = setInterval(check, POLL_MS);
    return () => clearInterval(id);
  }, [phase, check]);

  async function pay() {
    if (busy) return;
    setBusy(true); setErr('');
    let tab = null;
    try { tab = window.open('about:blank', '_blank'); } catch { tab = null; } // opened inside the click so a popup blocker lets it through
    const r = await postTopup({ pack, scope, method });
    setBusy(false);
    const url = r.ok && r.data && r.data.invoiceUrl;
    if (!r.ok || !r.data || !r.data.orderId || !/^https:\/\//.test(url || '')) {
      if (tab) tab.close();
      setErr(r.gate ? r.gate.message : tr('ws.cbill.start_failed'));
      return;
    }
    if (tab) { try { tab.opener = null; tab.location.href = url; } catch (e) { bestEffort('the link in the pending state still opens it')(e); } }
    setOrder({ orderId: r.data.orderId, invoiceUrl: url });
    setPhase('pending');
  }

  if (phase === 'pending') return (
    <Sheet title={tr('ws.cbill.topup_title')} onClose={onClose} testid="cbill-topup"
      foot={<><button type="button" className="bg" onClick={() => setPhase('pick')}>{tr('ws.cbill.cancel')}</button><span className="sp" />
        <button type="button" className="lnk" onClick={check} data-testid="cbill-check">{tr('ws.cbill.check_again')}</button></>}>
      <div className="c-mid" data-testid="cbill-pending" role="status">
        <span className="c-ring" role="img" aria-label={tr('ws.cbill.waiting_aria')} />
        <b>{tr('ws.cbill.waiting')}</b><span className="mu" style={{ maxWidth: 280 }}>{tr('ws.cbill.waiting_body')}</span>
        <a className="lnk" href={order.invoiceUrl} target="_blank" rel="noopener noreferrer">{tr('ws.cbill.open_pay')}</a>
      </div>
    </Sheet>);
  if (phase === 'paid') {
    const w = walletOf(me, scope);
    return (
      <Sheet title={tr('ws.cbill.topup_title')} onClose={onClose} testid="cbill-topup"
        foot={<button type="button" className="bt" style={{ flex: 1 }} onClick={onClose} data-testid="cbill-done">{tr('ws.cbill.done')}</button>}>
        <div className="c-mid" data-testid="cbill-paid" role="status">
          <span className="c-ok" role="img" aria-label={tr('ws.cbill.paid_aria')}>✓</span>
          <span className="big">{tr('ws.cbill.added', { n: formatCredits(credits) })}</span>
          {w ? <span className="mu">{tr('ws.cbill.new_balance', { n: formatCredits(w.balance) })}</span> : null}
        </div>
      </Sheet>);
  }
  if (phase === 'failed' || phase === 'expired') return (
    <Sheet title={tr('ws.cbill.topup_title')} onClose={onClose} testid="cbill-topup"
      foot={<><button type="button" className="bg" onClick={onClose}>{tr('ws.cbill.close')}</button><span className="sp" />
        <button type="button" className="bt" onClick={() => setPhase('pick')} data-testid="cbill-retry">{tr('ws.cbill.try_again')}</button></>}>
      <div className="c-mid" data-testid="cbill-failed" role="alert">
        <span className="c-bad2" role="img" aria-label={tr('ws.cbill.failed_aria')}>!</span>
        <b>{tr(phase === 'expired' ? 'ws.cbill.expired' : 'ws.cbill.failed')}</b><span className="mu">{tr('ws.cbill.failed_body')}</span>
      </div>
    </Sheet>);
  const allowed = methodsFor(pack);
  return (
    <Sheet title={tr('ws.cbill.topup_title')} onClose={onClose} onBack={onBack} testid="cbill-topup"
      foot={<button type="button" className="bt" style={{ flex: 1 }} onClick={pay} disabled={busy} data-testid="cbill-pay">{tr('ws.cbill.pay_btn', { price: formatRp(p.rp) })}</button>}>
      <div className="c-fld"><span className="lb" id="cbill-pk-lb">{tr('ws.cbill.choose_pack')}</span><span>{tr('ws.cbill.pack_note')}</span></div>
      <div className="c-packs" role="radiogroup" aria-labelledby="cbill-pk-lb">
        {PACKS.map(x => (
          <button key={x.id} type="button" className={'c-pack' + (x.id === pack ? ' on' : '')} role="radio" aria-checked={x.id === pack} onClick={() => pickPack(x.id)} data-testid={'cbill-pack-' + x.id}>
            {x.id === pack ? <span className="ck" aria-hidden="true">✓</span> : null}
            <span className="k">{x.code}</span><span className="c">{formatPackCredits(x.credits)}</span><span className="p">{formatRp(x.rp)}</span>
            <span className="o">{x.bonus ? tr('ws.cbill.bonus', { n: x.bonus }) : ' '}</span>
          </button>))}
      </div>
      <div className="c-fld"><span className="lb" id="cbill-pay-lb">{tr('ws.cbill.pay_with')}</span></div>
      <div className="c-pay" role="radiogroup" aria-labelledby="cbill-pay-lb">
        {METHODS.map(m => {
          const ok = allowed.includes(m);
          return <button key={m} type="button" role="radio" aria-checked={ok && m === method} disabled={!ok} onClick={() => setMethod(m)} data-testid={'cbill-method-' + m}
            title={!ok ? tr('ws.cbill.m_va_tip') : undefined}>{tr(!ok ? 'ws.cbill.m_va_off' : 'ws.cbill.m_' + m)}</button>;
        })}
      </div>
      <p className="c-small">{tr(allowed.includes('va') ? 'ws.cbill.methods_big' : 'ws.cbill.methods_small', { price: formatRp(p.rp) })}</p>
      {err ? <div className="c-line bad" role="alert" data-testid="cbill-pay-err">{err}</div> : null}
    </Sheet>);
}

// ---------------------------------------------------------------- plans
function PlansView({ me, onClose, onBack, onUpgrade }) {
  useLocale();
  const cur = me && me.plan;
  const rank = PLAN_ORDER.indexOf(cur);
  return (
    <Sheet title={tr('ws.cbill.plans')} onClose={onClose} onBack={onBack} testid="cbill-plans" foot={<small>{tr('ws.cbill.pl_foot')}</small>}>
      {PLAN_ORDER.map((tier, i) => {
        const nm = tr('ws.cbill.plan_' + tier), on = tier === cur;
        return (
          <div key={tier} className={'c-pl' + (on ? ' cur' : '')} role="group" aria-label={tr('ws.cbill.plan_aria', { name: nm })} data-testid={'cbill-plan-' + tier}>
            <div className="h"><b>{nm}</b>{on ? <em>{tr('ws.cbill.current_plan')}</em> : null}
              <span className="pz">{planPrice(tier)}<small>{tier === 'free' ? '' : tr('ws.cbill.a_month')}</small></span></div>
            <ul>{PLAN_LINES[tier].map(k => <li key={k}>{tr(k)}</li>)}</ul>
            {!on && i > rank && i > 0 && onUpgrade && me ? <button type="button" className="bt" onClick={() => onUpgrade(tier)} data-testid={'cbill-upgrade-' + tier}>{tr('ws.cbill.upgrade', { name: nm })}</button> : null}
          </div>);
      })}
      <p className="c-plf"><b>{tr('ws.cbill.pl_every_b')}</b> {tr('ws.cbill.pl_every')}</p>
      <p className="c-plf"><b>{tr('ws.cbill.pl_nolimit_b')}</b> {tr('ws.cbill.pl_nolimit')}</p>
      {['contract', 'cloud'].map(g => (
        <section key={g} className="c-cat" aria-labelledby={'cbill-cat-h-' + g} data-testid={'cbill-cat-' + g}>
          <h3 id={'cbill-cat-h-' + g}>{tr('ws.cbill.cat_' + g + '_h')}</h3>
          <p className="c-small">{tr('ws.cbill.cat_' + g + '_note')}</p>
          {groupOf(g).map(o => <CatalogCard key={o.id} o={o} />)}
        </section>))}
      {contactLink('planner') ? null : <p className="c-small" id="cbill-contact-soon" data-testid="cbill-contact-soon">{tr('ws.cbill.cat_contact_soon')}</p>}
    </Sheet>);
}

// Contract and Solvarium Cloud options (billing/catalog.js): shown, never checked out. "Talk to us" opens mail once SALES_CONTACT is set.
const PERIOD = { year: 'ws.cbill.cat_a_year', 'one-off': 'ws.cbill.cat_one_off' };
function CatalogCard({ o }) {
  const nm = tr(o.nameKey), usd = o.prices && o.prices.USD, idr = o.prices && o.prices.IDR, link = contactLink(o.id);
  const cta = o.checkout === 'quote' ? tr(o.id === 'pilot' ? 'ws.cbill.cat_pilot_cta' : 'ws.cbill.cat_talk') : null;
  const price = usd ? (o.from ? tr('ws.cbill.cat_from', { price: formatMoney(usd.amount, 'USD') }) : formatMoney(usd.amount, 'USD')) : tr(o.status === 'packs' ? 'ws.cbill.cat_by_packs' : 'ws.cbill.cat_unpriced');
  return (
    <div className="c-pl" role="group" aria-label={tr('ws.cbill.plan_aria', { name: nm })} data-testid={'cbill-opt-' + o.id}>
      <div className="h"><b>{nm}</b>{o.draft ? <em>{tr('ws.cbill.cat_draft')}</em> : null}
        <span className="pz">{price}<small>{usd ? tr(o.perSeat ? 'ws.cbill.cat_per_user_year' : PERIOD[o.period]) : ''}</small></span></div>
      {idr && idr.approx ? <span className="c-small">{tr('ws.cbill.cat_approx', { price: formatMoney(idr.amount, 'IDR') })}</span> : null}
      <ul>{o.seats > 1 ? <li>{tr('ws.cbill.cat_up_to', { n: o.seats })}</li> : null}{o.lines.map(k => <li key={k}>{tr(k)}</li>)}</ul>
      {!cta ? null : link ? <a className="bt" href={link} data-testid={'cbill-talk-' + o.id}>{cta}</a>
        : <button type="button" className="bt" aria-disabled="true" aria-describedby="cbill-contact-soon" onClick={e => e.preventDefault()} data-testid={'cbill-talk-' + o.id}>{cta}</button>}
    </div>);
}

// ---------------------------------------------------------------- usage
const RING = ['#0A7473', '#3F9E9C', '#8CC5C3', '#C5E0DF']; // board CH04 by-model ring
function Ring({ rows }) {
  const total = rows.reduce((a, r) => a + r.credits, 0) || 1, C = 2 * Math.PI * 30;
  let o = 0;
  return <svg width="84" height="84" viewBox="0 0 84 84" role="img" aria-label={tr('ws.cbill.u_by_model')} style={{ flex: 'none' }}>{rows.map((r, i) => {
    const l = C * r.credits / total, el = <circle key={i} cx="42" cy="42" r="30" fill="none" stroke={RING[i] || RING[3]} strokeWidth="12" strokeDasharray={l.toFixed(1) + ' ' + (C - l).toFixed(1)} strokeDashoffset={(-o).toFixed(1)} transform="rotate(-90 42 42)" />;
    o += l; return el;
  })}</svg>;
}
const hbars = (rows, label) => { const max = Math.max(1, ...rows.map(r => r.credits)); return <div className="us-hb">{rows.map((r, i) => <div key={i}><span>{label(r)}</span><i><s style={{ width: Math.round(r.credits / max * 100) + '%' }} /></i><em>{formatCredits(r.credits)}</em></div>)}</div>; };
function UsageView({ me, scope, onClose, onBack }) {
  useLocale();
  const [period, setPeriod] = React.useState('30');
  const [u, setU] = React.useState(null);
  const [runs, setRuns] = React.useState(null);
  const [open, setOpen] = React.useState(-1);
  React.useEffect(() => {
    let live = true;
    setU(null); setRuns(null); setOpen(-1);
    getUsage(period, scope).then(r => { if (live) setU(r.ok && r.data ? r.data : { failed: true }); });
    getUsageRuns(period).then(r => { if (live) setRuns(r.ok && Array.isArray(r.data) ? r.data : []); });
    return () => { live = false; };
  }, [period, scope]);
  const w = walletOf(me, scope);
  const t = (u && u.tiles) || {};
  const per = (u && u.perDay) || [], maxD = Math.max(1, ...per.map(d => d.credits));
  const byModel = ((u && u.byModel) || []).slice().sort((a, b) => b.credits - a.credits).slice(0, 4);
  const byMember = (u && u.byMember) || [], bySource = (u && u.bySource) || [];
  return (
    <Sheet title={tr('ws.cbill.usage')} onClose={onClose} onBack={onBack} wide testid="cbill-usage">
      <div className="us">
        <div className="us-h">
          <div className="c-seg" role="group" aria-label={tr('ws.cbill.period')}>
            {[['7', 'p7'], ['30', 'p30'], ['all', 'pall']].map(([v, k]) => <button key={v} type="button" aria-pressed={period === v} onClick={() => setPeriod(v)} data-testid={'cbill-period-' + v}>{tr('ws.cbill.' + k)}</button>)}
          </div>
          <span className="sp" />
          <a className="bg" href={usageCsvUrl(period)} download data-testid="cbill-csv">{tr('ws.cbill.export_csv')}</a>
        </div>
        {!u ? <Loading /> : u.failed ? <p className="c-small" role="alert">{tr('ws.cbill.load_failed')}</p> : <>
          <div className="us-k" data-testid="cbill-tiles">
            <div><span>{tr('ws.cbill.u_credits')}</span><b>{formatCredits(t.credits || 0)}</b></div>
            <div><span>{tr('ws.cbill.u_messages')}</span><b>{formatCredits(t.messages || 0)}</b></div>
            <div><span>{tr('ws.cbill.u_compares')}</span><b>{formatCredits(t.compares || 0)}</b></div>
            <div><span>{tr('ws.cbill.balance')}</span><b>{w ? formatCredits(w.balance) : ''}</b></div>
          </div>
          <div className="us-g">
            <div className="us-p"><h3>{tr('ws.cbill.u_per_day')}</h3>
              {per.length ? <><div className="us-bars" role="img" aria-label={tr('ws.cbill.u_per_day_aria', { n: per.length })}>
                {per.map((d, i) => <i key={i} title={tr('ws.cbill.u_day_tip', { day: d.day, n: d.credits })} style={{ height: Math.max(1, Math.round(d.credits / maxD * 58)) + 'px' }} />)}</div>
                <div className="us-ax"><span>{per[0].day}</span><span>{per[per.length - 1].day}</span></div></> : <p className="c-small">{tr('ws.cbill.u_none')}</p>}</div>
            <div className="us-p"><h3>{tr('ws.cbill.u_by_model')}</h3>
              {byModel.length ? <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}><Ring rows={byModel} />
                <div className="us-hb" style={{ flex: 1 }}>{byModel.map((r, i) => <div key={i} style={{ gridTemplateColumns: '8px 1fr 38px' }}><i style={{ width: 8, height: 8, borderRadius: 2, background: RING[i] }} /><span>{r.model}</span><em>{formatCredits(r.credits)}</em></div>)}</div></div>
                : <p className="c-small">{tr('ws.cbill.u_none')}</p>}</div>
          </div>
          <div className="us-g two">
            {byMember.length ? <div className="us-p"><h3>{tr('ws.cbill.u_by_member')}</h3>{hbars(byMember, r => r.member)}</div> : null}
            <div className="us-p"><h3>{tr('ws.cbill.u_by_source')}</h3>{bySource.length ? hbars(bySource, r => tr('ws.cbill.src_' + r.source)) : <p className="c-small">{tr('ws.cbill.u_none')}</p>}</div>
          </div>
        </>}
        <div className="us-p"><h3>{tr('ws.cbill.u_recent')} <em>{tr('ws.cbill.u_recent_sub')}</em></h3>
          {!runs ? <Loading /> : !runs.length ? <p className="c-small">{tr('ws.cbill.u_none')}</p> :
            <table className="us-t" data-testid="cbill-runs"><thead><tr><th>{tr('ws.cbill.c_when')}</th><th>{tr('ws.cbill.c_model')}</th><th style={{ textAlign: 'right' }}>{tr('ws.cbill.c_tokens')}</th><th style={{ textAlign: 'right' }}>{tr('ws.cbill.c_credits')}</th></tr></thead>
              <tbody>{runs.map((r, i) => <React.Fragment key={i}>
                <tr className={open === i ? 'x' : undefined}><td><button type="button" className="tw" aria-expanded={open === i} title={tr('ws.cbill.open_trace')} onClick={() => setOpen(open === i ? -1 : i)} data-testid={'cbill-run-' + i}>{open === i ? '▾ ' : '▸ '}{when(r.at)}</button></td>
                  <td>{r.model}</td><td className="n">{tok(r.inTok)} / {tok(r.outTok)}</td><td className="n">{formatCredits(r.credits || 0)}</td></tr>
                {open === i ? <tr className="tr"><td colSpan={4} data-testid="cbill-trace"><b>{tr('ws.cbill.trace')}</b> · {tr('ws.cbill.trace_steps', { n: (r.steps || []).length })}
                  {(r.steps || []).map((s, j) => <React.Fragment key={j}><br /><code>{(j + 1) + ' ' + s.name}</code> {s.model || ''} ({tok(s.tokens)}, {formatCredits(s.credits || 0)})</React.Fragment>)}</td></tr> : null}
              </React.Fragment>)}</tbody></table>}
        </div>
        <div className="us-f">{tr('ws.cbill.u_foot')}</div>
      </div>
    </Sheet>);
}

// ---------------------------------------------------------------- exports
/**
 * The credits sheet. view: 'wallet' | 'topup' | 'plans' | 'usage' (the state it opens on; Back returns to the wallet).
 * orgRole: the user's role in the organisation; 'viewer' hides Top up on the organisation wallet.
 */
export function WalletSheet({ api, me, view = 'wallet', orgRole, onClose, onSignIn, onUpgrade, onPaid }) {
  useLocale();
  const { status, me: m } = useMe(me);
  const [v, setV] = React.useState(view);
  const [scope, setScope] = React.useState(m && m.wallet === 'org' && m.balance && m.balance.org ? 'org' : 'personal');
  const toWallet = () => setV('wallet');
  if (v === 'plans') return <PlansView me={m} onClose={onClose} onBack={toWallet} onUpgrade={onUpgrade} />;
  if (status !== 'ready' || !m) return <Sheet title={tr('ws.cbill.credits')} onClose={onClose} testid="cbill-wallet">{status === 'loading' ? <Loading /> : <Offline onSignIn={onSignIn} />}</Sheet>;
  if (v === 'topup') return <TopUpView scope={scope} onClose={onClose} onBack={toWallet} onPaid={onPaid} />;
  if (v === 'usage') return <UsageView me={m} scope={scope} onClose={onClose} onBack={toWallet} />;
  const org = scope === 'org', canTop = !(org && orgRole === 'viewer');
  return (
    <Sheet title={tr('ws.cbill.credits')} onClose={onClose} testid="cbill-wallet"
      foot={<>{canTop ? <button type="button" className="bt" onClick={() => setV('topup')} data-testid="cbill-topup-btn">{tr('ws.cbill.top_up')}</button> : null}
        {org ? null : <button type="button" className="bg" onClick={() => setV('usage')} data-testid="cbill-usage-btn">{tr('ws.cbill.usage')}</button>}
        <span className="sp" /><small>{tr(org ? 'ws.cbill.shared_team' : 'ws.cbill.paid_only')}</small></>}>
      <WalletBody me={m} scope={scope} setScope={setScope} onPlans={() => setV('plans')} />
    </Sheet>);
}

/** The top-up sheet on its own (from the low-balance banner or the out-of-credits card). scope: 'personal' | 'org'. */
export function TopUpSheet({ api, me, scope, onClose, onBack, onSignIn, onPaid }) {
  useLocale();
  const { status, me: m } = useMe(me);
  if (status !== 'ready' || !m) return <Sheet title={tr('ws.cbill.topup_title')} onClose={onClose} testid="cbill-topup">{status === 'loading' ? <Loading /> : <Offline onSignIn={onSignIn} />}</Sheet>;
  return <TopUpView scope={scope || (m.wallet === 'org' && m.balance && m.balance.org ? 'org' : 'personal')} onClose={onClose} onBack={onBack} onPaid={onPaid} />;
}

/** The plans state on its own (compare_limit card, Settings > Billing). Plan facts show offline too; Upgrade needs onUpgrade and a session. */
export function PlansSheet({ api, me, onClose, onBack, onUpgrade }) {
  const { me: m } = useMe(me);
  return <PlansView me={m} onClose={onClose} onBack={onBack} onUpgrade={onUpgrade} />;
}
