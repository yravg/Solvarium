// PLG-021: JS commands of an extension in the skill sandbox worker (node worker_threads stand-in, scripts/lib-skill-worker.mjs) with the sol
// SDK in place of ctx. A JS command reads and proposes (a proposal card, nothing written); with schedule:write a transaction is one commit;
// network, storage and eval are refused; the guard's tiers hold (a hook run cannot propose); a runaway command stops at its budget; the
// palette descriptor of a JS command runs it.   node scripts/test-plg-jscmd.mjs
import * as E from '../src/engine/engine.js';
import { runJsCommand, runJsCommandInApp, JS_BUDGET_MS } from '../src/plugins/jsCommand.js';
import { validateManifest } from '../src/plugins/manifest.js';
import { descriptorsOf } from '../src/plugins/runtime.js';
import { makeApi } from '../src/workspace/api.js';
import { nodeSkillWorker } from './lib-skill-worker.mjs';
import { addStrings } from '../src/i18n/index.js';
import PLG from '../src/i18n/ws/plg.json' with { type: 'json' };
addStrings(PLG);

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, key: i => Object.keys(m)[i] ?? null, get length() { return Object.keys(m).length; } }; };
globalThis.localStorage = memStore();

const stubApp = () => {
  const P = E.buildConstruction();
  return { E, project: P, baseline: E.solveCPM(P), commits: [], replies: [], toasts: [], state: { startDate: '2024-07-15', tab: 'gantt', role: 'planner', selection: null },
    setState(p) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); }, toastUndo(t) { this.toasts.push(t); },
    wsCommit(p, label) { this.project = p; this.baseline = E.solveCPM(p); this.commits.push(label); return { ok: true }; },
    wsSetExt(id, data, label) { this.project = { ...this.project, ext: { ...(this.project.ext || {}), [id]: data } }; this.commits.push(label); return { ok: true }; },
    attachProposalImpact: (p) => p, agentReply(m) { this.replies.push(m); } };
};
const enc = (s) => new TextEncoder().encode(s);
const recOf = (code, scopes = ['schedule:read', 'schedule:propose']) => {
  const manifest = { key: 'acme.tags', name: 'Tags', version: '1.0.0', apps: ['solvarium'], author: { name: 'Acme Planning' }, scopes,
    commands: [{ id: 'tag', name: 'Tag the longest', kind: 'js', file: 'tag.js', placements: [{ at: 'palette' }] }] };
  return { key: manifest.key, version: manifest.version, enabled: true, manifest, files: { 'tag.js': enc(code) } };
};
const run = (app, code, o = {}) => runJsCommand(app, recOf(code, o.scopes), 'tag', { spawn: nodeSkillWorker, audit: () => {}, ...o }).promise;

// ---------- a JS command reads and proposes ----------
const PROPOSE = `
const acts = await sol.activities.list();
const crit = new Set(await sol.cpm.critical());
const top = acts.filter(a => crit.has(a.id)).sort((a, b) => b.dur - a.dur || (a.id < b.id ? -1 : 1))[0];
const ctx = await sol.context();
await sol.changes.propose({ label: 'Shorten ' + top.id, edits: [{ activityId: top.id, field: 'duration', after: top.dur - 1 }] });
return { id: top.id, dur: top.dur, ext: ctx.extension.key };`;
ok(validateManifest(recOf(PROPOSE).manifest, { files: recOf(PROPOSE).files }).ok, 'the sample manifest is valid');
{
  const app = stubApp(), out = await run(app, PROPOSE);
  ok(out.ok && out.status === 'done' && out.result && out.result.ext === 'acme.tags', 'the command ran in the worker | ' + JSON.stringify(out).slice(0, 200));
  ok(app.replies.length === 1 && app.replies[0].proposal && app.replies[0].proposal.edits[0].activityId === out.result.id, 'it proposed: one proposal card');
  ok(app.commits.length === 0, 'a proposal writes nothing');
  ok(out.calls.map(c => c.method).join() === 'activities.list,cpm.critical,changes.propose' && out.calls.every(c => c.ok), 'every sol call went through the guard | ' + out.calls.map(c => c.method).join());
  ok(JS_BUDGET_MS === 30000, '30 s default budget');
}

