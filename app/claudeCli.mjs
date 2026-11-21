// "Claude (login)" provider: the chat answers through the Claude Code CLI installed on this computer, signed in with the
// user's own Claude account (`claude auth login`), so no API key is stored. Server side only (modelsetup.mjs), and only
// for requests from this computer. The CLI runs with no tools, no MCP servers, no user or project settings and an empty
// working directory: it can only write text. The model cannot call propose_edits as a tool here, so the brief asks for
// the arguments as JSON and models.js parseChatResponse reads them (the same path as a router that answers in content).
// "Claude (login)" / "ChatGPT (Codex login)": chat answers through a vendor CLI on this computer
// (`claude auth login` / `codex login`), so no API key is stored. Server side only (modelsetup.mjs),
// and only for requests from this computer. Claude runs with no tools, no MCP servers, no user or
// project settings and an empty working directory: it can only write text. The model cannot call
// propose_edits as a tool here, so the brief asks for the arguments as JSON and models.js
// parseChatResponse reads them (the same path as a router that answers in content).
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseChatResponse, TOOL } from './src/agent/models.js';

const WIN = process.platform === 'win32';
// the tool schema goes in the brief: without it the model has to guess the operation names and their fields
const MODEL = /^[A-Za-z0-9._[\]-]{1,60}$/; // the only request value that reaches the command line // the only request value that reaches the command line
const TOOL_AS_TEXT = '\n\nYou have no tool calling here. To call propose_edits, answer with ONLY its arguments as one JSON object, for example {"op":"set_duration","value":5,"activity_ids":["A7"]}, and nothing else. The tool:\n' + JSON.stringify(TOOL.function);
const FLAGS = ['-p', '--output-format', 'json', '--restricted', '--strict-mcp-config', '--tools', '', '--disable-slash-commands', '--no-session-persistence'];

export const isLoopback = (req) => /^(::1|::ffff:127\.|127\.)/.test((req.socket && req.socket.remoteAddress) || '');
const TAILNET = /^(::ffff:)?100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./;
/** This computer, or (only when SOLV_ACCOUNTS_TAILNET=1, for a VPS reached over Tailscale) a Tailscale address. Never used for localHosts. */
export const isHostOwner = (req) => isLoopback(req) || (process.env.SOLV_ACCOUNTS_TAILNET === '1' && TAILNET.test((req.socket && req.socket.remoteAddress) || ''));

export const WIN_LOGIN_MSG = 'Signing in from the Models tab is not available on Windows yet. Run the vendor login in a terminal on this computer (`claude auth login` or `codex login`).';

/** Runs `<bin> <args>` with `input` on stdin. -> { code, out, err }. */
export function runBin(bin, args, input = '', { timeout = 120000, cwd = tmpdir(), spawnImpl = spawn, envStrip = [], env: envPatch = null } = {}) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, ...(envPatch && typeof envPatch === 'object' ? envPatch : {}) };
    for (const k of envStrip) delete env[k]; // the login, never a key that happens to be in the environment
    let ch;
    try { // Windows: claude is an npm .cmd shim, which only a shell starts; the line is built here from fixed flags, a checked model id and our own path
      ch = WIN
        ? spawnImpl(bin + ' ' + args.map(a => a || '""').join(' '), [], { cwd, env, shell: true, windowsHide: true })
        : spawnImpl(bin, args, { cwd, env });
    } catch (e) { return reject(e); }
    let out = '', err = '';
    const timer = setTimeout(() => { ch.kill(); reject(new Error(bin + ' did not answer in ' + Math.round(timeout / 1000) + ' s')); }, timeout);
    ch.stdout.on('data', d => { out += d; }); ch.stderr.on('data', d => { err += d; });
    ch.on('error', e => { clearTimeout(timer); reject(e); });
    ch.on('close', code => { clearTimeout(timer); resolve({ code, out, err }); });
    ch.stdin.on('error', () => {});
    ch.stdin.end(input);
  });
}

export function runClaude(args, input = '', opt = {}) {
  return runBin('claude', args, input, { ...opt, envStrip: ['ANTHROPIC_API_KEY'] });
}

