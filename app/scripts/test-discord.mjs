// FEAT-11 Discord channel + webhook retry: alerts/notify.js (discordPayload, Discord URL check, postWithRetry, the user's webhook config in browser
// storage), reports/distribution.js channel list, server/publicApi.mjs retry of a failed delivery. No network: every sender is a fake.
// Usage: npm run test:discord
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as N from '../src/alerts/notify.js';
import { CHANNELS as DIST } from '../src/analysis/reports/distribution.js';
import ws from '../src/i18n/ws/alerts.json' with { type: 'json' };

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const a = { title: 'Crane late', status: 'open', line: 'Cost +12,000, finish +4 days', doNothing: { cost: 12000, days: 4 }, baseline: { cost: 100000, days: 120 } };
const HOOK = 'https://discord.com/api/webhooks/123/abc';

ok(N.CHANNELS.includes('discord') && DIST.includes('discord'), 'discord is a channel of alerts and of report distribution');
const d = N.discordPayload(a, 'Harbour', 'https://x.example/digest');
eq([d.embeds.length, d.embeds[0].title, d.embeds[0].url], [1, '[Harbour] Crane late', 'https://x.example/digest'], 'one embed: title with the project, link to the read-only page');
ok(d.embeds[0].description.includes('Cost +12,000') && d.embeds[0].description.includes('Do nothing'), 'the delta lines as text');
ok(N.discordPayload({ ...a, status: 'needs_input' }).embeds[0].color !== d.embeds[0].color, 'needs-input alerts get another colour');

const plan = N.deliveryPlan({ discord: 'https://evil.example/api/webhooks/1/x' });
ok(plan.find(p => p.channel === 'discord').ok === false && /Discord/.test(plan.find(p => p.channel === 'discord').reason), 'a Discord channel only posts to discord.com webhooks');
ok(N.deliveryPlan({ discord: 'http://discord.com/api/webhooks/1/x' }).find(p => p.channel === 'discord').reason === 'webhook must be https', 'and only https');
ok(N.deliveryPlan({ discord: HOOK }).find(p => p.channel === 'discord').ok, 'a real webhook URL is accepted');

// retry: 503 then 204 -> sent; thrown twice then ok -> sent; 400 -> not retried
{ const calls = [], waits = [], seq = [{ status: 503 }, { status: 204 }];
  const res = await N.deliver(a, { discord: HOOK }, { post: async (u, b) => { calls.push([u, b]); return seq.shift(); }, project: 'Harbour', retry: { backoff: [10, 20], sleep: async ms => waits.push(ms) } });
  eq([calls.length, waits, res.find(r => r.channel === 'discord').sent], [2, [10], true], 'a 503 is tried again after the first backoff and then sent');
  ok(calls[0][1].embeds && calls[0][0] === HOOK, 'the Discord embed goes to the Discord URL'); }
{ let k = 0; const res = await N.postWithRetry(async () => { if (k++ < 2) throw new Error('offline'); return { status: 204 }; }, HOOK, {}, { backoff: [1, 1], sleep: async () => {} });
  eq([k, res.status], [3, 204], 'two network errors, then success on the third attempt'); }
{ let k = 0; await assert.rejects(N.postWithRetry(async () => { k++; return { status: 500 }; }, HOOK, {}, { backoff: [1, 1], sleep: async () => {} }), /HTTP 500 after 3 attempts/); n++;
  eq(k, 3, 'gives up after the last backoff'); }
{ let k = 0; const r = await N.postWithRetry(async () => { k++; return { status: 400 }; }, HOOK, {}, { backoff: [1], sleep: async () => {} }); eq([k, r.status], [1, 400], 'a 4xx answer is final (not retried)'); }
{ const posts = []; const res = await N.deliver(a, { slack: 'https://hooks.slack.test/x', discord: HOOK }, { post: async (u, b) => { posts.push(u); if (u === HOOK) throw new Error('down'); return { status: 200 }; }, retry: { backoff: [], sleep: async () => {} } });
  eq([res.find(r => r.channel === 'slack').sent, res.find(r => r.channel === 'discord').sent], [true, false], 'a failing Discord post never stops Slack'); }

// the user's config: browser storage, validated, never on the project
{ const mem = new Map(), st = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v) };
  eq(N.webhookConfig(st), {}, 'nothing configured');
  const bad = N.saveWebhookConfig({ discord: 'https://example.com/x' }, st);
  eq([bad.ok, bad.channel], [false, 'discord'], 'a wrong URL is refused at save time');
  ok(N.saveWebhookConfig({ discord: ' ' + HOOK + ' ', teams: '' }, st).ok && N.webhookConfig(st).discord === HOOK && !('teams' in N.webhookConfig(st)), 'saved trimmed, empty channels dropped');
  ok(mem.has(N.WEBHOOK_KEY), 'kept under ' + N.WEBHOOK_KEY); }

// server: one retry of a 503 delivery, the last status shown
const pub = src('../server/publicApi.mjs');
ok(pub.includes('export const RETRY_MS') && pub.includes("status === '429'") && !pub.includes('one attempt, no retry queue'), 'the server webhook delivery retries 429 / 5xx / no answer');
const { createPublicApi } = await import('../../server/publicApi.mjs');
{ const runs = [], answers = [{ status: 503 }, { status: 503 }, { status: 204 }], slept = [];
  const hook = { id: 1, account_id: 7, url: 'https://hooks.example.com/a', events: 'report.exported', secret: 's' };
  // one emit through around(): an audit POST that stored one export row
  const db = { run: async (...x) => runs.push(x), get: async () => ({ n: 0 }), all: async (q) => (/FROM webhooks/.test(q) ? [hook] : [{ id: 1, account_id: 7, action: 'export', subject: 'r', at: 'x', detail: '{}' }]) };
  const api2 = createPublicApi({ db, auth: {}, fetchImpl: async () => answers.shift(), lookup: async () => [{ address: '93.184.216.34' }], retryMs: [5, 6], sleep: async (ms) => slept.push(ms) });
  await api2.around({ method: 'POST', path: '/api/orgs/7/audit', body: {} }, async () => ({ ok: true }));
  await api2.idle();
  eq(slept, [5, 6], 'two 503 answers wait the two backoffs');
  eq(runs.at(-1)[1], '204', 'the third attempt is stored as the last status'); }

// UI wiring + strings
const f76 = src('src/workspace/windows/F76Window.jsx');
ok(N.WEBHOOK_CHANNELS.every(c => f76.includes("'f76-hook-' + c") || f76.includes('f76-hook-')) && f76.includes('data-testid="f76-send"') && f76.includes('N.saveWebhookConfig'), 'F76 has the channel form and Send');
for (const k of ['hooks_title', 'hooks_note', 'ch_discord', 'hooks_save', 'send']) ok(ws.en['ws.alr.' + k] && ws.id['ws.alr.' + k], k + ' in EN and ID');
ok(!/discord\.com\/api\/webhooks\/\d{6,}/.test(f76 + src('src/alerts/notify.js')), 'no real webhook URL is committed');
console.log('discord: ' + n + ' checks passed');
