// Netlify edge function: every request to the preview site passes through here (netlify.toml, path /*). No valid session cookie =
// the login page (401); a correct email + password sets a signed, HttpOnly, 7-day cookie. Fails closed when the site is not configured.
import { COOKIE, cookieFrom, readSession, makeSession, checkLogin, setCookie, clearCookie, loginPage } from '../lib/authCore.js';

const html = (body, status = 200, extra = {}) => new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', ...extra } });

export default async (request, context) => {
  const env = { AUTH_EMAIL: Netlify.env.get('AUTH_EMAIL'), AUTH_PASS_HASH: Netlify.env.get('AUTH_PASS_HASH'), AUTH_SECRET: Netlify.env.get('AUTH_SECRET') };
  if (!env.AUTH_EMAIL || !env.AUTH_PASS_HASH || !env.AUTH_SECRET) return html('<h1>Sign-in is not configured for this site.</h1><p>Missing: ' + Object.keys(env).filter((k) => !env[k]).join(', ') + '</p>', 503); // names only, never values
  const url = new URL(request.url);

  if (url.pathname === '/__logout') return new Response(null, { status: 303, headers: { location: '/', 'set-cookie': clearCookie(), 'cache-control': 'no-store' } });

  if (url.pathname === '/__login' && request.method === 'POST') {
    let email = '', password = '';
    try { const f = await request.formData(); email = String(f.get('email') || ''); password = String(f.get('password') || ''); } catch { /* malformed body: treated as a failed login */ }
    if (await checkLogin(email, password, env)) {
      const session = await makeSession(email.trim().toLowerCase(), env.AUTH_SECRET);
      return new Response(null, { status: 303, headers: { location: '/', 'set-cookie': setCookie(session), 'cache-control': 'no-store' } });
    }
    await new Promise((r) => setTimeout(r, 900)); // slows guessing: the edge keeps no counters
    return html(loginPage({ error: 'Email or password is not right.', email }), 401);
  }

  const who = await readSession(cookieFrom(request.headers.get('cookie'), COOKIE), env.AUTH_SECRET);
  if (who) { const res = await context.next(); res.headers.set('cache-control', 'private, no-cache'); return res; }
  return html(loginPage(), 401);
};
