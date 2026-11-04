// AUTO-DASH AD-80: read a public dashboard link for recreate. https only, public addresses only (guard.mjs publicUrlGuard, checked on
// every redirect hop and pinned against DNS rebinding), at most 3 redirects, 2 MB, 10 s. An image comes back as base64; HTML comes back as
// its visible words (title, headings, labels, chart titles; scripts and styles dropped). A login wall (401 / 403, a redirect to a sign-in
// page, a password field) comes back as { login: true }: the user is asked for a screenshot instead.
import { publicUrlGuard, guardedFetch, pinnedFetch } from './guard.mjs';
import { HttpError } from './auth.mjs';

const MAX = 2 * 1024 * 1024, IMAGES = ['image/png', 'image/jpeg', 'image/webp'];
const LOGIN = /\b(log-?in|sign-?in|signin|auth|sso|oauth|account\/login)\b/i;

export function createLinkSnap({ fetchImpl = pinnedFetch, allowPrivate = false, lookup } = {}) {
  const send = guardedFetch(fetchImpl, publicUrlGuard({ allowPrivate, lookup, requireHttps: true, what: 'The link' }));
  return async function snap(raw) {
    let url = String(raw || '');
    for (let hop = 0; ; hop++) {
      const r = await send(url, { method: 'GET', headers: { accept: 'text/html,image/*;q=0.9', 'user-agent': 'Solvarium-recreate' }, signal: AbortSignal.timeout(10000) });
      if (r.status === 401 || r.status === 403) return { login: true };
      if (r.status >= 300 && r.status < 400) {
        const to = r.headers.get('location'); if (!to || hop >= 3) throw new HttpError(400, 'The link redirects too often.');
        url = new URL(to, url).href; if (LOGIN.test(new URL(url).pathname + new URL(url).search)) return { login: true };
        continue;
      }
      if (!r.ok) throw new HttpError(400, 'The link answered ' + r.status + '.');
      const type = String(r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!IMAGES.includes(type) && type !== 'text/html') throw new HttpError(415, 'A ' + (type || 'file') + ' link cannot be read; use a page, an image or a screenshot.');
      const parts = []; let size = 0;
      for await (const c of r.body) { size += c.length; if (size > MAX) throw new HttpError(413, 'The page is larger than 2 MB; use a screenshot.'); parts.push(c); }
      const buf = Buffer.concat(parts.map(c => Buffer.from(c)));
      if (type !== 'text/html') return { kind: 'image', type, data: buf.toString('base64') };
      const html = buf.toString('utf8');
      if (/<input[^>]+type\s*=\s*["']?password/i.test(html)) return { login: true };
      const text = html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().slice(0, 8000);
      return { kind: 'html', text };
    }
  };
}
