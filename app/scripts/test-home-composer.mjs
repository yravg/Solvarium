// Home tab step 3 (docs/roadmap/home-tab.md; PRD HOM-010 to 014, HOM-062; canvas boards HM01, HM05): the pure core
// workspace/logic/homeComposer.js, its strings in every language, and a source check that the Home composer sends through the Assist path.
// Usage: node scripts/test-home-composer.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as C from '../src/workspace/logic/homeComposer.js';
import home from '../src/i18n/ws/home.js';

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' :: got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b)));
const src = (p) => readFileSync(fileURLToPath(new URL('../src/' + p, import.meta.url)), 'utf8');

// ---- send key (HOM-010): Enter sends, Shift+Enter is a new line, an IME composition never sends, other keys do nothing
eq(C.sendKey({ key: 'Enter' }), 'send', 'Enter sends');
eq(C.sendKey({ key: 'Enter', shiftKey: true }), 'newline', 'Shift+Enter makes a new line');
eq(C.sendKey({ key: 'Enter', isComposing: true }), null, 'Enter while an IME composes does not send');
eq(C.sendKey({ key: 'a' }), null, 'a letter is just typing');
eq(C.sendKey(null), null, 'no event: nothing');

// ---- can send (HOM-010): blank text or a busy Skedy keeps Send disabled
eq(C.canSend('Show critical path', false), true, 'text and an idle Skedy: Send is live');
eq(C.canSend('   \n ', false), false, 'only spaces and new lines: Send disabled');
eq(C.canSend('', false), false, 'empty: Send disabled');
eq(C.canSend('Show critical path', true), false, 'Skedy busy: Send disabled (HOM-014)');
eq(C.canSend(null, false), false, 'null text: Send disabled');

// ---- status chip (HOM-012): "Skedy · <model>" when a model is on, "Skedy · Rules" when none
eq(C.statusChip({ value: 'rules', model: 'claude-sonnet-4' }), { key: 'ws.home.cmp_status_rules', vals: {} }, 'rules picked: Skedy · Rules (a stored model name is ignored)');
eq(C.statusChip({ value: 'anthropic', model: 'claude-sonnet-4' }), { key: 'ws.home.cmp_status', vals: { model: 'claude-sonnet-4' } }, 'a connected model: the chip names the model');
eq(C.statusChip({ value: 'ollama', model: '' }), { key: 'ws.home.cmp_status', vals: { model: 'ollama' } }, 'a provider with no model name: the chip names the provider');
eq(C.statusChip(null), { key: 'ws.home.cmp_status_rules', vals: {} }, 'no chat state: Rules');

// ---- schedule chip (HOM-013): up to 5 recent schedules, most recent first, then All projects last
const rows = [
  { id: 'a', name: 'Alpha', activities: 30, opened: 100 },
  { id: 'b', name: 'Bravo', activities: 12, opened: 300 },
  { id: 'c', name: 'Charlie', opened: 200 },
  { id: 'd', name: 'Delta', opened: 50 }, { id: 'e', name: 'Echo', opened: 40 }, { id: 'f', name: 'Foxtrot', opened: 30 },
];
eq(C.scheduleList(rows).map(r => r.id), ['b', 'c', 'a', 'd', 'e', 'all'], 'five most recent (300, 200, 100, 50, 40), then All projects last');
eq(C.scheduleList([]).map(r => r.id), ['all'], 'no schedules: All projects only');
eq(C.scheduleList(rows)[5], { id: 'all', all: true }, 'the last row is the All projects row');

// ---- accepted (HOM-011, HOM-062): the text is cleared only once the user message reached the shared thread
const before = [{ role: 'agent', text: 'hello' }];
eq(C.accepted(before, [...before, { role: 'user', text: 'Show critical path' }], 1, 'Show critical path'), true, 'a new user message with the same text: accepted, the box clears');
eq(C.accepted(before, before, 1, 'Show critical path'), false, 'nothing new on the thread (refused while busy or loading): the typed text stays');
eq(C.accepted(before, [...before, { role: 'user', text: 'other' }], 1, 'Show critical path'), false, 'a different user message: not this send, text stays');
eq(C.accepted([{ role: 'user', text: 'x' }], [{ role: 'user', text: 'x' }], 1, 'x'), false, 'an old message with the same text does not count');
eq(C.accepted(null, null, 0, 'x'), false, 'no thread: not accepted');

// ---- Send or Stop (HOM-014): while Skedy works the one button is Stop and stays live; idle it is Send, live only with text
eq(C.sendControl('Show critical path', false), { mode: 'send', disabled: false }, 'idle with text: Send, live');
eq(C.sendControl('  ', false), { mode: 'send', disabled: true }, 'idle and blank: Send, disabled');
eq(C.sendControl('', true), { mode: 'stop', disabled: false }, 'Skedy works: Stop, live even with an empty box');
eq(C.sendControl('Show critical path', true), { mode: 'stop', disabled: false }, 'Skedy works with text typed: still Stop');

