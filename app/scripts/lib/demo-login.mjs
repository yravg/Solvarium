// The one way a test signs in. Needs an API seeded with SOLV_DEMO_USERS=1 (server/demoUsers.mjs).
import { randomUUID } from 'node:crypto';
import { DEMO_EMAILS, demoPassword } from '../../../server/demoUsers.mjs';

/** which: 0 (demo1) or 1 (demo2). */
export const demoCredentials = (which = 0) => ({ email: DEMO_EMAILS[which], password: demoPassword() });

/** Signs in over HTTP. base: the API or the dev server in front of it. Returns { session, cookie, me }; throws on a refused sign-in. */
export async function demoLogin(base, which = 0) {
  const res = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(demoCredentials(which)) });
  const me = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`demo login ${res.status}: ${(me && me.error) || 'no JSON'}. Start the API with SOLV_DEMO_USERS=1.`);
  const cookie = (res.headers.get('set-cookie') || '').split(';')[0];
  return { session: cookie.split('=')[1], cookie, me };
}

/** Playwright: every new context of this browser gets its own fresh account when an accounts API answers, because saved projects
 *  follow the account and UI tests expect an empty browser. Needs open sign-up. Without an API the app has no sign-in, so nothing changes. */
export async function signInContexts(browser, base) {
  const probe = await fetch(base + '/api/auth/me').catch(() => null);
  if (!probe || probe.status !== 401) return false;
  const open = browser.newContext.bind(browser);
  browser.newContext = async (opts) => {
    const res = await fetch(base + '/api/auth/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `ui-${randomUUID()}@solvarium.test`, password: demoPassword(), orgName: 'UI test' }) });
    if (!res.ok) throw new Error(`test sign-up ${res.status}: is SCHEDMATE_SIGNUP=invite set?`);
    const [name, value] = (res.headers.get('set-cookie') || '').split(';')[0].split('=');
    const ctx = await open(opts);
    await ctx.addCookies([{ name, value, url: base }]);
    return ctx;
  };
  return true;
}
