// Delivery of an alert (ALR-017): in-app is always on; e-mail, Slack and Microsoft Teams are message builders plus a sender that the caller
// injects (the server's mailer, a webhook post), so no provider is wired here and the tests run with fakes. Webhook URLs must be https.
// SharePoint and Egnyte are connectors for files, not for alerts: not built.
// FEAT-11: Discord (an embed) next to Slack and Teams; a Discord webhook must be on discord.com / discordapp.com. Webhook posts retry on a thrown
// error, HTTP 429 or 5xx (postWithRetry). The URLs are configuration of the user (webhookConfig, browser storage), never part of a project or the repo.
import { fmtCost, fmtInt } from './metrics.js';

export const CHANNELS = ['in_app', 'email', 'slack', 'teams', 'discord'];
export const WEBHOOK_CHANNELS = ['slack', 'teams', 'discord'];
const line = (a) => (a.doNothing ? 'Do nothing: ' + fmtCost(a.doNothing.cost) + ', ' + fmtInt(a.doNothing.days) + ' days (baseline ' + fmtCost(a.baseline.cost) + ', ' + fmtInt(a.baseline.days) + ' days).' : a.question || '');
export const summary = (a, project = '') => (project ? '[' + project + '] ' : '') + a.title + (a.status === 'needs_input' ? ' (needs input)' : '');

export const emailMessage = (a, to, project) => ({ to, subject: 'Schedule alert: ' + summary(a, project), text: [a.title, a.line || '', line(a)].filter(Boolean).join('\n') });
export const slackPayload = (a, project) => ({ text: '*' + summary(a, project) + '*\n' + [a.line, line(a)].filter(Boolean).join('\n') });
export const teamsPayload = (a, project) => ({ '@type': 'MessageCard', '@context': 'https://schema.org/extensions', summary: summary(a, project), title: summary(a, project), text: [a.line, line(a)].filter(Boolean).join('  \n') });
/** Discord embed: title, the two delta lines as text, a link to the read-only page when one is given; colour = red (open) / amber (needs input) */
export const discordPayload = (a, project, link = '') => ({ username: 'SchedMate', embeds: [{ title: summary(a, project).slice(0, 256), description: [a.line, line(a)].filter(Boolean).join('\n').slice(0, 4000) || undefined,
  color: a.status === 'needs_input' ? 0xD9A21B : 0xB4451F, ...(link ? { url: link } : {}) }] });
const httpsUrl = (u) => { try { return new URL(u).protocol === 'https:'; } catch { return false; } };
const DISCORD_HOSTS = /^(discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)$/i;
const webhookIssue = (c, u) => { if (!httpsUrl(u)) return 'webhook must be https'; if (c === 'discord') { const x = new URL(u); if (!DISCORD_HOSTS.test(x.hostname) || !/^\/api\/webhooks\//.test(x.pathname)) return 'not a Discord webhook URL'; } return ''; };
const PAYLOAD = { slack: (a, p) => slackPayload(a, p), teams: (a, p) => teamsPayload(a, p), discord: (a, p, link) => discordPayload(a, p, link) };

/** post(url, body) with retries: a thrown error, or a response with status 429 / 5xx, is tried again after backoff[i] ms. -> the last response. */
export async function postWithRetry(post, url, body, { backoff = [1000, 4000], sleep = (ms) => new Promise(r => setTimeout(r, ms)) } = {}) {
  for (let i = 0; ; i++) {
    let res, err = null;
    try { res = await post(url, body); } catch (e) { err = e; }
    const st = res && typeof res.status === 'number' ? res.status : 0, again = err || st === 429 || st >= 500;
    if (!again) return res;
    if (i >= backoff.length) { if (err) throw err; throw new Error('HTTP ' + st + ' after ' + (i + 1) + ' attempts'); }
    await sleep(backoff[i]);
  }
}

// ---- the user's webhook configuration (browser storage; one record per user and browser, never saved with a project)
export const WEBHOOK_KEY = 'airl.alerts.webhooks.v1';
export function webhookConfig(storage = globalThis.localStorage) { try { const j = JSON.parse((storage && storage.getItem(WEBHOOK_KEY)) || 'null'); return j && typeof j === 'object' ? Object.fromEntries(WEBHOOK_CHANNELS.filter(c => typeof j[c] === 'string' && j[c]).map(c => [c, j[c]])) : {}; } catch { return {}; } }
/** -> { ok, cfg } | { ok: false, channel, error } (a URL that would be skipped is refused at save time) */
export function saveWebhookConfig(cfg, storage = globalThis.localStorage) {
  const out = {};
  for (const c of WEBHOOK_CHANNELS) { const u = String((cfg && cfg[c]) || '').trim(); if (!u) continue; const bad = webhookIssue(c, u); if (bad) return { ok: false, channel: c, error: bad }; out[c] = u; }
  try { storage.setItem(WEBHOOK_KEY, JSON.stringify(out)); } catch { return { ok: false, channel: '', error: 'browser storage is blocked' }; }
  return { ok: true, cfg: out };
}

/** config { email: [addr], slack: url, teams: url } -> the channels that can be used, with the reason a channel is skipped */
export function deliveryPlan(cfg = {}) {
  const plan = [{ channel: 'in_app', ok: true }];
  const e = (cfg.email || []).filter(x => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
  plan.push(e.length ? { channel: 'email', ok: true, to: e } : { channel: 'email', ok: false, reason: 'no address' });
  for (const c of WEBHOOK_CHANNELS) { const bad = cfg[c] ? webhookIssue(c, cfg[c]) : 'not set'; plan.push(bad ? { channel: c, ok: false, reason: bad } : { channel: c, ok: true, url: cfg[c] }); }
  return plan;
}

/** send through the injected transports: { mailer: { send(m) }, post(url, body) }. A failing channel never stops the others; webhooks retry (retry = postWithRetry options). */
export async function deliver(a, cfg, { mailer, post, project = '', link = '', retry = {} } = {}) {
  const out = [];
  for (const p of deliveryPlan(cfg)) {
    if (!p.ok) { out.push({ channel: p.channel, sent: false, reason: p.reason }); continue; }
    try {
      if (p.channel === 'email') { if (!mailer) throw new Error('no mailer'); for (const to of p.to) await mailer.send(emailMessage(a, to, project)); }
      else if (p.channel !== 'in_app') { if (!post) throw new Error('no sender'); await postWithRetry(post, p.url, PAYLOAD[p.channel](a, project, link), retry); }
      out.push({ channel: p.channel, sent: true });
    } catch (e) { out.push({ channel: p.channel, sent: false, reason: String((e && e.message) || e) }); }
  }
  return out;
}
