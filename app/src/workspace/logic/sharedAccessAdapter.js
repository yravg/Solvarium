import { adminClient, DEFAULT_ROUTES } from '@yravg/extensions/access/client'; // EXT-009: Solvarium's adapter for the shared People & Access and Feedback inbox parts of yravg-extensions (pinned in package.json; guide docs/adopt-access-and-feedback.md there). Everything app-specific lives here: the organisation on every admin call, the session from the accounts database, labels, projects, the clipboard, the feedback rows of the Rust/Node API mapped to the shared inbox. The shared code is used as is (no fork). Screens stay F204 (Feedback inbox) and F205 (People & Access).
import { STATUSES, summaryOf } from '@yravg/extensions/feedback/rules';
import { bestEffort } from '../../util/safe.js';
import { PROVIDER_PRESETS } from '../../agent/models.js';
import { toggleProvider, lastSeen } from './peopleAccess.js';

export const SOLV_ACCESS_LABELS = {
  admin: 'Admin (organisation owner): everything, every project, this screen',
  top: 'Top (editor or approver): every feature on the projects they own or were granted',
  member: 'Member (viewer): reads the ticked projects',
};
const ACCESS = { owner: 'admin', editor: 'top', approver: 'top', viewer: 'member' };

export function sessionFor(me, org) { // The shared status of a signed-in Solvarium account in one organisation ({enabled, local, role, user}).
  const user = me && me.user;
  if (!user) return { enabled: true, local: false, role: null, user: null };
  const role = me.admin ? 'admin' : (ACCESS[org && org.role] || 'member');
  return { enabled: true, local: false, role, user: { id: user.id, name: user.name || '', email: user.email, access: role } };
}

export function orgFetch(org, fetchImpl = (...a) => globalThis.fetch(...a)) { // fetch with ?org= on every /api/admin and /api/feedback call (the shared clients build the paths without it).
  return (url, opts) => {
    const u = String(url);
    if (org == null || !/^\/api\/(admin|feedback)(\/|\?|$)/.test(u) || /[?&]org=/.test(u)) return fetchImpl(u, opts);
    return fetchImpl(u + (u.includes('?') ? '&' : '?') + 'org=' + encodeURIComponent(org), opts);
  };
}

export function offlineCredentials(usersFn) { // Copy selected / Copy all without a credentials route (owner decision 13-Dec-2026: no admin copy of passcodes): names and e-mails only, so the shared text says "click New passcode" where a passcode would be.
  return async (ids) => {
    const d = await usersFn();
    const pick = Array.isArray(ids) && ids.length ? new Set(ids) : null;
    return { credentials: (d.users || []).filter(u => !pick || pick.has(u.id)).map(u => ({ id: u.id, name: u.name, emails: u.emails, access: u.access })) };
  };
}

export function idMapped(admin) { // The shared panel keeps the id it made for a new person (a slug of the e-mail) right after Add, but Solvarium's account ids are the server's: remember the answer's id and translate, so Save / New passcode / Remove on that form reach the right person.
  const ids = new Map();
  const real = (id) => ids.get(id) || id;
  return {
    ...admin,
    add: async (body) => { const d = await admin.add(body); if (d && d.id && body && body.id) ids.set(body.id, d.id); return d; },
    change: (id, body) => admin.change(real(id), body),
    reset: (id) => admin.reset(real(id)),
    remove: (id) => admin.remove(real(id)),
  };
}

export async function copyText(text) { // Clipboard that also works on plain HTTP (the desk over Tailscale): textarea + execCommand fallback.
  const done = globalThis.navigator && navigator.clipboard && globalThis.isSecureContext
    ? await navigator.clipboard.writeText(text).then(() => true, bestEffort('clipboard API refused; textarea fallback')) : false;
  if (done) return;
  const ta = document.createElement('textarea');
  ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); } finally { ta.remove(); }
}

