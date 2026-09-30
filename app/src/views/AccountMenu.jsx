// Header account shell (T-10-02): signed out, a Sign in button opens the sign-in screen (email link, D2);
// signed in, the account menu shows who you are, switches organisation, creates one, and signs out.
// Opening an email link (/?signin=<token>) shows the finish-sign-in screen. Where there is no API (the
// single-file build, the dev server, offline) nothing renders, so the app works exactly as without accounts.
import React, { useEffect, useState } from 'react';
import { tr } from '../i18n/index.js';
import { readAccount, pickOrg, savedOrg, saveOrg, requestLink, signIn, signOut, createOrg, linkToken, initials } from '../projects/account.js';

const store = () => (typeof localStorage !== 'undefined' ? localStorage : null);
const reloadTo = (search) => { window.location.assign(window.location.pathname + (search || '')); };

function SignInScreen({ token, onClose }) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [sent, setSent] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = (fn) => { setBusy(true); setError(''); fn().catch(e => setError(e.message)).finally(() => setBusy(false)); };
  const send = () => run(() => requestLink(email.trim()).then(() => setSent(email.trim())));
  const finish = () => run(() => signIn(token, name.trim()).then(() => reloadTo('')));
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" data-testid="signin-screen">
        <h3>{token ? tr('auth.finish_title') : tr('auth.title')}</h3>
        {token ? <>
          <p>{tr('auth.finish_body')}</p>
          <label>{tr('auth.name')}<input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !busy && finish()} data-testid="signin-name" /></label>
        </> : sent ? <p data-testid="signin-sent">{tr('auth.sent', { email: sent })}</p> : <>
          <p>{tr('auth.body')}</p>
          <label>{tr('auth.email')}<input autoFocus type="email" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && email.trim() && !busy && send()} data-testid="signin-email" /></label>
        </>}
        {error ? <div className="error" role="alert">{error}</div> : null}
        <div className="actions">
          <button className="dc-btn ghost" onClick={onClose}>{sent ? tr('auth.close') : tr('auth.cancel')}</button>
          {token ? <button className="dc-btn primary" disabled={busy} onClick={finish} data-testid="signin-finish">{tr('auth.sign_in')}</button>
            : sent ? null : <button className="dc-btn primary" disabled={busy || !email.trim()} onClick={send} data-testid="signin-send">{tr('auth.send_link')}</button>}
        </div>
      </div>
    </div>
  );
}

export default function AccountMenu() {
  const [acct, setAcct] = useState({ state: 'none', me: null });
  const [open, setOpen] = useState(false);
  const [screen, setScreen] = useState(null); // null | { token }
  const [orgName, setOrgName] = useState('');
  const [error, setError] = useState('');
  const token = typeof window !== 'undefined' ? linkToken(window.location.search) : null;

  useEffect(() => {
    let live = true;
    const embed = typeof window !== 'undefined' && !!window.__AIRL_EMBED__;
    readAccount({ embed }).then(a => { if (!live) return; setAcct(a); if (token && a.state !== 'none') setScreen({ token }); });
    return () => { live = false; };
  }, []);

  if (acct.state === 'none') return null;
  const closeScreen = () => { setScreen(null); if (token) reloadTo(''); };
  const dialog = screen ? <SignInScreen token={screen.token} onClose={closeScreen} /> : null;
  if (acct.state === 'signed-out') {
    return <>
      <button type="button" className="btn ghost" data-testid="signin-open" onClick={() => setScreen({ token: null })}>{tr('auth.sign_in')}</button>
      {dialog}
    </>;
  }

  const { user, orgs } = acct.me;
  const cur = pickOrg(acct.me, savedOrg(store()));
  const switchTo = (org) => { saveOrg(store(), org.id); reloadTo(window.location.search); };
  const addOrg = () => createOrg(orgName.trim()).then(switchTo).catch(e => setError(e.message));
  const out = () => signOut().catch(() => null).then(() => reloadTo(''));
  return (
    <div style={{ position: 'relative' }}>
      <button type="button" className="avatar" data-testid="account-toggle" title={user.email} aria-label={tr('auth.account_menu')} aria-expanded={open ? 'true' : 'false'} onClick={() => setOpen(o => !o)}>{initials(user)}</button>
      {open ? <>
        <div className="menu-backdrop" onClick={() => setOpen(false)} />
        <div className="export-menu" data-testid="account-menu" style={{ width: 260 }}>
          <div className="menu-hd">{tr('auth.signed_in_as')}</div>
          <div style={{ padding: '2px 10px 8px', fontSize: 12 }}><b>{user.name || user.email}</b>{user.name ? <div style={{ opacity: 0.7 }}>{user.email}</div> : null}</div>
          <div className="menu-hd">{tr('auth.organisation')}</div>
          {orgs.length ? orgs.map(o => (
            <button key={o.id} type="button" className={'export-item' + (cur && cur.id === o.id ? ' on' : '')} data-testid="org-item" aria-pressed={cur && cur.id === o.id ? 'true' : 'false'} onClick={() => (cur && cur.id === o.id ? setOpen(false) : switchTo(o))}>
              {o.name} <span style={{ opacity: 0.6, fontWeight: 400 }}>· {tr('members.role_' + o.role)}</span>
            </button>
          )) : <div style={{ padding: '2px 10px 6px', fontSize: 11, opacity: 0.7 }}>{tr('auth.no_org')}</div>}
          <div style={{ display: 'flex', gap: 6, padding: '6px 10px' }}>
            <input value={orgName} placeholder={tr('auth.new_org')} onChange={(e) => setOrgName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && orgName.trim() && addOrg()} data-testid="org-new-name" style={{ flex: 1, minWidth: 0, fontSize: 12, padding: '4px 6px', borderRadius: 6 }} />
            <button type="button" className="export-item" disabled={!orgName.trim()} onClick={addOrg} data-testid="org-create">{tr('auth.create')}</button>
          </div>
          {error ? <div role="alert" style={{ padding: '0 10px 6px', fontSize: 11, color: 'var(--danger)' }}>{error}</div> : null}
          <button type="button" className="export-item" data-testid="signout" onClick={out}>{tr('auth.sign_out')}</button>
        </div>
      </> : null}
      {dialog}
    </div>
  );
}
