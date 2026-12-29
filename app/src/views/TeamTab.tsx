import React from 'react';
import type { FormEvent } from 'react';
import { tr } from '../i18n/index.js';
import { Input, Meter, Select, Skeleton, Table, Th } from '../design/ui/index.jsx';
import './adminStrings.ts';
import './team-page.css';

export interface TeamSeats {
  used: number;
  limit: number;
  full: boolean;
}

export interface TeamMessage {
  kind?: string;
  reason?: string;
  text: string;
}

export interface TeamTabProps {
  v: { team: any };
}

const fmtLimit = (n: number): string => (n === Infinity ? '∞' : String(n));

function Seats({ s }: { s: TeamSeats }) {
  return (
    <span className="tm-seats" data-testid="team-seats" data-full={s.full ? '1' : '0'} title={tr('team.seats_tip')}>
      <Meter value={s.used} max={s.limit === Infinity ? 0 : s.limit} tone={s.full ? 'warn' : 'ok'} label={tr('ws.asst.seats')} />
      <span className="tm-seat-n">{tr('team.seats_used', { used: s.used, limit: fmtLimit(s.limit) })}</span>
    </span>
  );
}

function Msg({ m, onAddSeats, onDismiss }: { m?: TeamMessage | null; onAddSeats: () => void; onDismiss: () => void }) {
  if (!m) return null;
  return (
    <div className="tm-msg" role={m.kind === 'error' ? 'alert' : 'status'} data-testid="team-msg" data-reason={m.reason || ''}>
      <span>{m.text}</span>
      {m.reason === 'seats' ? <button type="button" className="btn sm primary" data-testid="team-add-seats" title={tr('team.add_seats_tip')} onClick={onAddSeats}>{tr('team.add_seats')}</button> : null}
      <button type="button" className="btn sm ghost" data-testid="team-msg-close" title={tr('team.dismiss')} aria-label={tr('team.dismiss')} onClick={onDismiss}>×</button>
    </div>
  );
}

function Members({ t }: { t: any }) {
  const [email, setEmail] = React.useState('');
  const [role, setRole] = React.useState('editor');
  const full = t.seats.full;
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); t.onInvite(email, role).then((ok: boolean) => { if (ok) setEmail(''); }); };
  return (
    <section className="tm-sec members" data-testid="team-members-card" aria-label={tr('team.members')}>
      <div className="tm-head"><b>{tr('team.members')}</b><span className="tm-meta">{t.org ? t.org.name : tr('team.local_org')}</span><Seats s={t.seats} /></div>
      <Msg m={t.msg} onAddSeats={t.onAddSeats} onDismiss={t.onDismiss} />
      <Table label={tr('team.members')} testid="team-members">
        <colgroup><col /><col style={{ width: 110 }} /><col style={{ width: 128 }} /><col style={{ width: 88 }} /><col style={{ width: 168 }} /></colgroup>
        <thead><tr><Th>{tr('ws.asst.col_member')}</Th><Th>{tr('ws.asst.col_role')}</Th><Th>{tr('admin.last_login')}</Th><Th>{tr('admin.status')}</Th><Th aria-label={tr('ws.asst.col_actions')} /></tr></thead>
        <tbody>
          {!t.members.length && !t.invites.length ? <tr data-testid="team-members-empty"><td colSpan={5} className="tm-meta">{tr('admin.no_members')}</td></tr> : null}
          {t.members.map((m: any) => {
            const me = t.me && String(m.id) === String(t.me.id);
            const ownersLeft = t.members.filter((x: any) => x.role === 'owner' && !x.deactivatedAt).length;
            const block = !t.canManage ? tr('admin.owner_only') : me ? tr('admin.not_self') : (m.role === 'owner' && ownersLeft < 2) ? tr('admin.last_owner') : '';
            const when = m.lastLoginAt ? String(m.lastLoginAt).slice(0, 16).replace('T', ' ') : tr('admin.never');
            return (
              <tr key={m.id} data-testid={'team-member-' + m.id} data-deactivated={m.deactivatedAt ? '1' : '0'}>
                <td title={m.email}>{m.name ? <>{m.name} <span className="tm-meta">· {m.email}</span></> : m.email}{me ? <span className="tm-meta"> ({tr('team.you')})</span> : null}</td>
                <td><span className="tag" title={tr('members.roles_note')}>{tr('members.role_' + m.role)}</span></td>
                <td className="tm-meta" data-testid={'team-login-' + m.id}>{when}</td>
                <td>{m.deactivatedAt ? <span className="tag">{tr('admin.deactivated')}</span> : <span className="tag">{tr('admin.active')}</span>}</td>
                <td className="num">
                  {m.deactivatedAt
                    ? <button type="button" className="btn sm ghost" disabled={!t.canManage || me} data-testid={'team-reactivate-' + m.id} title={!t.canManage ? tr('admin.owner_only') : me ? tr('admin.not_self') : tr('admin.reactivate_tip')} onClick={() => t.onSetActive(m, true)}>{tr('admin.reactivate')}</button>
                    : <button type="button" className="btn sm ghost" disabled={!!block} data-testid={'team-deactivate-' + m.id} title={block || tr('admin.deactivate_tip')} onClick={() => t.onSetActive(m, false)}>{tr('admin.deactivate')}</button>}
                  {t.canManage ? <button type="button" className="btn sm ghost tm-remove" disabled={!t.canRemove(m)} data-testid={'team-remove-' + m.id} title={t.canRemove(m) ? tr('team.remove_tip') : tr('team.remove_' + (me ? 'self' : 'last_owner'))} onClick={() => t.onRemove(m)}>{tr('team.remove')}</button> : null}
                </td>
              </tr>
            );
          })}
          {t.invites.map((i: any) => (
            <tr key={'inv:' + i.email} data-testid="team-invite-pending">
              <td title={i.email}>{i.email}</td>
              <td><span className="tag">{tr('members.role_' + i.role)}</span></td>
              <td className="tm-meta">{tr('admin.never')}</td>
              <td><span className="tm-meta" title={tr('team.pending_tip')}>{tr('team.pending')}</span></td>
              <td className="num"><button type="button" className="btn sm ghost" disabled={!t.canManage} data-testid={'team-resend-' + i.email} title={t.canManage ? tr('admin.resend_tip') : tr('admin.owner_only')} onClick={() => t.onResend(i.email)}>{tr('admin.resend')}</button></td>
            </tr>
          ))}
        </tbody>
      </Table>
      {t.canManage ? (
        <form className="tm-foot" data-testid="team-invite-form" onSubmit={submit}>
          <Input type="email" name="email" value={email} onChange={(e: any) => setEmail(e.target.value)} placeholder={tr('members.invite_email')} aria-label={tr('members.invite_email')} data-testid="team-invite-email" />
          <Select name="role" value={role} onChange={(e: any) => setRole(e.target.value)} aria-label={tr('members.role')} data-testid="team-invite-role" options={t.roles.map((r: string) => ({ value: r, label: tr('members.role_' + r) }))} />
          <button type="submit" className="btn sm primary" data-testid="team-invite" data-full={full ? '1' : '0'} title={full ? tr('team.seats_full', { used: t.seats.used, limit: fmtLimit(t.seats.limit) }) : tr('team.invite_tip')}>{tr('members.invite')}</button>
        </form>
      ) : <div className="tm-meta tm-note" data-testid="team-readonly">{tr('team.readonly')}</div>}
      <div className="tm-meta tm-note">{tr('team.seats_note', { limit: fmtLimit(t.seats.limit), tier: t.plan.tier })}</div>
    </section>
  );
}

