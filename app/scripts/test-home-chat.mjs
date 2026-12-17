// Home chat (docs/requirements/chat-shell.prd.md CHS-001..013, 020..030, 040..045; boards CH01-CH03): the pure core src/chat/homeChat.js,
// the live compare runs (src/chat/runs.js) driven by fake streamTurn events, the session store's rename and archive, and the strings.
// Usage (from app/): node scripts/test-home-chat.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as H from '../src/chat/homeChat.js';
import * as R from '../src/chat/runs.js';
import { createSessions } from '../src/agent/sessions.js';
import { PRESETS } from '../src/agent/presets.js';
import chat from '../src/i18n/ws/chat.json' with { type: 'json' };

let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) fails++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' :: got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b)));
const src = (p) => readFileSync(fileURLToPath(new URL('../src/' + p, import.meta.url)), 'utf8');

// ---- CHS-001: groups Today / Yesterday / Last 7 days / Older, pinned first inside its group, archived in a trailing group, empty chats left out, search
const NOW = new Date(2026, 10, 9, 15, 0).getTime(), H1 = 3600000, D = 86400000;
const s = (id, updated, o = {}) => ({ id, title: o.title || id, updated, turns: o.empty ? [] : [{ role: 'user', text: o.q || 'question ' + id }], pinned: o.pinned, archived: o.archived });
const LIST = [
  s('a', NOW - 1 * H1), s('b', NOW - 2 * H1, { pinned: true }), s('c', NOW - D - H1, { title: 'Holiday calendar check' }),
  s('d', NOW - 3 * D), s('e', NOW - 4 * D, { pinned: true, title: 'Import the P6 XER' }), s('f', NOW - 30 * D),
  s('g', NOW - 5 * H1, { archived: true }), s('h', NOW - 6 * H1, { empty: true }), s('i', NOW - 7 * H1, { empty: true }),
];
const L = H.chatList(LIST, { now: NOW, activeId: 'i', busy: true });
eq(L.groups.map(g => g.key), ['today', 'yesterday', 'week', 'older', 'archived'], 'CHS-001: four date groups then Archived');
eq(L.groups[0].items.map(r => r.id), ['b', 'a', 'i'], 'CHS-001: a pinned chat sorts to the top of its own group, then newest first');
eq(L.groups[2].items.map(r => r.id), ['e', 'd'], 'CHS-001: pinned first in Last 7 days too (no separate Pinned header)');
ok(!L.groups.some(g => g.key === 'pinned'), 'Decision 2: there is no Pinned group');
ok(!L.groups.filter(g => g.key !== 'archived').flatMap(g => g.items).some(r => r.id === 'g'), 'CHS-003: an archived chat leaves the date groups');
eq(L.groups.find(g => g.key === 'archived').items.map(r => r.id), ['g'], 'T-CHROME-06: archived chats sit in an Archived group');
ok(L.groups.find(g => g.key === 'archived').items[0].archived, 'an Archived row carries archived: true');
ok(!L.groups.flatMap(g => g.items).some(r => r.id === 'h'), 'an empty chat that is not open stays out');
ok(L.groups[0].items.find(r => r.id === 'a').snippet === 'question a', 'a row carries the last turn as a snippet');
ok(L.groups[0].items.find(r => r.id === 'i').snippet === '', 'an empty open chat has no snippet');
eq(H.lastTurnSnippet({ turns: [{ text: 'hi' }, { text: '  later reply  ' }] }), 'later reply', 'lastTurnSnippet is the last non-empty turn');
eq(H.lastTurnSnippet({ turns: [] }), '', 'lastTurnSnippet: no turns');
ok(L.groups[0].items.find(r => r.id === 'i').active, 'the open chat is listed and marked active even while empty');
ok(L.groups[0].items.find(r => r.id === 'i').running && !L.groups[0].items.find(r => r.id === 'a').running, 'CHS-004: the running dot sits on the open chat while Skedy works');
ok(!H.chatList(LIST, { now: NOW, activeId: 'i', busy: false }).groups[0].items.some(r => r.running), 'no dot when nothing runs');
ok(H.chatList(LIST, { now: NOW, runningIds: ['d'] }).groups[2].items.find(r => r.id === 'd').running, 'CHS-004: a chat whose compare run streams keeps its dot when another chat is open');
eq(H.chatList(LIST, { now: NOW, hidden: ['a'] }).groups[0].items.map(r => r.id), ['b'], 'a chat waiting for its delete (Undo) is hidden');
const S = H.chatList(LIST, { now: NOW, query: 'calendar' });
ok(S.search && S.groups.length === 1 && S.groups[0].key === 'results', 'CH01 search: one result list, no date groups');
eq(S.groups[0].items.map(r => r.id), ['c'], 'search finds by title');
eq(H.chatList(LIST, { now: NOW, query: 'question d' }).groups[0].items.map(r => r.id), ['d'], 'search finds by the first question');
eq(H.chatList(LIST, { now: NOW, query: 'question g' }).groups[0].items.map(r => r.id), ['g'], 'search finds an archived chat');
ok(!H.chatList(LIST.filter(s => s.id !== 'g'), { now: NOW }).groups.some(g => g.key === 'archived'), 'no Archived group when nothing is archived');
eq(H.chatList(LIST, { now: NOW, query: 'zzz' }).groups[0].items, [], 'no match: an empty result list (the view says No chats match)');
eq(H.matchParts('Delay Groundworks scenarios', 'delay'), [{ text: 'Delay', hit: true }, { text: ' Groundworks scenarios', hit: false }], 'the match is marked, case kept');
eq(H.matchParts('Piling start: delay by 5 days', 'DELAY'), [{ text: 'Piling start: ', hit: false }, { text: 'delay', hit: true }, { text: ' by 5 days', hit: false }], 'a match mid-title');
eq(H.matchParts('abc', ''), [{ text: 'abc', hit: false }], 'no query: one plain part');