// ---------- refused: network, storage, eval, the guard ----------
{
  const app = stubApp();
  const g = await run(app, `return [typeof fetch, typeof XMLHttpRequest, typeof WebSocket, typeof EventSource, typeof indexedDB, typeof localStorage, typeof sessionStorage, typeof caches, typeof BroadcastChannel, typeof Worker, typeof require, typeof process, typeof ctx].join();`);
  ok(g.ok && g.result.split(',').every(t => t === 'undefined'), 'no network, storage, worker or node globals in the command, and no ctx | ' + g.result);
  const f = await run(app, `await fetch('http://127.0.0.1:9/leak'); return 'sent';`);
  ok(!f.ok && /fetch is not a function/.test(f.error), 'fetch refused | ' + f.error);
  for (const [code, what] of [[`return eval('1+1');`, 'eval'], [`return new Function('return 1')();`, 'Function'], [`return (await import('node:fs')).readFileSync;`, 'dynamic import'], [`return [].constructor.constructor('return this')();`, 'constructor access'], [`return globalThis.fetch;`, 'global object access'], [`self.postMessage({ type: 'done', result: 1 });`, 'global object access']]) {
    const r = await run(app, code);
    ok(!r.ok && r.error.includes('does not allow ' + what), what + ' refused | ' + r.error);
  }
  // review bypasses: a comment-split import, the Function constructor by a computed key, string code in a timer
  const imp = await run(app, `return (await import/**/("node:os")).platform();`);
  ok(!imp.ok && imp.error.includes('does not allow dynamic import'), 'comment-split dynamic import refused | ' + imp.error);
  for (const code of [`return [].filter['constr'+'uctor']('return this')();`, `return Object.getPrototypeOf(async () => {})['constr'+'uctor']('return 1')();`, `const k = 'constr' + 'uctor'; return (function* () {})[k]('return 1')().next();`]) {
    const r = await run(app, code);
    ok(!r.ok && /not a function/.test(r.error), 'Function by a computed key refused | ' + (r.error || JSON.stringify(r.result)));
  }
  const tm = await run(app, `setTimeout('1'); return 'ran';`);
  ok(!tm.ok && /takes a function/.test(tm.error), 'string code in setTimeout refused | ' + tm.error);
  const nv = await run(app, `return [typeof navigator, typeof WebTransport, typeof WebSocketStream, typeof fetchLater].join();`);
  ok(nv.ok && nv.result.split(',').every(t => t === 'undefined'), 'navigator (storage, OPFS), WebTransport, WebSocketStream, fetchLater removed | ' + nv.result);
  const s = await run(app, `await sol.storage.device.set('k', 1); return 1;`);
  ok(!s.ok && /^SCOPE_DENIED/.test(s.error), 'sol storage without its scope -> SCOPE_DENIED | ' + s.error);
  const w = await run(app, `await sol.changes.transaction('x', (tx) => tx.activities.update('A4', { dur: 1 })); return 1;`);
  ok(!w.ok && /^SCOPE_DENIED/.test(w.error) && app.commits.length === 0, 'commit without schedule:write -> SCOPE_DENIED, nothing written');
  const hook = await run(app, PROPOSE, { by: 'hook' });
  ok(!hook.ok && /^SCOPE_DENIED/.test(hook.error) && app.replies.length === 0, 'a hook run stops at T0: its proposal is refused | ' + hook.error);
}

// ---------- schedule:write: one transaction, one commit ----------
{
  const app = stubApp();
  const out = await run(app, `await sol.changes.transaction('Tag', (tx) => { tx.activities.update('A4', { name: 'Site clearing (tagged)' }); tx.activities.update('A5', { dur: 3 }); }); return (await sol.activities.get('A4')).name;`, { scopes: ['schedule:read', 'schedule:write'] });
  ok(out.ok && out.result === 'Site clearing (tagged)' && app.commits.length === 1 && app.project.activities.find(a => a.id === 'A5').dur === 3, 'transaction from a JS command = one commit | ' + JSON.stringify(out).slice(0, 160));
  app.state.role = 'viewer';
  const v = await run(app, `await sol.changes.transaction('Tag', (tx) => tx.activities.update('A5', { dur: 9 })); return 1;`, { scopes: ['schedule:read', 'schedule:write'] });
  ok(!v.ok && /^VIEWER/.test(v.error) && app.commits.length === 1, 'a viewer running the command cannot commit');
}

// ---------- budget and cancel ----------
{
  const app = stubApp();
  const t0 = Date.now(), out = await run(app, `for (;;) {}`, { budgetMs: 200, graceMs: 50 });
  ok(out.status === 'budget' && !out.ok && Date.now() - t0 < 3000, 'a runaway command stops at its budget (' + (Date.now() - t0) + ' ms)');
  const r = runJsCommand(app, recOf(`await new Promise(r => setTimeout(r, 5000)); return 1;`), 'tag', { spawn: nodeSkillWorker, audit: () => {} });
  setTimeout(() => r.cancel(), 50);
  ok((await r.promise).status === 'cancelled', 'cancel stops the worker');
  const missing = await runJsCommand(app, recOf(PROPOSE), 'nope').promise;
  ok(!missing.ok && /no JS command nope/.test(missing.error), 'an unknown command id is an error');
}

// ---------- the palette descriptor ----------
{
  const rec = recOf(PROPOSE), ds = descriptorsOf(rec);
  const d = ds.find(x => x.id === 'x:acme.tags:tag');
  ok(d && typeof d.open === 'function' && !d.load && d.ext.command === 'tag' && d.name === 'Tag the longest', 'a JS command with a palette placement is an action descriptor');
  const app = stubApp(), api = makeApi(app);
  const out = await runJsCommandInApp(api, rec, rec.manifest.commands[0]); // no Web Worker in plain node: the failure is shown, not hidden
  ok(!out.ok && app.toasts.some(t => /Tags: .*Web Worker/.test(t)), 'without a worker the palette action shows the error | ' + app.toasts.join());
}

console.log(`plg-jscmd: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