function Shared({ t }: { t: any }) {
  const [title, setTitle] = React.useState('');
  const [kind, setKind] = React.useState('note');
  const add = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); if (t.onShare({ title, kind })) setTitle(''); };
  return (
    <section className="tm-sec" data-testid="team-shared-card" aria-label={tr('team.shared')}>
      <div className="tm-head"><b>{tr('team.shared')}</b><span className="tm-meta">{tr('team.shared_sub')}</span></div>
      <Table label={tr('team.shared')} testid="team-shared">
        <colgroup><col style={{ width: 72 }} /><col /><col style={{ width: 124 }} /><col style={{ width: 76 }} /></colgroup>
        <thead><tr><Th>{tr('ws.asst.col_kind')}</Th><Th>{tr('ws.asst.col_title')}</Th><Th>{tr('ws.asst.col_by')}</Th><Th aria-label={tr('ws.asst.col_actions')} /></tr></thead>
        <tbody>
          {t.shared.length ? t.shared.map((s: any) => {
            const by = [s.by, String(s.at || '').slice(0, 10)].filter(Boolean).join(' · ');
            return (
              <tr key={s.id} data-testid={'team-shared-' + s.id}>
                <td><span className="tag">{tr('team.kind_' + s.kind)}</span></td>
                <td title={s.title}>{s.title}</td>
                <td className="tm-meta" title={by}>{by}</td>
                <td className="num">{t.canManage ? <button type="button" className="btn sm ghost" data-testid={'team-unshare-' + s.id} title={tr('team.unshare_tip')} onClick={() => t.onUnshare(s.id)}>{tr('team.unshare')}</button> : null}</td>
              </tr>
            );
          }) : <tr><td colSpan={4} className="tm-meta">{tr('team.shared_empty')}</td></tr>}
        </tbody>
      </Table>
      {t.canManage ? <>
        <form className="tm-foot" data-testid="team-shared-form" onSubmit={add}>
          <Select value={kind} onChange={(e: any) => setKind(e.target.value)} aria-label={tr('team.kind')} data-testid="team-shared-kind" options={t.kinds.map((k: string) => ({ value: k, label: tr('team.kind_' + k) }))} />
          <Input value={title} onChange={(e: any) => setTitle(e.target.value)} placeholder={tr('team.shared_title')} aria-label={tr('team.shared_title')} data-testid="team-shared-title" />
          <button type="submit" className="btn sm primary" data-testid="team-shared-add" title={tr('team.share_tip')}>{tr('team.share')}</button>
        </form>
        {t.lessons.length ? (
          <details className="tm-lessons" data-testid="team-lessons">
            <summary title={tr('team.lessons_tip')}>{tr('team.lessons', { n: t.lessons.length })}</summary>
            {t.lessons.map((l: any) => (
              <div key={l.id} className="tm-lesson">
                <span>{l.project || '—'} · {String(l.request || '').slice(0, 60)}</span>
                <button type="button" className="btn sm ghost" data-testid={'team-share-lesson-' + l.id} disabled={t.shared.some((s: any) => s.ref === 'l:' + l.id)} title={tr('team.share_tip')} onClick={() => t.onShare({ title: (l.project ? l.project + ' · ' : '') + String(l.request || '').slice(0, 80), kind: 'lesson', ref: 'l:' + l.id })}>{tr('team.share')}</button>
              </div>
            ))}
          </details>
        ) : null}
      </> : null}
    </section>
  );
}

export default function TeamTab({ v }: TeamTabProps) {
  const t = v.team;
  React.useEffect(() => { t.onLoad(); }, [t.onLoad]);
  return (
    <div className="tm-page" data-testid="team-tab" data-ctx="team">
      {!t.loaded ? <div className="tm-load"><Skeleton lines={4} label={tr('team.loading')} /></div> : <>
        <Members t={t} />
        <Shared t={t} />
      </>}
    </div>
  );
}
