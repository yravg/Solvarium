// Public API (INT-003): read-only REST for schedules, alerts, accepted change sets and exported reports, plus webhooks.
//   GET /api/v1/orgs/:org/schedules               the projects of the organisation and their versions
//   GET /api/v1/orgs/:org/schedules/:id           one version: activities (with their logic), resources, start date
//   GET /api/v1/orgs/:org/schedules/:id/alerts    the alerts of that version (project.ext.F76)
//   GET /api/v1/orgs/:org/change-sets             accepted change sets (audit rows with action 'accept')
//   GET /api/v1/orgs/:org/reports                 exported reports (audit rows with action 'export')
//   GET / POST /api/orgs/:org/webhooks, DELETE /api/orgs/:org/webhooks/:id     owner only, session only
// The /api/v1 routes take a session or a personal API token (scripts.mjs) of any role; a caller outside the organisation gets 404.
// Nothing under /api/v1 writes. A webhook is an https:// URL on a public host; each delivery is one signed POST
// (x-schedmate-signature: sha256=<HMAC of the body with the webhook's secret>), redirects are not followed, and a host that
// resolves to a private or loopback address gets nothing (no requests into the server's own network).
// Events: schedule.saved, alert.raised (a version saved with alerts it did not have), change_set.accepted, report.exported.
import { createHmac, randomBytes } from 'node:crypto';
import { BlockList, isIP } from 'node:net';
import { lookup as dnsLookup } from 'node:dns/promises';
import { HttpError } from './auth.mjs';
import { principalOf } from './scripts.mjs';
import { projectAccess } from './records.mjs';
import { out as auditRow } from './audit.mjs';

export const EVENTS = ['schedule.saved', 'alert.raised', 'change_set.accepted', 'report.exported'];
const AUDIT_EVENT = { accept: 'change_set.accepted', export: 'report.exported' };
const MAX_HOOKS = 10, MAX_URL = 500, TIMEOUT_MS = 5000;