// ---- Older side fold: first 5, then "…" for the rest (design feedback on home-side-fold-older)
eq(H.OLDER_PREVIEW, 5, 'Older preview is 5');
{
  const many = [1, 2, 3, 4, 5, 6, 7].map(n => ({ id: 'o' + n }));
  eq(H.olderFold(many), { items: many.slice(0, 5), more: 2 }, 'Older fold keeps 5 and reports the rest');
  eq(H.olderFold(many, { expanded: true }), { items: many, more: 0 }, 'expanded Older fold shows every row');
  eq(H.olderFold(many.slice(0, 3)), { items: many.slice(0, 3), more: 0 }, 'under the cap: no more button');
}
ok(src('views/chat/ChatList.jsx').includes('home-side-older-more') && src('views/chat/ChatList.jsx').includes('olderFold'), 'ChatList wires Older "…" to olderFold');
eq(chat.en['ws.chat.g_older_more'], 'Show more older chats', 'Older "…" aria-label');

// ---- CHS-003: the session store renames (kept over later saves) and archives
{
  const mem = new Map(); const st = { getItem: k => mem.get(k) || null, setItem: (k, v) => mem.set(k, v) };
  let t = 1000; const ss = createSessions(st, () => ++t);
  const x = ss.create({}); ss.save(x.id, [{ role: 'user', text: 'Why does A23 start so late?' }]);
  eq(ss.get(x.id).title, 'Why does A23 start so late?', 'the title starts as the first question');
  ss.rename(x.id, '  A23 late start  ');
  eq(ss.get(x.id).title, 'A23 late start', 'Rename sets the title, trimmed');
  ss.save(x.id, [{ role: 'user', text: 'Why does A23 start so late?' }, { role: 'agent', text: 'Because' }]);
  eq(ss.get(x.id).title, 'A23 late start', 'a renamed title survives the next save');
  ss.rename(x.id, '   ');
  ss.save(x.id, ss.get(x.id).turns);
  eq(ss.get(x.id).title, 'Why does A23 start so late?', 'a blank rename goes back to the first question');
  ss.patch(x.id, { archived: true, pinned: true });
  ok(ss.get(x.id).archived === true && ss.get(x.id).pinned === true, 'patch stores archived and pinned');
  ss.patch(x.id, { archived: false });
  ok(ss.get(x.id).archived === false, 'Restore clears archived');
}

