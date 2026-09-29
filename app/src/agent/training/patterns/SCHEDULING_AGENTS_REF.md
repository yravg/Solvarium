# Scheduling Agents reference + Ollama fine-tune

## Disk / path note (2026-07-21)

PlanLab-style **query-interpretation catalog** in the Python Scheduling Agents project lives at:

`backend/app/templates.py`

- Each entry is a `QueryTemplate` in `QUERY_TEMPLATES`
- Classification is reported as: `Interpreted query as "<template-id>"`
- `intent.py` resolves against that catalog via `classify_query` — it does **not** own the template definitions

The folder root `E:\Scheduling Agents` may appear empty or incomplete on some machines; use the path above when the backend tree is present.

## What AIRL sticks to (PlanLab-aligned, already shipped)

Primary product alignment is the **v1.0002 pack** (not a full port of `QUERY_TEMPLATES`):

**Docs**
- `training/patterns/HERO_BANNER_v1.0002.md`
- `training/patterns/WORDING.md`
- `training/LEARNED_v1.0002.md`

**Agent behavior**
- Each child of WBS `#Construction` → `add_multi` (scenario *Inspect Equipment 2 Days*)
- Match bars + scenario names on proposals
- Driving-path diagnose wording
- Compress → concrete duration edits (Accept)
- Soft Activity-Code tokens for `#`

**UI**
- Header **AI agents** + greeting + schedule summary link
- `#` button + 3-column Activity / Wbs / Activity-Code picker
- PlanLab placeholder
- Busy search-edit steps (`Interpreted query as "search-edit"` style)
- “N Edits proposed/accepted” + Created scenario (purple)
- Inline `#` pills

Future optional work: map selected `QUERY_TEMPLATES` ids onto AIRL `matchQuery` / intent kinds **without** regressing the above UX. Videos + this pack remain the live contract.

## Ollama tags

- **`scheduling-agent-3b:latest`** ← preferred default (`PREFERRED_OLLAMA_MODEL`)
- also `scheduling-agent:latest`, base qwen/llama tags

AIRL picks via `pickOllamaModel()` in `ollama.js`. Tool args still coerce through `agent.js`.

## How to use LLM

1. `OLLAMA_ORIGINS=http://localhost:33033 ollama serve`
2. Agent tab → Local LLM (Ollama) ON
3. Model: `scheduling-agent-3b`
4. Ambiguous phrasing → model; clear regex / structural intents → rules
