// Agent memory wired into the chat (agent/memoryChat.js memFor / memRecordFor from state/agentChat.js, state/agent.js agentPush, models.js buildGrounding) on the
// headless App (agent-harness.mjs): Accept and Reject are recorded, a later similar request shows "Earlier on similar projects" with memory
// references, the model grounding gets the EARLIER ON SIMILAR PROJECTS block, and a memory failure never breaks the chat. No DOM, no client data.
import { fileURLToPath } from 'node:url';
import { loadKit } from './agent-harness.mjs';
import { buildGrounding } from '../src/agent/models.js';

let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && got !== undefined ? '  → ' + got : '')); if (!c) fails++; };

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (f, ms, ...a) => realTimeout(f, Math.min(ms || 0, 1), ...a); // agentReply keeps the log on screen up to 1.8 s

const MEM = fileURLToPath(new URL('../src/agent/memory/index.js', import.meta.url)).split('\\').join('/'); // the kit bundles its own copy of the memory singleton: read the counts from that copy
const { makeApp, E, MEMORY, mixin, historyActions, memFor } = await loadKit({ extra: `export * as MEMORY from ${JSON.stringify(MEM)};
export { memFor } from ${JSON.stringify(MEM.replace('memory/index.js', 'memoryChat.js'))};
export { historyActions } from ${JSON.stringify(MEM.replace('agent/memory/index.js', 'state/history.js'))};` });
const { memoryStats, resetMemory } = MEMORY;
const mk = () => {
  resetMemory(); store.clear();
  const app = makeApp(E.datasets.construction(), { startDate: '2024-07-01' });
  app.agentAnalysis = async () => null;
  app.state.agent.chatMode = 'agent';
  app.undos = []; app.snapUndo = (label) => app.undos.push(label);
  return app;
};
const ask = async (app, q) => { const n = app.state.agent.msgs.length; await app.agentSend(q); return app.state.agent.msgs.slice(n).filter(m => m.role === 'agent'); };
const pending = (app) => [...app.state.agent.msgs].reverse().find(m => m.proposal && m.proposal.status === 'pending');
const Q = 'Add 20% to the duration of all #Piling activities';

console.log('Accept and Reject are recorded');
{
  const app = mk();
  ok(memoryStats().learned === 0, 'a fresh store has no learned memory');
  await ask(app, Q);
  const m = pending(app);
  ok(!!m, 'the request makes a pending proposal');
  app.agentDecide(m.t, true);
  const s = memoryStats();
  ok(s.byOutcome.accepted === 1 && s.learned === 1, 'Accept records one accepted memory', JSON.stringify(s.byOutcome));
  await ask(app, 'Add 3 days lag after every #Piling activity');
  app.agentDecide(pending(app).t, false);
  ok(memoryStats().byOutcome.rejected === 1, 'Reject records one rejected memory', JSON.stringify(memoryStats().byOutcome));
}

console.log('A similar request shows the earlier edit');
{
  const app = mk();
  await ask(app, Q);
  app.agentDecide(pending(app).t, true);
  app._agentTurn = null;
  const mem = memFor(app, app.project, 'Add 25% to the duration of all #Piling activities');
  ok(mem.length >= 1 && mem.some(h => h.source !== 'seed'), 'recall returns the accepted edit of this project class', mem.map(h => h.source).join());
  const replies = await ask(app, 'Add 25% to the duration of all #Piling activities');
  const r = replies.find(x => x.proposal);
  ok(!!r && /Earlier on similar projects/.test(r.text) && (r.refs || []).some(f => f.kind === 'memory'), 'the proposal reply names the earlier edits and carries memory references', r && r.text.slice(0, 80));
}

console.log('Undo marks the memory undone');
{
  const app = mk();
  mixin(app, historyActions); app.snapUndo = function (label) { this.histSnap(label); }; // the real undo timeline (state/history.js) instead of the harness stub
  await ask(app, Q);
  app.agentDecide(pending(app).t, true);
  ok(memoryStats().byOutcome.accepted === 1, 'Accept is recorded first', JSON.stringify(memoryStats().byOutcome));
  app.histUndo();
  const o = memoryStats().byOutcome;
  ok(o.undone === 1 && !o.accepted, 'Undo of the Accept turns the memory into undone', JSON.stringify(o));
}

console.log('The model grounding carries the block');
{
  const g = buildGrounding({ project: mk().project, message: Q, memory: ['2026-10-12 · multiply_duration · +20 % piling → 130d → 124d'] });
  ok(/--- EARLIER ON SIMILAR PROJECTS ---\n.*piling/.test(g.system), 'EARLIER ON SIMILAR PROJECTS is in the system prompt');
  ok(!/EARLIER ON SIMILAR PROJECTS/.test(buildGrounding({ project: mk().project, message: Q }).system), 'no memory, no block');
}

console.log('A memory failure never breaks the chat');
{
  const app = mk();
  globalThis.localStorage = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem() {} };
  resetMemory();
  await ask(app, Q);
  const m = pending(app);
  ok(!!m, 'the proposal still comes with storage blocked');
  app.agentDecide(m.t, true);
  ok(m && app.state.agent.msgs.some(x => x.proposal && x.proposal.status === 'accepted'), 'Accept still applies with storage blocked');
}

if (fails) { console.log('\n' + fails + ' check(s) failed'); process.exit(1); }
console.log('\nagent-memory-wire suite passed');