// ---- CHS-007 / 030: the skill menu: No skill, the five named presets, All skills… (14), a preset id, never text
eq(H.SKILL_SHORT, ['dcma', 'delay', 'critical', 'lookahead', 'summary'], 'CHS-007: the five named skills in board order');
ok(H.SKILL_SHORT.every(id => PRESETS.some(p => p.id === id)), 'each named skill is a real agent preset');
eq(PRESETS.length, 14, 'All skills… lists the 14 presets');
const proj = { activities: [{ id: 'A1', name: 'Mobilise', wbs: 'Site', dur: 5 }, { id: 'A2', name: 'Piling', wbs: 'Piling', dur: 12 }] };
eq(H.skillText('dcma', '', proj), 'Run DCMA checks', 'offline: a skill and an empty box send the preset text');
eq(H.skillText('delay', '', proj), 'Delay #Site by 10 days', 'the preset fills in the open project');
eq(H.skillText('dcma', '  what fails?  ', proj), 'what fails?', 'typed text wins over the preset text');
eq(H.skillText(null, '  hi ', proj), 'hi', 'no skill: the typed text');
eq(H.skillText('nope', '', proj), '', 'an unknown skill gives nothing to send');
eq(H.canSendWith('', 'dcma', false), true, 'a chosen skill makes Send live with an empty box');
eq(H.canSendWith('', null, false), false, 'empty and no skill: Send off');
eq(H.canSendWith('x', null, true), false, 'busy: Send off');

// ---- CHS-020..028: picker rows, search, Auto first, locked, BYOK filter, cost bars only in credits mode
const MODELS = [
  { id: 'claude-sonnet', name: 'Claude Sonnet 5.5', vendor: 'Anthropic', tier: 'standard', vision: true, cost: 2, locked: false },
  { id: 'claude-opus', name: 'Claude Opus 5.5', vendor: 'Anthropic', tier: 'premium', vision: true, cost: 3, locked: true },
  { id: 'gpt', name: 'GPT-5.5', vendor: 'OpenAI', tier: 'standard', vision: true, cost: 2, locked: false },
  { id: 'gpt-mini', name: 'GPT-5.5 mini', vendor: 'OpenAI', tier: 'standard', vision: false, cost: 1, locked: false },
  { id: 'gemini-flash', name: 'Gemini 3.8 Flash', vendor: 'Google', tier: 'standard', vision: true, cost: 1, locked: false },
  { id: 'auto', name: 'Auto', vendor: '', tier: 'standard', cost: 1 },
];
const rows = H.pickerRows(MODELS, { mode: 'credits' });
eq(rows[0].id, 'auto', 'CHS-023: Auto is the first row');
eq(rows.filter(r => r.id === 'auto').length, 1, 'a server "auto" entry is not listed twice');
eq(rows.find(r => r.id === 'claude-opus').locked, true, 'CHS-027: a locked row stays locked in credits mode');
eq(rows.find(r => r.id === 'gpt').cost, 2, 'CHS-024: the cost meter shows in credits mode');
eq(H.pickerRows(MODELS, { compare: true }).some(r => r.id === 'auto'), false, 'CHS-023: Auto is hidden in Compare');
eq(H.pickerRows(MODELS, { query: 'openai' }).map(r => r.id), ['gpt', 'gpt-mini'], 'CHS-022: search by vendor');
eq(H.pickerRows(MODELS, { query: 'FLASH' }).map(r => r.id), ['gemini-flash'], 'search by name, any case');
eq(H.pickerRows(MODELS, { query: 'gemma' }), [], 'no match: an empty list (No models match)');
const by = H.pickerRows(MODELS, { mode: 'byok', byok: { status: 'connected', models: ['claude-sonnet', 'claude-opus'] } });
eq(by.map(r => r.id), ['auto', 'claude-sonnet', 'claude-opus'], 'CHS-028: with a key only the models it can serve');
ok(by.every(r => r.cost == null && !r.locked), 'CHS-028: no cost meter and no Premium lock with a key');

