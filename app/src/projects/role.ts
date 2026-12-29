// Project roles in the app (T-12-04): owner, editor, viewer, the same set the API enforces (server/auth.mjs,
// and records.mjs refuses viewer writes with 403). Signed in, the role is the one in the active organisation
// from /api/auth/me. Signed out, in the single file or on the dev server, you own your own browser: 'owner'.
// T-15-03: an organisation whose free trial has ended is read-only: the effective role is 'viewer' whatever the
// membership says, so every existing viewer guard (canEdit, useRole, api.commit, ViewerBanner) applies.
import { useEffect, useState } from 'react';
import type { AccountMe, AccountOrg } from './account.ts';
import { isDemoSandbox, readAccount, savedOrg } from './account.ts';
import { trialState } from '../workspace/logic/trial.js';
import { setHiddenFromMe } from '../workspace/logic/memberHidden.js';

export const ROLES = ['owner', 'editor', 'approver', 'viewer'] as const as readonly string[];
export type ProjectRole = 'owner' | 'editor' | 'approver' | 'viewer';
export const canEdit = (role: string | null | undefined): boolean => role !== 'viewer' && role !== 'approver';
export const canManage = (role: string | null | undefined): boolean => role === 'owner';

export interface TrialInfo {
  state: string;
  daysLeft: number | null;
  endsAt: string | null;
}

const orgOf = (me?: any, orgId?: any): any => {
  const orgs = (me && me.orgs) || [];
  return orgId != null ? orgs.find((o: any) => String(o.id) === String(orgId)) : orgs[0];
};
/** The role in `orgId` (or the first organisation) from an /api/auth/me reply; 'owner' when there is none. */
export function roleFromMe(me: AccountMe | null | undefined | any, orgId?: string | number | null): ProjectRole {
  const org = orgOf(me, orgId);
  return org && (ROLES as readonly string[]).includes(org.role as string) ? (org.role as ProjectRole) : 'owner';
}
/** The trial state of `orgId` (or the first organisation) from an /api/auth/me reply (workspace/logic/trial.js). */
export const trialFromMe = (me: AccountMe | null | undefined | any, orgId?: string | number | null, now = Date.now()): TrialInfo => trialState(orgOf(me, orgId) || null, now);

let current: ProjectRole = 'owner', loaded = false, trial: TrialInfo = { state: 'none', daysLeft: null, endsAt: null };
const subs = new Set<(v?: unknown) => void>();
const ping = (): void => subs.forEach(f => f(getRole()));
export const trialExpired = (): boolean => trial.state === 'expired';
export const getTrial = (): TrialInfo => trial;
/** the effective role: viewer once the trial is over, else the membership role */
export const getRole = (): ProjectRole => (trialExpired() || current === 'approver' ? 'viewer' : current); // FEAT-20: an approver edits nothing, so every viewer guard applies
/** the membership role itself (approver stays approver): who may sign off */
export function setRole(role: string): void { current = (ROLES as readonly string[]).includes(role) ? (role as ProjectRole) : 'owner'; ping(); }
export function setTrial(t: TrialInfo | null | undefined): void { trial = t && t.state ? t : { state: 'none', daysLeft: null, endsAt: null }; ping(); }

function load(): void {
  if (loaded || isDemoSandbox() || typeof fetch !== 'function') return;
  loaded = true;
  readAccount()
    .then(({ me }) => { if (me && me.user) { const id = savedOrg(globalThis.localStorage); setTrial(trialFromMe(me, id)); setRole(roleFromMe(me, id)); setHiddenFromMe(me, id); } })
    .catch(() => {});
}

export function useRole(): ProjectRole {
  const [role, set] = useState(getRole());
  useEffect(() => { subs.add(set as (v?: unknown) => void); load(); set(getRole()); return () => { subs.delete(set as (v?: unknown) => void); }; }, []);
  return role;
}
/** the trial state, re-rendered when it changes (the header chip, the trial-expired screen) */
export function useTrial(): TrialInfo {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick(n => n + 1); subs.add(f); load(); return () => { subs.delete(f); }; }, []);
  return trial;
}
