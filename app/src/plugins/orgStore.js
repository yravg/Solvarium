// PLG-040 / PLG-041: the app side of the organisation extension store (server/extensions.mjs) and of the F172 policy. Signed in to an
// organisation, the policy and the kill list come from the server; without a server (static build, signed out) the device policy in
// localStorage applies, with an empty kill list. Never throws: a failed request is { status: 0 | 4xx, body: { error } }.
//
//   orgStore({ request, org })        -> policy, setPolicy and audit of the server routes (the store routes join when the Store window
//                                         F171 uses them); org null = not connected (every method answers { status: 0 })
//   loadPolicy({ request, org, storage }) -> { policy, killList, source: 'org' | 'device' }
//   devicePolicy(storage) / setDevicePolicy(p, storage) / onPolicy(fn)   the policy of this browser and its change listeners
import { orgRequest } from '../workspace/logic/collab.js';
import { auditOrg } from '../projects/auditLog.js';
import { normalizePolicy } from './policy.js';

export const POLICY_KEY = 'airl.x.policy.v1';
const subs = new Set();
const ls = (s) => s || (typeof localStorage !== 'undefined' ? localStorage : null);

export function devicePolicy(storage) {
  try { return normalizePolicy(JSON.parse(ls(storage).getItem(POLICY_KEY) || 'null')); } catch { return normalizePolicy(null); }
}
export function setDevicePolicy(p, storage) {
  const next = normalizePolicy(p);
  try { ls(storage).setItem(POLICY_KEY, JSON.stringify(next)); } catch { /* blocked storage: the switch holds for this page only */ }
  emitPolicy(next);
  return next;
}
export const onPolicy = (fn) => { subs.add(fn); return () => subs.delete(fn); };
export const emitPolicy = (p) => { for (const fn of [...subs]) { try { fn(p); } catch { /* a listener never breaks the others */ } } };

export function orgStore({ request = orgRequest(), org = auditOrg() } = {}) {
  const X = (tail = '') => '/api/orgs/' + encodeURIComponent(org) + '/extensions' + tail;
  const go = (method, path, body) => (org == null ? Promise.resolve({ status: 0, body: { error: 'not connected' } }) : request(method, path, body));
  return {
    connected: org != null,
    policy: () => go('GET', X('/policy')),
    setPolicy: async (policy) => { const r = await go('PUT', X('/policy'), { policy }); if (r.status === 200) emitPolicy(r.body.policy); return r; },
    audit: () => go('GET', '/api/orgs/' + encodeURIComponent(org) + '/audit?action=extension&limit=200'),
  };
}

export async function loadPolicy({ request, org = auditOrg(), storage } = {}) {
  if (org != null) {
    const r = await orgStore({ request, org }).policy();
    if (r.status === 200 && r.body) return { policy: normalizePolicy(r.body.policy), killList: r.body.killList || [], source: 'org' };
  }
  return { policy: devicePolicy(storage), killList: [], source: 'device' };
}
