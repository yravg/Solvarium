// Home tab step 3 (docs/roadmap/home-tab.md; PRD HOM-010 to 014, HOM-062; canvas boards HM01, HM05): the pure core
// workspace/logic/homeComposer.js, its strings in every language, and a source check that the Home composer sends through the Assist path.
// Usage: node scripts/test-home-composer.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as C from '../src/workspace/logic/homeComposer.js';
import home from '../src/i18n/ws/home.json' with { type: 'json' };
import a11y from '../src/i18n/ws/a11y.json' with { type: 'json' };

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
eq(C.scheduleList(rows).map(r => r.id), ['b', 'c', 'a', 'd', 'e', 'blank', 'all'], 'five most recent (300, 200, 100, 50, 40), then Blank schedule, then All projects last');
eq(C.scheduleList([]).map(r => r.id), ['blank', 'all'], 'no schedules: Blank schedule and All projects');
eq(C.scheduleList(rows)[5], { id: 'blank', blank: true }, 'Blank schedule: start empty, then drop files and ask');
eq(C.scheduleList(rows)[6], { id: 'all', all: true }, 'the last row is the All projects row');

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
eq(C.turnOutcome([...before, U, warn, ans], 1, 'Show critical path'), 'fallback', 'provider failed and the rules answered: fallback (the rules answer stays, Retry with the model)');
eq(C.turnOutcome([...before, U, warn], 1, 'Show critical path'), 'failed', 'provider failed and nothing else answered: failed, Retry');
eq(C.turnOutcome([...before, U], 1, 'Show critical path'), 'failed', 'no reply at all (the send threw, the network is down): failed');
eq(C.turnOutcome([...before, U, stop], 1, 'Show critical path'), 'stopped', 'Stop note after the question: stopped, the text comes back');
eq(C.turnOutcome([...before, U, stop, ans], 1, 'Show critical path'), 'stopped', 'a reply after a Stop note belongs to a later turn, not this one');
eq(C.turnOutcome([U, ans, U], 2, 'Show critical path'), 'failed', 'the same question asked again: only replies after the new one (index 2) count');
eq(C.turnOutcome(null, 0, 'x'), 'failed', 'no thread: failed');
eq(C.NOTE, { sent: 'ws.home.cmp_sent', answered: 'ws.home.cmp_sent', not_sent: 'ws.home.cmp_not_sent', stopped: 'ws.home.cmp_stopped' }, 'each plain outcome has its line; failed and fallback take retryPrompt');

// ---- the Retry rule (owner decision 2026-11-02): three outcomes, each one line and the right button, same on Home and Assist
eq(C.lastTurn([...before, U, ans, { role: 'user', text: ' Level ' }, warn]), { from: 3, text: 'Level' }, 'lastTurn: the last user message (index 3), trimmed');
eq(C.lastTurn([ans]), null, 'lastTurn: no user message, no turn');
eq(C.lastTurn(null), null, 'lastTurn: no thread');
const W = (msg) => [U, { role: 'agent', providerError: true, warn: true, text: 'Ollama (local) unavailable (' + msg + ') — using the rule-based agent.' }, ans];
eq(C.failReason(W('Failed to fetch'), 0, U.text), { code: 'offline', provider: 'Ollama' }, 'Failed to fetch: offline; "(local)" is cut from the provider name');
eq(C.failReason(W('Anthropic HTTP 401: invalid x-api-key sk-ant-SECRET'), 0, U.text), { code: 'key', provider: 'Ollama' }, 'HTTP 401: no key or a wrong key; the error text itself (a key) never comes out');
eq(C.failReason(W('HTTP 429'), 0, U.text).code, 'limit', 'HTTP 429: limit reached');
eq(C.failReason(W('request timed out'), 0, U.text).code, 'timeout', 'timed out');
eq(C.failReason(W('the model declined this request'), 0, U.text).code, 'declined', 'declined');
eq(C.failReason(W('X HTTP 503'), 0, U.text).code, 'server', 'HTTP 503: server error');
eq(C.failReason(W('the reply stopped before its end'), 0, U.text).code, 'error', 'anything else: error');
eq(C.failReason([U, { role: 'agent', providerError: true, text: 'AI limit reached, resets at 10:00. Using the rule-based agent.' }, ans], 0, U.text), { code: 'limit', provider: '' }, 'the AI limit line (no "unavailable (") reads as limit, no provider');
eq(C.failReason([U, ans], 0, U.text), null, 'no provider warning: no reason');
eq(C.failReason([warn, U, ans], 0, U.text), null, 'a warning before the question belongs to an older turn');
eq(C.failReason([U, { role: 'agent', providerError: true, text: 'A'.repeat(80) + ' unavailable (offline) — x' }], 0, U.text).provider.length, 40, 'a long provider name is cut to 40 characters');
eq(C.retryPrompt('answered', null), { kind: 'none', textKey: null, vals: {}, reasonKey: null, buttonKey: null, action: null }, 'the model answered: nothing extra');
eq(C.retryPrompt('fallback', { code: 'offline', provider: 'Ollama' }), { kind: 'model', textKey: 'ws.ag.rt_model_p', vals: { provider: 'Ollama' }, reasonKey: 'ws.ag.rt_why_offline', buttonKey: 'ws.ag.rt_btn_model', action: 'retry_model' }, 'rules answered after a model failure: one line with the provider and the reason, Retry with the model');
eq(C.retryPrompt('fallback', { code: 'limit', provider: '' }).textKey, 'ws.ag.rt_model', 'no provider name: the line without it');
eq(C.retryPrompt('fallback', null).reasonKey, 'ws.ag.rt_why_error', 'no reason found: error');
eq(C.retryPrompt('fallback', { code: 'nope', provider: 'X' }).reasonKey, 'ws.ag.rt_why_error', 'an unknown code reads as error');
eq(C.retryPrompt('failed', null), { kind: 'text', textKey: 'ws.ag.rt_none', vals: {}, reasonKey: null, buttonKey: 'ws.ag.rt_btn', action: 'retry' }, 'nothing answered: the text is kept, Retry');
eq(C.retryPrompt('stopped', null), { kind: 'stopped', textKey: 'ws.home.cmp_stopped', vals: {}, reasonKey: null, buttonKey: null, action: null }, 'stopped by the user: no Retry');
eq(C.retryPrompt('?', null).kind, 'none', 'unknown outcome: nothing');