// ---- CHS-025 / 026 / 044: compare selection, 2..max, counter, first two preselected, a 5th blocked
eq(H.compareMax(null), 4, 'offline, desktop or key mode: up to 4 columns');
eq(H.compareMax({ plan: 'free', limits: { compareMax: 2 } }), 2, 'Free: Compare 2 models');
eq(H.compareMax({ plan: 'plus', limits: { compareMax: 3 } }), 3, 'Plus: 2 to 3');
eq(H.compareMax({ plan: null, mode: 'byok', limits: { compareMax: 2 } }), 4, 'key mode (plan null): 4 whatever the limits say');
eq(H.compareMax({ plan: 'pro', limits: { compareMax: 9 } }), 4, 'never more than 4');
eq(H.compareStart(H.pickerRows(MODELS, { compare: true, mode: 'credits' }), null), ['claude-sonnet', 'gpt'], 'CHS-025: the first two open models are preselected (a locked one is skipped)');
eq(H.compareStart(H.pickerRows(MODELS, { compare: true }), 'gemini-flash'), ['gemini-flash', 'claude-sonnet'], 'the single model chosen before stays ticked');
let c = H.compareToggle(['a', 'b', 'c'], 'd', 4); eq(c, { sel: ['a', 'b', 'c', 'd'], blocked: false }, 'a 4th model is ticked');
c = H.compareToggle(['a', 'b', 'c', 'd'], 'e', 4); eq(c, { sel: ['a', 'b', 'c', 'd'], blocked: true }, 'CHS-025: a 5th is blocked (Up to 4 models)');
c = H.compareToggle(['a', 'b'], 'c', 2); eq(c.blocked, true, 'Free: a 3rd is blocked at 2');
c = H.compareToggle(['a', 'b', 'c'], 'b', 4); eq(c.sel, ['a', 'c'], 'unticking removes it');
eq(H.modelChip({ compare: true, sel: ['a', 'b', 'c'] }, MODELS), { kind: 'multi', n: 3 }, 'CHS-025: the chip reads 3 models selected');
eq(H.modelChip({ compare: false, model: 'auto' }, MODELS), { kind: 'auto' }, 'CHS-006: Auto by default');
eq(H.modelChip({ compare: false, model: 'gpt' }, MODELS), { kind: 'one', id: 'gpt', name: 'GPT-5.5', vendor: 'OpenAI' }, 'a single model by name');
eq(H.modelChip({ compare: false, model: 'gone' }, MODELS), { kind: 'auto' }, 'a model no longer listed falls back to Auto');
eq(H.canCompare(['a']), false, 'Send is off below 2 models');
eq(H.canCompare(['a', 'b']), true, '2 models can be compared');

// ---- offline picker: today's model setup (agChat options) as rows; Auto first
const AG = { value: 'anthropic', model: 'claude-sonnet-4', options: [{ id: 'rules', label: 'Rules (built in)', ok: true }, { id: 'anthropic', label: 'Anthropic', ok: true }, { id: 'openai', label: 'OpenAI — not connected', ok: false }] };
const loc = H.localModels(AG);
eq(loc.map(r => r.id), ['local:rules', 'local:anthropic'], 'offline: only connected providers of the Models tab are listed');
eq(loc[1], { id: 'local:anthropic', name: 'claude-sonnet-4', vendor: 'Anthropic', provider: 'anthropic', local: true, cost: null, locked: false }, 'offline: the provider row names its model');
eq(H.localModels(null), [], 'no chat state: no local rows');

// ---- the history a server turn carries
eq(H.turnMessages([{ role: 'user', text: 'Q1' }, { role: 'agent', text: 'A1' }, { role: 'agent', text: '' }, { role: 'system', text: 'x' }], 'Q2'),
  [{ role: 'user', content: 'Q1' }, { role: 'assistant', content: 'A1' }, { role: 'user', content: 'Q2' }], 'turn messages: user and agent lines with text, then the question');
