// Runs inside the sandbox child process (started by sandbox.mjs with `node --permission`: no file, child-process or worker access).
// The agent's code runs in a vm context that has only `api.<name>(...)` and `fetchText(url)`, both answered by the parent over IPC.
import vm from 'node:vm';

let seq = 0;
const pending = new Map();
const call = (fn, args) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); process.send({ t: 'call', id, fn, args }); });
process.on('message', async (m) => {
  if (m.t === 'reply') { const p = pending.get(m.id); pending.delete(m.id); if (p) (m.error ? p.reject(new Error(m.error)) : p.resolve(JSON.stringify(m.value === undefined ? null : m.value))); return; }
  if (m.t !== 'run') return;
  const sandbox = {};
  vm.createContext(sandbox, { codeGeneration: { strings: false, wasm: false } });
  // the wrappers are built inside the context, so the code never holds a function of this realm except the one hidden primitive
  sandbox.__call = (fn, args) => call(String(fn), JSON.parse(args));
  // async wrappers made inside the context: results are in-context promises, and a host value arrives as a JSON string parsed in the context (no outer-realm object), a host error is rethrown as an in-context Error
  const boot = new vm.Script(`(() => { const c = __call; delete globalThis.__call;
    const go = async (n, a) => { try { return JSON.parse(await c(n, JSON.stringify(a))); } catch (e) { throw new Error(String(e && e.message)); } };
    globalThis.api = Object.freeze(Object.fromEntries(${JSON.stringify(m.apis)}.map(n => [n, (...a) => go(n, a)])));
    globalThis.fetchText = (u) => go('fetchText', [String(u)]); })()`);
  try {
    boot.runInContext(sandbox);
    const run = new vm.Script('(async () => {\n' + m.code + '\n})()');
    const done = run.runInContext(sandbox, { timeout: m.timeoutMs }); // the synchronous part is cut off by the vm timeout
    const value = await done;
    process.send({ t: 'done', value: JSON.parse(JSON.stringify(value === undefined ? null : value)) });
  } catch (e) { process.send({ t: 'done', error: String((e && e.message) || e).slice(0, 500) }); }
  process.exit(0);
});
process.send({ t: 'ready' });
