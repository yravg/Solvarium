// PLG-040 / PLG-041: the app side of the organisation extension store (server/extensions.mjs) and of the F172 policy. Signed in to an
// organisation, the policy and the kill list come from the server; without a server (static build, signed out) the device policy in
// localStorage applies, with the instance kill list when a server answers (else the last one read, else none). Never throws: a failed request is { status: 0 | 4xx, body: { error } }.
//
//   orgStore({ request, org })        -> policy, setPolicy, audit and the store routes of the Store window F171 (list, versions, version,
//                                         updates); org null = not connected (every method answers { status: 0 })
//   loadPolicy({ request, org, storage }) -> { policy, killList, source: 'org' | 'device', stale?, unavailable? }
//   devicePolicy(storage) / setDevicePolicy(p, storage) / onPolicy(fn)   the policy of this browser and its change listeners
import { bestEffort } from '../util/safe.js';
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
  try { ls(storage).setItem(POLICY_KEY, JSON.stringify(next)); } catch (e) { bestEffort('blocked storage: the switch holds for this page only')(e); }
  emitPolicy(next);
  return next;
}
export const onPolicy = (fn) => { subs.add(fn); return () => subs.delete(fn); };
export const emitPolicy = (p) => { for (const fn of [...subs]) { try { fn(p); } catch (e) { bestEffort('a listener never breaks the others')(e); } } };

export function orgStore({ request = orgRequest(), org = auditOrg() } = {}) {
  const X = (tail = '') => '/api/orgs/' + encodeURIComponent(org) + '/extensions' + tail;
  const go = (method, path, body) => (org == null ? Promise.resolve({ status: 0, body: { error: 'not connected' } }) : request(method, path, body));
  return {
    connected: org != null,
    policy: () => go('GET', X('/policy')),
    setPolicy: async (policy) => { const r = await go('PUT', X('/policy'), { policy }); if (r.status === 200) emitPolicy(r.body.policy); return r; },
    audit: () => go('GET', '/api/orgs/' + encodeURIComponent(org) + '/audit?action=extension&limit=200'),
    // F171 Store: the packages of the organisation (live versions), one package's versions, one version with its files (base64), update notices
    list: () => go('GET', X()),
    versions: (key) => go('GET', X('/' + encodeURIComponent(key) + '/versions')),
    version: (key, version) => go('GET', X('/' + encodeURIComponent(key) + '/versions/' + encodeURIComponent(version))),
    updates: (installed) => go('GET', X('/updates?installed=' + encodeURIComponent(installed.map(r => r.key + '@' + r.version).join(',')))),
    // F170 Dev Tools: a created version goes to the store (the server checks and scans it again), deploy makes it the one live version
    createVersion: (key, body) => go('POST', X('/' + encodeURIComponent(key) + '/versions'), body),
    deploy: (key, version, consent = false) => go('POST', X('/' + encodeURIComponent(key) + '/deploy'), { version, consent }),
  };
}

// the last org policy and kill list that loaded, per organisation ('' = the kill list read without an org): used when the server does not answer
export const CACHE_KEY = 'airl.x.policy.cache.v1';
const cacheGet = (storage, id) => { try { return (JSON.parse(ls(storage).getItem(CACHE_KEY) || '{}') || {})[id] || null; } catch { return null; } };
const cachePut = (storage, id, v) => { try { const all = JSON.parse(ls(storage).getItem(CACHE_KEY) || '{}') || {}; all[id] = v; ls(storage).setItem(CACHE_KEY, JSON.stringify(all)); } catch (e) { bestEffort('blocked storage: no cache')(e); } };

/** fails closed in an organisation: no answer and nothing cached -> unavailable: true (boot.js starts nothing). Without an org the instance
 *  kill list is still read (a signed-in user with no organisation); no server (static build) = the device policy, empty kill list. */
export async function loadPolicy({ request = orgRequest(), org = auditOrg(), storage } = {}) {
  if (org != null) {
    const r = await orgStore({ request, org }).policy();
    if (r.status === 200 && r.body) {
      const got = { policy: normalizePolicy(r.body.policy), killList: r.body.killList || [] };
      cachePut(storage, String(org), got);
      return { ...got, source: 'org' };
    }
    const c = cacheGet(storage, String(org));
    return c ? { policy: normalizePolicy(c.policy), killList: c.killList || [], source: 'org', stale: true }
      : { policy: devicePolicy(storage), killList: [], source: 'org', unavailable: true };
  }
  const k = await request('GET', '/api/extensions/kill-list');
  if (k.status === 200 && k.body && Array.isArray(k.body.killList)) cachePut(storage, '', { killList: k.body.killList });
  const c = cacheGet(storage, '');
  return { policy: devicePolicy(storage), killList: (c && c.killList) || [], source: 'device' };
}
