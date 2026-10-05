// Inbound alert e-mail (INT-002, ALR-010). A mail provider's inbound webhook posts the parsed mail to POST /api/alerts/inbound with the
// shared secret; a mail to (or cc to) alert+<org id>@<domain> is cleaned by emailToAlertDraft (SEC-008) and kept in alert_inbox. A member's
// app reads the inbox, turns each mail into an alert on the schedule it names, and marks it taken. No provider is wired here: the webhook
// takes the same JSON from any of them, and SCHEDMATE_INBOUND_SECRET unset means the door is shut (503).
import { timingSafeEqual } from 'node:crypto';
import { HttpError } from './auth.mjs';
import { emailToAlertDraft } from './inboundAlert.mjs';

const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
const addrs = (v) => (Array.isArray(v) ? v : String(v || '').split(',')).map(s => { const m = /<([^>]+)>/.exec(s); return String(m ? m[1] : s).trim().toLowerCase(); }).filter(Boolean);

/** the org id a recipient list addresses: alert+<id>@<domain> in to or cc; null when none does */
export function orgOfRecipients(to, cc, domain) {
  for (const a of [...addrs(to), ...addrs(cc)]) {
    const m = /^alert\+(\d{1,12})@(.+)$/.exec(a);
    if (m && (!domain || m[2] === String(domain).toLowerCase())) return Number(m[1]);
  }
  return null;
}

export function createInbound({ db, auth, now = () => Date.now(), secret = process.env.SCHEDMATE_INBOUND_SECRET || '', domain = process.env.SCHEDMATE_INBOUND_DOMAIN || '', onMail = null }) {
  const iso = () => new Date(now()).toISOString();
  const member = async (user, org) => { if (!(await auth.roleIn(user.id, org))) throw new HttpError(404, 'Not found.'); };
  return {
    address: (org) => (domain ? `alert+${Number(org)}@${domain}` : null),
    async receive(req, mail = {}) {
      if (!secret) throw new HttpError(503, 'Inbound alert mail is not configured.');
      if (!same(req.headers['x-inbound-secret'] || '', secret)) throw new HttpError(401, 'Bad inbound secret.');
      const org = orgOfRecipients(mail.to, mail.cc, domain);
      if (!org || !(await db.get('SELECT id FROM accounts WHERE id = ?', org))) throw new HttpError(404, 'No workspace at this address.');
      const d = emailToAlertDraft(mail, { activities: [] });
      if (!d.text && !d.subject) throw new HttpError(400, 'The mail is empty.');
      const row = await db.get('INSERT INTO alert_inbox (account_id, from_addr, subject, body, suspected, received_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id', org, d.from, d.subject, d.text, d.injectionSuspected ? 1 : 0, iso());
      if (onMail) await onMail(org, Number(row.id)); // ENG-004: a mail in is a trigger event for the organisation's routines
      return { ok: true, id: Number(row.id) };
    },
    async inbox(user, org) {
      await member(user, org);
      const rows = await db.all('SELECT id, from_addr, subject, body, suspected, received_at FROM alert_inbox WHERE account_id = ? AND taken_at IS NULL ORDER BY id LIMIT 100', Number(org));
      return { address: this.address(org), mails: rows.map(r => ({ id: Number(r.id), from: r.from_addr, subject: r.subject, text: r.body, suspected: !!r.suspected, receivedAt: r.received_at })) };
    },
    async take(user, org, ids) {
      await member(user, org);
      if (['viewer', 'approver'].includes(await auth.roleIn(user.id, org))) throw new HttpError(403, 'Viewers cannot take alert mail.');
      const list = (Array.isArray(ids) ? ids : []).map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 100);
      for (const id of list) await db.run('UPDATE alert_inbox SET taken_at = ? WHERE id = ? AND account_id = ? AND taken_at IS NULL', iso(), id, Number(org));
      return { ok: true, taken: list.length };
    },
  };
}

export function inboundRoutes(i) {
  return [
    ['POST', /^\/api\/alerts\/inbound$/, ({ req, body }) => i.receive(req, body)],
    ['GET', /^\/api\/orgs\/([\w-]+)\/alerts\/inbox$/, ({ user, m }) => i.inbox(user, m[1]), true],
    ['POST', /^\/api\/orgs\/([\w-]+)\/alerts\/inbox\/take$/, ({ user, m, body }) => i.take(user, m[1], body.ids), true],
  ];
}
