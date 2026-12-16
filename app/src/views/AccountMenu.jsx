// Header account shell (T-10-02): signed out, a Sign in button opens the sign-in screen (email link, D2);
// signed in, the account menu shows who you are, switches organisation, creates one, and signs out.
// Opening an email link (/?signin=<token>) shows the finish-sign-in screen. Where there is no API (the
// single-file build, the dev server, offline) nothing renders, so the app works exactly as without accounts.
import React, { useEffect, useRef, useState } from 'react';
import { dismissOn } from '../util/dismiss.js';
import { tr } from '../i18n/index.js';
import { readAccount, pickOrg, savedOrg, saveOrg, requestLink, signIn, signOut, createOrg, signUp, login, linkToken, initials } from '../projects/account.js';
import { useTrial } from '../projects/role.js';
import { fmtTrialDate } from '../workspace/logic/trial.js';

const store = () => (typeof localStorage !== 'undefined' ? localStorage : null);
const reloadTo = (search) => { window.location.assign(window.location.pathname + (search || '')); };

// T-15-02: the sign-up form (email + password + organisation name) starts the 14-day trial and lands in the app; the
// sign-in side takes the password too, with the email link kept as the second way in.
function SignUpForm({ onSignedUp, run, busy, onSwitch }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [orgName, setOrgName] = useState('');
  const ready = email.trim() && password.length >= 8 && orgName.trim();
  const go = () => ready && !busy && run(() => signUp({ email: email.trim(), password, orgName: orgName.trim() }).then(onSignedUp));
  const onKey = (e) => e.key === 'Enter' && go();
  return <>
    <p>{tr('auth.signup_body')}</p>
    <label>{tr('auth.email')}<input autoFocus type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={onKey} data-testid="signup-email" /></label>
    <label>{tr('auth.password')}<input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={onKey} data-testid="signup-password" /></label>
    <label>{tr('auth.org_name')}<input value={orgName} onChange={(e) => setOrgName(e.target.value)} onKeyDown={onKey} data-testid="signup-org" /></label>
    <button type="button" className="dc-btn primary" disabled={busy || !ready} onClick={go} data-testid="signup-submit">{tr('auth.start_trial')}</button>
    <button type="button" className="dc-btn ghost" onClick={onSwitch} data-testid="signup-to-signin" style={{ fontSize: 12 }}>{tr('auth.have_account')}</button>
  </>;
}

function SignInScreen({ token, onClose, signup = false }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [sent, setSent] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState(signup ? 'signup' : 'signin'); // 'signin' | 'signup'
  const run = (fn) => { setBusy(true); setError(''); fn().catch(e => setError(e.message)).finally(() => setBusy(false)); };
  const send = () => run(() => requestLink(email.trim()).then(() => setSent(email.trim())));
  const finish = () => run(() => signIn(token, name.trim()).then(() => reloadTo('')));
  const landed = (me) => { const org = me && me.orgs && me.orgs[0]; if (org) saveOrg(store(), org.id); reloadTo(''); };
  const withPassword = () => email.trim() && password && !busy && run(() => login(email.trim(), password).then(landed));
  const swap = (m) => { setMode(m); setError(''); };
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" data-testid={mode === 'signup' && !token ? 'signup-screen' : 'signin-screen'}>
        <h3>{token ? tr('auth.finish_title') : mode === 'signup' ? tr('auth.signup_title') : tr('auth.title')}</h3>
        {token ? <>
          <p>{tr('auth.finish_body')}</p>
          <label>{tr('auth.name')}<input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !busy && finish()} data-testid="signin-name" /></label>
        </> : mode === 'signup' ? <SignUpForm run={run} busy={busy} onSignedUp={landed} onSwitch={() => swap('signin')} />
          : sent ? <p data-testid="signin-sent">{tr('auth.sent', { email: sent })}</p> : <>
          <p>{tr('auth.login_body')}</p>
          <label>{tr('auth.email')}<input autoFocus type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (password ? withPassword() : email.trim() && !busy && send())} data-testid="signin-email" /></label>
          <label>{tr('auth.password')}<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && withPassword()} data-testid="signin-password" /></label>
          <button type="button" className="dc-btn primary" disabled={busy || !email.trim() || !password} onClick={withPassword} data-testid="signin-password-submit">{tr('auth.sign_in_password')}</button>
          <button type="button" className="dc-btn ghost" disabled={busy || !email.trim()} onClick={send} data-testid="signin-send" style={{ fontSize: 12 }}>{tr('auth.or_link')}</button>
          <button type="button" className="dc-btn ghost" onClick={() => swap('signup')} data-testid="signin-to-signup" style={{ fontSize: 12 }}>{tr('auth.no_account')}</button>
        </>}
        {error ? <div className="error" role="alert">{error}</div> : null}
        <div className="actions">
          <button className="dc-btn ghost" onClick={onClose}>{sent ? tr('auth.close') : tr('auth.cancel')}</button>
          {token ? <button className="dc-btn primary" disabled={busy} onClick={finish} data-testid="signin-finish">{tr('auth.sign_in')}</button> : null}
        </div>
      </div>
    </div>
  );
}

