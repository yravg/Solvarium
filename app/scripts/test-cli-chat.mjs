// Local CLI chat (Codex, Gemini CLI, OpenCode) + Agents Rescan tests.
// Uses injected fake spawnImpl / CLI stubs; never invokes real CLIs. From app/: node scripts/test-cli-chat.mjs
import { EventEmitter } from 'node:events';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as CLI from '../claudeCli.mjs';
import * as MS from '../modelsetup.mjs';
import * as ML from '../src/agent/models.js';
import { groupProviders, statusOf, isCliLoginKind } from '../src/views/settings/model.js';

let fail = 0;
const check = (c, m, d) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || d == null ? '' : ' :: ' + d)); if (!c) fail++; };
const LOCAL = { remoteAddress: '127.0.0.1' };

function fakeSpawn(handler) {
  const calls = [];
  const spawnImpl = (bin, args, opts) => {
    const ch = new EventEmitter();
    ch.stdout = new EventEmitter();
    ch.stderr = new EventEmitter();
    ch.stdin = new EventEmitter();
    let stdinData = '';
    ch.stdin.end = (chunk = '') => {
      stdinData += String(chunk || '');
      calls.push({ bin, args, opts, stdin: stdinData });
      setTimeout(() => {
        const res = handler({ bin, args, opts, stdin: stdinData }) || { code: 0, out: '', err: '' };
        if (res.error) { ch.emit('error', res.error); return; }
        if (res.out) ch.stdout.emit('data', Buffer.from(res.out));
        if (res.err) ch.stderr.emit('data', Buffer.from(res.err));
        ch.emit('close', res.code ?? 0);
      }, 0);
    };
    ch.kill = () => {};
    return ch;
  };
  spawnImpl.calls = calls;
  return spawnImpl;
}

console.log('1. Presets, LOCAL_AGENTS and settings grouping');
{
  const cx = ML.presetById('codex-login');
  const gm = ML.presetById('gemini-login');
  const oc = ML.presetById('opencode-login');
  check(cx.kind === 'codex-cli' && !/not wired/i.test(cx.note), 'codex-login preset is wired for chat');
  check(gm.kind === 'gemini-cli' && gm.local === true && !gm.needsKey, 'gemini-login preset is local CLI, no key');
  check(oc.kind === 'opencode-cli' && oc.local === true && !oc.needsKey, 'opencode-login preset is local CLI, no key');
  check(ML.isCliLoginKind('gemini-cli') && ML.isCliLoginKind('opencode-cli'), 'models.js isCliLoginKind includes gemini-cli and opencode-cli');
  check(isCliLoginKind('gemini-cli') && isCliLoginKind('opencode-cli'), 'settings/model.js isCliLoginKind includes gemini-cli and opencode-cli');
  check(statusOf({ kind: 'gemini-cli' }) === 'not_connected' && statusOf({ kind: 'opencode-cli' }) === 'not_connected', 'statusOf: gemini-cli and opencode-cli not ready -> not_connected');
  const runnable = ML.LOCAL_AGENTS.filter(a => a.providerId).map(a => a.id);
  check(runnable.join() === 'claude-code,codex,gemini-cli,opencode', 'LOCAL_AGENTS marks all 4 CLIs as runnable', runnable.join());
  const groups = groupProviders(ML.PROVIDER_PRESETS.map(p => ML.providerFor({ providers: {} }, p.id)));
  const loginIds = (groups.find(g => g.id === 'login') || { list: [] }).list.map(p => p.id);
  check(loginIds.join() === 'claude-login,codex-login,gemini-login,opencode-login', 'login group lists all 4 CLI providers', loginIds.join());
}

