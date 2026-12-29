// Delivery of an alert (ALR-017): in-app is always on; e-mail, Slack and Microsoft Teams are message builders plus a sender that the caller
// injects (the server's mailer, a webhook post), so no provider is wired here and the tests run with fakes. Webhook URLs must be https.
// SharePoint and Egnyte are connectors for files, not for alerts: not built.
// FEAT-11: Discord (an embed) next to Slack and Teams; a Discord webhook must be on discord.com / discordapp.com. Webhook posts retry on a thrown
// error, HTTP 429 or 5xx (postWithRetry). The URLs are configuration of the user (webhookConfig, browser storage), never part of a project or the repo.
import { fmtCost, fmtInt } from './metrics.ts';

export type AlertChannel = 'in_app' | 'email' | 'slack' | 'teams' | 'discord';
export type WebhookChannel = 'slack' | 'teams' | 'discord';

export interface NotifyAlert {
  title: string;
  status?: string;
  line?: string;
  question?: string;
  baseline?: { cost: number; days: number } | null;
  doNothing?: { cost: number; days: number } | null;
}

export interface DeliveryConfig {
  email?: string[];
  slack?: string;
  teams?: string;
  discord?: string;
}

export interface DeliveryPlanItem {
  channel: AlertChannel;
  ok: boolean;
  to?: string[];
  url?: string;
  reason?: string;
}

export const CHANNELS: readonly AlertChannel[] = ['in_app', 'email', 'slack', 'teams', 'discord'];
export const WEBHOOK_CHANNELS: readonly WebhookChannel[] = ['slack', 'teams', 'discord'];
const line = (a: NotifyAlert): string => (a.doNothing && a.baseline ? 'Do nothing: ' + fmtCost(a.doNothing.cost) + ', ' + fmtInt(a.doNothing.days) + ' days (baseline ' + fmtCost(a.baseline.cost) + ', ' + fmtInt(a.baseline.days) + ' days).' : a.question || '');
export const summary = (a: NotifyAlert, project = ''): string => (project ? '[' + project + '] ' : '') + a.title + (a.status === 'needs_input' ? ' (needs input)' : '');

export const emailMessage = (a: NotifyAlert, to: string, project?: string) => ({ to, subject: 'Schedule alert: ' + summary(a, project), text: [a.title, a.line || '', line(a)].filter(Boolean).join('\n') });
export const slackPayload = (a: NotifyAlert, project?: string) => ({ text: '*' + summary(a, project) + '*\n' + [a.line, line(a)].filter(Boolean).join('\n') });
export const teamsPayload = (a: NotifyAlert, project?: string) => ({ '@type': 'MessageCard', '@context': 'https://schema.org/extensions', summary: summary(a, project), title: summary(a, project), text: [a.line, line(a)].filter(Boolean).join('  \n') });
export const discordPayload = (a: NotifyAlert, project?: string, link = '') => ({ username: 'Solvarium', embeds: [{ title: summary(a, project).slice(0, 256), description: [a.line, line(a)].filter(Boolean).join('\n').slice(0, 4000) || undefined,
  color: a.status === 'needs_input' ? 0xD9A21B : 0xB4451F, ...(link ? { url: link } : {}) }] });
