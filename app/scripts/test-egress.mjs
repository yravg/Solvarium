// AI egress controls (Clausarium port): provider allow-list and free-model block, OpenRouter zero data retention,
// AI chat by role, and cloud redaction with re-hydration. The pure rules come from egress-cases.json, the same table
// the Rust twin (engine-rs/crates/solvarium-server/src/egress.rs) tests, so the two cannot drift. Then the hosted
// proxy (server/ai.mjs) and the local model server (app/modelsetup.mjs) are driven with a fake provider: no network.
// Usage (from app/): node scripts/test-egress.mjs
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { isDeepStrictEqual } from 'node:util';
import * as E from '../../server/egress.mjs';
import { createAi, AI_CHAT_ROLES, assertChatRole } from '../../server/ai.mjs';
import { applyPatch, publicSetup, modelSetupMiddleware } from '../modelsetup.mjs';
import { openTestDb } from '../../server/db/index.mjs';

const C = JSON.parse(readFileSync(new URL('./egress-cases.json', import.meta.url), 'utf8'));
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const known = (id) => ['claude', 'openrouter', 'ollama', 'deepseek', 'lmstudio'].includes(id);
const fill = (t, o) => t.replace(/\{(\w+)\}/g, (_, k) => o[k]);

console.log('case table: messages and defaults');
ok(isDeepStrictEqual(E.EGRESS_MESSAGES, C.messages), 'the refusal texts are the table\'s');
ok(isDeepStrictEqual(E.policyOf(undefined), C.defaults), 'the default policy: every provider, free models blocked, e-mail and phones masked, amounts not');

console.log('case table: policyOf');
for (const c of C.policyOf) ok(isDeepStrictEqual(E.policyOf(c.raw), c.out), 'policyOf ' + JSON.stringify(c.raw));

console.log('case table: free models');
for (const c of C.freeModel) ok(E.isFreeModel(c.model) === c.free, JSON.stringify(c.model) + (c.free ? ' is free' : ' is not free'));

console.log('case table: local providers');
for (const c of C.local) ok(E.isLocalProvider(c) === c.local, c.kind + ' ' + JSON.stringify(c.baseUrl) + (c.local ? ' is local' : ' is not local'));

console.log('case table: gate');
for (const c of C.gate) {
  const r = E.gateProvider(E.policyOf(c.policy), { provider: c.provider, model: c.model, local: c.local });
  const want = c.code ? { status: 403, code: c.code, message: fill(C.messages[c.code], c) } : null;
  ok(isDeepStrictEqual(r, want), `${c.provider} ${c.model}${c.local ? ' (local)' : ''} under ${JSON.stringify(c.policy)} -> ${c.code || 'allowed'}`);
}

console.log('case table: policy patch');
for (const c of C.policyPatch) {
  const r = E.normalizePolicyPatch(c.cur, c.patch, known);
  const pass = c.out ? (r.ok && isDeepStrictEqual(r.policy, c.out)) : (!r.ok && r.status === c.status && r.code === c.code && (!C.messages[c.code] || r.message === C.messages[c.code]));
  ok(pass, 'patch ' + JSON.stringify(c.patch).slice(0, 70) + ' -> ' + (c.out ? 'saved' : c.status + ' ' + c.code) + (pass ? '' : ' (got ' + JSON.stringify(r) + ')'));
}

console.log('case table: redaction and re-hydration');
for (const c of C.redact) {
  const pol = E.policyOf(c.policy).redact;
  const r = E.redactTexts(c.texts, pol);
  ok(isDeepStrictEqual(r.texts, c.out), c.name + (isDeepStrictEqual(r.texts, c.out) ? '' : ' (got ' + JSON.stringify(r.texts) + ')'));
  ok(c.texts.every((t, i) => E.rehydrate(r.texts[i], r.map) === t), c.name + ': re-hydration gives the original back');
  if (c.reply) ok(E.rehydrate(c.reply, r.map) === c.replyOut, c.name + ': the reply is re-hydrated, unknown tokens stay');
}

console.log('case table: OpenRouter zero data retention');
for (const c of C.zdr) ok(isDeepStrictEqual(E.withZdr(c.url, c.body), c.out), c.url + (isDeepStrictEqual(c.body, c.out) ? ' unchanged' : ' gets zdr + data_collection deny'));

console.log('case table: AI chat by role');
for (const c of C.role) ok(E.aiChatAllowed(c.role) === c.allowed, JSON.stringify(c.role) + (c.allowed ? ' may' : ' may not') + ' use AI chat');
ok(isDeepStrictEqual(AI_CHAT_ROLES, C.role.filter(c => c.allowed).map(c => c.role)), 'server/ai.mjs AI_CHAT_ROLES is the allowed list');
for (const c of C.role) {
  let e = null; try { assertChatRole(c.role); } catch (x) { e = x; }
  ok(c.allowed ? !e : (e && e.status === 403 && e.extra.code === 'ai_role_denied' && e.message === C.messages.ai_role_denied), 'assertChatRole ' + JSON.stringify(c.role) + (c.allowed ? ' passes' : ' -> 403 ai_role_denied'));
}