console.log('2. codexChat runner');
{
  process.env.OPENAI_API_KEY = 'sk-should-be-stripped';
  const sp = fakeSpawn(({ args, opts }) => {
    const idx = args.indexOf('--output-last-message');
    if (idx >= 0) writeFileSync(args[idx + 1], '{"op":"set_duration","value":10,"activity_ids":["A1"]}');
    return { code: 0, out: '', err: '' };
  });
  const out = await CLI.codexChat('gpt-5', 'SYS', [{ role: 'user', content: 'Set A1 to 10d' }], { spawnImpl: sp });
  delete process.env.OPENAI_API_KEY;
  check(out.toolArgs && out.toolArgs.op === 'set_duration' && out.toolArgs.value === 10, 'codexChat parses propose_edits JSON from --output-last-message', JSON.stringify(out));
  check(sp.calls[0] && !('OPENAI_API_KEY' in sp.calls[0].opts.env), 'codexChat strips OPENAI_API_KEY from child env');
  check(sp.calls[0].stdin.includes('SYS') && sp.calls[0].stdin.includes('Set A1 to 10d'), 'codexChat passes system + prompt on stdin');
}

console.log('3. geminiStatus & geminiChat runners');
{
  const spOk = fakeSpawn(() => ({ code: 0, out: '0.5.0\n' }));
  const stYes = await CLI.geminiStatus({ spawnImpl: spOk, existsImpl: () => true });
  const stNo = await CLI.geminiStatus({ spawnImpl: spOk, existsImpl: () => false });
  check(stYes.ok === true && /OAuth/i.test(stYes.account), 'geminiStatus ok when binary + oauth_creds.json present', JSON.stringify(stYes));
  check(stNo.ok === false && /gemini/i.test(stNo.detail), 'geminiStatus not ok when oauth_creds.json missing', JSON.stringify(stNo));

  process.env.GEMINI_API_KEY = 'gm-should-be-stripped';
  const spChat = fakeSpawn(() => ({ code: 0, out: JSON.stringify({ response: 'Critical path is 42 days.' }) }));
  const out = await CLI.geminiChat('gemini-2.5-pro', 'SYS', [{ role: 'user', content: 'How long?' }], { spawnImpl: spChat });
  delete process.env.GEMINI_API_KEY;
  check(out.text === 'Critical path is 42 days.' && !out.toolArgs, 'geminiChat extracts JSON response text', JSON.stringify(out));
  check(spChat.calls[0] && !('GEMINI_API_KEY' in spChat.calls[0].opts.env), 'geminiChat strips GEMINI_API_KEY from child env');
}

console.log('4. opencodeStatus & opencodeChat runners');
{
  const spList = fakeSpawn(() => ({ code: 0, out: '●  OpenCode Go api\n●  Anthropic oauth\n' }));
  const st = await CLI.opencodeStatus({ spawnImpl: spList });
  check(st.ok === true && st.account.includes('OpenCode Go'), 'opencodeStatus parses opencode auth list', JSON.stringify(st));

  const spRun = fakeSpawn(() => ({
    code: 0,
    out: [
      JSON.stringify({ type: 'step_start' }),
      JSON.stringify({ type: 'text', part: { text: 'Float on A2 is ' } }),
      JSON.stringify({ type: 'text', part: { text: '5 days.' } }),
    ].join('\n'),
  }));
  const out = await CLI.opencodeChat('anthropic/claude-sonnet-5.5', 'SYS', [{ role: 'user', content: 'Float?' }], { spawnImpl: spRun });
  check(out.text === 'Float on A2 is 5 days.', 'opencodeChat joins JSON event text parts', JSON.stringify(out));
}