/** T-15-02: the compact trial chip in the header, 'Trial · N days left'; nothing on a paid plan or without a trial */
function TrialChip({ testid = 'trial-banner' }) {
  const t = useTrial();
  if (t.state !== 'trial') return null;
  return <span className="btn ghost" data-testid={testid} title={tr('trial.chip_title', { date: fmtTrialDate(t.endsAt) })} style={{ cursor: 'default', fontSize: 11, whiteSpace: 'nowrap' }}>
    {t.daysLeft <= 1 ? tr('trial.chip_one') : tr('trial.chip', { n: t.daysLeft })}
  </span>;
}

const PREVIEW_MODES = ['trial', 'expired', 'free', 'plus', 'pro', 'team'];
function PlanPreview({ orgId, busy, setBusy, setError }) {
  const go = (mode) => {
    if (busy || !orgId) return;
    setBusy(true); setError('');
    fetch('/api/orgs/' + encodeURIComponent(orgId) + '/plan/preview', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode }) })
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status)); reloadTo(window.location.search); })
      .catch((e) => { setError(e.message); setBusy(false); });
  };
  return (
    <div data-testid="plan-preview" style={{ padding: '4px 10px 8px', borderTop: '1px solid var(--line)' }}>
      <div className="menu-hd" style={{ padding: '4px 0' }}>{tr('auth.plan_preview')}</div>
      <div style={{ fontSize: 10.5, opacity: 0.7, marginBottom: 6 }}>{tr('auth.plan_preview_hint')}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {PREVIEW_MODES.map((m) => (
          <button key={m} type="button" className="btn ghost" disabled={busy} data-testid={'plan-preview-' + m} onClick={() => go(m)} style={{ fontSize: 11, padding: '2px 7px' }}>{tr('auth.plan_preview_' + m)}</button>
        ))}
      </div>
    </div>
  );
}

