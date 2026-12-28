// Account section of the Settings panel (T-12-06): download all of an organisation's data as a ZIP, and, for
// owners, delete a member's account. The Members panel (T-12-04) lists each organisation's members; owners
// change roles and invite people. It talks to the SchedMate API (server/account.mjs). With no API or no
// session (the single-file build, the dev server, signed out) it says so and shows nothing else.
import React, { useEffect, useState } from 'react';
import { tr } from '../i18n/index.js';
import { ROLES, setRole, roleFromMe } from '../projects/role.js';
import { bestEffort } from '../util/safe.js';
import { confirmDialog } from '../util/appDialog.js';
import './adminStrings.js';

const getJson = async (url, opts) => {
  const r = await fetch(url, { credentials: 'same-origin', ...opts });
  const data = await r.json().catch(() => null); // the dev server and static hosts answer with HTML
  if (!r.ok || !data) throw new Error((data && data.error) || r.status);
  return data;
};
const note = { fontFamily: 'var(--font-mono)', fontSize: 9, color: 'var(--ink-muted)', padding: '6px 10px 4px', lineHeight: 1.4 };
const fld = { fontSize: 11, width: '100%', boxSizing: 'border-box' };

function SsoPanel({ org }) {
  const owner = org.role === 'owner';
  const [form, setForm] = useState({ issuer: '', clientId: '', clientSecret: '', domains: '', secretSet: false });
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));
  useEffect(() => {
    if (!owner) return;
    let live = true;
    getJson(`/api/orgs/${org.id}/sso`).then(d => {
      if (!live) return;
      const s = d.sso;
      setForm(f => ({ ...f, issuer: s ? s.issuer : '', clientId: s ? s.clientId : '', domains: s ? (s.domains || []).join(', ') : '', secretSet: !!(s && s.clientSecretSet), clientSecret: '' }));
    }).catch(e => { if (!live) return; const m = String((e && e.message) || ''); setMsg(!m || /failed to fetch|network/i.test(m) ? tr('admin.network') : m); });
    return () => { live = false; };
  }, [org.id, owner]);
  const domains = () => form.domains.split(/[,\s]+/).map(s => s.trim()).filter(Boolean);
  const run = async (fn) => {
    setBusy(true); setMsg('');
    try { await fn(); } catch (e) { const m = String((e && e.message) || ''); setMsg(!m || /failed to fetch|network/i.test(m) ? tr('admin.network') : m); }
    setBusy(false);
  };
  const test = () => run(async () => {
    const r = await getJson(`/api/orgs/${org.id}/sso/test`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ issuer: form.issuer.trim() }) });
    setMsg(r && r.ok ? tr('admin.sso_test_ok', { issuer: r.issuer || form.issuer.trim() }) : tr('admin.sso_test_fail'));
  });
  const save = (e) => {
    e.preventDefault();
    const secret = form.clientSecret.trim();
    const body = { issuer: form.issuer.trim(), clientId: form.clientId.trim(), domains: domains() };
    if (secret) body.clientSecret = secret; // blank keeps the stored secret; the field is cleared after a save
    run(async () => {
      const r = await getJson(`/api/orgs/${org.id}/sso`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      setForm(f => ({ ...f, clientSecret: '', secretSet: !!(r && r.sso && r.sso.clientSecretSet) || !!secret || f.secretSet }));
      setMsg(tr('admin.sso_saved'));
    });
  };
  return (
    <form data-testid={'sso-panel-' + org.id} onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '4px 10px 8px' }}>
      <div className="menu-hd">{tr('admin.sso_title')}</div>
      <div style={note}>{tr('admin.sso_saml')}</div>
      {!owner ? <div style={note} data-testid={'sso-disabled-' + org.id}>{tr('admin.owner_only')}</div> : null}
      <label style={note}>{tr('admin.sso_issuer')}<input aria-label={tr('admin.sso_issuer')} data-testid={'sso-issuer-' + org.id} value={form.issuer} onChange={set('issuer')} disabled={!owner || busy} style={fld} /></label>
      <label style={note}>{tr('admin.sso_client')}<input aria-label={tr('admin.sso_client')} data-testid={'sso-client-' + org.id} value={form.clientId} onChange={set('clientId')} disabled={!owner || busy} style={fld} /></label>
      <label style={note}>{tr('admin.sso_secret')}<input type="password" autoComplete="new-password" aria-label={tr('admin.sso_secret')} data-testid={'sso-secret-' + org.id} value={form.clientSecret} onChange={set('clientSecret')} disabled={!owner || busy} placeholder={form.secretSet ? tr('admin.sso_secret_keep') : tr('admin.sso_secret_new')} style={fld} /></label>
      <label style={note}>{tr('admin.sso_domains')}<input aria-label={tr('admin.sso_domains')} data-testid={'sso-domains-' + org.id} value={form.domains} onChange={set('domains')} disabled={!owner || busy} placeholder={tr('admin.sso_domains_hint')} style={fld} /></label>
      <div style={{ display: 'flex', gap: 4 }}>
        <button type="button" className="pill" data-testid={'sso-test-' + org.id} disabled={!owner || busy} title={owner ? tr('admin.sso_test_tip') : tr('admin.owner_only')} onClick={test}>{tr('admin.sso_test')}</button>
        <button type="submit" className="pill" data-testid={'sso-save-' + org.id} disabled={!owner || busy} title={owner ? tr('admin.sso_save_tip') : tr('admin.owner_only')}>{tr('admin.sso_save')}</button>
      </div>
      {msg ? <div style={note} role="status" data-testid={'sso-msg-' + org.id}>{msg}</div> : null}
    </form>
  );
}

