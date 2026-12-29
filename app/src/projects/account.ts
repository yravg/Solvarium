// Account shell (T-10-02): sign-in state, the chosen organisation and the account calls the header menu makes
// against the SchedMate API (server/index.mjs). Sign-in is an email link (D2); the link lands on /?signin=<token>.
// No API here (the single-file build, the dev server, offline): state 'none', so the app shows no sign-in at all.
import { isStandaloneServer } from '../util/serverCaps.ts';

export const ORG_KEY = 'airl.org.v1';
const AUTH_TTL_MS = 5000;
const AUTH_BACKOFF_MIN = 2000;
const AUTH_BACKOFF_MAX = 60000;
let authUnavailable = false;
let authCache: AccountRead | null = null;
let authCacheAt = 0;
let authInflight: Promise<AccountRead> | null = null;
let authBackoffMs = AUTH_BACKOFF_MIN;
let authBackoffUntil = 0;

export type AccountState = 'none' | 'signed-out' | 'signed-in';

export interface AccountOrg {
  id: any;
  role?: string;
  plan?: string;
  plan_tier?: string;
  trialEndsAt?: string | null;
  trial_ends_at?: string | null;
  [key: string]: unknown;
}

export interface AccountUser {
  email?: string;
  name?: string;
  [key: string]: unknown;
}

export interface AccountMe {
  user?: AccountUser | null;
  orgs?: AccountOrg[];
  admin?: boolean;
  signedIn?: boolean;
  [key: string]: unknown;
}

export interface AccountRead {
  state: AccountState;
  me: any;
}

export interface ReadAccountOpts {
  embed?: boolean;
  fetchImpl?: typeof fetch;
}

export interface SignUpArgs {
  email: string;
  password: string;
  orgName: string;
  name?: string;
}

export function resetAuthProbeCache(): void {
  authUnavailable = false;
  authCache = null;
  authCacheAt = 0;
  authInflight = null;
  authBackoffMs = AUTH_BACKOFF_MIN;
  authBackoffUntil = 0;
}

const post = (fetchImpl: typeof fetch, url: string, body?: Record<string, unknown> | null) => fetchImpl(url, {
  method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}),
}).then(async (r) => {
  const data = await r.json().catch(() => null);
  if (!r.ok || !data) throw new Error((data && data.error) || 'HTTP ' + r.status);
  return data;
});

export function isDemoSandbox(): boolean {
  return !!(typeof window !== 'undefined' && ((window as Window & { __SOLV_DEMO__?: boolean }).__SOLV_DEMO__ || (window.location && /^\/demo(\/|$)/.test(window.location.pathname))));
}

/** → { state: 'none' | 'signed-out' | 'signed-in', me } from /api/auth/me. */
export async function readAccount({ embed = false, fetchImpl = globalThis.fetch }: ReadAccountOpts = {}): Promise<AccountRead> {
  if (embed || isDemoSandbox() || typeof fetchImpl !== 'function') return { state: 'none', me: null };
  const useShared = fetchImpl === globalThis.fetch;
  if (useShared) {
    if (authUnavailable) return { state: 'none', me: null };
    if (await isStandaloneServer(fetchImpl)) { authUnavailable = true; return { state: 'none', me: null }; }
    const now = Date.now();
    if (authCache && now - authCacheAt < AUTH_TTL_MS) return authCache;
    if (now < authBackoffUntil) return authCache || { state: 'none', me: null };
    if (authInflight) return authInflight;
  }
  const run = (async (): Promise<AccountRead> => {
    try {
      const r = await fetchImpl('/api/auth/me', { credentials: 'same-origin', headers: { 'x-solv-optional-auth': '1' } });
      const data = await r.json().catch(() => null);
      if (r.ok && data && data.user) {
        const res: AccountRead = { state: 'signed-in', me: data };
        if (useShared) { authCache = res; authCacheAt = Date.now(); authBackoffMs = AUTH_BACKOFF_MIN; authBackoffUntil = 0; }
        return res;
      }
      if ((r.ok && data && data.signedIn === false) || (r.status === 401 && data)) {
        const res: AccountRead = { state: 'signed-out', me: null };
        if (useShared) { authCache = res; authCacheAt = Date.now(); authBackoffMs = AUTH_BACKOFF_MIN; authBackoffUntil = 0; }
        return res;
      }
      if (useShared) {
        if (r.status === 404) authUnavailable = true;
        else { authBackoffUntil = Date.now() + authBackoffMs; authBackoffMs = Math.min(AUTH_BACKOFF_MAX, authBackoffMs * 2); }
      }
    } catch {
      if (useShared) { authBackoffUntil = Date.now() + authBackoffMs; authBackoffMs = Math.min(AUTH_BACKOFF_MAX, authBackoffMs * 2); }
    }
    return { state: 'none', me: null };
  })();
  if (useShared) { authInflight = run; run.finally(() => { authInflight = null; }); }
  return run;
}