const httpsUrl = (u: string): boolean => { try { return new URL(u).protocol === 'https:'; } catch { return false; } };
const DISCORD_HOSTS = /^(discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)$/i;
const webhookIssue = (c: WebhookChannel, u: string): string => { if (!httpsUrl(u)) return 'webhook must be https'; if (c === 'discord') { const x = new URL(u); if (!DISCORD_HOSTS.test(x.hostname) || !/^\/api\/webhooks\//.test(x.pathname)) return 'not a Discord webhook URL'; } return ''; };
const PAYLOAD: Record<WebhookChannel, (a: NotifyAlert, p?: string, link?: string) => Record<string, unknown>> = { slack: (a, p) => slackPayload(a, p), teams: (a, p) => teamsPayload(a, p), discord: (a, p, link) => discordPayload(a, p, link) };

export async function postWithRetry<T extends { status?: number }>(
  post: (url: string, body: unknown) => Promise<T>,
  url: string,
  body: unknown,
  { backoff = [1000, 4000], sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms)) }: { backoff?: number[]; sleep?: (ms: number) => Promise<void> } = {},
): Promise<T | undefined> {
  for (let i = 0; ; i++) {
    let res: T | undefined;
    let err: unknown = null;
    try { res = await post(url, body); } catch (e) { err = e; }
    const st = res && typeof res.status === 'number' ? res.status : 0, again = Boolean(err) || st === 429 || st >= 500;
    if (!again) return res;
    if (i >= backoff.length) { if (err) throw err; throw new Error('HTTP ' + st + ' after ' + (i + 1) + ' attempts'); }
    await sleep(backoff[i]);
  }
}

export const WEBHOOK_KEY = 'airl.alerts.webhooks.v1';
export function webhookConfig(storage: Pick<Storage, 'getItem'> | null = globalThis.localStorage): Record<string, string> { try { const j = JSON.parse((storage && storage.getItem(WEBHOOK_KEY)) || 'null'); return j && typeof j === 'object' ? Object.fromEntries(WEBHOOK_CHANNELS.filter(c => typeof j[c] === 'string' && j[c]).map(c => [c, j[c]])) : {}; } catch { return {}; } }
export function saveWebhookConfig(cfg: Partial<Record<WebhookChannel, string>> | null | undefined, storage: Pick<Storage, 'setItem'> = globalThis.localStorage): { ok: true; cfg: Partial<Record<WebhookChannel, string>> } | { ok: false; channel: string; error: string } {
  const out: Partial<Record<WebhookChannel, string>> = {};
  for (const c of WEBHOOK_CHANNELS) { const u = String((cfg && cfg[c]) || '').trim(); if (!u) continue; const bad = webhookIssue(c, u); if (bad) return { ok: false, channel: c, error: bad }; out[c] = u; }
  try { storage.setItem(WEBHOOK_KEY, JSON.stringify(out)); } catch { return { ok: false, channel: '', error: 'browser storage is blocked' }; }
  return { ok: true, cfg: out };
}

export function deliveryPlan(cfg: DeliveryConfig = {}): DeliveryPlanItem[] {
  const plan: DeliveryPlanItem[] = [{ channel: 'in_app', ok: true }];
  const e = (cfg.email || []).filter(x => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
  plan.push(e.length ? { channel: 'email', ok: true, to: e } : { channel: 'email', ok: false, reason: 'no address' });
  for (const c of WEBHOOK_CHANNELS) { const url = cfg[c]; const bad = url ? webhookIssue(c, url) : 'not set'; plan.push(bad ? { channel: c, ok: false, reason: bad } : { channel: c, ok: true, url }); }
  return plan;
}

export async function deliver(
  a: NotifyAlert,
  cfg: DeliveryConfig,
  { mailer, post, project = '', link = '', retry = {} }: { mailer?: { send: (m: unknown) => Promise<unknown> }; post?: (url: string, body: unknown) => Promise<{ status?: number }>; project?: string; link?: string; retry?: { backoff?: number[]; sleep?: (ms: number) => Promise<void> } } = {},
) {
  const out: Array<{ channel: AlertChannel; sent: boolean; reason?: string }> = [];
  for (const p of deliveryPlan(cfg)) {
    if (!p.ok) { out.push({ channel: p.channel, sent: false, reason: p.reason }); continue; }
    try {
      if (p.channel === 'email') { if (!mailer) throw new Error('no mailer'); for (const to of p.to || []) await mailer.send(emailMessage(a, to, project)); }
      else if (p.channel !== 'in_app') { if (!post) throw new Error('no sender'); await postWithRetry(post, p.url!, PAYLOAD[p.channel](a, project, link), retry); }
      out.push({ channel: p.channel, sent: true });
    } catch (e: unknown) { out.push({ channel: p.channel, sent: false, reason: String((e && typeof e === 'object' && 'message' in e ? (e as { message: unknown }).message : null) || e) }); }
  }
  return out;
}