export default function AccountSettings() {
  const [me, setMe] = useState(undefined); // undefined = loading, null = no account here
  const [members, setMembers] = useState({});
  const [msg, setMsg] = useState('');
  const loadMembers = (org) => getJson(`/api/orgs/${org.id}/members`).then(list => setMembers(m => ({ ...m, [org.id]: list }))).catch(bestEffort('load org members'));

  useEffect(() => {
    let live = true;
    getJson('/api/auth/me').then(d => { if (!live) return; setMe(d); setRole(roleFromMe(d)); d.orgs.forEach(loadMembers); }).catch(() => live && setMe(null));
    return () => { live = false; };
  }, []);

  const download = async (org) => {
    setMsg(tr('account.exporting'));
    try {
      const r = await fetch(`/api/orgs/${org.id}/export`, { credentials: 'same-origin' });
      if (!r.ok) throw new Error(r.status);
      const name = (/filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '') || [])[1] || 'schedmate-export.zip';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await r.blob()); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      setMsg('');
    } catch { setMsg(tr('account.export_failed')); }
  };
  const remove = async (org, m) => {
    if (!(await confirmDialog({ title: tr('ws.dlg.remove_title'), message: tr('account.delete_confirm', { email: m.email, org: org.name }), confirmLabel: tr('ws.dlg.remove'), tone: 'danger', testid: 'account-member-delete' }))) return;
    try { await getJson(`/api/orgs/${org.id}/members/${m.id}`, { method: 'DELETE' }); setMsg(tr('account.deleted', { email: m.email })); loadMembers(org); }
    catch (e) { setMsg(e.message); }
  };

  const changeRole = async (org, m, role) => {
    try { await getJson(`/api/orgs/${org.id}/members/${m.id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role }) }); setMsg(tr('members.role_changed', { email: m.email, role: tr('members.role_' + role) })); }
    catch (e) { setMsg(e.message); }
    loadMembers(org);
  };
  const invite = async (org, form) => {
    const email = form.email.value.trim(), role = form.role.value;
    try { await getJson(`/api/orgs/${org.id}/invites`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, role }) }); setMsg(tr('members.invited', { email })); form.reset(); }
    catch (e) { setMsg(e.message); }
  };
  const roleOpts = ROLES.map(r => <option key={r} value={r}>{tr('members.role_' + r)}</option>);

  return (
    <div data-testid="settings-account" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <div className="menu-hd">{tr('account.title')}</div>
      {me === undefined ? <div style={note}>…</div> : me === null ? <div style={note} data-testid="account-signed-out">{tr('account.signed_out')}</div> : (
        <>
          {me.orgs.map(org => (
            <div key={org.id} data-testid={'account-org-' + org.id}>
              <button type="button" className="export-item" data-testid={'account-export-' + org.id} onClick={() => download(org)}>{tr('account.export', { org: org.name })}</button>
              <div className="menu-hd" data-testid={'members-' + org.id}>{tr('members.title', { org: org.name })}</div>
              {(members[org.id] || []).map(m => (
                <div key={m.id} data-testid={'member-' + m.id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 10px', fontSize: 11 }}>
                  <span style={{ flexGrow: 1, overflow: 'hidden', textOverflow: 'ellipsis' }} title={m.email}>{m.email}</span>
                  {org.role === 'owner' && m.id !== me.user.id ? (
                    <>
                      <select aria-label={tr('members.role')} data-testid={'member-role-' + m.id} value={m.role} onChange={e => changeRole(org, m, e.target.value)} style={{ fontSize: 10.5 }}>{roleOpts}</select>
                      <button type="button" className="pill" data-testid={'account-delete-' + m.id} onClick={() => remove(org, m)}>{tr('account.delete')}</button>
                    </>
                  ) : <span className="tag">{tr('members.role_' + m.role)}</span>}
                </div>
              ))}
              {org.role === 'owner' ? (
                <form data-testid={'member-invite-' + org.id} onSubmit={e => { e.preventDefault(); invite(org, e.currentTarget); }} style={{ display: 'flex', gap: 4, padding: '4px 10px' }}>
                  <input name="email" type="email" required placeholder={tr('members.invite_email')} aria-label={tr('members.invite_email')} style={{ flexGrow: 1, minWidth: 0, fontSize: 11 }} />
                  <select name="role" defaultValue="editor" aria-label={tr('members.role')} style={{ fontSize: 10.5 }}>{roleOpts}</select>
                  <button type="submit" className="pill">{tr('members.invite')}</button>
                </form>
              ) : null}
              <SsoPanel org={org} />
            </div>
          ))}
          <div style={note}>{tr('members.roles_note')} {tr('account.delete_note')}</div>
        </>
      )}
      {msg ? <div style={note} role="status" data-testid="account-msg">{msg}</div> : null}
    </div>
  );
}
