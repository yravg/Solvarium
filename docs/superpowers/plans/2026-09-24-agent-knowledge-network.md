# Agent v2: sessions, templates, knowledge network, floating agent — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the SchedMate scheduling agent persistent chat history, task templates, a cross-project knowledge network with lessons and reference chips, and a floating button that opens it on every tab, without touching the AIRL engine, Gantt, histogram or Projects tab.

**Architecture:** Three pure modules under `app/src/agent/` (`sessions.js`, `presets.js`, `brain.js`) hold all new logic and are tested headlessly with node. `App.jsx` wires them into the existing `state.agent` (functional setState only) and exposes values through `agentVals()`. `AgentTab.jsx` grows a left rail (presets, references), a right rail (history) and a composer toolbar; a new `AgentDrawer.jsx` renders the floating button and reuses `<AgentTab compact />`.

**Tech Stack:** Vite 5, React 18 class component (`App.jsx`), plain JSX, localStorage, node test scripts (`scripts/test-*.mjs`), Playwright for the UI smoke.

**Spec:** `.claude/prds/schedmate-agent.prd.md` (requirements A–E, decisions D-01…D-10).

## Global Constraints

- `src/engine/engine.js` is not modified (D-01). `npm run test:engine` must stay green: j301_1 optimum 43, j12051_2 replay 227 d.
- `src/views/GanttTab.jsx`, the histogram code in `App.jsx`, and `src/projects/*` are not modified (D-02).
- Chained `setState` calls in `App.jsx` use the functional form (React 18 batching, see `HANDOFF.md`).
- New persistent keys: `airl.agent.sessions.v1`, `airl.agent.lessons.v1`. Sessions cap at 200.
- Palette and type stay the original SchedMate set: ink `#14332C`, cream `#F2EBDD` / `#FBF7EE`, flame `#D9482B`, Space Grotesk + IBM Plex Mono; buttons use the existing `.btn` classes.
- No wording, names or numbers from the Letter & COP vault (D-06). Presets and hints are written for schedules only.
- Docs, comments and commit messages are normal English. Commits end with the attribution trailers given in the session.

## Review Focus

1. **A pending proposal reopened from history after the project changed** — Accept must be impossible; the card shows "Expired · from <code>". Test pinned in Task 2 (`agMsgs` marks `expired`) and Task 7 (ProposalCard hides buttons).
2. **localStorage unavailable or full** (private window, quota) — sessions and lessons must fail silently and the agent must still answer. Test pinned in Task 1 (memory storage that throws on `setItem`).
3. **Preset on a project with no WBS** (PSPLIB sets) — fill must fall back to an activity id and still parse. Test pinned in Task 3 (`fillPreset` on j30).
4. **Same resource name in two projects** — one node, so lessons on `#LAB` in project A surface in project B; a different name must not link. Test pinned in Task 4.
5. **Floating button over the Simulate footer and tour** — the button must not cover the footer controls and hides while the tour is on. Test pinned in Task 6 (UI smoke checks the button's bottom edge is above the footer).

---

### Task 1: Session store (`sessions.js`) with tests

**Files:**
- Create: `app/src/agent/sessions.js`
- Create: `app/scripts/test-agent-sessions.mjs`
- Modify: `app/package.json` (add `test:agent-sessions`)

**Interfaces:**
- Produces: `createSessions(storage, now?) → { list(), get(id), create({project, version, preset}), save(id, turns), fork(id, untilIndex), remove(id) }`, `bucketSessions(list, query, now) → [{label, items}]`, `agoLabel(ms, now) → string`, `providerOf(session) → 'rules'|'llm'`.

- [ ] **Step 1: Write the failing test**

```js
// app/scripts/test-agent-sessions.mjs
import { createSessions, bucketSessions, agoLabel, providerOf } from '../src/agent/sessions.js';

let fail = 0;
const check = (name, cond, got) => { if (!cond) fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${got !== undefined ? '  → ' + got : ''}`); };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const DAY = 86400000;

// sessions round-trip
{
  let t = Date.parse('2026-09-24T10:00:00Z');
  const S = createSessions(mem(), () => t);
  const s = S.create({ project: 'DEMO-J30', version: 'Update 1', preset: null });
  S.save(s.id, [{ t: 1, role: 'user', text: 'Delay #Piling by 10 days' }, { t: 2, role: 'agent', text: 'ok', mode: 'rules', proposal: { status: 'pending', edits: [{ activityId: 'A7' }] } }]);
  const back = S.get(s.id);
  check('title from first user line', back.title === 'Delay #Piling by 10 days', back.title);
  check('turns and proposal survive', back.turns.length === 2 && back.turns[1].proposal.status === 'pending');
  check('project + version tagged', back.project === 'DEMO-J30' && back.version === 'Update 1');
  const f = S.fork(s.id, 0);
  check('fork keeps turns up to index', f.turns.length === 1 && /\(fork\)$/.test(f.title), f.title);
  check('list newest first', S.list()[0].id === f.id);
  S.remove(f.id);
  check('remove', S.list().length === 1);
  const task = S.create({ project: 'X', preset: 'Delay impact' });
  S.save(task.id, [{ t: 3, role: 'user', text: 'Delay #A by 2 days' }]);
  check('preset title', S.get(task.id).title === 'Delay impact: Delay #A by 2 days', S.get(task.id).title);
  check('provider from modes', providerOf(back) === 'rules' && providerOf({ turns: [{ role: 'agent', mode: 'llm:x' }] }) === 'llm');
}
// buckets + search
{
  const now = Date.parse('2026-09-24T15:00:00');
  const list = [
    { id: 'a', title: 'today', updated: now - 3600000, turns: [] },
    { id: 'b', title: 'yesterday', updated: now - DAY, turns: [] },
    { id: 'c', title: 'week', updated: now - 3 * DAY, turns: [] },
    { id: 'd', title: 'old', updated: now - 30 * DAY, turns: [{ role: 'user', text: 'piling lag' }] },
  ];
  const g = bucketSessions(list, '', now).map(x => x.label + ':' + x.items.map(i => i.id).join(''));
  check('four buckets', g.join('|') === 'Today:a|Yesterday:b|Last 7 days:c|Older:d', g.join('|'));
  const q = bucketSessions(list, 'PILING', now);
  check('search matches turn text', q.length === 1 && q[0].items[0].id === 'd');
  check('ago label', agoLabel(now - 6 * 3600000, now) === '6h ago' && agoLabel(now - 90000, now) === '2m ago');
}
// storage that throws must not break
{
  const bad = { getItem: () => { throw new Error('nope'); }, setItem: () => { throw new Error('full'); } };
  const S = createSessions(bad);
  const s = S.create({});
  check('create on broken storage returns a session', !!s && S.list().length === 0);
  check('save on broken storage returns null', S.save(s.id, []) === null);
}
console.log(fail ? `\n${fail} FAILED` : '\nall sessions checks passed');
process.exit(fail ? 1 : 0);
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd app && node scripts/test-agent-sessions.mjs`
Expected: FAIL with `Cannot find module '../src/agent/sessions.js'`

- [ ] **Step 3: Write minimal implementation**

```js
// app/src/agent/sessions.js
// Chat sessions for the scheduling agent: local-first, one JSON array under one key.
// A session is { id, title, project, version, preset, created, updated, turns, forkOf? }
// where turns are the agent messages exactly as App keeps them in state.agent.msgs.
const KEY = 'airl.agent.sessions.v1';
const MAX = 200;
const DAY = 86400000;