console.log('5. modelSetupMiddleware: test, chat & agents/rescan for all 4 CLIs');
{
  const dir = mkdtempSync(join(tmpdir(), 'airl-clichat-'));
  const file = join(dir, 'model-setup.local.json');
  writeFileSync(file, '{}');
  const calls = [];
  const fakeCli = {
    status: async () => ({ ok: true, account: 'a@claude.test', email: 'a@claude.test' }),
    login: async () => ({ ok: true, account: 'a@claude.test', email: 'a@claude.test' }),
    chat: async (m) => { calls.push('claude:' + m); return { text: 'claude ok', toolArgs: null }; },
    codexStatus: async () => ({ ok: true, account: 'b@codex.test', email: 'b@codex.test' }),
    codexChat: async (m) => { calls.push('codex:' + m); return { text: 'codex ok', toolArgs: null }; },
    geminiStatus: async () => ({ ok: true, account: 'Google OAuth', email: '' }),
    geminiChat: async (m) => { calls.push('gemini:' + m); return { text: 'gemini ok', toolArgs: null }; },
    opencodeStatus: async () => ({ ok: true, account: 'OpenCode Go', email: '' }),
    opencodeChat: async (m) => { calls.push('opencode:' + m); return { text: 'opencode ok', toolArgs: null }; },
  };
  const detect = () => [
    { id: 'claude-code', found: true },
    { id: 'codex', found: true },
    { id: 'gemini-cli', found: true },
    { id: 'opencode', found: true },
  ];
  const mw = MS.modelSetupMiddleware(file, globalThis.fetch, fakeCli, { detect });
  const call = (method, url, body, headers = {}, socket = LOCAL) => new Promise((resolve) => {
    const chunks = body !== undefined && body !== null ? [Buffer.from(JSON.stringify(body))] : [];
    const req = { method, url, headers: { host: '127.0.0.1:33033', ...headers }, socket, on(ev, fn) { if (ev === 'data') chunks.forEach(fn); if (ev === 'end') setTimeout(fn, 0); return req; }, destroy() {} };
    const res = { statusCode: 200, setHeader() {}, end(t) { resolve({ status: res.statusCode, json: JSON.parse(t || '{}'), raw: t || '' }); } };
    mw(req, res, () => resolve({ status: 'next' }));
  });

  // Rescan requires loopback
  let r = await call('POST', '/api/model-setup/agents/rescan', {}, {}, { remoteAddress: '10.0.0.5' });
  check(r.status === 403, 'rescan: non-loopback -> 403');

  // Rescan detects and connects all 4 CLIs
  r = await call('POST', '/api/model-setup/agents/rescan', {});
  check(r.status === 200 && r.json.cfg.providers['claude-login'].connected && r.json.cfg.providers['codex-login'].connected && r.json.cfg.providers['gemini-login'].connected && r.json.cfg.providers['opencode-login'].connected,
    'rescan: marks all 4 detected & signed-in CLIs connected', JSON.stringify(r.json.cfg && r.json.cfg.providers));

  // Chat through Codex, Gemini, OpenCode
  for (const [id, model, expected] of [
    ['codex-login', 'gpt-5', 'codex ok'],
    ['gemini-login', 'gemini-2.5-pro', 'gemini ok'],
    ['opencode-login', 'anthropic/claude-sonnet-5.5', 'opencode ok'],
  ]) {
    const c = await call('POST', '/api/llm/chat', { id, model, system: 'S', messages: [{ role: 'user', content: 'hi' }] });
    check(c.status === 200 && c.json.text === expected, 'chat: ' + id + ' answers via CLI', JSON.stringify(c.json));
    const rem = await call('POST', '/api/llm/chat', { id, model, system: 'S', messages: [] }, {}, { remoteAddress: '198.51.100.7' });
    check(rem.status === 403, 'chat: ' + id + ' refuses non-loopback');
  }

  // Switching off an agent blocks chat and test
  await call('PUT', '/api/model-setup', { agents: { 'gemini-cli': { on: false } } });
  const off = await call('POST', '/api/llm/chat', { id: 'gemini-login', model: 'gemini-2.5-pro', system: 'S', messages: [{ role: 'user', content: 'hi' }] });
  check(off.status === 400 && /switched off/i.test(off.json.error || ''), 'chat: switched-off gemini-cli refused', JSON.stringify(off.json));
  const disk = readFileSync(file, 'utf8');
  check(existsSync(file) && !/SECRET_|sk-/i.test(disk), 'disk: no secrets stored for CLI logins');
}

console.log(fail ? '\n' + fail + ' FAILED' : '\nall passed');
process.exit(fail ? 1 : 0);
