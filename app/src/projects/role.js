// Project roles in the app (T-12-04): owner, editor, viewer, the same set the API enforces (server/auth.mjs,
// and records.mjs refuses viewer writes with 403). Signed in, the role is the one in the active organisation
// from /api/auth/me. Signed out, in the single file or on the dev server, you own your own browser: 'owner'.
import { useEffect, useState } from 'react';
import { savedOrg } from './account.js';

export const ROLES = ['owner', 'editor', 'viewer'];
export const canEdit = (role) => role !== 'viewer';
export const canManage = (role) => role === 'owner';
/** The role in `orgId` (or the first organisation) from an /api/auth/me reply; 'owner' when there is none. */
export function roleFromMe(me, orgId) {
  const orgs = (me && me.orgs) || [];
  const org = orgId != null ? orgs.find(o => String(o.id) === String(orgId)) : orgs[0];
  return org && ROLES.includes(org.role) ? org.role : 'owner';
}

let current = 'owner', loaded = false;
const subs = new Set();
export const getRole = () => current;
export function setRole(role) { current = ROLES.includes(role) ? role : 'owner'; subs.forEach(f => f(current)); }

function load() {
  if (loaded || typeof fetch !== 'function') return;
  loaded = true;
  fetch('/api/auth/me', { credentials: 'same-origin' })
    .then(r => (r.ok ? r.json() : null)).then(me => { if (me && me.user) setRole(roleFromMe(me, savedOrg(globalThis.localStorage))); })
    .catch(() => {}); // no API here: stay 'owner'
}

export function useRole() {
  const [role, set] = useState(current);
  useEffect(() => { subs.add(set); load(); set(current); return () => { subs.delete(set); }; }, []);
  return role;
}
