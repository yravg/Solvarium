// Per-project access (T-10-02): in organisation storage a member opens only the demo projects and the projects they own
// or were granted. The project owner (or an instance admin) shares a project with named members here
// (server/records.mjs access / grant); a grantee sees who has it but cannot re-share.
import React, { useState, useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { readAccount, pickOrg, savedOrg } from './account.js';
import { tr } from '../i18n/index.js';
import './g46Strings.ts';

export interface ProjectAccessProject {
  id: string;
  name: string;
}

export interface ProjectAccessProps {
  p: ProjectAccessProject;
  onClose: () => void;
}

interface OrgMember {
  id: string;
  name?: string;
  email?: string;
  role?: string;
}

interface AccessPayload {
  owner?: OrgMember | null;
  grants: Array<{ id: string }>;
  canGrant?: boolean;
}

interface SupportPayload {
  allow?: boolean;
  canChange?: boolean;
}

const call = async (url: string, method = 'GET', body?: unknown): Promise<any> => {
  const r = await fetch(url, { method, credentials: 'same-origin', ...(body == null ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  const d = await r.json().catch(() => null);
  if (!r.ok) { const e = new Error((d && d.error) || 'HTTP ' + r.status) as Error & { status?: number }; e.status = r.status; throw e; }
  return d;
};

export default function ProjectAccess({ p, onClose }: ProjectAccessProps): ReactNode {
  const [org, setOrg] = useState<string | null>(null);
  const [acc, setAcc] = useState<AccessPayload | null>(null);
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [sup, setSup] = useState<SupportPayload | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    (async () => {
      const o = pickOrg((await readAccount()).me, savedOrg(localStorage));
      if (!o) throw new Error(tr('projects.share_signin'));
      const [a, m, s] = await Promise.all([
        call(`/api/orgs/${o.id}/projects/${p.id}/access`),
        call(`/api/orgs/${o.id}/members`),
        call(`/api/orgs/${o.id}/projects/${p.id}/support`).catch((e: Error) => { setError(e.message); return null; }),
      ]);
      setOrg(o.id); setAcc(a); setMembers(m); setSup(s);
    })().catch((e: Error) => setError(e.message));
  }, [p.id]);
  const toggle = (m: OrgMember, on: boolean): void => { setError(''); call(`/api/orgs/${org}/projects/${p.id}/access/${m.id}`, on ? 'PUT' : 'DELETE').then(setAcc, (e: Error) => setError(e.message)); };
  const setSupport = (allow: boolean): void => { setError(''); call(`/api/orgs/${org}/projects/${p.id}/support`, 'PUT', { allow }).then((d: SupportPayload) => setSup(s => s ? { ...s, allow: d.allow } : s), (e: Error) => setError(e.message)); };
  const granted = new Set((acc ? acc.grants : []).map(g => g.id));
  const others = members.filter(m => !(acc && acc.owner && acc.owner.id === m.id));
  // a portal out of the project card; React events still bubble to the card, so they stop here (no open-on-click)
  return createPortal(
    <div className="overlay" onClick={(e) => { e.stopPropagation(); onClose(); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') onClose(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="project-access-title" onClick={(e) => e.stopPropagation()} data-testid="project-access">
        <h3 id="project-access-title">{tr('projects.share_title', { name: p.name })}</h3>
        {acc ? (
          <>
            <p>{tr('projects.share_owner')} <b>{acc.owner ? acc.owner.name || acc.owner.email : tr('projects.share_no_owner')}</b></p>
            <p>{tr('projects.share_hint')}</p>
            {others.length ? others.map(m => (
              <label key={m.id} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', fontSize: 13, color: 'var(--text)', marginBottom: 6 }}>
                <input type="checkbox" style={{ height: 'auto' }} checked={granted.has(m.id)} disabled={!acc.canGrant} onChange={(e) => toggle(m, e.target.checked)} data-testid={'project-access-' + m.email} />
                {m.name || m.email} <span className="project-meta">{m.role}</span>
              </label>
            )) : <p>{tr('projects.share_none')}</p>}
            {!acc.canGrant ? <p className="project-meta">{tr('projects.share_owner_only')}</p> : null}
            {sup ? (
              <label style={{ flexDirection: 'row', gap: 8, alignItems: 'center', fontSize: 13, color: 'var(--text)', marginTop: 10 }}>
                <input type="checkbox" style={{ height: 'auto' }} checked={sup.allow !== false} disabled={!sup.canChange} onChange={(e) => setSupport(e.target.checked)} data-testid="project-support-access" />
                {tr('projects.support_allow')}
              </label>
            ) : null}
            {sup && !sup.canChange ? <p className="project-meta">{tr('projects.support_owner_only')}</p> : null}
          </>
        ) : !error ? <p>{tr('projects.share_loading')}</p> : null}
        {error ? <div className="error" role="alert">{error}</div> : null}
        <div className="actions" style={{ marginTop: 14 }}>
          <button className="dc-btn ghost" autoFocus onClick={onClose}>{tr('projects.share_close')}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