eq(H.turnMessages(Array.from({ length: 30 }, (_, i) => ({ role: 'user', text: 'q' + i })), 'last', 20).length, 21, 'the last 20 lines plus the question');

// ---- CHS-013 / 042: cost hints
eq(H.costHint({ inTok: 300, outTok: 900, credits: 3 }, 'credits'), { key: 'ws.chat.cost_credits', vals: { n: 3 } }, 'credits mode: ≈ 3 credits');
eq(H.costHint({ inTok: 300, outTok: 900, credits: 1 }, 'credits'), { key: 'ws.chat.cost_credit', vals: { n: 1 } }, 'one credit');
eq(H.costHint({ inTok: 304, outTok: 900, credits: 0 }, 'byok'), { key: 'ws.chat.cost_tok', vals: { n: 1204 } }, 'key mode: tokens, never credits');
eq(H.costHint(null, 'credits'), null, 'no usage: no hint');
eq(H.costTotal([{ status: 'done', usage: { credits: 2, inTok: 1, outTok: 1 } }, { status: 'error', usage: null }, { status: 'done', usage: { credits: 1, inTok: 1, outTok: 1 } }], 'credits'), { key: 'ws.chat.total_credits', vals: { n: 3 } }, 'CHS-042: the total adds the columns up');
eq(H.costTotal([{ status: 'done', usage: { credits: 0, inTok: 10, outTok: 20 } }], 'byok'), { key: 'ws.chat.total_tok', vals: { n: 30 } }, 'key mode total in tokens');

// ---- CHS-040..043: the column reducer, driven by fake streamTurn events
let st = H.colsInit();
st = H.colsReduce(st, { type: 'start', data: { turnId: 't1', columns: [{ col: 0, model: 'claude-sonnet', name: 'Claude Sonnet 5.5' }, { col: 1, model: 'gpt', name: 'GPT-5.5' }, { col: 2, model: 'gemini-flash', name: 'Gemini 3.8 Flash' }], hold: 5 } });
eq(st.cols.map(x => x.status), ['streaming', 'streaming', 'streaming'], 'start: one streaming column per model');
st = H.colsReduce(st, { type: 'delta', data: { col: 1, text: 'Three ' } });
st = H.colsReduce(st, { type: 'delta', data: { col: 0, text: 'Groundworks ' } });
st = H.colsReduce(st, { type: 'delta', data: { col: 1, text: 'successors' } });
eq([st.cols[0].text, st.cols[1].text, st.cols[2].text], ['Groundworks ', 'Three successors', ''], 'CHS-040: each column streams on its own');
st = H.colsReduce(st, { type: 'done', data: { col: 1, usage: { inTok: 10, outTok: 20, credits: 2 } } });
eq(st.cols[1].status, 'done', 'a column done first does not wait');
ok(H.running(st), 'the run is still running while other columns stream');
st = H.colsReduce(st, { type: 'error', data: { col: 2, code: 'upstream_error', message: 'The provider timed out.', cta: { label: 'Retry', action: 'retry' } } });
eq(st.cols[2].status, 'error', 'CHS-043: one column fails');
eq(st.cols[2].error.message, 'The provider timed out.', 'its server text is kept');
eq(st.cols[0].status, 'streaming', 'CHS-043: the others continue');
st = H.colsReduce(st, { type: 'done', data: { col: 0, usage: { inTok: 10, outTok: 20, credits: 2 } } });
st = H.colsReduce(st, { type: 'end', data: { turnId: 't1', balance: { balance: 236 } } });
ok(!H.running(st), 'end: nothing runs');
eq(st.balance, { balance: 236 }, 'end keeps the new balance');
st = H.colsReduce(st, { type: 'retry', data: { col: 2 } });
eq([st.cols[2].status, st.cols[2].text, st.cols[2].error], ['streaming', '', null], 'Retry restarts only that column');
eq(st.cols[1].text, 'Three successors', 'Retry leaves the other columns as they were');
const re = H.retryEvent({ type: 'delta', data: { col: 0, text: 'again' } }, 2);
eq(re, { type: 'delta', data: { col: 2, text: 'again' } }, 'a retry stream (one model, col 0) lands in the retried column');
eq(H.retryEvent({ type: 'start', data: { columns: [] } }, 2), null, 'a retry stream\'s start does not reset the run');
st = H.colsReduce(st, re); st = H.colsReduce(st, H.retryEvent({ type: 'done', data: { col: 0, usage: { credits: 1, inTok: 1, outTok: 1 } } }, 2));
eq([st.cols[2].text, st.cols[2].status], ['again', 'done'], 'the retried column fills and settles');
let ab = H.colsReduce(H.colsInit(), { type: 'start', data: { columns: [{ col: 0, model: 'a', name: 'A' }, { col: 1, model: 'b', name: 'B' }] } });
ab = H.colsReduce(ab, { type: 'delta', data: { col: 0, text: 'kept' } });
ab = H.colsReduce(ab, { type: 'abort' });
eq(ab.cols.map(x => x.status), ['stopped', 'stopped'], 'Stop: every running column ends');
eq(ab.cols[0].text, 'kept', 'text already shown stays');
eq(H.colsReduce(ab, { type: 'delta', data: { col: 9, text: 'x' } }), ab, 'an event for an unknown column changes nothing');
eq(H.colsReduce(ab, { type: 'chosen', data: { col: 1 } }).chosen, 1, 'Continue with this model records the column');

