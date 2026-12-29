import React, { useEffect, useState } from 'react';
import { BrandMark } from '../views/BrandMark.tsx';
import { tr, useLocale } from '../i18n/index.ts';
import { passwordAcceptable } from '../../../server/passwordRule.mjs';
import '../views/adminStrings.ts';
import { requestLink, signIn, signUp, login, verifyCode, linkToken, saveOrg, authConfig, googleUrl, requestPasswordReset, setPassword } from '../projects/account.ts';
import { Button } from '../components/ui/button';
import './login.css';

export type LoginMode = 'code' | 'verify' | 'password' | 'signup' | 'reset' | 'newpass' | 'finish';

// Login page (docs/roadmap/login-page.md steps 1, 6, 7 and 9): /login, where main.jsx sends a signed-out visitor.
// Ways in: the 6-digit code by e-mail (default), Google, a password, or an e-mailed link. ?signin= signs in on arrival,
// ?reset= sets a new password. A signed-in visitor goes to the app.
const home = () => window.location.assign('/');
const landed = (me: any) => { const org = me && me.orgs && me.orgs[0]; if (org) saveOrg(typeof localStorage !== 'undefined' ? localStorage : null, org.id); home(); }; // saveOrg swallows a blocked storage itself

// the right panel: a levelled schedule plotted on the drafting grid, its finish just past the CPM bound and well inside the serial-levelling
// finish (decorative, aria-hidden; the legend above it names the three marks)
const BARS: Array<[number, number]> = [[0, 14], [6, 18], [10, 12], [20, 16], [24, 10], [30, 20], [36, 12], [44, 14]];
function Plot() {
  const x = (d: number) => 20 + d * 6.4;
  return (
    <svg className="lg-plot" viewBox="0 0 460 260" aria-hidden="true">
      {BARS.slice(0, -1).map(([s, d], i) => <path key={i} className="lg-dep" d={`M${x(s + d)} ${28 + i * 26}h4v26h${x(BARS[i + 1][0]) - x(s + d) - 4}`} />)}
      {BARS.map(([s, d], i) => <rect key={i} className="lg-bar" x={x(s)} y={22 + i * 26} width={d * 6.4} height={12} rx="2" style={{ animationDelay: i * 70 + 'ms' }} />)}
      <line className="lg-bound" x1={x(56)} x2={x(56)} y1="8" y2="252" />
      <line className="lg-serial" x1={x(66)} x2={x(66)} y1="8" y2="252" />
    </svg>
  );
}

interface FieldProps {
  label: string;
  [key: string]: any;
}

function Field({ label, ...input }: FieldProps) {
  return <label className="lg-fld"><span>{label}</span><input {...input} /></label>;
}

interface CodeFieldProps {
  value: string;
  onChange: (value: string) => void;
  onComplete: (value: string) => void;
  label: string;
  disabled?: boolean;
}

