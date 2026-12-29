export type FeedbackIntent = 'wrong' | 'missing' | 'unclear' | 'idea';
export type FeedbackStatus = 'open' | 'triaged' | 'done' | 'wontfix';

export interface FeedbackPin {
  selector: string;
  intent: FeedbackIntent;
  note: string;
  label: string;
  screen: string;
}

export interface FeedbackPayloadValue {
  text: string;
  screen: string;
  url: string;
  pins: FeedbackPin[];
  context: {
    viewport: { w: number; h: number };
    theme: 'dark' | 'light' | '';
    appVersion: string;
    lang: string;
  };
  orgId?: string;
}

export type BuildFeedbackPayloadResult =
  | { ok: true; value: FeedbackPayloadValue }
  | { ok: false; error: string };

export interface LocalFeedbackRow {
  id: string;
  orgId: string | null;
  author: string;
  email: string;
  text: string;
  screen: string;
  url: string;
  context: FeedbackPayloadValue['context'];
  pins: Array<FeedbackPin & { n: number }>;
  status: FeedbackStatus;
  createdAt: string;
  updatedAt: string;
}

export const INTENTS: readonly FeedbackIntent[] = ['wrong', 'missing', 'unclear', 'idea']; // F204 feedback capture (port of Clausarium F307), the pure part behind the Feedback button and the F204 inbox. Pure: no DOM globals, no fetch, no clock (callers pass ids and times).
export const STATUSES: readonly FeedbackStatus[] = ['open', 'triaged', 'done', 'wontfix'];
export const LIMITS = { text: 4000, pins: 5, selector: 300, note: 1000, label: 120, url: 500, local: 200 };
export const LOCAL_KEY = 'airl.ws.feedback.local.v1';

const SECRET = /token|secret|pass|key|session|auth|code|sig/i;
const SCREEN = /^F\d{1,4}$/;
const IDENT = /^[A-Za-z][\w-]*$/;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const attr = (el: any, k: string): string | null => (el && typeof el.getAttribute === 'function' ? el.getAttribute(k) : null);
const quote = (v: unknown): string => '"' + String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';