export function createSessions(storage, now = () => Date.now()) {
  const read = () => { try { return JSON.parse(storage.getItem(KEY) || '[]') || []; } catch { return []; } };
  const write = (list) => { try { storage.setItem(KEY, JSON.stringify(list.sort((a, b) => b.updated - a.updated).slice(0, MAX))); return true; } catch { return false; } };
  const uid = () => now().toString(36) + Math.random().toString(36).slice(2, 6);
  return {
    list: () => read().sort((a, b) => b.updated - a.updated),
    get: (id) => read().find(s => s.id === id) || null,
    create({ project = '', version = '', preset = null } = {}) {
      const s = { id: uid(), title: '', project, version, preset, created: now(), updated: now(), turns: [] };
      write([s, ...read()]);
      return s;
    },
    save(id, turns) {
      const list = read(); const s = list.find(x => x.id === id); if (!s) return null;
      s.turns = turns; s.updated = now();
      const first = turns.find(t => t.role === 'user');
      s.title = first ? (s.preset ? s.preset + ': ' : '') + String(first.text).slice(0, 60) : '';
      return write(list) ? s : null;
    },
    fork(id, until) {
      const src = read().find(x => x.id === id); if (!src) return null;
      const s = { ...src, id: uid(), title: (src.title || 'chat') + ' (fork)', created: now(), updated: now(), turns: src.turns.slice(0, until + 1), forkOf: id };
      write([s, ...read()]);
      return s;
    },
    remove: (id) => write(read().filter(s => s.id !== id)),
  };
}

export const providerOf = (s) => ((s.turns || []).some(t => /^llm/.test(t.mode || '')) ? 'llm' : 'rules');

export function bucketSessions(list, query = '', now = Date.now()) {
  const f = String(query).trim().toLowerCase();
  const hit = (s) => !f || (s.title || '').toLowerCase().includes(f) || (s.turns || []).some(t => String(t.text || '').toLowerCase().includes(f));
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const t0 = start.getTime();
  const groups = [['Today', t0], ['Yesterday', t0 - DAY], ['Last 7 days', t0 - 7 * DAY], ['Older', -Infinity]].map(([label, from]) => ({ label, from, items: [] }));
  for (const s of list) if (hit(s)) groups.find(g => s.updated >= g.from).items.push(s);
  return groups.filter(g => g.items.length);
}

export function agoLabel(ms, now = Date.now()) {
  const m = Math.max(0, Math.round((now - ms) / 60000));
  if (m < 1) return 'now';
  if (m < 60) return m + 'm ago';
  const h = Math.round(m / 60);
  if (h < 24) return h + 'h ago';
  return Math.round(h / 24) + 'd ago';
}
```

Add to `app/package.json` scripts: `"test:agent-sessions": "node scripts/test-agent-sessions.mjs"`.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd app && npm run test:agent-sessions`
Expected: `all sessions checks passed`

- [ ] **Step 5: Commit**

```bash
git add app/src/agent/sessions.js app/scripts/test-agent-sessions.mjs app/package.json
git commit -m "Agent: local session store with day buckets, search, fork"
```

---

### Task 2: Wire sessions into App state (persist, open, new, fork, delete, expired proposals)

**Files:**
- Modify: `app/src/App.jsx` (state init `:53`, `componentDidMount` `:60-75`, dataset reset `:587`, `agentDecide` `:1842`, `agentVals` `:1932-2010`)

**Interfaces:**
- Consumes: `createSessions`, `bucketSessions`, `agoLabel`, `providerOf` from Task 1.
- Produces in `v`: `agSessions: [{label, items:[{id, title, meta, active, onOpen, onDelete}]}]`, `agSessionQuery`, `onAgSessionQuery(e)`, `onAgSessionNew()`, `onAgFork(msgT)`, `agSessionCount`, and `agMsgs[i].expired` (boolean) + `agMsgs[i].proposal.expired`.
- Produces on the instance: `this.sessions`, `this.agentProjectTag() → { project: code, version: label }`.

- [ ] **Step 1: Add state and store**

In the `state` initialiser, extend the agent object:

```js
agent: { msgs: [], busy: false, ollamaOn: false, ollamaUrl: 'http://localhost:11434', ollamaModel: PREFERRED_OLLAMA_MODEL, ollamaHealth: null, liveTrainOn: true, lastDiagnoseId: null,
  sessionId: null, sessRev: 0, sessQuery: '', preset: null, draft: null, draftRev: 0, view: 'thread', grants: [], drawerOpen: false, brainRev: 0, focus: null },
```

Import at the top of `App.jsx`:

```js
import { createSessions, bucketSessions, agoLabel, providerOf } from './agent/sessions.js';
```

In `componentDidMount`, after `this.E = Engine;`:

```js
this.sessions = createSessions(typeof localStorage !== 'undefined' ? localStorage : { getItem: () => null, setItem: () => {} });
```

- [ ] **Step 2: Persist on every message change**

Add a `componentDidUpdate` next to `componentDidMount`:

```js
componentDidUpdate(prevProps, prevState) {
  const ag = this.state.agent;
  if (!this.sessions || ag.msgs === prevState.agent.msgs || !ag.msgs.length) return;
  let id = ag.sessionId;
  if (!id) {
    const tag = this.agentProjectTag();
    id = this.sessions.create({ project: tag.project, version: tag.version, preset: ag.preset }).id;
  }
  this.sessions.save(id, ag.msgs);
  // every save bumps sessRev so the history list re-reads the store
  this.setState(s => ({ agent: { ...s.agent, sessionId: id, sessRev: s.agent.sessRev + 1 } }));
}
agentProjectTag() {
  const c = this._custom && this._custom.proj;
  return { project: c ? c.code : (this.project ? (this.project.key || this.state.datasetKey) : ''), version: c ? c.label : '' };
}
```

- [ ] **Step 3: Session actions**

Add after `agentSetBusy`:

```js
agentSessionOpen = (id) => {
  const s = this.sessions.get(id); if (!s) return;
  this.setState(st => ({ agent: { ...st.agent, msgs: s.turns, sessionId: id, preset: s.preset || null, view: 'thread' } }));
};
agentSessionNew = () => this.setState(s => ({ agent: { ...s.agent, msgs: [], sessionId: null, preset: null, draft: '', draftRev: s.agent.draftRev + 1 } }));
agentSessionDelete = (id) => {
  if (typeof window !== 'undefined' && !window.confirm('Delete this chat?')) return;
  this.sessions.remove(id);
  this.setState(s => ({ agent: { ...s.agent, sessRev: s.agent.sessRev + 1, ...(s.agent.sessionId === id ? { msgs: [], sessionId: null, preset: null } : {}) } }));
};
agentFork = (msgT) => {
  const ag = this.state.agent;
  const idx = ag.msgs.findIndex(m => m.t === msgT);
  if (idx < 0 || !ag.sessionId) return;
  const f = this.sessions.fork(ag.sessionId, idx);
  if (f) this.agentSessionOpen(f.id);
};
```

In the dataset reset (`:587`) change `agent: { ...this.state.agent, msgs: [], busy: false }` to `agent: { ...this.state.agent, msgs: [], busy: false, sessionId: null, preset: null }`.

- [ ] **Step 4: Expired proposals**

At the top of `agentDecide`, after `const prop = ...`:

```js
const sess = ag.sessionId && this.sessions ? this.sessions.get(ag.sessionId) : null;
if (sess && sess.project && sess.project !== this.agentProjectTag().project) return; // expired: asked on another project
```

In `agentVals`, inside the `out.agMsgs = ag.msgs.map(...)` proposal object add:

```js
expired: m.proposal.status === 'pending' && !!sessProject && sessProject !== tag.project,
from: sessProject,
```

with, just before the map:

```js
const tag = this.agentProjectTag();
const sessNow = ag.sessionId && this.sessions ? this.sessions.get(ag.sessionId) : null;
const sessProject = sessNow ? sessNow.project : '';
```

- [ ] **Step 5: History values**

At the end of `agentVals` (before `return out`), add:

