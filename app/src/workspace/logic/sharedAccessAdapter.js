// EXT-009: Solvarium's adapter for the shared People & Access and Feedback inbox parts of yravg-extensions (pinned in
// package.json; guide docs/adopt-access-and-feedback.md there). Everything app-specific lives here: the organisation on every
// admin call, the session from the accounts database, labels, projects, the clipboard, the feedback rows of the Rust/Node API
// mapped to the shared inbox. The shared code is used as is (no fork). Screens stay F204 (Feedback inbox) and F205 (People & Access).
import { adminClient, DEFAULT_ROUTES } from '@yravg/extensions/access/client';
import { STATUSES, summaryOf } from '@yravg/extensions/feedback/rules';

export const SOLV_ACCESS_LABELS = {
  admin: 'Admin (organisation owner): everything, every project, this screen',
  top: 'Top (editor or approver): every feature on the projects they own or were granted',
  member: 'Member (viewer): reads the ticked projects',
};
const ACCESS = { owner: 'admin', editor: 'top', approver: 'top', viewer: 'member' };

/** The shared status of a signed-in Solvarium account in one organisation ({enabled, local, role, user}). */
export function sessionFor(me, org) {
  const user = me && me.user;
  if (!user) return { enabled: true, local: false, role: null, user: null };
  const role = ACCESS[org && org.role] || 'member';
  return { enabled: true, local: false, role, user: { id: user.id, name: user.name || '', email: user.email, access: role } };
}

/** fetch with ?org= on every /api/admin and /api/feedback call (the shared clients build the paths without it). */
export function orgFetch(org, fetchImpl = (...a) => globalThis.fetch(...a)) {
  return (url, opts) => {
    const u = String(url);
    if (org == null || !/^\/api\/(admin|feedback)(\/|\?|$)/.test(u) || /[?&]org=/.test(u)) return fetchImpl(u, opts);
    return fetchImpl(u + (u.includes('?') ? '&' : '?') + 'org=' + encodeURIComponent(org), opts);
  };
}

/** Copy selected / Copy all without a credentials route (owner decision 13-Dec-2026: no admin copy of passcodes): names and
 *  e-mails only, so the shared text says "click New passcode" where a passcode would be. */
export function offlineCredentials(usersFn) {
  return async (ids) => {
    const d = await usersFn();
    const pick = Array.isArray(ids) && ids.length ? new Set(ids) : null;
    return { credentials: (d.users || []).filter(u => !pick || pick.has(u.id)).map(u => ({ id: u.id, name: u.name, emails: u.emails, access: u.access })) };
  };
}

/** Clipboard that also works on plain HTTP (the desk over Tailscale): textarea + execCommand fallback. */
export async function copyText(text) {
  try {
    if (globalThis.navigator && navigator.clipboard && globalThis.isSecureContext) { await navigator.clipboard.writeText(text); return; }
  } catch { /* fall back */ }
  const ta = document.createElement('textarea');
  ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); } finally { ta.remove(); }
}

/** One stored feedback row as the note Markdown the shared inbox shows and copies. */
export function noteMarkdown(r) {
  const pins = Array.isArray(r.pins) ? r.pins : [];
  return [
    '# Solvarium feedback ' + r.id, '',
    '**Feedback:** ' + String(r.text || '').replace(/\r?\n/g, ' '), '',
    '- State: ' + r.status,
    r.screen ? '- Screen: ' + r.screen : '',
    r.url ? '- URL: ' + r.url : '',
    '- From: ' + (r.author || r.email || '?'),
    '- Sent: ' + String(r.createdAt || '').replace('T', ' ').slice(0, 16),
    r.note ? '- Note: ' + r.note : '',
    r.commit ? '- Commit: ' + r.commit : '',
    r.by ? '- By: ' + r.by : '',
    pins.length ? '\n## Pins\n' + pins.map(p => `${p.n}. [${p.intent}] ${p.selector}${p.label ? ' (' + p.label + ')' : ''}${p.note ? ': ' + p.note : ''}`).join('\n') : '',
  ].filter(l => l !== '').join('\n') + '\n';
}

