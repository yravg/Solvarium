// Login gate for the Netlify preview: pure functions (Web Crypto only, so the Netlify edge runtime and node 22 both run them).
// Nothing here knows the password: the site keeps AUTH_EMAIL, AUTH_PASS_HASH (pbkdf2$iterations$salt$hash, base64) and AUTH_SECRET
// (cookie signing key) as secret environment variables; hash-password.mjs makes the hash.
const enc = new TextEncoder();
const b64 = (buf) => { let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (buf) => b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => unb64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));

export const COOKIE = 'sm_session';
export const SESSION_SECONDS = 7 * 24 * 3600;
export const PBKDF2_ITERATIONS = 100000;

export function timingSafeEqual(a, b) {
  const x = typeof a === 'string' ? enc.encode(a) : a, y = typeof b === 'string' ? enc.encode(b) : b;
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] || 0) ^ (y[i] || 0);
  return d === 0;
}

async function pbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
}

export async function hashPassword(password, salt = crypto.getRandomValues(new Uint8Array(16)), iterations = PBKDF2_ITERATIONS) {
  return 'pbkdf2$' + iterations + '$' + b64(salt) + '$' + b64(await pbkdf2(password, salt, iterations));
}

export async function verifyPassword(password, stored) {
  const p = String(stored || '').split('$');
  if (p.length !== 4 || p[0] !== 'pbkdf2') return false;
  const iterations = Number(p[1]);
  if (!Number.isInteger(iterations) || iterations < 10000 || iterations > 1000000) return false;
  try { return timingSafeEqual(new Uint8Array(await pbkdf2(String(password), unb64(p[2]), iterations)), unb64(p[3])); } catch { return false; }
}

const hmacKey = (secret) => crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);

export async function makeSession(email, secret, now = Date.now(), seconds = SESSION_SECONDS) {
  const body = b64url(enc.encode(JSON.stringify({ e: email, exp: Math.floor(now / 1000) + seconds })));
  return body + '.' + b64url(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(body)));
}

// Returns the email of a valid, unexpired session cookie value, else null.
export async function readSession(value, secret, now = Date.now()) {
  if (!value || !secret) return null;
  const i = value.lastIndexOf('.');
  if (i < 1) return null;
  const body = value.slice(0, i), sig = value.slice(i + 1);
  try {
    const want = b64url(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(body)));
    if (!timingSafeEqual(sig, want)) return null;
    const { e, exp } = JSON.parse(new TextDecoder().decode(unb64url(body)));
    return typeof e === 'string' && Number.isFinite(exp) && exp * 1000 > now ? e : null;
  } catch { return null; }
}

export const cookieFrom = (header, name = COOKIE) => {
  for (const part of String(header || '').split(';')) { const [k, ...v] = part.trim().split('='); if (k === name) return v.join('='); }
  return '';
};
export const setCookie = (value, seconds = SESSION_SECONDS) => COOKIE + '=' + value + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + seconds;
export const clearCookie = () => COOKIE + '=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0';

// Email is case-insensitive; the password is checked even when the email is wrong so both paths take the same time.
export async function checkLogin(email, password, env) {
  const okPass = await verifyPassword(password, env.AUTH_PASS_HASH);
  const okMail = timingSafeEqual(String(email || '').trim().toLowerCase(), String(env.AUTH_EMAIL || '').trim().toLowerCase());
  return okPass && okMail && !!env.AUTH_SECRET;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function loginPage({ error = '', email = '' } = {}) {
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>SchedMate · Sign in</title><meta name="robots" content="noindex,nofollow"><style>' +
    ':root{color-scheme:dark light}*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0f1419;color:#e8ecf1;font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}' +
    'main{width:min(380px,92vw);padding:32px 28px;background:#171d25;border:1px solid #2a3340;border-radius:14px;box-shadow:0 20px 60px #0008}' +
    'h1{margin:0 0 4px;font-size:22px;letter-spacing:.2px}p{margin:0 0 22px;color:#93a1b3;font-size:13px}label{display:block;margin:14px 0 6px;font-size:12px;color:#93a1b3;text-transform:uppercase;letter-spacing:.6px}' +
    'input{width:100%;padding:11px 12px;border-radius:8px;border:1px solid #2f3a49;background:#0f1419;color:inherit;font:inherit}input:focus{outline:2px solid #6c8cff;border-color:#6c8cff}' +
    'button{margin-top:22px;width:100%;padding:12px;border:0;border-radius:8px;background:#5b7cfa;color:#fff;font:600 15px system-ui;cursor:pointer}button:hover{background:#6c8cff}' +
    '.err{margin-top:14px;padding:9px 12px;border-radius:8px;background:#3a1c1f;color:#ffb4b4;font-size:13px}</style></head><body><main>' +
    '<h1>SchedMate</h1><p>Preview build. Sign in to continue.</p>' +
    '<form method="post" action="/__login" autocomplete="on"><label for="e">Email</label><input id="e" name="email" type="email" required autocomplete="username" value="' + esc(email) + '" autofocus>' +
    '<label for="p">Password</label><input id="p" name="password" type="password" required autocomplete="current-password">' +
    '<button type="submit">Sign in</button>' + (error ? '<div class="err" role="alert">' + esc(error) + '</div>' : '') + '</form></main></body></html>';
}
