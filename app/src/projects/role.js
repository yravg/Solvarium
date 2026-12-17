// Project roles in the app (T-12-04): owner, editor, viewer, the same set the API enforces (server/auth.mjs,
// and records.mjs refuses viewer writes with 403). Signed in, the role is the one in the active organisation
// from /api/auth/me. Signed out, in the single file or on the dev server, you own your own browser: 'owner'.
// T-15-03: an organisation whose free trial has ended is read-only: the effective role is 'viewer' whatever the
// membership says, so every existing viewer guard (canEdit, useRole, api.commit, ViewerBanner) applies.
import { useEffect, useState } from 'react';
import { isDemoSandbox, savedOrg } from './account.js';
import { trialState } from '../workspace/logic/trial.js';
import { setHiddenFromMe } from '../workspace/logic/memberHidden.js';

export const ROLES = ['owner', 'editor', 'approver', 'viewer']; // FEAT-20: an approver reads and signs off, like a viewer for edits
export const canEdit = (role) => role !== 'viewer' && role !== 'approver';
export const canManage = (role) => role === 'owner';
const orgOf = (me, orgId) => { const orgs = (me && me.orgs) || []; return orgId != null ? orgs.find(o => String(o.id) === String(orgId)) : orgs[0]; };
/** The role in `orgId` (or the first organisation) from an /api/auth/me reply; 'owner' when there is none. */
export function roleFromMe(me, orgId) {
  const org = orgOf(me, orgId);
  return org && ROLES.includes(org.role) ? org.role : 'owner';
}
/** The trial state of `orgId` (or the first organisation) from an /api/auth/me reply (workspace/logic/trial.js). */
export const trialFromMe = (me, orgId, now = Date.now()) => trialState(orgOf(me, orgId) || null, now);

let current = 'owner', loaded = false, trial = { state: 'none', daysLeft: null, endsAt: null };
const subs = new Set();
const ping = () => subs.forEach(f => f(getRole()));
export const trialExpired = () => trial.state === 'expired';
export const getTrial = () => trial;
/** the effective role: viewer once the trial is over, else the membership role */
export const getRole = () => (trialExpired() || current === 'approver' ? 'viewer' : current); // FEAT-20: an approver edits nothing, so every viewer guard applies
/** the membership role itself (approver stays approver): who may sign off */
export function setRole(role) { current = ROLES.includes(role) ? role : 'owner'; ping(); }
export function setTrial(t) { trial = t && t.state ? t : { state: 'none', daysLeft: null, endsAt: null }; ping(); }

function load() {
  if (loaded || isDemoSandbox() || typeof fetch !== 'function') return;
  loaded = true;
  fetch('/api/auth/me', { credentials: 'same-origin' })
    .then(r => (r.ok ? r.json() : null)).then(me => { if (me && me.user) { const id = savedOrg(globalThis.localStorage); setTrial(trialFromMe(me, id)); setRole(roleFromMe(me, id)); setHiddenFromMe(me, id); } })
    .catch(() => {}); // no API here: stay 'owner'
}

export function useRole() {
  const [role, set] = useState(getRole());
  useEffect(() => { subs.add(set); load(); set(getRole()); return () => { subs.delete(set); }; }, []);
  return role;
}
/** the trial state, re-rendered when it changes (the header chip, the trial-expired screen) */
export function useTrial() {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick(n => n + 1); subs.add(f); load(); return () => { subs.delete(f); }; }, []);
  return trial;
}
