// Contract of src/agent/pageAgent.js (the "Do it" page agent, port of Clausarium F308 2f2eea0b + db0f4607; its own source carries no
// comment lines because of the comment-lines ratchet, so it is written down here):
//   snapshotPage -> {snap:{screen, title, text, elements:[{ref e1..eN, role, name, value, state}], screens:[{id, name}]}, refs}
//     visible controls only; SKIP (the assist, the AI cursor, proposal cards, the Gantt canvas and table, grid cells,
//     data-pa-skip) and every BLOCK name are never listed; text = visible headings and labels only, never cell data.
//   one step: buildPrompt -> the model -> parseAction = ONE checked action (click/type/select/press/scroll/wait/done/ask/open).
//     A BLOCK name (accept, apply, undo, redo, level, optimise, commit, import, delete, publish, send, save to P6, ...) comes
//     back as {type:'ask', blocked:true} with no ref; a RISKY name sets needs_confirm (Allow / Stop); readOnly (viewer) turns
//     type/select/risky clicks into ask; open takes only a listed screen id.
//   runPageAgent: at most MAX_STEPS=15 steps, re-checks every server answer with parseAction, guardElement re-checks the live
//     element, Stop (AbortSignal) always ends the run. storeStep: hosted -> POST /api/page-agent/step (server/pageAgent.mjs,
//     routes/pageagent.rs: role gate, egress and limit of /api/ai/chat); dev/local CLI and browser -> the model store's chat.
// Page agent "Do it" pure core (src/agent/pageAgent.js): roleOf, cleanName, stateOf, describeAction, the block list,
// the confirm list, parseAction and readStep against scripts/page-agent-cases.json (the Rust port runs the same file),
// buildPrompt, and server/pageAgent.mjs (role gate, the provider path, the block list on the server side).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  roleOf, cleanName, stateOf, describeAction, isBlockedName, isRiskyName, parseAction, readStep, buildPrompt, firstObject,
  SNAP_LIMIT, MAX_STEPS,
} from '../src/agent/pageAgent.js';

const here = dirname(fileURLToPath(import.meta.url));
const C = JSON.parse(readFileSync(join(here, 'page-agent-cases.json'), 'utf8'));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ': got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b));

// roleOf / cleanName / stateOf / describeAction
eq(roleOf('button'), 'button', 'roleOf button');
eq(roleOf('input', 'checkbox'), 'checkbox', 'roleOf checkbox');
eq(roleOf('input', null), 'textbox', 'roleOf input default');
eq(roleOf('input', 'search'), 'searchbox', 'roleOf search');
eq(roleOf('div', null, 'tab extra'), 'tab', 'roleOf role attr wins');
eq(roleOf('div'), 'generic', 'roleOf generic');
eq(roleOf('select'), 'combobox', 'roleOf select');
eq(cleanName('  a \n b  '), 'a b', 'cleanName collapses');
eq(cleanName('x'.repeat(100)).length, 90, 'cleanName caps at 90');
ok(cleanName('x'.repeat(100)).endsWith('…'), 'cleanName ellipsis');
eq(stateOf({ disabled: true, checked: true, expanded: 'true', current: 'page' }), 'disabled checked expanded current', 'stateOf');
eq(stateOf({ checked: false, expanded: 'false' }), '', 'stateOf empty');
eq(describeAction({ type: 'click', name: 'Filters' }), 'Click "Filters"', 'describe click');
eq(describeAction({ type: 'open', screen: 'F30', name: 'DCMA' }), 'Open screen F30 DCMA', 'describe open');
eq(describeAction(null), 'Nothing to do', 'describe none');
eq(describeAction({ type: 'press', key: 'Enter' }, (k, v) => k + ':' + v.key), 'press:Enter', 'describe with i18n');

// block list and confirm list (shared with Rust)
for (const [name, want] of C.blocked) eq(isBlockedName(name), want, 'blocked ' + JSON.stringify(name));
for (const [name, want] of C.risky) eq(isRiskyName(name), want, 'risky ' + JSON.stringify(name));