// ---- turn outcome (HOM-014, HOM-062): read from the thread after the turn ends; a provider warning alone or a Stop note is no answer
const U = { role: 'user', text: 'Show critical path' };
const warn = { role: 'agent', text: 'X unavailable', warn: true, providerError: true }, ans = { role: 'agent', text: 'Critical path: A, B' };
const stop = { role: 'agent', text: 'Stopped.', stopped: true };
eq(C.turnOutcome([...before, U, ans], 1, 'Show critical path'), 'answered', 'a reply after the question: answered, no Retry');
eq(C.turnOutcome([...before, U, warn, ans], 1, 'Show critical path'), 'answered', 'provider failed and the rules answered: answered (the fallback is an answer)');
eq(C.turnOutcome([...before, U, warn], 1, 'Show critical path'), 'failed', 'provider failed and nothing else answered: failed, Retry');
eq(C.turnOutcome([...before, U], 1, 'Show critical path'), 'failed', 'no reply at all (the send threw, the network is down): failed');
eq(C.turnOutcome([...before, U, stop], 1, 'Show critical path'), 'stopped', 'Stop note after the question: stopped, the text comes back');
eq(C.turnOutcome([...before, U, stop, ans], 1, 'Show critical path'), 'stopped', 'a reply after a Stop note belongs to a later turn, not this one');
eq(C.turnOutcome([U, ans, U], 2, 'Show critical path'), 'failed', 'the same question asked again: only replies after the new one (index 2) count');
eq(C.turnOutcome(null, 0, 'x'), 'failed', 'no thread: failed');
eq(C.NOTE, { sent: 'ws.home.cmp_sent', answered: 'ws.home.cmp_sent', not_sent: 'ws.home.cmp_not_sent', failed: 'ws.home.cmp_failed', stopped: 'ws.home.cmp_stopped' }, 'each outcome has its line');
eq(C.RETRY, ['failed'], 'only a failed turn offers Retry');

// ---- strings in every language (HOM-010 hint, HOM-012 chip, HOM-014 working line)
const keys = Object.keys(home.en).filter(k => k.startsWith('ws.home.cmp_'));
ok(keys.length >= 12, 'composer strings exist (' + keys.length + ')');
eq(keys.filter(k => !home.id[k]), [], 'every composer string has an Indonesian line');
eq(home.en['ws.home.cmp_hint'], 'Enter sends · Shift+Enter new line', 'the hint reads as HOM-010 says');
eq(home.en['ws.home.cmp_status'], 'Skedy · {model}', 'status chip: Skedy · <model>');
eq(home.en['ws.home.cmp_status_rules'], 'Skedy · Rules', 'status chip without a model: Skedy · Rules');
eq(home.en['ws.home.cmp_working'], 'Skedy is working', 'the working line (HOM-014)');
ok(Object.values(C.NOTE).concat(['ws.home.cmp_retry', 'ws.home.cmp_stop']).every(k => home.en[k] && home.id[k]), 'HOM-014 / HOM-062 lines, Retry and Stop exist in English and Indonesian');

// ---- the view: the Assist send path, no direct edit, mounted once on Home
const view = src('views/HomeComposer.jsx');
ok(/v\.onAgentSend\(/.test(view), 'HOM-011: Send calls v.onAgentSend, the Assist path (normalizeArgs then resolveEditIntent live inside it)');
ok(!/normalizeArgs|resolveEditIntent|modelStore|api\.commit|\.project\s*=[^=]/.test(view.replace(/\/\/[^\n]*/g, '')), 'the composer never edits or calls a model itself');
ok(/v\.onAgAttach/.test(view), 'Attach uses the Assist attach (import with preview)');
ok(/tab: 'models'|onAgOpenModels/.test(view), 'HOM-012: the status chip opens Models');
ok(/aria-live="polite"/.test(view), 'HOM-014: the working line is a polite live region');
ok(/v\.onAgentStop\(/.test(view) && src('state/agentChat.js').includes('onAgentStop: this.agentStop'), 'HOM-014: Stop on Home is the Assist agentStop');
const assist = src('views/AgentTab.jsx');
ok((assist.match(/data-testid=\{ctl\.mode === 'stop' \? 'ag-stop'/g) || []).length === 2 && /sendControl/.test(assist), 'HOM-014: both Assist composers use the same Send or Stop rule, Stop has a test id');
ok(/projRequestOpen/.test(view), 'HOM-013: picking a schedule opens it through the Projects requestOpen');
const tab = src('views/HomeTab.jsx');
eq((tab.match(/<HomeComposer app=\{app\} v=\{v\} \/>/g) || []).length, 1, 'HomeTab mounts the composer once');
ok(src('state/agentChat.js').includes('onAgentSend: this.agentSend'), 'onAgentSend is the Assist agentSend');

console.log(fails ? `test-home-composer: ${fails} FAILED` : 'test-home-composer: all passed');
process.exit(fails ? 1 : 0);
