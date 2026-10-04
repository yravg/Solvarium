// Delivery of an alert (ALR-017): in-app is always on; e-mail, Slack and Microsoft Teams are message builders plus a sender that the caller
// injects (the server's mailer, a webhook post), so no provider is wired here and the tests run with fakes. Webhook URLs must be https.
// SharePoint and Egnyte are connectors for files, not for alerts: not built.
import { fmtCost, fmtInt } from './metrics.js';

export const CHANNELS = ['in_app', 'email', 'slack', 'teams'];
const line = (a) => (a.doNothing ? 'Do nothing: ' + fmtCost(a.doNothing.cost) + ', ' + fmtInt(a.doNothing.days) + ' days (baseline ' + fmtCost(a.baseline.cost) + ', ' + fmtInt(a.baseline.days) + ' days).' : a.question || '');
export const summary = (a, project = '') => (project ? '[' + project + '] ' : '') + a.title + (a.status === 'needs_input' ? ' (needs input)' : '');

export const emailMessage = (a, to, project) => ({ to, subject: 'Schedule alert: ' + summary(a, project), text: [a.title, a.line || '', line(a)].filter(Boolean).join('\n') });
export const slackPayload = (a, project) => ({ text: '*' + summary(a, project) + '*\n' + [a.line, line(a)].filter(Boolean).join('\n') });
export const teamsPayload = (a, project) => ({ '@type': 'MessageCard', '@context': 'https://schema.org/extensions', summary: summary(a, project), title: summary(a, project), text: [a.line, line(a)].filter(Boolean).join('  \n') });
const httpsUrl = (u) => { try { return new URL(u).protocol === 'https:'; } catch { return false; } };

/** config { email: [addr], slack: url, teams: url } -> the channels that can be used, with the reason a channel is skipped */
export function deliveryPlan(cfg = {}) {
  const plan = [{ channel: 'in_app', ok: true }];
  const e = (cfg.email || []).filter(x => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
  plan.push(e.length ? { channel: 'email', ok: true, to: e } : { channel: 'email', ok: false, reason: 'no address' });
  for (const c of ['slack', 'teams']) plan.push(cfg[c] ? (httpsUrl(cfg[c]) ? { channel: c, ok: true, url: cfg[c] } : { channel: c, ok: false, reason: 'webhook must be https' }) : { channel: c, ok: false, reason: 'not set' });
  return plan;
}

/** send through the injected transports: { mailer: { send(m) }, post(url, body) }. A failing channel never stops the others. */
export async function deliver(a, cfg, { mailer, post, project = '' } = {}) {
  const out = [];
  for (const p of deliveryPlan(cfg)) {
    if (!p.ok) { out.push({ channel: p.channel, sent: false, reason: p.reason }); continue; }
    try {
      if (p.channel === 'email') { if (!mailer) throw new Error('no mailer'); for (const to of p.to) await mailer.send(emailMessage(a, to, project)); }
      else if (p.channel !== 'in_app') { if (!post) throw new Error('no sender'); await post(p.url, p.channel === 'slack' ? slackPayload(a, project) : teamsPayload(a, project)); }
      out.push({ channel: p.channel, sent: true });
    } catch (e) { out.push({ channel: p.channel, sent: false, reason: String((e && e.message) || e) }); }
  }
  return out;
}
