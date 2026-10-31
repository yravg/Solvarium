import React from 'react';
import { tr } from '../i18n/index.js';

// Team tab (Hub T-13-04): the members of the organisation with their role, invites by email held to the seats of the plan
// (full: the message states the limit and offers Add seats), removal by an owner (viewer / editor see read-only), and the
// Shared knowledge list of the team. Dumb renderer of v.team (state/team.js); same palette as ModelSetupTab.
const mono = "var(--font-mono)";
const card = { background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8 };
const secLbl = { fontFamily: mono, fontSize: 10, fontWeight: 600, letterSpacing: '.13em', color: 'var(--muted)' };
const head = { padding: '10px 12px 7px', borderBottom: '1px solid var(--line)', display: 'flex', alignItems: 'center', gap: 8 };
const input = { boxSizing: 'border-box', fontSize: 11.5, padding: '5px 8px', borderRadius: 5, border: '1px solid var(--line-2)', background: 'var(--surface)', color: 'var(--text)', fontFamily: 'inherit' };
const row = { display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px', borderBottom: '1px solid var(--line)', fontSize: 11.5 };
const tag = (c) => ({ fontFamily: mono, fontSize: 9.5, padding: '1px 6px', borderRadius: 4, background: c, color: 'var(--text)', textTransform: 'uppercase', letterSpacing: '.06em' });
const ROLE_BG = { owner: '#E6D9A8', editor: '#D7E6D0', viewer: '#E6E0D5' };
const fmtLimit = (n) => (n === Infinity ? '∞' : String(n));

function Seats({ s }) {
  const c = s.full ? '#B4451F' : '#2F6B4F';
  return (
    <span data-testid="team-seats" data-full={s.full ? '1' : '0'} title={tr('team.seats_tip')} style={{ fontFamily: mono, fontSize: 10.5, color: c, marginLeft: 'auto' }}>
      {tr('team.seats_used', { used: s.used, limit: fmtLimit(s.limit) })}
    </span>
  );
}

function Msg({ m, onAddSeats, onDismiss }) {
  if (!m) return null;
  const err = m.kind === 'error';
  return (
    <div role={err ? 'alert' : 'status'} data-testid="team-msg" data-reason={m.reason || ''} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px', fontSize: 11, color: err ? 'var(--bad-ink)' : 'var(--ok-ink)', lineHeight: 1.45, background: err ? '#FBEDE6' : '#EEF5EA', borderBottom: '1px solid var(--line)' }}>
      <span style={{ flex: 1 }}>{m.text}</span>
      {m.reason === 'seats' ? <button type="button" className="btn sm primary" style={{ boxShadow: 'none' }} data-testid="team-add-seats" title={tr('team.add_seats_tip')} onClick={onAddSeats}>{tr('team.add_seats')}</button> : null}
      <button type="button" className="btn sm ghost" data-testid="team-msg-close" title={tr('team.dismiss')} aria-label={tr('team.dismiss')} onClick={onDismiss}>×</button>
    </div>
  );
}

function Members({ t }) {
  const [email, setEmail] = React.useState('');
  const [role, setRole] = React.useState('editor');
  const full = t.seats.full;
  const submit = (e) => { e.preventDefault(); t.onInvite(email, role).then(ok => { if (ok) setEmail(''); }); };
  return (
    <div style={card} data-testid="team-members-card">
      <div style={head}><span style={secLbl}>{tr('team.members')}</span><span style={{ fontSize: 11, color: 'var(--muted)' }}>{t.org ? t.org.name : tr('team.local_org')}</span><Seats s={t.seats} /></div>
      <Msg m={t.msg} onAddSeats={t.onAddSeats} onDismiss={t.onDismiss} />
      <div data-testid="team-members">
        {t.members.map(m => (
          <div key={m.id} style={row} data-testid={'team-member-' + m.id}>
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.name ? <>{m.name} <span style={{ color: '#6B6B6B' }}>· {m.email}</span></> : m.email}{t.me && String(m.id) === String(t.me.id) ? <span style={{ color: '#6B6B6B' }}> ({tr('team.you')})</span> : null}</span>
            <span style={tag(ROLE_BG[m.role] || '#E6E0D5')} title={tr('members.roles_note')}>{tr('members.role_' + m.role)}</span>
            {t.canManage ? <button type="button" className="btn sm ghost" style={{ color: '#B4451F' }} disabled={!t.canRemove(m)} data-testid={'team-remove-' + m.id} title={t.canRemove(m) ? tr('team.remove_tip') : tr('team.remove_' + (t.me && String(m.id) === String(t.me.id) ? 'self' : 'last_owner'))} onClick={() => t.onRemove(m)}>{tr('team.remove')}</button> : null}
          </div>
        ))}
        {t.invites.map(i => (
          <div key={'inv:' + i.email} style={{ ...row, color: 'var(--muted)' }} data-testid={'team-invite-pending'}>
            <span style={{ flex: 1 }}>{i.email}</span>
            <span style={tag(ROLE_BG[i.role] || '#E6E0D5')}>{tr('members.role_' + i.role)}</span>
            <span style={{ fontFamily: mono, fontSize: 9.5 }} title={tr('team.pending_tip')}>{tr('team.pending')}</span>
          </div>
        ))}
      </div>
      {t.canManage ? (
        <form data-testid="team-invite-form" onSubmit={submit} style={{ display: 'flex', gap: 6, padding: '8px 12px', alignItems: 'center' }}>
          <input type="email" name="email" value={email} onChange={e => setEmail(e.target.value)} placeholder={tr('members.invite_email')} aria-label={tr('members.invite_email')} data-testid="team-invite-email" style={{ ...input, flex: 1, minWidth: 0 }} />
          <select name="role" value={role} onChange={e => setRole(e.target.value)} aria-label={tr('members.role')} data-testid="team-invite-role" className="grant-add" style={{ fontSize: 10.5 }}>{t.roles.map(r => <option key={r} value={r}>{tr('members.role_' + r)}</option>)}</select>
          <button type="submit" className="btn sm primary" style={{ boxShadow: 'none' }} data-testid="team-invite" data-full={full ? '1' : '0'} title={full ? tr('team.seats_full', { used: t.seats.used, limit: fmtLimit(t.seats.limit) }) : tr('team.invite_tip')}>{tr('members.invite')}</button>
        </form>
      ) : <div data-testid="team-readonly" style={{ padding: '8px 12px', fontSize: 11, color: 'var(--muted)' }}>{tr('team.readonly')}</div>}
      <div style={{ fontFamily: mono, fontSize: 9.5, color: 'var(--muted)', padding: '0 12px 8px', lineHeight: 1.4 }}>{tr('team.seats_note', { limit: fmtLimit(t.seats.limit), tier: t.plan.tier })}</div>
    </div>
  );
}