const PRIVATE = new BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 3]]) PRIVATE.addSubnet(a, p, 'ipv4');
for (const [a, p] of [['::', 127], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) PRIVATE.addSubnet(a, p, 'ipv6');
// an IPv4-mapped IPv6 address (::ffff:a.b.c.d) is checked against the IPv4 rules by BlockList itself
const isPrivate = (ip) => !isIP(ip) || PRIVATE.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4');
const hostOf = (url) => new URL(url).hostname.replace(/^\[|\]$/g, '');
const hookUrl = (s) => {
  let u = null; try { u = new URL(String(s)); } catch { /* refused below */ }
  const host = u ? hostOf(u.href) : '';
  if (!u || u.protocol !== 'https:' || u.username || u.password || u.href.length > MAX_URL || /^localhost$|\.(localhost|local|internal)$/i.test(host) || (isIP(host) && isPrivate(host))) {
    throw new HttpError(400, 'A webhook URL must be https://, on a public host, without a user name or password.');
  }
  return u.href;
};
const parse = (d) => { try { while (typeof d === 'string') d = JSON.parse(d); } catch { return null; } return d && typeof d === 'object' ? d : null; };
// a version record = { schema, project, startDate }, the project stored as JSON text
const projectIn = (data) => { const p = parse(data); return p && parse(p.project); };
const alertsOf = (project) => { const a = (((project || {}).ext || {}).F76 || {}).alerts; return Array.isArray(a) ? a : []; };
const alertOut = (a) => ({ id: a.id, title: a.title, text: a.text, status: a.status, source: a.source, from: a.from, createdAt: a.createdAt, line: a.line });

// FEAT-11: a delivery that failed (no answer) or got 429 / 5xx is tried again after RETRY_MS[i]; 'refused' (private host) and 2xx-4xx answers are final.
export const RETRY_MS = [2000, 10000, 60000];
export function createPublicApi({ db, auth, admins = [], now = () => Date.now(), fetchImpl = globalThis.fetch, lookup = (host) => dnsLookup(host, { all: true }), retryMs = RETRY_MS, sleep = (ms) => new Promise(r => setTimeout(r, ms)) }) {
  const iso = () => new Date(now()).toISOString();
  const principal = principalOf(db, auth), { scope } = projectAccess(admins);
  // -> { org, sc }: sc = the projects this member may open (T-10-02)
  const reader = async (req, org) => {
    const { user } = await principal(req, org);
    const role = await auth.roleIn(user.id, org);
    if (!role) throw new HttpError(404, 'Not found.');
    return { org: Number(org), sc: await scope(db, user, org, role) };
  };
  const owner = async (user, org) => {
    const role = await auth.roleIn(user.id, org);
    if (!role) throw new HttpError(404, 'Not found.');
    if (role !== 'owner') throw new HttpError(403, 'Only an owner can change the webhooks.');
    return Number(org);
  };
  const record = (org, kind, id) => db.get('SELECT * FROM records WHERE account_id = ? AND kind = ? AND id = ?', org, kind, String(id));
  const projects = async (org) => { const r = await record(org, 'project', 'index'); return (((r && parse(r.data)) || {}).projects || []).filter(p => p && p.kind !== 'catalog' && Array.isArray(p.cutoffs)); };
  const projectOf = async (org, vid) => { const p = (await projects(org)).find(x => x.cutoffs.some(c => String(c.id) === String(vid))); return p ? { id: p.id, code: p.code, name: p.name } : null; };
  const version = async ({ org, sc }, id) => {
    const r = await record(org, 'version', id), project = r && projectIn(r.data);
    if (!project || !sc.canCut(id)) throw new HttpError(404, 'Not found.');
    return { r, project, startDate: parse(r.data).startDate || null };
  };
  const audited = async (req, org, action) => {
    const u = new URL(req.url, 'http://x').searchParams, n = Math.min(Math.max(parseInt(u.get('limit'), 10) || 200, 1), 1000);
    return (await db.all('SELECT * FROM audit_log WHERE account_id = ? AND action = ? AND id > ? ORDER BY id DESC LIMIT ?', org, action, Number(u.get('since')) || 0, n)).reverse().map(auditRow);
  };

  const pending = new Set();
  const deliver = async (h, event, data) => {
    const body = JSON.stringify({ event, org: Number(h.account_id), at: iso(), data });
    let status = 'failed';
    for (let attempt = 0; ; attempt++) {
      status = 'failed';
      try {
        const host = hostOf(h.url), addrs = isIP(host) ? [{ address: host }] : await lookup(host);
        // ponytail: the host is resolved here and again by fetch (a DNS rebinding window); pin the checked address with a custom agent if that matters
        if (!addrs.length || addrs.some(a => isPrivate(a.address))) status = 'refused';
        else {
          status = String((await fetchImpl(h.url, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS), body,
            headers: { 'content-type': 'application/json', 'x-schedmate-event': event, 'x-schedmate-signature': 'sha256=' + createHmac('sha256', h.secret).update(body).digest('hex') } })).status);
        }
      } catch { /* status stays 'failed' */ }
      if (!(status === 'failed' || status === '429' || /^5\d\d$/.test(status)) || attempt >= retryMs.length) break;
      await sleep(retryMs[attempt]);
    }
    // ponytail: retries live in memory (a restart drops a pending one); add a delivery table when a receiver needs at-least-once across restarts.
    await db.run('UPDATE webhooks SET last_status = ?, last_at = ? WHERE id = ?', status, iso(), h.id);
  };
  const emit = (hooks, event, data) => {
    for (const h of hooks.filter(x => x.events.split(',').includes(event))) {
      const p = deliver(h, event, data).catch((e) => console.error(e)).finally(() => pending.delete(p));
      pending.add(p);
    }
  };
  const hookOut = (h) => ({ id: Number(h.id), url: h.url, events: h.events.split(','), createdAt: h.created_at, lastStatus: h.last_status, lastAt: h.last_at });

  return {
    /** Resolves when every delivery started so far has ended (tests, shutdown). */
    idle: async () => { while (pending.size) await Promise.all(pending); },
    /** Runs a request and delivers the events it caused. A delivery never changes or fails the answer. */
    async around({ method, path, body }, run) {
      const ver = method === 'PUT' && /^\/api\/orgs\/(\d+)\/records\/version\/([\w.:-]+)$/.exec(path);
      const aud = method === 'POST' && /^\/api\/orgs\/(\d+)\/audit$/.exec(path);
      if (!ver && !aud) return run();
      const org = Number((ver || aud)[1]), hooks = await db.all('SELECT * FROM webhooks WHERE account_id = ? ORDER BY id', org);
      if (!hooks.length) return run();
      const had = ver ? new Set(alertsOf(projectIn(((await record(org, 'version', ver[2])) || {}).data)).map(a => String(a.id))) : null;
      const last = aud ? Number((await db.get('SELECT MAX(id) AS n FROM audit_log WHERE account_id = ?', org)).n) || 0 : 0;
      const out = await run();
      try {
        if (ver) {
          emit(hooks, 'schedule.saved', { id: ver[2], project: ((await projectOf(org, ver[2])) || {}).code || null });
          const fresh = alertsOf(projectIn(body && body.data)).filter(a => !had.has(String(a.id)));
          if (fresh.length) emit(hooks, 'alert.raised', { schedule: ver[2], alerts: fresh.map(alertOut) });
        } else { // the rows this request stored (a row sent again with the same ref is not stored, so not delivered twice)
          for (const r of await db.all("SELECT * FROM audit_log WHERE account_id = ? AND id > ? AND action IN ('accept', 'export') ORDER BY id", org, last)) emit(hooks, AUDIT_EVENT[r.action], auditRow(r));
        }
      } catch (e) { console.error(e); }
      return out;
    },
    routes: [
      ['GET', /^\/api\/v1\/orgs\/([\w-]+)\/schedules$/, async ({ req, m }) => {
        const { org, sc } = await reader(req, m[1]);
        return { schedules: (await projects(org)).filter(sc.can).map(p => ({ id: p.id, code: p.code, name: p.name, archived: !!p.archived_at,
          versions: p.cutoffs.map(c => ({ id: c.id, label: c.label, date: c.cutoff_date, activities: c.activity_count })) })) };
      }],
      ['GET', /^\/api\/v1\/orgs\/([\w-]+)\/schedules\/([\w.:-]+)$/, async ({ req, m }) => {
        const rd = await reader(req, m[1]), org = rd.org, { r, project, startDate } = await version(rd, m[2]);
        return { id: r.id, updatedAt: r.updated_at, project: await projectOf(org, m[2]), name: project.name, startDate, activities: project.activities || [], resources: project.resources || [] };
      }],
      ['GET', /^\/api\/v1\/orgs\/([\w-]+)\/schedules\/([\w.:-]+)\/alerts$/, async ({ req, m }) => ({ alerts: alertsOf((await version(await reader(req, m[1]), m[2])).project).map(alertOut) })],
      ['GET', /^\/api\/v1\/orgs\/([\w-]+)\/change-sets$/, async ({ req, m }) => ({ changeSets: await audited(req, (await reader(req, m[1])).org, 'accept') })],
      ['GET', /^\/api\/v1\/orgs\/([\w-]+)\/reports$/, async ({ req, m }) => ({ reports: await audited(req, (await reader(req, m[1])).org, 'export') })],
      ['GET', /^\/api\/orgs\/([\w-]+)\/webhooks$/, async ({ user, m }) => ({ events: EVENTS, webhooks: (await db.all('SELECT * FROM webhooks WHERE account_id = ? ORDER BY id', await owner(user, m[1]))).map(hookOut) }), true],
      ['POST', /^\/api\/orgs\/([\w-]+)\/webhooks$/, async ({ user, m, body }) => {
        const org = await owner(user, m[1]), url = hookUrl(body && body.url), events = body && body.events != null ? body.events : EVENTS;
        if (!Array.isArray(events) || !events.length || events.some(e => !EVENTS.includes(e))) throw new HttpError(400, 'Events must be one or more of: ' + EVENTS.join(', ') + '.');
        if (Number((await db.get('SELECT COUNT(*) AS n FROM webhooks WHERE account_id = ?', org)).n) >= MAX_HOOKS) throw new HttpError(400, 'At most ' + MAX_HOOKS + ' webhooks per organisation.');
        const secret = 'whsec_' + randomBytes(24).toString('hex');
        const { id } = await db.get('INSERT INTO webhooks (account_id, url, events, secret, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id', org, url, [...new Set(events)].join(','), secret, user.id, iso());
        return { id: Number(id), url, secret, note: 'The signing secret is shown once.' };
      }, true],
      ['DELETE', /^\/api\/orgs\/([\w-]+)\/webhooks\/(\d+)$/, async ({ user, m }) => {
        const r = await db.run('DELETE FROM webhooks WHERE id = ? AND account_id = ?', Number(m[2]), await owner(user, m[1]));
        if (!r.changes) throw new HttpError(404, 'Not found.');
        return { deleted: true };
      }, true],
    ],
  };
}