const NOT_FOUND = 'Claude Code is not installed on this computer. Install it (npm install -g @anthropic-ai/claude-code), then press Connect.';
const CODEX_NOT_FOUND = 'Codex is not installed on this computer. Install the Codex CLI, then press Connect.';
const GEMINI_NOT_FOUND = 'Gemini CLI is not installed on this computer. Install it (npm install -g @google/gemini-cli), run "gemini" in a terminal to sign in, then press Connect or Rescan.';
const OPENCODE_NOT_FOUND = 'OpenCode is not installed on this computer. Install OpenCode, run "opencode auth login" in a terminal, then press Connect or Rescan.';
const missing = (r) => r.code === 127 || r.code === 9009 || /not recognized|not found|ENOENT/i.test(r.err);

export async function claudeStatus(opt) {
  let r;
  try { r = await runClaude(['auth', 'status'], '', { timeout: 20000, ...opt }); } catch (e) { return { ok: false, detail: e.code === 'ENOENT' ? NOT_FOUND : 'Claude Code could not start: ' + e.message }; }
  if (missing(r)) return { ok: false, detail: NOT_FOUND };
  let j = null; try { j = JSON.parse(r.out); } catch { /* older CLI prints text */ }
  if (!j || !j.loggedIn) return { ok: false, detail: 'Not signed in. Press Connect: a browser tab opens for the Claude login. Or run "claude auth login" in a terminal.' };
  const email = j.email || j.account || [j.subscriptionType, j.authMethod].filter(Boolean).join(' · ') || '';
  const org = j.organizationName || j.organization || j.org || j.subscriptionType || '';
  return { ok: true, account: email, email: j.email || '', org };
}

export async function claudeLogin(opt) {
  try { await runClaude(['auth', 'login'], '', { timeout: 180000, ...opt }); } catch { /* status below */ }
  return claudeStatus(opt);
}

export async function claudeLogout(opt) {
  try { await runClaude(['auth', 'logout'], '', { timeout: 30000, ...opt }); } catch { /* status below */ }
  return claudeStatus(opt);
}

export async function codexStatus(opt) {
  let r;
  try { r = await runBin('codex', ['login', 'status'], '', { timeout: 20000, ...opt }); } catch (e) { return { ok: false, detail: e.code === 'ENOENT' ? CODEX_NOT_FOUND : 'Codex could not start: ' + e.message }; }
  if (missing(r)) return { ok: false, detail: CODEX_NOT_FOUND };
  let j = null; try { j = JSON.parse(r.out); } catch { /* text */ }
  const in_ = j && (j.logged_in || j.loggedIn);
  if (!in_) return { ok: false, detail: 'Not signed in. Press Connect: a browser tab opens for the Codex login. Or run "codex login" in a terminal.' };
  const email = (j && (j.email || j.account_id)) || '';
  const org = (j && (j.organizationName || j.organization || j.org)) || '';
  return { ok: true, account: email, email: (j && j.email) || '', org };
}

export async function codexLogin(opt) {
  try { await runBin('codex', ['login'], '', { timeout: 180000, ...opt }); } catch { /* status below */ }
  return codexStatus(opt);
}

export async function codexLogout(opt) {
  try { await runBin('codex', ['logout'], '', { timeout: 30000, ...opt }); } catch { /* status below */ }
  return codexStatus(opt);
}

/** Default host login runner for modelsetup: credentials stay on the host; only email/org are returned. */
export async function defaultLoginRun(provider, { signal, env } = {}) {
  const run = provider === 'codex' ? codexLogin : claudeLogin;
  const abort = new Promise((_, rej) => {
    if (!signal) return;
    if (signal.aborted) rej(new Error(provider === 'codex' ? 'Codex sign-in was cancelled.' : 'Claude sign-in was cancelled.'));
    signal.addEventListener('abort', () => rej(new Error(provider === 'codex' ? 'Codex sign-in was cancelled.' : 'Claude sign-in was cancelled.')), { once: true });
  });
  const r = await Promise.race([run({ env }), abort]);
  if (!r.ok) throw new Error(r.detail || 'Sign-in failed');
  return { email: r.email || r.account || '', org: r.org || '' };
}

export async function defaultLoginAccount(provider) {
  const r = await (provider === 'codex' ? codexStatus() : claudeStatus());
  return { email: r.ok ? (r.email || r.account || '') : null };
}

