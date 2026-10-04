// Agent sandbox (SEC-007, AST-008 base): run agent-written JavaScript with no ambient authority.
//   runSandboxed({ code, api, allowHosts, timeoutMs, memoryMb, fetchImpl }) -> { ok, value } | { ok: false, error, killed? }
// - the code runs in a child process started with `node --permission` (no file system, child process or worker access),
//   an empty environment, a heap cap, and a hard wall-clock kill (timeoutMs); a vm context inside it exposes only
//   `api.<name>(...)` and `fetchText(url)`; eval / new Function are off in that context
// - `api` is an object of host-side functions the CALLER binds to one tenant's data: the sandbox holds no tenant data and
//   cannot reach another tenant's. Arguments and results cross as JSON.
// - network: the code has no network of its own; `fetchText` goes through the parent, https only, host must be in `allowHosts`
//   (exact match), 1 MB cap. Node 24 `--permission` does not gate sockets, so the runner closes them itself before the code runs
//   (sandboxRunner.mjs, a JavaScript layer); the hard block is Node 25+ without `--allow-net` or no egress at the container. Keep the host list short.
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RUNNER = fileURLToPath(new URL('./sandboxRunner.mjs', import.meta.url));
const MAX_FETCH = 1 << 20;

export function runSandboxed({ code, api = {}, allowHosts = [], timeoutMs = 2000, memoryMb = 64, fetchImpl = (...a) => fetch(...a) }) {
  return new Promise((resolve) => {
    let settled = false, timer = null;
    const child = fork(RUNNER, [], { execArgv: ['--permission', '--allow-fs-read=' + RUNNER, '--max-old-space-size=' + memoryMb], env: {}, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    const finish = (r) => { if (settled) return; settled = true; clearTimeout(timer); child.kill('SIGKILL'); resolve(r); };
    timer = setTimeout(() => finish({ ok: false, error: 'Stopped: the run used its ' + timeoutMs + ' ms.', killed: true }), timeoutMs + 500);
    const hosts = new Set(allowHosts.map(h => String(h).toLowerCase()));
    const handlers = { ...api, async fetchText(url) {
      let u; try { u = new URL(url); } catch { throw new Error('Not a URL.'); }
      if (u.protocol !== 'https:' || !hosts.has(u.hostname.toLowerCase())) throw new Error('Network access to ' + u.hostname + ' is not allowed.');
      const r = await fetchImpl(u.toString(), { redirect: 'error' });
      const text = await r.text();
      if (text.length > MAX_FETCH) throw new Error('The answer is too large.');
      return text;
    } };
    child.on('message', async (m) => {
      if (m.t === 'ready') return child.send({ t: 'run', code: String(code), apis: Object.keys(api), timeoutMs });
      if (m.t === 'done') return finish(m.error ? { ok: false, error: m.error } : { ok: true, value: m.value });
      if (m.t === 'call') {
        let reply;
        try { if (!Object.hasOwn(handlers, m.fn)) throw new Error('Unknown function ' + m.fn); reply = { t: 'reply', id: m.id, value: await handlers[m.fn](...m.args) }; }
        catch (e) { reply = { t: 'reply', id: m.id, error: String((e && e.message) || e) }; }
        if (!settled) child.send(reply);
      }
    });
    child.on('exit', (c) => finish({ ok: false, error: c === 134 || c === null ? 'Stopped: the run ran out of memory.' : 'The sandbox stopped (exit ' + c + ').', killed: true }));
    child.on('error', (e) => finish({ ok: false, error: 'The sandbox could not start: ' + e.message }));
  });
}