/** The organisation the app works in: the one picked in the switcher if the user still belongs to it, else the first. */
export function pickOrg(me?: any, savedId?: any): any {
  const orgs = (me && me.orgs) || [];
  return orgs.find((o: any) => savedId != null && String(o.id) === String(savedId)) || orgs[0] || null;
}
export const savedOrg = (storage?: any): string | null => { try { return storage ? storage.getItem(ORG_KEY) : null; } catch { return null; } };
export const saveOrg = (storage?: any, id?: string | number): void => { try { storage?.setItem(ORG_KEY, String(id)); } catch { /* private mode */ } };

export const requestLink = (email: string, fetchImpl: typeof fetch = globalThis.fetch) => post(fetchImpl, '/api/auth/link', { email });
export const signIn = (token: string | null, name: string, fetchImpl: typeof fetch = globalThis.fetch) => { resetAuthProbeCache(); return post(fetchImpl, '/api/auth/signin', { token, name }); };
export const verifyCode = (email: string, code: string, name: string, fetchImpl: typeof fetch = globalThis.fetch) => { resetAuthProbeCache(); return post(fetchImpl, '/api/auth/code', { email, code, name }); };
const get = (fetchImpl: typeof fetch, url: string) => fetchImpl(url, { credentials: 'same-origin' }).then(async (r) => {
  const data = await r.json().catch(() => null);
  if (!r.ok || !data) throw new Error((data && data.error) || 'HTTP ' + r.status);
  return data;
});
export const authConfig = (fetchImpl: typeof fetch = globalThis.fetch) => get(fetchImpl, '/api/auth/config').catch(() => ({ google: false }));
export const googleUrl = (fetchImpl: typeof fetch = globalThis.fetch) => get(fetchImpl, '/api/auth/google/start').then((d) => d.url);
export const requestPasswordReset = (email: string, fetchImpl: typeof fetch = globalThis.fetch) => post(fetchImpl, '/api/auth/password/reset', { email });
export const setPassword = (token: string, password: string, fetchImpl: typeof fetch = globalThis.fetch) => post(fetchImpl, '/api/auth/password/set', { token, password });
export const signOut = (fetchImpl: typeof fetch = globalThis.fetch) => { resetAuthProbeCache(); return post(fetchImpl, '/api/auth/signout'); };
export const createOrg = (name: string, fetchImpl: typeof fetch = globalThis.fetch) => post(fetchImpl, '/api/orgs', { name });
export const signUp = ({ email, password, orgName, name }: SignUpArgs, fetchImpl: typeof fetch = globalThis.fetch) => { resetAuthProbeCache(); return post(fetchImpl, '/api/auth/signup', { email, password, orgName, name }); };
export const login = (email: string, password: string, fetchImpl: typeof fetch = globalThis.fetch) => { resetAuthProbeCache(); return post(fetchImpl, '/api/auth/login', { email, password }); };

/** The sign-in token of an email link (?signin=…), or null. */
export const linkToken = (search: string | null | undefined): string | null => new URLSearchParams(search || '').get('signin');
export const initials = (user: AccountUser | null | undefined): string => {
  const s = String((user && (user.name || user.email)) || '?').trim();
  const w = s.split(/[\s@._-]+/).filter(Boolean);
  return ((w[0] || '?')[0] + (w.length > 1 && user && user.name ? w[1][0] : '')).toUpperCase();
};