export async function defaultLoginRemove(provider) {
  await (provider === 'codex' ? codexLogout() : claudeLogout());
}

export function buildCliPrompt(system, messages) {
  const turns = (messages || []).filter(m => m && m.content), last = turns[turns.length - 1];
  const conv = turns.length > 1
    ? 'Earlier in this chat:\n' + turns.slice(0, -1).map(m => (m.role === 'assistant' ? 'Agent: ' : 'Planner: ') + m.content).join('\n') + '\n\nPlanner: ' + last.content
    : (last || {}).content || '';
  const sys = String(system || '') + TOOL_AS_TEXT;
  return { sys, conv, combined: sys + '\n\n' + conv };
}

export async function claudeChat(model, system, messages, opt) {
  if (!MODEL.test(String(model || ''))) throw new Error('Claude (login): choose a model on the Models tab');
  const dir = mkdtempSync(join(tmpdir(), 'schedmate-claude-')), file = join(dir, 'system.txt');
  try {
    const { sys, conv } = buildCliPrompt(system, messages);
    writeFileSync(file, sys);
    const r = await runClaude([...FLAGS, '--model', String(model), '--system-prompt-file', WIN ? '"' + file + '"' : file], conv, { cwd: dir, ...opt });
    if (missing(r)) throw new Error(NOT_FOUND);
    let j = null; try { j = JSON.parse(r.out); } catch { /* not JSON */ }
    if (!j || j.is_error || typeof j.result !== 'string') throw new Error('Claude (login): ' + String((j && j.result) || r.err || r.out || 'no answer (exit ' + r.code + ')').trim().slice(0, 200));
    return parseChatResponse('openai', { choices: [{ message: { content: j.result } }] });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

export async function codexChat(model, system, messages, opt) {
  const m = String(model || '').trim();
  if (m && !MODEL.test(m)) throw new Error('ChatGPT (Codex login): choose a valid model on the Models tab');
  const dir = mkdtempSync(join(tmpdir(), 'schedmate-codex-')), outFile = join(dir, 'last.txt');
  try {
    const { combined } = buildCliPrompt(system, messages);
    const args = ['exec', '--sandbox', 'read-only', '--skip-git-repo-check', '--output-last-message', WIN ? '"' + outFile + '"' : outFile];
    if (m) args.push('--model', m);
    args.push('-');
    const r = await runBin('codex', args, combined, { cwd: dir, envStrip: ['OPENAI_API_KEY'], ...opt });
    if (missing(r)) throw new Error(CODEX_NOT_FOUND);
    let text = '';
    if (existsSync(outFile)) { try { text = readFileSync(outFile, 'utf8').trim(); } catch { /* fallback to stdout */ } }
    if (!text) text = String(r.out || '').trim();
    if (r.code !== 0 && !text) throw new Error('ChatGPT (Codex login): ' + String(r.err || r.out || 'no answer (exit ' + r.code + ')').trim().slice(0, 200));
    if (!text) throw new Error('ChatGPT (Codex login): empty answer (exit ' + r.code + ')');
    return parseChatResponse('openai', { choices: [{ message: { content: text } }] });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

export async function geminiStatus(opt = {}) {
  let r;
  try { r = await runBin('gemini', ['--version'], '', { timeout: 15000, ...opt }); } catch (e) { return { ok: false, detail: e.code === 'ENOENT' ? GEMINI_NOT_FOUND : 'Gemini CLI could not start: ' + e.message }; }
  if (missing(r)) return { ok: false, detail: GEMINI_NOT_FOUND };
  const credsPath = opt.credsPath || join(opt.home || homedir(), '.gemini', 'oauth_creds.json');
  const hasCreds = opt.existsImpl ? opt.existsImpl(credsPath) : existsSync(credsPath);
  if (!hasCreds) return { ok: false, detail: 'Not signed in. Run "gemini" in a terminal to complete Google sign-in, then press Rescan.' };
  return { ok: true, account: 'Google OAuth (~/.gemini)', email: '' };
}

export async function geminiChat(model, system, messages, opt) {
  const m = String(model || '').trim();
  if (m && !MODEL.test(m)) throw new Error('Gemini CLI (login): choose a valid model on the Models tab');
  const dir = mkdtempSync(join(tmpdir(), 'schedmate-gemini-'));
  try {
    const { combined } = buildCliPrompt(system, messages);
    const args = ['--output-format', 'json'];
    if (m) args.push('-m', m);
    args.push('-p', '');
    const r = await runBin('gemini', args, combined, { cwd: dir, envStrip: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'], ...opt });
    if (missing(r)) throw new Error(GEMINI_NOT_FOUND);
    let j = null; try { j = JSON.parse(r.out); } catch { /* plain text fallback */ }
    const text = j ? String(j.response ?? j.result ?? j.text ?? '').trim() : String(r.out || '').trim();
    if ((j && j.error) || (r.code !== 0 && !text)) throw new Error('Gemini CLI (login): ' + String((j && j.error && (j.error.message || j.error)) || r.err || r.out || 'no answer (exit ' + r.code + ')').trim().slice(0, 200));
    if (!text) throw new Error('Gemini CLI (login): empty answer (exit ' + r.code + ')');
    return parseChatResponse('openai', { choices: [{ message: { content: text } }] });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

const OPENCODE_MODEL = /^[A-Za-z0-9._:/[\]-]{1,120}$/;

function parseOpencodeCreds(text) {
  const clean = String(text || '').replace(/\u001b\[[0-9;]*m/g, '');
  const rows = [];
  for (const line of clean.split(/\r?\n/)) {
    const b = line.match(/^\s*[●•]\s+(.+?)\s+(\S+)\s*$/);
    if (b) rows.push({ provider: b[1], type: b[2] });
  }
  if (rows.length) return rows;
  let inCreds = false;
  for (const line of clean.split(/\r?\n/)) {
    if (/^\s*Credentials\s*$/i.test(line)) { inCreds = true; continue; }
    if (!inCreds) continue;
    if (!line.trim()) { if (rows.length) break; continue; }
    const m = line.trim().match(/^(\S+)\s+(\S+)\s*$/);
    if (m) rows.push({ provider: m[1], type: m[2] });
  }
  return rows;
}

export async function opencodeStatus(opt = {}) {
  let r;
  try { r = await runBin('opencode', ['auth', 'list'], '', { timeout: 15000, ...opt }); } catch (e) { return { ok: false, detail: e.code === 'ENOENT' ? OPENCODE_NOT_FOUND : 'OpenCode could not start: ' + e.message }; }
  if (missing(r)) return { ok: false, detail: OPENCODE_NOT_FOUND };
  const creds = parseOpencodeCreds(r.out || '');
  if (!creds.length) return { ok: false, detail: 'No OpenCode credentials found. Run "opencode auth login" in a terminal, then press Rescan.' };
  return { ok: true, account: creds.map(c => c.provider).slice(0, 3).join(', '), email: '' };
}

function parseOpencodeOutput(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const parts = [];
  for (const line of s.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || !t.startsWith('{')) continue;
    try {
      const j = JSON.parse(t);
      if (j.type === 'text' && j.part && typeof j.part.text === 'string') parts.push(j.part.text);
      else if (typeof j.text === 'string') parts.push(j.text);
      else if (typeof j.result === 'string') parts.push(j.result);
    } catch { /* ignore non-JSON line */ }
  }
  return parts.length ? parts.join('').trim() : s;
}

export async function opencodeChat(model, system, messages, opt) {
  const m = String(model || '').trim();
  if (m && !OPENCODE_MODEL.test(m)) throw new Error('OpenCode (login): choose a valid model id on the Models tab');
  const dir = mkdtempSync(join(tmpdir(), 'schedmate-opencode-'));
  try {
    const { combined } = buildCliPrompt(system, messages);
    const args = ['run', '--format', 'json'];
    if (m) args.push('-m', m);
    const r = await runBin('opencode', args, combined, { cwd: dir, ...opt });
    if (missing(r)) throw new Error(OPENCODE_NOT_FOUND);
    const text = parseOpencodeOutput(r.out);
    if (r.code !== 0 && !text) throw new Error('OpenCode (login): ' + String(r.err || r.out || 'no answer (exit ' + r.code + ')').trim().slice(0, 200));
    if (!text) throw new Error('OpenCode (login): empty answer (exit ' + r.code + ')');
    return parseChatResponse('openai', { choices: [{ message: { content: text } }] });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