function Shared({ t }) {
  const [title, setTitle] = React.useState('');
  const [kind, setKind] = React.useState('note');
  const add = (e) => { e.preventDefault(); if (t.onShare({ title, kind })) setTitle(''); };
  return (
    <div style={card} data-testid="team-shared-card">
      <div style={head}><span style={secLbl}>{tr('team.shared')}</span><span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('team.shared_sub')}</span></div>
      <div data-testid="team-shared">
        {t.shared.length ? t.shared.map(s => (
          <div key={s.id} style={row} data-testid={'team-shared-' + s.id}>
            <span style={tag('#E6E0D5')}>{tr('team.kind_' + s.kind)}</span>
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.title}</span>
            <span style={{ fontFamily: mono, fontSize: 9.5, color: 'var(--muted)' }}>{[s.by, String(s.at || '').slice(0, 10)].filter(Boolean).join(' · ')}</span>
            {t.canManage ? <button type="button" className="btn sm ghost" data-testid={'team-unshare-' + s.id} title={tr('team.unshare_tip')} onClick={() => t.onUnshare(s.id)}>{tr('team.unshare')}</button> : null}
          </div>
        )) : <div style={{ padding: '8px 12px', fontSize: 11, color: 'var(--muted)' }}>{tr('team.shared_empty')}</div>}
      </div>
      {t.canManage ? <>
        <form data-testid="team-shared-form" onSubmit={add} style={{ display: 'flex', gap: 6, padding: '8px 12px', alignItems: 'center' }}>
          <select value={kind} onChange={e => setKind(e.target.value)} aria-label={tr('team.kind')} data-testid="team-shared-kind" className="grant-add" style={{ fontSize: 10.5 }}>{t.kinds.map(k => <option key={k} value={k}>{tr('team.kind_' + k)}</option>)}</select>
          <input value={title} onChange={e => setTitle(e.target.value)} placeholder={tr('team.shared_title')} aria-label={tr('team.shared_title')} data-testid="team-shared-title" style={{ ...input, flex: 1, minWidth: 0 }} />
          <button type="submit" className="btn sm primary" style={{ boxShadow: 'none' }} data-testid="team-shared-add" title={tr('team.share_tip')}>{tr('team.share')}</button>
        </form>
        {t.lessons.length ? (
          <details style={{ padding: '0 12px 8px' }} data-testid="team-lessons">
            <summary style={{ fontSize: 11, color: 'var(--muted)', cursor: 'pointer' }} title={tr('team.lessons_tip')}>{tr('team.lessons', { n: t.lessons.length })}</summary>
            {t.lessons.map(l => (
              <div key={l.id} style={{ ...row, padding: '4px 0' }}>
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{l.project || '—'} · {String(l.request || '').slice(0, 60)}</span>
                <button type="button" className="btn sm ghost" data-testid={'team-share-lesson-' + l.id} disabled={t.shared.some(s => s.ref === 'l:' + l.id)} title={tr('team.share_tip')} onClick={() => t.onShare({ title: (l.project ? l.project + ' · ' : '') + String(l.request || '').slice(0, 80), kind: 'lesson', ref: 'l:' + l.id })}>{tr('team.share')}</button>
              </div>
            ))}
          </details>
        ) : null}
      </> : null}
    </div>
  );
}

export default function TeamTab({ v }) {
  const t = v.team;
  React.useEffect(() => { t.onLoad(); }, [t.onLoad]);
  return (
    <div data-testid="team-tab" data-ctx="team" style={{ height: '100%', minHeight: 0, overflowY: 'auto', padding: '12px 18px', display: 'grid', gridTemplateColumns: 'minmax(320px, 1fr) minmax(320px, 1fr)', gap: 12, alignItems: 'start' }}>
      {!t.loaded ? <div style={{ fontSize: 11, color: 'var(--muted)', gridColumn: '1 / -1' }}>{tr('team.loading')}</div> : <>
        <Members t={t} />
        <Shared t={t} />
      </>}
    </div>
  );
}
