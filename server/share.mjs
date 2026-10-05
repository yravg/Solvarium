// Share a report with notification (HCK-007): POST /api/orgs/:org/reports/share { title, summary, to: [emails] }.
// Recipients must be members of the organisation (a report never leaves it by this route). The mail carries the title, who shared it and a link to the
// app, never schedule data; the summary is cut to 600 characters of plain text. Every share writes an audit row (action 'export'), so the public
// API's /reports list shows it. Mail goes through the server's mailer (MAIL_PROVIDER); with none configured the answer says `delivered: false`,
// so the screen can tell the planner nothing was really sent.
import { HttpError } from './auth.mjs';

const MAX_TO = 20;
const plain = (v, n) => String(v == null ? '' : v).replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

export function createShare({ db, auth, audit, mailer, appUrl = 'http://localhost:33033' }) {
  const share = {
    audit,
    async send(user, orgId, body = {}) {
      const role = await auth.roleIn(user.id, orgId);
      if (!role) throw new HttpError(404, 'Not found.');
      if (role === 'viewer') throw new HttpError(403, 'Viewers cannot share reports.');
      const title = plain(body.title, 120), summary = plain(body.summary, 600);
      if (!title) throw new HttpError(400, 'Give the report a title.');
      const to = [...new Set((Array.isArray(body.to) ? body.to : []).map(e => String(e).trim().toLowerCase()).filter(Boolean))];
      if (!to.length || to.length > MAX_TO) throw new HttpError(400, 'Give 1 to ' + MAX_TO + ' recipients.');
      const members = await db.all('SELECT u.email AS email FROM members m JOIN users u ON u.id = m.user_id WHERE m.account_id = ?', Number(orgId));
      const ok = new Set(members.map(r => String(r.email).toLowerCase()));
      const outsiders = to.filter(e => !ok.has(e));
      if (outsiders.length) throw new HttpError(400, 'Only members of the organisation can receive a shared report: ' + outsiders.join(', '));
      const text = `${user.name || user.email} shared the report "${title}" with you in Solvarium.\n\n${summary ? summary + '\n\n' : ''}Open it in the app: ${appUrl}\n`;
      for (const e of to) await mailer.send({ to: e, subject: 'Report shared: ' + title, text });
      await share.audit.add(user, orgId, { action: 'export', subject: title, message: 'shared with ' + to.length + ' member(s)', result: 'ok', detail: { shared: true, to } });
      return { ok: true, sent: to.length, delivered: ['resend', 'postmark'].includes(mailer.name) };
    },
  };
  return share;
}

export const shareRoutes = (s) => [['POST', /^\/api\/orgs\/([\w-]+)\/reports\/share$/, ({ user, m, body }) => s.send(user, m[1], body), true]];