export function noteMarkdown(r) { // One stored feedback row as the note Markdown the shared inbox shows and copies.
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

export function feedbackApiFor({ org, fetchImpl = (...a) => globalThis.fetch(...a) }) { // The shared inbox client over GET /api/feedback (rows) and PATCH /api/feedback/:id: items + counts, Markdown, patch.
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

const STORED = ['open', 'triaged', 'done', 'wontfix']; // The stored (and on-device) statuses in the order of the shared states they stand for (same mapping as the server).
export const apiStatus = (s) => STATUSES[STORED.indexOf(s)] || s;
export const storedStatus = (s) => STORED[STATUSES.indexOf(s)] || (STORED.includes(s) ? s : null);

export function localFeedbackApi({ read, write, now = () => new Date().toISOString() }) { // No server (local-first): the same inbox over the notes saved on this device. read() / write(list) are FeedbackButton's.
  const view = (r) => ({ ...r, status: apiStatus(r.status) });
  return {
    async list(status) {
      const rows = read().map(view);
      const counts = Object.fromEntries(STATUSES.map(st => [st, rows.filter(r => r.status === st).length]));
      const items = rows.filter(r => !status || r.status === status).map(r => ({
        id: r.id, status: r.status, summary: summaryOf(noteMarkdown(r)), screen: r.screen, author: r.author || 'This device',
        created: r.createdAt, items: Array.isArray(r.pins) ? r.pins.length : 0,
      }));
      return { items, counts };
    },
    async md(id) { const r = read().find(x => x.id === id); return r ? noteMarkdown(view(r)) : ''; },
    async patch(id, body) {
      const st = storedStatus(String(body && body.status));
      if (!st) throw new Error('status must be open, in_progress, fixed or wont_fix.');
      const at = now();
      write(read().map(r => (r.id === id ? { ...r, status: st, note: String(body.note || ''), commit: String(body.commit || ''), by: String(body.by || ''), updatedAt: at } : r)));
      return view(read().find(r => r.id === id) || {});
    },
    send: async () => { throw new Error('The Feedback button saves notes on this device.'); },
  };
}

const projectsOf = (d) => { const a = Array.isArray(d) ? d : Array.isArray(d && d.projects) ? d.projects : []; return a.filter(p => p && p.id != null).map(p => ({ id: String(p.id), label: String(p.name || p.label || p.id) })); };
const LOG_EVENTS = ['sign-in', 'sign-in-failed', 'invite', 'role', 'deactivate', 'reactivate', 'remove', 'grant', 'revoke', 'ai-access', 'password'];
const AI_ROLES = new Set(['owner', 'editor']);
const PROVIDERS = PROVIDER_PRESETS.filter(p => p.id !== 'rules').map(p => ({ id: p.id, label: p.name || p.id }));

export function peopleAiClient(f) {
  const req = async (path, opts) => {
    const r = await f(path, { credentials: 'same-origin', ...opts });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.detail || d.error || 'HTTP ' + r.status);
    return d;
  };
  return {
    list: () => req('/api/admin/people'),
    setAi: (uid, body) => req('/api/admin/people/' + encodeURIComponent(uid) + '/ai', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  };
}

export function accessLogClient(f, orgId) {
  const qs = (o) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(o)) if (v != null && v !== '') p.set(k, String(v));
    const s = p.toString();
    return s ? '?' + s : '';
  };
  return {
    async list({ event = '', page = 1, limit = 50 } = {}) {
      const r = await f('/api/admin/access-log' + qs({ event, page, limit }), { credentials: 'same-origin' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.detail || d.error || 'HTTP ' + r.status);
      return d;
    },
    exportUrl: (format = 'csv', event = '') => '/api/admin/access-log/export' + qs({ org: orgId, format, event }),
  };
}

function makeExtraTabs(React, aiApi, logApi) {
  if (!React) return [
    { id: 'ai', label: 'AI access', render: () => null },
    { id: 'csv', label: 'Access log (90d)', render: () => null },
  ];
  const h = React.createElement;
  function MemberAiTab() {
    const [people, setPeople] = React.useState([]);
    const [err, setErr] = React.useState('');
    const [msg, setMsg] = React.useState('');
    const [busy, setBusy] = React.useState('');
    const load = React.useCallback(() => {
      setErr('');
      aiApi.list().then(d => setPeople(d.people || []), e => setErr(String(e.message || e)));
    }, []);
    React.useEffect(() => { load(); }, [load]);
    const save = (p, next) => {
      setBusy(p.id); setErr(''); setMsg('');
      aiApi.setAi(p.id, next).then(u => {
        setPeople(list => list.map(x => (x.id === p.id ? u : x)));
        setMsg('Saved AI access for ' + (p.name || p.email) + '.');
      }, e => setErr(String(e.message || e))).finally(() => setBusy(''));
    };
    return h('div', { className: 'yx-list', 'data-testid': 'f205-ai-tab' },
      h('div', { className: 'yx-bar' },
        h('span', { className: 'yx-sub' }, 'Per-member AI chat and provider limits (empty selection = every org-allowed provider).'),
        h('span', { className: 'yx-sp' }),
        h('button', { type: 'button', className: 'yx-btn', 'data-testid': 'f205-ai-refresh', onClick: load }, 'Refresh')),
      err ? h('div', { className: 'yx-err', role: 'alert', 'data-testid': 'f205-ai-err' }, err) : null,
      msg ? h('div', { className: 'yx-msg', role: 'status', 'data-testid': 'f205-ai-msg' }, msg) : null,
      h('table', { className: 'yx-table', 'data-testid': 'f205-ai-table' },
        h('thead', null, h('tr', null, ['Person', 'Role', 'AI chat', 'Allowed providers'].map(c => h('th', { key: c }, c)))),
        h('tbody', null, people.map(p => {
          const canAi = AI_ROLES.has(p.role);
          const ai = p.ai || { chat: canAi, providers: [] };
          const allowedIds = PROVIDERS.map(x => x.id);
          return h('tr', { key: p.id, 'data-testid': 'f205-ai-row-' + p.id },
            h('td', null, h('b', null, p.name || p.email), h('div', { className: 'yx-sub' }, p.email)),
            h('td', null, p.role),
            h('td', null, canAi ? h('label', null, h('input', {
              type: 'checkbox', 'data-testid': 'f205-ai-chat-' + p.id, checked: !!ai.chat, disabled: busy === p.id,
              onChange: e => save(p, { chat: e.target.checked, providers: ai.providers || [] }),
            }), ' ', ai.chat ? 'On' : 'Off') : h('span', { className: 'yx-sub' }, 'Read-only role (off)')),
            h('td', null, canAi && ai.chat ? h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px' } },
              PROVIDERS.map(pr => h('label', { key: pr.id, style: { fontSize: '12px' } }, h('input', {
                type: 'checkbox', 'data-testid': 'f205-ai-prov-' + p.id + '-' + pr.id,
                checked: (ai.providers || []).includes(pr.id), disabled: busy === p.id,
                onChange: () => save(p, { chat: true, providers: toggleProvider(ai.providers || [], pr.id, allowedIds) }),
              }), ' ', pr.label))) : h('span', { className: 'yx-sub' }, canAi ? 'Turn on AI chat to pick providers' : '—')));
        }))));
  }
  function AccessLogCsvTab() {
    const [event, setEvent] = React.useState('');
    const [data, setData] = React.useState({ rows: [], total: 0, keepDays: 90 });
    const [err, setErr] = React.useState('');
    const load = React.useCallback(() => {
      setErr('');
      logApi.list({ event, limit: 100 }).then(d => setData(d), e => setErr(String(e.message || e)));
    }, [event]);
    React.useEffect(() => { load(); }, [load]);
    return h('div', { className: 'yx-list', 'data-testid': 'f205-csv-tab' },
      h('div', { className: 'yx-bar' },
        h('select', { className: 'yx-input', 'aria-label': 'Event filter', 'data-testid': 'f205-log-event', value: event, onChange: e => setEvent(e.target.value) },
          h('option', { value: '' }, 'All events'), LOG_EVENTS.map(ev => h('option', { key: ev, value: ev }, ev))),
        h('button', { type: 'button', className: 'yx-btn', 'data-testid': 'f205-log-reload', onClick: load }, 'Refresh'),
        h('span', { className: 'yx-sub' }, (data.keepDays || 90) + '-day retention · ' + (data.total || 0) + ' event(s)'),
        h('span', { className: 'yx-sp' }),
        h('a', { className: 'yx-btn primary', href: logApi.exportUrl('csv', event), download: 'solvarium-access-log.csv', 'data-testid': 'f205-log-csv' }, 'Export CSV'),
        h('a', { className: 'yx-btn', href: logApi.exportUrl('json', event), download: 'solvarium-access-log.json', 'data-testid': 'f205-log-json' }, 'Export JSON')),
      err ? h('div', { className: 'yx-err', role: 'alert', 'data-testid': 'f205-log-err' }, err) : null,
      (data.rows || []).length ? h('table', { className: 'yx-table', 'data-testid': 'f205-log-table' },
        h('thead', null, h('tr', null, ['When', 'Event', 'Actor', 'Target', 'Detail'].map(c => h('th', { key: c }, c)))),
        h('tbody', null, data.rows.map(r => h('tr', { key: r.id },
          h('td', null, lastSeen(r.at) || r.at), h('td', null, r.event), h('td', null, r.actor || '—'), h('td', null, r.email || '—'), h('td', null, r.detail || '')))))
        : h('p', { className: 'yx-sub' }, 'No matching access-log events in the last 90 days.'));
  }
  return [
    { id: 'ai', label: 'AI access', render: () => h(MemberAiTab) },
    { id: 'csv', label: 'Access log (90d)', render: () => h(AccessLogCsvTab) },
  ];
}

