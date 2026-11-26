# src/agent — scheduling agent (area rules)

Purpose: chat agent ported from the Python "Scheduling Agents" project (its behaviour is the source of truth). Deterministic rules first, optional model providers second. Full description: docs/architecture/agent.md.

Invariants
- The model never edits directly. Every model tool call (`propose_edits`) passes `normalizeArgs` then `agent.resolveEditIntent`; the user's wording and explicit #mentions win; the model op only fills in when the rules find none.
- A proposal is applied only by the user's Accept; Accept goes through the same path as DataTab Apply (rebuild calendars/horizon, re-solve CPM, re-level if a levelled plan existed).
- A provider is usable only when `providerReady` (Save & test succeeded, key set if needed). Keys live in gitignored `app/model-setup.local.json`; the page only sees `keySet` + `keyHint`.
- `evalset.js`: the rule parser must pass every case (37 planner requests on the construction demo). Health checks default to the strict DCMA 14 (14 numbered checks plus 4 Solvarium extras); the Validation tab set keeps its 13.
- On a Spider project the answers come from `spiderAnswers.js` (same rows and formatters as the Gantt); every other project stays byte-identical (golden hashes). `crash_advice` and "Level" from chat stay day-grid / AIRL.
- A team specialist in `roster.js` must name real tools of `tiers.js`, and each chat example must route back to it (`test:agent-roster`). No label for work that does not run.
- Dates and float come from the CPM engine, never from a model (RULES.md D5, rule `model-dates`).
- `templates.js` classification is display only, never drives edits. `brain.js` never calls the engine.

Tests to run (from app/): `npm run test:agent`, `test:agent-sessions`, `test:agent-spider`, `test:generative`, `test:agent-insights`, `test:agent-dock-ui` (needs a dev server). Gate: `npm test`.

Gotchas
- Chained setStates in App use the functional form.
- Ollama needs `OLLAMA_ORIGINS=http://localhost:33033 ollama serve`.
- Chat sessions and lessons live in localStorage (`airl.agent.sessions.v1`, `airl.agent.lessons.v1`); keep the keys stable.
- Jev (confidence-gated route) and agent memory (`agent/memory/`): see STATE.md; open item is Jev for lag / resource / Spider RSC edits.
- Client names never go into evalset, presets or fixtures.