export default function AccountMenu({ app } = {}) {
  const [acct, setAcct] = useState({ state: 'none', me: null });
  const [open, setOpen] = useState(false);
  const menuRoot = useRef(null), toggleBtn = useRef(null);
  useEffect(() => open ? dismissOn(document, (t) => !!(menuRoot.current && menuRoot.current.contains(t)), (why) => { setOpen(false); if (why === 'esc' && toggleBtn.current) toggleBtn.current.focus(); }) : undefined, [open]);
  const [screen, setScreen] = useState(null); // null | { token }
  const [orgName, setOrgName] = useState('');
  const [error, setError] = useState('');
  const [previewBusy, setPreviewBusy] = useState(false);
  const token = typeof window !== 'undefined' ? linkToken(window.location.search) : null;
  const wantSignup = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('signup'); // T-15-02: the landing page's "Start free trial"

  useEffect(() => {
    let live = true;
    const embed = typeof window !== 'undefined' && !!window.__AIRL_EMBED__;
    readAccount({ embed }).then(a => { if (!live) return; setAcct(a); if (token && a.state !== 'none') setScreen({ token }); else if (wantSignup && a.state === 'signed-out') setScreen({ token: null, signup: true }); });
    return () => { live = false; };
  }, []);

  if (acct.state === 'none') return null;
  const closeScreen = () => { setScreen(null); if (token || wantSignup) reloadTo(''); };
  const dialog = screen ? <SignInScreen token={screen.token} signup={!!screen.signup} onClose={closeScreen} /> : null;
  if (acct.state === 'signed-out') {
    return <>
      <button type="button" className="btn ghost" data-testid="signin-open" onClick={() => setScreen({ token: null })}>{tr('auth.sign_in')}</button>
      <button type="button" className="btn primary" data-testid="signup-open" onClick={() => setScreen({ token: null, signup: true })}>{tr('auth.start_trial')}</button>
      {dialog}
    </>;
  }

  const { user, orgs } = acct.me;
  const cur = pickOrg(acct.me, savedOrg(store()));
  const switchTo = (org) => { saveOrg(store(), org.id); reloadTo(window.location.search); };
  const addOrg = () => createOrg(orgName.trim()).then(switchTo).catch(e => setError(e.message));
  const out = () => signOut().catch(() => null).then(() => reloadTo(''));
  const showPreview = !!acct.me.planPreview && cur && cur.role === 'owner';
  const showHeaderTrial = !app || !app.state || app.state.tab === 'home';
  return (
    <div ref={menuRoot} className="hdr-acct" style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 6 }}>
      {showHeaderTrial ? <TrialChip /> : null}
      <button ref={toggleBtn} type="button" className="avatar" data-testid="account-toggle" title={user.email} aria-label={tr('auth.account_menu')} aria-expanded={open ? 'true' : 'false'} onClick={() => setOpen(o => !o)}>{initials(user)}</button>
      <button type="button" className="btn ghost acct-out" data-testid="signout-top" title={tr('auth.sign_out')} onClick={out} style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{tr('auth.sign_out')}</button>
      {open ? <>
        <div className="menu-backdrop" onClick={() => setOpen(false)} />
        <div className="export-menu" data-testid="account-menu" style={{ width: showPreview ? 300 : 260 }}>
          <div className="menu-hd">{tr('auth.signed_in_as')}</div>
          <div style={{ padding: '2px 10px 8px', fontSize: 12 }}><b>{user.name || user.email}</b>{user.name ? <div style={{ opacity: 0.7 }}>{user.email}</div> : null}</div>
          <TrialChip testid="trial-menu" />{/* F04: below 1280 px the header chip hides and the menu shows it */}
          <div className="menu-hd">{tr('auth.organisation')}</div>
          {orgs.length ? orgs.map(o => (
            <button key={o.id} type="button" className={'export-item' + (cur && cur.id === o.id ? ' on' : '')} data-testid="org-item" aria-pressed={cur && cur.id === o.id ? 'true' : 'false'} onClick={() => (cur && cur.id === o.id ? setOpen(false) : switchTo(o))}>
              {o.name} <span style={{ opacity: 0.6, fontWeight: 400 }}>· {tr('members.role_' + o.role)}</span>
              {cur && cur.id === o.id && o.plan ? <span style={{ opacity: 0.55, fontWeight: 400 }}> · {o.plan}</span> : null}
            </button>
          )) : <div style={{ padding: '2px 10px 6px', fontSize: 11, opacity: 0.7 }}>{tr('auth.no_org')}</div>}
          <div style={{ display: 'flex', gap: 6, padding: '6px 10px' }}>
            <input value={orgName} placeholder={tr('auth.new_org')} onChange={(e) => setOrgName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && orgName.trim() && addOrg()} data-testid="org-new-name" style={{ flex: 1, minWidth: 0, fontSize: 12, padding: '4px 6px', borderRadius: 6 }} />
            <button type="button" className="export-item" disabled={!orgName.trim()} onClick={addOrg} data-testid="org-create">{tr('auth.create')}</button>
          </div>
          {showPreview ? <PlanPreview orgId={cur.id} busy={previewBusy} setBusy={setPreviewBusy} setError={setError} /> : null}
          {error ? <div role="alert" style={{ padding: '0 10px 6px', fontSize: 11, color: 'var(--danger)' }}>{error}</div> : null}
          {app && app.wsOpen ? <>
            <button type="button" className="export-item" data-testid="account-store" onClick={() => { setOpen(false); app.wsOpen('F171'); }}>{tr('auth.store')}</button>
            {cur && cur.role !== 'viewer' ? <button type="button" className="export-item" data-testid="account-devtools" onClick={() => { setOpen(false); app.wsOpen('F170'); }}>{tr('auth.dev_tools')}</button> : null}
            <button type="button" className="export-item" data-testid="account-agents" onClick={() => { setOpen(false); app.wsOpen('F173'); }}>{tr('auth.agents_mcp')}</button>
          </> : null}
          <button type="button" className="export-item" data-testid="signout" onClick={out}>{tr('auth.sign_out')}</button>
        </div>
      </> : null}
      {dialog}
    </div>
  );
}