// The code field: six boxes draw the value, one real input sits on top (opacity 0) so typing, paste and the phone
// autofill all work. A plain controlled input on purpose: the reference OTP widget dropped a digit when typing fast.
function CodeField({ value, onChange, onComplete, label, disabled }: CodeFieldProps) {
  const set = (raw: string) => { const next = String(raw || '').replace(/\D/g, '').slice(0, 6); onChange(next); if (next.length === 6) onComplete(next); };
  return (
    <div className="lg-code" data-testid="signin-code">
      {[0, 1, 2, 3, 4, 5].map((i) => <span key={i} aria-hidden="true" className={'lg-code-box' + (value[i] ? ' on' : '') + (i === Math.min(value.length, 5) && !disabled ? ' next' : '')}>{value[i] || ''}</span>)}
      <input className="lg-code-input" value={value} onChange={(e) => set(e.target.value)} type="text" inputMode="numeric" autoComplete="one-time-code"
        maxLength={6} aria-label={label} disabled={disabled} autoFocus data-testid="signin-code-input" />
    </div>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export default function LoginPage() {
  useLocale();
  const params = new URLSearchParams(window.location.search);
  const token = linkToken(window.location.search);
  const resetToken = params.get('reset') || '';
  const [mode, setMode] = useState<LoginMode>(token ? 'finish' : resetToken ? 'newpass' : params.get('email') ? 'password' : 'code'); // code | verify | password | signup | reset | newpass | finish
  const [email, setEmail] = useState(params.get('email') || ''), [password, setPasswordInput] = useState(''), [orgName, setOrgName] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(params.get('gerr') ? tr('auth.google_failed') : ''), [sent, setSent] = useState('');
  const [code, setCode] = useState(''), [codeStatus, setCodeStatus] = useState<'idle' | 'verifying' | 'error'>('idle');
  const [google, setGoogle] = useState(false), [noMail, setNoMail] = useState(false), start: LoginMode = noMail ? 'password' : 'code';
  const run = (fn: () => Promise<unknown>) => { if (busy) return; setBusy(true); setError(''); fn().catch((e: any) => { setError(e?.message || String(e)); setBusy(false); }); };
  const swap = (m: LoginMode) => { setMode(m); setError(''); setCode(''); setCodeStatus('idle'); setBusy(false); };

  useEffect(() => { authConfig().then((c: any) => { setGoogle(!!c.google); if (c.mail === false) { setNoMail(true); setMode((m) => (m === 'code' ? 'password' : m)); } }); }, []); // no mail service: no code, no link, no reset; the password is the way in
  // the e-mailed link signs in on arrival (?signin=…), so one click in the inbox lands in the app
  useEffect(() => {
    if (!token) return;
    let live = true;
    signIn(token, '').then(() => live && home()).catch((e: any) => live && (setError(e?.message || String(e)), setMode('finish'))).finally(() => live && setBusy(false));
    return () => { live = false; };
  }, [token]);

  const mail = email.trim();
  const passOk = passwordAcceptable(password);
  const ready = mode === 'signup' ? mail && passOk && orgName.trim() : mode === 'password' ? mail && password : mode === 'newpass' ? passOk : mode === 'reset' ? mail : mode !== 'finish' && mail;
  const sendCode = () => mail && run(() => requestLink(mail).then(() => { setSent(mail); setCode(''); setCodeStatus('idle'); setMode('verify'); setBusy(false); }));
  const verify = (value?: string) => {
    const c = String(value || code);
    if (!/^\d{6}$/.test(c)) return;
    setBusy(true); setError(''); setCodeStatus('verifying');
    verifyCode(sent || mail, c, '').then(landed).catch((e: any) => { setError(e?.message || String(e)); setBusy(false); setCodeStatus('error'); });
  };
  const submit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (mode === 'verify') return verify(code);
    if (mode === 'code') return sendCode();
    if (!ready) return;
    if (mode === 'finish') run(() => signIn(token || '', '').then(home));
    else if (mode === 'signup') run(() => signUp({ email: mail, password, orgName: orgName.trim() }).then(landed));
    else if (mode === 'reset') run(() => requestPasswordReset(mail).then(() => { setSent(mail); setBusy(false); }));
    else if (mode === 'newpass') run(() => setPassword(resetToken, password).then(landed));
    else run(() => login(mail, password).then(landed));
  };
  const goGoogle = () => run(() => googleUrl().then((u: string) => window.location.assign(u)));
  const title = mode === 'finish' ? tr('auth.finish_title') : mode === 'verify' ? tr('auth.code_title') : mode === 'signup' ? tr('auth.signup_title')
    : mode === 'reset' ? tr('auth.reset_title') : mode === 'newpass' ? tr('auth.newpass_title') : tr('auth.title');
  const body = mode === 'finish' ? tr('auth.signing_in') : mode === 'verify' ? tr('auth.code_sent', { email: sent || mail })
    : mode === 'signup' ? tr('auth.signup_body') : mode === 'password' ? tr('auth.login_body')
    : mode === 'reset' ? tr('auth.reset_body') : mode === 'newpass' ? tr('admin.password_rule') : tr('auth.code_body');

  return (
    <div className="lg" data-testid="login-page">
      <main className="lg-form-col">
        <div className="lg-brand"><BrandMark size={28} id="sv-g-login" /><b>Solvarium</b></div>
        <form className="lg-form" onSubmit={submit} noValidate aria-labelledby="lg-title">
          {mode !== start && (mode === 'verify' || mode === 'password' || mode === 'reset' || mode === 'signup') ? <button type="button" className="lg-back" onClick={() => swap(start)} aria-label={tr('auth.back')}>←</button> : null}
          <h1 id="lg-title">{title}</h1>
          <p className="lg-lead">{body}</p>
          {mode === 'finish' ? (error ? <div className="lg-err" role="alert" data-testid="login-error">{error}</div> : null)
            : mode === 'verify' ? <div className="lg-otp">
              <CodeField value={code} onChange={(v) => { setCode(v); if (codeStatus === 'error') { setCodeStatus('idle'); setError(''); } }} onComplete={verify} label={tr('auth.code_label')} disabled={busy} />
              <p className="lg-hint">{tr('auth.code_works')}</p>
            </div>
            : mode === 'reset' && sent ? <p className="lg-note" role="status" data-testid="reset-sent">{tr('auth.reset_sent')}</p>
            : <>
              {mode !== 'reset' || !sent ? <Field label={tr('auth.email')} autoFocus type="email" autoComplete="email" value={email} onChange={(e: any) => setEmail(e.target.value)} data-testid="signin-email" /> : null}
              {mode === 'password' || mode === 'signup' || mode === 'newpass' ? <Field label={mode === 'password' ? tr('auth.password') : tr('admin.password_label')} type="password" autoComplete={mode === 'password' ? 'current-password' : 'new-password'} value={password} onChange={(e: any) => setPasswordInput(e.target.value)} data-testid="signin-password" /> : null}
              {mode === 'signup' || mode === 'newpass' ? <p className="lg-hint" data-testid="password-rule">{tr('admin.password_rule')}</p> : null}
              {mode === 'signup' ? <Field label={tr('auth.org_name')} value={orgName} onChange={(e: any) => setOrgName(e.target.value)} autoComplete="organization" data-testid="signup-org" /> : null}
            </>}
          {error ? <div className="lg-err" role="alert" data-testid="login-error">{error}</div> : null}
          {mode === 'code' ? <Button type="button" size="lg" loading={busy} disabled={!mail} onClick={sendCode} className="lg-cta" data-testid="login-submit">{tr('auth.send_code')}</Button>
            : mode === 'verify' ? <Button type="submit" size="lg" loading={busy} className="lg-cta" data-testid="login-submit">{tr('auth.sign_in')}</Button>
            : mode === 'finish' ? (error ? <Button type="button" size="lg" loading={busy} onClick={() => run(() => signIn(token, '').then(home))} className="lg-cta" data-testid="login-submit">{tr('auth.sign_in')}</Button> : null)
            : mode === 'reset' && sent ? null
            : <Button type="submit" size="lg" loading={busy} disabled={!ready} className="lg-cta" data-testid="login-submit">
              {mode === 'signup' ? tr('auth.start_trial') : mode === 'reset' ? tr('auth.reset_send') : mode === 'newpass' ? tr('auth.newpass_set') : tr('auth.sign_in_password')}
            </Button>}
          {mode === 'code' && google ? <>
            <div className="lg-or" aria-hidden="true"><span>{tr('auth.or')}</span></div>
            <button type="button" className="lg-google" onClick={goGoogle} disabled={busy} data-testid="login-google"><GoogleMark />{tr('auth.or_google')}</button>
          </> : null}
          {mode === 'verify' ? <>
            <button type="button" className="lg-link" onClick={sendCode} data-testid="signin-send-new">{tr('auth.send_new_code')}</button>
            <button type="button" className="lg-link" onClick={() => swap('code')} data-testid="signin-change-email-link">{tr('auth.change_email')}</button>
          </> : null}
          {mode === 'code' ? <button type="button" className="lg-link" onClick={() => swap('password')} data-testid="login-use-password">{tr('auth.use_password')}</button> : null}
          {mode === 'password' && !noMail ? <>
            <button type="button" className="lg-link" onClick={() => swap('reset')} data-testid="login-forgot">{tr('auth.forgot')}</button>
            <button type="button" className="lg-link" onClick={() => swap('code')} data-testid="login-use-code">{tr('auth.use_code')}</button>
          </> : null}
          {mode === 'reset' ? <button type="button" className="lg-link" onClick={() => swap('password')} data-testid="login-back-signin">{tr('auth.back')}</button> : null}
          {mode === 'newpass' ? <button type="button" className="lg-link" onClick={() => swap(start)} data-testid="login-back-signin">{tr('auth.back')}</button> : null}
          {mode === 'code' || mode === 'password' ? <>
            <hr />
            <button type="button" className="lg-link strong" onClick={() => swap('signup')} data-testid="login-swap">{tr('auth.no_account')}</button>
          </> : null}
          {mode === 'signup' ? <>
            <hr />
            <button type="button" className="lg-link strong" onClick={() => swap(start)} data-testid="login-swap">{tr('auth.have_account')}</button>
          </> : null}
          <hr />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'center' }} data-testid="login-public-links">
            <a className="lg-link" href="/demo" data-testid="login-try-demo">Try the demo</a>
            <a className="lg-link" href="/docs/10-getting-started.html" data-testid="login-getting-started">Getting started</a>
            <a className="lg-link" href="/docs/" data-testid="login-help-docs">How-to guides &amp; Help</a>
          </div>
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
