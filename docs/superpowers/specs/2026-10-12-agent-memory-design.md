# Agent memory / best results (stream D)

Date: 2026-10-12. Status: modules and tests built, not wired (the lead wires it, see "Wiring notes"). Code: `app/src/agent/memory/` (`similarity.js`, `recall.js`, `store.js`, `seed.js`, `index.js`). Tests: `npm run test:agent-memory`.

## Why

Owner: thousands of agent memories / best results as Solvarium's own learning model, usable very fast, with AIRL levelling or Spider resource levelling, on any project type. `brain.js` lessons keep one line per accepted change, tied to scope names of one project. Memory keeps the whole experience (what was asked, what was done, what the KPIs did, whether the planner kept it) and finds it on SIMILAR projects. No network, no embeddings: a token index plus a 4-field class vector.

## Record

One normaliser (`store.js normalize`) serves `recordOutcome`, load, import and lesson migration. Stored fields (short keys, about 300 bytes):

| Field | Meaning |
|---|---|
| `c` | project class `{type, size, cal, eng}`: type guess construction / offshore / surgery / manufacturing / software / generic (`any` for a seed that fits all); size xs (<=30 activities), s (150), m (600), l (2500), xl; calendar 5d / 6d / 7d / mixed; engine `airl` (day grid AIRL levelling) / `spider` (Spider RSC) / `none` |
| `ed` | the edit `{op, v, s, m}`: op (`EDIT_KINDS` or a generative kind), value, scope text, one-line summary |
| `q`, `sc` | request wording (140 chars) and scope labels; with `ed.op` they give the request signature: `op:<op>` plus normalised scope tokens |
| `kb`, `ka`, `u` | KPIs before / after `{finish, cost, over, critical, float}` and the finish unit (`d`, `wd`, `idx` for a seed) |
| `out`, `src`, `t`, `lid`, `id` | outcome accepted / rejected / undone, source chat / template / seed, time, lesson id it came from, record id |

Derived at load, not stored: tokens, gain `g`, class key. Gain = weighted relative KPI change in [-1, 1]: finish .6, cost .15, over-capacity .15, critical count .05, float .05 (renormalised over the KPIs both sides have; 0.10 means a 10 % better finish).

## Storage

Ring in localStorage `airl.agent.memory.v1`: `{v, seq, recs}`, cap `cap` (default 5,000). Above the cap the lowest `keep = outcomeWeight x (1 + gain) x recency` go first, in a batch down to 95 % of the cap (ties: older id first), so eviction is amortised. A write that hits the quota drops 10 % of the worst and retries (3 times); storage that throws leaves a working in-memory store. Seeds are code (`seed.js`, 65 synthetic best-practice records, `src: 'seed'`, never client data), merged into the index at start, not persisted, not counted in the cap, never evicted. `exportMemory()` returns JSON `{format, v, records}` (seeds left out unless asked); `importMemory(text)` validates every record (enum, length, finite number, no unknown fields, at most 50,000), skips duplicates, so importing your own export adds 0.

## Retrieval

`recall(ctx, message, k)`: `ctx = {project, engine?, cls?, scope?}`. Query tokens = message + scope labels (lower case, stop words and numbers dropped, light stemming, EN + ID) plus `op:<guessed op>`. An inverted index `token -> records` gives candidates (a token in more than 60 % of records is skipped); the score of a candidate is

`classSim x (0.15 + 0.85 x tokenCoverage) x outcomeWeight x recency x (1 + gainBoost)`