console.log('messages, tool args and streaming');
{
  const pol = E.policyOf(null).redact;
  const r = E.redactMessages('Owner ana@example.com', [{ role: 'user', content: 'call +62 812 3456 7890' }, { role: 'user', content: [{ type: 'text', text: 'or ana@example.com' }, { type: 'image_url', image_url: { url: 'data:x' } }] }], pol);
  ok(r.system === 'Owner [EMAIL_1]' && r.messages[0].content === 'call [PHONE_1]' && r.messages[1].content[0].text === 'or [EMAIL_1]' && r.messages[1].content[1].image_url.url === 'data:x', 'system, string content and text parts are masked with one map; images pass as they are');
  const deep = E.rehydrateDeep({ toolArgs: { name: 'Mail [EMAIL_1]', list: ['[PHONE_1]', 3] }, text: 'ok' }, r.map);
  ok(deep.toolArgs.name === 'Mail ana@example.com' && deep.toolArgs.list[0] === '+62 812 3456 7890' && deep.toolArgs.list[1] === 3, 'tool arguments are re-hydrated too');
  for (const cut of [1, 3, 6, 9, 12]) {
    const reply = 'Write to [EMAIL_1] or ring [PHONE_1] [x';
    let out = '';
    const s = E.streamRehydrator(r.map, (t) => { out += t; });
    for (let i = 0; i < reply.length; i += cut) s.push(reply.slice(i, i + cut));
    s.flush();
    ok(out === 'Write to ana@example.com or ring +62 812 3456 7890 [x', 'a streamed reply cut every ' + cut + ' characters is re-hydrated whole');
  }
}

// ---- hosted proxy (server/ai.mjs) ----
const bodies = [];
const fake = async (url, init = {}) => {
  if (init.method === 'POST') bodies.push({ url, body: JSON.parse(init.body) });
  if (/\/models$|\/api\/tags$/.test(url)) return new Response(JSON.stringify({ data: [{ id: 'paid/model' }] }), { status: 200 });
  const said = JSON.stringify(bodies.at(-1).body.messages);
  const echo = (/\[EMAIL_1\]/.exec(said) || ['none'])[0];
  if (bodies.at(-1).body.stream) { // server-sent events, the token cut in two pieces
    const sse = ['mail ' + echo.slice(0, 4), echo.slice(4)].map(t => 'data: ' + JSON.stringify({ choices: [{ delta: { content: t } }] }) + '\n\n').join('') + 'data: [DONE]\n\n';
    return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  }
  if (/\/api\/chat$/.test(url)) return new Response(JSON.stringify({ message: { role: 'assistant', content: 'local saw ' + said } }), { status: 200 });
  return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'mail ' + echo } }] }), { status: 200 });
};
const lookup = async () => [{ address: '93.184.216.34' }];
console.log('hosted proxy');
{
  const db = await openTestDb();
  await db.run("INSERT INTO accounts (id, name, created_at) VALUES (1, 'Test org', '2026-01-01T00:00:00Z')");
  const ai = createAi({ db, secret: 'test-secret', fetchImpl: fake, lookup, allowPrivate: true });
  await ai.save(1, { on: true, providerId: 'openrouter', provider: { id: 'openrouter', apiKey: 'sk-or-FAKE-0000', model: 'meta/llama:free' } });
  const pub = await ai.setup(1);
  ok(isDeepStrictEqual(pub.egress, C.defaults), 'the setup shows the default egress policy');
  let st = 0; try { await ai.chat(1, { id: 'openrouter', system: 's', messages: [{ role: 'user', content: 'hi' }] }); } catch (e) { st = e.status + ' ' + (e.extra && e.extra.code); }
  ok(st === '403 free_model_blocked' && bodies.length === 0, 'a free model is refused with 403 before anything is sent');
  ok((await ai.usage(1)).used === 0, 'a refused call is not counted');
  st = 0; try { await ai.save(1, { egress: { allowedProviders: [] } }); } catch (e) { st = e.status + ' ' + (e.extra && e.extra.code); }
  ok(st === '422 empty_allow_list', 'saving an empty allow-list is refused with 422');
  await ai.save(1, { provider: { id: 'openrouter', model: 'paid/model' }, egress: { allowedProviders: ['claude'] } });
  st = 0; try { await ai.chat(1, { id: 'openrouter', messages: [{ role: 'user', content: 'hi' }] }); } catch (e) { st = e.status + ' ' + (e.extra && e.extra.code); }
  ok(st === '403 provider_not_allowed' && bodies.length === 0, 'a provider outside the allow-list is refused with 403');
  await ai.save(1, { egress: { allowedProviders: ['claude', 'openrouter'] } });
  const out = await ai.chat(1, { id: 'openrouter', system: 'Owner ana@example.com', messages: [{ role: 'user', content: 'Ring +62 812 3456 7890' }] });
  const sent = bodies.at(-1);
  const wire = JSON.stringify(sent.body);
  ok(!wire.includes('ana@example.com') && !wire.includes('3456 7890') && wire.includes('[EMAIL_1]') && wire.includes('[PHONE_1]'), 'the e-mail and the phone never reach the cloud provider');
  ok(isDeepStrictEqual(sent.body.provider, { zdr: true, data_collection: 'deny' }), 'the OpenRouter request asks for zero data retention and no data collection');
  ok(out.text === 'mail ana@example.com', 'the reply comes back re-hydrated');
  let streamed = '';
  const out2 = await ai.chat(1, { id: 'openrouter', system: 'Owner ana@example.com', messages: [] }, (t) => { streamed += t; });
  ok(out2.text === 'mail ana@example.com' && streamed === 'mail ana@example.com', 'a streamed reply whose token arrives in two pieces is re-hydrated, piece by piece and whole');
  await ai.save(1, { on: true, providerId: 'ollama', provider: { id: 'ollama', model: 'llama3:free' } });
  const loc = await ai.chat(1, { id: 'ollama', system: 'Owner ana@example.com', messages: [] });
  ok(/ana@example\.com/.test(JSON.stringify(bodies.at(-1).body)) && !('provider' in bodies.at(-1).body) && /local saw/.test(loc.text), 'a local model (Ollama on localhost) is exempt: not on the allow-list, a free tag, nothing masked');
  await db.close();
}