```js
if (this.sessions) {
  if (this._sessRev !== ag.sessRev) { this._sessList = this.sessions.list(); this._sessRev = ag.sessRev; }
  const now = Date.now();
  out.agSessionCount = (this._sessList || []).length;
  out.agSessionQuery = ag.sessQuery;
  out.onAgSessionQuery = (e) => { const q = e.target.value; this.setState(s => ({ agent: { ...s.agent, sessQuery: q } })); };
  out.agSessions = bucketSessions(this._sessList || [], ag.sessQuery, now).map(g => ({
    label: g.label,
    items: g.items.map(s => ({
      id: s.id, title: s.title || 'New chat', active: s.id === ag.sessionId,
      meta: `${agoLabel(s.updated, now)} · ${providerOf(s)} · ${s.turns.length} turns${s.project ? ' · ' + s.project : ''}`,
      onOpen: () => this.agentSessionOpen(s.id), onDelete: () => this.agentSessionDelete(s.id),
    })),
  }));
  out.onAgSessionNew = this.agentSessionNew;
  out.onAgFork = this.agentFork;
}
```

- [ ] **Step 6: Run the existing tests**

Run: `cd app && npm run test:agent && npm run test:engine`
Expected: both green (App.jsx is not imported by them, this is a guard).

- [ ] **Step 7: Commit**

```bash
git add app/src/App.jsx
git commit -m "Agent: persist chats as sessions; open, new, fork, delete; expired proposals"
```

---

### Task 3: Presets and prompt builder (`presets.js`) with tests

**Files:**
- Create: `app/src/agent/presets.js`
- Modify: `app/scripts/test-agent-sessions.mjs` (append preset checks)

**Interfaces:**
- Produces: `PRESETS: [{id, label, hint, text}]`, `fillPreset(preset, project) → { text, refs: [{kind, id, label}] }`, `buildPrompt({summary, refs, lessons, text}) → string`.

- [ ] **Step 1: Append the failing test**

```js
// append to app/scripts/test-agent-sessions.mjs (before the final console.log)
import * as E from '../src/engine/engine.js';
import * as A from '../src/agent/agent.js';
import { PRESETS, fillPreset, buildPrompt } from '../src/agent/presets.js';
{
  const p = E.buildConstruction();
  check('13 presets', PRESETS.length === 13, PRESETS.length);
  for (const pr of PRESETS) {
    const { text, refs } = fillPreset(pr, p);
    const q = A.matchQuery(p, text, {});
    const r = q ? null : A.resolveEditIntent(p, text);
    const struct = !q && (!r || r.kind === 'unknown') ? A.parseStructural(p, text) : null;
    const okParse = !!q || (r && r.kind !== 'unknown' && r.ok) || (struct && !struct.error && struct.kind);
    check('preset parses: ' + pr.id, okParse, text);
    check('preset refs are entities: ' + pr.id, refs.every(x => x.kind && x.label), JSON.stringify(refs));
  }
  const j30 = E.buildFromSMText(E.J30_1_TEXT || '', 'j301_1.sm');
  const noWbs = fillPreset(PRESETS[0], j30);
  check('no-WBS project falls back to an activity id', /^Delay #\w+ by 10 days$/.test(noWbs.text), noWbs.text);
  const s = buildPrompt({ summary: 'S', refs: [{ kind: 'wbs', label: 'Piling' }], lessons: [{ when: 1758700000000, project: 'P', request: 'r', impact: '+2d' }], text: 'Delay #Piling by 10 days' });
  check('prompt has all blocks in order', /PROJECT[\s\S]*REFERENCES[\s\S]*EARLIER ON THIS SCOPE[\s\S]*REQUEST/.test(s) && s.endsWith('Delay #Piling by 10 days\n'), s.length);
}
```

If `E.J30_1_TEXT` does not exist, read `public/uploads/j30.sm/j301_1.sm` with `fs.readFileSync` (check the folder listing first) and pass its text to `E.buildFromSMText`.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd app && npm run test:agent-sessions`
Expected: FAIL with `Cannot find module '../src/agent/presets.js'`

- [ ] **Step 3: Write minimal implementation**

```js
// app/src/agent/presets.js
// Task presets: one-click instructions pointed at real entities of the open project.
// {wbs} = first WBS phase (or first activity id when the project has no WBS),
// {act} = id of the longest activity, {actName} = its name.
export const PRESETS = [
  { id: 'delay', label: 'Delay impact', hint: 'Push one WBS phase and see where the finish lands', text: 'Delay {wbs} by 10 days' },
  { id: 'accelerate', label: 'Accelerate a milestone', hint: 'Which activities to compress to pull a target earlier', text: 'What activities do I need to accelerate to get {act} 2 weeks earlier?' },
  { id: 'weather', label: 'Weather / standby', hint: 'Five days of downtime on a scope', text: "What if there's weather downtime during {wbs}" },
  { id: 'productivity', label: 'Productivity drop', hint: 'Crew output down, durations stretch', text: 'Productivity of all {wbs} is down 20%' },
  { id: 'insert', label: 'Insert activity', hint: 'Add an inspection after every activity in a scope', text: 'Add inspection activity 5 days after {wbs} activities' },
  { id: 'lookahead', label: 'Next-month lookahead', hint: 'What runs in a scope next month', text: 'Show me {wbs} activities for next month' },
  { id: 'why-late', label: 'Why is it late', hint: 'Driving predecessor of a late start', text: 'Why is the start of {actName} starting so late?' },
  { id: 'critical', label: 'Critical path review', hint: 'Zero-float chain and project finish', text: 'Show critical path' },
  { id: 'dcma', label: 'Schedule health (DCMA)', hint: '11 checks: logic, leads, lags, float, density', text: 'Run DCMA checks' },
  { id: 'fix-ends', label: 'Fix open ends', hint: 'Propose links for dangling activities', text: 'Fix open ends' },
  { id: 'level', label: 'Level & optimize', hint: 'AIRL leveling, then the ordering search', text: 'Level resources' },
  { id: 'summary', label: 'Schedule summary', hint: 'Counts, dates and critical chain in one card', text: 'Show schedule summary' },
  { id: 'compare', label: 'Compare critical path', hint: 'Baseline chain against the current one', text: 'Compare critical path' },
];

const hash = (s) => (/\s/.test(s) ? '#"' + s + '"' : '#' + s);

export function fillPreset(preset, project) {
  const acts = project.activities || [];
  const wbs = [...new Set(acts.map(a => a.wbs).filter(Boolean))];
  const w = wbs[0] || (acts[0] ? acts[0].id : '');
  const target = acts.reduce((m, a) => (a.dur > (m ? m.dur : -1) ? a : m), null) || { id: '', name: '' };
  const refs = [];
  const text = preset.text
    .replace('{wbs}', () => { refs.push({ kind: wbs[0] ? 'wbs' : 'activity', id: w, label: w }); return hash(w); })
    .replace('{act}', () => { refs.push({ kind: 'activity', id: target.id, label: target.id + ' ' + target.name }); return hash(target.id); })
    .replace('{actName}', () => { refs.push({ kind: 'activity', id: target.id, label: target.id + ' ' + target.name }); return target.name; });
  return { text, refs };
}