/** The shared inbox client over GET /api/feedback (rows) and PATCH /api/feedback/:id: items + counts, Markdown, patch. */
export function feedbackApiFor({ org, fetchImpl = (...a) => globalThis.fetch(...a) }) {
  const f = orgFetch(org, fetchImpl);
  let rows = [];
  const req = async (path, opts) => {
    const r = await f(path, { credentials: 'same-origin', ...opts });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.detail || d.error || 'HTTP ' + r.status), { status: r.status });
    return d;
  };
  return {
    async list(status) {
      rows = (await req('/api/feedback?limit=200')).rows || [];
      const counts = Object.fromEntries(STATUSES.map(s => [s, rows.filter(r => r.status === s).length]));
      const items = rows.filter(r => !status || r.status === status).map(r => ({
        id: r.id, status: r.status, summary: summaryOf(noteMarkdown(r)), screen: r.screen, author: r.author || r.email,
        created: r.createdAt, items: Array.isArray(r.pins) ? r.pins.length : 0,
      }));
      return { items, counts };
    },
    async md(id) {
      const r = rows.find(x => x.id === id);
      return r ? noteMarkdown(r) : '';
    },
    async patch(id, body) {
      const r = await req('/api/feedback/' + encodeURIComponent(id), { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      rows = rows.map(x => (x.id === id ? r : x));
      return r;
    },
    send: body => req('/api/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  };
}

const projectsOf = (d) => { const a = Array.isArray(d) ? d : Array.isArray(d && d.projects) ? d.projects : []; return a.filter(p => p && p.id != null).map(p => ({ id: String(p.id), label: String(p.name || p.label || p.id) })); };

/** The adapter object the shared panels take. */
export function solvariumAdapter({ me, org, fetchImpl = (...a) => globalThis.fetch(...a), storage = globalThis.localStorage }) {
  const session = sessionFor(me, org);
  const orgId = org ? org.id : null;
  const f = orgFetch(orgId, fetchImpl);
  const admin = adminClient({ fetchImpl: f, routes: DEFAULT_ROUTES });
  const origin = globalThis.location ? globalThis.location.origin : '';
  return {
    appName: 'Solvarium',
    mark: 'S',
    url: origin + '/',
    session,
    fetchImpl: f,
    routes: DEFAULT_ROUTES,
    adminApi: { ...admin, credentials: offlineCredentials(admin.users) },
    feedbackApi: feedbackApiFor({ org: orgId, fetchImpl }),
    copyText,
    storage: {
      get: k => { try { return storage.getItem(k); } catch { return null; } },
      set: (k, v) => { try { storage.setItem(k, v); } catch { /* private mode */ } },
    },
    storageKeys: { sideWidth: 'solv.access.sideWidth', sideCollapsed: 'solv.access.sideCollapsed' },
    accessLabels: SOLV_ACCESS_LABELS,
    projects: async () => {
      if (orgId == null) return [];
      const r = await fetchImpl(`/api/orgs/${encodeURIComponent(orgId)}/records/project/index`, { credentials: 'same-origin' });
      return r.ok ? projectsOf((await r.json()).data) : [];
    },
    ai: null,
    extraTabs: [],
    whoLabels: { local: 'This computer' },
    canTriage: st => !!st && (st.role === 'admin' || st.role === 'owner'),
    feedback: {
      by: (session.user && session.user.email) || 'owner',
      apiBase: origin,
      emptyText: 'Nothing here. Use the Feedback button in the status bar to send a note.',
      prompt: { app: 'Solvarium', repo: 'github.com/yravg/yravgSolvarium', handoff: 'docs/handoff/feedback-inbox.md', cli: 'bash tools/feedback.sh' },
    },
  };
}
