// Session rail on Home (docs/requirements/home-hub.prd.md SES-001 to SES-010; canvas board HM17): the section models are pure
// (workspace/logic/sessionRail.js), the session record gains status / pinned / paneTabs / outputs / changes additively (agent/sessions.ts
// patch). SES-009 sync is proved against a stubbed organisation records API. Hand-computed cases only. Usage: node scripts/test-session-rail.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import * as R from '../src/workspace/logic/sessionRail.ts';
import { createSessions, mergeSessionLists, mergeSessionText } from '../src/agent/sessions.ts';
import { openRemoteStorage } from '../src/projects/remoteStorage.ts';
import { createJobs } from '../src/workspace/shell/jobStore.ts';
import { runningJobs } from '../src/workspace/logic/activity.js';
import { buildGrounding, chatHistory } from '../src/agent/models.js';
import rail from '../src/i18n/ws/rail.json' with { type: 'json' };

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };
const eq = (a, b, m) => ok(isDeepStrictEqual(a, b), m + (isDeepStrictEqual(a, b) ? '' : ' :: got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b)));
const src = (p) => readFileSync(fileURLToPath(new URL('../src/' + p, import.meta.url)), 'utf8');
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

// ---- SES-001: open / closed, remembered, narrow starts closed and opens as an overlay
eq(R.startOpen(null, 1600), false, 'a wide window with nothing stored starts closed (owner 2026-11-03)');
eq(R.startOpen(true, 1600), true, 'a stored open state wins on a wide window');
eq(R.startOpen(false, 1600), false, 'a stored closed state wins on a wide window');
eq(R.startOpen(true, 1024), false, 'below 1100 px the rail starts closed, whatever is stored');
eq([R.railMode(false, 1600), R.railMode(true, 1600), R.railMode(true, 1024), R.railMode(false, 1024)], ['closed', 'docked', 'overlay', 'closed'], 'rail mode: closed, docked, overlay below 1100 px');
eq(R.readPref('{"open":false,"fold":{"ctx":true}}'), { open: false, fold: { ctx: true } }, 'the stored pref reads open and folds');
eq(R.readPref('not json'), { open: null, fold: {} }, 'a broken pref reads as nothing stored');
eq(R.readPref('{"open":"yes","fold":[1]}'), { open: null, fold: {} }, 'wrong types read as nothing stored');

// ---- migration (additive): old records read as done, unpinned, no pane tabs, outputs or changes
const old = { id: 's1', title: 'Old', project: 'RIV', version: 'v1', preset: null, created: 10, updated: 20, turns: [] };
eq(R.migrate(old), { ...old, status: 'done', pinned: false, paneTabs: [], outputs: [], changes: [] }, 'an old record gains the new fields with their defaults');
eq(R.migrate({ ...old, status: 'waiting', pinned: true, paneTabs: [{ id: 'F85', props: null }] }).paneTabs, [{ id: 'F85', props: null }], 'a new record keeps its own values');
eq(R.migrate({ ...old, status: 'bogus', pinned: 'x', paneTabs: 'no' }).status + '|' + R.migrate({ ...old, pinned: 'x' }).pinned + '|' + R.migrate({ ...old, paneTabs: 'no' }).paneTabs.length, 'done|false|0', 'bad values fall back to the defaults');
eq(R.migrate(null), null, 'no record, no session');

// sessions.patch: only the new fields, the rest untouched, updated not bumped (the list order stays)
{
  let clock = 1000;
  const S = createSessions(mem(), () => clock);
  const a = S.create({ project: 'RIV', version: 'v1' });
  clock = 2000;
  const p = S.patch(a.id, { paneTabs: [{ id: 'F85', props: null }], title: 'hacked', turns: [1], pinned: true });
  eq([p.paneTabs.length, p.title, p.turns.length, p.pinned, p.updated], [1, '', 0, true, 1000], 'patch writes paneTabs and pinned only, keeps title, turns and updated');
  eq(S.patch('nope', { pinned: true }), null, 'patch on an unknown id is null');
  S.save(a.id, [{ role: 'user', text: 'hello', t: 1 }]);
  eq(S.get(a.id).paneTabs, [{ id: 'F85', props: null }], 'a later save of the thread keeps the pane tabs');
}

// ---- SES-002 Environment
eq(R.environment({ info: { name: 'Riverside Depot', version: 'Update 1', dataDate: '2026-11-02' }, spider: false }), { name: 'Riverside Depot', version: 'Update 1', dataDate: '2026-11-02', engine: 'daygrid' }, 'environment reads name, version and data date of the status bar, day grid engine');
eq(R.environment({ info: { name: 'X', version: '', dataDate: '' }, spider: true }).engine, 'spider', 'a Spider profile reads spider');
eq(R.environment({ info: null }), null, 'no schedule open, no environment');
eq(R.environment({ info: { name: '' } }), null, 'an empty name is no schedule');

// ---- SES-003 Context: the sizes of the grounding actually sent, by kind
// a hand-made system text: preamble 10 chars + '\n' ... the split counts each block from its header to the next header
const sys = 'preamble.\n--- HOW TO ANSWER ---\nabc\n\n--- PROJECT ---\n0123456789\n\n--- KNOWLEDGE NETWORK ---\nxy\n\n--- FEATURE CATALOGUE ---\nF1\n\n';
// preamble 'preamble.\n' = 10 chars -> tools; 'how to answer' block '--- HOW TO ANSWER ---\nabc\n\n' = 21+1+3+2 = 27 -> tools; 37 tools
// '--- PROJECT ---\n0123456789\n\n' = 15+1+10+2 = 28 -> facts; '--- KNOWLEDGE NETWORK ---\nxy\n\n' = 25+1+2+2 = 30 -> memory
// '--- FEATURE CATALOGUE ---\nF1\n\n' = 25+1+2+2 = 30 -> catalogue
eq(R.splitGrounding(sys), { facts: 28, catalogue: 30, memory: 30, tools: 37 }, 'splitGrounding counts each block by kind (hand-counted)');
const hist = [{ role: 'user', content: 'x'.repeat(400) }, { role: 'assistant', content: 'y'.repeat(400) }];
// messages 800 chars = 200 tokens; facts 28 -> 7; catalogue 30 -> 8 (ceil 7.5); memory 30 -> 8; tools 37 -> 10 (ceil 9.25); window 1000 tokens
const c = R.contextModel({ system: sys, history: hist, window: 1000, model: true });
eq(c.kinds.map(k => [k.kind, k.tokens, k.pct]), [['messages', 200, 20], ['facts', 7, 0.7], ['catalogue', 8, 0.8], ['memory', 8, 0.8], ['tools', 10, 1]], 'tokens = ceil(chars / 4), pct of the window to 0.1');
eq([c.tokens, c.used], [233, 23], 'used 233 of 1000 tokens = 23 %');
eq(c.mode, 'model', 'with a model the section reads % used');
const off = R.contextModel({ system: sys, history: [], window: 1000, model: false });
eq([off.mode, off.kinds.find(k => k.kind === 'facts').kb], ['rules', 0.1], 'offline: the rule engine mode with KB sizes (28 chars = 0.0273 KB -> 0.1 KB minimum shown)');
eq(R.contextModel({ system: '', history: [], window: 0, model: true }).used, 0, 'a zero window reads 0 %, never NaN');
// the real grounding: the numbers come from buildGrounding and chatHistory (the same calls agentSend makes)
{
  const project = { name: 'Demo', activities: [{ id: 'A1', name: 'Dig', dur: 3, preds: [] }, { id: 'A2', name: 'Pour', dur: 2, preds: ['A1'] }], resources: [] };
  const g = buildGrounding({ project, message: '' });
  const msgs = [{ role: 'user', text: 'Why does A2 start on day 3?', t: 1 }, { role: 'agent', text: 'A2 follows A1 (3 days).', t: 2 }];
  const m = R.contextModel({ system: g.system, history: chatHistory(msgs), window: 200000, model: true });
  const sum = m.kinds.reduce((s, k) => s + k.chars, 0);
  eq(sum, g.system.length + chatHistory(msgs).reduce((s, h) => s + h.content.length, 0), 'the kinds add up to the system text plus the history sent, char for char');
  ok(m.kinds.find(k => k.kind === 'facts').chars > 0, 'the PROJECT and ACTIVITIES blocks count as schedule facts');
}

// ---- SES-003 Compact: older turns become one summary turn; pending proposals and the last turns stay
{
  const turns = [
    { role: 'user', text: 'Show schedule summary', t: 1 },
    { role: 'agent', text: 'a'.repeat(900), t: 2 },
    { role: 'user', text: 'Delay Groundworks by 10 days', t: 3 },
    { role: 'agent', text: 'Proposal', t: 4, proposal: { id: 'p1', status: 'pending', summary: 'Delay Groundworks by 10 days', edits: [{}] } },
    { role: 'user', text: 'Add public holidays', t: 5 },
    { role: 'agent', text: 'Done', t: 6, proposal: { id: 'p2', status: 'accepted', summary: 'Holidays', edits: [{}, {}] } },
    { role: 'user', text: 'What is critical?', t: 7 },
    { role: 'agent', text: 'b'.repeat(900), t: 8 },
  ];
  const r = R.compact(turns, { keep: 2, t: 99 });
  eq(r.ok, true, 'compact ok');
  // stays: t1 (the first question names the session), t4 (pending proposal), t7, t8 (the last 2); folded: t2, t3, t5, t6 (4 turns)
  eq(r.turns.map(x => x.t), [1, 99, 4, 7, 8], 'the first question, the summary turn, the pending proposal turn, then the last 2 turns');
  eq(r.summary, { n: 4, asked: ['Delay Groundworks by 10 days', 'Add public holidays'], accepted: 1, rejected: 0 }, 'the summary lists what was asked and what was decided');
  eq(R.changes({ turns: r.turns, undoTop: true }).map(x => [x.t, x.state, x.edits, x.undo]), [[6, 'accepted', 2, true], [4, 'pending', 1, false]], 'Changes still lists the folded accepted change (Undo while its step is the top one) and the pending one');
  eq([r.turns[1].role, r.turns[1].compact, r.turns[1].mode], ['agent', true, 'rules'], 'the summary is a rules agent turn marked compact');
  const before = chatHistory(turns).reduce((s, h) => s + h.content.length, 0);
  const after = chatHistory(R.withSummaryText(r.turns, 'Summary of 5 earlier turns.')).reduce((s, h) => s + h.content.length, 0);
  ok(after < before, 'compact reduces the message share sent (' + before + ' -> ' + after + ' chars)');
  eq(R.compact(turns.slice(0, 4), { keep: 2, t: 1 }), { ok: false, error: 'nothing to compact' }, 'one turn to fold (t2; t1 is the first question, t3 and t4 the last 2): nothing to compact');
  eq(R.compact(turns, { keep: 2, t: 99 }).turns[1].text, '', 'the core leaves the text to the view (tr); withSummaryText sets it');
  { const again = R.compact([{ role: 'user', text: 'first', t: 0 }, { role: 'agent', text: 'x', t: 1, compact: true, changes: [{ t: 1, id: 'p0', state: 'accepted' }] }, ...turns.slice(4)], { keep: 2, t: 50 });
    eq(again.summary.n, 3, 'an earlier summary is folded into the new one (counted as a turn)');
    eq(again.turns[1].changes.map(x => x.id), ['p2', 'p0'], 'and its folded changes carry over'); }
}

// ---- SES-004 Connectors
eq(R.connectors({ providers: [], extensions: [] }), { count: 0, rows: [] }, 'no model, no extension: 0 connected');
eq(R.connectors({ providers: [{ id: 'ollama', name: 'Ollama (local)', ready: false }, { id: 'claude-login', name: 'Claude (login)', ready: true }], extensions: [{ id: 'x1', name: 'Mod one' }] }),
  { count: 2, rows: [{ id: 'claude-login', name: 'Claude (login)', kind: 'model' }, { id: 'x1', name: 'Mod one', kind: 'extension' }] }, 'connected models then started extensions; not connected ones are left out');

// ---- SES-005 Outputs: newest first, five shown, the rest behind Show more
{
  const turns = [
    { role: 'agent', t: 10, text: 'x', sources: [{ n: 1, cite: 'Calendar wd5', factId: 'f1' }] },
    { role: 'agent', t: 30, text: 'x', refs: [{ kind: 'screen', label: 'Critical path list', to: ['gantt', 'crit'] }] },
    { role: 'agent', t: 20, text: 'x', skillRun: { title: 'Health report' } },
    { role: 'agent', t: 40, text: 'x', proposal: { status: 'pending', rows: [{ field: 'dur' }] } },
  ];
  const stored = [{ kind: 'export', id: 'e1', title: 'XER export', at: 25 }, { kind: 'report', id: 'r1', title: 'A', at: 5 }, { kind: 'report', id: 'r2', title: 'B', at: 5 }];
  const o = R.outputs({ turns, stored, max: 5 });
  eq(o.shown.map(x => x.title), ['Critical path list', 'XER export', 'Health report', 'Calendar wd5', 'A'], 'newest first; equal times by title; edits stay in Changes');
  eq(o.more, 1, 'one more behind Show more');
  eq(o.shown[0].open, { tab: 'gantt', sub: 'crit' }, 'a screen output opens its tab');
  eq(o.shown[2].open, { feature: 'F86', props: { tab: 'run' } }, 'a skill run opens its window (in the work pane on Home)');
  eq(R.outputs({ turns: [], stored: [] }), { shown: [], more: 0, total: 0 }, 'no outputs');
}

// ---- SES-006 Changes: the session's proposals, with edits, finish delta, checks and state
{
  const turns = [
    { role: 'agent', t: 1, proposal: { id: 'p1', status: 'accepted', summary: 'Public holidays 2024 on wd5', edits: new Array(12).fill({}), impact: { delta: 3, unit: 'd' } } },
    { role: 'agent', t: 2, proposal: { id: 'p2', status: 'pending', summary: 'Delay Groundworks by 10 days', edits: [{}], impact: { delta: 10, unit: 'd' } } },
    { role: 'agent', t: 3, proposal: { id: 'p3', status: 'rejected', summary: 'Crash A7', edits: [{}, {}] } },
    { role: 'agent', t: 4, proposal: { id: 'p4', status: 'pending', summary: 'Add a pump', structural: true, rows: [{ field: 'add' }, { field: 'warning' }, { field: 'warning' }] } },
    { role: 'agent', t: 5, proposal: { id: 'p5', status: 'pending', summary: 'Plan only', planOnly: true, edits: [{}] } },
  ];
  const ch = R.changes({ turns, undoTop: true });
  eq(ch.map(x => [x.t, x.title, x.edits, x.finishDelta, x.warnings, x.state]), [
    [5, 'Plan only', 1, null, 0, 'plan'],
    [4, 'Add a pump', 1, null, 2, 'pending'],
    [3, 'Crash A7', 2, null, 0, 'rejected'],
    [2, 'Delay Groundworks by 10 days', 1, 10, 0, 'pending'],
    [1, 'Public holidays 2024 on wd5', 12, 3, 0, 'accepted'],
  ], 'newest first: edits (structural rows without warnings), finish delta, warnings as checks, state');
  eq(ch.map(x => x.undo), [false, false, false, false, true], 'Undo only on the newest accepted change while the undo step is its own');
  eq(R.changes({ turns, undoTop: false }).some(x => x.undo), false, 'no undo step: no Undo');
  eq(R.changes({ turns: [...turns, { role: 'agent', t: 6, proposal: { id: 'p6', status: 'accepted', summary: 'Later', edits: [{}] } }], undoTop: true }).filter(x => x.undo).map(x => x.t), [6], 'Undo moves to the newer accepted change');
  eq(R.counts(ch), { pending: 2, accepted: 1 }, 'counts: 2 waiting for Accept (plan-only is not), 1 applied');
}

// ---- SES-007 Background tasks: running with age, then N finished since the session started
{
  const running = [{ id: 'opt', kind: 'optimize', detail: '', pause: true }, { id: 'imp1', kind: 'import', detail: 'a.xer', at: 1000, cancel: true }, { id: 'mc', kind: 'montecarlo', detail: 'workers 4', cancel: true, stopping: true }];
  const seen = { opt: 0, mc: 62000 };
  const t = R.tasks({ running, seen, now: 100000, updates: [
    { t: 1, kind: 'level', when: new Date(90000).toISOString() }, { t: 2, kind: 'optimize', when: new Date(80000).toISOString() },
    { t: 3, kind: 'accepted', when: new Date(85000).toISOString() }, { t: 4, kind: 'import', when: new Date(10000).toISOString() } ], since: 50000 });
  // opt: seen at 0 -> 100 s -> 1 m (whole minutes from 60 s); imp1: at 1000 -> 99 s -> 1 m; mc: seen 62000 -> 38 s
  eq(t.rows.map(r => [r.id, r.age.n, r.age.unit, r.stop, r.stopping]), [['opt', 1, 'm', true, false], ['imp1', 1, 'm', true, false], ['mc', 38, 's', true, true]], 'age in s below a minute, m below an hour; Stop where the job can stop');
  eq(t.finished, 2, 'finished: level and optimize after the session started (accepted is a change, the import was before)');
  eq(R.ageOf(3 * 3600000 + 1), { n: 3, unit: 'h' }, 'hours from an hour up');
  eq(R.tasks({ running: [], seen: {}, now: 0, updates: null, since: 0 }), { rows: [], finished: 0, scope: 'session' }, 'nothing running, nothing finished');
}

// ---- SES-008 Switcher: this schedule's sessions grouped, pinned first, the current one marked; resume carries the pane tabs
{
  const day = 86400000, dayStart = 10 * day; // local midnight from the view
  const list = [
    { id: 'a', title: 'Holiday calendar check', project: 'RIV', updated: dayStart + 5000, turns: [{ role: 'agent', proposal: { status: 'pending' } }], paneTabs: [{ id: 'F85' }, { id: 'F03' }] },
    { id: 'b', title: 'Why does A23 start so late?', project: 'RIV', updated: dayStart + 1000, turns: [{ role: 'user', text: 'q' }] },
    { id: 'c', title: 'Weekly look-ahead', project: 'RIV', updated: dayStart - 5000, pinned: true, turns: [], outputs: [{ id: 1 }, { id: 2 }, { id: 3 }] },
    { id: 'd', title: 'Delay scenarios', project: 'RIV', updated: dayStart - 2 * day, turns: [] },
    { id: 'e', title: 'Other schedule', project: 'OTH', updated: dayStart + 9000, turns: [] },
    { id: 'f', title: '', project: 'RIV', updated: dayStart - 40 * day, turns: [] },
  ];
  const g = R.switcher(list, { project: 'RIV', current: 'a', query: '', dayStart });
  eq(g.map(x => [x.group, x.items.map(i => i.id)]), [['pinned', ['c']], ['today', ['a', 'b']], ['week', ['d']], ['older', ['f']]], 'pinned first, then today / yesterday / last 7 days / older; other schedules left out (SES-010 is P1)');
  eq(g[1].items[0], { id: 'a', title: 'Holiday calendar check', current: true, paneTabs: 2, pending: 1, outputs: 0, status: 'waiting', pinned: false }, 'a row carries its pane tabs and what waits for Accept');
  eq(g[3].items[0].title, '', 'an untitled session keeps an empty title (the view says New session)');
  eq(R.switcher(list, { project: 'RIV', current: null, query: 'why', dayStart }).map(x => x.items.map(i => i.id)), [['b']], 'search matches the title');
  eq(R.switcher(list, { project: 'RIV', current: null, query: 'zzz', dayStart }), [], 'no hit, no group');
  eq(R.statusOf({ turns: [{ role: 'agent', proposal: { status: 'pending' } }] }, false), 'waiting', 'a pending proposal: waiting for Accept');
  eq(R.statusOf({ turns: [] }, false), 'new', 'no turns: new');
  eq(R.statusOf({ turns: [{ role: 'user', text: 'q' }] }, true), 'running', 'busy: running');
  eq(R.statusOf({ turns: [{ role: 'user', text: 'q' }, { role: 'agent', text: 'a' }] }, false), 'done', 'answered: done');
}
// pane tabs of the home dock group, and what a resume opens and closes
{
  const ws = { wins: { F85: { id: 'F85', props: null }, F03: { id: 'F03', props: { tab: 'x' } }, F10: { id: 'F10', props: null } },
    groups: [{ gid: 'g1', mode: 'dock', zone: 'home', keys: ['F85', 'F03'], active: 'F03' }, { gid: 'g2', mode: 'float', keys: ['F10'], active: 'F10' }] };
  eq(R.paneTabs(ws), [{ id: 'F85', props: null }, { id: 'F03', props: { tab: 'x' } }], 'pane tabs: the home dock group in order, with props');
  eq(R.paneTabs({ wins: {}, groups: [] }), [], 'no pane, no tabs');
  eq(R.paneTabs(null), [], 'no layout, no tabs');
  eq(R.resumePlan(ws, [{ id: 'F102', props: null }, { id: 'F85', props: null }]), { close: ['F03'], open: [{ id: 'F102', props: null }] }, 'resume closes the pane tabs the session did not have and opens the missing ones');
  eq(R.sameTabs([{ id: 'F85', props: null }], [{ id: 'F85', props: null }]), true, 'same tabs');
}

// ---- SES-010: every schedule's sessions, grouped by schedule, the open schedule first; search; pin
{
  const day = 86400000, dayStart = 10 * day;
  const list = [
    { id: 'a', title: 'Holiday calendar check', project: 'RIV', updated: dayStart + 5000, turns: [] },
    { id: 'b', title: 'Crane plan', project: 'OTH', updated: dayStart + 9000, turns: [] },
    { id: 'c', title: 'Weekly look-ahead', project: 'RIV', updated: dayStart - 5000, pinned: true, turns: [] },
    { id: 'd', title: 'Old tender', project: 'TND', updated: dayStart - 40 * day, turns: [] },
    { id: 'e', title: 'Loose question', project: '', updated: dayStart + 100, turns: [] },
  ];
  const names = { RIV: 'Riverside Depot', OTH: 'Other works' };
  const all = R.switcherAll(list, { project: 'RIV', current: 'a', query: '', dayStart, names });
  // RIV is open: first. Then by newest session: OTH (dayStart+9000), '' (dayStart+100), TND (40 days ago)
  eq(all.map(x => [x.project, x.name, x.open]), [['RIV', 'Riverside Depot', true], ['OTH', 'Other works', false], ['', '', false], ['TND', 'TND', false]], 'one group per schedule, the open one first, then by newest session; a schedule with no known name shows its code');
  eq(all[0].groups.map(g => [g.group, g.items.map(i => i.id)]), [['pinned', ['c']], ['today', ['a']]], 'inside a schedule the day groups stay, pinned first');
  eq(all[0].groups[0].items[0].pinned, true, 'a row says whether it is pinned');
  eq(R.switcherAll(list.slice(0, 2), { project: 'RIV', current: null, query: '', dayStart, names }).map(x => x.project), ['RIV', 'OTH'], '2 schedules give 2 groups, the open one first (PRD acceptance)');
  eq(R.switcherAll(list, { project: 'RIV', current: null, query: 'crane', dayStart, names }).map(x => [x.project, x.groups[0].items[0].id]), [['OTH', 'b']], 'search matches the title across schedules');
  eq(R.switcherAll(list, { project: 'RIV', current: null, query: 'other', dayStart, names }).map(x => x.project), ['OTH'], 'and the schedule name');
  eq(R.switcherAll(list, { project: 'NONE', current: null, query: '', dayStart, names })[0].project, 'OTH', 'no schedule open: newest schedule first');
  eq(R.switcherAll([], { project: 'RIV', current: null, query: '', dayStart }), [], 'no sessions, no group');
  // a pin survives a reload: it is written to the store (patch) and read back by a new store on the same storage
  const storage = mem();
  const S1 = createSessions(storage, () => 1000), x = S1.create({ project: 'RIV' });
  S1.patch(x.id, { pinned: true });
  const S2 = createSessions(storage, () => 1000);
  eq(R.switcherAll(S2.list(), { project: 'RIV', current: null, query: '', dayStart: 0 })[0].groups[0], { group: 'pinned', items: [{ id: x.id, title: '', current: false, paneTabs: 0, pending: 0, outputs: 0, status: 'new', pinned: true }] }, 'a pin survives a reload (a new store on the same storage reads it)');
}

// ---- SES-009: the session list merges three ways by id when two devices write it (agent/sessions.ts mergeSessionLists)
{
  const s = (id, updated, title = id) => ({ id, title, updated, turns: [] });
  const prior = [s('a', 1), s('b', 1), s('c', 1)];
  // mine: added m, changed a (updated 5), deleted c; theirs: added t, changed b (updated 4), deleted nothing
  const mine = [s('m', 6), s('a', 5, 'a mine'), s('b', 1)];
  const theirs = [s('t', 7), s('a', 1), s('b', 4, 'b theirs'), s('c', 1)];
  eq(mergeSessionLists(prior, mine, theirs).map(x => [x.id, x.title]), [['t', 't'], ['m', 'm'], ['a', 'a mine'], ['b', 'b theirs']], 'both new sessions stay, each side keeps its own change, my delete of an unchanged session holds; newest first');
  eq(mergeSessionLists([s('a', 1)], [s('a', 3, 'mine')], [s('a', 2, 'theirs')]).map(x => x.title), ['mine'], 'both changed one session: the newer one wins');
  eq(mergeSessionLists([s('a', 1)], [s('a', 2, 'mine')], [s('a', 2, 'theirs')]).map(x => x.title), ['mine'], 'a tie keeps mine');
  eq(mergeSessionLists([s('a', 1)], [s('a', 1, 'changed')], []).map(x => x.title), ['changed'], 'they deleted it but I changed it: it stays');
  eq(mergeSessionLists([s('a', 1)], [], [s('a', 1, 'theirs edit')]).map(x => x.title), ['theirs edit'], 'I deleted it but they changed it: it stays');
  eq(mergeSessionLists(undefined, [s('a', 1)], [s('b', 2)]).map(x => x.id), ['b', 'a'], 'no prior (first write of a new organisation): a union');
  eq(JSON.parse(mergeSessionText('not json', JSON.stringify([s('a', 1)]), JSON.stringify([s('b', 2)]))).map(x => x.id), ['b', 'a'], 'mergeSessionText reads broken text as an empty list');
  const big = Array.from({ length: 150 }, (_, i) => s('m' + i, i)), big2 = Array.from({ length: 150 }, (_, i) => s('t' + i, 1000 + i));
  eq(mergeSessionLists([], big, big2).length, 200, 'the merged list keeps the store cap (200)');
}

// SES-009 round trip with a stubbed remote (the organisation records API: list, PUT with base, 409 with the current record)
{
  const rec = new Map(), asked = []; let stamp = 0;
  // an older build's organisation-wide list: it cannot be attributed to a user, so nobody reads, merges or overwrites it
  rec.set('session/all', { kind: 'session', id: 'all', data: JSON.stringify([{ id: 'legacy', title: 'Old shared', updated: 1, turns: [] }]), updatedAt: 't0' });
  const fetchImpl = async (u, init = {}) => {
    const m = /\/records\/(\w+)(?:\/([^/?]+))?(?:\?.*)?$/.exec(u), kind = m[1], id = m[2] && decodeURIComponent(m[2]), key = kind + '/' + id;
    const isOptional = /[?&]optional=1\b/.test(u);
    asked.push((init.method || 'GET') + ' ' + key);
    const json = (status, body) => ({ ok: status < 300, status, json: async () => body });
    if (m[2] && !/^[\w.:-]+$/.test(m[2])) return json(404, {}); // the server's route takes the raw id as [\w.:-]+ (records.mjs recordRoutes)
    if (!init.method || init.method === 'GET') return id ? (rec.has(key) ? json(200, rec.get(key)) : (isOptional ? json(200, { missing: true }) : json(404, {}))) : json(200, [...rec.values()].filter(r => r.kind === kind));
    if (init.method === 'PUT') {
      const b = JSON.parse(init.body), cur = rec.get(key);
      if (b.base != null && cur && cur.updatedAt !== b.base) return json(409, { conflict: true, current: cur });
      const r = { kind, id, data: b.data, updatedAt: 't' + (++stamp) }; rec.set(key, r); return json(200, r);
    }
    rec.delete(key); return json(200, {});
  };
  let clock = 100;
  // one user (id 7) on device A and device B
  const A = await openRemoteStorage({ org: 'o1', fetchImpl, user: 7 }), B = await openRemoteStorage({ org: 'o1', fetchImpl, user: 7 });
  const SA = createSessions(A, () => clock), SB = createSessions(B, () => clock);
  const a1 = SA.create({ project: 'RIV' }); SA.save(a1.id, [{ role: 'user', text: 'From device A', t: 1 }]); SA.patch(a1.id, { outputs: [{ kind: 'report', id: 'r1', title: 'Health report', at: 2 }] });
  await A.flush();
  clock = 200;
  const b1 = SB.create({ project: 'RIV' }); SB.save(b1.id, [{ role: 'user', text: 'From device B', t: 3 }]); // B opened before A wrote: its write meets a 409 and merges
  await B.flush();
  eq([A.errors, B.errors], [[], []], 'both devices wrote without an error');
  const C = await openRemoteStorage({ org: 'o1', fetchImpl, user: 7 }), SC = createSessions(C);
  eq(SC.list().map(x => x.title).sort(), ['From device A', 'From device B'], 'a third device (a reload) sees the sessions of A and B');
  eq(SC.get(a1.id).outputs.map(o => o.title), ['Health report'], 'with their outputs');
  eq(SB.list().map(x => x.id).sort(), [a1.id, b1.id].sort(), 'device B holds the merged list after its write');
  ok(rec.has('session/u.7') && !rec.has('session/u.8'), 'the list is stored under the user\'s own record id (session/u.7)');
  // another user (id 8) of the same organisation: never sees, reads or merges user 7's list
  const n0 = asked.length, D = await openRemoteStorage({ org: 'o1', fetchImpl, user: 8 }), SD = createSessions(D);
  eq(SD.list(), [], 'user 8 sees none of user 7\'s sessions');
  const d1 = SD.create({ project: 'RIV' }); SD.save(d1.id, [{ role: 'user', text: 'From user 8', t: 5 }]); await D.flush();
  eq([...new Set(asked.slice(n0).filter(x => / session\//.test(x)))], ['GET session/u.8', 'PUT session/u.8'],'user 8 asks for and writes its own record only (no session list, no other id)');
  eq(asked.filter(x => /^GET session\/$|session\/undefined/.test(x)), [], 'nobody lists the session records of the organisation');
  eq(createSessions(await openRemoteStorage({ org: 'o1', fetchImpl, user: 7 })).list().map(x => x.title).sort(), ['From device A', 'From device B'], 'user 7 still sees only their own two');
  eq([asked.filter(x => /session\/all/.test(x)), JSON.parse(rec.get('session/all').data)[0].id], [[], 'legacy'], 'an older session/all record is never read, merged or overwritten');
  // no user id known: the sessions stay in the browser
  const local0 = mem(), E = await openRemoteStorage({ org: 'o1', fetchImpl, local: local0 }), n1 = asked.length;
  createSessions(E).create({ project: 'RIV' }); await E.flush();
  eq([asked.slice(n1).filter(x => / session\//.test(x)), JSON.parse(local0.getItem('airl.agent.sessions.v1')).length], [[], 1], 'with no user id the sessions stay local');
  // offline: a plain localStorage-shaped store, no network, the same behaviour as before
  const local = mem(), SL = createSessions(local), l1 = SL.create({ project: 'RIV' });
  eq(JSON.parse(local.getItem('airl.agent.sessions.v1')).map(x => x.id), [l1.id], 'offline the sessions stay in the browser storage');
}

// ---- jobs carry the session that started them; Background tasks filters by it, all jobs when none carries one
{
  const J = createJobs(() => 0);
  J.start({ id: 'level:1', kind: 'level', session: 's1' });
  J.start({ id: 'imp', kind: 'import' });
  eq(J.list().map(j => [j.id, j.session]), [['level:1', 's1'], ['imp', null]], 'a job keeps the session that started it (none: null)');
  const run = runningJobs({ mc: null, drag: null, opt: { running: true, paused: false, iter: 3, session: 's2' }, workers: 0, jobs: J.list() });
  eq(run.map(j => [j.id, j.session]), [['opt', 's2'], ['level:1', 's1'], ['imp', null]], 'runningJobs passes the session on (the optimizer from its run)');
  const tk = (session, running) => R.tasks({ running, seen: {}, now: 0, updates: [], since: 0, session });
  eq([tk('s1', run).rows.map(r => r.id), tk('s1', run).scope], [['level:1'], 'session'], 'with tagged jobs the rail lists this session\'s own');
  eq(tk('s9', run).rows.map(r => r.id), [], 'another session sees none of them');
  const untagged = run.map(j => ({ ...j, session: null }));
  eq([tk('s1', untagged).rows.map(r => r.id), tk('s1', untagged).scope], [['opt', 'level:1', 'imp'], 'all'], 'no job names a session: every running job shows (scope all, the view says so)');
  eq(tk('s1', []).scope, 'session', 'nothing running: no note');
  ok(/\bopt\.session\s*=/.test(src('workspace/logic/optRun.ts')), 'an optimize started from a Skedy session (chatOptimise) carries the session id');
}

// ---- wiring: one slot in HomeTab, lazy view, Accept through agentDecide, strings in EN and ID
{
  const home = src('workspace/shell/InspectorPanel.jsx'), view = src('views/SessionRail.tsx');
  ok(/lazy\(\(\) => import\('\.\.\/\.\.\/views\/SessionRail\.tsx'\)\)/.test(home), 'the right panel loads the rail with React.lazy (X-003)');
  eq((home.match(/<SessionRail /g) || []).length, 1, 'the right panel has one slot for the rail, on top of the Home column');
  ok(!/SessionRail/.test(src('views/HomeTab.tsx')), 'HomeTab no longer mounts the rail itself');
  ok(/app\.agentDecide\(/.test(view) && !/\.commit\(|resolveEditIntent|engine\.js/.test(view), 'Accept and Reject call agentDecide, the proposal path itself; the rail never commits');
  ok(!/className="(home|overlay)[ "]|className=\{?'(home|overlay)[ ']/.test(view), 'no global .home / .overlay class reused');
  ok(/aria-expanded/.test(view) && /Escape/.test(view), 'the toggle carries aria-expanded; Esc closes the overlay');
  const en = Object.keys(rail.en).sort(), id = Object.keys(rail.id).sort();
  eq(id, en, 'rail strings: the same keys in EN and ID (' + en.length + ')');
  ok(en.every(k => k.startsWith('ws.rail.')), 'every key is ws.rail.*');
  const used = [...view.matchAll(/tr\('(ws\.rail\.[a-z0-9_]+)'/g)].map(m => m[1]);
  const missing = [...new Set(used)].filter(k => (k.endsWith('_') ? !en.some(x => x.startsWith(k)) : !(k in rail.en))); // a key ending in _ is a prefix the view completes
  eq(missing, [], 'every ws.rail key the view uses exists');
}

console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS');
process.exit(fails ? 1 : 0);
