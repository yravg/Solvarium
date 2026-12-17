// Account shell (T-10-02): sign-in state, the chosen organisation and the account calls the header menu makes
// against the SchedMate API (server/index.mjs). Sign-in is an email link (D2); the link lands on /?signin=<token>.
// No API here (the single-file build, the dev server, offline): state 'none', so the app shows no sign-in at all.
export const ORG_KEY = 'airl.org.v1';

const post = (fetchImpl, url, body) => fetchImpl(url, {
  method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}),
}).then(async (r) => {
  const data = await r.json().catch(() => null);
  if (!r.ok || !data) throw new Error((data && data.error) || 'HTTP ' + r.status);
  return data;
});

export function isDemoSandbox() {
  return !!(typeof window !== 'undefined' && (window.__SOLV_DEMO__ || (window.location && /^\/demo(\/|$)/.test(window.location.pathname))));
}

/** → { state: 'none' | 'signed-out' | 'signed-in', me } from /api/auth/me. */
export async function readAccount({ embed = false, fetchImpl = globalThis.fetch } = {}) {
  if (embed || isDemoSandbox() || typeof fetchImpl !== 'function') return { state: 'none', me: null };
  try {
    const r = await fetchImpl('/api/auth/me', { credentials: 'same-origin' });
    const data = await r.json().catch(() => null); // a static host answers with HTML
    if (r.ok && data && data.user) return { state: 'signed-in', me: data };
    if (r.status === 401 && data) return { state: 'signed-out', me: null };
  } catch { /* offline */ }
  return { state: 'none', me: null };
}

/** The organisation the app works in: the one picked in the switcher if the user still belongs to it, else the first. */
export function pickOrg(me, savedId) {
  const orgs = (me && me.orgs) || [];
  return orgs.find(o => savedId != null && String(o.id) === String(savedId)) || orgs[0] || null;
}
export const savedOrg = (storage) => { try { return storage.getItem(ORG_KEY); } catch { return null; } };
export const saveOrg = (storage, id) => { try { storage.setItem(ORG_KEY, String(id)); } catch { /* private mode */ } };

export const requestLink = (email, fetchImpl = globalThis.fetch) => post(fetchImpl, '/api/auth/link', { email });
export const signIn = (token, name, fetchImpl = globalThis.fetch) => post(fetchImpl, '/api/auth/signin', { token, name });
export const verifyCode = (email, code, name, fetchImpl = globalThis.fetch) => post(fetchImpl, '/api/auth/code', { email, code, name });
const get = (fetchImpl, url) => fetchImpl(url, { credentials: 'same-origin' }).then(async (r) => {
  const data = await r.json().catch(() => null);
  if (!r.ok || !data) throw new Error((data && data.error) || 'HTTP ' + r.status);
  return data;
});
export const authConfig = (fetchImpl = globalThis.fetch) => get(fetchImpl, '/api/auth/config').catch(() => ({ google: false }));
export const googleUrl = (fetchImpl = globalThis.fetch) => get(fetchImpl, '/api/auth/google/start').then((d) => d.url);
export const requestPasswordReset = (email, fetchImpl = globalThis.fetch) => post(fetchImpl, '/api/auth/password/reset', { email });
export const setPassword = (token, password, fetchImpl = globalThis.fetch) => post(fetchImpl, '/api/auth/password/set', { token, password });
export const signOut = (fetchImpl = globalThis.fetch) => post(fetchImpl, '/api/auth/signout');
export const createOrg = (name, fetchImpl = globalThis.fetch) => post(fetchImpl, '/api/orgs', { name });
// T-15-02: sign-up (starts the 14-day trial) and password sign-in; both answer the /me payload and set the cookie
export const signUp = ({ email, password, orgName, name }, fetchImpl = globalThis.fetch) => post(fetchImpl, '/api/auth/signup', { email, password, orgName, name });
export const login = (email, password, fetchImpl = globalThis.fetch) => post(fetchImpl, '/api/auth/login', { email, password });

/** The sign-in token of an email link (?signin=…), or null. */
export const linkToken = (search) => new URLSearchParams(search || '').get('signin');
export const initials = (user) => {
  const s = String((user && (user.name || user.email)) || '?').trim();
  const w = s.split(/[\s@._-]+/).filter(Boolean);
  return ((w[0] || '?')[0] + (w.length > 1 && user && user.name ? w[1][0] : '')).toUpperCase();
};
