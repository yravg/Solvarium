# Session handoff — AIRL Scheduling Engine (agent memory)

Written 2026-07-12 at the end of a Claude Code cloud session, so work can
continue on a local machine with full context. Read `CLAUDE.md` first (short
context for tooling); this file is the long memory.

## What exists and where

```
./ (project root — was formerly nested under repo/)
  CLAUDE.md        project context for Claude Code / Cursor sessions
  HANDOFF.md       this file
  README.md        original Claude Design handoff instructions (reference)
  start.bat        Windows: install deps if needed + run dev server (port 5174)
  stop.bat         Windows: stop whatever is listening on port 5174
  chats/           7 design-session transcripts (the design intent)
  project/         Claude Design prototype: AIRL Scheduling Engine.dc.html,
                   engine.js (verified math), harnesses, uploads (j12051_2.sm)
  app/             THE IMPLEMENTATION (Vite + React) — see app/README.md
  airl-engine-singlefile.html  offline single-file build (double-click)
```


Git history tells the story:

- `b495ac5` Implement AIRL Scheduling Engine as a Vite + React app
- `d3e6b19` Add single-file export, embedded-data path, dev port 5174
- `ccccdcd` Add PlanLab-style scheduling agent (chat → proposals → replan)
- `b40721d` Agent: structural edits, updates feed, DCMA schedule health

Published artifact (private, same URL across updates):
https://claude.ai/code/artifact/9c7bad5a-3699-4875-866b-3b60cf7b90ab
Regenerate its payload with `node scripts/build-singlefile.mjs out.html`.

## Decisions made (and why)

1. **Stack**: repo was empty apart from the design bundle → Vite + React 18,
   plain JSX (no TS) so the prototype's verified JS engine could be reused
   byte-for-byte (`app/src/engine/engine.js`). Don't port the engine to TS
   casually — it is covered by self-tests and benchmark invariants.
2. **Faithful port, not a rewrite**: the prototype's DC class became
   `App.jsx` almost verbatim; its template became dumb view components
   consuming `renderVals()`'s value object. Dynamic styles stay as CSS
   strings parsed by `sx()`; `style-hover` attributes became the `hv-*`
   classes in `styles.css`.
3. **"How it works" tab**: the design session (chats/chat7.md) was cut off
   after writing the logic (`howVals`) but before the template. The tab UI
   was reconstructed from that logic contract: 7-stage pipeline rail +
   per-stage visuals (CPM bars, placement stepper, capacity strip,
   justification schematic, search convergence, determinism panel).
4. **Claude-Design Tweaks props** (searchEffort/saIterations/saSamples/seed/
   showDependencyLinks) only exist inside Claude Design → re-homed as the
   "⚙ Search" popover in the header, identical defaults.
5. **Scheduling Agents integration** (user's separate FastAPI+React project,
   ~/Downloads/Scheduling Agents on their machine; the code was reviewed in
   this session): kept its core principle — the LLM NEVER edits the
   schedule. Its deterministic pipeline (intent.py/edits.py/agent.py
   fallback) was ported to `src/agent/agent.js` client-side. Mappings:
   - activity "codes" → WBS phases + resources + name-contains scopes
   - `delay_start` (start constraint) → lag on every incoming relationship
     (the AIRL engine has no start constraints) — proposals say so
   - durations/lags rounded to integer working days (engine day grid)
   - `add-activity-between` (advisory-only in the Python app) is now fully
     applied: between-splice, after/before, remove-with-bridged-links
   - DCMA suite ported with 3 adaptations (leads check replaces start
     constraints; milestones exempt from zero-duration fail; new
     unassigned-work check)
6. **Ollama**: browser calls Ollama directly (`/api/chat`, one
   `propose_edits` tool, temperature 0); args coerced through the same
   pipeline (`normalizeArgs`), rule parser is the no-model fallback. CORS:
   `OLLAMA_ORIGINS=http://localhost:5174 ollama serve`. A model fine-tuned
   with the Scheduling Agents `training/` QLoRA pipeline plugs in by name
   in the Agent tab's Model field (`ollama create` from its Modelfile).
7. **Dev port 5174** — user request (was 5173).
8. **Single-file export** embeds j12051_2.sm + best-order-227.json via
   `window.__AIRL_EMBED__` (App checks it before fetching) so the artifact
   runs with zero network. In the artifact, webfonts fall back to system
   fonts (CSP) and Ollama is unreachable — rule-based agent still works.

## Bugs hit in this session (avoid regressing)

- **React 18 setState batching**: agent flows chain several setStates
  synchronously; object-form updates computed from `this.state` clobbered
  each other (messages vanished). All agent/updates state changes now use
  functional setState. Keep it that way for any new chained updates.
- SVG labels near the right edge clip unless the SVG has
  `overflow: visible` (How tab makespan label).

## Verification status (all green at handoff)

- `npm run test:engine`: 9/9 self-tests; j30 memetic search = 43 (proven
  optimum); j12051_2 stored order replays 227 d, audit clean.
- `npm run test:agent`: 22 checks — intent parsing (50% piling → A7/A8,
  9d→14d rounding), lag-per-edge, delay→phase scoping, weather default 5d,
  apply+replan, original-project immutability, queries, structural
  add-between (A14 re-pointed to new node), remove-with-bridge
  (A26 inherits A24's preds), DCMA 11 checks (construction: 8 pass /
  3 warn / 0 fail), milestones exempt.
- Playwright drives (scratchpad scripts, not committed): tour, Level,
  Optimize (construction 93→optimized; j12051_2 → 226 d ✓ shown in the
  reference card), Gantt both views, WBS collapse, splitter, Drag Lab
  fig1 (+3d on A and B), Data, Validation, agent chat end-to-end
  (proposal→accept 93→98wd, structural insert/remove, DCMA from chat,
  updates feed) — zero page errors.

## Continuing locally

1. Double-click `start.bat` (or `cd app && npm install && npm run dev`)
   → http://localhost:5174. Use `stop.bat` to free the port.
2. Optional LLM: `OLLAMA_ORIGINS=http://localhost:5174 ollama serve`,
   toggle "Local LLM (Ollama)" in the Agent tab. Default model tag is
   **`scheduling-agent-3b`** (fine-tuned from the Scheduling Agents QLoRA
   pipeline). Fallback: `scheduling-agent`, then first installed tag.
   Note: `E:\Scheduling Agents` may be empty on disk — restore that tree
   if you need the original Python `#` / intent sources; PlanLab videos
   + AIRL `agent.js` remain the live contract.
3. The repo has no git remote — add your own (`git remote add origin …`)
   to push; history is intact in the zip.


## Sensible next steps (not started)

- Assign crews from chat ("Curing needs 2 laborers") — structural adds
  currently create activities with no resource demand (DCMA flags them).
- Scenarios (their app's create/switch/share) — snapshot project+order.
- XER round-trip validation against P6/Spider; .sm export.
- Wire the agent to drag/crash answers with money ("what should I crash?").
- Persist updates feed + chat across reloads (localStorage).
