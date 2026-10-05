// "Claude (login)" provider: the chat answers through the Claude Code CLI installed on this computer, signed in with the
// user's own Claude account (`claude auth login`), so no API key is stored. Server side only (modelsetup.mjs), and only
// for requests from this computer. The CLI runs with no tools, no MCP servers, no user or project settings and an empty
// working directory: it can only write text. The model cannot call propose_edits as a tool here, so the brief asks for
// the arguments as JSON and models.js parseChatResponse reads them (the same path as a router that answers in content).
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseChatResponse, TOOL } from './src/agent/models.js';

const WIN = process.platform === 'win32';
const MODEL = /^[A-Za-z0-9._[\]-]{1,60}$/; // the only request value that reaches the command line
// the tool schema goes in the brief: without it the model has to guess the operation names and their fields
const TOOL_AS_TEXT = '\n\nYou have no tool calling here. To call propose_edits, answer with ONLY its arguments as one JSON object, for example {"op":"set_duration","value":5,"activity_ids":["A7"]}, and nothing else. The tool:\n' + JSON.stringify(TOOL.function);
const FLAGS = ['-p', '--output-format', 'json', '--restricted', '--strict-mcp-config', '--tools', '', '--disable-slash-commands', '--no-session-persistence'];

export const isLoopback = (req) => /^(::1|::ffff:127\.|127\.)/.test((req.socket && req.socket.remoteAddress) || '');

/** Runs `claude <args>` with `input` on stdin. -> { code, out, err }. The arguments are fixed flags, a checked model id and paths made here. */
export function runClaude(args, input = '', { timeout = 120000, cwd = tmpdir(), spawnImpl = spawn } = {}) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env }; delete env.ANTHROPIC_API_KEY; // the login, never a key that happens to be in the environment
    let ch;
    try { // Windows: claude is an npm .cmd shim, which only a shell starts; the line is built here from fixed flags, a checked model id and our own path
      ch = WIN ? spawnImpl('claude ' + args.map(a => a || '""').join(' '), [], { cwd, env, shell: true, windowsHide: true }) : spawnImpl('claude', args, { cwd, env });
    } catch (e) { return reject(e); }
    let out = '', err = '';
    const timer = setTimeout(() => { ch.kill(); reject(new Error('Claude Code did not answer in ' + Math.round(timeout / 1000) + ' s')); }, timeout);
    ch.stdout.on('data', d => { out += d; }); ch.stderr.on('data', d => { err += d; });
    ch.on('error', e => { clearTimeout(timer); reject(e); });
    ch.on('close', code => { clearTimeout(timer); resolve({ code, out, err }); });
    ch.stdin.on('error', () => { /* the process ended before it read the prompt: close reports it */ });
    ch.stdin.end(input);
  });
}

const NOT_FOUND = 'Claude Code is not installed on this computer. Install it (npm install -g @anthropic-ai/claude-code), then press Connect.';
const missing = (r) => r.code === 127 || r.code === 9009 || /not recognized|not found|ENOENT/i.test(r.err);

/** -> { ok, detail?, account? } : installed and signed in. */
export async function claudeStatus(opt) {
  let r;
  try { r = await runClaude(['auth', 'status'], '', { timeout: 20000, ...opt }); } catch (e) { return { ok: false, detail: e.code === 'ENOENT' ? NOT_FOUND : 'Claude Code could not start: ' + e.message }; }
  if (missing(r)) return { ok: false, detail: NOT_FOUND };
  let j = null; try { j = JSON.parse(r.out); } catch { /* an older CLI prints text */ }
  if (!j || !j.loggedIn) return { ok: false, detail: 'Not signed in. Press Connect: a browser tab opens for the Claude login. Or run "claude auth login" in a terminal.' };
  return { ok: true, account: [j.subscriptionType, j.authMethod].filter(Boolean).join(' · ') };
}

/** Starts `claude auth login`, which opens the browser for the sign-in. Resolves when the CLI ends (signed in, or given up after 3 minutes). */
export async function claudeLogin(opt) {
  try { await runClaude(['auth', 'login'], '', { timeout: 180000, ...opt }); } catch { /* the status below says what is true */ }
  return claudeStatus(opt);
}

/** One chat call -> { toolArgs, text } (the contract of models.js callModel). */
export async function claudeChat(model, system, messages, opt) {
  if (!MODEL.test(String(model || ''))) throw new Error('Claude (login): choose a model on the Models tab');
  const dir = mkdtempSync(join(tmpdir(), 'schedmate-claude-')), file = join(dir, 'system.txt');
  try {
    writeFileSync(file, String(system || '') + TOOL_AS_TEXT);
    const turns = (messages || []).filter(m => m && m.content), last = turns[turns.length - 1];
    const prompt = turns.length > 1 ? 'Earlier in this chat:\n' + turns.slice(0, -1).map(m => (m.role === 'assistant' ? 'Agent: ' : 'Planner: ') + m.content).join('\n') + '\n\nPlanner: ' + last.content : (last || {}).content || '';
    const r = await runClaude([...FLAGS, '--model', String(model), '--system-prompt-file', WIN ? '"' + file + '"' : file], prompt, { cwd: dir, ...opt });
    if (missing(r)) throw new Error(NOT_FOUND);
    let j = null; try { j = JSON.parse(r.out); } catch { /* not JSON: an error text */ }
    if (!j || j.is_error || typeof j.result !== 'string') throw new Error('Claude (login): ' + String((j && j.result) || r.err || r.out || 'no answer (exit ' + r.code + ')').trim().slice(0, 200));
    return parseChatResponse('openai', { choices: [{ message: { content: j.result } }] });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