// ---- strings in every language (HOM-010 hint, HOM-012 chip, HOM-014 working line)
const keys = Object.keys(home.en).filter(k => k.startsWith('ws.home.cmp_'));
ok(keys.length >= 12, 'composer strings exist (' + keys.length + ')');
eq(keys.filter(k => !home.id[k]), [], 'every composer string has an Indonesian line');
eq(home.en['ws.home.cmp_hint'], 'Enter sends · Shift+Enter new line', 'the hint reads as HOM-010 says');
eq(home.en['ws.home.cmp_status'], 'Skedy · {model}', 'status chip: Skedy · <model>');
eq(home.en['ws.home.cmp_status_rules'], 'Skedy · Rules', 'status chip without a model: Skedy · Rules');
eq(home.en['ws.home.cmp_working'], 'Skedy is working', 'the working line (HOM-014)');
ok(Object.values(C.NOTE).concat(['ws.home.cmp_stop']).every(k => home.en[k] && home.id[k]), 'HOM-014 / HOM-062 lines and Stop exist in English and Indonesian');
const RT = ['ws.ag.rt_model', 'ws.ag.rt_model_p', 'ws.ag.rt_none', 'ws.ag.rt_btn', 'ws.ag.rt_btn_model', ...C.WHY.map(c => 'ws.ag.rt_why_' + c)];
eq(RT.filter(k => !a11y.en[k] || !a11y.id[k]), [], 'the Retry rule strings are shell strings (a11y.js) in English and Indonesian, so Assist has them without Home');
eq(a11y.en['ws.ag.rt_model_p'], 'The model did not answer ({provider}: {reason}). The rule-based answer is shown.', 'fallback line');
eq(a11y.en['ws.ag.rt_none'], 'Skedy did not answer. Your text is kept.', 'nothing-answered line');
eq(a11y.en['ws.ag.rt_btn_model'], 'Retry with the model', 'the fallback button');

// ---- the view: the Assist send path, no direct edit, mounted once on Home
const view = src('views/HomeComposer.jsx');
ok(/v\.onAgentSend\(/.test(view), 'HOM-011: Send calls v.onAgentSend, the Assist path (normalizeArgs then resolveEditIntent live inside it)');
ok(!/normalizeArgs|resolveEditIntent|modelStore|api\.commit|\.project\s*=[^=]/.test(view.replace(/\/\/[^\n]*/g, '')), 'the composer never edits or calls a model itself');
ok(/v\.onAgAttach/.test(view), 'Attach uses the Assist attach (import with preview)');
ok(/tab: 'models'|onAgOpenModels/.test(view), 'HOM-012: the status chip opens Models');
ok(/aria-live="polite"/.test(view), 'HOM-014: the working line is a polite live region');
ok(/v\.onAgentStop\(/.test(view) && (src('state/agentChat.js') + src('state/agentChatTurns.js')).includes('onAgentStop: this.agentStop'), 'HOM-014: Stop on Home is the Assist agentStop');
const assist = src('views/AgentTab.jsx');
ok((assist.match(/data-testid=\{ctl\.mode === 'stop' \? 'ag-stop'/g) || []).length === 2 && /sendControl/.test(assist), 'HOM-014: both Assist composers use the same Send or Stop rule, Stop has a test id');
ok(/retryPrompt/.test(assist) && /retryPrompt/.test(view) && /'ag-retry'|"ag-retry"/.test(assist) && /home-cmp-retry-model/.test(view), 'the Retry rule: Home and Assist both render retryPrompt (ag-retry, home-cmp-retry, home-cmp-retry-model)');
ok(/v\.onAgentSend\(/.test(assist) && !/normalizeArgs|resolveEditIntent/.test(assist.replace(/\/\/[^\n]*/g, '')), 'Retry on Assist resends through v.onAgentSend, never edits itself');
ok(/projRequestOpen/.test(view), 'HOM-013: picking a schedule opens it through the Projects requestOpen');
const tab = src('views/HomeTab.jsx');
eq((tab.match(/<HomeComposer app=\{app\} /g) || []).length, 1, 'HomeTab mounts the composer once');
ok((src('state/agentChat.js') + src('state/agentChatTurns.js')).includes('onAgentSend: this.agentSend'), 'onAgentSend is the Assist agentSend');

console.log(fails ? `test-home-composer: ${fails} FAILED` : 'test-home-composer: all passed');
process.exit(fails ? 1 : 0);
