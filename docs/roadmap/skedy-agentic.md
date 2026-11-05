# Roadmap: Skedy agentic (multi-step agent, workflow automation, generative, own model)

Owner request 2026-11-04: make Skedy (the chat agent, `app/src/agent/`) more agentic and generative, add workflow automation, and find the best-known and trending repositories for training. Live state: [../handoff/skedy-agentic.md](../handoff/skedy-agentic.md).

## Goal

Skedy takes a planner goal ("get the slab cycle back on track and tell me what it costs"), plans the steps, runs the analysis tools, and returns one reviewed proposal plus a report. Saved workflows repeat that work on a trigger. Every run is logged so Skedy can be measured and, later, trained. The model still never edits: every edit passes `normalizeArgs`, `agent.resolveEditIntent` and the planner's Accept.

## What already exists (checked 2026-11-04, do not rebuild)

| Area | Where | State |
|---|---|---|
| Rule-first agent, 8 provider presets, fallback order and model health pause | `src/agent/agent.js`, `models.js`, `app/modelsetup.mjs` | done (AI Capabilities, `docs/handoff/ai-capabilities.md`) |
| MCP server: reads, engine runs and `propose` for outside agents, tab approval, revocable tokens, no write tools | `app/mcpserver.mjs`, `src/plugins/mcp.js`, `src/plugins/schema.js` `mcpTools()` | done (PLG-051/052) |
| Team roster: 12 named specialists over real `tiers.js` tools | `src/agent/roster.js`, `rosterChat.js` | done; "No multi-agent run exists" (docs/architecture/agent.md) |
| Memory, knowledge network, lessons | `src/agent/memory/`, `brain.js`, `knowledge/` | done |
| Prompt and rule optimisation loop (Karpathy autoresearch pattern) | `app/autoresearch/` | done; still scores on the whole broad set (holdout leak, see learning-models handoff) |
| Holdout split and gate | `scripts/lib-holdout.mjs`, `test:agent-holdout` | done (learning-models step 1) |
| Versioned rule packs with rollback | `src/agent/liveTrain.js`, `versions/manifest.json` (v1.0009) | done |
| Generative eval kinds | `evalset.broad.js` (`generate`, `mc_what_if`, `resequence` ...), `test:generative` | 11 holdout cases pending |
| Schedule generator from methodology and zones | `src/analysis/gen/` | S1, S2 done (`docs/handoff/intelligent-scheduling.md`) |
| Generative dashboards | AUTO-DASH | separate roadmap, `docs/roadmap/auto-dash.md`; not repeated here |
| Alerts with history and replayable state | `src/alerts/store.js` | done; reused for workflow results |

Decision kept from `docs/roadmap/learning-models.md`: no neural reinforcement learning for the scheduler itself. Steps A5 and A6 below concern the chat language model only, not schedule search.

## Gap list

| # | Gap | Evidence |
|---|---|---|
| G1 | No record of chat turns outside localStorage chat sessions: no exportable log with intent, args, proposal, Accept/Reject, provider and time. Nothing to measure or train on. | `sessions.js` stores messages only |
| G2 | One request gives one reply or one proposal. No plan of several tool steps. | architecture note "No multi-agent run exists" |
| G3 | No saved workflow, no trigger, no run history. | no automation module in `src/agent/` |
| G4 | Generative requests partly unimplemented; Skedy cannot drive the schedule generator from a chat request. | 11 pending generative holdout cases; `gen/` has no chat entry |
| G5 | Prompt optimisation scores on cases it can see. | learning-models handoff "Known" |
| G6 | No own fine-tuned model. Optional, depends on G1 data. | none |

## Steps, in order