export function buildPrompt({ summary = '', refs = [], lessons = [], text = '' }) {
  const block = (h, b) => (b ? `--- ${h} ---\n${b}\n\n` : '');
  return block('PROJECT', summary)
    + block('REFERENCES', refs.map(r => `${r.kind}: ${r.label}`).join('\n'))
    + block('EARLIER ON THIS SCOPE', lessons.map(l => `${new Date(l.when).toISOString().slice(0, 10)} · ${l.project} · ${l.request} → ${l.impact}`).join('\n'))
    + `--- REQUEST ---\n${text}\n`;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd app && npm run test:agent-sessions`
Expected: every `preset parses:` line PASS. If one fails, adjust that preset's `text` to the nearest form in `App.agentExamples()` (those are known to parse), not the parser.

- [ ] **Step 5: Commit**

```bash
git add app/src/agent/presets.js app/scripts/test-agent-sessions.mjs
git commit -m "Agent: task presets filled from the open project; prompt builder"
```

---

### Task 4: Knowledge network and lessons (`brain.js`) with tests

**Files:**
- Create: `app/src/agent/brain.js`
- Modify: `app/scripts/test-agent-sessions.mjs` (append brain checks)

**Interfaces:**
- Produces: `createLessons(storage, now?) → { list(), add(lesson), forNodes(ids) }`, `chipNodeIds(code, chips) → string[]`, `buildBrain(entries, lessons) → { nodes: [{id, kind, label, degree}], edges: [{s, t}] }`, `localGraph(brain, focus, hops=1) → { nodes, edges }`, `refsFor({tag, chips, lessons, text}) → [{kind, id, label, code?, session?}]`.
- Node ids: `p:<code>`, `v:<code>/<version>`, `w:<code>/<wbs>`, `a:<code>/<actId>`, `r:<resource name lower>`, `n:<label lower>` (plain scope name, shared across projects), `l:<lessonId>`.

- [ ] **Step 1: Append the failing test**

```js
// append to app/scripts/test-agent-sessions.mjs
import { createLessons, chipNodeIds, buildBrain, localGraph, refsFor } from '../src/agent/brain.js';
{
  const pA = E.buildConstruction();
  const pB = { ...E.buildConstruction(), activities: E.buildConstruction().activities.slice(0, 5) };
  const L = createLessons(mem(), () => 1758700000000);
  L.add({ project: 'A', version: 'Update 1', request: 'Add 20% to all #Piling', summary: '2 edits', impact: '48wd → 50wd (+2wd)', nodes: chipNodeIds('A', [{ kind: 'wbs', id: 'Piling', label: 'Piling' }]), session: 's1' });
  const brain = buildBrain([{ code: 'A', name: 'Alpha', version: 'Update 1', project: pA }, { code: 'B', name: 'Beta', version: 'Update 3', project: pB }], L.list());
  const ids = new Set(brain.nodes.map(n => n.id));
  check('project and version nodes', ids.has('p:A') && ids.has('v:A/Update 1') && ids.has('v:B/Update 3'));
  check('shared resource node links both projects', brain.nodes.filter(n => n.id === 'r:lab').length === 1 && brain.edges.some(e => e.s === 'a:A/A2' && e.t === 'r:lab') && brain.edges.some(e => e.s === 'a:B/A2' && e.t === 'r:lab'));
  check('activity link edge', brain.edges.some(e => e.s === 'a:A/A1' && e.t === 'a:A/A2'));
  check('lesson node linked to scope', brain.edges.some(e => e.s.startsWith('l:') && e.t === 'n:piling'));
  const lg = localGraph(brain, 'r:lab', 1);
  check('local graph has focus + neighbours only', lg.nodes.some(n => n.id === 'r:lab') && lg.nodes.every(n => n.id === 'r:lab' || brain.edges.some(e => (e.s === 'r:lab' && e.t === n.id) || (e.t === 'r:lab' && e.s === n.id))));
  const cross = L.forNodes(chipNodeIds('B', [{ kind: 'wbs', id: 'Piling', label: 'Piling' }]));
  check('lesson on same scope name surfaces in another project', cross.length === 1);
  check('different scope does not match', L.forNodes(chipNodeIds('B', [{ kind: 'wbs', id: 'Roof', label: 'Roof' }])).length === 0);
  const refs = refsFor({ tag: { project: 'B', version: 'Update 3', dataDate: '2024-07-15' }, chips: [{ kind: 'wbs', id: 'Piling', label: 'Piling' }], lessons: cross, text: 'DCMA 11 checks ran' });
  check('refs: version, chip, lesson, check', ['version', 'wbs', 'lesson', 'check'].every(k => refs.some(r => r.kind === k)), refs.map(r => r.kind).join(','));
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd app && npm run test:agent-sessions`
Expected: FAIL with `Cannot find module '../src/agent/brain.js'`

- [ ] **Step 3: Write minimal implementation**

```js
// app/src/agent/brain.js
// Knowledge network over the Projects store plus lessons (accepted proposals).
// Pure data: nodes and edges built from schedule structure; the engine is never called.
const LKEY = 'airl.agent.lessons.v1';
const low = (s) => String(s || '').toLowerCase();

export function createLessons(storage, now = () => Date.now()) {
  const read = () => { try { return JSON.parse(storage.getItem(LKEY) || '[]') || []; } catch { return []; } };
  const write = (l) => { try { storage.setItem(LKEY, JSON.stringify(l.slice(-500))); } catch { /* storage full or blocked: lessons are an aid, not data */ } };
  return {
    list: read,
    add(lesson) { const l = { id: now().toString(36) + Math.random().toString(36).slice(2, 6), when: now(), ...lesson }; write([...read(), l]); return l; },
    forNodes(ids) { const set = new Set(ids); return read().filter(l => (l.nodes || []).some(n => set.has(n))); },
  };
}

// Chips from agent.js: { kind: 'wbs'|'activity'|'resource'|'name'|'code', id, label }.
// Every chip also yields a project-free "n:" node so the same scope name links projects.
export function chipNodeIds(code, chips) {
  const out = [];
  for (const c of chips || []) {
    const k = c.kind === 'wbs' ? 'w' : c.kind === 'activity' ? 'a' : c.kind === 'resource' ? 'r' : null;
    if (k === 'r') out.push('r:' + low(c.label || c.id));
    else if (k) out.push(k + ':' + code + '/' + c.id);
    out.push('n:' + low(c.label || c.id));
  }
  return [...new Set(out)];
}

export function buildBrain(entries, lessons = []) {
  const nodes = new Map(); const edges = [];
  const node = (id, kind, label) => { if (!nodes.has(id)) nodes.set(id, { id, kind, label, degree: 0 }); return id; };
  const edge = (s, t) => { edges.push({ s, t }); nodes.get(s).degree++; nodes.get(t).degree++; };
  for (const { code, name, version, project } of entries) {
    const p = node('p:' + code, 'project', name || code);
    const v = node('v:' + code + '/' + version, 'version', version || 'current'); edge(p, v);
    for (const r of project.resources || []) node('r:' + low(r.name || r.id), 'resource', r.name || r.id);
    for (const a of project.activities || []) {
      const aid = node('a:' + code + '/' + a.id, 'activity', a.id + ' ' + a.name);
      if (a.wbs) { const w = node('w:' + code + '/' + a.wbs, 'wbs', a.wbs); if (!edges.some(e => e.s === v && e.t === w)) edge(v, w); edge(w, aid); node('n:' + low(a.wbs), 'scope', a.wbs); }
      else edge(v, aid);
      for (const rid of Object.keys(a.req || {})) { const r = (project.resources || []).find(x => x.id === rid); edge(aid, node('r:' + low(r ? r.name || r.id : rid), 'resource', r ? r.name || r.id : rid)); }
    }
    for (const a of project.activities || []) for (const pr of a.preds || []) if (nodes.has('a:' + code + '/' + pr.id)) edge('a:' + code + '/' + pr.id, 'a:' + code + '/' + a.id);
    for (const w of new Set((project.activities || []).map(a => a.wbs).filter(Boolean))) edge('w:' + code + '/' + w, 'n:' + low(w));
  }
  for (const l of lessons) {
    const id = node('l:' + l.id, 'lesson', (l.project ? l.project + ' · ' : '') + (l.request || '').slice(0, 40));
    for (const n of l.nodes || []) { if (!nodes.has(n)) node(n, n.startsWith('n:') ? 'scope' : n.startsWith('r:') ? 'resource' : 'activity', n.slice(n.indexOf(':') + 1)); edge(id, n); }
  }
  return { nodes: [...nodes.values()], edges };
}

export function localGraph(brain, focus, hops = 1) {
  const keep = new Set([focus]);
  for (let h = 0; h < hops; h++) for (const e of brain.edges) { if (keep.has(e.s)) keep.add(e.t); if (keep.has(e.t)) keep.add(e.s); }
  return { nodes: brain.nodes.filter(n => keep.has(n.id)), edges: brain.edges.filter(e => keep.has(e.s) && keep.has(e.t)) };
}

export function refsFor({ tag, chips = [], lessons = [], text = '' }) {
  const refs = [{ kind: 'version', label: [tag.project, tag.version, tag.dataDate ? 'dd ' + tag.dataDate : ''].filter(Boolean).join(' · ') }];
  for (const c of chips) refs.push({ kind: c.kind, id: c.id, label: c.label || c.id });
  for (const l of lessons) refs.push({ kind: 'lesson', id: l.id, session: l.session, label: `${l.project} · ${l.request.slice(0, 32)} → ${l.impact}` });
  if (/\bDCMA\b/.test(text)) refs.push({ kind: 'check', label: 'DCMA 11 checks' });
  return refs;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd app && npm run test:agent-sessions`
Expected: all brain checks PASS.

- [ ] **Step 5: Commit**

```bash
git add app/src/agent/brain.js app/scripts/test-agent-sessions.mjs
git commit -m "Agent: knowledge network over the projects store, lessons, references"
```

---

### Task 5: Wire presets, lessons, references, grants and network into App

**Files:**
- Modify: `app/src/App.jsx` (`agentPush` `:1488`, `agentDecide` accept branch `:1905-1930`, `agentVals`, imports)

**Interfaces:**
- Consumes: Tasks 1, 3, 4.
- Produces in `v`: `agPresets: [{id, label, hint, on, onClick}]`, `agPresetQuery`, `onAgPresetQuery(e)`, `agDraft`, `agDraftRev`, `agDraftRefs`, `agView: 'thread'|'network'`, `onAgView(view)`, `agGraph: {nodes:[{id, kind, label, focus}], edges:[{s,t}]}`, `onAgFocus(id)`, `agGrants: [{code, on, onToggle}]`, `agGrantOptions: [code]`, `onAgGrantAdd(e)`, `onAgCopyPrompt(text)`, `agProvider`, `onAgProvider(e)`, `onAgAttach(e)`, `agMsgs[i].refs: [{kind, label, onClick?}]`, `agDrawerOpen`, `onAgDrawer()`, `agFabVisible`.

- [ ] **Step 1: Imports and lessons store**

```js
import { PRESETS, fillPreset, buildPrompt } from './agent/presets.js';
import { createLessons, chipNodeIds, buildBrain, localGraph, refsFor } from './agent/brain.js';
```

In `componentDidMount`, next to `this.sessions`:

```js
this.lessons = createLessons(typeof localStorage !== 'undefined' ? localStorage : { getItem: () => null, setItem: () => {} });
```

- [ ] **Step 2: References and lessons on every agent reply**

Replace `agentPush`:

```js
agentPush(msg) {
  // functional updates throughout: several agent setStates land in one React
  // batch, so object-form updates computed from this.state would clobber
  // each other
  let m = msg;
  if (msg.role === 'agent' && !msg.refs && this.lessons) {
    const tag = { ...this.agentProjectTag(), dataDate: this.state.startDate };
    const lessons = this.lessons.forNodes(chipNodeIds(tag.project, msg.chips || [])).filter(l => l.session !== this.state.agent.sessionId).slice(-3);
    const text = lessons.length ? `Earlier on this scope: ${lessons.length} accepted change${lessons.length > 1 ? 's' : ''} (see references).\n` + msg.text : msg.text;
    m = { ...msg, text, refs: refsFor({ tag, chips: msg.chips || [], lessons, text: msg.text }) };
  }
  this.setState(s => ({ agent: { ...s.agent, msgs: [...s.agent.msgs, { t: Date.now() + Math.random(), ...m }] } }));
}
```

- [ ] **Step 3: Write a lesson on Accept**

In `agentDecide`, right after `this.pushUpdate('accepted', ...)`:

```js
const userMsg = [...ag.msgs.slice(0, idx)].reverse().find(m => m.role === 'user');
const tag = this.agentProjectTag();
this.lessons.add({
  project: tag.project, version: tag.version, session: ag.sessionId,
  request: userMsg ? userMsg.text : prop.summary, summary: prop.summary,
  impact: `${before}${unit} → ${after}${unit} (${d >= 0 ? '+' : '−'}${Math.abs(d)}${unit})`,
  nodes: chipNodeIds(tag.project, ag.msgs[idx].chips || []),
});
this.setState(s => ({ agent: { ...s.agent, brainRev: s.agent.brainRev + 1 } }));
```

- [ ] **Step 4: Network build (lazy, async over the store)**

Add after `agentFork`:

```js
agentBuildBrain = async () => {
  const tag = this.agentProjectTag();
  const entries = [{ code: tag.project, name: this.project.name, version: tag.version || 'current', project: this.project }];
  for (const code of this.state.agent.grants) {
    const row = this.state.projRows.find(p => p.code === code); if (!row || !row.cutoffs.length) continue;
    const cut = row.cutoffs[row.cutoffs.length - 1];
    try { entries.push({ code, name: row.name, version: cut.label, project: (await this.projApi.loadVersion(cut.id)).project }); } catch { /* version without data */ }
  }
  this._brain = buildBrain(entries, this.lessons.list());
  this._brainKey = this.state.agent.brainRev + '|' + this.state.agent.grants.join(',') + '|' + this.state.editRev + '|' + tag.project;
  this.setState(s => ({ agent: { ...s.agent, brainRev: s.agent.brainRev } })); // re-render
};
```

- [ ] **Step 5: Values**

Append to `agentVals` (inside the `if (this.sessions)` block or after it):

```js
const tag = this.agentProjectTag();
out.agPresetQuery = ag.presetQuery || '';
out.onAgPresetQuery = (e) => { const q = e.target.value; this.setState(s => ({ agent: { ...s.agent, presetQuery: q } })); };
out.agPresets = PRESETS.filter(pr => !out.agPresetQuery || (pr.label + ' ' + pr.hint).toLowerCase().includes(out.agPresetQuery.toLowerCase())).map(pr => ({
  id: pr.id, label: pr.label, hint: pr.hint, on: ag.preset === pr.label,
  onClick: () => {
    const { text, refs } = fillPreset(pr, this.project);
    this.setState(s => ({ agent: { ...s.agent, preset: pr.label, draft: text, draftRev: s.agent.draftRev + 1, draftRefs: refs, view: 'thread', focus: refs[0] ? chipNodeIds(tag.project, refs)[0] : s.agent.focus } }));
  },
}));
out.agDraft = ag.draft; out.agDraftRev = ag.draftRev; out.agDraftRefs = ag.draftRefs || [];
out.agView = ag.view;
out.onAgView = (view) => { this.setState(s => ({ agent: { ...s.agent, view } })); if (view === 'network') this.agentBuildBrain(); };
out.agGrants = ag.grants.map(code => ({ code, onRemove: () => this.setState(s => ({ agent: { ...s.agent, grants: s.agent.grants.filter(c => c !== code), brainRev: s.agent.brainRev + 1 } })) }));
out.agGrantOptions = st.projRows.map(p => p.code).filter(c => c !== tag.project && !ag.grants.includes(c));
out.onAgGrantAdd = (e) => { const code = e.target.value; if (!code) return; this.setState(s => ({ agent: { ...s.agent, grants: [...s.agent.grants, code], brainRev: s.agent.brainRev + 1 } })); e.target.value = ''; };
const key = ag.brainRev + '|' + ag.grants.join(',') + '|' + st.editRev + '|' + tag.project;
if (ag.view === 'network' && this._brainKey !== key && !this._brainBuilding) { this._brainBuilding = true; this.agentBuildBrain().finally(() => { this._brainBuilding = false; }); }
const focus = ag.focus && this._brain && this._brain.nodes.some(n => n.id === ag.focus) ? ag.focus : 'p:' + tag.project;
out.agGraph = this._brain ? (() => { const g = localGraph(this._brain, focus, 1); return { nodes: g.nodes.map(n => ({ ...n, focus: n.id === focus })), edges: g.edges }; })() : null;
out.onAgFocus = (id) => this.setState(s => ({ agent: { ...s.agent, focus: id } }));
out.onAgCopyPrompt = async (text) => {
  const chips = Agent.collectChips(this.project, text);
  const lessons = this.lessons.forNodes(chipNodeIds(tag.project, chips));
  const prompt = buildPrompt({ summary: buildProjectSummary(this.project).text, refs: [...(ag.draftRefs || []), ...chips.map(c => ({ kind: c.kind, label: c.label || c.id }))], lessons, text });
  try { await navigator.clipboard.writeText(prompt); } catch { /* clipboard blocked: the system line still reports the size */ }
  this.agentPush({ role: 'agent', text: `Prompt copied · ${prompt.length} characters.`, chips: [], mode: 'rules', refs: [] });
};
out.agProvider = ag.ollamaOn ? 'llm' : 'rules';
out.onAgProvider = (e) => { if ((e.target.value === 'llm') !== ag.ollamaOn) out.onAgOllamaToggle(); };
out.onAgAttach = (e) => { const f = e.target.files && e.target.files[0]; if (f) this.importFile(f); e.target.value = ''; };
out.agDrawerOpen = ag.drawerOpen;
out.onAgDrawer = () => this.setState(s => ({ agent: { ...s.agent, drawerOpen: !s.agent.drawerOpen } }));
out.agFabVisible = ready && st.tab !== 'agent' && st.tab !== 'gantt' && !(st.tab === 'sim' && st.tour >= 0);
```

Inside the `agMsgs` map, add to each message object:

```js
refs: (m.refs || []).map((r, i) => ({
  key: r.kind + i, kind: r.kind, label: r.label,
  onClick: r.kind === 'activity' && r.id ? () => this.setState({ tab: 'gantt', selection: r.id })
    : r.kind === 'lesson' && r.session ? () => this.agentSessionOpen(r.session)
    : null,
})),
onFork: m.role === 'agent' ? () => this.agentFork(m.t) : null,
```

Check `Agent.collectChips` is exported from `agent.js:104` (it is) and `buildProjectSummary` is already imported in `App.jsx` (it is, used at `agentVals`).

- [ ] **Step 6: Run tests**

Run: `cd app && npm run test:agent && npm run test:agent-sessions && npm run test:engine`
Expected: green.

- [ ] **Step 7: Commit**

```bash
git add app/src/App.jsx
git commit -m "Agent: presets, lessons on accept, references, grants and network values"
```

---

### Task 6: Floating agent button and drawer

**Files:**
- Create: `app/src/views/AgentDrawer.jsx`
- Modify: `app/src/styles.css` (append), `app/src/App.jsx` render `:2965-2990`
- Modify: `app/scripts/test-projects-ui.mjs` (append FAB checks)

**Interfaces:**
- Consumes: `v.agFabVisible`, `v.agDrawerOpen`, `v.onAgDrawer` from Task 5; `<AgentTab v compact />`.

- [ ] **Step 1: Append the failing UI check**

```js
// append to app/scripts/test-projects-ui.mjs before the final summary
for (const tab of ['Simulate', 'How it works', 'Drag Lab', 'Data', 'Validation']) {
  await page.click('button:text-is("' + tab + '")');
  ok(await page.isVisible('[data-testid="agent-fab"]'), 'floating agent button on ' + tab);
}
await page.click('button:text-is("Simulate")');
const fabBox = await page.locator('[data-testid="agent-fab"]').boundingBox();
const footBox = await page.locator('.gbot').boundingBox();
ok(fabBox && footBox && fabBox.y + fabBox.height <= footBox.y + 1, 'floating button sits above the footer');
await page.click('[data-testid="agent-fab"]');
await page.waitForSelector('[data-testid="agent-drawer"]');
await page.fill('[data-testid="agent-drawer"] textarea', 'Show critical path');
await page.press('[data-testid="agent-drawer"] textarea', 'Enter');
await page.waitForSelector('[data-testid="agent-drawer"] >> text=critical activities');
await page.click('button:text-is("Agent")');
ok(await page.isVisible('text=critical activities'), 'drawer thread is the Agent tab thread');
for (const tab of ['Agent', 'Gantt']) { await page.click('button:text-is("' + tab + '")'); ok(!(await page.isVisible('[data-testid="agent-fab"]')), 'no floating button on ' + tab); }
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd app && npm run dev` (background, port 5174) then `node scripts/test-projects-ui.mjs`
Expected: `✗ floating agent button on Simulate`

- [ ] **Step 3: Implement**

```jsx
// app/src/views/AgentDrawer.jsx
import React from 'react';
import AgentTab from './AgentTab.jsx';

export default function AgentDrawer({ v }) {
  if (!v.agFabVisible) return null;
  return (
    <>
      <button type="button" className="fab" data-testid="agent-fab" aria-expanded={v.agDrawerOpen} onClick={v.onAgDrawer} title="Schedule agent">✦ Agent</button>
      {v.agDrawerOpen ? (
        <div className="drawer" data-testid="agent-drawer" role="dialog" aria-label="Schedule agent">
          <button type="button" className="drawer-x" aria-label="Close agent" onClick={v.onAgDrawer}>×</button>
          <AgentTab v={v} compact />
        </div>
      ) : null}
    </>
  );
}
```

Append to `app/src/styles.css`:

```css
/* ---- floating agent button + drawer (every tab except Agent and Gantt) ---- */
.fab { position: absolute; right: 22px; bottom: 18px; z-index: 60; border: 1px solid var(--ink); background: var(--ink); color: var(--on-ink-2); border-radius: 999px; padding: 10px 16px; font: 700 13px var(--font-sans); cursor: pointer; box-shadow: 0 10px 28px -10px rgba(20,40,32,.6); transition: .18s var(--ease); }
.fab:hover { background: #1D4038; transform: translateY(-1px); }
.fab[aria-expanded="true"] { background: var(--accent); border-color: var(--accent); }
.drawer { position: absolute; top: 8px; right: 8px; bottom: 64px; width: 420px; z-index: 55; background: var(--panel); border: 1px solid var(--line-2); border-radius: 14px; box-shadow: var(--shadow-pop); overflow: hidden; display: flex; flex-direction: column; animation: pop .16s var(--ease); }
.drawer-x { position: absolute; top: 6px; right: 8px; z-index: 2; width: 24px; height: 24px; border: none; background: transparent; color: var(--muted); font-size: 16px; cursor: pointer; border-radius: 6px; }
.drawer-x:hover { background: var(--card-2); color: var(--text); }
```

In `App.jsx` render, import `AgentDrawer` and add it inside the content wrapper `<div style={{ flex: 1, minHeight: 0, position: 'relative' }}>` as the last child:

```jsx
<AgentDrawer v={v} />
```

The Simulate footer is outside that wrapper, so `bottom: 18px` of the wrapper is above the footer by construction; `.drawer` `bottom: 64px` leaves the button visible.

- [ ] **Step 4: Run to verify it passes**

Run: `node scripts/test-projects-ui.mjs`
Expected: all floating-button lines `✓`, no page errors.

- [ ] **Step 5: Commit**

```bash
git add app/src/views/AgentDrawer.jsx app/src/styles.css app/src/App.jsx app/scripts/test-projects-ui.mjs
git commit -m "Agent: floating button and drawer on every tab"
```

---

### Task 7: Agent tab v2 layout — presets rail, history rail, composer toolbar, references, network view

**Files:**
- Modify: `app/src/views/AgentTab.jsx`
- Create: `app/src/views/BrainView.jsx`
- Modify: `app/src/styles.css` (append)
- Modify: `app/scripts/test-projects-ui.mjs` (append history/preset checks)

**Interfaces:**
- Consumes every `v.ag*` value from Tasks 2 and 5.

- [ ] **Step 1: Append the failing UI check**

```js
// append to app/scripts/test-projects-ui.mjs
await page.click('button:text-is("Agent")');
ok(await page.isVisible('[data-testid="agent-presets"]'), 'presets rail');
ok(await page.isVisible('[data-testid="agent-history"]'), 'history rail');
await page.click('[data-testid="agent-presets"] button:has-text("Delay impact")');
ok(/^Delay #/.test(await page.inputValue('[data-testid="agent-composer"] textarea')), 'preset fills the composer');
await page.press('[data-testid="agent-composer"] textarea', 'Enter');
await page.waitForSelector('[data-testid="agent-history"] >> text=Delay impact:');
ok(await page.isVisible('[data-testid="agent-history"] >> text=Today'), 'history groups by day');
await page.click('[data-testid="agent-history"] button:has-text("+ New")');
ok((await page.locator('[data-testid="agent-history"] .hist-row').count()) >= 1, 'previous chat stays listed after New');
await page.click('[data-testid="agent-history"] .hist-row >> nth=0');
ok(await page.isVisible('text=Edits proposed'), 'reopened chat shows its proposal');
ok(await page.isVisible('.ref-chip'), 'reply carries reference chips');
await page.click('button:text-is("Network")');
await page.waitForSelector('[data-testid="agent-network"] circle');
ok((await page.locator('[data-testid="agent-network"] circle').count()) > 1, 'network view draws nodes');
```

- [ ] **Step 2: Run to verify it fails**

Run: `node scripts/test-projects-ui.mjs`
Expected: `✗ presets rail`

- [ ] **Step 3: BrainView**

```jsx
// app/src/views/BrainView.jsx
// Local star of the knowledge network: focus in the centre, one-hop neighbours on a ring.
import React from 'react';

const COLOR = { project: '#14332C', version: '#5C6B60', wbs: '#7D5BA6', activity: '#2F6B4F', resource: '#3E7CB1', scope: '#C88A2D', lesson: '#D9482B' };

export default function BrainView({ graph, onFocus }) {
  if (!graph) return <div style={{ padding: 20, fontSize: 12, color: '#8A8264' }}>Building the network…</div>;
  const W = 720, H = 440, cx = W / 2, cy = H / 2;
  const focus = graph.nodes.find(n => n.focus) || graph.nodes[0];
  const ring = graph.nodes.filter(n => n !== focus).slice(0, 40);
  const R = Math.min(W, H) / 2 - 60;
  const pos = new Map([[focus.id, [cx, cy]]]);
  ring.forEach((n, i) => { const a = (i / ring.length) * Math.PI * 2 - Math.PI / 2; pos.set(n.id, [cx + R * Math.cos(a), cy + R * Math.sin(a)]); });
  return (
    <svg data-testid="agent-network" viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: '100%', background: '#FBF7EE' }}>
      {graph.edges.filter(e => pos.has(e.s) && pos.has(e.t)).map((e, i) => {
        const [x1, y1] = pos.get(e.s), [x2, y2] = pos.get(e.t);
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#D8CDB8" strokeWidth={e.s === focus.id || e.t === focus.id ? 1.4 : 0.6} />;
      })}
      {[focus, ...ring].map(n => {
        const [x, y] = pos.get(n.id); const r = n === focus ? 16 : 6 + Math.min(6, n.degree / 4);
        return (
          <g key={n.id} onClick={() => onFocus(n.id)} style={{ cursor: 'pointer' }}>
            <circle cx={x} cy={y} r={r} fill={COLOR[n.kind] || '#8A8264'} stroke="#FBF7EE" strokeWidth={2} />
            <text x={x} y={y + r + 11} textAnchor="middle" fontSize={n === focus ? 11 : 9} fontFamily="'IBM Plex Mono',monospace" fill="#16261F">{n.label.length > 22 ? n.label.slice(0, 21) + '…' : n.label}</text>
          </g>
        );
      })}
    </svg>
  );
}
```

- [ ] **Step 4: AgentTab changes**

In `AgentTab.jsx`:

1. Import `BrainView` and add a `RefChips` component after `MatchBars`:

```jsx
function RefChips({ refs }) {
  if (!refs || !refs.length) return null;
  return (
    <div style={{ marginTop: 7, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
      {refs.map(r => (
        <button key={r.key} type="button" className={'ref-chip ' + r.kind} onClick={r.onClick || undefined} disabled={!r.onClick} title={r.kind}>{r.label}</button>
      ))}
    </div>
  );
}
```

2. In `ProposalCard`, replace the `pending ? (<>Reject/Accept</>) : null` block with:

```jsx
{pending && p.expired ? <span style={{ fontSize: 10.5, color: '#8A8264' }}>Expired · from {p.from}</span> : pending ? (
  <>
    <button onClick={() => onDecide(p.t, false)} className="btn sm ghost">Reject</button>
    <button onClick={() => onDecide(p.t, true)} className="btn sm primary" style={{ boxShadow: 'none' }}>Accept</button>
  </>
) : null}
```

3. In the component body, sync the draft from presets and add local history query state:

```jsx
useEffect(() => { if (v.agDraft != null) { setInput(v.agDraft); inputRef.current?.focus(); } }, [v.agDraftRev]);
```

4. Change the outer grid to `gridTemplateColumns: isCompact ? '1fr' : '220px 1fr 280px'` and insert a left column before the thread card (rendered only when `!isCompact`):

```jsx
{!isCompact ? (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0, overflowY: 'auto' }}>
    <div style={{ ...card, display: 'flex', flexDirection: 'column', minHeight: 0 }} data-testid="agent-presets">
      <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid #EAE0CC' }}><span style={secLbl}>TASK PRESETS</span></div>
      <input value={v.agPresetQuery} onChange={v.onAgPresetQuery} placeholder="filter" className="rail-filter" />
      <div style={{ overflowY: 'auto', padding: '4px 6px 8px' }}>
        {v.agPresets.map(p => (
          <button key={p.id} type="button" onClick={p.onClick} className={'preset' + (p.on ? ' on' : '')}>
            <span className="preset-l">{p.label}</span>
            <span className="preset-h">{p.hint}</span>
          </button>
        ))}
      </div>
    </div>
    <div style={{ ...card, padding: '10px 12px' }}>
      <div style={secLbl}>REFERENCES</div>
      <div style={{ fontSize: 11, color: '#8A8264', marginTop: 6, lineHeight: 1.5 }}>
        {v.agDraftRefs.length ? v.agDraftRefs.map((r, i) => <div key={i}><b style={{ color: KIND_COLORS[r.kind] || '#5C6B60' }}>{r.kind}</b> {r.label}</div>) : 'Entities the next request will read appear here. Every reply lists what it used.'}
      </div>
    </div>
  </div>
) : null}
```

5. In the thread card header, after the "Try examples" button and only when `!isCompact`, add the view switch:

```jsx
<span className="seg" style={{ marginLeft: 6 }}>
  <button type="button" className={v.agView === 'thread' ? 'on' : ''} onClick={() => v.onAgView('thread')}>Thread</button>
  <button type="button" className={v.agView === 'network' ? 'on' : ''} onClick={() => v.onAgView('network')}>Network</button>
</span>
```

(`.seg` already exists in `styles.css` for the header; if its child selector is `.seg .btn`, use `className="btn"` on both buttons instead.)

6. Wrap the thread `<div ref={threadRef} …>` so that when `!isCompact && v.agView === 'network'` it renders `<div style={{ flex: 1, minHeight: 0 }}><BrainView graph={v.agGraph} onFocus={v.onAgFocus} /></div>` instead.

7. In each agent message, after `<Thumbs …/>` add:

```jsx
<RefChips refs={m.refs} />
{m.onFork ? <button type="button" onClick={m.onFork} className="fork-btn">Fork from here</button> : null}
```

8. Composer: add `data-testid="agent-composer"` on the composer wrapper. When `!isCompact`, render above the `#`/textarea row:

```jsx
<div className="grants">
  <span style={secLbl}>PROJECTS</span>
  <span className="grant on">{v.agProjectCode || 'open project'}</span>
  {v.agGrants.map(g => <span key={g.code} className="grant">{g.code}<button type="button" onClick={g.onRemove} aria-label={'remove ' + g.code}>×</button></span>)}
  {v.agGrantOptions.length ? (
    <select className="grant-add" defaultValue="" onChange={v.onAgGrantAdd}><option value="">+ Project</option>{v.agGrantOptions.map(c => <option key={c} value={c}>{c}</option>)}</select>
  ) : null}
</div>
```

and below the row, the toolbar:

```jsx
<div className="composer-bar">
  <label className="btn sm ghost" title="Attach a schedule file (.xer, Spider .json, .xlsx, .sm)">📎<input type="file" hidden onChange={v.onAgAttach} /></label>
  <select className="grant-add" value={v.agProvider} onChange={v.onAgProvider}><option value="rules">Rules</option><option value="llm">Local LLM</option></select>
  {v.agProvider === 'llm' ? <input key={'m' + v.agOllamaModel} defaultValue={v.agOllamaModel} onBlur={v.onAgModel} className="rail-filter" style={{ width: 150 }} placeholder="model" /> : null}
  <div style={{ flex: 1 }} />
  <button type="button" className="btn sm ghost" onClick={() => v.onAgCopyPrompt(input)}>Copy prompt</button>
  <button type="button" className="btn sm ghost" onClick={v.onAgSessionNew}>New</button>
  <button type="button" className="btn sm ghost" onClick={() => setInput('')}>Clear</button>
  <button type="button" className="btn sm primary" onClick={send} disabled={v.agBusy}>Send ▶</button>
</div>
```

Add `agProjectCode: tag.project` to `agentVals` in Task 5's block (one line).

9. Right column: insert the History card as the first child of the existing right column:

```jsx
<div style={{ ...card, display: 'flex', flexDirection: 'column', minHeight: 200, flex: '1 1 40%' }} data-testid="agent-history">
  <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid #EAE0CC', display: 'flex', alignItems: 'center', gap: 8 }}>
    <span style={secLbl}>HISTORY</span><div style={{ flex: 1 }} />
    <button type="button" className="btn sm ghost" onClick={v.onAgSessionNew}>+ New</button>
  </div>
  <input value={v.agSessionQuery} onChange={v.onAgSessionQuery} placeholder="search chats…" className="rail-filter" />
  <div style={{ padding: '4px 12px', fontSize: 11, fontWeight: 600, color: '#5C6B60' }}>Chats ({v.agSessionCount})</div>
  <div style={{ overflowY: 'auto', flex: 1 }}>
    {v.agSessions.map(g => (
      <div key={g.label}>
        <div className="hist-group">{g.label}</div>
        {g.items.map(s => (
          <div key={s.id} className={'hist-row' + (s.active ? ' on' : '')} onClick={s.onOpen}>
            <span className="hist-title">{s.title}</span>
            <span className="hist-meta">{s.meta}</span>
            <button type="button" className="hist-x" aria-label="Delete chat" onClick={(e) => { e.stopPropagation(); s.onDelete(); }}>×</button>
          </div>
        ))}
      </div>
    ))}
    {!v.agSessions.length ? <div style={{ padding: 12, fontSize: 11, color: '#9A9078' }}>No chats yet.</div> : null}
  </div>
</div>
```

Remove the trailing hint card (the "Use # for Activity…" paragraph) to make room.

- [ ] **Step 5: Styles**

Append to `styles.css`:

```css
/* ---- agent v2 rails ---- */
.rail-filter { margin: 8px 10px 4px; padding: 5px 8px; font-size: 11px; border: 1px solid var(--line-2); border-radius: 6px; background: #FFFDF6; color: var(--text); }
.preset { display: block; width: 100%; text-align: left; padding: 6px 8px; border: 1px solid transparent; border-radius: 6px; background: transparent; cursor: pointer; }
.preset:hover { background: var(--card-2); }
.preset.on { border-color: var(--accent); background: var(--accent-soft); }
.preset-l { display: block; font-size: 12px; font-weight: 600; color: var(--text); }
.preset-h { display: block; font-size: 10px; color: var(--muted); line-height: 1.35; }
.hist-group { padding: 6px 12px 2px; font: 600 9px var(--font-mono); letter-spacing: .12em; color: var(--dim); text-transform: uppercase; }
.hist-row { position: relative; padding: 5px 26px 5px 12px; cursor: pointer; border-bottom: 1px dotted var(--track); }
.hist-row:hover { background: var(--card-2); }
.hist-row.on { background: var(--accent-soft); }
.hist-title { display: block; font-size: 11.5px; font-weight: 600; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hist-meta { display: block; font: 9.5px var(--font-mono); color: var(--muted); }
.hist-x { position: absolute; right: 6px; top: 6px; width: 18px; height: 18px; border: none; background: transparent; color: var(--dim); cursor: pointer; border-radius: 4px; }
.hist-x:hover { background: #F7E9DC; color: var(--bad-ink); }
.ref-chip { font: 500 10px var(--font-mono); padding: 2px 7px; border-radius: 10px; border: 1px solid var(--line-2); background: #FFFDF8; color: var(--muted); cursor: pointer; }
.ref-chip:disabled { cursor: default; }
.ref-chip.activity { color: #2F6B4F; } .ref-chip.wbs { color: #7D5BA6; } .ref-chip.resource { color: #3E7CB1; } .ref-chip.lesson { color: var(--accent-ink); border-color: #E4C4A4; } .ref-chip.version { color: var(--ink); }
.fork-btn { margin-top: 6px; margin-left: 8px; font-size: 10.5px; border: none; background: none; color: var(--muted); text-decoration: underline; cursor: pointer; }
.grants { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 6px; }
.grant { font: 600 10.5px var(--font-mono); padding: 2px 8px; border-radius: 10px; border: 1px solid var(--line-2); color: var(--muted); }
.grant.on { border-color: var(--ink); color: var(--ink); }
.grant button { border: none; background: none; color: var(--dim); cursor: pointer; margin-left: 4px; padding: 0; }
.grant-add { font: 600 11px var(--font-sans); padding: 3px 6px; border-radius: 6px; border: 1px solid var(--line-2); background: #FFFDF6; color: var(--text); }
.composer-bar { display: flex; align-items: center; gap: 6px; margin-top: 8px; }
```

- [ ] **Step 6: Run to verify it passes**

Run: `node scripts/test-projects-ui.mjs`
Expected: presets, history, preset fill, groups, New, reopen, references, network lines all `✓`; no page errors.

- [ ] **Step 7: Full test sweep and commit**

Run: `cd app && npm run test:engine && npm run test:agent && npm run test:arcl && npm run test:projects && npm run test:agent-sessions`
Expected: all green.

```bash
git add app/src/views/AgentTab.jsx app/src/views/BrainView.jsx app/src/styles.css app/scripts/test-projects-ui.mjs
git commit -m "Agent tab v2: presets, history, composer toolbar, references, network view"
```

---

### Task 8: CI, docs, changelog

**Files:**
- Modify: `.github/workflows/test.yml` (add `npm run test:agent-sessions`)
- Modify: `CLAUDE.md` (Architecture: `sessions.js`, `presets.js`, `brain.js`, `AgentDrawer.jsx`, `BrainView.jsx`; Commands: `test:agent-sessions`)
- Modify: `app/CHANGELOG.md` or `HANDOFF.md` (one entry: Agent v2)

- [ ] **Step 1: Edit the three files** (three to six lines each, describing the modules exactly as the Interfaces blocks above name them).

- [ ] **Step 2: Commit**

```bash
git add .github/workflows/test.yml CLAUDE.md HANDOFF.md
git commit -m "Docs and CI for the agent sessions, presets and network"
```
