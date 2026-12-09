// Transactional mail (D2 magic links, invites). Same interface as memoryMailer: send({ to, subject, text }).
// The sender is chosen by environment; keys never go in the repo (documented in docs/ops/DEPLOY.md):
//   MAIL_PROVIDER = resend | postmark | console | (unset)   MAIL_API_KEY   MAIL_FROM
// Unset: a no-op that logs only recipient and subject, so a sign-in link never lands in the logs.
// console: prints the whole message, for development only.
import { callJson, fetchTransport, ProviderError } from './billing/common.mjs';

const PROVIDERS = {
  resend: { url: 'https://api.resend.com/emails', headers: (k) => ({ authorization: 'Bearer ' + k }),
    body: (m, from) => ({ from, to: [m.to], subject: m.subject, text: m.text }) },
  postmark: { url: 'https://api.postmarkapp.com/email', headers: (k) => ({ 'x-postmark-server-token': k }),
    body: (m, from) => ({ From: from, To: m.to, Subject: m.subject, TextBody: m.text }) },
};

export function mailerFromEnv(env = process.env, { transport, log = console.log } = {}) {
  const name = String(env.MAIL_PROVIDER || '').trim().toLowerCase();
  if (!name) return { name: 'none', async send(m) { log(`mail not configured (MAIL_PROVIDER unset): not sent to ${m.to}: ${m.subject}`); } };
  // console never logs the body (it carries sign-in codes and links); console-full does, for development and test servers only
  if (name === 'console') return { name, async send(m) { log(`mail to ${m.to}\n${m.subject}\n(body not logged: it can carry a sign-in code or link)`); } };
  if (name === 'console-full') return { name, async send(m) { log(`mail to ${m.to}\n${m.subject}\n${m.text}`); } };
  const p = PROVIDERS[name];
  if (!p) throw new Error('unknown MAIL_PROVIDER ' + name);
  if (!env.MAIL_API_KEY || !env.MAIL_FROM) throw new Error(`MAIL_PROVIDER=${name} needs MAIL_API_KEY and MAIL_FROM`);
  const t = transport || fetchTransport();
  return {
    name,
    async send(m) {
      try { await callJson(t, p.url, { headers: p.headers(env.MAIL_API_KEY), body: p.body(m, env.MAIL_FROM) }); }
      catch (e) { if (e instanceof ProviderError) console.error('mail:', e.message, JSON.stringify(e.body)); throw e; }
    },
  };
}
