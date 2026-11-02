// F182 -> Milestone hand-off (roadmap docs/roadmap/gridcraft-link.md steps 6 + 7, design docs/plans/gridcraft-shared-signin.md).
// The button exists only when the server says tickets are available (GET /api/auth/ticket/available). A press opens the Milestone window
// at once (a pop-up opened after a fetch is blocked), asks the server for a one-time ticket that names the organisation, the project and the
// workbook (name, SHA-256, size), points the window at the ticket url, and posts the workbook bytes to that window when, and only when, it
// answers `milestone:ready` with the ticket id from its own origin. The bytes never go through the server. Pure but for the injected
// request / open / listen, so test:gridcraft runs it without a browser.
import { bestEffort } from '../../util/safe.js';

const isOrigin = (s) => { try { return typeof s === 'string' && /^https?:$/.test(new URL(s).protocol) && new URL(s).origin === s; } catch { return false; } };

/** request(method, path) -> { available, audience }; any failure (no route, signed out, offline, junk) is "not available". */
export async function probe(request) {
  const none = { available: false, audience: '' };
  try {
    const r = await request('GET', '/api/auth/ticket/available');
    // shortcut: the first audience only, no picker; add one when a second Milestone address is ever configured
    const audience = r && r.status === 200 && r.body && r.body.available === true && Array.isArray(r.body.audiences) ? r.body.audiences.find(isOrigin) : '';
    return audience ? { available: true, audience } : none;
  } catch { return none; }
}

export const canOffer = ({ available, org, project, hasBook }) => !!(available && org != null && project != null && hasBook);

/** { name, sha256, size } of a workbook, the part the signed ticket binds */
export async function bookMeta(name, bytes) {
  const d = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes));
  return { name, sha256: Array.from(d, b => b.toString(16).padStart(2, '0')).join(''), size: bytes.length };
}

const b64urlText = (b64url) => new TextDecoder().decode(Uint8Array.from(atob(b64url.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));

/** the ticket id from a ticket's payload (the signature is checked by the server, not here), or '' */
export function jtiOf(ticket) {
  try {
    const j = JSON.parse(b64urlText(String(ticket).split('.')[1] || ''));
    return j && typeof j.jti === 'string' ? j.jti : '';
  } catch { return ''; }
}

/** the event is `milestone:ready` for our ticket, from the window we opened, on the audience origin */
export const readyFrom = (event, win, audience, jti) => !!(event && win && event.source === win && event.origin === audience
  && event.data && event.data.type === 'milestone:ready' && jti && event.data.jti === jti);

export const workbookMessage = (jti, name, bytes) => ({ type: 'solvarium:workbook', jti, name, bytes });

/** Whole flow. Resolves { ok: true } or { ok: false, code: 'popup' | 'refused' | 'failed' | 'timeout', error } and never throws. */
export async function handoff({ request, org, project, audience, book, open, listen, timeoutMs = 60000 }) {
  const win = open();
  if (!win) return { ok: false, code: 'popup', error: '' };
  const close = () => { try { win.close(); } catch (e) { bestEffort('window already closed')(e); } };
  let r;
  try { r = await request('POST', '/api/auth/ticket', { org, project, audience, workbook: await bookMeta(book.name, book.bytes) }); } catch (e) { close(); return { ok: false, code: 'failed', error: String((e && e.message) || e) }; }
  const jti = r && r.status === 200 && r.body ? jtiOf(r.body.ticket) : '';
  if (!jti || typeof r.body.url !== 'string' || !r.body.url.startsWith(audience + '/#/')) { close(); return { ok: false, code: 'refused', error: (r && r.body && r.body.error) || '' }; }
  return new Promise(resolve => {
    let stop = () => {}, timer = null;
    const done = (v) => { stop(); clearTimeout(timer); resolve(v); };
    stop = listen((ev) => {
      if (!readyFrom(ev, win, audience, jti)) return;
      const copy = book.bytes.slice();
      win.postMessage(workbookMessage(jti, book.name, copy), audience, [copy.buffer]);
      done({ ok: true });
    });
    timer = setTimeout(() => done({ ok: false, code: 'timeout', error: '' }), timeoutMs);
    win.location.href = r.body.url;
  });
}