console.log('local model server (modelsetup.mjs)');
{
  let threw = null; try { applyPatch({ providers: {} }, { egress: { allowedProviders: [] } }); } catch (e) { threw = e; }
  ok(threw && threw.status === 422 && threw.code === 'empty_allow_list', 'applyPatch refuses an empty allow-list with status 422');
  const cfg = applyPatch({ on: true, providerId: 'ollama', providers: {} }, { egress: { blockFreeModels: false } });
  ok(publicSetup(cfg).egress.blockFreeModels === false, 'publicSetup shows the saved egress policy');
  const dir = mkdtempSync(join(tmpdir(), 'egress-'));
  const file = join(dir, 'model-setup.local.json');
  bodies.length = 0;
  const mw = modelSetupMiddleware(file, fake, undefined, { lookup });
  const srv = createServer((req, res) => mw(req, res, () => { res.statusCode = 404; res.end('{}'); }));
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const call = async (method, path, body) => { const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json() }; };
  try {
    ok((await call('PUT', '/api/model-setup', { egress: { allowedProviders: [] } })).status === 422, 'PUT /api/model-setup answers 422 for an empty allow-list');
    await call('PUT', '/api/model-setup', { on: true, providerId: 'openrouter', provider: { id: 'openrouter', apiKey: 'sk-or-FAKE-0000', model: 'x:free' } });
    const free = await call('POST', '/api/llm/chat', { id: 'openrouter', system: 's', messages: [{ role: 'user', content: 'hi' }] });
    ok(free.status === 403 && free.body.code === 'free_model_blocked' && bodies.length === 0, '/api/llm/chat refuses a free model with 403 before anything is sent');
    await call('PUT', '/api/model-setup', { provider: { id: 'openrouter', model: 'paid/model' } });
    const r = await call('POST', '/api/llm/chat', { id: 'openrouter', system: 'Owner ana@example.com', messages: [{ role: 'user', content: 'hi' }] });
    const sent = bodies.at(-1);
    ok(r.status === 200 && r.body.text === 'mail ana@example.com' && !JSON.stringify(sent.body).includes('ana@example.com'), 'the local server masks the e-mail for a cloud provider and re-hydrates the reply');
    ok(isDeepStrictEqual(sent.body.provider, { zdr: true, data_collection: 'deny' }), 'the local server asks OpenRouter for zero data retention too');
    await call('PUT', '/api/model-setup', { egress: { allowedProviders: ['claude'] } });
    const deny = await call('POST', '/api/llm/chat', { id: 'openrouter', messages: [] });
    ok(deny.status === 403 && deny.body.code === 'provider_not_allowed', '/api/llm/chat refuses a provider outside the allow-list');
  } finally {
    srv.close(); rmSync(dir, { recursive: true, force: true });
  }
}

console.log(fails ? `\n${fails} FAILED` : '\nall egress checks pass');
process.exit(fails ? 1 : 0);
