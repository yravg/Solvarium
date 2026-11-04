// A1 turn traces (docs/roadmap/skedy-agentic.md): row builder, opt-in ring buffer, outcome update, JSONL export.
import * as E from '../src/engine/engine.js';
import * as A from '../src/agent/agent.js';
import { createTraces, traceRow, CAP } from '../src/agent/traces.js';

let fail = 0;
const check = (name, cond, got) => { if (!cond) fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${got !== undefined ? '  → ' + got : ''}`); };
const mem = () => { const m = new Map(); return { m, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

// scripted chat turns on the construction demo
const p = E.buildConstruction();
const turns = ['Delay #' + p.activities[3].name + ' by 5 days', 'hello there'];
const rows = turns.map((msg, i) => {
  const r = A.resolveEditIntent(p, msg, null, null, {});
  return traceRow({ ts: 1000 + i, sessionId: 's1', message: msg, intentKind: r.kind, args: null, proposal: r.ok ? r.proposal : null, mode: 'rules', elapsedMs: 12 });
});
check('edit turn: intent kind, rule path, digest', rows[0].intent !== 'unknown' && rows[0].path === 'rule' && rows[0].proposal && rows[0].proposal.editCount >= 1 && rows[0].outcome === 'none', JSON.stringify(rows[0]));
check('chat turn: no proposal', rows[1].intent === 'unknown' && rows[1].proposal === null, rows[1].intent);
const mr = traceRow({ ts: 1, sessionId: 's1', message: 'x', intentKind: 'set_duration', args: { days: 3 }, proposal: null, mode: 'llm:anthropic/claude-x', elapsedMs: 5 });
check('model path keeps via + args', mr.path === 'model' && mr.via === 'anthropic' && mr.args.days === 3, mr.via);

// sanitize
const s = traceRow({ ts: 1, sessionId: 's', message: 'mail Enrico at boss@client.com, file E:\\devSchedule\\x.xer', mode: 'rules' });
check('sanitize strips names, email, paths', !/Enrico|client\.com|devSchedule/.test(s.message), s.message);

// off writes nothing
{ const st = mem(); const T = createTraces(st); T.record(rows[0]); check('off by default writes nothing', !T.on() && st.m.size === 0, st.m.size); }

// on: record, outcome, cap, export
{
  const st = mem(); const T = createTraces(st); T.setOn(true);
  T.record(rows[0]); T.outcome(rows[0].proposal.id, 'accept');
  check('outcome updates the turn', T.list()[0].outcome === 'accept');
  for (let i = 0; i < CAP + 20; i++) T.record({ ...rows[1], ts: i });
  check('ring caps at 5000', CAP === 5000 && T.list().length === CAP, T.list().length);
  const back = T.jsonl().trim().split('\n').map(l => JSON.parse(l));
  check('JSONL round-trips', back.length === CAP && JSON.stringify(back) === JSON.stringify(T.list()));
  T.setOn(false); T.record(rows[1]); check('off after on stops recording', T.list().length === CAP);
}
// broken storage never throws
{ const T = createTraces({ getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } }); let ok = true; try { T.setOn(true); T.record(rows[0]); T.list(); } catch { ok = false; } check('storage errors swallowed', ok); }

console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
