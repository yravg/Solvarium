import React, { useState } from 'react';
import { BrandMark } from '../views/BrandMark.jsx';
import { tr, useLocale } from '../i18n/index.js';
import { requestLink, signIn, signUp, login, verifyCode, linkToken, saveOrg } from '../projects/account.js';
import './login.css';

// Login page (docs/roadmap/login-page.md steps 1 and 6): /login, where main.jsx sends a signed-out visitor of the app.
// The default is the 6-digit code the server mails (no password); the old password form and the e-mail link stay as
// the second and third ways in, plus sign-up (trial) and the finish screen of a link (?signin=<token>).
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
  const [mode, setMode] = useState(token ? 'finish' : params.has('signup') ? 'signup' : 'code'); // code | verify | password | signup | finish
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [orgName, setOrgName] = useState(''), [name, setName] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [sent, setSent] = useState(''), [code, setCode] = useState('');
  const run = (fn) => { if (busy) return; setBusy(true); setError(''); fn().catch(e => { setError(e.message); setBusy(false); }); };
  const swap = (m) => { setMode(m); setError(''); setCode(''); };
  const mail = email.trim();
  const ready = mode === 'signup' ? mail && password.length >= 8 && orgName.trim() : mode === 'password' ? mail && password : mode === 'verify' ? /^\d{6}$/.test(code) : mode !== 'finish' && mail;
  const sendCode = () => mail && run(() => requestLink(mail).then(() => { setSent(mail); setCode(''); setMode('verify'); setBusy(false); }));
  const verify = (e) => {
    e.preventDefault();
    if (!ready) return;
    run(() => verifyCode(sent || mail, code).then(landed));
  };
  const submit = (e) => {
    e.preventDefault();
    if (!ready) return;
    if (mode === 'finish') run(() => signIn(token, name.trim()).then(home));
    else if (mode === 'signup') run(() => signUp({ email: mail, password, orgName: orgName.trim() }).then(landed));
    else run(() => login(mail, password).then(landed));
  };
  // a pasted or typed 6th digit signs in without a second click
  const onCode = (e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); setCode(v); if (v.length === 6 && !busy) run(() => verifyCode(sent || mail, v).then(landed)); };
  const title = mode === 'finish' ? tr('auth.finish_title') : mode === 'verify' ? tr('auth.code_title') : mode === 'signup' ? tr('auth.signup_title') : tr('auth.title');
  const body = mode === 'finish' ? tr('auth.finish_body') : mode === 'verify' ? tr('auth.code_sent', { email: sent || mail }) : mode === 'signup' ? tr('auth.signup_body') : mode === 'password' ? tr('auth.login_body') : tr('auth.code_body');

  return (
    <div className="lg" data-testid="login-page">
      <main className="lg-form-col">
        <div className="lg-brand"><BrandMark size={28} id="sv-g-login" /><b>Solvarium</b></div>
        <form className="lg-form" onSubmit={mode === 'verify' ? verify : submit} noValidate aria-labelledby="lg-title">
          <h1 id="lg-title">{title}</h1>
          <p className="lg-lead">{body}</p>
          {mode === 'finish' ? <Field label={tr('auth.name')} autoFocus value={name} onChange={e => setName(e.target.value)} autoComplete="name" data-testid="signin-name" />
            : mode === 'verify' ? <>
              <Field label={tr('auth.code_label')} autoFocus value={code} onChange={onCode} inputMode="numeric" autoComplete="one-time-code" maxLength={6} aria-describedby="lg-code-help" className="lg-code" data-testid="signin-code" />
              <p className="lg-hint" id="lg-code-help">{tr('auth.code_works')}</p>
            </>
            : <>
              <Field label={tr('auth.email')} autoFocus type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} data-testid="signin-email" />
              {mode === 'password' || mode === 'signup' ? <Field label={tr('auth.password')} type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} data-testid="signin-password" /> : null}
              {mode === 'signup' ? <Field label={tr('auth.org_name')} value={orgName} onChange={e => setOrgName(e.target.value)} autoComplete="organization" data-testid="signup-org" /> : null}
            </>}
          {error ? <div className="lg-err" role="alert" data-testid="login-error">{error}</div> : null}
          {mode === 'code' ? <button type="button" className="lg-primary" disabled={busy || !mail} onClick={sendCode} data-testid="login-submit">{tr('auth.send_code')}</button>
            : mode === 'verify' ? <button type="submit" className="lg-primary" disabled={busy || !ready} data-testid="login-submit">{tr('auth.sign_in')}</button>
            : <button type="submit" className="lg-primary" disabled={busy || !ready} data-testid="login-submit">
              {mode === 'finish' ? tr('auth.sign_in') : mode === 'signup' ? tr('auth.start_trial') : tr('auth.sign_in_password')}
            </button>}
          {mode === 'verify' ? <>
            <button type="button" className="lg-link" disabled={busy} onClick={sendCode} data-testid="signin-send-new">{tr('auth.send_new_code')}</button>
            <button type="button" className="lg-link" onClick={() => swap('code')} data-testid="signin-change-email">{tr('auth.change_email')}</button>
          </> : null}
          {mode === 'code' ? <button type="button" className="lg-link" onClick={() => swap('password')} data-testid="login-use-password">{tr('auth.use_password')}</button> : null}
          {mode === 'password' ? <button type="button" className="lg-link" onClick={() => swap('code')} data-testid="login-use-code">{tr('auth.use_code')}</button> : null}
          {mode === 'code' || mode === 'password' ? <>
            <hr />
            <button type="button" className="lg-link strong" onClick={() => swap('signup')} data-testid="login-swap">{tr('auth.no_account')}</button>
          </> : null}
          {mode === 'signup' ? <>
            <hr />
            <button type="button" className="lg-link strong" onClick={() => swap('code')} data-testid="login-swap">{tr('auth.have_account')}</button>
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