// ---- live runs store: fake streamTurn through R.startRun; online, gate and offline outcomes
{
  const fake = (frames, result = { ok: true }) => async (body, { onEvent }) => { for (const [e, d] of frames) onEvent(e, d); return result; };
  const seen = [];
  const res = await R.startRun({ turnId: 'r1', body: { models: ['a', 'b'] }, stream: fake([['start', { columns: [{ col: 0, model: 'a', name: 'A' }, { col: 1, model: 'b', name: 'B' }] }], ['delta', { col: 0, text: 'hi' }], ['done', { col: 0, usage: { credits: 1, inTok: 1, outTok: 1 } }], ['done', { col: 1, usage: { credits: 1, inTok: 1, outTok: 1 } }], ['end', { balance: null }]]), onStart: () => seen.push('start') });
  ok(res.ok && seen[0] === 'start', 'startRun: onStart fires on the first start frame');
  eq(R.getRun('r1').cols.map(x => x.status), ['done', 'done'], 'startRun: the store holds the settled columns');
  const g = await R.startRun({ turnId: 'r2', body: {}, stream: fake([], { ok: false, gate: { code: 'compare_limit', message: 'The Free plan includes 3 compare runs a day.', cta: { label: 'Use my API key', action: 'byok' } }, status: 429 }) });
  eq(g.gate && g.gate.code, 'compare_limit', 'CHS-044: a gate before the stream comes back as the gate');
  eq(R.getRun('r2'), null, 'a refused run leaves nothing in the store');
  const off = await R.startRun({ turnId: 'r3', body: {}, stream: fake([], { ok: false, offline: true }) });
  ok(off.offline === true && R.getRun('r3') === null, 'offline: no run and no spinner left behind');
  const hang = await R.startRun({ turnId: 'r4', body: {}, stream: fake([['start', { columns: [{ col: 0, model: 'a', name: 'A' }] }], ['delta', { col: 0, text: 'half' }]], { ok: false, offline: true }) });
  ok(!hang.ok && !H.running(R.getRun('r4')), 'a stream that breaks mid-way never spins forever (columns end as stopped)');
  eq(R.getRun('r4').cols[0].status, 'stopped', 'the broken column reads Stopped');
  ok(R.runningIds().length === 0, 'no run is left running');
}