function anchorOf(el: any): string {
  const t = attr(el, 'data-testid');
  if (t) return '[data-testid=' + quote(t) + ']';
  return el && el.id && IDENT.test(el.id) ? '#' + el.id : '';
}
function segment(el: any): string {
  const tag = String(el.tagName || 'x').toLowerCase(), p = el.parentElement;
  const same = p && p.children ? Array.from(p.children).filter((c: any) => c.tagName === el.tagName) : [];
  return same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(el) + 1})` : tag;
}
export function buildSelector(el: any): string { // -> CSS selector of a picked element: [data-testid], else #id, else a tag path from the nearest ancestor with data-testid or id; nth-of-type among same-tag siblings; at most LIMITS.selector chars (nearest segments kept); el is any DOM-like node, so node tests use fakes
  const own = anchorOf(el);
  if (own) return own;
  const parts: string[] = [];
  let n = el, anchor = '';
  while (n && String(n.tagName || '').toLowerCase() !== 'body') {
    if (n !== el && (anchor = anchorOf(n))) break;
    parts.unshift(segment(n));
    n = n.parentElement;
  }
  const join = (ps: string[]): string => [anchor, ...ps].filter(Boolean).join(' > ');
  let out = join(parts);
  while (out.length > LIMITS.selector && parts.length > 1) { anchor = ''; parts.shift(); out = join(parts); }
  return out.slice(-LIMITS.selector);
}

export function screenOf(el: any): string { // -> 'F<n>' from the nearest data-help="F<n>", else the window frame data-testid="ws-win-F<n>", else ''
  for (let n = el; n; n = n.parentElement) {
    const h = attr(n, 'data-help');
    if (h && SCREEN.test(h)) return h;
    const w = /^ws-win-(F\d{1,4})\b/.exec(attr(n, 'data-testid') || '');
    if (w) return w[1];
  }
  return '';
}

export const labelOf = (el: any): string => String(attr(el, 'aria-label') || attr(el, 'title') || (el && el.textContent) || '').replace(/\s+/g, ' ').trim().slice(0, 60); // aria-label, title or text, spaces collapsed, at most 60 characters

const keepPairs = (part: string): string => part.split('&').filter(p => !SECRET.test(p.split('=')[0])).join('&');
export function cleanUrl(u: unknown): string { // url without secret-looking query or hash pairs (server/feedback.mjs does it again)
  const s = str(u);
  const h = s.indexOf('#'), base = h < 0 ? s : s.slice(0, h), hash = h < 0 ? '' : keepPairs(s.slice(h + 1));
  const q = base.indexOf('?'), path = q < 0 ? base : base.slice(0, q), query = q < 0 ? '' : keepPairs(base.slice(q + 1));
  return path + (query ? '?' + query : '') + (hash ? '#' + hash : '');
}
export const themeOf = (a: unknown): 'dark' | 'light' => (/dark/i.test(String(a || '')) ? 'dark' : 'light'); // 'dark' | 'light'

const dim = (v: unknown): number => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 100000 ? (v as number) : 0);
export function buildPayload({ text, pins = [], screen = '', url = '', viewport = {}, theme = '', appVersion = '', lang = '', orgId = null }: Record<string, any> = {}): BuildFeedbackPayloadResult { // -> { ok: true, value } | { ok: false, error }: error is text, pins, selector, note, label, intent, screen or url (i18n key ws.fb.err_<error>); limits are the server's (LIMITS)
  const t = str(text).trim();
  if (!t || t.length > LIMITS.text) return { ok: false, error: 'text' };
  if (screen && !SCREEN.test(screen)) return { ok: false, error: 'screen' };
  if (str(url).length > LIMITS.url) return { ok: false, error: 'url' };
  if (!Array.isArray(pins) || pins.length > LIMITS.pins) return { ok: false, error: 'pins' };
  const out: FeedbackPin[] = [];
  for (const p of pins) {
    const selector = str(p && p.selector).trim(), note = str(p && p.note).trim(), label = str(p && p.label).trim(), ps = str(p && p.screen);
    if (!selector || selector.length > LIMITS.selector) return { ok: false, error: 'selector' };
    if (note.length > LIMITS.note) return { ok: false, error: 'note' };
    if (label.length > LIMITS.label) return { ok: false, error: 'label' };
    if (!INTENTS.includes(p.intent)) return { ok: false, error: 'intent' };
    if (ps && !SCREEN.test(ps)) return { ok: false, error: 'screen' };
    out.push({ selector, intent: p.intent, note, label, screen: ps });
  }
  const value: FeedbackPayloadValue = {
    text: t, screen: str(screen), url: cleanUrl(url), pins: out,
    context: { viewport: { w: dim(viewport && viewport.w), h: dim(viewport && viewport.h) }, theme: theme === 'dark' || theme === 'light' ? theme : '', appVersion: str(appVersion).slice(0, 40), lang: str(lang).slice(0, 5) },
  };
  if (orgId != null && orgId !== '') value.orgId = String(orgId);
  return { ok: true, value };
}

export function toMarkdown(v: any): string { // the note as Markdown (Copy, and the local-only path)
  const c = v.context || {}, vp = c.viewport || {};
  const pins = (v.pins || []).map((p: any, i: number) => `${i + 1}. [${p.intent}] \`${p.selector}\`${p.label ? ` (${p.label})` : ''}${p.note ? ' - ' + p.note : ''}`);
  const meta = [v.url || '/', vp.w ? `${vp.w}x${vp.h}` : '', c.theme, c.appVersion].filter(Boolean).join(' · ');
  return [`## Feedback ${v.screen || ''}`.trim(), v.text, ...(pins.length ? [pins.join('\n')] : []), 'URL: ' + meta].join('\n\n');
}

export function addLocal(list: LocalFeedbackRow[] | null | undefined, v: FeedbackPayloadValue, { id, at }: { id: string; at: string }): LocalFeedbackRow[] { // addLocal / setLocalStatus / filterRows / toCsv: the local inbox (no server: the local owner reads it in F204), rows shaped like the server's
  const row: LocalFeedbackRow = { id, orgId: null, author: '', email: '', text: v.text, screen: v.screen, url: v.url, context: v.context,
    pins: v.pins.map((p, i) => ({ n: i + 1, ...p })), status: 'open', createdAt: at, updatedAt: at };
  return [row, ...(Array.isArray(list) ? list : [])].slice(0, LIMITS.local);
}
export function setLocalStatus(list: LocalFeedbackRow[], id: string, status: FeedbackStatus, at = ''): LocalFeedbackRow[] {
  if (!STATUSES.includes(status)) return list;
  return list.map(r => (r.id === id ? { ...r, status, updatedAt: at || r.updatedAt } : r));
}
export const filterRows = <T extends { status: string }>(rows: T[], status?: string): T[] => (status ? rows.filter(r => r.status === status) : rows);

export function csvCell(v: unknown): string {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
export function toCsv(rows: any[]): string { // the server's export columns and cell rules
  const pinsText = (ps: any[]): string => (ps || []).map((p: any) => `#${p.n} [${p.intent}] ${p.selector}${p.note ? ' - ' + p.note : ''}`).join(' | ');
  const lines = [['id', 'status', 'created_at', 'updated_at', 'org_id', 'author', 'email', 'screen', 'url', 'text', 'pins'].join(','),
    ...rows.map(r => [r.id, r.status, r.createdAt, r.updatedAt, r.orgId == null ? '' : r.orgId, r.author, r.email, r.screen, r.url, r.text, pinsText(r.pins)].map(csvCell).join(','))];
  return lines.join('\r\n') + '\r\n';
}
