// Account section of the Settings panel (T-12-06): download all of an organisation's data as a ZIP, and, for
// owners, delete a member's account. It talks to the SchedMate API (server/account.mjs). With no API or no
// session (the single-file build, the dev server, signed out) it says so and shows nothing else.
import React, { useEffect, useState } from 'react';
import { tr } from '../i18n/index.js';

const getJson = async (url, opts) => {
  const r = await fetch(url, { credentials: 'same-origin', ...opts });
  const data = await r.json().catch(() => null); // the dev server and static hosts answer with HTML
  if (!r.ok || !data) throw new Error((data && data.error) || r.status);
  return data;
};
const note = { fontFamily: 'var(--font-mono)', fontSize: 9, color: 'var(--ink-muted)', padding: '6px 10px 4px', lineHeight: 1.4 };

export default function AccountSettings() {
  const [me, setMe] = useState(undefined); // undefined = loading, null = no account here
  const [members, setMembers] = useState({});
  const [msg, setMsg] = useState('');
  const loadMembers = (org) => getJson(`/api/orgs/${org.id}/members`).then(list => setMembers(m => ({ ...m, [org.id]: list }))).catch(() => {});

  useEffect(() => {
    let live = true;
    getJson('/api/auth/me').then(d => { if (!live) return; setMe(d); d.orgs.filter(o => o.role === 'owner').forEach(loadMembers); }).catch(() => live && setMe(null));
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
    if (!window.confirm(tr('account.delete_confirm', { email: m.email, org: org.name }))) return;
    try { await getJson(`/api/orgs/${org.id}/members/${m.id}`, { method: 'DELETE' }); setMsg(tr('account.deleted', { email: m.email })); loadMembers(org); }
    catch (e) { setMsg(e.message); }
  };

  return (
    <div data-testid="settings-account" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <div className="menu-hd">{tr('account.title')}</div>
      {me === undefined ? <div style={note}>…</div> : me === null ? <div style={note} data-testid="account-signed-out">{tr('account.signed_out')}</div> : (
        <>
          {me.orgs.map(org => (
            <div key={org.id} data-testid={'account-org-' + org.id}>
              <button type="button" className="export-item" data-testid={'account-export-' + org.id} onClick={() => download(org)}>{tr('account.export', { org: org.name })}</button>
              {org.role === 'owner' ? (members[org.id] || []).filter(m => m.id !== me.user.id).map(m => (
                <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 10px', fontSize: 11 }}>
                  <span style={{ flexGrow: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.email} · {m.role}</span>
                  <button type="button" className="pill" data-testid={'account-delete-' + m.id} onClick={() => remove(org, m)}>{tr('account.delete')}</button>
                </div>
              )) : null}
            </div>
          ))}
          <div style={note}>{tr('account.delete_note')}</div>
        </>
      )}
      {msg ? <div style={note} role="status" data-testid="account-msg">{msg}</div> : null}
    </div>
  );
}