// ---- strings: every ws.chat key in en and id, product English, the board copy
const ids = Object.keys(chat.en);
ok(ids.length > 40 && ids.every(k => k.startsWith('ws.chat.')), 'ws.chat.* strings (' + ids.length + ')');
eq(ids.filter(k => !chat.id[k]), [], 'every key has an Indonesian line');
eq(chat.en['ws.chat.hint'], 'AI can make mistakes - check important info · {enter} to send · {shift} for new line', 'CHS-011: the hint copy as the board');
eq(chat.en['ws.chat.pk_title'], 'Choose model', 'CHS-021: Choose model');
eq(chat.en['ws.chat.pk_search'], 'Search models or vendors…', 'CHS-022: search placeholder');
eq(chat.en['ws.chat.pk_none'], 'No models match', 'CHS-022: empty result');
eq(chat.en['ws.chat.pk_auto_sub'], 'Picks a model for your request', 'CHS-023: Auto sub line');
eq(chat.en['ws.chat.pk_compare_title'], 'Choose 2–{max} models', 'CHS-025: compare header');
eq(chat.en['ws.chat.pk_max'], 'Up to {max} models', 'CHS-025: the 5th is blocked with Up to 4 models');
eq(chat.en['ws.chat.chip_multi'], '{n} models selected', 'CHS-025: chip label');
eq(chat.en['ws.chat.pk_byok_foot'], 'Some models need a different provider key', 'CHS-028: BYOK footer');
eq(chat.en['ws.chat.sk_title'], 'Choose skill', 'CHS-030: skill menu title');
eq(chat.en['ws.chat.sk_all'], 'All skills…', 'CHS-007: All skills…');
eq(chat.en['ws.chat.side_search'], 'Search chats', 'CH01 search box');
eq(chat.en['ws.chat.g_archived'], 'Archived', 'T-CHROME-06: Archived group label');
eq(chat.en['ws.chat.m_restore'], 'Restore', 'T-CHROME-06: Restore in the row menu');

// ---- source checks: the composer mounts the seams; schedule edits stay on the Assist path
const cmp = src('views/HomeComposer.jsx'), thr = src('views/HomeThread.jsx'), tab = src('views/HomeTab.jsx');
ok(/from '\.\/chat\/billing\/index\.js'/.test(cmp) && ['BillingSwitch', 'BalanceChip', 'KeyChip', 'GateCard', 'LowBalanceBanner', 'OutOfCredits'].every(x => cmp.includes('<' + x)), 'the composer mounts the billing seams');
ok(/from '\.\/chat\/agent\/index\.js'/.test(thr) && thr.includes('<AgentRun'), 'the thread mounts AgentRun');
ok(tab.includes('<SetupBox') && src('views/HomeHistoryPane.jsx').includes('<ChatList'), 'the side menu mounts the setup box and the History pane mounts the chat list');
ok(src('views/chat/ChatList.jsx').includes('home-chat-m-restore') && src('views/chat/ChatList.jsx').includes("defaultOpen={g.key !== 'archived'}"), 'Archived group starts closed; Restore is on the row menu');
ok(src('views/AgentTab.jsx').includes('hist-snip') && (src('state/agentChat.js') + src('state/agentChatTurns.js')).includes('lastTurnSnippet'), 'Assist history rows show the last turn');
ok(/-webkit-line-clamp: 2/.test(src('views/chat/chat.css')) && /-webkit-line-clamp: 2/.test(src('views/agent-page.css')), 'Home and Assist last-turn previews wrap to two lines');
ok(/\.hc-row \.home-sr \.hc-snip/.test(src('views/chat/chat.css')), 'Home snippet nowrap from .home-sr span does not win');
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/.*$/gm, '$1');
ok(cmp.includes('v.onAgentSend(') && !/resolveEditIntent|normalizeArgs|wsCommit|\.commit\(/.test(code(cmp)) && !/resolveEditIntent|normalizeArgs|wsCommit/.test(code(src('views/chat/CompareColumns.jsx'))), 'Auto and offline turns go through v.onAgentSend (normalizeArgs then resolveEditIntent inside); the view never edits');

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