export function solvariumAdapter({ me, org, local = null, React = null, fetchImpl = (...a) => globalThis.fetch(...a), storage = globalThis.localStorage }) { // The adapter object the shared panels take. `local` = {read, write}: no server, the inbox of this device (owner).
  const session = local ? { enabled: false, local: true, role: 'owner', user: null } : sessionFor(me, org);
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
    adminApi: { ...idMapped(admin), credentials: offlineCredentials(admin.users) },
    feedbackApi: local ? localFeedbackApi(local) : feedbackApiFor({ org: orgId, fetchImpl }),
    copyText,
    storage: {
      get: k => { try { return storage.getItem(k); } catch { return null; } },
      set: (k, v) => { try { storage.setItem(k, v); } catch (e) { bestEffort('storage full or private mode')(e); } },
    },
    storageKeys: { sideWidth: 'solv.access.sideWidth', sideCollapsed: 'solv.access.sideCollapsed' },
    accessLabels: SOLV_ACCESS_LABELS,
    projects: async () => {
      if (orgId == null) return [];
      const r = await fetchImpl(`/api/orgs/${encodeURIComponent(orgId)}/records/project/index`, { credentials: 'same-origin' });
      return r.ok ? projectsOf((await r.json()).data) : [];
    },
    ai: null,
    peopleAiApi: local ? null : peopleAiClient(f),
    accessLogApi: local ? null : accessLogClient(f, orgId),
    extraTabs: local ? [] : makeExtraTabs(React, peopleAiClient(f), accessLogClient(f, orgId)),
    whoLabels: { local: 'This computer' },
    canTriage: st => !!st && (!st.enabled || st.role === 'admin' || st.role === 'owner'),
    feedback: {
      by: (session.user && session.user.email) || 'owner',
      apiBase: origin,
      emptyText: 'Nothing here. Use the Feedback button in the status bar to send a note.',
      prompt: { app: 'Solvarium', repo: 'github.com/yravg/yravgSolvarium', handoff: 'docs/handoff/feedback-inbox.md', cli: 'bash tools/feedback.sh' },
    },
  };
}
