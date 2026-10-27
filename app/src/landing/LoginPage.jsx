import React, { useState } from 'react';
import { BrandMark } from '../views/BrandMark.jsx';
import { tr, useLocale } from '../i18n/index.js';
import { requestLink, signIn, signUp, login, linkToken, saveOrg } from '../projects/account.js';
import './login.css';

// Login page (docs/roadmap/login-page.md step 1): /login, where main.jsx sends a signed-out visitor of the app. Same account calls as the
// header dialog (views/AccountMenu.jsx): password, email link, sign-up (trial), and the finish screen of an email link (?signin=<token>).
const home = () => window.location.assign('/');
const landed = (me) => { const org = me && me.orgs && me.orgs[0]; if (org) saveOrg(typeof localStorage !== 'undefined' ? localStorage : null, org.id); home(); }; // saveOrg swallows a blocked storage itself

// the right panel: a levelled schedule plotted on the drafting grid, its finish just past the CPM bound and well inside the serial-levelling
// finish (decorative, aria-hidden; the legend above it names the three marks)
const BARS = [[0, 14], [6, 18], [10, 12], [20, 16], [24, 10], [30, 20], [36, 12], [44, 14]];
function Plot() {
  const x = (d) => 20 + d * 6.4;
  return (
    <svg className="lg-plot" viewBox="0 0 460 260" aria-hidden="true">
      {BARS.slice(0, -1).map(([s, d], i) => <path key={i} className="lg-dep" d={`M${x(s + d)} ${28 + i * 26}h4v26h${x(BARS[i + 1][0]) - x(s + d) - 4}`} />)}
      {BARS.map(([s, d], i) => <rect key={i} className="lg-bar" x={x(s)} y={22 + i * 26} width={d * 6.4} height={12} rx="2" style={{ animationDelay: i * 70 + 'ms' }} />)}
      <line className="lg-bound" x1={x(56)} x2={x(56)} y1="8" y2="252" />
      <line className="lg-serial" x1={x(66)} x2={x(66)} y1="8" y2="252" />
    </svg>
  );
}

function Field({ label, ...input }) {
  return <label className="lg-fld"><span>{label}</span><input {...input} /></label>;
}

export default function LoginPage() {
  useLocale();
  const params = new URLSearchParams(window.location.search);
  const token = linkToken(window.location.search);
  const [mode, setMode] = useState(token ? 'finish' : params.has('signup') ? 'signup' : 'signin');
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [orgName, setOrgName] = useState(''), [name, setName] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [sent, setSent] = useState('');
  const run = (fn) => { if (busy) return; setBusy(true); setError(''); fn().catch(e => { setError(e.message); setBusy(false); }); };
  const swap = (m) => { setMode(m); setError(''); setSent(''); };
  const mail = email.trim();
  const ready = mode === 'signup' ? mail && password.length >= 8 && orgName.trim() : mode === 'signin' ? mail && password : true;
  const submit = (e) => {
    e.preventDefault();
    if (!ready) return;
    if (mode === 'finish') run(() => signIn(token, name.trim()).then(home));
    else if (mode === 'signup') run(() => signUp({ email: mail, password, orgName: orgName.trim() }).then(landed));
    else run(() => login(mail, password).then(landed));
  };
  const sendLink = () => mail && run(() => requestLink(mail).then(() => { setSent(mail); setBusy(false); }));
  const title = mode === 'finish' ? tr('auth.finish_title') : mode === 'signup' ? tr('auth.signup_title') : tr('auth.title');
  const body = mode === 'finish' ? tr('auth.finish_body') : mode === 'signup' ? tr('auth.signup_body') : tr('auth.login_body');

  return (
    <div className="lg" data-testid="login-page">
      <main className="lg-form-col">
        <div className="lg-brand"><BrandMark size={28} id="sv-g-login" /><b>Solvarium</b></div>
        <form className="lg-form" onSubmit={submit} noValidate aria-labelledby="lg-title">
          <h1 id="lg-title">{title}</h1>
          <p className="lg-lead">{body}</p>
          {sent ? <p className="lg-note" role="status" data-testid="signin-sent">{tr('auth.sent', { email: sent })}</p> : null}
          {mode === 'finish' ? <Field label={tr('auth.name')} autoFocus value={name} onChange={e => setName(e.target.value)} autoComplete="name" data-testid="signin-name" /> : <>
            <Field label={tr('auth.email')} autoFocus type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} data-testid="signin-email" />
            <Field label={tr('auth.password')} type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} data-testid="signin-password" />
            {mode === 'signup' ? <Field label={tr('auth.org_name')} value={orgName} onChange={e => setOrgName(e.target.value)} autoComplete="organization" data-testid="signup-org" /> : null}
          </>}
          {error ? <div className="lg-err" role="alert" data-testid="login-error">{error}</div> : null}
          <button type="submit" className="lg-primary" disabled={busy || !ready} data-testid="login-submit">
            {mode === 'finish' ? tr('auth.sign_in') : mode === 'signup' ? tr('auth.start_trial') : tr('auth.sign_in_password')}
          </button>
          {mode === 'signin' ? <button type="button" className="lg-link" disabled={busy || !mail} onClick={sendLink} data-testid="signin-send">{tr('auth.or_link')}</button> : null}
          {mode !== 'finish' ? <>
            <hr />
            <button type="button" className="lg-link strong" onClick={() => swap(mode === 'signup' ? 'signin' : 'signup')} data-testid="login-swap">{mode === 'signup' ? tr('auth.have_account') : tr('auth.no_account')}</button>
          </> : null}
        </form>
      </main>
      <aside className="lg-art">
        <div className="lg-art-top"><span className="a">{tr('landing.airl_best')}</span><span className="b">{tr('landing.cpm_bound')}</span><span className="s">{tr('landing.first_pass')}</span></div>
        <Plot />
        <div className="lg-art-copy">
          <p className="lg-art-h">{tr('landing.headline')}</p>
          <ul>
            {['import', 'level', 'check'].map(k => <li key={k}><b>{tr('landing.f_' + k)}</b><span>{tr('landing.f_' + k + '_sub')}</span></li>)}
          </ul>
        </div>
      </aside>
    </div>
  );
}
