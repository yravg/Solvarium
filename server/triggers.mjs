// Triggers (ENG-004): a routine starts three ways, by a button, by chat, or by a trigger. The trigger needs something that is awake when nobody has the
// app open; this module is the repo side of it. It stores trigger events and lets the organisation's app take them:
//   POST /api/triggers/cadence                 host (cron): header x-trigger-secret; one 'cadence' event per organisation per UTC hour
//   POST /api/triggers/:kind                   host: body { org, ref? } for 'schedule-update' or 'email' (the inbound mail webhook already fires 'email' by
//                                              itself, and every saved schedule version fires 'schedule-update' by itself, see index.mjs)
//   GET  /api/orgs/:org/triggers               a member: the events waiting (oldest first, 100)
//   POST /api/orgs/:org/triggers/take          an editor: { ids } marks them taken once the app has run the routines
// Routines run in the app (they use the planner's tools and approval tiers: logic/routines.js runRoutine), never on the server: a trigger only says
// "something happened", it carries no data and applies no change. SCHEDMATE_TRIGGER_SECRET unset means the host door is shut (503).
// What is NOT here: the host that calls it. Cron on the VPS or a hosted scheduler must be set up by the operator (docs/references/security-ops-handoff.md).
import { timingSafeEqual } from 'node:crypto';
import { HttpError } from './auth.mjs';

export const KINDS = ['cadence', 'schedule-update', 'email'];
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
const KEEP_DAYS = 14;

export function createTriggers({ db, auth, now = () => Date.now(), secret = '' }) {
  const iso = () => new Date(now()).toISOString();
  const member = async (user, org) => { const r = await auth.roleIn(user.id, org); if (!r) throw new HttpError(404, 'Not found.'); return r; };
  const t = {
    /** one event; the same (organisation, kind, ref) twice is stored once. -> id, or null when it was there already */
    async add(org, kind, ref) {
      if (!KINDS.includes(kind)) throw new HttpError(400, 'kind is one of ' + KINDS.join(', '));
      const r = await db.get('INSERT INTO trigger_events (account_id, kind, ref, at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id', Number(org), kind, String(ref).slice(0, 120), iso());
      return r ? Number(r.id) : null;
    },
    host(req) {
      if (!secret) throw new HttpError(503, 'Triggers are not configured.');
      if (!same(req.headers['x-trigger-secret'] || '', secret)) throw new HttpError(401, 'Bad trigger secret.');
    },
    /** the cron call: one cadence event for every organisation for this UTC hour; old taken events are pruned */
    async cadence() {
      const hour = iso().slice(0, 13);
      let added = 0;
      for (const a of await db.all('SELECT id FROM accounts')) if (await t.add(a.id, 'cadence', hour)) added++;
      await db.run('DELETE FROM trigger_events WHERE taken_at IS NOT NULL AND taken_at < ?', new Date(now() - KEEP_DAYS * 86400000).toISOString());
      return { ok: true, hour, added };
    },
    async fire(kind, body = {}) {
      if (!KINDS.includes(kind)) throw new HttpError(404, 'Not found.');
      if (kind === 'cadence') return t.cadence();
      const org = Number(body.org);
      if (!org || !(await db.get('SELECT id FROM accounts WHERE id = ?', org))) throw new HttpError(404, 'No such workspace.');
      const id = await t.add(org, kind, body.ref || iso());
      return { ok: true, id, duplicate: id == null };
    },
    async waiting(user, org) {
      await member(user, org);
      const rows = await db.all('SELECT id, kind, ref, at FROM trigger_events WHERE account_id = ? AND taken_at IS NULL ORDER BY id LIMIT 100', Number(org));
      return { events: rows.map(r => ({ id: Number(r.id), kind: r.kind, ref: r.ref, at: r.at })) };
    },
    async take(user, org, ids, audit) {
      if ((await member(user, org)) === 'viewer') throw new HttpError(403, 'Viewers cannot take trigger events.');
      const list = (Array.isArray(ids) ? ids : []).map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 100);
      let taken = 0;
      for (const id of list) taken += (await db.run('UPDATE trigger_events SET taken_at = ? WHERE id = ? AND account_id = ? AND taken_at IS NULL', iso(), id, Number(org))).changes || 0;
      if (audit && taken) await audit.add(user, org, { action: 'other', subject: 'trigger events', message: taken + ' trigger event(s) taken by the app to run routines', result: 'ok' });
      return { ok: true, taken };
    },
  };
  return t;
}

export function triggerRoutes(t, { audit } = {}) {
  return [
    ['POST', /^\/api\/triggers\/([\w-]+)$/, ({ req, body, m }) => { t.host(req); return t.fire(m[1], body); }],
    ['GET', /^\/api\/orgs\/([\w-]+)\/triggers$/, ({ user, m }) => t.waiting(user, m[1]), true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/triggers\/take$/, ({ user, m, body }) => t.take(user, m[1], body.ids, audit), true],
  ];
}