// parseAction (shared with Rust): only the fields the case names are compared, plus the flags
for (const c of C.parse) {
  const got = parseAction(c.reply, C.snapshot, { readOnly: !!c.readOnly });
  const a = Object.fromEntries(Object.keys(c.expect.action).map((k) => [k, got.action[k]]));
  eq(a, c.expect.action, 'parse ' + c.name + ' action');
  eq([got.needs_confirm, got.blocked, got.parsed], [c.expect.needs_confirm, c.expect.blocked, c.expect.parsed], 'parse ' + c.name + ' flags');
}
// a refused write never carries the ref, so nothing downstream can press it
ok(!('ref' in parseAction('{"action":{"type":"click","ref":"e4"}}', C.snapshot).action), 'blocked action has no ref');
eq(firstObject('x {"a":"}{"} y'), { a: '}{' }, 'firstObject skips braces in strings');

// readStep (shared with Rust)
for (const c of C.read) {
  const body = c.body && c.body.snapshot && typeof c.body.snapshot.elements === 'string'
    ? { ...c.body, snapshot: { elements: Array.from({ length: Number(c.body.snapshot.elements) }, (_, i) => ({ ref: 'e' + i })) } } : c.body;
  const r = readStep(body);
  eq(r.ok ? 200 : r.status, c.status, 'readStep ' + c.name);
  if (c.goal) eq(r.goal, c.goal, 'readStep goal ' + c.name);
}
eq(SNAP_LIMIT, 300, 'snapshot limit');
eq(MAX_STEPS, 15, 'step limit');
eq(readStep({ goal: 'g', history: Array.from({ length: 30 }, (_, i) => ({ result: String(i) })) }).history.length, 20, 'history capped at 20');

// buildPrompt: goal, refs, screens, the rule, read-only drops type/select
const p = buildPrompt('open filters', C.snapshot, [{ action: { type: 'click', ref: 'e1' }, result: 'ok' }]);
ok(p.includes('GOAL: open filters') && p.includes('e2 | button | Critical path filter') && p.includes('F30 DCMA 14-point check'), 'prompt has goal, refs, screens');
ok(p.includes('never accept, apply, undo'), 'prompt states the rule');
ok(p.includes('- type {ref, text}') && !buildPrompt('g', C.snapshot, [], { readOnly: true }).includes('- type {ref, text}'), 'read-only prompt has no type');

// server/pageAgent.mjs: role gate, provider path, server-side block list
const { pageAgentStep } = await import('../../server/pageAgent.mjs');
const calls = [];
const ai = { chat: async (org, body) => { calls.push({ org, body }); return { text: body.__reply || fake.reply }; } };
const fake = { reply: '{"action":{"type":"click","ref":"e4"}}' };
let r = await pageAgentStep({ ai, org: 7, role: 'editor', body: { goal: 'accept it', id: 'deepseek', model: 'm', snapshot: C.snapshot } });
eq([r.action.type, r.blocked], ['ask', true], 'server refuses Accept');
eq([calls[0].org, calls[0].body.id, calls[0].body.model, calls[0].body.messages.length], [7, 'deepseek', 'm', 1], 'server uses ai.chat with one user message');
ok(!JSON.stringify(calls[0].body).includes('stream'), 'server call is not streamed');
fake.reply = '{"action":{"type":"type","ref":"e3","text":"x"}}';
r = await pageAgentStep({ ai, org: 7, role: 'editor', body: { goal: 'g', snapshot: C.snapshot, readOnly: false } });
eq(r.action.type, 'type', 'editor may type');
let threw = null;
try { await pageAgentStep({ ai, org: 7, role: 'viewer', body: { goal: 'g', snapshot: C.snapshot } }); } catch (e) { threw = e; }
eq([threw?.status, threw?.extra?.code], [403, 'ai_role_denied'], 'viewer gets 403 like /api/ai/chat');
threw = null;
try { await pageAgentStep({ ai, org: 7, role: 'editor', body: { goal: '' } }); } catch (e) { threw = e; }
eq(threw?.status, 400, 'no goal 400');

console.log(`page agent: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