| # | Step | Observable acceptance |
|---|---|---|
| A1 | Turn traces. `src/agent/traces.js`: one JSON row per turn (ts, session id, message after `knowledge/sanitize.js`, intent kind, normalised args, proposal digest, Accept / Reject / none, provider `via`, elapsed ms, rule vs model path). Stored locally (localStorage ring buffer, cap 5,000) and exported as JSONL from the Models page. Opt-in setting, off by default. | `test:agent-traces`: a scripted chat on the construction demo gives the expected rows; no client name or code survives sanitize; trace off writes nothing; existing suites byte-identical |
| A2 | Plan and execute. `src/agent/planRun.js`: Skedy splits a goal into at most 8 steps over existing `tiers.js` tools (read, analyse, propose). Read and analyse steps run; edit steps merge into one proposal card. Step budget, stop button, each step shown in `StepsFold`. Rules plan first; a model may only reorder or drop steps from the rule list. | new eval kind `multi_step` (at least 12 cases, holdout split): right tool sequence and final proposal; single-step requests give byte-identical replies (golden hashes); nothing changes before Accept |
| A3 | Workflow automation, Mastra-shaped, no dependency (owner decision 2026-11-05). Extend the existing `workspace/logic/routines.js` (AGT-005: triggers, tier boundary, confirm card) instead of a second engine; `src/agent/workflows.js` holds the starters and the A2 bridge. (1) Typed steps: each step names `tool`, `args` and may map inputs from earlier outputs (`from: '<stepId>.<path>'`); args checked by `plugins/schema.js` where a schema exists. (2) Control flow: `then` (list order), `branch` (`{ if: <pure predicate id>, then: [...], else: [...] }`), `parallel` (`{ all: [...] }`, results merged by step id). (3) Suspend and resume: a step above `maxTier` or a proposal returns `awaiting-approval` with a serialisable run snapshot (`{ routineId, cursor, outputs }`); `resumeRoutine(snapshot, decision, exec)` continues after Confirm / Accept, also after a reload (snapshot kept in localStorage by the caller). (4) Every step writes an A1 trace row when traces are on. Triggers: existing cadence, schedule-update, email, plus manual, on import, on open after a set weekday. Five starters: weekly update, DCMA after import, look-ahead, delay check, risk refresh. No run edits the schedule by itself. Existing routine shapes stay valid (a plain step list runs byte-identical). | `test:agent-workflows`: each starter on the construction demo gives the same report for the same seed; branch and parallel cases; suspend then resume gives the same result as an uninterrupted run with the same decision; a run on a read-only project proposes nothing; existing routine tests unchanged; UI smoke opens, runs and reviews one workflow |
| A4 | Generative. Implement the 11 pending generative kinds through the existing paths; add a chat entry that fills the `gen/` methodology and zone input from a request and previews counts before writing a version. | `test:generative` and holdout: the pending cases pass; generated schedules pass `solveCPM` and DCMA without new FAIL from the generator |
| A5 | Prompt and program optimisation on the train split only: move `app/autoresearch/` to the train side (G5), then DSPy GEPA offline as in learning-models step 5. Reference that step; do not duplicate it. | autoresearch reports train and holdout separately; a kept change loses no holdout case |
| A6 | Own model, optional and gated. Supervised LoRA fine-tune of a small open model (7 to 14 B) with Unsloth or Hugging Face TRL on A1 traces of accepted turns plus synthetic cases; served through the existing Ollama preset. Reward-based tuning (TRL GRPO, Agent-R1 style) only after SFT, with the reward taken from checks that already exist (args parse, `resolveEditIntent` agrees, replan valid, DCMA no new FAIL, evalset case match). | starts only when: at least 1,000 accepted traces, owner consent on the data, licence check done, a GPU available. Pass: beats the current default provider on holdout with no lost case |

## Reference repositories (survey 2026-11-04)

Use for ideas and patterns; no code is copied without a licence check and a NOTICE entry.

- Tool protocol: Model Context Protocol (already used by `/mcp`).
- Agent loops and workflows: LangGraph (state graph, checkpoints), Mastra (TypeScript, same stack as ours), DeerFlow (ByteDance, long-horizon plan, research, execute; #1 GitHub Trending Feb 2026), OpenClaw (personal assistant over chat apps; pattern for Skedy in Telegram with the Hermes bots).
- Prompt optimisation: DSPy (GEPA), Karpathy autoresearch (already followed).
- Fine-tune and RL: Unsloth, Hugging Face TRL (SFT, GRPO), Agent-R1 (multi-turn tool RL), ARPO (ICLR 2026), MARTI (multi-agent RL, ICLR 2026), OpenClaw-RL. verl, OpenPipe ART and Microsoft agent-lightning are well known but their current state was not confirmed by the 2026-11-04 search; check before use.
- Lists: github.com/caramaschiHG/awesome-ai-agents-2026, github.com/aloth/awesome-ai-agents, github.com/linny006/agent-framework-radar.

## Rules every step keeps

- Model never edits directly; Accept stays the only way in. `engine.js` untouched; j301_1 stays 43; j12051_2 replays 227 d.
- Client data never in traces committed to the repo, evalsets, presets or training sets.
- Each step: failing test first, suites of the area, fast gate, CHANGELOG, What's new for user-visible change, handoff row.

## Open questions (owner)

1. Traces (A1): off by default and local only. Allowed to include real client projects on this computer, if never committed? Default: yes, local only, sanitised.
2. Workflows (A3): run only while the app is open, or also on the server with no tab? Default: app open only (no unattended writes).
3. A6: is a GPU available (local or rented), and may accepted traces from client projects be used for training? Default: synthetic and demo data only.
4. Should Skedy in Telegram (Hermes) be a step here or a separate roadmap? Default: separate.