with `tokenCoverage` the idf-weighted share of the query tokens the record holds, and class similarity a weighted match: type .4 (affinity table, `any` .8), engine .3 (same 1, airl vs spider .45, none .55), size .2 (ordinal), calendar .1. Outcome weights: accepted 1, undone .3, rejected .12, seed .7 (the owner's own history beats a generic seed on equal fit). Scratch `Float64Array` accumulation, no allocation per candidate. Class similarity is computed once per distinct class, not per record. Target and measure at 10,000 records: `recall` p95 under 5 ms (measured p50 0.5 ms, p95 1.5 to 1.9 ms), `bestFor` p95 under 5 ms (measured 0.3 to 0.8 ms); the suite asserts both. Reload of the stored ring 120 to 190 ms (3.2 MB); one write into a full ring 22 to 27 ms.

`bestFor(ctx, k, {op})`: "best result" recall. Walk of the accepted / seed records with gain > 0, largest gain first (a score never exceeds its gain, so the walk stops once k results beat the next gain), class similarity >= .5, score `classSim x outcomeWeight x recency x gain`, duplicates of the same edit collapsed, top k. Shown as "Earlier on similar projects".

Hit: `{id, score, outcome, source, edit, request, cls, gain, finish:{before, after, unit}, why, lid}`. `memoryLine(hit)` (grounding line) and `memoryRefs(hits)` (`{kind:'memory', id, label}`, like `refsFor`) format them.

## Lessons and Jev

`brain.js` stays (graph nodes, analysis lessons, "Earlier on this scope"). `migrateLessons(list)` copies each edit lesson once as an accepted memory with `lid` (idempotent; `kind: 'analysis'` skipped; the impact text `5d -> 3d` gives finish before / after). Pass `recall(..., {exclude: lessonIds})` with the lesson ids already listed under "Earlier on this scope" so one change is not shown twice.

Jev seam (interface only, nothing calls Jev yet): `recall(ctx, msg, 20)` returns candidates; the caller asks Jev one `score` question per candidate ("does this earlier edit fit this request?"), builds `{[hit.id]: 0..1}` and calls `applyRerank(hits, scores, k, mix = .5)`, which blends it with the normalised memory score (a missing score keeps the memory score; ties by id). Jev stays a router, the number of an edit still comes from the wording.

## Wiring notes (for the lead; the files below are not mine)

All calls import from `../agent/memory/index.js`.
1. `state/agentChat.js agentDecide`, reject branch (`accept` false, near `status: 'rejected'`): `recordOutcome({project: this.project, engine, message: userMsg.text, scope: chip labels, edit: {op: prop.kind or intentKind, value, scope: prop.summary}, kpi: prop.impact (estimate) , outcome: 'rejected', source: 'chat'})`.
2. Same function, after the `this.lessons.add({...})` block (Accept): the same call with `outcome: 'accepted'`, `kpi: {before: {finish: before}, after: {finish: after}, unit}` (add cost / over from `measure` when available), `lessonId: lesson.id` (`lessons.add` returns it), engine from `kind`: 'Spider RSC leveled' -> `spider`, 'AIRL leveled' -> `airl`, 'CPM' -> `none`. Keep the returned `id` as `proposal.memoryId`.
3. Undo of an accepted agent change (`history.js undoTo`, label 'Accept' / 'Auto-apply'): `recordOutcome({id: proposal.memoryId, outcome: 'undone'})`; an unknown id returns null.
4. Grounding, `state/agentChat.js` just before `buildGrounding(...)` (about line 155): `const mem = recall({project: p, engine}, msg, 3, {exclude: lessons.map(l => l.id)})`; pass `memory: mem.map(memoryLine)` to `buildGrounding` and print a block `EARLIER ON SIMILAR PROJECTS` (new optional arg in `models.js`).
5. References: in `state/agent.js agentPush` (where `refsFor` builds `msg.refs`) append `memoryRefs(mem)`; the text line "Earlier on similar projects: N" next to the existing "Earlier on this scope" one. A best-practice card for an empty thread: `bestFor({project, engine}, 3)`.
6. Start-up (`App.jsx`, next to `createLessons`): `migrateLessons(this.lessons.list())` once.
7. When wired, delete the `src/agent/memory/*` entries from `KEEP` in `scripts/check-dead.mjs` (the gate fails on a KEEP entry that became reachable).
